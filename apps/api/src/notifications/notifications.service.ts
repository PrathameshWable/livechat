import { Injectable } from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { INotification, WS_EVENTS } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { WsEmitterService } from '../gateway/ws-emitter.service';
import { PushService } from './push.service';

const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  avatarUrl: true,
  bio: true,
  status: true,
  createdAt: true,
} as const;

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  actorId?: string;
  data?: {
    workspaceId?: string;
    channelId?: string;
    messageId?: string;
    conversationId?: string;
  };
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly wsEmitter: WsEmitterService,
    private readonly pushService: PushService,
  ) {}

  /**
   * Create a notification, honoring the user's per-scope preference and DND
   * schedule. Emits `notification:new` over WS and sends web push if the user
   * has registered devices. Returns null when suppressed by prefs.
   */
  async create(input: CreateNotificationInput): Promise<INotification | null> {
    if (await this.isSuppressed(input)) return null;

    const row = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        actorId: input.actorId,
        data: (input.data ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });

    const notification = await this.serialize(row.id);
    if (!notification) return null;

    const unreadCount = await this.unreadCount(input.userId);

    void this.wsEmitter.toUser(input.userId, WS_EVENTS.NOTIFICATION_NEW, {
      notification,
      unreadCount,
    });

    // Web push only when the user isn't actively connected (best-effort: we
    // always push; the SW dedupes against focused tabs)
    void this.pushService.pushToUser(input.userId, {
      title: input.title,
      body: input.body,
      data: input.data ?? {},
    });

    return notification;
  }

  /** Suppress based on account-wide + scoped preference level and DND window. */
  private async isSuppressed(input: CreateNotificationInput): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: input.userId },
      select: { dndStart: true, dndEnd: true },
    });
    if (user && this.inDndWindow(user.dndStart, user.dndEnd)) return true;

    // Mentions and DMs always notify unless the scope is fully muted/nothing.
    const prefs = await this.prisma.notificationPreference.findMany({
      where: { userId: input.userId },
    });
    const workspaceId = input.data?.workspaceId;
    const channelId = input.data?.channelId;

    const channelPref = prefs.find((p) => p.scopeType === 'channel' && p.scopeId === channelId);
    const workspacePref = prefs.find(
      (p) => p.scopeType === 'workspace' && p.scopeId === workspaceId,
    );
    const globalPref = prefs.find((p) => p.scopeType === null);
    const effective = channelPref ?? workspacePref ?? globalPref;

    if (!effective) return false;
    if (effective.muted || effective.level === 'nothing') {
      // DMs still break through 'nothing' unless explicitly muted
      return input.type !== 'DM' || effective.muted;
    }
    if (effective.level === 'mentions') {
      return !['MENTION', 'REPLY', 'DM'].includes(input.type);
    }
    return false;
  }

  private inDndWindow(start: string | null, end: string | null): boolean {
    if (!start || !end) return false;
    const now = new Date();
    const cur = now.getHours() * 60 + now.getMinutes();
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    const s = sh * 60 + sm;
    const e = eh * 60 + em;
    // Handles overnight windows (e.g. 22:00 → 08:00)
    return s <= e ? cur >= s && cur < e : cur >= s || cur < e;
  }

  // ── Center ──────────────────────────────────────────────────────────────────

  async list(userId: string, limit = 30, cursor?: string) {
    const rows = await this.prisma.notification.findMany({
      where: { userId },
      include: { }, // actor resolved separately below
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;

    const actorIds = [...new Set(page.map((r) => r.actorId).filter(Boolean) as string[])];
    const actors = actorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: PUBLIC_USER_SELECT,
        })
      : [];
    const actorMap = new Map(actors.map((a) => [a.id, a]));

    return {
      data: page.map((r) => this.toDto(r, r.actorId ? actorMap.get(r.actorId) ?? null : null)),
      cursor: hasMore ? page[page.length - 1].id : null,
      hasMore,
    };
  }

  unreadCount(userId: string) {
    return this.prisma.notification.count({ where: { userId, isRead: false } });
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
    return { read: true };
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { read: true };
  }

  // ── Preferences ───────────────────────────────────────────────────────────

  listPrefs(userId: string) {
    return this.prisma.notificationPreference.findMany({ where: { userId } });
  }

  async setPref(
    userId: string,
    input: { scopeType: 'workspace' | 'channel' | null; scopeId: string | null; level?: string; muted?: boolean },
  ) {
    // Nullable columns in the compound unique can't be targeted via upsert's
    // `where`, so find-then-create/update explicitly.
    const existing = await this.prisma.notificationPreference.findFirst({
      where: { userId, scopeType: input.scopeType, scopeId: input.scopeId },
    });
    if (existing) {
      return this.prisma.notificationPreference.update({
        where: { id: existing.id },
        data: {
          ...(input.level !== undefined ? { level: input.level } : {}),
          ...(input.muted !== undefined ? { muted: input.muted } : {}),
        },
      });
    }
    return this.prisma.notificationPreference.create({
      data: {
        userId,
        scopeType: input.scopeType,
        scopeId: input.scopeId,
        level: input.level ?? 'all',
        muted: input.muted ?? false,
      },
    });
  }

  async getDnd(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { dndStart: true, dndEnd: true },
    });
    return { dndStart: user?.dndStart ?? null, dndEnd: user?.dndEnd ?? null };
  }

  async setDnd(userId: string, dndStart: string | null, dndEnd: string | null) {
    await this.prisma.user.update({ where: { id: userId }, data: { dndStart, dndEnd } });
    return { dndStart, dndEnd };
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  private async serialize(id: string): Promise<INotification | null> {
    const row = await this.prisma.notification.findUnique({ where: { id } });
    if (!row) return null;
    const actor = row.actorId
      ? await this.prisma.user.findUnique({ where: { id: row.actorId }, select: PUBLIC_USER_SELECT })
      : null;
    return this.toDto(row, actor);
  }

  private toDto(
    row: Prisma.NotificationGetPayload<Record<string, never>>,
    actor: INotification['actor'],
  ): INotification {
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      data: (row.data as INotification['data']) ?? null,
      actor,
      isRead: row.isRead,
      createdAt: row.createdAt,
    };
  }
}
