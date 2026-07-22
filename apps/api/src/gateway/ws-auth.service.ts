import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import { Socket } from 'socket.io';
import { IJwtPayload } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

/**
 * Authenticates Socket.io connections using the JWT access token supplied in
 * the handshake (`auth.token`). Mirrors the HTTP JwtStrategy validation.
 */
@Injectable()
export class WsAuthService {
  private readonly logger = new Logger(WsAuthService.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async authenticate(socket: Socket): Promise<User | null> {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ??
        this.extractBearer(socket.handshake.headers.authorization);

      if (!token) return null;

      const payload = await this.jwtService.verifyAsync<IJwtPayload>(token, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
      });

      const sessionUserId = await this.redis.getSession(payload.sessionId);
      if (!sessionUserId || sessionUserId !== payload.sub) return null;

      const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
      if (!user || user.isBanned) return null;

      return user;
    } catch (err) {
      this.logger.debug(`Socket auth failed: ${(err as Error).message}`);
      return null;
    }
  }

  private extractBearer(header?: string): string | undefined {
    if (header?.startsWith('Bearer ')) return header.slice(7);
    return undefined;
  }
}
