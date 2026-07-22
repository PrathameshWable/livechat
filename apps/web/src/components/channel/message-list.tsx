'use client';

import { useCallback, useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { LocalMessage } from '@/store/message.store';
import { MessageItem } from './message-item';

const GROUP_WINDOW_MS = 7 * 60 * 1000;

interface MessageListProps {
  messages: LocalMessage[];
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  canDelete: boolean;
  canPin?: boolean;
  highlightedMessageId?: string | null;
  onEdit: (messageId: string, content: string) => void;
  onDelete: (messageId: string) => void;
  onReact?: (messageId: string, emoji: string, reacted: boolean) => void;
  onOpenThread?: (message: LocalMessage) => void;
  onPin?: (messageId: string, pinned: boolean) => void;
  onForward?: (message: LocalMessage) => void;
  onReport?: (message: LocalMessage) => void;
}

export function MessageList({
  messages,
  hasMore,
  isLoadingMore,
  onLoadMore,
  canDelete,
  canPin,
  highlightedMessageId,
  onEdit,
  onDelete,
  onReact,
  onOpenThread,
  onPin,
  onForward,
  onReport,
}: MessageListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const prevHeight = useRef(0);
  const prevCount = useRef(0);

  // Track whether the user is near the bottom
  const onScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;

    // Infinite scroll upward
    if (el.scrollTop < 60 && hasMore && !isLoadingMore) {
      prevHeight.current = el.scrollHeight;
      onLoadMore();
    }
  }, [hasMore, isLoadingMore, onLoadMore]);

  // Preserve scroll position when older messages are prepended;
  // stick to bottom when new ones are appended.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const appended = messages.length > prevCount.current && prevHeight.current === 0;
    if (prevHeight.current > 0) {
      el.scrollTop = el.scrollHeight - prevHeight.current;
      prevHeight.current = 0;
    } else if (appended && stickToBottom.current) {
      bottomRef.current?.scrollIntoView();
    }
    prevCount.current = messages.length;
  }, [messages.length]);

  // Initial scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView();
  }, []);

  // Scroll to the highlighted (jumped-to) message
  useEffect(() => {
    if (!highlightedMessageId) return;
    document
      .getElementById(`msg-${highlightedMessageId}`)
      ?.scrollIntoView({ block: 'center' });
  }, [highlightedMessageId, messages.length]);

  return (
    <div ref={containerRef} onScroll={onScroll} className="flex-1 overflow-y-auto pb-4">
      {isLoadingMore && (
        <div className="flex justify-center py-3">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      )}
      {!hasMore && messages.length > 0 && (
        <p className="px-4 py-6 text-center text-xs text-muted-foreground">
          This is the beginning of the conversation
        </p>
      )}

      {messages.map((message, i) => {
        const prev = messages[i - 1];
        const isGrouped =
          !!prev &&
          !prev.isDeleted &&
          prev.author.id === message.author.id &&
          +new Date(message.createdAt) - +new Date(prev.createdAt) < GROUP_WINDOW_MS;

        return (
          <MessageItem
            key={message.id}
            message={message}
            isGrouped={isGrouped}
            canDelete={canDelete}
            canPin={canPin}
            highlighted={highlightedMessageId === message.id}
            onEdit={onEdit}
            onDelete={onDelete}
            onReact={onReact}
            onOpenThread={onOpenThread}
            onPin={onPin}
            onForward={onForward}
            onReport={onReport}
          />
        );
      })}

      <div ref={bottomRef} />
    </div>
  );
}
