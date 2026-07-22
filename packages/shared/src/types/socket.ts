import { UserStatus } from './user';
import {
  IChannel,
  IChannelCategory,
  IDirectMessage,
  IDmConversation,
  IDmRequest,
  ILinkPreview,
  IMessage,
  IWorkspaceMember,
  MentionType,
} from './workspace';

// ─── Client → Server payloads ────────────────────────────────────────────────

export interface IWsWorkspaceJoin {
  workspaceId: string;
}

export interface IWsChannelJoin {
  channelId: string;
}

export interface IWsMessageSend {
  channelId: string;
  content: string;
  nonce?: string;
  /** ids of pre-uploaded attachments to link to this message */
  attachmentIds?: string[];
  /** when set, this message is a thread reply to the given root message */
  parentId?: string;
}

export interface IWsMessageEdit {
  messageId: string;
  content: string;
}

export interface IWsMessageDelete {
  messageId: string;
}

export interface IWsTyping {
  channelId: string;
}

export interface IWsMarkRead {
  channelId: string;
  messageId?: string;
}

export interface IWsDmSend {
  conversationId: string;
  content: string;
  nonce?: string;
  attachmentIds?: string[];
}

export interface IWsDmTyping {
  conversationId: string;
}

export interface IWsDmMarkRead {
  conversationId: string;
  messageId?: string;
}

// ─── Server → Client payloads ────────────────────────────────────────────────

export interface IWsMessageNew {
  message: IMessage;
  channelId: string;
  workspaceId: string;
}

export interface IWsMessageUpdated {
  messageId: string;
  channelId: string;
  content: string;
  isEdited: boolean;
  updatedAt: Date;
}

export interface IWsMessageDeleted {
  messageId: string;
  channelId: string;
  deletedAt: Date;
}

export interface IWsTypingUser {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface IWsTypingUpdate {
  channelId: string;
  users: IWsTypingUser[];
}

export interface IWsPresenceUpdate {
  userId: string;
  status: UserStatus;
}

export interface IWsUnreadUpdate {
  channelId: string;
  count: number;
  mentionCount: number;
}

export interface IWsMentionNotification {
  messageId: string;
  channelId: string;
  workspaceId: string;
  authorId: string;
  mentionType: MentionType;
}

export interface IWsChannelCreated {
  channel: IChannel;
  workspaceId: string;
}

export interface IWsChannelUpdated {
  channel: IChannel;
  workspaceId: string;
}

export interface IWsChannelDeleted {
  channelId: string;
  workspaceId: string;
}

export interface IWsCategoryCreated {
  category: IChannelCategory;
  workspaceId: string;
}

export interface IWsMemberJoined {
  workspaceId: string;
  member: IWorkspaceMember;
}

export interface IWsMemberLeft {
  workspaceId: string;
  userId: string;
}

export interface IWsError {
  code: string;
  message: string;
}

// ─── Rich media payloads (Phase 3) ───────────────────────────────────────────

export interface IWsReactionUpdate {
  messageId: string;
  channelId: string;
  emoji: string;
  userId: string;
  action: 'added' | 'removed';
}

export interface IWsMessagePinned {
  message: IMessage;
  channelId: string;
  workspaceId: string;
}

export interface IWsMessageUnpinned {
  messageId: string;
  channelId: string;
  workspaceId: string;
}

/** Emitted to a channel when a thread root's reply metadata changes */
export interface IWsThreadUpdate {
  rootMessageId: string;
  channelId: string;
  replyCount: number;
  lastReplyAt: Date;
}

/** Emitted after link previews resolve asynchronously */
export interface IWsPreviewsResolved {
  messageId: string;
  channelId: string;
  linkPreviews: ILinkPreview[];
}

// ─── DM namespace payloads ───────────────────────────────────────────────────

export interface IWsDmMessageNew {
  message: IDirectMessage;
  conversationId: string;
}

export interface IWsDmMessageUpdated {
  messageId: string;
  conversationId: string;
  content: string;
  isEdited: boolean;
  updatedAt: Date;
}

export interface IWsDmMessageDeleted {
  messageId: string;
  conversationId: string;
}

export interface IWsDmTypingUpdate {
  conversationId: string;
  users: IWsTypingUser[];
}

export interface IWsDmConversationNew {
  conversation: IDmConversation;
}

export interface IWsDmRequestReceived {
  request: IDmRequest;
}

/** Read receipt: a participant advanced their read marker */
export interface IWsDmRead {
  conversationId: string;
  userId: string;
  lastReadMsgId: string | null;
  lastReadAt: Date;
}

export interface IWsDmPreviewsResolved {
  messageId: string;
  conversationId: string;
  linkPreviews: ILinkPreview[];
}

// ─── Voice (Phase 4) ─────────────────────────────────────────────────────────

/** A user connected to a voice channel and their AV state */
export interface IVoiceParticipant {
  userId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  speaking: boolean;
}

/** Broadcast to the workspace whenever a voice channel's roster changes */
export interface IWsVoiceStateUpdate {
  channelId: string;
  workspaceId: string;
  participants: IVoiceParticipant[];
}

export interface IWsVoicePeerState {
  channelId: string;
  userId: string;
  muted?: boolean;
  deafened?: boolean;
  cameraOn?: boolean;
  screenSharing?: boolean;
  speaking?: boolean;
}

export interface IWsVoiceNewProducer {
  channelId: string;
  userId: string;
  producerId: string;
  kind: 'audio' | 'video';
  /** 'mic' | 'camera' | 'screen' */
  source: string;
}

export interface IWsVoiceProducerClosed {
  channelId: string;
  userId: string;
  producerId: string;
}

// ─── Notifications (Phase 5) ─────────────────────────────────────────────────

export interface IWsNotificationNew {
  notification: import('./phase5').INotification;
  unreadCount: number;
}

// ─── Event name constants (single source of truth) ──────────────────────────

export const WS_EVENTS = {
  // client → server
  WORKSPACE_JOIN: 'workspace:join',
  WORKSPACE_LEAVE: 'workspace:leave',
  CHANNEL_JOIN: 'channel:join',
  CHANNEL_LEAVE: 'channel:leave',
  MESSAGE_SEND: 'message:send',
  MESSAGE_EDIT: 'message:edit',
  MESSAGE_DELETE: 'message:delete',
  TYPING_START: 'typing:start',
  TYPING_STOP: 'typing:stop',
  CHANNEL_MARK_READ: 'channel:mark_read',
  // server → client
  MESSAGE_NEW: 'message:new',
  MESSAGE_UPDATED: 'message:updated',
  MESSAGE_DELETED: 'message:deleted',
  TYPING_UPDATE: 'typing:update',
  PRESENCE_UPDATE: 'presence:update',
  UNREAD_UPDATE: 'unread:update',
  NOTIFICATION_MENTION: 'notification:mention',
  CHANNEL_CREATED: 'channel:created',
  CHANNEL_UPDATED: 'channel:updated',
  CHANNEL_DELETED: 'channel:deleted',
  CATEGORY_CREATED: 'category:created',
  MEMBER_JOINED: 'member:joined',
  MEMBER_LEFT: 'member:left',
  ERROR: 'error',
  // rich media (server → client)
  REACTION_UPDATE: 'reaction:update',
  MESSAGE_PINNED: 'message:pinned',
  MESSAGE_UNPINNED: 'message:unpinned',
  THREAD_UPDATE: 'thread:update',
  PREVIEWS_RESOLVED: 'message:previews',
  // voice roster shown in the sidebar (server → client, workspace room)
  VOICE_STATE: 'voice:state',
  // notification center (server → user)
  NOTIFICATION_NEW: 'notification:new',
} as const;

/** Signaling events on the /voice namespace */
export const WS_VOICE_EVENTS = {
  // client → server (all use socket.io acks for the response)
  JOIN: 'voice:join',
  LEAVE: 'voice:leave',
  CREATE_TRANSPORT: 'voice:create-transport',
  CONNECT_TRANSPORT: 'voice:connect-transport',
  PRODUCE: 'voice:produce',
  CLOSE_PRODUCER: 'voice:close-producer',
  CONSUME: 'voice:consume',
  RESUME_CONSUMER: 'voice:resume-consumer',
  SET_STATE: 'voice:set-state', // mute/deafen/camera/screen/speaking
  // server → client
  PEER_JOINED: 'voice:peer-joined',
  PEER_LEFT: 'voice:peer-left',
  PEER_STATE: 'voice:peer-state',
  NEW_PRODUCER: 'voice:new-producer',
  PRODUCER_CLOSED: 'voice:producer-closed',
} as const;

export const WS_DM_EVENTS = {
  // client → server
  DM_SEND: 'dm:send',
  DM_EDIT: 'dm:edit',
  DM_DELETE: 'dm:delete',
  DM_TYPING_START: 'dm:typing:start',
  DM_TYPING_STOP: 'dm:typing:stop',
  DM_MARK_READ: 'dm:mark_read',
  // server → client
  DM_MESSAGE_NEW: 'dm:message:new',
  DM_MESSAGE_UPDATED: 'dm:message:updated',
  DM_MESSAGE_DELETED: 'dm:message:deleted',
  DM_TYPING_UPDATE: 'dm:typing:update',
  DM_CONVERSATION_NEW: 'dm:conversation:new',
  DM_REQUEST_RECEIVED: 'dm:request:received',
  DM_READ: 'dm:read',
  DM_PREVIEWS_RESOLVED: 'dm:message:previews',
} as const;
