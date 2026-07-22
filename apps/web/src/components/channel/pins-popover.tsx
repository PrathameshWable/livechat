'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Pin } from 'lucide-react';
import { IMessage } from '@livechat/shared';
import { messageApi } from '@/lib/chat-api';
import { Markdown } from '@/components/chat/markdown';
import { UserAvatar } from '@/components/workspace/user-avatar';

interface PinsPopoverProps {
  channelId: string;
  onJump: (messageId: string) => void;
}

export function PinsPopover({ channelId, onJump }: PinsPopoverProps) {
  const [open, setOpen] = useState(false);
  const [pins, setPins] = useState<IMessage[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setPins(null);
    messageApi
      .pins(channelId)
      .then(setPins)
      .catch(() => setPins([]));

    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, channelId]);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        title="Pinned messages"
      >
        <Pin className="h-4 w-4" />
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-50 w-96 rounded-lg border bg-popover shadow-lg">
          <p className="border-b px-4 py-2.5 text-sm font-semibold">Pinned messages</p>
          <div className="max-h-96 overflow-y-auto p-2">
            {pins === null ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : pins.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No pinned messages yet
              </p>
            ) : (
              pins.map((pin) => (
                <button
                  key={pin.id}
                  onClick={() => {
                    setOpen(false);
                    onJump(pin.id);
                  }}
                  className="block w-full rounded-md px-3 py-2 text-left hover:bg-accent"
                >
                  <span className="flex items-center gap-2">
                    <UserAvatar
                      username={pin.author.username}
                      displayName={pin.author.displayName}
                      avatarUrl={pin.author.avatarUrl}
                      size="sm"
                    />
                    <span className="text-xs font-semibold">
                      {pin.author.displayName ?? pin.author.username}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      {new Date(pin.createdAt).toLocaleDateString()}
                    </span>
                  </span>
                  <span className="mt-1 line-clamp-2 block text-xs text-muted-foreground">
                    <Markdown content={pin.content || '(attachment)'} />
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
