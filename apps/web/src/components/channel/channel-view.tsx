'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Hash } from 'lucide-react';
import { IChannel, IMessage, WS_EVENTS } from '@livechat/shared';
import { messageApi } from '@/lib/chat-api';
import { useChannelSocket } from '@/hooks/use-channel-socket';
import { useUpload } from '@/hooks/use-upload';
import { useAuthStore } from '@/store/auth.store';
import { LocalMessage, useMessageStore } from '@/store/message.store';
import { useSocketStore } from '@/store/socket.store';
import { useWorkspaceStore } from '@/store/workspace.store';
import { RichComposer } from '@/components/chat/rich-composer';
import { MessageList } from './message-list';
import { TypingIndicator } from './typing-indicator';
import { ThreadPanel } from './thread-panel';
import { PinsPopover } from './pins-popover';
import { ForwardDialog } from './forward-dialog';
import { ReportDialog } from '@/components/moderation/report-dialog';

interface ChannelViewProps {
  channel: IChannel;
  canDelete: boolean;
  canPin: boolean;
  /** message id from a ?jump= deep link, if any */
  jumpTo?: string | null;
}

export function ChannelView({ channel, canDelete, canPin, jumpTo }: ChannelViewProps) {
  const me = useAuthStore((s) => s.user);
  const socket = useSocketStore((s) => s.socket);
  const messages = useMessageStore((s) => s.messages[channel.id] ?? []);
  const hasMore = useMessageStore((s) => s.hasMore[channel.id] ?? false);
  const cursor = useMessageStore((s) => s.cursors[channel.id] ?? null);
  const typingUsers = useMessageStore((s) => s.typingUsers[channel.id] ?? []);
  const threadRoot = useMessageStore((s) => s.threadRoot);
  const highlightedMessageId = useMessageStore((s) => s.highlightedMessageId);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [forwarding, setForwarding] = useState<IMessage | null>(null);
  const [reporting, setReporting] = useState<IMessage | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const upload = useUpload();

  useChannelSocket(channel.id);

  // Initial history load (or jump-target context load)
  useEffect(() => {
    let cancelled = false;
    setInitialLoaded(false);
    useMessageStore.getState().closeThread();

    const load = jumpTo
      ? messageApi.context(jumpTo).then((ctx) => {
          if (cancelled) return;
          useMessageStore.getState().setMessages(channel.id, ctx.messages, null, true);
          flashHighlight(ctx.targetMessageId);
          if (ctx.threadMessageId) void openThreadById(ctx.targetMessageId);
        })
      : messageApi.list(channel.id).then((page) => {
          if (cancelled) return;
          // API returns newest-first; the store keeps ascending order
          useMessageStore
            .getState()
            .setMessages(channel.id, [...page.data].reverse(), page.cursor, page.hasMore);
        });

    load.catch(() => {}).finally(() => !cancelled && setInitialLoaded(true));

    return () => {
      cancelled = true;
    };
  }, [channel.id, jumpTo]);

  // Mark as read on open and whenever new messages arrive while viewing
  useEffect(() => {
    if (!initialLoaded || !socket) return;
    const last = messages[messages.length - 1];
    useWorkspaceStore.getState().clearUnread(channel.id);
    socket.emit(WS_EVENTS.CHANNEL_MARK_READ, { channelId: channel.id, messageId: last?.id });
  }, [initialLoaded, messages.length, channel.id, socket]);

  useEffect(() => {
    return () => {
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    };
  }, []);

  const flashHighlight = (messageId: string) => {
    useMessageStore.getState().setHighlight(messageId);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => useMessageStore.getState().setHighlight(null), 2500);
  };

  const loadMore = useCallback(async () => {
    if (!cursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const page = await messageApi.list(channel.id, cursor);
      useMessageStore
        .getState()
        .prependMessages(channel.id, [...page.data].reverse(), page.cursor, page.hasMore);
    } finally {
      setIsLoadingMore(false);
    }
  }, [channel.id, cursor, isLoadingMore]);

  const buildOptimistic = useCallback(
    (content: string, nonce: string, parentId?: string): LocalMessage | null => {
      if (!me) return null;
      return {
        id: `local-${nonce}`,
        channelId: channel.id,
        author: {
          id: me.id,
          username: me.username,
          displayName: me.displayName,
          avatarUrl: me.avatarUrl,
          bio: me.bio,
          status: me.status,
          createdAt: me.createdAt,
        },
        content,
        isEdited: false,
        isDeleted: false,
        deletedAt: null,
        nonce,
        createdAt: new Date(),
        updatedAt: new Date(),
        mentions: [],
        attachments: [],
        reactions: [],
        parentId: parentId ?? null,
        replyCount: 0,
        lastReplyAt: null,
        pinnedAt: null,
        pinnedById: null,
        linkPreviews: null,
        forwardOf: null,
        pending: true,
      };
    },
    [channel.id, me],
  );

  const sendMessage = useCallback(
    (content: string) => {
      if (!me) return false;
      const attachmentIds = upload.readyAttachmentIds;
      if (!content && !attachmentIds.length) return false;

      const nonce = crypto.randomUUID();
      const optimistic = buildOptimistic(content, nonce);
      if (optimistic) useMessageStore.getState().addMessage(channel.id, optimistic);

      if (socket?.connected) {
        socket.emit(WS_EVENTS.MESSAGE_SEND, { channelId: channel.id, content, nonce, attachmentIds });
      } else {
        // REST fallback when the socket is down
        messageApi.send(channel.id, content, nonce, attachmentIds).then((message) => {
          useMessageStore.getState().addMessage(channel.id, message);
        });
      }
      upload.clear();
    },
    [channel.id, me, socket, upload, buildOptimistic],
  );

  const sendThreadReply = useCallback(
    (content: string, parentId: string) => {
      if (!me) return;
      const nonce = crypto.randomUUID();
      const optimistic = buildOptimistic(content, nonce, parentId);
      if (optimistic) useMessageStore.getState().addThreadReply(optimistic);

      if (socket?.connected) {
        socket.emit(WS_EVENTS.MESSAGE_SEND, { channelId: channel.id, content, nonce, parentId });
      } else {
        messageApi.send(channel.id, content, nonce, undefined, parentId).then((message) => {
          useMessageStore.getState().addThreadReply(message);
        });
      }
    },
    [channel.id, me, socket, buildOptimistic],
  );

  const editMessage = useCallback(
    (messageId: string, content: string) => {
      socket?.emit(WS_EVENTS.MESSAGE_EDIT, { messageId, content });
    },
    [socket],
  );

  const deleteMessage = useCallback(
    (messageId: string) => {
      socket?.emit(WS_EVENTS.MESSAGE_DELETE, { messageId });
    },
    [socket],
  );

  const toggleReaction = useCallback((messageId: string, emoji: string, reacted: boolean) => {
    // Server broadcast updates the store (including for the sender)
    const call = reacted ? messageApi.unreact(messageId, emoji) : messageApi.react(messageId, emoji);
    void call.catch(() => {});
  }, []);

  const openThread = useCallback(async (root: LocalMessage) => {
    const thread = await messageApi.thread(root.id).catch(() => null);
    if (thread) useMessageStore.getState().openThread(thread.root, thread.replies);
  }, []);

  const openThreadById = useCallback(async (rootId: string) => {
    const thread = await messageApi.thread(rootId).catch(() => null);
    if (thread) useMessageStore.getState().openThread(thread.root, thread.replies);
  }, []);

  const togglePin = useCallback((messageId: string, pinned: boolean) => {
    const call = pinned ? messageApi.unpin(messageId) : messageApi.pin(messageId);
    void call.catch(() => {});
  }, []);

  const jumpToMessage = useCallback(
    async (messageId: string) => {
      // If it's already loaded, just scroll; otherwise fetch surrounding context
      const loaded = useMessageStore.getState().messages[channel.id] ?? [];
      if (loaded.some((m) => m.id === messageId)) {
        flashHighlight(messageId);
        return;
      }
      const ctx = await messageApi.context(messageId).catch(() => null);
      if (!ctx) return;
      useMessageStore.getState().setMessages(channel.id, ctx.messages, null, true);
      flashHighlight(ctx.targetMessageId);
    },
    [channel.id],
  );

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <Hash className="h-5 w-5 text-muted-foreground" />
          <h1 className="font-semibold">{channel.name}</h1>
          {channel.topic && (
            <>
              <div className="mx-2 h-4 w-px bg-border" />
              <p className="truncate text-sm text-muted-foreground">{channel.topic}</p>
            </>
          )}
          <div className="ml-auto">
            <PinsPopover channelId={channel.id} onJump={jumpToMessage} />
          </div>
        </div>

        <MessageList
          messages={messages}
          hasMore={hasMore}
          isLoadingMore={isLoadingMore}
          onLoadMore={loadMore}
          canDelete={canDelete}
          canPin={canPin}
          highlightedMessageId={highlightedMessageId}
          onEdit={editMessage}
          onDelete={deleteMessage}
          onReact={toggleReaction}
          onOpenThread={openThread}
          onPin={togglePin}
          onForward={setForwarding}
          onReport={setReporting}
        />

        <TypingIndicator users={typingUsers} />

        <RichComposer
          placeholder={`Message #${channel.name}`}
          onSend={sendMessage}
          onTypingStart={() => socket?.emit(WS_EVENTS.TYPING_START, { channelId: channel.id })}
          onTypingStop={() => socket?.emit(WS_EVENTS.TYPING_STOP, { channelId: channel.id })}
          onFiles={(files) => void upload.addFiles(files)}
          uploads={upload.uploads}
          onRemoveUpload={upload.remove}
          isUploading={upload.isUploading}
        />
      </div>

      {threadRoot && (
        <ThreadPanel
          channelName={channel.name}
          canDelete={canDelete}
          onSendReply={sendThreadReply}
          onEdit={editMessage}
          onDelete={deleteMessage}
          onReact={toggleReaction}
        />
      )}

      <ForwardDialog message={forwarding} onClose={() => setForwarding(null)} />
      <ReportDialog
        workspaceId={channel.workspaceId}
        message={reporting}
        onClose={() => setReporting(null)}
      />
    </div>
  );
}
