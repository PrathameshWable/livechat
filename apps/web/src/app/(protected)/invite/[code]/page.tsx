'use client';

import { useParams, useRouter } from 'next/navigation';
import { Loader2, Users } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inviteApi } from '@/lib/chat-api';
import { getErrorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';

export default function InvitePage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: preview, isLoading, isError, error } = useQuery({
    queryKey: ['invite', params.code],
    queryFn: () => inviteApi.preview(params.code),
    retry: false,
  });

  const joinMutation = useMutation({
    mutationFn: () => inviteApi.join(params.code),
    onSuccess: ({ workspaceId }) => {
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      router.push(`/workspace/${workspaceId}`);
    },
    onError: (e) => {
      // Already a member → just open the workspace
      if (getErrorMessage(e).toLowerCase().includes('already a member') && preview) {
        router.push(`/workspace/${preview.workspace.id}`);
      }
    },
  });

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isError || !preview) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="text-center">
          <h1 className="text-xl font-bold">Invite invalid</h1>
          <p className="mt-1 text-sm text-muted-foreground">{getErrorMessage(error)}</p>
          <Button className="mt-4" variant="outline" onClick={() => router.push('/workspaces')}>
            Back to workspaces
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-xl border p-8 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/15 text-2xl font-bold text-primary">
          {preview.workspace.name.slice(0, 2).toUpperCase()}
        </div>
        <p className="text-sm text-muted-foreground">You have been invited to join</p>
        <h1 className="mt-1 text-xl font-bold">{preview.workspace.name}</h1>
        {preview.workspace.description && (
          <p className="mt-2 text-sm text-muted-foreground">{preview.workspace.description}</p>
        )}
        <p className="mt-3 flex items-center justify-center gap-1 text-xs text-muted-foreground">
          <Users className="h-3.5 w-3.5" /> {preview.workspace.memberCount} members
        </p>

        {joinMutation.isError && (
          <p className="mt-3 text-sm text-destructive">{getErrorMessage(joinMutation.error)}</p>
        )}

        <Button
          className="mt-5 w-full"
          onClick={() => joinMutation.mutate()}
          disabled={joinMutation.isPending}
        >
          {joinMutation.isPending ? 'Joining…' : 'Accept invite'}
        </Button>
      </div>
    </div>
  );
}
