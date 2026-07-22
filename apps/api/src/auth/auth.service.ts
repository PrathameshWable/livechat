import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { User } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';
import * as otplib from 'otplib';
import * as QRCode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { MailService } from '../mail/mail.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { IOAuthProfile, IJwtPayload } from '@livechat/shared';

const BCRYPT_ROUNDS = 12;
const ACCESS_TOKEN_EXPIRY_SECONDS = 15 * 60; // 15 min
const REFRESH_TOKEN_EXPIRY_SECONDS = 7 * 24 * 60 * 60; // 7 days
const VERIFICATION_TOKEN_EXPIRY_HOURS = 24;
const PASSWORD_RESET_EXPIRY_HOURS = 1;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly mail: MailService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  // ── Register ────────────────────────────────────────────────────────────────

  async register(dto: RegisterDto, ipAddress?: string) {
    const [existingEmail, existingUsername] = await Promise.all([
      this.prisma.user.findUnique({ where: { email: dto.email } }),
      this.prisma.user.findUnique({ where: { username: dto.username } }),
    ]);

    if (existingEmail) throw new ConflictException('Email already in use');
    if (existingUsername) throw new ConflictException('Username already taken');

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        username: dto.username,
        displayName: dto.username,
        passwordHash,
      },
    });

    await this.sendVerificationEmail(user);

    return { message: 'Account created. Please verify your email.' };
  }

  // ── Login ────────────────────────────────────────────────────────────────────

  async login(dto: LoginDto, userAgent?: string, ipAddress?: string) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) throw new UnauthorizedException('Invalid email or password');

    if (user.isBanned) throw new UnauthorizedException('Account suspended');

    if (user.twoFactorEnabled) {
      if (!dto.totpCode) {
        return { requiresTwoFactor: true };
      }
      const isValidTotp = otplib.authenticator.verify({
        token: dto.totpCode,
        secret: user.twoFactorSecret!,
      });
      if (!isValidTotp) throw new UnauthorizedException('Invalid 2FA code');
    }

    return this.createSession(user, userAgent, ipAddress);
  }

  // ── OAuth ────────────────────────────────────────────────────────────────────

  async oauthLogin(profile: IOAuthProfile, userAgent?: string, ipAddress?: string) {
    let oauthAccount = await this.prisma.oAuthAccount.findUnique({
      where: { provider_providerId: { provider: profile.provider.toUpperCase() as any, providerId: profile.providerId } },
      include: { user: true },
    });

    if (oauthAccount) {
      return this.createSession(oauthAccount.user, userAgent, ipAddress);
    }

    // Check if email already registered
    let user = await this.prisma.user.findUnique({ where: { email: profile.email } });

    if (!user) {
      const username = await this.generateUniqueUsername(profile.username);
      user = await this.prisma.user.create({
        data: {
          email: profile.email,
          username,
          displayName: profile.displayName ?? username,
          avatarUrl: profile.avatarUrl,
          isVerified: true, // OAuth emails are pre-verified
        },
      });
    }

    await this.prisma.oAuthAccount.create({
      data: {
        userId: user.id,
        provider: profile.provider.toUpperCase() as any,
        providerId: profile.providerId,
      },
    });

    return this.createSession(user, userAgent, ipAddress);
  }

  // ── Refresh ──────────────────────────────────────────────────────────────────

  async refreshTokens(user: User & { sessionId: string }, userAgent?: string) {
    return this.createSession(user, userAgent, undefined, user.sessionId);
  }

  // ── Logout ───────────────────────────────────────────────────────────────────

  async logout(sessionId: string) {
    await Promise.all([
      this.redis.deleteSession(sessionId),
      this.redis.deleteRefreshToken(sessionId),
      this.prisma.session.deleteMany({ where: { id: sessionId } }),
    ]);
  }

  async logoutAll(userId: string) {
    await Promise.all([
      this.redis.deleteAllUserSessions(userId),
      this.prisma.session.deleteMany({ where: { userId } }),
    ]);
  }

  // ── Email Verification ────────────────────────────────────────────────────────

  async verifyEmail(token: string) {
    const record = await this.prisma.emailVerificationToken.findUnique({ where: { token } });
    if (!record) throw new BadRequestException('Invalid verification token');
    if (record.expiresAt < new Date()) throw new BadRequestException('Verification token expired');

    await Promise.all([
      this.prisma.user.update({ where: { id: record.userId }, data: { isVerified: true } }),
      this.prisma.emailVerificationToken.delete({ where: { token } }),
    ]);

    return { message: 'Email verified successfully' };
  }

  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.isVerified) throw new BadRequestException('Email already verified');
    await this.sendVerificationEmail(user);
    return { message: 'Verification email sent' };
  }

  // ── Password Reset ────────────────────────────────────────────────────────────

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Always return success to prevent email enumeration
    if (!user) return { message: 'If that email exists, a reset link has been sent.' };

    await this.prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });

    const token = uuidv4();
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_EXPIRY_HOURS * 3600 * 1000);

    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, token, expiresAt },
    });

    await this.mail.sendPasswordResetEmail(user.email, token, user.username);
    return { message: 'If that email exists, a reset link has been sent.' };
  }

  async resetPassword(token: string, newPassword: string) {
    const record = await this.prisma.passwordResetToken.findUnique({ where: { token } });
    if (!record || record.usedAt) throw new BadRequestException('Invalid or expired reset token');
    if (record.expiresAt < new Date()) throw new BadRequestException('Reset token expired');

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

    await Promise.all([
      this.prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      this.prisma.passwordResetToken.update({ where: { token }, data: { usedAt: new Date() } }),
      this.logoutAll(record.userId), // Invalidate all sessions on password reset
    ]);

    return { message: 'Password reset successfully' };
  }

  // ── Two-Factor Auth ───────────────────────────────────────────────────────────

  async setupTwoFactor(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.twoFactorEnabled) throw new BadRequestException('2FA already enabled');

    const secret = otplib.authenticator.generateSecret();
    const otpAuthUrl = otplib.authenticator.keyuri(user.email, 'LiveChat', secret);
    const qrCodeDataUrl = await QRCode.toDataURL(otpAuthUrl);

    // Store secret temporarily (not enabled until verified)
    await this.prisma.user.update({ where: { id: userId }, data: { twoFactorSecret: secret } });

    return { secret, qrCode: qrCodeDataUrl };
  }

  async enableTwoFactor(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.twoFactorSecret) throw new BadRequestException('2FA setup not initiated');

    const isValid = otplib.authenticator.verify({ token: code, secret: user.twoFactorSecret });
    if (!isValid) throw new BadRequestException('Invalid TOTP code');

    await this.prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: true } });
    return { message: '2FA enabled successfully' };
  }

  async disableTwoFactor(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.twoFactorEnabled) throw new BadRequestException('2FA is not enabled');

    const isValid = otplib.authenticator.verify({ token: code, secret: user.twoFactorSecret! });
    if (!isValid) throw new BadRequestException('Invalid TOTP code');

    await this.prisma.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: false, twoFactorSecret: null },
    });
    return { message: '2FA disabled successfully' };
  }

  // ── Sessions ─────────────────────────────────────────────────────────────────

  async getSessions(userId: string) {
    return this.prisma.session.findMany({
      where: { userId },
      orderBy: { lastUsedAt: 'desc' },
    });
  }

  async revokeSession(userId: string, sessionId: string) {
    const session = await this.prisma.session.findFirst({ where: { id: sessionId, userId } });
    if (!session) throw new NotFoundException('Session not found');

    await Promise.all([
      this.redis.deleteSession(sessionId),
      this.redis.deleteRefreshToken(sessionId),
      this.prisma.session.delete({ where: { id: sessionId } }),
    ]);

    return { message: 'Session revoked' };
  }

  // ── Private Helpers ───────────────────────────────────────────────────────────

  private async createSession(
    user: User,
    userAgent?: string,
    ipAddress?: string,
    existingSessionId?: string,
  ) {
    const sessionId = existingSessionId ?? uuidv4();

    if (!existingSessionId) {
      await this.prisma.session.create({
        data: { id: sessionId, userId: user.id, userAgent, ipAddress },
      });
    } else {
      await this.prisma.session.update({
        where: { id: sessionId },
        data: { lastUsedAt: new Date() },
      });
    }

    const payload: IJwtPayload = { sub: user.id, email: user.email, sessionId };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, {
        secret: this.config.get('JWT_ACCESS_SECRET'),
        expiresIn: ACCESS_TOKEN_EXPIRY_SECONDS,
      }),
      this.jwt.signAsync(payload, {
        secret: this.config.get('JWT_REFRESH_SECRET'),
        expiresIn: REFRESH_TOKEN_EXPIRY_SECONDS,
      }),
    ]);

    const hashedRefresh = await bcrypt.hash(refreshToken, BCRYPT_ROUNDS);

    await Promise.all([
      this.redis.setSession(sessionId, user.id, REFRESH_TOKEN_EXPIRY_SECONDS),
      this.redis.setRefreshToken(sessionId, hashedRefresh, REFRESH_TOKEN_EXPIRY_SECONDS),
    ]);

    const { passwordHash, twoFactorSecret, ...safeUser } = user;

    return {
      user: safeUser,
      tokens: { accessToken, expiresIn: ACCESS_TOKEN_EXPIRY_SECONDS },
      refreshToken,
      sessionId,
    };
  }

  private async sendVerificationEmail(user: User) {
    await this.prisma.emailVerificationToken.deleteMany({ where: { userId: user.id } });

    const token = uuidv4();
    const expiresAt = new Date(Date.now() + VERIFICATION_TOKEN_EXPIRY_HOURS * 3600 * 1000);

    await this.prisma.emailVerificationToken.create({
      data: { userId: user.id, token, expiresAt },
    });

    await this.mail.sendVerificationEmail(user.email, token, user.username);
  }

  private async generateUniqueUsername(base: string): Promise<string> {
    let username = base.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 28);
    let suffix = 0;
    while (await this.prisma.user.findUnique({ where: { username } })) {
      suffix++;
      username = `${base.slice(0, 28)}_${suffix}`;
    }
    return username;
  }
}
