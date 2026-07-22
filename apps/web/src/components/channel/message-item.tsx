'use client';

import { useState } from 'react';
import {
  CornerUpRight,
  Flag,
  MessageSquareText,
  Pencil,
  Pin,
  PinOff,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';
import { LocalMessage } from '@/store/message.store';
import { UserAvatar } from '@/components/workspace/user-avatar';
import { Markdown } from '@/components/chat/markdown';
import { AttachmentList } from '@/components/chat/attachment-view';
import { LinkPreviewList } from '@/components/chat/link-preview-card';
import { ReactionRow } from '@/components/chat/reaction-row';
import { EmojiPicker } from '@/components/chat/emoji-picker';

interface MessageItemProps {
  message: LocalMessage;
  isGrouped: boolean; // consecutive message from the same author
  canDelete: boolean;
  canPin?: boolean;
  highlighted?: boolean;
  /** hide thread affordances (inside the thread panel itself) */
  inThread?: boolean;
  onEdit: (messageId: string, content: string) => void;
  onDelete: (messageId: string) => void;
  onReact?: (messageId: string, emoji: string, reacted: boolean) => void;
  onOpenThread?: (message: LocalMessage) => void;
  onPin?: (messageId: string, pinned: boolean) => void;
  onForward?: (message: LocalMessage) => void;
  onReport?: (message: LocalMessage) => void;
}

function formatTime(date: Date | string) {
  return new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDate(date: Date | string) {
  return new Date(date).toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function MessageItem({
  message,
  isGrouped,
  canDelete,
  canPin,
  highlighted,
  inThread,
  onEdit,
  onDelete,
  onReact,
  onOpenThread,
  onPin,
  onForward,
  onReport,
}: MessageItemProps) {
  const me = useAuthStore((s) => s.user);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [reactPickerOpen, setReactPickerOpen] = useState(false);
  const isMine = message.author.id === me?.id;
  const isPinned = !!message.pinnedAt;

  const submitEdit = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== message.content) onEdit(message.id, trimmed);
    setEditing(false);
  };

  return (
    <div
      id={`msg-${message.id}`}
      className={cn(
        'group relative flex gap-3 px-4 transition-colors hover:bg-accent/30',
        isGrouped ? 'py-0.5' : 'mt-3 py-1',
        message.pending && 'opacity-60',
        highlighted && 'animate-pulse bg-primary/10',
      )}
    >
      <div className="w-8 shrink-0">
        {!isGrouped && (
          <UserAvatar
            username={message.author.username}
            displayName={message.author.displayName}
            avatarUrl={message.author.avatarUrl}
          />
        )}
      </div>

      <div className="min-w-0 flex-1">
        {!isGrouped && (
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold">
              {message.author.displayName ?? message.author.username}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {formatDate(message.createdAt)} at {formatTime(message.createdAt)}
            </span>
            {isPinned && (
              <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground">
                <Pin className="h-3 w-3" /> pinned
              </span>
            )}
          </div>
        )}

        {/* Forwarded message block */}
        {message.forwardOf && (
          <div className="mt-1 rounded-md border-l-4 border-muted-foreground/40 bg-muted/40 px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              <CornerUpRight className="mr-1 inline h-3 w-3" />
              Forwarded from #{message.forwardOf.channelName} · {message.forwardOf.authorName}
            </p>
            <div className="mt-0.5 text-sm text-muted-foreground">
              <Markdown content={message.forwardOf.content} />
            </div>
          </div>
        )}

        {message.isDeleted ? (
          <p className="text-sm italic text-muted-foreground">Message deleted</p>
        ) : editing ? (
          <div className="mt-1">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submitEdit();
                }
                if (e.key === 'Escape') setEditing(false);
              }}
              className="w-full resize-none rounded border bg-background p-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              rows={2}
              autoFocus
            />
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Enter to save · Escape to cancel
            </p>
          </div>
        ) : (
          <>
            {message.content && (
              <div className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                <Markdown content={message.content} />
                {message.isEdited && (
                  <span className="ml-1 text-[10px] text-muted-foreground">(edited)</span>
                )}
              </div>
            )}

            <AttachmentList attachments={message.attachments ?? []} />
            <LinkPreviewList previews={message.linkPreviews} />

            {onReact && (
              <ReactionRow
                reactions={message.reactions ?? []}
                myUserId={me?.id}
                onToggle={(emoji, reacted) => onReact(message.id, emoji, reacted)}
              />
            )}

            {/* Thread chip */}
            {!inThread && message.replyCount > 0 && onOpenThread && (
              <button
                onClick={() => onOpenThread(message)}
                className="mt-1 flex items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1 text-xs font-medium text-primary hover:bg-muted"
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                {message.replyCount} {message.replyCount === 1 ? 'reply' : 'replies'}
                {message.lastReplyAt && (
                  <span className="font-normal text-muted-foreground">
                    · last {formatTime(message.lastReplyAt)}
                  </span>
                )}
              </button>
            )}
          </>
        )}
      </div>

      {/* Hover actions */}
      {!message.isDeleted && !editing && !message.pending && (
        <div className="absolute -top-3 right-4 hidden items-center gap-0.5 rounded-md border bg-background p-0.5 shadow-sm group-hover:flex">
          {onReact && (
            <div className="relative">
              <button
                onClick={() => setReactPickerOpen(true)}
                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                title="Add reaction"
              >
                <SmilePlus className="h-3.5 w-3.5" />
              </button>
              {reactPickerOpen && (
                <EmojiPicker
                  className="absolute right-0 top-7"
                  onClose={() => setReactPickerOpen(false)}
                  onPick={(emoji) => {
                    setReactPickerOpen(false);
                    const reacted = !!me && !!message.reactions?.find(
                      (g) => g.emoji === emoji && g.userIds.includes(me.id),
                    );
                    onReact(message.id, emoji, reacted);
                  }}
                />
              )}
            </div>
          )}
          {!inThread && onOpenThread && (
            <button
              onClick={() => onOpenThread(message)}
              className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Reply in thread"
            >
              <MessageSquareText className="h-3.5 w-3.5" />
            </button>
          )}
          {onForward && (
            <button
              onClick={() => onForward(message)}
              className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Forward"
            >
              <CornerUpRight className="h-3.5 w-3.5" />
            </button>
          )}
          {canPin && onPin && (
            <button
              onClick={() => onPin(message.id, isPinned)}
              className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              title={isPinned ? 'Unpin' : 'Pin'}
            >
              {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
            </button>
          )}
          {!isMine && onReport && (
            <button
              onClick={() => onReport(message)}
              className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
              title="Report"
            >
              <Flag className="h-3.5 w-3.5" />
            </button>
          )}
          {isMine && (
            <button
              onClick={() => {
                setDraft(message.content);
                setEditing(true);
              }}
              className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Edit"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          {(isMine || canDelete) && (
            <button
              onClick={() => onDelete(message.id)}
              className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-destructive"
              title="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
