import { create } from 'zustand';
import { IDirectMessage, IDmConversation, IWsTypingUser } from '@livechat/shared';

export type LocalDm = IDirectMessage & { pending?: boolean };

interface DmState {
  conversations: IDmConversation[];
  messages: Record<string, LocalDm[]>; // keyed by conversationId, ascending
  hasMore: Record<string, boolean>;
  cursors: Record<string, string | null>;
  typingUsers: Record<string, IWsTypingUser[]>;

  setConversations: (conversations: IDmConversation[]) => void;
  upsertConversation: (conversation: IDmConversation) => void;
  setMessages: (conversationId: string, msgs: LocalDm[], cursor: string | null, hasMore: boolean) => void;
  prependMessages: (conversationId: string, msgs: LocalDm[], cursor: string | null, hasMore: boolean) => void;
  addMessage: (conversationId: string, message: LocalDm) => void;
  updateMessage: (conversationId: string, messageId: string, patch: Partial<LocalDm>) => void;
  setTyping: (conversationId: string, users: IWsTypingUser[]) => void;
  clearConversationUnread: (conversationId: string) => void;
  updateReadState: (
    conversationId: string,
    userId: string,
    lastReadMsgId: string | null,
    lastReadAt: Date,
  ) => void;
}

export const useDmStore = create<DmState>((set) => ({
  conversations: [],
  messages: {},
  hasMore: {},
  cursors: {},
  typingUsers: {},

  setConversations: (conversations) => set({ conversations }),

  upsertConversation: (conversation) =>
    set((s) => {
      const idx = s.conversations.findIndex((c) => c.id === conversation.id);
      if (idx === -1) return { conversations: [conversation, ...s.conversations] };
      const next = [...s.conversations];
      next[idx] = { ...next[idx], ...conversation };
      return { conversations: next };
    }),

  setMessages: (conversationId, msgs, cursor, hasMore) =>
    set((s) => ({
      messages: { ...s.messages, [conversationId]: msgs },
      cursors: { ...s.cursors, [conversationId]: cursor },
      hasMore: { ...s.hasMore, [conversationId]: hasMore },
    })),

  prependMessages: (conversationId, msgs, cursor, hasMore) =>
    set((s) => ({
      messages: {
        ...s.messages,
        [conversationId]: [...msgs, ...(s.messages[conversationId] ?? [])],
      },
      cursors: { ...s.cursors, [conversationId]: cursor },
      hasMore: { ...s.hasMore, [conversationId]: hasMore },
    })),

  addMessage: (conversationId, message) =>
    set((s) => {
      const existing = s.messages[conversationId] ?? [];

      if (message.nonce) {
        const idx = existing.findIndex((m) => m.nonce === message.nonce);
        if (idx !== -1) {
          const next = [...existing];
          next[idx] = { ...message, pending: false };
          return { messages: { ...s.messages, [conversationId]: next } };
        }
      }
      if (existing.some((m) => m.id === message.id)) return s;

      // Bump conversation ordering + unread counts in the sidebar
      const conversations = s.conversations
        .map((c) =>
          c.id === conversationId
            ? { ...c, lastMessage: message, updatedAt: message.createdAt }
            : c,
        )
        .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));

      return {
        messages: { ...s.messages, [conversationId]: [...existing, message] },
        conversations,
      };
    }),

  updateMessage: (conversationId, messageId, patch) =>
    set((s) => ({
      messages: {
        ...s.messages,
        [conversationId]: (s.messages[conversationId] ?? []).map((m) =>
          m.id === messageId ? { ...m, ...patch } : m,
        ),
      },
    })),

  setTyping: (conversationId, users) =>
    set((s) => ({ typingUsers: { ...s.typingUsers, [conversationId]: users } })),

  clearConversationUnread: (conversationId) =>
    set((s) => ({
      conversations: s.conversations.map((c) =>
        c.id === conversationId ? { ...c, unreadCount: 0 } : c,
      ),
    })),

  updateReadState: (conversationId, userId, lastReadMsgId, lastReadAt) =>
    set((s) => ({
      conversations: s.conversations.map((c) => {
        if (c.id !== conversationId) return c;
        const states = c.participantStates ?? [];
        const exists = states.some((p) => p.userId === userId);
        return {
          ...c,
          participantStates: exists
            ? states.map((p) => (p.userId === userId ? { ...p, lastReadMsgId, lastReadAt } : p))
            : [...states, { userId, lastReadMsgId, lastReadAt }],
        };
      }),
    })),
}));
