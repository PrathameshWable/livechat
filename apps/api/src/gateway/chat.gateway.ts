import { Logger, OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { User, UserStatus } from '@prisma/client';
import { Server, Socket } from 'socket.io';
import {
  IWsChannelJoin,
  IWsMarkRead,
  IWsMessageDelete,
  IWsMessageEdit,
  IWsMessageSend,
  IWsTyping,
  IWsWorkspaceJoin,
  WS_EVENTS,
} from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { MessagesService } from '../messages/messages.service';
import { WsAuthService } from './ws-auth.service';
import { WsEmitterService } from './ws-emitter.service';

type AuthedSocket = Socket & { data: { user: User } };

const PRESENCE_REFRESH_MS = 60_000;

@WebSocketGateway({
  cors: {
    origin: process.env.WEB_URL ?? 'http://localhost:3000',
    credentials: true,
  },
})
export class ChatGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(ChatGateway.name);
  private presenceInterval: NodeJS.Timeout | null = null;

  constructor(
    private readonly wsAuth: WsAuthService,
    private readonly wsEmitter: WsEmitterService,
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly messagesService: MessagesService,
  ) {}

  afterInit(server: Server) {
    this.wsEmitter.setChatServer(server);

    // Authenticate in middleware so no event can arrive before auth completes
    server.use(async (socket, next) => {
      const user = await this.wsAuth.authenticate(socket as Socket);
      if (!user) return next(new Error('Unauthorized'));
      socket.data.user = user;
      next();
    });

    // Keep presence keys alive while sockets stay connected
    this.presenceInterval = setInterval(async () => {
      const sockets = await server.fetchSockets();
      const userIds = new Set(sockets.map((s) => (s.data as { user?: User }).user?.id).filter(Boolean));
      for (const userId of userIds) {
        const current = await this.redis.getPresence(userId as string);
        await this.redis.setPresence(userId as string, current ?? UserStatus.ONLINE);
      }
    }, PRESENCE_REFRESH_MS);

    this.logger.log('Chat gateway initialized');
  }

  onModuleDestroy() {
    if (this.presenceInterval) clearInterval(this.presenceInterval);
  }

  // ── Connection lifecycle ─────────────────────────────────────────────────────

  async handleConnection(socket: Socket) {
    const user: User | undefined = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    await this.redis.addUserSocket(user.id, socket.id);

    const sockets = await this.redis.getUserSockets(user.id);
    if (sockets.length === 1) {
      // First device online — broadcast presence to every workspace they belong to
      const status = user.status === UserStatus.INVISIBLE ? UserStatus.OFFLINE : UserStatus.ONLINE;
      await this.redis.setPresence(user.id, status);
      await this.broadcastPresence(user.id, status);
    }

    this.logger.debug(`Socket connected: ${user.username} (${socket.id})`);
  }

  async handleDisconnect(socket: Socket) {
    const user: User | undefined = socket.data.user;
    if (!user) return;

    const remaining = await this.redis.removeUserSocket(user.id, socket.id);
    if (remaining === 0) {
      await this.redis.clearPresence(user.id);
      await this.broadcastPresence(user.id, UserStatus.OFFLINE);
    }

    this.logger.debug(`Socket disconnected: ${user.username} (${socket.id})`);
  }

  // ── Rooms ────────────────────────────────────────────────────────────────────

  @SubscribeMessage(WS_EVENTS.WORKSPACE_JOIN)
  async onWorkspaceJoin(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody() body: IWsWorkspaceJoin,
  ) {
    const { workspaceId } = body;
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: socket.data.user.id } },
    });
    if (!member) {
      return { error: 'Not a member of this workspace' };
    }

    await socket.join(`workspace:${workspaceId}`);

    const channels = await this.prisma.channel.findMany({
      where: { workspaceId },
      select: { id: true },
    });
    await Promise.all(channels.map((c) => socket.join(`channel:${c.id}`)));

    return { joined: workspaceId, channels: channels.length };
  }

  @SubscribeMessage(WS_EVENTS.WORKSPACE_LEAVE)
  async onWorkspaceLeave(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody() body: IWsWorkspaceJoin,
  ) {
    const { workspaceId } = body;
    await socket.leave(`workspace:${workspaceId}`);

    const channels = await this.prisma.channel.findMany({
      where: { workspaceId },
      select: { id: true },
    });
    await Promise.all(channels.map((c) => socket.leave(`channel:${c.id}`)));

    return { left: workspaceId };
  }

  @SubscribeMessage(WS_EVENTS.CHANNEL_JOIN)
  async onChannelJoin(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsChannelJoin) {
    const channel = await this.prisma.channel.findUnique({ where: { id: body.channelId } });
    if (!channel) return { error: 'Channel not found' };

    const member = await this.prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: { workspaceId: channel.workspaceId, userId: socket.data.user.id },
      },
    });
    if (!member) return { error: 'Not a member of this workspace' };

    await socket.join(`channel:${body.channelId}`);
    return { joined: body.channelId };
  }

  @SubscribeMessage(WS_EVENTS.CHANNEL_LEAVE)
  async onChannelLeave(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody() body: IWsChannelJoin,
  ) {
    await socket.leave(`channel:${body.channelId}`);
    return { left: body.channelId };
  }

  // ── Messaging ────────────────────────────────────────────────────────────────

  @SubscribeMessage(WS_EVENTS.MESSAGE_SEND)
  async onMessageSend(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsMessageSend) {
    const content = body.content?.trim() ?? '';
    if (content.length > 4000) {
      return { error: 'Message must be at most 4000 characters' };
    }
    if (!content && !body.attachmentIds?.length) {
      return { error: 'Message must have content or attachments' };
    }

    try {
      // Stop the sender's typing indicator alongside the send
      await this.redis.clearTyping(body.channelId, socket.data.user.id);
      await this.broadcastTyping(body.channelId);

      const message = await this.messagesService.create(body.channelId, socket.data.user.id, content, {
        nonce: body.nonce,
        attachmentIds: body.attachmentIds,
        parentId: body.parentId,
      });
      return { message };
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  @SubscribeMessage(WS_EVENTS.MESSAGE_EDIT)
  async onMessageEdit(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsMessageEdit) {
    const content = body.content?.trim();
    if (!content || content.length > 4000) {
      return { error: 'Message must be between 1 and 4000 characters' };
    }

    try {
      const message = await this.messagesService.edit(body.messageId, socket.data.user.id, content);
      return { message };
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  @SubscribeMessage(WS_EVENTS.MESSAGE_DELETE)
  async onMessageDelete(
    @ConnectedSocket() socket: AuthedSocket,
    @MessageBody() body: IWsMessageDelete,
  ) {
    try {
      return await this.messagesService.delete(body.messageId, socket.data.user.id);
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  // ── Typing indicators ────────────────────────────────────────────────────────

  @SubscribeMessage(WS_EVENTS.TYPING_START)
  async onTypingStart(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsTyping) {
    await this.redis.setTyping(body.channelId, socket.data.user.id);
    await this.broadcastTyping(body.channelId);
  }

  @SubscribeMessage(WS_EVENTS.TYPING_STOP)
  async onTypingStop(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsTyping) {
    await this.redis.clearTyping(body.channelId, socket.data.user.id);
    await this.broadcastTyping(body.channelId);
  }

  // ── Unread ───────────────────────────────────────────────────────────────────

  @SubscribeMessage(WS_EVENTS.CHANNEL_MARK_READ)
  async onMarkRead(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsMarkRead) {
    try {
      await this.messagesService.markRead(body.channelId, socket.data.user.id, body.messageId);
      return { read: true };
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async broadcastTyping(channelId: string) {
    const userIds = await this.redis.getTypingUsers(channelId);
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, username: true, displayName: true, avatarUrl: true },
        })
      : [];

    this.server.to(`channel:${channelId}`).emit(WS_EVENTS.TYPING_UPDATE, {
      channelId,
      users: users.map((u) => ({
        userId: u.id,
        username: u.username,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
      })),
    });
  }

  private async broadcastPresence(userId: string, status: UserStatus) {
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId },
      select: { workspaceId: true },
    });
    for (const { workspaceId } of memberships) {
      this.server
        .to(`workspace:${workspaceId}`)
        .emit(WS_EVENTS.PRESENCE_UPDATE, { userId, status });
    }
  }
}
