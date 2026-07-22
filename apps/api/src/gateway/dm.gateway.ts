import { Logger } from '@nestjs/common';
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
import { User } from '@prisma/client';
import { Namespace, Socket } from 'socket.io';
import {
  IWsDmMarkRead,
  IWsDmSend,
  IWsDmTyping,
  IWsMessageDelete,
  IWsMessageEdit,
  WS_DM_EVENTS,
} from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { DirectMessagesService } from '../direct-messages/direct-messages.service';
import { WsAuthService } from './ws-auth.service';
import { WsEmitterService } from './ws-emitter.service';

type AuthedSocket = Socket & { data: { user: User } };

@WebSocketGateway({
  namespace: '/dm',
  cors: {
    origin: process.env.WEB_URL ?? 'http://localhost:3000',
    credentials: true,
  },
})
export class DmGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Namespace;

  private readonly logger = new Logger(DmGateway.name);

  constructor(
    private readonly wsAuth: WsAuthService,
    private readonly wsEmitter: WsEmitterService,
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly dmService: DirectMessagesService,
  ) {}

  afterInit(server: Namespace) {
    this.wsEmitter.setDmServer(server);

    // Authenticate in middleware so no event can arrive before auth completes
    server.use(async (socket, next) => {
      const user = await this.wsAuth.authenticate(socket as Socket);
      if (!user) return next(new Error('Unauthorized'));
      socket.data.user = user;
      next();
    });

    this.logger.log('DM gateway initialized');
  }

  async handleConnection(socket: Socket) {
    const user: User | undefined = socket.data.user;
    if (!user) {
      socket.disconnect(true);
      return;
    }

    // DM sockets are tracked under a separate key space to keep namespaces isolated
    await this.redis.addUserSocket(`dm:${user.id}`, socket.id);
    this.logger.debug(`DM socket connected: ${user.username} (${socket.id})`);
  }

  async handleDisconnect(socket: Socket) {
    const user: User | undefined = socket.data.user;
    if (!user) return;
    await this.redis.removeUserSocket(`dm:${user.id}`, socket.id);
  }

  // ── Messaging ────────────────────────────────────────────────────────────────

  @SubscribeMessage(WS_DM_EVENTS.DM_SEND)
  async onDmSend(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsDmSend) {
    const content = body.content?.trim() ?? '';
    if (content.length > 4000) {
      return { error: 'Message must be at most 4000 characters' };
    }
    if (!content && !body.attachmentIds?.length) {
      return { error: 'Message must have content or attachments' };
    }

    try {
      await this.redis.clearTyping(`dm:${body.conversationId}`, socket.data.user.id);
      await this.broadcastTyping(body.conversationId);

      const message = await this.dmService.sendMessage(body.conversationId, socket.data.user.id, content, {
        nonce: body.nonce,
        attachmentIds: body.attachmentIds,
      });
      return { message };
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  @SubscribeMessage(WS_DM_EVENTS.DM_EDIT)
  async onDmEdit(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsMessageEdit) {
    const content = body.content?.trim();
    if (!content || content.length > 4000) {
      return { error: 'Message must be between 1 and 4000 characters' };
    }

    try {
      const message = await this.dmService.editMessage(
        body.messageId,
        socket.data.user.id,
        content,
      );
      return { message };
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  @SubscribeMessage(WS_DM_EVENTS.DM_DELETE)
  async onDmDelete(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsMessageDelete) {
    try {
      return await this.dmService.deleteMessage(body.messageId, socket.data.user.id);
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  // ── Typing ───────────────────────────────────────────────────────────────────

  @SubscribeMessage(WS_DM_EVENTS.DM_TYPING_START)
  async onTypingStart(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsDmTyping) {
    try {
      await this.dmService.getParticipantOrThrow(body.conversationId, socket.data.user.id);
    } catch {
      return;
    }
    await this.redis.setTyping(`dm:${body.conversationId}`, socket.data.user.id);
    await this.broadcastTyping(body.conversationId);
  }

  @SubscribeMessage(WS_DM_EVENTS.DM_TYPING_STOP)
  async onTypingStop(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsDmTyping) {
    await this.redis.clearTyping(`dm:${body.conversationId}`, socket.data.user.id);
    await this.broadcastTyping(body.conversationId);
  }

  // ── Read state ───────────────────────────────────────────────────────────────

  @SubscribeMessage(WS_DM_EVENTS.DM_MARK_READ)
  async onMarkRead(@ConnectedSocket() socket: AuthedSocket, @MessageBody() body: IWsDmMarkRead) {
    try {
      return await this.dmService.markRead(
        body.conversationId,
        socket.data.user.id,
        body.messageId,
      );
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async broadcastTyping(conversationId: string) {
    const userIds = await this.redis.getTypingUsers(`dm:${conversationId}`);
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, username: true, displayName: true, avatarUrl: true },
        })
      : [];

    const payload = {
      conversationId,
      users: users.map((u) => ({
        userId: u.id,
        username: u.username,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl,
      })),
    };

    const participantIds = await this.dmService.getParticipantUserIds(conversationId);
    for (const userId of participantIds) {
      void this.wsEmitter.toUserDm(userId, WS_DM_EVENTS.DM_TYPING_UPDATE, payload);
    }
  }
}
