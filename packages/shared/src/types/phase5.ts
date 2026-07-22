import { IPublicUser } from './user';

// ─── Search ──────────────────────────────────────────────────────────────────

export interface ISearchFilters {
  workspaceId?: string;
  channelId?: string;
  authorId?: string;
  hasFile?: boolean;
  before?: string; // ISO date
  after?: string; // ISO date
}

export interface ISearchHit {
  id: string;
  channelId: string;
  workspaceId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  channelName: string;
  content: string;
  /** content with <mark> tags around matched terms (Meili highlight) */
  highlighted: string;
  hasAttachments: boolean;
  createdAt: number; // epoch ms
}

export interface ISearchResponse {
  hits: ISearchHit[];
  total: number;
  processingTimeMs: number;
  semantic?: boolean;
}

export interface ISavedSearch {
  id: string;
  name: string;
  query: string;
  filters: ISearchFilters | null;
  createdAt: Date;
}

// ─── Notifications ───────────────────────────────────────────────────────────

export type NotificationType =
  | 'MENTION'
  | 'REPLY'
  | 'DM'
  | 'REACTION'
  | 'WORKSPACE_INVITE'
  | 'MODERATION'
  | 'SYSTEM';

export interface INotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: {
    workspaceId?: string;
    channelId?: string;
    messageId?: string;
    conversationId?: string;
  } | null;
  actor: IPublicUser | null;
  isRead: boolean;
  createdAt: Date;
}

export type NotificationLevel = 'all' | 'mentions' | 'nothing';

export interface INotificationPreference {
  scopeType: 'workspace' | 'channel' | null;
  scopeId: string | null;
  level: NotificationLevel;
  muted: boolean;
}

export interface IDndSchedule {
  dndStart: string | null; // "HH:MM"
  dndEnd: string | null;
}

export interface IPushPublicKey {
  publicKey: string;
}

// ─── Moderation — permissions ────────────────────────────────────────────────

/**
 * Permission bits (stored as a decimal string of a bitmask so the app layer
 * can use BigInt). Base MemberRole still gates ownership-level actions.
 */
export const PERMISSIONS = {
  VIEW_CHANNELS: 1n << 0n,
  SEND_MESSAGES: 1n << 1n,
  MANAGE_MESSAGES: 1n << 2n, // delete others' messages, pin
  MANAGE_CHANNELS: 1n << 3n,
  MANAGE_ROLES: 1n << 4n,
  KICK_MEMBERS: 1n << 5n,
  BAN_MEMBERS: 1n << 6n,
  TIMEOUT_MEMBERS: 1n << 7n,
  MANAGE_WORKSPACE: 1n << 8n,
  VIEW_AUDIT_LOG: 1n << 9n,
  MANAGE_WORD_FILTER: 1n << 10n,
  RESOLVE_REPORTS: 1n << 11n,
  MENTION_EVERYONE: 1n << 12n,
} as const;

export type PermissionName = keyof typeof PERMISSIONS;

export const ALL_PERMISSIONS = Object.values(PERMISSIONS).reduce((a, b) => a | b, 0n);

export interface IWorkspaceRole {
  id: string;
  name: string;
  color: string | null;
  permissions: string; // decimal bitmask string
  position: number;
}

export interface IPermissionSummary {
  /** effective permission bitmask as a decimal string */
  permissions: string;
  /** resolved list of permission names for convenience */
  names: PermissionName[];
}

// ─── Moderation — filters, reports, actions, audit ───────────────────────────

export type WordFilterAction = 'FLAG' | 'BLOCK';

export interface IWordFilter {
  id: string;
  pattern: string;
  isRegex: boolean;
  action: WordFilterAction;
  createdAt: Date;
}

export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

export interface IReport {
  id: string;
  reporter: IPublicUser;
  messageId: string | null;
  reportedUser: IPublicUser | null;
  reason: string;
  contentSnapshot: string | null;
  status: ReportStatus;
  resolvedBy: IPublicUser | null;
  resolutionNote: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
}

export type ModerationActionType = 'WARN' | 'TIMEOUT' | 'KICK' | 'BAN' | 'UNBAN';

export interface IModerationAction {
  id: string;
  target: IPublicUser;
  issuer: IPublicUser;
  type: ModerationActionType;
  reason: string | null;
  expiresAt: Date | null;
  createdAt: Date;
}

export interface IAuditLogEntry {
  id: string;
  actor: IPublicUser;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}
