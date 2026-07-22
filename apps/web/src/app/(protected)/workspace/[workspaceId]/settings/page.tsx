'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Ban, Check, Clock, Copy, Link as LinkIcon, Shield, Trash2, UserX } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MemberRole } from '@livechat/shared';
import { inviteApi, moderationApi, workspaceApi } from '@/lib/chat-api';
import { getErrorMessage } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { UserAvatar } from '@/components/workspace/user-avatar';
import { ModerationPanel } from '@/components/moderation/moderation-panel';
import { NotificationSettings } from '@/components/notifications/notification-settings';

const ASSIGNABLE_ROLES: MemberRole[] = ['ADMIN', 'MODERATOR', 'MEMBER'];

export default function WorkspaceSettingsPage() {
  const params = useParams<{ workspaceId: string }>();
  const router = useRouter();
  const workspaceId = params.workspaceId;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl p-6">
        <button
          onClick={() => router.push(`/workspace/${workspaceId}`)}
          className="mb-4 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Back to workspace
        </button>

        <h1 className="mb-6 text-2xl font-bold">Workspace settings</h1>

        <GeneralSection workspaceId={workspaceId} />
        <InvitesSection workspaceId={workspaceId} />
        <MembersSection workspaceId={workspaceId} />
        <ModerationPanel workspaceId={workspaceId} />

        <section className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Notifications</h2>
          <NotificationSettings />
        </section>
      </div>
    </div>
  );
}

function GeneralSection({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const { data: workspace } = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: () => workspaceApi.get(workspaceId),
  });
  const [name, setName] = useState<string | null>(null);
  const [description, setDescription] = useState<string | null>(null);

  const updateMutation = useMutation({
    mutationFn: () =>
      workspaceApi.update(workspaceId, {
        name: name ?? workspace?.name,
        description: description ?? workspace?.description ?? undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    },
  });

  if (!workspace) return null;

  return (
    <section className="mb-8 rounded-lg border p-5">
      <h2 className="mb-4 font-semibold">General</h2>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label>Name</Label>
          <Input value={name ?? workspace.name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Description</Label>
          <Input
            value={description ?? workspace.description ?? ''}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this workspace about?"
          />
        </div>
        <Button
          className="self-start"
          size="sm"
          onClick={() => updateMutation.mutate()}
          disabled={updateMutation.isPending || (name === null && description === null)}
        >
          {updateMutation.isPending ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </section>
  );
}

function InvitesSection({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data: invites } = useQuery({
    queryKey: ['invites', workspaceId],
    queryFn: () => inviteApi.list(workspaceId),
  });

  const createMutation = useMutation({
    mutationFn: () => inviteApi.create(workspaceId, { expiresInDays: 7 }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['invites', workspaceId] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (inviteId: string) => inviteApi.delete(workspaceId, inviteId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['invites', workspaceId] }),
  });

  const copyLink = (id: string, code: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/invite/${code}`);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <section className="mb-8 rounded-lg border p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-semibold">Invite links</h2>
        <Button size="sm" onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>
          <LinkIcon className="h-4 w-4" /> New invite (7 days)
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        {invites?.map((invite) => (
          <div key={invite.id} className="flex items-center gap-2 rounded border px-3 py-2 text-sm">
            <code className="font-mono text-primary">{invite.code}</code>
            <span className="text-xs text-muted-foreground">
              {invite.useCount}
              {invite.maxUses ? `/${invite.maxUses}` : ''} uses ·{' '}
              {invite.expiresAt
                ? `expires ${new Date(invite.expiresAt).toLocaleDateString()}`
                : 'never expires'}
            </span>
            <div className="ml-auto flex items-center gap-1">
              <button
                onClick={() => copyLink(invite.id, invite.code)}
                className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                title="Copy link"
              >
                {copiedId === invite.id ? (
                  <Check className="h-4 w-4 text-green-500" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
              <button
                onClick={() => deleteMutation.mutate(invite.id)}
                className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive"
                title="Revoke"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
        {invites?.length === 0 && (
          <p className="text-sm text-muted-foreground">No active invites.</p>
        )}
      </div>
    </section>
  );
}

function MembersSection({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const me = useAuthStore((s) => s.user);
  const [error, setError] = useState<string | null>(null);

  const { data: members } = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => workspaceApi.members(workspaceId),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['members', workspaceId] });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: MemberRole }) =>
      workspaceApi.updateMemberRole(workspaceId, userId, role),
    onSuccess: invalidate,
    onError: (e) => setError(getErrorMessage(e)),
  });

  const kickMutation = useMutation({
    mutationFn: (userId: string) => workspaceApi.kickMember(workspaceId, userId),
    onSuccess: invalidate,
    onError: (e) => setError(getErrorMessage(e)),
  });

  return (
    <section className="rounded-lg border p-5">
      <h2 className="mb-4 font-semibold">Members ({members?.length ?? 0})</h2>
      {error && <p className="mb-3 text-sm text-destructive">{error}</p>}

      <div className="flex flex-col gap-1">
        {members?.map((member) => (
          <div key={member.id} className="flex items-center gap-3 rounded px-2 py-2 hover:bg-accent/40">
            <UserAvatar
              username={member.user.username}
              displayName={member.user.displayName}
              avatarUrl={member.user.avatarUrl}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {member.nickname ?? member.user.displayName ?? member.user.username}
                {member.userId === me?.id && (
                  <span className="ml-1 text-xs text-muted-foreground">(you)</span>
                )}
              </p>
              <p className="text-xs text-muted-foreground">@{member.user.username}</p>
            </div>

            {member.role === 'OWNER' ? (
              <span className="rounded bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                OWNER
              </span>
            ) : member.userId === me?.id ? (
              <span className="rounded bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                {member.role}
              </span>
            ) : (
              <div className="flex items-center gap-1">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="rounded bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground hover:bg-accent">
                      {member.role}
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {ASSIGNABLE_ROLES.map((role) => (
                      <DropdownMenuItem
                        key={role}
                        onClick={() => roleMutation.mutate({ userId: member.userId, role })}
                        className={member.role === role ? 'bg-accent' : ''}
                      >
                        {role}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive"
                      title="Moderate"
                    >
                      <Shield className="h-4 w-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={() =>
                        moderationApi
                          .timeout(workspaceId, member.userId, 10, 'Timed out by moderator')
                          .catch(() => {})
                      }
                    >
                      <Clock className="mr-2 h-4 w-4" /> Timeout 10 min
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        moderationApi
                          .timeout(workspaceId, member.userId, 60, 'Timed out by moderator')
                          .catch(() => {})
                      }
                    >
                      <Clock className="mr-2 h-4 w-4" /> Timeout 1 hour
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive"
                      onClick={() => {
                        moderationApi.ban(workspaceId, member.userId).catch(() => {});
                        queryClient.invalidateQueries({ queryKey: ['members', workspaceId] });
                      }}
                    >
                      <Ban className="mr-2 h-4 w-4" /> Ban from workspace
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <button
                  onClick={() => kickMutation.mutate(member.userId)}
                  className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive"
                  title="Kick member"
                >
                  <UserX className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
