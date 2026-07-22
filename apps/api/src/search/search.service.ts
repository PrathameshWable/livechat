import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Meilisearch, Index } from 'meilisearch/dist/index';
import { ISearchFilters, ISearchHit, ISearchResponse } from '@livechat/shared';
import { PrismaService } from '../prisma/prisma.service';

const MESSAGES_INDEX = 'messages';

interface MessageDoc {
  id: string;
  channelId: string;
  workspaceId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  channelName: string;
  content: string;
  hasAttachments: boolean;
  createdAt: number;
}

/**
 * Full-text message search backed by Meilisearch. Indexing is best-effort and
 * fire-and-forget from the message lifecycle — search being down never blocks
 * sending or editing a message.
 */
@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);
  private client: Meilisearch | null = null;
  private index: Index<MessageDoc> | null = null;
  private ready = false;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit() {
    const host = this.configService.get<string>('MEILI_HOST');
    if (!host) {
      this.logger.warn('MEILI_HOST not set — search is disabled');
      return;
    }
    // meilisearch ships ESM-only; use a native dynamic import that TS's
    // commonjs target won't down-level to require() (which would fail on ESM).
    const mod = (await (Function('return import("meilisearch")')() as Promise<
      typeof import('meilisearch/dist/index')
    >)) as { Meilisearch: typeof Meilisearch };
    this.client = new mod.Meilisearch({
      host,
      apiKey: this.configService.get<string>('MEILI_MASTER_KEY'),
    });

    try {
      await this.client.createIndex(MESSAGES_INDEX, { primaryKey: 'id' }).catch(() => {});
      const index = this.client.index<MessageDoc>(MESSAGES_INDEX);
      this.index = index;
      await index.updateSettings({
        searchableAttributes: ['content', 'authorName', 'channelName'],
        filterableAttributes: [
          'workspaceId',
          'channelId',
          'authorId',
          'hasAttachments',
          'createdAt',
        ],
        sortableAttributes: ['createdAt'],
      });
      this.ready = true;
      this.logger.log('Meilisearch index ready');
    } catch (err) {
      this.logger.error(`Meilisearch init failed: ${(err as Error).message}`);
    }
  }

  get enabled() {
    return this.ready && !!this.index;
  }

  // ── Indexing (fire-and-forget) ────────────────────────────────────────────

  indexMessage(doc: MessageDoc) {
    if (!this.enabled) return;
    void this.index!.addDocuments([doc]).catch((err: unknown) =>
      this.logger.debug(`index add failed: ${(err as Error).message}`),
    );
  }

  updateIndexedContent(messageId: string, content: string) {
    if (!this.enabled) return;
    void this.index!.updateDocuments([{ id: messageId, content } as MessageDoc]).catch(() => {});
  }

  removeMessage(messageId: string) {
    if (!this.enabled) return;
    void this.index!.deleteDocument(messageId).catch(() => {});
  }

  // ── Query ─────────────────────────────────────────────────────────────────

  async search(
    userId: string,
    query: string,
    filters: ISearchFilters,
    limit = 25,
  ): Promise<ISearchResponse> {
    if (!this.enabled) return { hits: [], total: 0, processingTimeMs: 0 };

    // Restrict to workspaces the user belongs to (never leak across tenants)
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId },
      select: { workspaceId: true },
    });
    const allowedWorkspaces = memberships.map((m) => m.workspaceId);
    if (!allowedWorkspaces.length) return { hits: [], total: 0, processingTimeMs: 0 };

    const filterClauses: string[] = [];
    if (filters.workspaceId && allowedWorkspaces.includes(filters.workspaceId)) {
      filterClauses.push(`workspaceId = "${filters.workspaceId}"`);
    } else {
      filterClauses.push(`workspaceId IN [${allowedWorkspaces.map((w) => `"${w}"`).join(', ')}]`);
    }
    if (filters.channelId) filterClauses.push(`channelId = "${filters.channelId}"`);
    if (filters.authorId) filterClauses.push(`authorId = "${filters.authorId}"`);
    if (filters.hasFile) filterClauses.push('hasAttachments = true');
    if (filters.after) filterClauses.push(`createdAt >= ${new Date(filters.after).getTime()}`);
    if (filters.before) filterClauses.push(`createdAt <= ${new Date(filters.before).getTime()}`);

    const result = await this.index!.search(query, {
      filter: filterClauses.join(' AND '),
      limit,
      sort: ['createdAt:desc'],
      attributesToHighlight: ['content'],
      highlightPreTag: '<mark>',
      highlightPostTag: '</mark>',
    });

    const hits: ISearchHit[] = result.hits.map((h: MessageDoc) => ({
      id: h.id,
      channelId: h.channelId,
      workspaceId: h.workspaceId,
      authorId: h.authorId,
      authorName: h.authorName,
      authorAvatar: h.authorAvatar,
      channelName: h.channelName,
      content: h.content,
      highlighted: (h as unknown as { _formatted?: MessageDoc })._formatted?.content ?? h.content,
      hasAttachments: h.hasAttachments,
      createdAt: h.createdAt,
    }));

    return {
      hits,
      total: result.estimatedTotalHits ?? hits.length,
      processingTimeMs: result.processingTimeMs,
    };
  }

  /** Admin/dev utility: (re)index all existing messages for a workspace. */
  async reindexWorkspace(workspaceId: string) {
    if (!this.enabled) return { indexed: 0 };
    const messages = await this.prisma.message.findMany({
      where: { channel: { workspaceId }, isDeleted: false },
      include: {
        author: { select: { username: true, displayName: true, avatarUrl: true } },
        channel: { select: { name: true, workspaceId: true } },
        attachments: { select: { id: true }, take: 1 },
      },
    });
    const docs: MessageDoc[] = messages.map((m) => ({
      id: m.id,
      channelId: m.channelId,
      workspaceId: m.channel.workspaceId,
      authorId: m.authorId,
      authorName: m.author.displayName ?? m.author.username,
      authorAvatar: m.author.avatarUrl,
      channelName: m.channel.name,
      content: m.content,
      hasAttachments: m.attachments.length > 0,
      createdAt: m.createdAt.getTime(),
    }));
    if (docs.length) await this.index!.addDocuments(docs);
    return { indexed: docs.length };
  }
}
