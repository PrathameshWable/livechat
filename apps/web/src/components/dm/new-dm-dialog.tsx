'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { IPublicUser } from '@livechat/shared';
import { dmApi, userApi } from '@/lib/chat-api';
import { getErrorMessage } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { useDmStore } from '@/store/dm.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { UserAvatar } from '@/components/workspace/user-avatar';

interface NewDmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
}

export function NewDmDialog({ open, onOpenChange, workspaceId }: NewDmDialogProps) {
  const router = useRouter();
  const me = useAuthStore((s) => s.user);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<IPublicUser[]>([]);
  const [selected, setSelected] = useState<IPublicUser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => {
      userApi
        .search(query.trim())
        .then((users) =>
          setResults(users.filter((u) => u.id !== me?.id && !selected.some((s) => s.id === u.id))),
        )
        .catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [query, me?.id, selected]);

  const reset = () => {
    setQuery('');
    setResults([]);
    setSelected([]);
    setError(null);
  };

  const start = async () => {
    if (selected.length === 0 || submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      if (selected.length === 1) {
        const result = await dmApi.open(selected[0].id);
        if (result.type === 'request') {
          setError('This user is not in any of your workspaces — a DM request has been sent.');
          setSubmitting(false);
          return;
        }
        useDmStore.getState().upsertConversation(result.conversation);
        onOpenChange(false);
        reset();
        router.push(`/workspace/${workspaceId}/dm/${result.conversation.id}`);
      } else {
        const conversation = await dmApi.createGroup(selected.map((s) => s.id));
        useDmStore.getState().upsertConversation(conversation);
        onOpenChange(false);
        reset();
        router.push(`/workspace/${workspaceId}/dm/${conversation.id}`);
      }
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New direct message</DialogTitle>
        </DialogHeader>

        {selected.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selected.map((u) => (
              <span
                key={u.id}
                className="flex items-center gap-1 rounded-full bg-primary/15 py-0.5 pl-2 pr-1 text-xs font-medium text-primary"
              >
                {u.displayName ?? u.username}
                <button
                  onClick={() => setSelected((s) => s.filter((x) => x.id !== u.id))}
                  className="rounded-full p-0.5 hover:bg-primary/20"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search users by username…"
          autoFocus
        />

        <div className="max-h-56 overflow-y-auto">
          {results.map((user) => (
            <button
              key={user.id}
              onClick={() => {
                if (selected.length >= 9) return;
                setSelected((s) => [...s, user]);
                setQuery('');
              }}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
            >
              <UserAvatar
                username={user.username}
                displayName={user.displayName}
                avatarUrl={user.avatarUrl}
                size="sm"
              />
              <span>{user.displayName ?? user.username}</span>
              <span className="text-xs text-muted-foreground">@{user.username}</span>
            </button>
          ))}
          {query.trim() && results.length === 0 && (
            <p className="px-2 py-3 text-sm text-muted-foreground">No users found</p>
          )}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button onClick={start} disabled={selected.length === 0 || submitting}>
          {submitting
            ? 'Starting…'
            : selected.length > 1
              ? `Create group DM (${selected.length + 1} people)`
              : 'Start conversation'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
