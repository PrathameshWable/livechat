'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useWorkspaceStore } from '@/store/workspace.store';

/** Redirects to the first channel of the workspace. */
export default function WorkspaceIndexPage() {
  const params = useParams<{ workspaceId: string }>();
  const router = useRouter();
  const channels = useWorkspaceStore((s) => s.channels[params.workspaceId] ?? []);

  useEffect(() => {
    if (channels.length > 0) {
      const first = [...channels].sort((a, b) => a.position - b.position)[0];
      router.replace(`/workspace/${params.workspaceId}/channel/${first.id}`);
    }
  }, [channels, params.workspaceId, router]);

  return (
    <div className="flex flex-1 items-center justify-center text-muted-foreground">
      {channels.length === 0 ? 'No channels yet' : 'Opening channel…'}
    </div>
  );
}
