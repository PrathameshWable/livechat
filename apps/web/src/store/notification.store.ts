import { create } from 'zustand';
import { INotification } from '@livechat/shared';

interface NotificationState {
  notifications: INotification[];
  unreadCount: number;
  hasMore: boolean;
  cursor: string | null;

  setInitial: (list: INotification[], cursor: string | null, hasMore: boolean, unread: number) => void;
  appendPage: (list: INotification[], cursor: string | null, hasMore: boolean) => void;
  prepend: (n: INotification, unreadCount: number) => void;
  setUnreadCount: (count: number) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  notifications: [],
  unreadCount: 0,
  hasMore: false,
  cursor: null,

  setInitial: (notifications, cursor, hasMore, unreadCount) =>
    set({ notifications, cursor, hasMore, unreadCount }),

  appendPage: (list, cursor, hasMore) =>
    set((s) => ({ notifications: [...s.notifications, ...list], cursor, hasMore })),

  prepend: (n, unreadCount) =>
    set((s) => ({
      notifications: [n, ...s.notifications.filter((x) => x.id !== n.id)],
      unreadCount,
    })),

  setUnreadCount: (unreadCount) => set({ unreadCount }),

  markRead: (id) =>
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
      unreadCount: Math.max(0, s.unreadCount - 1),
    })),

  markAllRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, isRead: true })),
      unreadCount: 0,
    })),
}));
