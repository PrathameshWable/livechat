import { create } from 'zustand';
import {
  IChannel,
  IChannelCategory,
  IUnreadState,
  IWorkspaceMember,
  IWorkspaceWithMeta,
  UserStatus,
} from '@livechat/shared';

interface WorkspaceState {
  workspaces: IWorkspaceWithMeta[];
  activeWorkspaceId: string | null;
  channels: Record<string, IChannel[]>; // keyed by workspaceId
  categories: Record<string, IChannelCategory[]>; // keyed by workspaceId
  members: Record<string, IWorkspaceMember[]>; // keyed by workspaceId
  unreads: Record<string, { count: number; mentionCount: number }>; // keyed by channelId
  presence: Record<string, UserStatus>; // keyed by userId

  setWorkspaces: (workspaces: IWorkspaceWithMeta[]) => void;
  setActiveWorkspace: (id: string | null) => void;
  setChannels: (workspaceId: string, channels: IChannel[]) => void;
  setCategories: (workspaceId: string, categories: IChannelCategory[]) => void;
  setMembers: (workspaceId: string, members: IWorkspaceMember[]) => void;
  addChannel: (workspaceId: string, channel: IChannel) => void;
  updateChannel: (workspaceId: string, channel: IChannel) => void;
  removeChannel: (workspaceId: string, channelId: string) => void;
  addMember: (workspaceId: string, member: IWorkspaceMember) => void;
  removeMember: (workspaceId: string, userId: string) => void;
  setUnreads: (states: IUnreadState[]) => void;
  incrementUnread: (channelId: string, mention?: boolean) => void;
  clearUnread: (channelId: string) => void;
  setPresence: (userId: string, status: UserStatus) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  workspaces: [],
  activeWorkspaceId: null,
  channels: {},
  categories: {},
  members: {},
  unreads: {},
  presence: {},

  setWorkspaces: (workspaces) => set({ workspaces }),
  setActiveWorkspace: (activeWorkspaceId) => set({ activeWorkspaceId }),

  setChannels: (workspaceId, chs) =>
    set((s) => ({ channels: { ...s.channels, [workspaceId]: chs } })),

  setCategories: (workspaceId, cats) =>
    set((s) => ({ categories: { ...s.categories, [workspaceId]: cats } })),

  setMembers: (workspaceId, mems) =>
    set((s) => ({ members: { ...s.members, [workspaceId]: mems } })),

  addChannel: (workspaceId, channel) =>
    set((s) => {
      const existing = s.channels[workspaceId] ?? [];
      if (existing.some((c) => c.id === channel.id)) return s;
      return { channels: { ...s.channels, [workspaceId]: [...existing, channel] } };
    }),

  updateChannel: (workspaceId, channel) =>
    set((s) => ({
      channels: {
        ...s.channels,
        [workspaceId]: (s.channels[workspaceId] ?? []).map((c) =>
          c.id === channel.id ? channel : c,
        ),
      },
    })),

  removeChannel: (workspaceId, channelId) =>
    set((s) => ({
      channels: {
        ...s.channels,
        [workspaceId]: (s.channels[workspaceId] ?? []).filter((c) => c.id !== channelId),
      },
    })),

  addMember: (workspaceId, member) =>
    set((s) => {
      const existing = s.members[workspaceId] ?? [];
      if (existing.some((m) => m.userId === member.userId)) return s;
      return { members: { ...s.members, [workspaceId]: [...existing, member] } };
    }),

  removeMember: (workspaceId, userId) =>
    set((s) => ({
      members: {
        ...s.members,
        [workspaceId]: (s.members[workspaceId] ?? []).filter((m) => m.userId !== userId),
      },
    })),

  setUnreads: (states) =>
    set((s) => {
      const unreads = { ...s.unreads };
      for (const st of states) {
        unreads[st.channelId] = { count: st.count, mentionCount: st.mentionCount };
      }
      return { unreads };
    }),

  incrementUnread: (channelId, mention = false) =>
    set((s) => {
      const current = s.unreads[channelId] ?? { count: 0, mentionCount: 0 };
      return {
        unreads: {
          ...s.unreads,
          [channelId]: {
            count: current.count + 1,
            mentionCount: current.mentionCount + (mention ? 1 : 0),
          },
        },
      };
    }),

  clearUnread: (channelId) =>
    set((s) => ({
      unreads: { ...s.unreads, [channelId]: { count: 0, mentionCount: 0 } },
    })),

  setPresence: (userId, status) =>
    set((s) => ({ presence: { ...s.presence, [userId]: status } })),
}));
