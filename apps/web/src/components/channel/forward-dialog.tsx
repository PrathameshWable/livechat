'use client';

import { useState } from 'react';
import { Hash, Loader2 } from 'lucide-react';
import { IMessage } from '@livechat/shared';
import { messageApi } from '@/lib/chat-api';
import { useWorkspaceStore } from '@/store/workspace.store';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Markdown } from '@/components/chat/markdown';
import { cn } from '@/lib/utils';

interface ForwardDialogProps {
  message: IMessage | null;
  onClose: () => void;
}

export function ForwardDialog({ message, onClose }: ForwardDialogProps) {
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const channels = useWorkspaceStore((s) =>
    activeWorkspaceId ? s.channels[activeWorkspaceId] ?? [] : [],
  );
  const [targetId, setTargetId] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const forward = async () => {
    if (!message || !targetId) return;
    setSending(true);
    setError('');
    try {
      await messageApi.forward(message.id, targetId, comment.trim() || undefined);
      onClose();
      setComment('');
      setTargetId(null);
    } catch (err) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Failed to forward message',
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={!!message} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Forward message</DialogTitle>
        </DialogHeader>

        {message && (
          <div className="max-h-24 overflow-y-auto rounded-md border-l-4 border-muted-foreground/40 bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            <Markdown content={message.content || '(attachment)'} />
          </div>
        )}

        <div className="max-h-52 overflow-y-auto rounded-md border">
          {channels.map((channel) => (
            <button
              key={channel.id}
              onClick={() => setTargetId(channel.id)}
              className={cn(
                'flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-accent',
                targetId === channel.id && 'bg-primary/10 font-medium text-primary',
              )}
            >
              <Hash className="h-4 w-4 text-muted-foreground" />
              {channel.name}
            </button>
          ))}
        </div>

        <input
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Add a comment (optional)"
          className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
        />

        {error && <p className="text-xs text-destructive">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={forward} disabled={!targetId || sending}>
            {sending && <Loader2 className="h-4 w-4 animate-spin" />}
            Forward
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
