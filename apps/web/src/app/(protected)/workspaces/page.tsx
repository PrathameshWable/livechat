'use client';

import { useRouter } from 'next/navigation';
import { Loader2, Plus, Users } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { workspaceApi } from '@/lib/chat-api';
import { Button } from '@/components/ui/button';

export default function WorkspacesPage() {
  const router = useRouter();
  const { data: workspaces, isLoading } = useQuery({
    queryKey: ['workspaces'],
    queryFn: workspaceApi.list,
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md">
        <h1 className="mb-1 text-2xl font-bold">Your workspaces</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          Pick a workspace to open, or create a new one.
        </p>

        <div className="flex flex-col gap-2">
          {workspaces?.map((w) => (
            <button
              key={w.id}
              onClick={() => router.push(`/workspace/${w.id}`)}
              className="flex items-center gap-3 rounded-lg border p-4 text-left transition-colors hover:bg-accent"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 font-bold text-primary">
                {w.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{w.name}</p>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Users className="h-3 w-3" /> {w.memberCount} members · {w.myRole.toLowerCase()}
                </p>
              </div>
            </button>
          ))}

          {workspaces?.length === 0 && (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              You are not in any workspace yet.
            </p>
          )}
        </div>

        <Button className="mt-4 w-full" onClick={() => router.push('/workspaces/new')}>
          <Plus className="h-4 w-4" /> Create a workspace
        </Button>
      </div>
    </div>
  );
}
