'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock, FileText, Filter, Loader2, Shield, Trash2 } from 'lucide-react';
import {
  IAuditLogEntry,
  IReport,
  IWordFilter,
  IWorkspaceRole,
  PERMISSIONS,
  PermissionName,
} from '@livechat/shared';
import { moderationApi } from '@/lib/chat-api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type Tab = 'roles' | 'filters' | 'reports' | 'audit';

const PERMISSION_LABELS: Record<PermissionName, string> = {
  VIEW_CHANNELS: 'View channels',
  SEND_MESSAGES: 'Send messages',
  MANAGE_MESSAGES: 'Manage messages',
  MANAGE_CHANNELS: 'Manage channels',
  MANAGE_ROLES: 'Manage roles',
  KICK_MEMBERS: 'Kick members',
  BAN_MEMBERS: 'Ban members',
  TIMEOUT_MEMBERS: 'Timeout members',
  MANAGE_WORKSPACE: 'Manage workspace',
  VIEW_AUDIT_LOG: 'View audit log',
  MANAGE_WORD_FILTER: 'Manage word filter',
  RESOLVE_REPORTS: 'Resolve reports',
  MENTION_EVERYONE: 'Mention @everyone',
};

export function ModerationPanel({ workspaceId }: { workspaceId: string }) {
  const [tab, setTab] = useState<Tab>('roles');
  const { data: perms } = useQuery({
    queryKey: ['my-permissions', workspaceId],
    queryFn: () => moderationApi.myPermissions(workspaceId),
  });

  const can = (p: PermissionName) => perms?.names.includes(p) ?? false;

  const tabs = (
    [
      { id: 'roles', label: 'Roles', icon: <Shield className="h-4 w-4" />, visible: can('MANAGE_ROLES') },
      { id: 'filters', label: 'Word filter', icon: <Filter className="h-4 w-4" />, visible: can('MANAGE_WORD_FILTER') },
      { id: 'reports', label: 'Reports', icon: <FileText className="h-4 w-4" />, visible: can('RESOLVE_REPORTS') },
      { id: 'audit', label: 'Audit log', icon: <Clock className="h-4 w-4" />, visible: can('VIEW_AUDIT_LOG') },
    ] as { id: Tab; label: string; icon: React.ReactNode; visible: boolean }[]
  ).filter((t) => t.visible);

  if (!perms) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  if (!tabs.length) {
    return <p className="text-sm text-muted-foreground">You don&apos;t have moderation access.</p>;
  }

  const activeTab = tabs.find((t) => t.id === tab) ? tab : tabs[0].id;

  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">Moderation</h2>
      <div className="mb-4 flex gap-1 border-b">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors',
              activeTab === t.id
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'roles' && <RolesTab workspaceId={workspaceId} />}
      {activeTab === 'filters' && <FiltersTab workspaceId={workspaceId} />}
      {activeTab === 'reports' && <ReportsTab workspaceId={workspaceId} />}
      {activeTab === 'audit' && <AuditTab workspaceId={workspaceId} />}
    </section>
  );
}

// ── Roles ─────────────────────────────────────────────────────────────────────

function RolesTab({ workspaceId }: { workspaceId: string }) {
  const [roles, setRoles] = useState<IWorkspaceRole[]>([]);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<Set<PermissionName>>(new Set());
  const [saving, setSaving] = useState(false);

  const load = () => moderationApi.listRoles(workspaceId).then(setRoles).catch(() => {});
  useEffect(() => {
    load();
  }, [workspaceId]);

  const toggle = (p: PermissionName) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(p) ? next.delete(p) : next.add(p);
      return next;
    });

  const maskOf = (names: Set<PermissionName>) =>
    [...names].reduce((acc, n) => acc | PERMISSIONS[n], 0n).toString();

  const create = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await moderationApi.createRole(workspaceId, {
        name: name.trim(),
        permissions: maskOf(selected),
      });
      setName('');
      setSelected(new Set());
      await load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {roles.map((role) => (
        <div key={role.id} className="flex items-center justify-between rounded-md border px-3 py-2">
          <div>
            <span className="text-sm font-medium" style={role.color ? { color: role.color } : undefined}>
              {role.name}
            </span>
            <span className="ml-2 text-xs text-muted-foreground">
              {permissionNames(role.permissions).length} permissions
            </span>
          </div>
          <button
            onClick={async () => {
              await moderationApi.deleteRole(workspaceId, role.id).catch(() => {});
              load();
            }}
            className="rounded p-1 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}

      <div className="rounded-md border p-3">
        <p className="mb-2 text-sm font-medium">New role</p>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Role name"
          className="mb-3"
        />
        <div className="mb-3 grid grid-cols-2 gap-1.5">
          {(Object.keys(PERMISSION_LABELS) as PermissionName[]).map((p) => (
            <label key={p} className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={selected.has(p)} onChange={() => toggle(p)} />
              {PERMISSION_LABELS[p]}
            </label>
          ))}
        </div>
        <Button size="sm" onClick={create} disabled={!name.trim() || saving}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Create role
        </Button>
      </div>
    </div>
  );
}

function permissionNames(mask: string): PermissionName[] {
  const bits = BigInt(mask);
  return (Object.keys(PERMISSIONS) as PermissionName[]).filter((n) => (bits & PERMISSIONS[n]) !== 0n);
}

// ── Word filters ────────────────────────────────────────────────────────────

function FiltersTab({ workspaceId }: { workspaceId: string }) {
  const [filters, setFilters] = useState<IWordFilter[]>([]);
  const [pattern, setPattern] = useState('');
  const [action, setAction] = useState<'FLAG' | 'BLOCK'>('BLOCK');
  const [isRegex, setIsRegex] = useState(false);

  const load = () => moderationApi.listWordFilters(workspaceId).then(setFilters).catch(() => {});
  useEffect(() => {
    load();
  }, [workspaceId]);

  const create = async () => {
    if (!pattern.trim()) return;
    await moderationApi.createWordFilter(workspaceId, { pattern: pattern.trim(), action, isRegex }).catch(() => {});
    setPattern('');
    load();
  };

  return (
    <div className="space-y-3">
      {filters.map((f) => (
        <div key={f.id} className="flex items-center justify-between rounded-md border px-3 py-2">
          <div className="flex items-center gap-2 text-sm">
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{f.pattern}</code>
            <span
              className={cn(
                'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                f.action === 'BLOCK' ? 'bg-destructive/15 text-destructive' : 'bg-yellow-500/15 text-yellow-600',
              )}
            >
              {f.action}
            </span>
            {f.isRegex && <span className="text-[10px] text-muted-foreground">regex</span>}
          </div>
          <button
            onClick={async () => {
              await moderationApi.deleteWordFilter(workspaceId, f.id).catch(() => {});
              load();
            }}
            className="rounded p-1 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ))}

      <div className="flex items-center gap-2">
        <Input value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="word or pattern" />
        <select
          value={action}
          onChange={(e) => setAction(e.target.value as 'FLAG' | 'BLOCK')}
          className="rounded-md border bg-background px-2 py-2 text-sm"
        >
          <option value="BLOCK">Block</option>
          <option value="FLAG">Flag</option>
        </select>
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={isRegex} onChange={(e) => setIsRegex(e.target.checked)} /> regex
        </label>
        <Button size="sm" onClick={create} disabled={!pattern.trim()}>
          Add
        </Button>
      </div>
    </div>
  );
}

// ── Reports ─────────────────────────────────────────────────────────────────

function ReportsTab({ workspaceId }: { workspaceId: string }) {
  const [reports, setReports] = useState<IReport[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () =>
    moderationApi
      .listReports(workspaceId, 'OPEN')
      .then(setReports)
      .catch(() => {})
      .finally(() => setLoading(false));
  useEffect(() => {
    load();
  }, [workspaceId]);

  const resolve = async (id: string, status: 'RESOLVED' | 'DISMISSED') => {
    await moderationApi.resolveReport(workspaceId, id, status).catch(() => {});
    setReports((prev) => prev.filter((r) => r.id !== id));
  };

  if (loading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  if (!reports.length) return <p className="text-sm text-muted-foreground">No open reports.</p>;

  return (
    <div className="space-y-3">
      {reports.map((r) => (
        <div key={r.id} className="rounded-md border p-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              Reported by {r.reporter.displayName ?? r.reporter.username}
              {r.reportedUser && ` · target: ${r.reportedUser.displayName ?? r.reportedUser.username}`}
            </span>
            <span className="text-[10px] text-muted-foreground">
              {new Date(r.createdAt).toLocaleDateString()}
            </span>
          </div>
          <p className="text-sm font-medium">Reason: {r.reason}</p>
          {r.contentSnapshot && (
            <p className="mt-1 rounded bg-muted px-2 py-1 text-xs text-muted-foreground">
              &ldquo;{r.contentSnapshot}&rdquo;
            </p>
          )}
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="outline" onClick={() => resolve(r.id, 'RESOLVED')}>
              Resolve
            </Button>
            <Button size="sm" variant="outline" onClick={() => resolve(r.id, 'DISMISSED')}>
              Dismiss
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Audit log ─────────────────────────────────────────────────────────────────

function AuditTab({ workspaceId }: { workspaceId: string }) {
  const [entries, setEntries] = useState<IAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    moderationApi
      .auditLog(workspaceId)
      .then((page) => setEntries(page.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [workspaceId]);

  if (loading) return <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />;
  if (!entries.length) return <p className="text-sm text-muted-foreground">No activity yet.</p>;

  return (
    <div className="space-y-1">
      {entries.map((e) => (
        <div key={e.id} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent/40">
          <span className="font-medium">{e.actor.displayName ?? e.actor.username}</span>
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{e.action}</code>
          {e.targetType && (
            <span className="text-xs text-muted-foreground">
              {e.targetType}
              {e.targetId ? ` ${e.targetId.slice(0, 8)}` : ''}
            </span>
          )}
          <span className="ml-auto text-[10px] text-muted-foreground">
            {new Date(e.createdAt).toLocaleString()}
          </span>
        </div>
      ))}
    </div>
  );
}
