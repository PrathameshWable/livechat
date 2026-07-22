import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { MemberRole, MentionType, Prisma } from '@prisma/client';
import { IForwardOf, ILinkPreview, IReactionGroup, WS_EVENTS } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { WsEmitterService } from '../gateway/ws-emitter.service';
import { FilesService } from '../files/files.service';
import { LinkPreviewService } from '../link-preview/link-preview.service';
import { SearchService } from '../search/search.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ContentFilterService } from '../moderation/content-filter.service';
import { ModerationService } from '../moderation/moderation.service';
import { GetMessagesDto } from './dto/message.dto';

const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  bio: true,
  status: true,
  createdAt: true,
} as const;

const MESSAGE_INCLUDE = {
  author: { select: PUBLIC_USER_SELECT },
  mentions: {
    select: { id: true, type: true, userId: true, channelId: true },
  },
  attachments: true,
  reactions: { select: { emoji: true, userId: true } },
} satisfies Prisma.MessageInclude;

type MessageWithRelations = Prisma.MessageGetPayload<{ include: typeof MESSAGE_INCLUDE }>;

const ROLE_WEIGHT: Record<MemberRole, number> = {
  OWNER: 4,
  ADMIN: 3,
  MODERATOR: 2,
  MEMBER: 1,
};

const MENTION_REGEX = /(?:^|\s)@([a-zA-Z0-9_.-]+)|(?:^|\s)#([a-z0-9-]+)/g;

export interface SendMessageOptions {
  nonce?: string;
  attachmentIds?: string[];
  parentId?: string;
  forwardOf?: IForwardOf;
}

@Injectable()
export class MessagesService {
  private readonly logger = new Logger(MessagesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly wsEmitter: WsEmitterService,
    private readonly filesService: FilesService,
    private readonly linkPreviewService: LinkPreviewService,
    private readonly searchService: SearchService,
    private readonly notificationsService: NotificationsService,
    private readonly contentFilter: ContentFilterService,
    private readonly moderationService: ModerationService,
  ) {}

  // ── Serialization ────────────────────────────────────────────────────────────

  serialize(message: MessageWithRelations) {
    const groups = new Map<string, IReactionGroup>();
    for (const r of message.reactions) {
      const g = groups.get(r.emoji) ?? { emoji: r.emoji, count: 0, userIds: [] };
      g.count += 1;
      g.userIds.push(r.userId);
      groups.set(r.emoji, g);
    }

    const { reactions, attachments, ...rest } = message;
    return {
      ...rest,
      attachments: attachments.map((a) => this.filesService.serialize(a)),
      reactions: [...groups.values()],
      linkPreviews: (message.linkPreviews as unknown as ILinkPreview[] | null) ?? null,
      forwardOf: (message.forwardOf as unknown as IForwardOf | null) ?? null,
    };
  }

  // ── Create ───────────────────────────────────────────────────────────────────

  async create(
    channelId: string,
    authorId: string,
    content: string,
    opts: SendMessageOptions = {},
  ) {
    const channel = await this.prisma.channel.findUnique({ where: { id: channelId } });
    if (!channel) throw new NotFoundException('Channel not found');

    await this.assertMembership(channel.workspaceId, authorId);

    const trimmed = content.trim();
    if (!trimmed && !opts.attachmentIds?.length && !opts.forwardOf) {
      throw new BadRequestException('Message must have content or attachments');
    }

    // Moderation gate: banned/timed-out members cannot send
    if (await this.moderationService.isTimedOut(channel.workspaceId, authorId)) {
      throw new ForbiddenException('You are timed out and cannot send messages right now');
    }
    // Content filter (word filters, anti-spam, optional toxicity classifier)
    if (trimmed) {
      const verdict = await this.contentFilter.check(channel.workspaceId, authorId, trimmed);
      if (!verdict.allowed) {
        throw new ForbiddenException(verdict.reason ?? 'Message blocked by moderation');
      }
    }

    // Single-level threads: replies always point at the root message
    if (opts.parentId) {
      const parent = await this.prisma.message.findUnique({ where: { id: opts.parentId } });
      if (!parent || parent.channelId !== channelId) {
        throw new NotFoundException('Thread root message not found in this channel');
      }
      if (parent.parentId) opts.parentId = parent.parentId;
    }

    const message = await this.prisma.message.create({
      data: {
        channelId,
        authorId,
        content: trimmed,
        nonce: opts.nonce ?? null,
        parentId: opts.parentId ?? null,
        forwardOf: opts.forwardOf ? (opts.forwardOf as unknown as Prisma.InputJsonValue) : undefined,
      },
    });

    if (opts.attachmentIds?.length) {
      await this.filesService.linkToMessage(opts.attachmentIds, authorId, {
        messageId: message.id,
      });
    }

    // Mentions are parsed after insert; failures here must not lose the message
    const mentionedUserIds = await this.processMentions(
      message.id,
      channel.workspaceId,
      channelId,
      authorId,
      trimmed,
    );

    // Bump thread metadata on the root
    if (opts.parentId) {
      const root = await this.prisma.message.update({
        where: { id: opts.parentId },
        data: { replyCount: { increment: 1 }, lastReplyAt: message.createdAt },
        select: { replyCount: true, lastReplyAt: true },
      });
      this.wsEmitter.toChannel(channelId, WS_EVENTS.THREAD_UPDATE, {
        rootMessageId: opts.parentId,
        channelId,
        replyCount: root.replyCount,
        lastReplyAt: root.lastReplyAt,
      });
    }

    const fullMessage = await this.prisma.message.findUnique({
      where: { id: message.id },
      include: MESSAGE_INCLUDE,
    });
    const serialized = this.serialize(fullMessage!);

    this.wsEmitter.toChannel(channelId, WS_EVENTS.MESSAGE_NEW, {
      message: serialized,
      channelId,
      workspaceId: channel.workspaceId,
    });

    const author = fullMessage!.author;
    const authorName = author.displayName ?? author.username;

    for (const userId of mentionedUserIds) {
      void this.wsEmitter.toUser(userId, WS_EVENTS.NOTIFICATION_MENTION, {
        messageId: message.id,
        channelId,
        workspaceId: channel.workspaceId,
        authorId,
        mentionType: 'USER',
      });
      // Persistent notification (respects prefs/DND, sends web push)
      void this.notificationsService.create({
        userId,
        type: opts.parentId ? 'REPLY' : 'MENTION',
        title: `${authorName} mentioned you in #${channel.name}`,
        body: trimmed.slice(0, 140),
        actorId: authorId,
        data: { workspaceId: channel.workspaceId, channelId, messageId: message.id },
      });
    }

    // Index for full-text search (fire-and-forget)
    this.searchService.indexMessage({
      id: message.id,
      channelId,
      workspaceId: channel.workspaceId,
      authorId,
      authorName,
      authorAvatar: author.avatarUrl,
      channelName: channel.name,
      content: trimmed,
      hasAttachments: (fullMessage!.attachments?.length ?? 0) > 0,
      createdAt: message.createdAt.getTime(),
    });

    // Link previews resolve out-of-band; clients get an update event when done
    void this.resolvePreviews(message.id, channelId, trimmed);

    return serialized;
  }

  private async resolvePreviews(messageId: string, channelId: string, content: string) {
    try {
      const previews = await this.linkPreviewService.resolve(content);
      if (!previews.length) return;
      await this.prisma.message.update({
        where: { id: messageId },
        data: { linkPreviews: previews as unknown as Prisma.InputJsonValue },
      });
      this.wsEmitter.toChannel(channelId, WS_EVENTS.PREVIEWS_RESOLVED, {
        messageId,
        channelId,
        linkPreviews: previews,
      });
    } catch (err) {
      this.logger.debug(`Link preview resolution failed: ${(err as Error).message}`);
    }
  }

  // ── Read (cursor pagination) ─────────────────────────────────────────────────

  async getMessages(channelId: string, userId: string, dto: GetMessagesDto) {
    const channel = await this.prisma.channel.findUnique({ where: { id: channelId } });
    if (!channel) throw new NotFoundException('Channel not found');
    await this.assertMembership(channel.workspaceId, userId);

    const limit = dto.limit ?? 50;
    const direction = dto.direction ?? 'before';

    let cursorFilter: Prisma.MessageWhereInput = {};
    if (dto.cursor) {
      const { createdAt, id } = this.decodeCursor(dto.cursor);
      cursorFilter =
        direction === 'before'
          ? {
              OR: [
                { createdAt: { lt: createdAt } },
                { createdAt, id: { lt: id } },
              ],
            }
          : {
              OR: [
                { createdAt: { gt: createdAt } },
                { createdAt, id: { gt: id } },
              ],
            };
    }

    // Thread replies live in the thread panel, not the main feed
    const messages = await this.prisma.message.findMany({
      where: { channelId, parentId: null, ...cursorFilter },
      include: MESSAGE_INCLUDE,
      orderBy: [{ createdAt: direction === 'before' ? 'desc' : 'asc' }, { id: direction === 'before' ? 'desc' : 'asc' }],
      take: limit + 1,
    });

    const hasMore = messages.length > limit;
    const page = hasMore ? messages.slice(0, limit) : messages;
    const last = page[page.length - 1];

    return {
      data: page.map((m) => this.serialize(m)),
      cursor: last ? this.encodeCursor(last.createdAt, last.id) : null,
      hasMore,
    };
  }

  // ── Threads ──────────────────────────────────────────────────────────────────

  async getThread(messageId: string, userId: string) {
    const root = await this.prisma.message.findUnique({
      where: { id: messageId },
      include: MESSAGE_INCLUDE,
    });
    if (!root) throw new NotFoundException('Message not found');

    const channel = await this.prisma.channel.findUnique({ where: { id: root.channelId } });
    if (!channel) throw new NotFoundException('Channel not found');
    await this.assertMembership(channel.workspaceId, userId);

    const replies = await this.prisma.message.findMany({
      where: { parentId: root.id },
      include: MESSAGE_INCLUDE,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });

    return {
      root: this.serialize(root),
      replies: replies.map((m) => this.serialize(m)),
    };
  }

  // ── Reactions ────────────────────────────────────────────────────────────────

  async addReaction(messageId: string, userId: string, emoji: string) {
    const { message, channel } = await this.getMessageWithChannel(messageId);
    await this.assertMembership(channel.workspaceId, userId);
    if (message.isDeleted) throw new BadRequestException('Cannot react to a deleted message');

    await this.prisma.messageReaction.upsert({
      where: { messageId_userId_emoji: { messageId, userId, emoji } },
      create: { messageId, userId, emoji },
      update: {},
    });

    this.wsEmitter.toChannel(message.channelId, WS_EVENTS.REACTION_UPDATE, {
      messageId,
      channelId: message.channelId,
      emoji,
      userId,
      action: 'added',
    });
    return { reacted: true };
  }

  async removeReaction(messageId: string, userId: string, emoji: string) {
    const { message } = await this.getMessageWithChannel(messageId);

    await this.prisma.messageReaction.deleteMany({ where: { messageId, userId, emoji } });

    this.wsEmitter.toChannel(message.channelId, WS_EVENTS.REACTION_UPDATE, {
      messageId,
      channelId: message.channelId,
      emoji,
      userId,
      action: 'removed',
    });
    return { reacted: false };
  }

  // ── Pins ─────────────────────────────────────────────────────────────────────

  async pin(messageId: string, userId: string) {
    const { message, channel } = await this.getMessageWithChannel(messageId);
    await this.assertRole(channel.workspaceId, userId, MemberRole.MODERATOR);
    if (message.isDeleted) throw new BadRequestException('Cannot pin a deleted message');

    const updated = await this.prisma.message.update({
      where: { id: messageId },
      data: { pinnedAt: new Date(), pinnedById: userId },
      include: MESSAGE_INCLUDE,
    });

    this.wsEmitter.toChannel(message.channelId, WS_EVENTS.MESSAGE_PINNED, {
      message: this.serialize(updated),
      channelId: message.channelId,
      workspaceId: channel.workspaceId,
    });
    return this.serialize(updated);
  }

  async unpin(messageId: string, userId: string) {
    const { message, channel } = await this.getMessageWithChannel(messageId);
    await this.assertRole(channel.workspaceId, userId, MemberRole.MODERATOR);

    await this.prisma.message.update({
      where: { id: messageId },
      data: { pinnedAt: null, pinnedById: null },
    });

    this.wsEmitter.toChannel(message.channelId, WS_EVENTS.MESSAGE_UNPINNED, {
      messageId,
      channelId: message.channelId,
      workspaceId: channel.workspaceId,
    });
    return { pinned: false };
  }

  async getPins(channelId: string, userId: string) {
    const channel = await this.prisma.channel.findUnique({ where: { id: channelId } });
    if (!channel) throw new NotFoundException('Channel not found');
    await this.assertMembership(channel.workspaceId, userId);

    const pins = await this.prisma.message.findMany({
      where: { channelId, pinnedAt: { not: null }, isDeleted: false },
      include: MESSAGE_INCLUDE,
      orderBy: { pinnedAt: 'desc' },
      take: 100,
    });
    return pins.map((m) => this.serialize(m));
  }

  // ── Forwarding ───────────────────────────────────────────────────────────────

  async forward(messageId: string, userId: string, targetChannelId: string, comment?: string) {
    const { message, channel } = await this.getMessageWithChannel(messageId);
    await this.assertMembership(channel.workspaceId, userId);
    if (message.isDeleted) throw new BadRequestException('Cannot forward a deleted message');

    const author = await this.prisma.user.findUnique({
      where: { id: message.authorId },
      select: { displayName: true, username: true },
    });

    const forwardOf: IForwardOf = {
      messageId: message.id,
      channelId: message.channelId,
      workspaceId: channel.workspaceId,
      channelName: channel.name,
      authorName: author?.displayName ?? author?.username ?? 'Unknown',
      content: message.content.slice(0, 1000),
      createdAt: message.createdAt.toISOString(),
    };

    return this.create(targetChannelId, userId, comment ?? '', { forwardOf });
  }

  // ── Jump to message (context fetch) ──────────────────────────────────────────

  async getContext(messageId: string, userId: string, radius = 25) {
    const { message, channel } = await this.getMessageWithChannel(messageId);
    await this.assertMembership(channel.workspaceId, userId);

    // Deep links to a thread reply resolve to its root in the main feed
    const anchorId = message.parentId ?? message.id;
    const anchor = message.parentId
      ? await this.prisma.message.findUniqueOrThrow({ where: { id: anchorId } })
      : message;

    const [before, target, after] = await Promise.all([
      this.prisma.message.findMany({
        where: {
          channelId: anchor.channelId,
          parentId: null,
          OR: [
            { createdAt: { lt: anchor.createdAt } },
            { createdAt: anchor.createdAt, id: { lt: anchor.id } },
          ],
        },
        include: MESSAGE_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: radius,
      }),
      this.prisma.message.findUnique({ where: { id: anchorId }, include: MESSAGE_INCLUDE }),
      this.prisma.message.findMany({
        where: {
          channelId: anchor.channelId,
          parentId: null,
          OR: [
            { createdAt: { gt: anchor.createdAt } },
            { createdAt: anchor.createdAt, id: { gt: anchor.id } },
          ],
        },
        include: MESSAGE_INCLUDE,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: radius,
      }),
    ]);

    const messages = [...before.reverse(), target!, ...after].map((m) => this.serialize(m));
    return {
      channelId: anchor.channelId,
      targetMessageId: anchorId,
      // when the deep link pointed at a reply, the client opens the thread too
      threadMessageId: message.parentId ? message.id : null,
      messages,
    };
  }

  // ── Edit ─────────────────────────────────────────────────────────────────────

  async edit(messageId: string, userId: string, content: string) {
    const message = await this.getMessageOrThrow(messageId);

    if (message.authorId !== userId) {
      throw new ForbiddenException('You can only edit your own messages');
    }
    if (message.isDeleted) {
      throw new ForbiddenException('Cannot edit a deleted message');
    }

    const [, updated] = await this.prisma.$transaction([
      this.prisma.messageEdit.create({
        data: { messageId, content: message.content },
      }),
      this.prisma.message.update({
        where: { id: messageId },
        data: { content, isEdited: true },
        include: MESSAGE_INCLUDE,
      }),
    ]);

    this.wsEmitter.toChannel(message.channelId, WS_EVENTS.MESSAGE_UPDATED, {
      messageId,
      channelId: message.channelId,
      content: updated.content,
      isEdited: true,
      updatedAt: updated.updatedAt,
    });

    this.searchService.updateIndexedContent(messageId, content);

    return this.serialize(updated);
  }

  // ── Delete (soft) ────────────────────────────────────────────────────────────

  async delete(messageId: string, userId: string) {
    const message = await this.getMessageOrThrow(messageId);
    const channel = await this.prisma.channel.findUnique({ where: { id: message.channelId } });
    if (!channel) throw new NotFoundException('Channel not found');

    if (message.authorId !== userId) {
      // Admins and above may delete other members' messages
      const member = await this.prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: channel.workspaceId, userId } },
      });
      if (!member || ROLE_WEIGHT[member.role] < ROLE_WEIGHT[MemberRole.ADMIN]) {
        throw new ForbiddenException('You cannot delete this message');
      }
    }

    const deletedAt = new Date();
    await this.prisma.message.update({
      where: { id: messageId },
      data: { isDeleted: true, deletedAt, content: '', pinnedAt: null, pinnedById: null },
    });

    this.wsEmitter.toChannel(message.channelId, WS_EVENTS.MESSAGE_DELETED, {
      messageId,
      channelId: message.channelId,
      deletedAt,
    });

    this.searchService.removeMessage(messageId);

    return { deleted: true };
  }

  // ── Unread tracking ──────────────────────────────────────────────────────────

  async markRead(channelId: string, userId: string, messageId?: string) {
    const channel = await this.prisma.channel.findUnique({ where: { id: channelId } });
    if (!channel) throw new NotFoundException('Channel not found');
    await this.assertMembership(channel.workspaceId, userId);

    const state = await this.prisma.unreadState.upsert({
      where: { userId_channelId: { userId, channelId } },
      create: { userId, channelId, lastReadMsgId: messageId, mentionCount: 0 },
      update: { lastReadAt: new Date(), lastReadMsgId: messageId, mentionCount: 0 },
    });

    // Sync the user's other devices
    void this.wsEmitter.toUser(userId, WS_EVENTS.UNREAD_UPDATE, {
      channelId,
      count: 0,
      mentionCount: 0,
    });

    return state;
  }

  /** Per-channel unread summary for a workspace, computed on load. */
  async getUnreadSummary(workspaceId: string, userId: string) {
    await this.assertMembership(workspaceId, userId);

    const channels = await this.prisma.channel.findMany({
      where: { workspaceId },
      select: { id: true },
    });

    const states = await this.prisma.unreadState.findMany({
      where: { userId, channelId: { in: channels.map((c) => c.id) } },
    });
    const stateByChannel = new Map(states.map((s) => [s.channelId, s]));

    return Promise.all(
      channels.map(async ({ id: channelId }) => {
        const state = stateByChannel.get(channelId);
        const count = await this.prisma.message.count({
          where: {
            channelId,
            parentId: null,
            isDeleted: false,
            authorId: { not: userId },
            ...(state ? { createdAt: { gt: state.lastReadAt } } : {}),
          },
        });
        return {
          channelId,
          count,
          mentionCount: state?.mentionCount ?? 0,
          lastReadAt: state?.lastReadAt ?? null,
        };
      }),
    );
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async processMentions(
    messageId: string,
    workspaceId: string,
    channelId: string,
    authorId: string,
    content: string,
  ): Promise<string[]> {
    const usernames = new Set<string>();
    const channelNames = new Set<string>();
    let hasHere = false;
    let hasEveryone = false;

    for (const match of content.matchAll(MENTION_REGEX)) {
      const [, username, channelName] = match;
      if (username === 'here') hasHere = true;
      else if (username === 'everyone') hasEveryone = true;
      else if (username) usernames.add(username);
      else if (channelName) channelNames.add(channelName);
    }

    if (!usernames.size && !channelNames.size && !hasHere && !hasEveryone) return [];

    const mentionRows: Prisma.MessageMentionCreateManyInput[] = [];
    const mentionedUserIds: string[] = [];

    if (usernames.size) {
      const members = await this.prisma.workspaceMember.findMany({
        where: {
          workspaceId,
          user: { username: { in: [...usernames] } },
          userId: { not: authorId },
        },
        select: { userId: true },
      });
      for (const { userId } of members) {
        mentionRows.push({ messageId, type: MentionType.USER, userId });
        mentionedUserIds.push(userId);
      }
    }

    if (channelNames.size) {
      const channels = await this.prisma.channel.findMany({
        where: { workspaceId, name: { in: [...channelNames] } },
        select: { id: true },
      });
      for (const { id } of channels) {
        mentionRows.push({ messageId, type: MentionType.CHANNEL, channelId: id });
      }
    }

    if (hasHere) mentionRows.push({ messageId, type: MentionType.HERE });
    if (hasEveryone) mentionRows.push({ messageId, type: MentionType.EVERYONE });

    if (mentionRows.length) {
      await this.prisma.messageMention.createMany({ data: mentionRows });
    }

    // @here / @everyone notify all members except the author
    if (hasHere || hasEveryone) {
      const allMembers = await this.prisma.workspaceMember.findMany({
        where: { workspaceId, userId: { not: authorId } },
        select: { userId: true },
      });
      for (const { userId } of allMembers) {
        if (!mentionedUserIds.includes(userId)) mentionedUserIds.push(userId);
      }
    }

    // Bump mention badges
    if (mentionedUserIds.length) {
      await Promise.all(
        mentionedUserIds.map((userId) =>
          this.prisma.unreadState.upsert({
            where: { userId_channelId: { userId, channelId } },
            create: { userId, channelId, mentionCount: 1, lastReadAt: new Date(0) },
            update: { mentionCount: { increment: 1 } },
          }),
        ),
      );
    }

    return mentionedUserIds;
  }

  private async assertMembership(workspaceId: string, userId: string) {
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!member) throw new ForbiddenException('You are not a member of this workspace');
    return member;
  }

  private async assertRole(workspaceId: string, userId: string, minRole: MemberRole) {
    const member = await this.assertMembership(workspaceId, userId);
    if (ROLE_WEIGHT[member.role] < ROLE_WEIGHT[minRole]) {
      throw new ForbiddenException(`Requires ${minRole} role or higher`);
    }
    return member;
  }

  private async getMessageWithChannel(messageId: string) {
    const message = await this.getMessageOrThrow(messageId);
    const channel = await this.prisma.channel.findUnique({ where: { id: message.channelId } });
    if (!channel) throw new NotFoundException('Channel not found');
    return { message, channel };
  }

  private async getMessageOrThrow(messageId: string) {
    const message = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!message) throw new NotFoundException('Message not found');
    return message;
  }

  private encodeCursor(createdAt: Date, id: string): string {
    return Buffer.from(`${createdAt.toISOString()}|${id}`).toString('base64url');
  }

  private decodeCursor(cursor: string): { createdAt: Date; id: string } {
    const [ts, id] = Buffer.from(cursor, 'base64url').toString().split('|');
    return { createdAt: new Date(ts), id };
  }
}
