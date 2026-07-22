'use client';

import { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ChevronDown, Hash, Mic, MicOff, Plus, Volume2 } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChannelType, IChannel, IChannelCategory, MemberRole } from '@livechat/shared';
import { cn } from '@/lib/utils';
import { channelApi } from '@/lib/chat-api';
import { useWorkspaceStore } from '@/store/workspace.store';
import { useVoiceStore } from '@/store/voice.store';
import { UserAvatar } from '@/components/workspace/user-avatar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface ChannelListProps {
  workspaceId: string;
  channels: IChannel[];
  categories: IChannelCategory[];
  myRole?: MemberRole;
}

export function ChannelList({ workspaceId, channels, categories, myRole }: ChannelListProps) {
  const canManage = myRole === 'OWNER' || myRole === 'ADMIN';

  const grouped = useMemo(() => {
    const byCategory = new Map<string | null, IChannel[]>();
    for (const ch of [...channels].sort((a, b) => a.position - b.position)) {
      const key = ch.categoryId ?? null;
      byCategory.set(key, [...(byCategory.get(key) ?? []), ch]);
    }
    return byCategory;
  }, [channels]);

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => a.position - b.position),
    [categories],
  );

  return (
    <div className="flex flex-col gap-1 overflow-y-auto px-2">
      {/* Uncategorized channels first */}
      {(grouped.get(null) ?? []).map((channel) => (
        <ChannelItem key={channel.id} channel={channel} />
      ))}

      {sortedCategories.map((category) => (
        <CategorySection
          key={category.id}
          category={category}
          channels={grouped.get(category.id) ?? []}
        />
      ))}

      {canManage && <CreateChannelDialog workspaceId={workspaceId} />}
    </div>
  );
}

function CategorySection({
  category,
  channels,
}: {
  category: IChannelCategory;
  channels: IChannel[];
}) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="mt-3">
      <button
        onClick={() => setCollapsed((c) => !c)}
        className="flex w-full items-center gap-1 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
      >
        <ChevronDown className={cn('h-3 w-3 transition-transform', collapsed && '-rotate-90')} />
        {category.name}
      </button>
      {!collapsed && (
        <div className="mt-1 flex flex-col gap-0.5">
          {channels.map((channel) => (
            <ChannelItem key={channel.id} channel={channel} />
          ))}
        </div>
      )}
    </div>
  );
}

function ChannelItem({ channel }: { channel: IChannel }) {
  const router = useRouter();
  const params = useParams<{ channelId?: string }>();
  const unread = useWorkspaceStore((s) => s.unreads[channel.id]);
  const roster = useVoiceStore((s) => s.rosters[channel.id] ?? []);
  const isVoice = channel.type === 'VOICE';
  const isActive = params.channelId === channel.id;
  const hasUnread = !isVoice && (unread?.count ?? 0) > 0;
  const mentionCount = isVoice ? 0 : (unread?.mentionCount ?? 0);

  return (
    <div>
      <button
        onClick={() => router.push(`/workspace/${channel.workspaceId}/channel/${channel.id}`)}
        className={cn(
          'group flex w-full items-center gap-1.5 rounded px-2 py-1 text-sm transition-colors',
          isActive
            ? 'bg-accent text-accent-foreground'
            : hasUnread
              ? 'font-semibold text-foreground hover:bg-accent/50'
              : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
        )}
      >
        {isVoice ? (
          <Volume2 className="h-4 w-4 shrink-0 opacity-60" />
        ) : (
          <Hash className="h-4 w-4 shrink-0 opacity-60" />
        )}
        <span className="truncate">{channel.name}</span>
        {mentionCount > 0 && (
          <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
            {mentionCount}
          </span>
        )}
        {mentionCount === 0 && hasUnread && !isActive && (
          <span className="ml-auto h-2 w-2 rounded-full bg-foreground" />
        )}
      </button>

      {/* Connected voice participants */}
      {isVoice && roster.length > 0 && (
        <div className="ml-6 flex flex-col gap-0.5 py-0.5">
          {roster.map((p) => (
            <div
              key={p.userId}
              className={cn(
                'flex items-center gap-1.5 rounded px-2 py-0.5 text-xs text-muted-foreground',
                p.speaking && 'text-green-500',
              )}
            >
              <UserAvatar
                username={p.username}
                displayName={p.displayName}
                avatarUrl={p.avatarUrl}
                size="sm"
                className={cn('scale-90', p.speaking && 'rounded-full ring-1 ring-green-500')}
              />
              <span className="truncate">{p.displayName ?? p.username}</span>
              {p.muted ? (
                <MicOff className="ml-auto h-3 w-3 text-red-400" />
              ) : (
                p.speaking && <Mic className="ml-auto h-3 w-3 text-green-500" />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CreateChannelDialog({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<ChannelType>('TEXT');
  const queryClient = useQueryClient();

  const createMutation = useMutation({
    mutationFn: () =>
      channelApi.create(workspaceId, {
        name: name.toLowerCase().trim().replace(/\s+/g, '-'),
        type,
      }),
    onSuccess: (channel) => {
      useWorkspaceStore.getState().addChannel(workspaceId, channel);
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      setOpen(false);
      setName('');
      setType('TEXT');
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button className="mt-2 flex w-full items-center gap-1.5 rounded px-2 py-1 text-sm text-muted-foreground hover:bg-accent/50 hover:text-foreground">
          <Plus className="h-4 w-4" />
          Add channel
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create channel</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) createMutation.mutate();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label>Channel type</Label>
            <div className="grid grid-cols-2 gap-2">
              <TypeOption
                selected={type === 'TEXT'}
                onClick={() => setType('TEXT')}
                icon={<Hash className="h-4 w-4" />}
                label="Text"
                description="Messages, files, threads"
              />
              <TypeOption
                selected={type === 'VOICE'}
                onClick={() => setType('VOICE')}
                icon={<Volume2 className="h-4 w-4" />}
                label="Voice"
                description="Voice, video, screen share"
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="channel-name">Channel name</Label>
            <Input
              id="channel-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="new-channel"
              autoFocus
            />
          </div>
          {createMutation.isError && (
            <p className="text-sm text-destructive">
              {(createMutation.error as Error)?.message ?? 'Failed to create channel'}
            </p>
          )}
          <Button type="submit" disabled={!name.trim() || createMutation.isPending}>
            {createMutation.isPending ? 'Creating…' : 'Create channel'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TypeOption({
  selected,
  onClick,
  icon,
  label,
  description,
}: {
  selected: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  description: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex flex-col items-start gap-1 rounded-md border p-3 text-left transition-colors',
        selected ? 'border-primary bg-primary/10' : 'hover:bg-accent/50',
      )}
    >
      <span className={cn('flex items-center gap-1.5 text-sm font-medium', selected && 'text-primary')}>
        {icon}
        {label}
      </span>
      <span className="text-[11px] text-muted-foreground">{description}</span>
    </button>
  );
}
