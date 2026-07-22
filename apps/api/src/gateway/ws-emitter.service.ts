import { Injectable } from '@nestjs/common';
import { Namespace, Server } from 'socket.io';
import { RedisService } from '../redis/redis.service';

/**
 * Holds references to the Socket.io servers (set by the gateways at init) so
 * feature services can broadcast real-time events without importing the
 * gateway module (avoids circular dependencies).
 */
@Injectable()
export class WsEmitterService {
  private chatServer: Server | null = null;
  private dmServer: Namespace | Server | null = null;

  constructor(private readonly redis: RedisService) {}

  setChatServer(server: Server) {
    this.chatServer = server;
  }

  setDmServer(server: Namespace | Server) {
    this.dmServer = server;
  }

  // ── Chat namespace ───────────────────────────────────────────────────────────

  toChannel(channelId: string, event: string, payload: unknown) {
    this.chatServer?.to(`channel:${channelId}`).emit(event, payload);
  }

  toWorkspace(workspaceId: string, event: string, payload: unknown) {
    this.chatServer?.to(`workspace:${workspaceId}`).emit(event, payload);
  }

  /** Emit to every connected socket of a specific user (chat namespace). */
  async toUser(userId: string, event: string, payload: unknown) {
    if (!this.chatServer) return;
    const socketIds = await this.redis.getUserSockets(userId);
    for (const id of socketIds) {
      this.chatServer.to(id).emit(event, payload);
    }
  }

  // ── DM namespace ─────────────────────────────────────────────────────────────

  /** Emit to every connected DM-namespace socket of a specific user. */
  async toUserDm(userId: string, event: string, payload: unknown) {
    if (!this.dmServer) return;
    const socketIds = await this.redis.getUserSockets(`dm:${userId}`);
    for (const id of socketIds) {
      this.dmServer.to(id).emit(event, payload);
    }
  }
}
