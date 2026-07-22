'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Plus, Users } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { IDmConversation, IPublicUser } from '@livechat/shared';
import { cn } from '@/lib/utils';
import { dmApi } from '@/lib/chat-api';
import { useAuthStore } from '@/store/auth.store';
import { useDmStore } from '@/store/dm.store';
import { useWorkspaceStore } from '@/store/workspace.store';
import { UserAvatar } from './user-avatar';
import { NewDmDialog } from '@/components/dm/new-dm-dialog';

export function DmList({ workspaceId }: { workspaceId: string }) {
  const conversations = useDmStore((s) => s.conversations);
  const setConversations = useDmStore((s) => s.setConversations);
  const [dialogOpen, setDialogOpen] = useState(false);

  const { data } = useQuery({
    queryKey: ['dm-conversations'],
    queryFn: dmApi.conversations,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (data) setConversations(data);
  }, [data, setConversations]);

  return (
    <div className="mt-4 px-2">
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Direct messages
        </span>
        <button
          onClick={() => setDialogOpen(true)}
          className="text-muted-foreground hover:text-foreground"
          title="New DM"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-1 flex flex-col gap-0.5">
        {conversations.map((c) => (
          <DmItem key={c.id} conversation={c} workspaceId={workspaceId} />
        ))}
        {conversations.length === 0 && (
          <p className="px-1 py-2 text-xs text-muted-foreground">No conversations yet</p>
        )}
      </div>
      <NewDmDialog open={dialogOpen} onOpenChange={setDialogOpen} workspaceId={workspaceId} />
    </div>
  );
}

function DmItem({
  conversation,
  workspaceId,
}: {
  conversation: IDmConversation;
  workspaceId: string;
}) {
  const router = useRouter();
  const params = useParams<{ conversationId?: string }>();
  const me = useAuthStore((s) => s.user);
  const presence = useWorkspaceStore((s) => s.presence);
  const isActive = params.conversationId === conversation.id;

  const others = conversation.participants.filter((p) => p.id !== me?.id);
  const label = conversation.isGroup
    ? (conversation.name ?? others.map((o) => o.displayName ?? o.username).join(', '))
    : (others[0]?.displayName ?? others[0]?.username ?? 'Unknown');

  const other: IPublicUser | undefined = others[0];

  return (
    <button
      onClick={() => router.push(`/workspace/${workspaceId}/dm/${conversation.id}`)}
      className={cn(
        'flex w-full items-center gap-2 rounded px-2 py-1.5 text-sm transition-colors',
        isActive
          ? 'bg-accent text-accent-foreground'
          : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
      )}
    >
      {conversation.isGroup ? (
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/20">
          <Users className="h-3.5 w-3.5 text-primary" />
        </div>
      ) : (
        <UserAvatar
          username={other?.username ?? '?'}
          displayName={other?.displayName}
          avatarUrl={other?.avatarUrl}
          status={other ? (presence[other.id] ?? other.status) : undefined}
          size="sm"
        />
      )}
      <span className={cn('truncate', conversation.unreadCount > 0 && 'font-semibold text-foreground')}>
        {label}
      </span>
      {conversation.unreadCount > 0 && (
        <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
          {conversation.unreadCount}
        </span>
      )}
    </button>
  );
}
