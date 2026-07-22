import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: this.configService.get('MAIL_HOST', 'localhost'),
      port: this.configService.get<number>('MAIL_PORT', 1025),
      secure: this.configService.get('MAIL_SECURE') === 'true',
      auth:
        this.configService.get('MAIL_USER')
          ? {
              user: this.configService.get('MAIL_USER'),
              pass: this.configService.get('MAIL_PASS'),
            }
          : undefined,
    });
  }

  private async send(to: string, subject: string, html: string): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: this.configService.get('MAIL_FROM', '"LiveChat" <noreply@livechat.dev>'),
        to,
        subject,
        html,
      });
    } catch (err) {
      this.logger.error(`Failed to send email to ${to}`, err);
      throw err;
    }
  }

  async sendVerificationEmail(email: string, token: string, username: string): Promise<void> {
    const webUrl = this.configService.get('WEB_URL', 'http://localhost:3000');
    const url = `${webUrl}/verify-email?token=${token}`;

    await this.send(
      email,
      'Verify your LiveChat account',
      `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Welcome to LiveChat, ${username}!</h2>
          <p>Please verify your email address by clicking the button below.</p>
          <a href="${url}" style="display:inline-block; padding:12px 24px; background:#6366f1; color:#fff; text-decoration:none; border-radius:6px; font-weight:bold;">
            Verify Email
          </a>
          <p style="margin-top:16px; color:#666;">This link expires in 24 hours.</p>
          <p style="color:#999; font-size:12px;">If you didn't create an account, you can safely ignore this email.</p>
        </div>
      `,
    );
  }

  async sendPasswordResetEmail(email: string, token: string, username: string): Promise<void> {
    const webUrl = this.configService.get('WEB_URL', 'http://localhost:3000');
    const url = `${webUrl}/reset-password?token=${token}`;

    await this.send(
      email,
      'Reset your LiveChat password',
      `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Password Reset Request</h2>
          <p>Hi ${username}, we received a request to reset your password.</p>
          <a href="${url}" style="display:inline-block; padding:12px 24px; background:#6366f1; color:#fff; text-decoration:none; border-radius:6px; font-weight:bold;">
            Reset Password
          </a>
          <p style="margin-top:16px; color:#666;">This link expires in 1 hour.</p>
          <p style="color:#999; font-size:12px;">If you didn't request a password reset, you can safely ignore this email.</p>
        </div>
      `,
    );
  }

  async sendTwoFactorCode(email: string, code: string, username: string): Promise<void> {
    await this.send(
      email,
      'Your LiveChat login code',
      `
        <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Two-Factor Authentication</h2>
          <p>Hi ${username}, your login verification code is:</p>
          <div style="font-size:36px; font-weight:bold; letter-spacing:8px; text-align:center; padding:24px; background:#f3f4f6; border-radius:8px; margin:16px 0;">
            ${code}
          </div>
          <p style="color:#666;">This code expires in 5 minutes.</p>
        </div>
      `,
    );
  }
}
