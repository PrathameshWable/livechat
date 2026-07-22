import { IPublicUser } from './user';

export type MemberRole = 'OWNER' | 'ADMIN' | 'MODERATOR' | 'MEMBER';
export type ChannelType = 'TEXT' | 'ANNOUNCEMENT' | 'VOICE';
export type DmRequestStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';
export type MentionType = 'USER' | 'CHANNEL' | 'HERE' | 'EVERYONE';

export interface IWorkspace {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  iconUrl: string | null;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IWorkspaceWithMeta extends IWorkspace {
  memberCount: number;
  myRole: MemberRole;
}

export interface IWorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  user: IPublicUser;
  role: MemberRole;
  nickname: string | null;
  joinedAt: Date;
}

export interface IWorkspaceInvite {
  id: string;
  workspaceId: string;
  code: string;
  maxUses: number | null;
  useCount: number;
  expiresAt: Date | null;
  createdAt: Date;
  createdById: string;
}

export interface IInvitePreview {
  code: string;
  workspace: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    iconUrl: string | null;
    memberCount: number;
  };
}

export interface IChannelCategory {
  id: string;
  workspaceId: string;
  name: string;
  position: number;
}

export interface IChannel {
  id: string;
  workspaceId: string;
  categoryId: string | null;
  name: string;
  topic: string | null;
  type: ChannelType;
  position: number;
  isPrivate: boolean;
  slowModeSeconds: number;
  createdAt: Date;
}

export interface IMessageMention {
  id: string;
  type: MentionType;
  userId: string | null;
  channelId: string | null;
}

// ─── Rich media (Phase 3) ────────────────────────────────────────────────────

export interface IAttachment {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  width: number | null;
  height: number | null;
  url: string;
}

/** Reactions grouped per emoji for display */
export interface IReactionGroup {
  emoji: string;
  count: number;
  userIds: string[];
}

export interface ILinkPreview {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  /** set for recognized embeds, e.g. a YouTube video id */
  youtubeId?: string;
}

/** Snapshot of the original message stored on a forwarded copy */
export interface IForwardOf {
  messageId: string;
  channelId: string;
  workspaceId: string;
  channelName: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface IMessage {
  id: string;
  channelId: string;
  author: IPublicUser;
  content: string;
  isEdited: boolean;
  isDeleted: boolean;
  deletedAt: Date | null;
  nonce: string | null;
  createdAt: Date;
  updatedAt: Date;
  mentions: IMessageMention[];
  attachments: IAttachment[];
  reactions: IReactionGroup[];
  // Threading
  parentId: string | null;
  replyCount: number;
  lastReplyAt: Date | null;
  // Pinning
  pinnedAt: Date | null;
  pinnedById: string | null;
  // Rich content
  linkPreviews: ILinkPreview[] | null;
  forwardOf: IForwardOf | null;
}

export interface IUnreadState {
  channelId: string;
  count: number;
  mentionCount: number;
  lastReadAt: Date;
}

// ─── Direct Messages ─────────────────────────────────────────────────────────

export interface IDirectMessage {
  id: string;
  conversationId: string;
  author: IPublicUser;
  content: string;
  isEdited: boolean;
  isDeleted: boolean;
  nonce: string | null;
  createdAt: Date;
  updatedAt: Date;
  attachments: IAttachment[];
  linkPreviews: ILinkPreview[] | null;
}

/** Per-participant read state, used for DM read receipts */
export interface IDmParticipantState {
  userId: string;
  lastReadAt: Date;
  lastReadMsgId: string | null;
}

export interface IDmConversation {
  id: string;
  isGroup: boolean;
  name: string | null;
  participants: IPublicUser[];
  participantStates: IDmParticipantState[];
  lastMessage: IDirectMessage | null;
  unreadCount: number;
  updatedAt: Date;
}

export interface IDmRequest {
  id: string;
  fromUser: IPublicUser;
  toUser: IPublicUser;
  status: DmRequestStatus;
  createdAt: Date;
}
