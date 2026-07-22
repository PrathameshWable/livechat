import { create } from 'zustand';
import { IMessage, IWsTypingUser } from '@livechat/shared';

/** A message that may still be waiting for its server echo (optimistic UI). */
export type LocalMessage = IMessage & { pending?: boolean };

interface MessageState {
  messages: Record<string, LocalMessage[]>; // keyed by channelId, ascending order
  hasMore: Record<string, boolean>;
  cursors: Record<string, string | null>;
  typingUsers: Record<string, IWsTypingUser[]>; // keyed by channelId

  // Thread panel (one open thread at a time)
  threadRoot: LocalMessage | null;
  threadReplies: LocalMessage[];

  // Jump-to-message highlight
  highlightedMessageId: string | null;

  setMessages: (channelId: string, messages: LocalMessage[], cursor: string | null, hasMore: boolean) => void;
  prependMessages: (channelId: string, messages: LocalMessage[], cursor: string | null, hasMore: boolean) => void;
  addMessage: (channelId: string, message: LocalMessage) => void;
  updateMessage: (channelId: string, messageId: string, patch: Partial<LocalMessage>) => void;
  removeMessage: (channelId: string, messageId: string) => void;
  setTyping: (channelId: string, users: IWsTypingUser[]) => void;
  clearChannel: (channelId: string) => void;

  applyReaction: (channelId: string, messageId: string, emoji: string, userId: string, action: 'added' | 'removed') => void;
  openThread: (root: LocalMessage, replies: LocalMessage[]) => void;
  closeThread: () => void;
  addThreadReply: (reply: LocalMessage) => void;
  updateThreadMessage: (messageId: string, patch: Partial<LocalMessage>) => void;
  setHighlight: (messageId: string | null) => void;
}

function applyReactionToMessage(
  m: LocalMessage,
  emoji: string,
  userId: string,
  action: 'added' | 'removed',
): LocalMessage {
  const groups = [...(m.reactions ?? [])];
  const idx = groups.findIndex((g) => g.emoji === emoji);

  if (action === 'added') {
    if (idx === -1) {
      groups.push({ emoji, count: 1, userIds: [userId] });
    } else if (!groups[idx].userIds.includes(userId)) {
      groups[idx] = {
        ...groups[idx],
        count: groups[idx].count + 1,
        userIds: [...groups[idx].userIds, userId],
      };
    }
  } else if (idx !== -1 && groups[idx].userIds.includes(userId)) {
    const nextCount = groups[idx].count - 1;
    if (nextCount <= 0) groups.splice(idx, 1);
    else {
      groups[idx] = {
        ...groups[idx],
        count: nextCount,
        userIds: groups[idx].userIds.filter((id) => id !== userId),
      };
    }
  }
  return { ...m, reactions: groups };
}

export const useMessageStore = create<MessageState>((set) => ({
  messages: {},
  hasMore: {},
  cursors: {},
  typingUsers: {},
  threadRoot: null,
  threadReplies: [],
  highlightedMessageId: null,

  setMessages: (channelId, msgs, cursor, hasMore) =>
    set((s) => ({
      messages: { ...s.messages, [channelId]: msgs },
      cursors: { ...s.cursors, [channelId]: cursor },
      hasMore: { ...s.hasMore, [channelId]: hasMore },
    })),

  prependMessages: (channelId, msgs, cursor, hasMore) =>
    set((s) => ({
      messages: { ...s.messages, [channelId]: [...msgs, ...(s.messages[channelId] ?? [])] },
      cursors: { ...s.cursors, [channelId]: cursor },
      hasMore: { ...s.hasMore, [channelId]: hasMore },
    })),

  addMessage: (channelId, message) =>
    set((s) => {
      const existing = s.messages[channelId] ?? [];

      // Replace the optimistic copy when the server echo arrives (matched by nonce)
      if (message.nonce) {
        const idx = existing.findIndex((m) => m.nonce === message.nonce);
        if (idx !== -1) {
          const next = [...existing];
          next[idx] = { ...message, pending: false };
          return { messages: { ...s.messages, [channelId]: next } };
        }
      }
      if (existing.some((m) => m.id === message.id)) return s;

      return { messages: { ...s.messages, [channelId]: [...existing, message] } };
    }),

  updateMessage: (channelId, messageId, patch) =>
    set((s) => ({
      messages: {
        ...s.messages,
        [channelId]: (s.messages[channelId] ?? []).map((m) =>
          m.id === messageId ? { ...m, ...patch } : m,
        ),
      },
    })),

  removeMessage: (channelId, messageId) =>
    set((s) => ({
      messages: {
        ...s.messages,
        [channelId]: (s.messages[channelId] ?? []).filter((m) => m.id !== messageId),
      },
    })),

  setTyping: (channelId, users) =>
    set((s) => ({ typingUsers: { ...s.typingUsers, [channelId]: users } })),

  clearChannel: (channelId) =>
    set((s) => {
      const messages = { ...s.messages };
      const cursors = { ...s.cursors };
      const hasMore = { ...s.hasMore };
      delete messages[channelId];
      delete cursors[channelId];
      delete hasMore[channelId];
      return { messages, cursors, hasMore };
    }),

  applyReaction: (channelId, messageId, emoji, userId, action) =>
    set((s) => ({
      messages: {
        ...s.messages,
        [channelId]: (s.messages[channelId] ?? []).map((m) =>
          m.id === messageId ? applyReactionToMessage(m, emoji, userId, action) : m,
        ),
      },
      threadRoot:
        s.threadRoot?.id === messageId
          ? applyReactionToMessage(s.threadRoot, emoji, userId, action)
          : s.threadRoot,
      threadReplies: s.threadReplies.map((m) =>
        m.id === messageId ? applyReactionToMessage(m, emoji, userId, action) : m,
      ),
    })),

  openThread: (root, replies) => set({ threadRoot: root, threadReplies: replies }),
  closeThread: () => set({ threadRoot: null, threadReplies: [] }),

  addThreadReply: (reply) =>
    set((s) => {
      if (!s.threadRoot || reply.parentId !== s.threadRoot.id) return s;
      // Nonce-matched replacement mirrors the main feed's optimistic logic
      if (reply.nonce) {
        const idx = s.threadReplies.findIndex((m) => m.nonce === reply.nonce);
        if (idx !== -1) {
          const next = [...s.threadReplies];
          next[idx] = { ...reply, pending: false };
          return { threadReplies: next };
        }
      }
      if (s.threadReplies.some((m) => m.id === reply.id)) return s;
      return { threadReplies: [...s.threadReplies, reply] };
    }),

  updateThreadMessage: (messageId, patch) =>
    set((s) => ({
      threadRoot:
        s.threadRoot?.id === messageId ? { ...s.threadRoot, ...patch } : s.threadRoot,
      threadReplies: s.threadReplies.map((m) => (m.id === messageId ? { ...m, ...patch } : m)),
    })),

  setHighlight: (messageId) => set({ highlightedMessageId: messageId }),
}));
