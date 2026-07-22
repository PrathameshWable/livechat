import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService extends Redis implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  constructor(private readonly configService: ConfigService) {
    super(configService.get<string>('REDIS_URL', 'redis://localhost:6379'), {
      lazyConnect: true,
      retryStrategy: (times) => Math.min(times * 100, 3000),
    });

    this.on('error', (err) => this.logger.error('Redis error', err));
  }

  async onModuleInit() {
    await this.connect();
    this.logger.log('Redis connected');
  }

  async onModuleDestroy() {
    await this.quit();
  }

  // ── Session helpers ──────────────────────────────────────────────────────────

  async setSession(sessionId: string, userId: string, ttlSeconds: number): Promise<void> {
    await this.set(`session:${sessionId}`, userId, 'EX', ttlSeconds);
  }

  async getSession(sessionId: string): Promise<string | null> {
    return this.get(`session:${sessionId}`);
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.del(`session:${sessionId}`);
  }

  async deleteAllUserSessions(userId: string): Promise<void> {
    const keys = await this.keys(`session:*`);
    for (const key of keys) {
      const uid = await this.get(key);
      if (uid === userId) await this.del(key);
    }
  }

  // ── Refresh token helpers ────────────────────────────────────────────────────

  async setRefreshToken(
    sessionId: string,
    hashedToken: string,
    ttlSeconds: number,
  ): Promise<void> {
    await this.set(`refresh:${sessionId}`, hashedToken, 'EX', ttlSeconds);
  }

  async getRefreshToken(sessionId: string): Promise<string | null> {
    return this.get(`refresh:${sessionId}`);
  }

  async deleteRefreshToken(sessionId: string): Promise<void> {
    await this.del(`refresh:${sessionId}`);
  }

  // ── Rate limit helpers ───────────────────────────────────────────────────────

  async incrementWithExpiry(key: string, ttlSeconds: number): Promise<number> {
    const pipeline = this.pipeline();
    pipeline.incr(key);
    pipeline.expire(key, ttlSeconds);
    const results = await pipeline.exec();
    return (results?.[0]?.[1] as number) ?? 0;
  }

  // ── Presence helpers ─────────────────────────────────────────────────────────

  async setPresence(userId: string, status: string, ttlSeconds = 90): Promise<void> {
    await this.set(`presence:${userId}`, status, 'EX', ttlSeconds);
  }

  async getPresence(userId: string): Promise<string | null> {
    return this.get(`presence:${userId}`);
  }

  async clearPresence(userId: string): Promise<void> {
    await this.del(`presence:${userId}`);
  }

  async getPresenceMany(userIds: string[]): Promise<Record<string, string | null>> {
    if (userIds.length === 0) return {};
    const values = await this.mget(userIds.map((id) => `presence:${id}`));
    return Object.fromEntries(userIds.map((id, i) => [id, values[i]]));
  }

  // ── Socket tracking (userId → socketIds) ─────────────────────────────────────

  async addUserSocket(userId: string, socketId: string): Promise<void> {
    await this.sadd(`user:sockets:${userId}`, socketId);
  }

  /** Removes a socket and returns the number of remaining sockets for the user. */
  async removeUserSocket(userId: string, socketId: string): Promise<number> {
    await this.srem(`user:sockets:${userId}`, socketId);
    return this.scard(`user:sockets:${userId}`);
  }

  async getUserSockets(userId: string): Promise<string[]> {
    return this.smembers(`user:sockets:${userId}`);
  }

  // ── Typing indicators (channel/conversation scoped) ──────────────────────────

  private static readonly TYPING_TTL_MS = 5000;

  async setTyping(scopeKey: string, userId: string): Promise<void> {
    await this.zadd(`typing:${scopeKey}`, Date.now(), userId);
  }

  async clearTyping(scopeKey: string, userId: string): Promise<void> {
    await this.zrem(`typing:${scopeKey}`, userId);
  }

  /** Returns userIds currently typing, pruning entries older than 5 seconds. */
  async getTypingUsers(scopeKey: string): Promise<string[]> {
    const key = `typing:${scopeKey}`;
    const cutoff = Date.now() - RedisService.TYPING_TTL_MS;
    const pipeline = this.pipeline();
    pipeline.zremrangebyscore(key, 0, cutoff);
    pipeline.zrange(key, 0, -1);
    const results = await pipeline.exec();
    return (results?.[1]?.[1] as string[]) ?? [];
  }
}
