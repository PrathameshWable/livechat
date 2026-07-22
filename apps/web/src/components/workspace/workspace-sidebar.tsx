'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronsUpDown, Plus, Search, Settings } from 'lucide-react';
import { IChannel, IChannelCategory, IWorkspaceWithMeta, MemberRole } from '@livechat/shared';
import { useAuthStore } from '@/store/auth.store';
import { useWorkspaceStore } from '@/store/workspace.store';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SearchModal } from '@/components/search/search-modal';
import { NotificationCenter } from '@/components/notifications/notification-center';
import { ChannelList } from './channel-list';
import { DmList } from './dm-list';
import { UserAvatar } from './user-avatar';

interface WorkspaceSidebarProps {
  workspace: IWorkspaceWithMeta;
  channels: IChannel[];
  categories: IChannelCategory[];
  myRole?: MemberRole;
}

export function WorkspaceSidebar({
  workspace,
  channels,
  categories,
  myRole,
}: WorkspaceSidebarProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const canManage = myRole === 'OWNER' || myRole === 'ADMIN';
  const [searchOpen, setSearchOpen] = useState(false);

  // Cmd/Ctrl+K opens search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r bg-muted/30">
      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      {/* Workspace switcher */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center justify-between border-b px-4 py-3 text-left transition-colors hover:bg-accent/50">
            <div className="min-w-0">
              <p className="truncate font-semibold">{workspace.name}</p>
              <p className="text-xs text-muted-foreground">{workspace.memberCount} members</p>
            </div>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          {workspaces.map((w) => (
            <DropdownMenuItem
              key={w.id}
              onClick={() => router.push(`/workspace/${w.id}`)}
              className={w.id === workspace.id ? 'bg-accent' : ''}
            >
              {w.name}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => router.push('/workspaces/new')}>
            <Plus className="mr-2 h-4 w-4" /> Create workspace
          </DropdownMenuItem>
          {canManage && (
            <DropdownMenuItem onClick={() => router.push(`/workspace/${workspace.id}/settings`)}>
              <Settings className="mr-2 h-4 w-4" /> Workspace settings
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Channels + DMs */}
      {/* Search + notifications */}
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <button
          onClick={() => setSearchOpen(true)}
          className="flex flex-1 items-center gap-2 rounded-md border bg-background px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent"
        >
          <Search className="h-3.5 w-3.5" />
          Search
          <kbd className="ml-auto rounded border bg-muted px-1 text-[10px]">⌘K</kbd>
        </button>
        <NotificationCenter />
      </div>

      <div className="flex-1 overflow-y-auto py-3">
        <ChannelList
          workspaceId={workspace.id}
          channels={channels}
          categories={categories}
          myRole={myRole}
        />
        <DmList workspaceId={workspace.id} />
      </div>

      {/* User bar */}
      <div className="flex items-center gap-2 border-t px-3 py-2.5">
        <UserAvatar
          username={user?.username ?? '?'}
          displayName={user?.displayName}
          avatarUrl={user?.avatarUrl}
          status={user?.status ?? 'ONLINE'}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user?.displayName ?? user?.username}</p>
          <p className="truncate text-xs text-muted-foreground">@{user?.username}</p>
        </div>
        <button
          onClick={() => router.push('/profile')}
          className="text-muted-foreground hover:text-foreground"
          title="Profile settings"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </aside>
  );
}
