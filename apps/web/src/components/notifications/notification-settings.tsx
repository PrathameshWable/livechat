'use client';

import { useEffect, useState } from 'react';
import { Bell, BellOff, Loader2, Moon } from 'lucide-react';
import { notificationApi } from '@/lib/chat-api';
import { usePush } from '@/hooks/use-push';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const LEVELS: { value: string; label: string }[] = [
  { value: 'all', label: 'All messages' },
  { value: 'mentions', label: 'Mentions only' },
  { value: 'nothing', label: 'Nothing' },
];

export function NotificationSettings() {
  const push = usePush();
  const [level, setLevel] = useState('all');
  const [dndStart, setDndStart] = useState('');
  const [dndEnd, setDndEnd] = useState('');
  const [loading, setLoading] = useState(true);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    Promise.all([notificationApi.prefs(), notificationApi.getDnd()])
      .then(([prefs, dnd]) => {
        const global = prefs.find((p) => p.scopeType === null);
        if (global) setLevel(global.level);
        setDndStart(dnd.dndStart ?? '');
        setDndEnd(dnd.dndEnd ?? '');
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const flash = () => {
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1500);
  };

  const saveLevel = async (value: string) => {
    setLevel(value);
    await notificationApi.setPref({ level: value }).catch(() => {});
    flash();
  };

  const saveDnd = async () => {
    await notificationApi.setDnd(dndStart || null, dndEnd || null).catch(() => {});
    flash();
  };

  if (loading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Default level */}
      <section>
        <h3 className="mb-2 text-sm font-semibold">Default notifications</h3>
        <div className="flex gap-2">
          {LEVELS.map((l) => (
            <button
              key={l.value}
              onClick={() => saveLevel(l.value)}
              className={cn(
                'rounded-md border px-3 py-1.5 text-sm transition-colors',
                level === l.value ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-accent',
              )}
            >
              {l.label}
            </button>
          ))}
        </div>
      </section>

      {/* Push */}
      <section>
        <h3 className="mb-2 text-sm font-semibold">Browser push notifications</h3>
        {!push.supported ? (
          <p className="text-sm text-muted-foreground">Not supported in this browser.</p>
        ) : push.subscribed ? (
          <Button variant="outline" size="sm" onClick={push.unsubscribe} disabled={push.busy}>
            {push.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellOff className="h-4 w-4" />}
            Disable push
          </Button>
        ) : (
          <Button size="sm" onClick={push.subscribe} disabled={push.busy}>
            {push.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
            Enable push notifications
          </Button>
        )}
      </section>

      {/* DND */}
      <section>
        <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
          <Moon className="h-4 w-4" /> Do Not Disturb schedule
        </h3>
        <p className="mb-2 text-xs text-muted-foreground">
          Suppress all notifications during these hours (leave blank to disable).
        </p>
        <div className="flex items-center gap-2">
          <input
            type="time"
            value={dndStart}
            onChange={(e) => setDndStart(e.target.value)}
            className="rounded-md border bg-background px-2 py-1.5 text-sm"
          />
          <span className="text-sm text-muted-foreground">to</span>
          <input
            type="time"
            value={dndEnd}
            onChange={(e) => setDndEnd(e.target.value)}
            className="rounded-md border bg-background px-2 py-1.5 text-sm"
          />
          <Button size="sm" variant="outline" onClick={saveDnd}>
            Save
          </Button>
          {savedFlash && <span className="text-xs text-green-600">Saved</span>}
        </div>
      </section>
    </div>
  );
}
