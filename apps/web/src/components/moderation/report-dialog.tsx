'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { IMessage } from '@livechat/shared';
import { moderationApi } from '@/lib/chat-api';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Markdown } from '@/components/chat/markdown';

const REASONS = ['Spam', 'Harassment', 'Hate speech', 'Inappropriate content', 'Other'];

interface ReportDialogProps {
  workspaceId: string;
  message: IMessage | null;
  onClose: () => void;
}

export function ReportDialog({ workspaceId, message, onClose }: ReportDialogProps) {
  const [reason, setReason] = useState(REASONS[0]);
  const [detail, setDetail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!message) return;
    setSubmitting(true);
    try {
      await moderationApi.report(workspaceId, {
        messageId: message.id,
        reportedUserId: message.author.id,
        reason: detail.trim() ? `${reason}: ${detail.trim()}` : reason,
      });
      setDone(true);
      setTimeout(() => {
        onClose();
        setDone(false);
        setDetail('');
        setReason(REASONS[0]);
      }, 1200);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={!!message} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Report message</DialogTitle>
        </DialogHeader>

        {done ? (
          <p className="py-6 text-center text-sm text-green-600">
            Report submitted. Thanks for helping keep the community safe.
          </p>
        ) : (
          <>
            {message && (
              <div className="max-h-24 overflow-y-auto rounded-md border-l-4 border-muted-foreground/40 bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
                <span className="mb-1 block text-xs font-medium">
                  {message.author.displayName ?? message.author.username}
                </span>
                <Markdown content={message.content || '(attachment)'} />
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Reason</label>
              <div className="flex flex-wrap gap-2">
                {REASONS.map((r) => (
                  <button
                    key={r}
                    onClick={() => setReason(r)}
                    className={`rounded-full border px-3 py-1 text-xs ${
                      reason === r ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-accent'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="Additional detail (optional)"
              rows={3}
              className="w-full resize-none rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            />

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={submit} disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Submit report
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
