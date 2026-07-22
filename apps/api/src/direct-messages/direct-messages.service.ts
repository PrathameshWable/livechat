import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DmRequestStatus, Prisma } from '@prisma/client';
import { ILinkPreview, WS_DM_EVENTS } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { WsEmitterService } from '../gateway/ws-emitter.service';
import { FilesService } from '../files/files.service';
import { LinkPreviewService } from '../link-preview/link-preview.service';
import { NotificationsService } from '../notifications/notifications.service';
import { GetDmMessagesDto } from './dto/dm.dto';

const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  bio: true,
  status: true,
  createdAt: true,
} as const;

const DM_MESSAGE_INCLUDE = {
  author: { select: PUBLIC_USER_SELECT },
  attachments: true,
} satisfies Prisma.DirectMessageInclude;

type DmMessageWithRelations = Prisma.DirectMessageGetPayload<{
  include: typeof DM_MESSAGE_INCLUDE;
}>;

export interface SendDmOptions {
  nonce?: string;
  attachmentIds?: string[];
}

@Injectable()
export class DirectMessagesService {
  private readonly logger = new Logger(DirectMessagesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly wsEmitter: WsEmitterService,
    private readonly filesService: FilesService,
    private readonly linkPreviewService: LinkPreviewService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private serializeDm(message: DmMessageWithRelations) {
    const { attachments, ...rest } = message;
    return {
      ...rest,
      attachments: attachments.map((a) => this.filesService.serialize(a)),
      linkPreviews: (message.linkPreviews as unknown as ILinkPreview[] | null) ?? null,
    };
  }

  // ── Conversations ────────────────────────────────────────────────────────────

  /**
   * Find or create a 1-on-1 conversation.
   * If the users share no workspace, a DM request is created instead.
   */
  async createOrGetDirect(userId: string, targetUserId: string) {
    if (userId === targetUserId) {
      throw new BadRequestException('You cannot DM yourself');
    }

    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) throw new NotFoundException('User not found');

    await this.assertNotBlocked(userId, targetUserId);

    // Existing 1-on-1 conversation?
    const existing = await this.findDirectConversation(userId, targetUserId);
    if (existing) {
      // Un-hide it for the requester if previously closed
      await this.prisma.dmParticipant.updateMany({
        where: { conversationId: existing.id, userId },
        data: { isHidden: false },
      });
      return { type: 'conversation' as const, conversation: await this.getDetail(existing.id, userId) };
    }

    // Strangers (no shared workspace + no accepted request) must go through a DM request
    const canDm = await this.canDirectMessage(userId, targetUserId);
    if (!canDm) {
      const request = await this.createDmRequest(userId, targetUserId);
      return { type: 'request' as const, request };
    }

    const conversation = await this.prisma.directMessageConversation.create({
      data: {
        isGroup: false,
        participants: { create: [{ userId }, { userId: targetUserId }] },
      },
    });

    const detail = await this.getDetail(conversation.id, userId);
    void this.wsEmitter.toUserDm(targetUserId, WS_DM_EVENTS.DM_CONVERSATION_NEW, {
      conversation: detail,
    });

    return { type: 'conversation' as const, conversation: detail };
  }

  async createGroup(userId: string, userIds: string[], name?: string) {
    const uniqueIds = [...new Set(userIds.filter((id) => id !== userId))];
    if (uniqueIds.length < 2) {
      throw new BadRequestException('Group DMs need at least 2 other participants');
    }
    if (uniqueIds.length > 9) {
      throw new BadRequestException('Group DMs support at most 10 participants');
    }

    const users = await this.prisma.user.findMany({ where: { id: { in: uniqueIds } } });
    if (users.length !== uniqueIds.length) {
      throw new NotFoundException('One or more users were not found');
    }

    for (const targetId of uniqueIds) {
      await this.assertNotBlocked(userId, targetId);
    }

    const conversation = await this.prisma.directMessageConversation.create({
      data: {
        isGroup: true,
        name: name ?? null,
        participants: {
          create: [{ userId }, ...uniqueIds.map((id) => ({ userId: id }))],
        },
      },
    });

    const detail = await this.getDetail(conversation.id, userId);
    for (const targetId of uniqueIds) {
      void this.wsEmitter.toUserDm(targetId, WS_DM_EVENTS.DM_CONVERSATION_NEW, {
        conversation: detail,
      });
    }

    return detail;
  }

  async listForUser(userId: string) {
    const participants = await this.prisma.dmParticipant.findMany({
      where: { userId, isHidden: false },
      include: {
        conversation: {
          include: {
            participants: { include: { user: { select: PUBLIC_USER_SELECT } } },
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: DM_MESSAGE_INCLUDE,
            },
          },
        },
      },
    });

    const results = await Promise.all(
      participants.map(async (p) => {
        const unreadCount = await this.prisma.directMessage.count({
          where: {
            conversationId: p.conversationId,
            isDeleted: false,
            authorId: { not: userId },
            createdAt: { gt: p.lastReadAt },
          },
        });
        const conv = p.conversation;
        return {
          id: conv.id,
          isGroup: conv.isGroup,
          name: conv.name,
          participants: conv.participants.map((cp) => cp.user),
          participantStates: conv.participants.map((cp) => ({
            userId: cp.userId,
            lastReadAt: cp.lastReadAt,
            lastReadMsgId: cp.lastReadMsgId,
          })),
          lastMessage: conv.messages[0] ? this.serializeDm(conv.messages[0]) : null,
          unreadCount,
          updatedAt: conv.updatedAt,
        };
      }),
    );

    return results.sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
  }

  async getDetail(conversationId: string, userId: string) {
    const conversation = await this.prisma.directMessageConversation.findUnique({
      where: { id: conversationId },
      include: {
        participants: { include: { user: { select: PUBLIC_USER_SELECT } } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1, include: DM_MESSAGE_INCLUDE },
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');

    const me = conversation.participants.find((p) => p.userId === userId);
    if (!me) throw new ForbiddenException('You are not part of this conversation');

    const unreadCount = await this.prisma.directMessage.count({
      where: {
        conversationId,
        isDeleted: false,
        authorId: { not: userId },
        createdAt: { gt: me.lastReadAt },
      },
    });

    return {
      id: conversation.id,
      isGroup: conversation.isGroup,
      name: conversation.name,
      participants: conversation.participants.map((p) => p.user),
      participantStates: conversation.participants.map((p) => ({
        userId: p.userId,
        lastReadAt: p.lastReadAt,
        lastReadMsgId: p.lastReadMsgId,
      })),
      lastMessage: conversation.messages[0] ? this.serializeDm(conversation.messages[0]) : null,
      unreadCount,
      updatedAt: conversation.updatedAt,
    };
  }

  async hide(conversationId: string, userId: string) {
    await this.getParticipantOrThrow(conversationId, userId);
    await this.prisma.dmParticipant.updateMany({
      where: { conversationId, userId },
      data: { isHidden: true },
    });
    return { hidden: true };
  }

  // ── Messages ─────────────────────────────────────────────────────────────────

  async sendMessage(
    conversationId: string,
    authorId: string,
    content: string,
    opts: SendDmOptions = {},
  ) {
    await this.getParticipantOrThrow(conversationId, authorId);
    const conversation = await this.prisma.directMessageConversation.findUnique({
      where: { id: conversationId },
      include: { participants: true },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');

    const trimmed = content.trim();
    if (!trimmed && !opts.attachmentIds?.length) {
      throw new BadRequestException('Message must have content or attachments');
    }

    // In 1-on-1 chats, respect blocks in both directions
    if (!conversation.isGroup) {
      const other = conversation.participants.find((p) => p.userId !== authorId);
      if (other) await this.assertNotBlocked(authorId, other.userId);
    }

    const [created] = await this.prisma.$transaction([
      this.prisma.directMessage.create({
        data: { conversationId, authorId, content: trimmed, nonce: opts.nonce ?? null },
      }),
      this.prisma.directMessageConversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      }),
      // Receiving a message un-hides the conversation for everyone
      this.prisma.dmParticipant.updateMany({
        where: { conversationId, isHidden: true },
        data: { isHidden: false },
      }),
    ]);

    if (opts.attachmentIds?.length) {
      await this.filesService.linkToMessage(opts.attachmentIds, authorId, {
        dmMessageId: created.id,
      });
    }

    const full = await this.prisma.directMessage.findUnique({
      where: { id: created.id },
      include: DM_MESSAGE_INCLUDE,
    });
    const message = this.serializeDm(full!);

    for (const p of conversation.participants) {
      void this.wsEmitter.toUserDm(p.userId, WS_DM_EVENTS.DM_MESSAGE_NEW, {
        message,
        conversationId,
      });
      if (p.userId !== authorId) {
        void this.notificationsService.create({
          userId: p.userId,
          type: 'DM',
          title: `New message from ${message.author.displayName ?? message.author.username}`,
          body: trimmed.slice(0, 140) || '(attachment)',
          actorId: authorId,
          data: { conversationId },
        });
      }
    }

    void this.resolveDmPreviews(created.id, conversationId, trimmed);

    return message;
  }

  private async resolveDmPreviews(messageId: string, conversationId: string, content: string) {
    try {
      const previews = await this.linkPreviewService.resolve(content);
      if (!previews.length) return;
      await this.prisma.directMessage.update({
        where: { id: messageId },
        data: { linkPreviews: previews as unknown as Prisma.InputJsonValue },
      });
      await this.broadcastToParticipants(conversationId, WS_DM_EVENTS.DM_PREVIEWS_RESOLVED, {
        messageId,
        conversationId,
        linkPreviews: previews,
      });
    } catch (err) {
      this.logger.debug(`DM link preview resolution failed: ${(err as Error).message}`);
    }
  }

  async getMessages(conversationId: string, userId: string, dto: GetDmMessagesDto) {
    await this.getParticipantOrThrow(conversationId, userId);

    const limit = dto.limit ?? 50;
    const direction = dto.direction ?? 'before';

    let cursorFilter: Prisma.DirectMessageWhereInput = {};
    if (dto.cursor) {
      const [ts, id] = Buffer.from(dto.cursor, 'base64url').toString().split('|');
      const createdAt = new Date(ts);
      cursorFilter =
        direction === 'before'
          ? { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }] }
          : { OR: [{ createdAt: { gt: createdAt } }, { createdAt, id: { gt: id } }] };
    }

    const messages = await this.prisma.directMessage.findMany({
      where: { conversationId, ...cursorFilter },
      include: DM_MESSAGE_INCLUDE,
      orderBy: [
        { createdAt: direction === 'before' ? 'desc' : 'asc' },
        { id: direction === 'before' ? 'desc' : 'asc' },
      ],
      take: limit + 1,
    });

    const hasMore = messages.length > limit;
    const page = hasMore ? messages.slice(0, limit) : messages;
    const last = page[page.length - 1];

    return {
      data: page.map((m) => this.serializeDm(m)),
      cursor: last
        ? Buffer.from(`${last.createdAt.toISOString()}|${last.id}`).toString('base64url')
        : null,
      hasMore,
    };
  }

  async editMessage(messageId: string, userId: string, content: string) {
    const message = await this.getDmMessageOrThrow(messageId);
    if (message.authorId !== userId) {
      throw new ForbiddenException('You can only edit your own messages');
    }
    if (message.isDeleted) {
      throw new ForbiddenException('Cannot edit a deleted message');
    }

    const updated = await this.prisma.directMessage.update({
      where: { id: messageId },
      data: { content, isEdited: true },
      include: DM_MESSAGE_INCLUDE,
    });

    await this.broadcastToParticipants(message.conversationId, WS_DM_EVENTS.DM_MESSAGE_UPDATED, {
      messageId,
      conversationId: message.conversationId,
      content: updated.content,
      isEdited: true,
      updatedAt: updated.updatedAt,
    });

    return this.serializeDm(updated);
  }

  async deleteMessage(messageId: string, userId: string) {
    const message = await this.getDmMessageOrThrow(messageId);
    if (message.authorId !== userId) {
      throw new ForbiddenException('You can only delete your own messages');
    }

    await this.prisma.directMessage.update({
      where: { id: messageId },
      data: { isDeleted: true, deletedAt: new Date(), content: '' },
    });

    await this.broadcastToParticipants(message.conversationId, WS_DM_EVENTS.DM_MESSAGE_DELETED, {
      messageId,
      conversationId: message.conversationId,
    });

    return { deleted: true };
  }

  async markRead(conversationId: string, userId: string, messageId?: string) {
    await this.getParticipantOrThrow(conversationId, userId);
    const lastReadAt = new Date();
    await this.prisma.dmParticipant.updateMany({
      where: { conversationId, userId },
      data: { lastReadAt, lastReadMsgId: messageId },
    });

    // Read receipt: let the other participants move this user's "seen" marker
    await this.broadcastToParticipants(conversationId, WS_DM_EVENTS.DM_READ, {
      conversationId,
      userId,
      lastReadMsgId: messageId ?? null,
      lastReadAt,
    });

    return { read: true };
  }

  // ── DM requests ──────────────────────────────────────────────────────────────

  async listRequests(userId: string) {
    return this.prisma.dmRequest.findMany({
      where: { toUserId: userId, status: DmRequestStatus.PENDING },
      include: {
        fromUser: { select: PUBLIC_USER_SELECT },
        toUser: { select: PUBLIC_USER_SELECT },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async acceptRequest(requestId: string, userId: string) {
    const request = await this.getPendingRequestOrThrow(requestId, userId);

    await this.prisma.dmRequest.update({
      where: { id: requestId },
      data: { status: DmRequestStatus.ACCEPTED, resolvedAt: new Date() },
    });

    // Now that it is accepted, create the conversation
    const existing = await this.findDirectConversation(request.fromUserId, request.toUserId);
    if (existing) return this.getDetail(existing.id, userId);

    const conversation = await this.prisma.directMessageConversation.create({
      data: {
        isGroup: false,
        participants: {
          create: [{ userId: request.fromUserId }, { userId: request.toUserId }],
        },
      },
    });

    const detail = await this.getDetail(conversation.id, userId);
    void this.wsEmitter.toUserDm(request.fromUserId, WS_DM_EVENTS.DM_CONVERSATION_NEW, {
      conversation: detail,
    });

    return detail;
  }

  async rejectRequest(requestId: string, userId: string) {
    await this.getPendingRequestOrThrow(requestId, userId);
    await this.prisma.dmRequest.update({
      where: { id: requestId },
      data: { status: DmRequestStatus.REJECTED, resolvedAt: new Date() },
    });
    return { rejected: true };
  }

  private async getPendingRequestOrThrow(requestId: string, userId: string) {
    const request = await this.prisma.dmRequest.findUnique({ where: { id: requestId } });
    if (!request || request.toUserId !== userId) {
      throw new NotFoundException('DM request not found');
    }
    if (request.status !== DmRequestStatus.PENDING) {
      throw new BadRequestException('This request has already been resolved');
    }
    return request;
  }

  // ── Blocks ───────────────────────────────────────────────────────────────────

  async blockUser(blockerId: string, blockedId: string) {
    if (blockerId === blockedId) throw new BadRequestException('You cannot block yourself');

    const target = await this.prisma.user.findUnique({ where: { id: blockedId } });
    if (!target) throw new NotFoundException('User not found');

    await this.prisma.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId },
      update: {},
    });
    return { blocked: true };
  }

  async unblockUser(blockerId: string, blockedId: string) {
    await this.prisma.userBlock.deleteMany({ where: { blockerId, blockedId } });
    return { unblocked: true };
  }

  async listBlocked(blockerId: string) {
    const blocks = await this.prisma.userBlock.findMany({
      where: { blockerId },
      include: { blocked: { select: PUBLIC_USER_SELECT } },
      orderBy: { createdAt: 'desc' },
    });
    return blocks.map((b) => ({ ...b.blocked, blockedAt: b.createdAt }));
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  /** Users can DM freely when they share a workspace or an accepted request exists. */
  private async canDirectMessage(userId: string, targetUserId: string): Promise<boolean> {
    const sharedWorkspace = await this.prisma.workspaceMember.findFirst({
      where: {
        userId,
        workspace: { members: { some: { userId: targetUserId } } },
      },
    });
    if (sharedWorkspace) return true;

    const acceptedRequest = await this.prisma.dmRequest.findFirst({
      where: {
        status: DmRequestStatus.ACCEPTED,
        OR: [
          { fromUserId: userId, toUserId: targetUserId },
          { fromUserId: targetUserId, toUserId: userId },
        ],
      },
    });
    return !!acceptedRequest;
  }

  private async createDmRequest(fromUserId: string, toUserId: string) {
    const existing = await this.prisma.dmRequest.findUnique({
      where: { fromUserId_toUserId: { fromUserId, toUserId } },
      include: {
        fromUser: { select: PUBLIC_USER_SELECT },
        toUser: { select: PUBLIC_USER_SELECT },
      },
    });

    if (existing) {
      if (existing.status === DmRequestStatus.REJECTED) {
        throw new ForbiddenException('Your DM request was declined');
      }
      return existing; // PENDING — already sent
    }

    const request = await this.prisma.dmRequest.create({
      data: { fromUserId, toUserId },
      include: {
        fromUser: { select: PUBLIC_USER_SELECT },
        toUser: { select: PUBLIC_USER_SELECT },
      },
    });

    void this.wsEmitter.toUserDm(toUserId, WS_DM_EVENTS.DM_REQUEST_RECEIVED, { request });
    return request;
  }

  private async assertNotBlocked(userId: string, targetUserId: string) {
    const block = await this.prisma.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: userId, blockedId: targetUserId },
          { blockerId: targetUserId, blockedId: userId },
        ],
      },
    });
    if (block) {
      throw new ForbiddenException(
        block.blockerId === userId
          ? 'You have blocked this user'
          : 'You cannot message this user',
      );
    }
  }

  private async findDirectConversation(userA: string, userB: string) {
    return this.prisma.directMessageConversation.findFirst({
      where: {
        isGroup: false,
        AND: [
          { participants: { some: { userId: userA } } },
          { participants: { some: { userId: userB } } },
        ],
      },
    });
  }

  async getParticipantOrThrow(conversationId: string, userId: string) {
    const participant = await this.prisma.dmParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!participant) throw new ForbiddenException('You are not part of this conversation');
    return participant;
  }

  async getParticipantUserIds(conversationId: string): Promise<string[]> {
    const participants = await this.prisma.dmParticipant.findMany({
      where: { conversationId },
      select: { userId: true },
    });
    return participants.map((p) => p.userId);
  }

  private async getDmMessageOrThrow(messageId: string) {
    const message = await this.prisma.directMessage.findUnique({ where: { id: messageId } });
    if (!message) throw new NotFoundException('Message not found');
    return message;
  }

  private async broadcastToParticipants(conversationId: string, event: string, payload: unknown) {
    const userIds = await this.getParticipantUserIds(conversationId);
    for (const userId of userIds) {
      void this.wsEmitter.toUserDm(userId, event, payload);
    }
  }
}
