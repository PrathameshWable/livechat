'use client';

import { IWsTypingUser } from '@livechat/shared';
import { useAuthStore } from '@/store/auth.store';

export function TypingIndicator({ users }: { users: IWsTypingUser[] }) {
  const me = useAuthStore((s) => s.user);
  const others = users.filter((u) => u.userId !== me?.id);

  if (others.length === 0) return <div className="h-5" />;

  const names = others.map((u) => u.displayName ?? u.username);
  const label =
    others.length === 1
      ? `${names[0]} is typing…`
      : others.length === 2
        ? `${names[0]} and ${names[1]} are typing…`
        : 'Several people are typing…';

  return (
    <div className="flex h-5 items-center gap-1 px-4 text-xs text-muted-foreground">
      <span className="flex gap-0.5">
        <span className="h-1 w-1 animate-bounce rounded-full bg-current [animation-delay:0ms]" />
        <span className="h-1 w-1 animate-bounce rounded-full bg-current [animation-delay:150ms]" />
        <span className="h-1 w-1 animate-bounce rounded-full bg-current [animation-delay:300ms]" />
      </span>
      {label}
    </div>
  );
}
