'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { WS_EVENTS } from '@livechat/shared';
import { voiceApi, workspaceApi } from '@/lib/chat-api';
import { useSocket } from '@/hooks/use-socket';
import { useSocketStore } from '@/store/socket.store';
import { useWorkspaceStore } from '@/store/workspace.store';
import { useVoiceStore } from '@/store/voice.store';
import { WorkspaceSidebar } from '@/components/workspace/workspace-sidebar';

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ workspaceId: string }>();
  const router = useRouter();
  const workspaceId = params.workspaceId;

  // Initialize sockets once inside the workspace shell
  useSocket();
  const socket = useSocketStore((s) => s.socket);
  const isConnected = useSocketStore((s) => s.isConnected);

  const { data: workspaces } = useQuery({
    queryKey: ['workspaces'],
    queryFn: workspaceApi.list,
  });

  const {
    data: workspace,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: () => workspaceApi.get(workspaceId),
    enabled: !!workspaceId,
  });

  const { data: unreads } = useQuery({
    queryKey: ['unreads', workspaceId],
    queryFn: () => workspaceApi.unreads(workspaceId),
    enabled: !!workspaceId,
    refetchOnWindowFocus: false,
  });

  // Hydrate stores
  useEffect(() => {
    if (workspaces) useWorkspaceStore.getState().setWorkspaces(workspaces);
  }, [workspaces]);

  useEffect(() => {
    if (!workspace) return;
    const store = useWorkspaceStore.getState();
    store.setActiveWorkspace(workspace.id);
    store.setChannels(workspace.id, workspace.channels);
    store.setCategories(workspace.id, workspace.categories);
  }, [workspace]);

  useEffect(() => {
    if (unreads) useWorkspaceStore.getState().setUnreads(unreads);
  }, [unreads]);

  // Hydrate voice channel rosters (kept live by voice:state events afterwards)
  useEffect(() => {
    if (!workspaceId) return;
    voiceApi
      .states(workspaceId)
      .then((states) => {
        const store = useVoiceStore.getState();
        for (const s of states) store.setRoster(s.channelId, s.participants);
      })
      .catch(() => {});
  }, [workspaceId]);

  // Join the workspace rooms whenever the socket (re)connects
  useEffect(() => {
    if (!socket || !isConnected || !workspaceId) return;
    socket.emit(WS_EVENTS.WORKSPACE_JOIN, { workspaceId });
    return () => {
      socket.emit(WS_EVENTS.WORKSPACE_LEAVE, { workspaceId });
    };
  }, [socket, isConnected, workspaceId]);

  useEffect(() => {
    if (isError) router.replace('/workspaces');
  }, [isError, router]);

  // Live channel state from the store (kept in sync by socket events)
  const channels = useWorkspaceStore((s) => s.channels[workspaceId] ?? []);
  const categories = useWorkspaceStore((s) => s.categories[workspaceId] ?? []);

  if (isLoading || !workspace) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <WorkspaceSidebar
        workspace={workspace}
        channels={channels}
        categories={categories}
        myRole={workspace.myRole}
      />
      <main className="flex min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}
