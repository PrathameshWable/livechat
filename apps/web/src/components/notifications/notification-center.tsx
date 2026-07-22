'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AtSign, Bell, CheckCheck, Loader2, MessageSquare, Shield, Users } from 'lucide-react';
import { INotification, NotificationType } from '@livechat/shared';
import { notificationApi } from '@/lib/chat-api';
import { useNotificationStore } from '@/store/notification.store';
import { cn } from '@/lib/utils';

const ICONS: Record<NotificationType, React.ReactNode> = {
  MENTION: <AtSign className="h-4 w-4 text-primary" />,
  REPLY: <MessageSquare className="h-4 w-4 text-primary" />,
  DM: <MessageSquare className="h-4 w-4 text-blue-500" />,
  REACTION: <Bell className="h-4 w-4 text-yellow-500" />,
  WORKSPACE_INVITE: <Users className="h-4 w-4 text-green-500" />,
  MODERATION: <Shield className="h-4 w-4 text-red-500" />,
  SYSTEM: <Bell className="h-4 w-4 text-muted-foreground" />,
};

export function NotificationCenter() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const notifications = useNotificationStore((s) => s.notifications);
  const unreadCount = useNotificationStore((s) => s.unreadCount);

  // Hydrate unread count on mount
  useEffect(() => {
    notificationApi
      .unreadCount()
      .then((count) => useNotificationStore.getState().setUnreadCount(count))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    notificationApi
      .list()
      .then((page) => {
        useNotificationStore
          .getState()
          .setInitial(page.data, page.cursor, page.hasMore, unreadCount);
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const handleClick = async (n: INotification) => {
    if (!n.isRead) {
      await notificationApi.markRead(n.id).catch(() => {});
      useNotificationStore.getState().markRead(n.id);
    }
    setOpen(false);
    const d = n.data;
    if (d?.channelId && d.workspaceId) {
      router.push(
        `/workspace/${d.workspaceId}/channel/${d.channelId}${d.messageId ? `?jump=${d.messageId}` : ''}`,
      );
    } else if (d?.conversationId && d.workspaceId) {
      router.push(`/workspace/${d.workspaceId}/dm/${d.conversationId}`);
    }
  };

  const markAll = async () => {
    await notificationApi.markAllRead().catch(() => {});
    useNotificationStore.getState().markAllRead();
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
        title="Notifications"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-96 overflow-hidden rounded-lg border bg-popover shadow-xl">
          <div className="flex items-center justify-between border-b px-4 py-2.5">
            <p className="text-sm font-semibold">Notifications</p>
            {unreadCount > 0 && (
              <button
                onClick={markAll}
                className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[70vh] overflow-y-auto">
            {loading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : notifications.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                You&apos;re all caught up
              </p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  onClick={() => handleClick(n)}
                  className={cn(
                    'flex w-full items-start gap-3 border-b px-4 py-3 text-left hover:bg-accent/50',
                    !n.isRead && 'bg-primary/5',
                  )}
                >
                  <span className="mt-0.5 shrink-0">{ICONS[n.type]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{n.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{n.body}</span>
                    <span className="mt-0.5 block text-[10px] text-muted-foreground">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </span>
                  {!n.isRead && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
