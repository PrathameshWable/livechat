'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useMessageStore } from '@/store/message.store';
import { MessageItem } from './message-item';
import { RichComposer } from '@/components/chat/rich-composer';

interface ThreadPanelProps {
  channelName: string;
  canDelete: boolean;
  onSendReply: (content: string, parentId: string) => void;
  onEdit: (messageId: string, content: string) => void;
  onDelete: (messageId: string) => void;
  onReact: (messageId: string, emoji: string, reacted: boolean) => void;
}

export function ThreadPanel({
  channelName,
  canDelete,
  onSendReply,
  onEdit,
  onDelete,
  onReact,
}: ThreadPanelProps) {
  const root = useMessageStore((s) => s.threadRoot);
  const replies = useMessageStore((s) => s.threadReplies);
  const closeThread = useMessageStore((s) => s.closeThread);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView();
  }, [replies.length]);

  if (!root) return null;

  return (
    <aside className="flex w-96 shrink-0 flex-col border-l bg-background">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Thread</h2>
          <p className="text-xs text-muted-foreground">#{channelName}</p>
        </div>
        <button
          onClick={closeThread}
          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          title="Close thread"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto pb-3">
        <MessageItem
          message={root}
          isGrouped={false}
          canDelete={canDelete}
          inThread
          onEdit={onEdit}
          onDelete={onDelete}
          onReact={onReact}
        />

        {replies.length > 0 && (
          <div className="my-2 flex items-center gap-2 px-4">
            <div className="h-px flex-1 bg-border" />
            <span className="text-[11px] text-muted-foreground">
              {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>
        )}

        {replies.map((reply, i) => {
          const prev = replies[i - 1];
          const isGrouped =
            !!prev &&
            !prev.isDeleted &&
            prev.author.id === reply.author.id &&
            +new Date(reply.createdAt) - +new Date(prev.createdAt) < 7 * 60 * 1000;
          return (
            <MessageItem
              key={reply.id}
              message={reply}
              isGrouped={isGrouped}
              canDelete={canDelete}
              inThread
              onEdit={onEdit}
              onDelete={onDelete}
              onReact={onReact}
            />
          );
        })}
        <div ref={bottomRef} />
      </div>

      <RichComposer
        placeholder="Reply in thread..."
        autoFocus
        onSend={(content) => {
          if (!content) return false;
          onSendReply(content, root.id);
        }}
      />
    </aside>
  );
}
