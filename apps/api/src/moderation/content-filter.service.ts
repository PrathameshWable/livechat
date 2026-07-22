import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WordFilterAction } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

export interface FilterVerdict {
  allowed: boolean;
  reason?: string;
  flagged?: boolean; // allowed but recorded for review
}

const FLOOD_WINDOW_SEC = 5;
const FLOOD_MAX = 6; // messages per window before we throttle
const DUP_WINDOW_SEC = 30;

/**
 * Pre-send content moderation: word filters, anti-spam flood/duplicate
 * detection, and an optional external toxicity classifier.
 *
 * The toxicity classifier is pluggable: set MODERATION_API_URL to a service
 * that accepts `POST { text }` and returns `{ verdict: "SAFE" | "FLAG" | "BLOCK" }`.
 * When unset, only word filters and anti-spam run.
 */
@Injectable()
export class ContentFilterService {
  private readonly logger = new Logger(ContentFilterService.name);
  private readonly moderationUrl: string | undefined;
  private readonly moderationKey: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    configService: ConfigService,
  ) {
    this.moderationUrl = configService.get<string>('MODERATION_API_URL') || undefined;
    this.moderationKey = configService.get<string>('MODERATION_API_KEY') || undefined;
    if (this.moderationUrl) {
      this.logger.log('External toxicity classifier enabled');
    } else {
      this.logger.warn('MODERATION_API_URL not set — toxicity classification disabled');
    }
  }

  /** Runs all checks. Returns whether the message may be sent. */
  async check(workspaceId: string, userId: string, content: string): Promise<FilterVerdict> {
    if (!content.trim()) return { allowed: true };

    // 1. Anti-spam: flood + duplicate
    const spam = await this.checkSpam(userId, content);
    if (!spam.allowed) return spam;

    // 2. Word filters (workspace-configured)
    const word = await this.checkWordFilters(workspaceId, content);
    if (!word.allowed) return word;

    // 3. External toxicity classifier (optional; failures never block sending)
    let flagged = word.flagged;
    if (this.moderationUrl) {
      const tox = await this.checkToxicity(content).catch(() => null);
      if (tox?.toxic) {
        if (tox.severe) return { allowed: false, reason: 'Message flagged as harmful content' };
        flagged = true;
      }
    }

    return { allowed: true, flagged };
  }

  private async checkSpam(userId: string, content: string): Promise<FilterVerdict> {
    const floodKey = `flood:${userId}`;
    const count = await this.redis.incrementWithExpiry(floodKey, FLOOD_WINDOW_SEC);
    if (count > FLOOD_MAX) {
      return { allowed: false, reason: 'You are sending messages too quickly. Slow down.' };
    }

    const dupKey = `dup:${userId}`;
    const last = await this.redis.get(dupKey);
    const normalized = content.trim().toLowerCase();
    if (last === normalized) {
      return { allowed: false, reason: 'Please do not send the same message repeatedly.' };
    }
    await this.redis.set(dupKey, normalized, 'EX', DUP_WINDOW_SEC);

    return { allowed: true };
  }

  private async checkWordFilters(workspaceId: string, content: string): Promise<FilterVerdict> {
    const filters = await this.prisma.wordFilter.findMany({ where: { workspaceId } });
    if (!filters.length) return { allowed: true };

    const lower = content.toLowerCase();
    let flagged = false;
    for (const f of filters) {
      let hit = false;
      if (f.isRegex) {
        try {
          hit = new RegExp(f.pattern, 'i').test(content);
        } catch {
          hit = false; // invalid regex — skip
        }
      } else {
        hit = lower.includes(f.pattern.toLowerCase());
      }
      if (hit) {
        if (f.action === WordFilterAction.BLOCK) {
          return { allowed: false, reason: 'Your message contains filtered content.' };
        }
        flagged = true;
      }
    }
    return { allowed: true, flagged };
  }

  /**
   * Calls the configured moderation endpoint. Expects a JSON body of
   * `{ verdict: "SAFE" | "FLAG" | "BLOCK" }`. Times out at 5s and never throws
   * into the send path.
   */
  private async checkToxicity(content: string): Promise<{ toxic: boolean; severe: boolean }> {
    if (!this.moderationUrl) return { toxic: false, severe: false };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(this.moderationUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(this.moderationKey ? { Authorization: `Bearer ${this.moderationKey}` } : {}),
        },
        body: JSON.stringify({ text: content.slice(0, 2000) }),
      });
      if (!res.ok) return { toxic: false, severe: false };
      const data = (await res.json()) as { verdict?: string };
      const verdict = (data.verdict ?? 'SAFE').toUpperCase();
      return { toxic: verdict !== 'SAFE', severe: verdict === 'BLOCK' };
    } finally {
      clearTimeout(timer);
    }
  }
}
