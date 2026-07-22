'use client';

import { useState } from 'react';
import { SmilePlus } from 'lucide-react';
import { IReactionGroup } from '@livechat/shared';
import { cn } from '@/lib/utils';
import { EmojiPicker } from './emoji-picker';

interface ReactionRowProps {
  reactions: IReactionGroup[];
  myUserId: string | undefined;
  onToggle: (emoji: string, reacted: boolean) => void;
}

export function ReactionRow({ reactions, myUserId, onToggle }: ReactionRowProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  if (!reactions.length && !pickerOpen) return null;

  return (
    <div className="relative mt-1 flex flex-wrap items-center gap-1">
      {reactions.map((group) => {
        const mine = !!myUserId && group.userIds.includes(myUserId);
        return (
          <button
            key={group.emoji}
            onClick={() => onToggle(group.emoji, mine)}
            className={cn(
              'flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors',
              mine
                ? 'border-primary/50 bg-primary/15 text-primary'
                : 'bg-muted/40 hover:bg-muted',
            )}
            title={mine ? 'Remove reaction' : 'React'}
          >
            <span className="text-sm leading-none">{group.emoji}</span>
            <span className="font-medium">{group.count}</span>
          </button>
        );
      })}

      {reactions.length > 0 && (
        <button
          onClick={() => setPickerOpen(true)}
          className="flex items-center rounded-full border bg-muted/40 px-2 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          title="Add reaction"
        >
          <SmilePlus className="h-3.5 w-3.5" />
        </button>
      )}

      {pickerOpen && (
        <EmojiPicker
          className="absolute bottom-7 left-0"
          onClose={() => setPickerOpen(false)}
          onPick={(emoji) => {
            setPickerOpen(false);
            const group = reactions.find((g) => g.emoji === emoji);
            const mine = !!myUserId && !!group?.userIds.includes(myUserId);
            onToggle(emoji, mine);
          }}
        />
      )}
    </div>
  );
}
