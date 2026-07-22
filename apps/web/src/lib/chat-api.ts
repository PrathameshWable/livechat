import {
  IChannel,
  IChannelCategory,
  IDirectMessage,
  IDmConversation,
  IDmRequest,
  IInvitePreview,
  IMessage,
  IPaginatedResponse,
  IUnreadState,
  IVoiceParticipant,
  IWorkspaceInvite,
  IWorkspaceMember,
  IWorkspaceWithMeta,
  IPublicUser,
  ISearchResponse,
  ISavedSearch,
  ISearchFilters,
  INotification,
  INotificationPreference,
  IDndSchedule,
  IPermissionSummary,
  IWorkspaceRole,
  IWordFilter,
  IReport,
  IAuditLogEntry,
} from '@livechat/shared';
import { api } from './api';

type ApiEnvelope<T> = { data: T };

// ── Workspaces ────────────────────────────────────────────────────────────────

export const workspaceApi = {
  list: async () => (await api.get<ApiEnvelope<IWorkspaceWithMeta[]>>('/workspaces')).data.data,

  get: async (id: string) =>
    (
      await api.get<
        ApiEnvelope<
          IWorkspaceWithMeta & { channels: IChannel[]; categories: IChannelCategory[] }
        >
      >(`/workspaces/${id}`)
    ).data.data,

  create: async (body: { name: string; description?: string }) =>
    (await api.post<ApiEnvelope<IWorkspaceWithMeta>>('/workspaces', body)).data.data,

  update: async (id: string, body: { name?: string; description?: string }) =>
    (await api.patch<ApiEnvelope<IWorkspaceWithMeta>>(`/workspaces/${id}`, body)).data.data,

  delete: async (id: string) => (await api.delete(`/workspaces/${id}`)).data,

  leave: async (id: string) => (await api.post(`/workspaces/${id}/leave`)).data,

  members: async (id: string) =>
    (await api.get<ApiEnvelope<IWorkspaceMember[]>>(`/workspaces/${id}/members`)).data.data,

  kickMember: async (id: string, userId: string) =>
    (await api.delete(`/workspaces/${id}/members/${userId}`)).data,

  updateMemberRole: async (id: string, userId: string, role: string) =>
    (await api.patch(`/workspaces/${id}/members/${userId}/role`, { role })).data,

  unreads: async (id: string) =>
    (await api.get<ApiEnvelope<IUnreadState[]>>(`/workspaces/${id}/unreads`)).data.data,
};

// ── Invites ───────────────────────────────────────────────────────────────────

export const inviteApi = {
  create: async (workspaceId: string, body: { maxUses?: number; expiresInDays?: number }) =>
    (await api.post<ApiEnvelope<IWorkspaceInvite>>(`/workspaces/${workspaceId}/invites`, body))
      .data.data,

  list: async (workspaceId: string) =>
    (await api.get<ApiEnvelope<IWorkspaceInvite[]>>(`/workspaces/${workspaceId}/invites`)).data
      .data,

  delete: async (workspaceId: string, inviteId: string) =>
    (await api.delete(`/workspaces/${workspaceId}/invites/${inviteId}`)).data,

  preview: async (code: string) =>
    (await api.get<ApiEnvelope<IInvitePreview>>(`/invites/${code}`)).data.data,

  join: async (code: string) =>
    (await api.post<ApiEnvelope<{ workspaceId: string }>>(`/invites/${code}/join`)).data.data,
};

// ── Channels ──────────────────────────────────────────────────────────────────

export const channelApi = {
  create: async (
    workspaceId: string,
    body: { name: string; topic?: string; categoryId?: string; type?: string },
  ) =>
    (await api.post<ApiEnvelope<IChannel>>(`/workspaces/${workspaceId}/channels`, body)).data
      .data,

  update: async (workspaceId: string, channelId: string, body: Partial<IChannel>) =>
    (
      await api.patch<ApiEnvelope<IChannel>>(
        `/workspaces/${workspaceId}/channels/${channelId}`,
        body,
      )
    ).data.data,

  delete: async (workspaceId: string, channelId: string) =>
    (await api.delete(`/workspaces/${workspaceId}/channels/${channelId}`)).data,

  createCategory: async (workspaceId: string, body: { name: string }) =>
    (await api.post<ApiEnvelope<IChannelCategory>>(`/workspaces/${workspaceId}/categories`, body))
      .data.data,
};

// ── Messages ──────────────────────────────────────────────────────────────────

export const messageApi = {
  list: async (channelId: string, cursor?: string, limit = 50) =>
    (
      await api.get<ApiEnvelope<IPaginatedResponse<IMessage>>>(
        `/channels/${channelId}/messages`,
        { params: { cursor, limit, direction: 'before' } },
      )
    ).data.data,

  send: async (
    channelId: string,
    content: string,
    nonce?: string,
    attachmentIds?: string[],
    parentId?: string,
  ) =>
    (
      await api.post<ApiEnvelope<IMessage>>(`/channels/${channelId}/messages`, {
        content,
        nonce,
        attachmentIds,
        parentId,
      })
    ).data.data,

  markRead: async (channelId: string, messageId?: string) =>
    (await api.post(`/channels/${channelId}/read`, { messageId })).data,

  thread: async (messageId: string) =>
    (
      await api.get<ApiEnvelope<{ root: IMessage; replies: IMessage[] }>>(
        `/messages/${messageId}/thread`,
      )
    ).data.data,

  context: async (messageId: string) =>
    (
      await api.get<
        ApiEnvelope<{
          channelId: string;
          targetMessageId: string;
          threadMessageId: string | null;
          messages: IMessage[];
        }>
      >(`/messages/${messageId}/context`)
    ).data.data,

  react: async (messageId: string, emoji: string) =>
    (await api.post(`/messages/${messageId}/reactions`, { emoji })).data,

  unreact: async (messageId: string, emoji: string) =>
    (await api.delete(`/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`)).data,

  pin: async (messageId: string) => (await api.post(`/messages/${messageId}/pin`)).data,
  unpin: async (messageId: string) => (await api.delete(`/messages/${messageId}/pin`)).data,

  pins: async (channelId: string) =>
    (await api.get<ApiEnvelope<IMessage[]>>(`/channels/${channelId}/pins`)).data.data,

  forward: async (messageId: string, targetChannelId: string, comment?: string) =>
    (
      await api.post<ApiEnvelope<IMessage>>(`/messages/${messageId}/forward`, {
        targetChannelId,
        comment,
      })
    ).data.data,
};

// ── Files ─────────────────────────────────────────────────────────────────────

export const fileApi = {
  presign: async (body: {
    fileName: string;
    contentType: string;
    size: number;
    width?: number;
    height?: number;
  }) =>
    (
      await api.post<ApiEnvelope<{ attachmentId: string; uploadUrl: string; url: string }>>(
        '/files/presign',
        body,
      )
    ).data.data,

  removePending: async (attachmentId: string) =>
    (await api.delete(`/files/${attachmentId}`)).data,
};

// ── Direct Messages ───────────────────────────────────────────────────────────

export const dmApi = {
  conversations: async () =>
    (await api.get<ApiEnvelope<IDmConversation[]>>('/dm/conversations')).data.data,

  open: async (userId: string) =>
    (
      await api.post<
        ApiEnvelope<
          | { type: 'conversation'; conversation: IDmConversation }
          | { type: 'request'; request: IDmRequest }
        >
      >('/dm/conversations', { userId })
    ).data.data,

  createGroup: async (userIds: string[], name?: string) =>
    (await api.post<ApiEnvelope<IDmConversation>>('/dm/conversations/group', { userIds, name }))
      .data.data,

  messages: async (conversationId: string, cursor?: string, limit = 50) =>
    (
      await api.get<ApiEnvelope<IPaginatedResponse<IDirectMessage>>>(
        `/dm/conversations/${conversationId}/messages`,
        { params: { cursor, limit, direction: 'before' } },
      )
    ).data.data,

  send: async (
    conversationId: string,
    content: string,
    nonce?: string,
    attachmentIds?: string[],
  ) =>
    (
      await api.post<ApiEnvelope<IDirectMessage>>(`/dm/conversations/${conversationId}/messages`, {
        content,
        nonce,
        attachmentIds,
      })
    ).data.data,

  markRead: async (conversationId: string, messageId?: string) =>
    (await api.post(`/dm/conversations/${conversationId}/read`, { messageId })).data,

  requests: async () => (await api.get<ApiEnvelope<IDmRequest[]>>('/dm/requests')).data.data,

  acceptRequest: async (requestId: string) =>
    (await api.post<ApiEnvelope<IDmConversation>>(`/dm/requests/${requestId}/accept`)).data.data,

  rejectRequest: async (requestId: string) =>
    (await api.post(`/dm/requests/${requestId}/reject`)).data,

  blocked: async () => (await api.get<ApiEnvelope<IPublicUser[]>>('/dm/blocks')).data.data,
  block: async (userId: string) => (await api.post(`/dm/blocks/${userId}`)).data,
  unblock: async (userId: string) => (await api.delete(`/dm/blocks/${userId}`)).data,
};

// ── Voice ─────────────────────────────────────────────────────────────────────

export const voiceApi = {
  states: async (workspaceId: string) =>
    (
      await api.get<
        ApiEnvelope<{ channelId: string; workspaceId: string; participants: IVoiceParticipant[] }[]>
      >(`/workspaces/${workspaceId}/voice-states`)
    ).data.data,
};

// ── Search ────────────────────────────────────────────────────────────────────

export const searchApi = {
  search: async (q: string, filters: ISearchFilters = {}, limit = 25) =>
    (
      await api.get<ApiEnvelope<ISearchResponse>>('/search', {
        params: {
          q,
          ...filters,
          hasFile: filters.hasFile ? 'true' : undefined,
          limit,
        },
      })
    ).data.data,

  listSaved: async () =>
    (await api.get<ApiEnvelope<ISavedSearch[]>>('/search/saved')).data.data,

  save: async (name: string, query: string, filters?: ISearchFilters) =>
    (await api.post<ApiEnvelope<ISavedSearch>>('/search/saved', { name, query, filters })).data.data,

  deleteSaved: async (id: string) => (await api.delete(`/search/saved/${id}`)).data,
};

// ── Notifications ───────────────────────────────────────────────────────────────

export const notificationApi = {
  list: async (cursor?: string) =>
    (
      await api.get<ApiEnvelope<IPaginatedResponse<INotification>>>('/notifications', {
        params: { cursor },
      })
    ).data.data,

  unreadCount: async () =>
    (await api.get<ApiEnvelope<{ count: number }>>('/notifications/unread-count')).data.data.count,

  markRead: async (id: string) => (await api.patch(`/notifications/${id}/read`)).data,
  markAllRead: async () => (await api.post('/notifications/read-all')).data,

  prefs: async () =>
    (await api.get<ApiEnvelope<INotificationPreference[]>>('/notifications/preferences')).data.data,

  setPref: async (body: {
    scopeType?: 'workspace' | 'channel';
    scopeId?: string;
    level?: string;
    muted?: boolean;
  }) => (await api.post('/notifications/preferences', body)).data,

  getDnd: async () => (await api.get<ApiEnvelope<IDndSchedule>>('/notifications/dnd')).data.data,
  setDnd: async (dndStart: string | null, dndEnd: string | null) =>
    (await api.post<ApiEnvelope<IDndSchedule>>('/notifications/dnd', { dndStart, dndEnd })).data.data,

  pushPublicKey: async () =>
    (await api.get<ApiEnvelope<{ publicKey: string }>>('/notifications/push/public-key')).data.data
      .publicKey,

  pushSubscribe: async (sub: PushSubscriptionJSON, userAgent?: string) =>
    (await api.post('/notifications/push/subscribe', { ...sub, userAgent })).data,

  pushUnsubscribe: async (endpoint: string) =>
    (await api.post('/notifications/push/unsubscribe', { endpoint })).data,
};

// ── Moderation ──────────────────────────────────────────────────────────────────

export const moderationApi = {
  myPermissions: async (workspaceId: string) =>
    (await api.get<ApiEnvelope<IPermissionSummary>>(`/workspaces/${workspaceId}/my-permissions`))
      .data.data,

  // Roles
  listRoles: async (workspaceId: string) =>
    (await api.get<ApiEnvelope<IWorkspaceRole[]>>(`/workspaces/${workspaceId}/roles`)).data.data,
  createRole: async (workspaceId: string, body: { name: string; color?: string; permissions: string }) =>
    (await api.post<ApiEnvelope<IWorkspaceRole>>(`/workspaces/${workspaceId}/roles`, body)).data.data,
  updateRole: async (
    workspaceId: string,
    roleId: string,
    body: { name?: string; color?: string; permissions?: string },
  ) =>
    (await api.patch<ApiEnvelope<IWorkspaceRole>>(`/workspaces/${workspaceId}/roles/${roleId}`, body))
      .data.data,
  deleteRole: async (workspaceId: string, roleId: string) =>
    (await api.delete(`/workspaces/${workspaceId}/roles/${roleId}`)).data,
  assignRole: async (workspaceId: string, userId: string, roleId: string) =>
    (await api.post(`/workspaces/${workspaceId}/members/${userId}/roles`, { roleId })).data,
  unassignRole: async (workspaceId: string, userId: string, roleId: string) =>
    (await api.delete(`/workspaces/${workspaceId}/members/${userId}/roles/${roleId}`)).data,

  // Word filters
  listWordFilters: async (workspaceId: string) =>
    (await api.get<ApiEnvelope<IWordFilter[]>>(`/workspaces/${workspaceId}/word-filters`)).data.data,
  createWordFilter: async (
    workspaceId: string,
    body: { pattern: string; isRegex?: boolean; action?: 'FLAG' | 'BLOCK' },
  ) => (await api.post<ApiEnvelope<IWordFilter>>(`/workspaces/${workspaceId}/word-filters`, body)).data.data,
  deleteWordFilter: async (workspaceId: string, filterId: string) =>
    (await api.delete(`/workspaces/${workspaceId}/word-filters/${filterId}`)).data,

  // Reports
  report: async (workspaceId: string, body: { messageId?: string; reportedUserId?: string; reason: string }) =>
    (await api.post(`/workspaces/${workspaceId}/reports`, body)).data,
  listReports: async (workspaceId: string, status?: string) =>
    (
      await api.get<ApiEnvelope<IReport[]>>(`/workspaces/${workspaceId}/reports`, {
        params: { status },
      })
    ).data.data,
  resolveReport: async (workspaceId: string, reportId: string, status: string, note?: string) =>
    (await api.post(`/workspaces/${workspaceId}/reports/${reportId}/resolve`, { status, note })).data,

  // Actions
  timeout: async (workspaceId: string, userId: string, minutes: number, reason?: string) =>
    (await api.post(`/workspaces/${workspaceId}/members/${userId}/timeout`, { minutes, reason })).data,
  ban: async (workspaceId: string, userId: string, reason?: string) =>
    (await api.post(`/workspaces/${workspaceId}/members/${userId}/ban`, { reason })).data,
  unban: async (workspaceId: string, userId: string) =>
    (await api.post(`/workspaces/${workspaceId}/members/${userId}/unban`)).data,

  // Audit
  auditLog: async (workspaceId: string, cursor?: string) =>
    (
      await api.get<ApiEnvelope<IPaginatedResponse<IAuditLogEntry>>>(
        `/workspaces/${workspaceId}/audit-log`,
        { params: { cursor } },
      )
    ).data.data,
};

// ── Users ─────────────────────────────────────────────────────────────────────

export const userApi = {
  search: async (q: string) =>
    (await api.get<ApiEnvelope<IPublicUser[]>>('/users/search', { params: { q } })).data.data,
};
