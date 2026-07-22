'use client';

import { cn } from '@/lib/utils';
import { UserStatus } from '@livechat/shared';

const STATUS_COLORS: Record<UserStatus, string> = {
  ONLINE: 'bg-green-500',
  IDLE: 'bg-yellow-500',
  DND: 'bg-red-500',
  INVISIBLE: 'bg-gray-500',
  OFFLINE: 'bg-gray-500',
};

interface UserAvatarProps {
  username: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  status?: UserStatus;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = { sm: 'h-6 w-6 text-[10px]', md: 'h-8 w-8 text-xs', lg: 'h-10 w-10 text-sm' };

export function UserAvatar({
  username,
  displayName,
  avatarUrl,
  status,
  size = 'md',
  className,
}: UserAvatarProps) {
  const initials = (displayName ?? username)
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className={cn('relative shrink-0', className)}>
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={username}
          className={cn('rounded-full object-cover', SIZES[size])}
        />
      ) : (
        <div
          className={cn(
            'flex items-center justify-center rounded-full bg-primary/20 font-semibold text-primary',
            SIZES[size],
          )}
        >
          {initials}
        </div>
      )}
      {status && (
        <span
          className={cn(
            'absolute -bottom-0.5 -right-0.5 block h-2.5 w-2.5 rounded-full border-2 border-background',
            STATUS_COLORS[status],
          )}
        />
      )}
    </div>
  );
}
