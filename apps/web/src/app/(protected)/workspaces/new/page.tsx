'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { workspaceApi } from '@/lib/chat-api';
import { getErrorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function NewWorkspacePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const createMutation = useMutation({
    mutationFn: () =>
      workspaceApi.create({ name: name.trim(), description: description.trim() || undefined }),
    onSuccess: (workspace) => {
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      router.push(`/workspace/${workspace.id}`);
    },
  });

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md">
        <h1 className="mb-1 text-2xl font-bold">Create a workspace</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          A workspace is where your team communicates. A #general channel is created automatically.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim().length >= 2) createMutation.mutate();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="ws-name">Workspace name</Label>
            <Input
              id="ws-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Corp"
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="ws-desc">Description (optional)</Label>
            <Input
              id="ws-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this workspace about?"
            />
          </div>

          {createMutation.isError && (
            <p className="text-sm text-destructive">{getErrorMessage(createMutation.error)}</p>
          )}

          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => router.back()}>
              Cancel
            </Button>
            <Button
              type="submit"
              className="flex-1"
              disabled={name.trim().length < 2 || createMutation.isPending}
            >
              {createMutation.isPending ? 'Creating…' : 'Create workspace'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
