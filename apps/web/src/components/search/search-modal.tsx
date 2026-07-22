'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bookmark, BookmarkPlus, Hash, Loader2, Paperclip, Search, X } from 'lucide-react';
import { ISavedSearch, ISearchFilters, ISearchHit } from '@livechat/shared';
import { searchApi } from '@/lib/chat-api';
import { useWorkspaceStore } from '@/store/workspace.store';
import { cn } from '@/lib/utils';

function useDebounced<T>(value: T, delay: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

export function SearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const [query, setQuery] = useState('');
  const [scopeCurrentWs, setScopeCurrentWs] = useState(true);
  const [hasFile, setHasFile] = useState(false);
  const [hits, setHits] = useState<ISearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState<ISavedSearch[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounced = useDebounced(query, 250);

  const filters: ISearchFilters = {
    workspaceId: scopeCurrentWs && activeWorkspaceId ? activeWorkspaceId : undefined,
    hasFile: hasFile || undefined,
  };

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
      searchApi.listSaved().then(setSaved).catch(() => {});
    } else {
      setQuery('');
      setHits([]);
    }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (open) document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !debounced.trim()) {
      setHits([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    searchApi
      .search(debounced, filters)
      .then((res) => !cancelled && setHits(res.hits))
      .catch(() => !cancelled && setHits([]))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [debounced, scopeCurrentWs, hasFile, open]);

  const goTo = useCallback(
    (hit: ISearchHit) => {
      onClose();
      router.push(`/workspace/${hit.workspaceId}/channel/${hit.channelId}?jump=${hit.id}`);
    },
    [router, onClose],
  );

  const saveCurrent = async () => {
    if (!query.trim()) return;
    const s = await searchApi.save(query.trim(), query.trim(), filters).catch(() => null);
    if (s) setSaved((prev) => [s, ...prev]);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/50 pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-xl border bg-popover shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Input */}
        <div className="flex items-center gap-2 border-b px-4">
          <Search className="h-5 w-5 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search messages…"
            className="flex-1 bg-transparent py-4 text-sm focus:outline-none"
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          <button onClick={onClose} className="rounded p-1 hover:bg-accent">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-xs">
          <FilterChip active={scopeCurrentWs} onClick={() => setScopeCurrentWs((v) => !v)}>
            This workspace
          </FilterChip>
          <FilterChip active={hasFile} onClick={() => setHasFile((v) => !v)}>
            <Paperclip className="h-3 w-3" /> Has file
          </FilterChip>
          {query.trim() && (
            <button
              onClick={saveCurrent}
              className="ml-auto flex items-center gap-1 rounded px-2 py-1 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <BookmarkPlus className="h-3.5 w-3.5" /> Save
            </button>
          )}
        </div>

        {/* Results */}
        <div className="max-h-[50vh] overflow-y-auto">
          {!query.trim() ? (
            <SavedSearches
              saved={saved}
              onPick={(s) => setQuery(s.query)}
              onDelete={async (id) => {
                await searchApi.deleteSaved(id).catch(() => {});
                setSaved((prev) => prev.filter((x) => x.id !== id));
              }}
            />
          ) : hits.length === 0 && !loading ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">No results</p>
          ) : (
            <ul>
              {hits.map((hit) => (
                <li key={hit.id}>
                  <button
                    onClick={() => goTo(hit)}
                    className="flex w-full flex-col items-start gap-1 border-b px-4 py-3 text-left hover:bg-accent/50"
                  >
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Hash className="h-3 w-3" />
                      {hit.channelName}
                      <span>·</span>
                      <span className="font-medium text-foreground">{hit.authorName}</span>
                      <span>·</span>
                      {new Date(hit.createdAt).toLocaleDateString()}
                      {hit.hasAttachments && <Paperclip className="h-3 w-3" />}
                    </span>
                    <span
                      className="text-sm [&_mark]:rounded [&_mark]:bg-yellow-500/30 [&_mark]:px-0.5 [&_mark]:text-foreground"
                      dangerouslySetInnerHTML={{ __html: hit.highlighted }}
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-1 rounded-full border px-2.5 py-1 transition-colors',
        active ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-accent',
      )}
    >
      {children}
    </button>
  );
}

function SavedSearches({
  saved,
  onPick,
  onDelete,
}: {
  saved: ISavedSearch[];
  onPick: (s: ISavedSearch) => void;
  onDelete: (id: string) => void;
}) {
  if (!saved.length) {
    return (
      <p className="px-4 py-10 text-center text-sm text-muted-foreground">
        Type to search messages across your workspaces.
      </p>
    );
  }
  return (
    <div className="py-2">
      <p className="px-4 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Saved searches
      </p>
      {saved.map((s) => (
        <div key={s.id} className="group flex items-center hover:bg-accent/50">
          <button
            onClick={() => onPick(s)}
            className="flex flex-1 items-center gap-2 px-4 py-2 text-left text-sm"
          >
            <Bookmark className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium">{s.name}</span>
            <span className="text-xs text-muted-foreground">{s.query}</span>
          </button>
          <button
            onClick={() => onDelete(s.id)}
            className="mr-2 rounded p-1 text-muted-foreground opacity-0 hover:bg-accent hover:text-destructive group-hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
