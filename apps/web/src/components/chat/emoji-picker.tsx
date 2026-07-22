'use client';

import { useEffect, useRef, useState } from 'react';

const CATEGORIES: { name: string; emojis: string[] }[] = [
  {
    name: 'Smileys',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '🙂', '😉', '😊', '😍', '🥰', '😘', '😗',
      '😙', '😋', '😛', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🥳', '😏', '😒', '😞', '😔', '😟',
      '😕', '🙁', '😣', '😖', '😫', '😩', '🥺', '😢', '😭', '😤', '😠', '😡', '🤬', '🤯', '😳',
      '🥵', '🥶', '😱', '😨', '😰', '😥', '😓', '🤗', '🤔', '🤭', '🤫', '🤥', '😶', '😐', '😑',
      '😬', '🙄', '😯', '😴', '🤤', '😪', '😷', '🤒', '🤕', '🤢', '🤮', '🥴', '😵', '🤠', '🥸',
    ],
  },
  {
    name: 'Gestures',
    emojis: [
      '👍', '👎', '👌', '🤌', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '✋',
      '🤚', '🖐️', '🖖', '👋', '🤝', '👏', '🙌', '👐', '🤲', '🙏', '✍️', '💪', '🦾', '🖕',
    ],
  },
  {
    name: 'Hearts',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❣️', '💕', '💞', '💓', '💗',
      '💖', '💘', '💝', '💟', '♥️', '💯', '💢', '💥', '💫', '⭐', '🌟', '✨', '⚡', '🔥', '🎉',
    ],
  },
  {
    name: 'Animals',
    emojis: [
      '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵',
      '🐔', '🐧', '🐦', '🦆', '🦅', '🦉', '🐺', '🐗', '🐴', '🦄', '🐝', '🪲', '🦋', '🐢', '🐍',
    ],
  },
  {
    name: 'Food',
    emojis: [
      '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇', '🍓', '🫐', '🍒', '🍑', '🥭', '🍍', '🥥', '🥝',
      '🍅', '🥑', '🌽', '🥕', '🍕', '🍔', '🍟', '🌭', '🥪', '🌮', '🍣', '🍜', '🍦', '🍩', '🍪',
      '🎂', '🍰', '🧁', '🍫', '🍬', '🍿', '☕', '🍵', '🧋', '🍺',
    ],
  },
  {
    name: 'Activity',
    emojis: [
      '⚽', '🏀', '🏈', '⚾', '🎾', '🏐', '🎱', '🏓', '🏸', '🥅', '⛳', '🎣', '🎽', '🛹', '🛼',
      '🎯', '🎮', '🕹️', '🎲', '🧩', '♟️', '🎼', '🎵', '🎶', '🎤', '🎧', '🎸', '🥁', '🎬', '🏆',
    ],
  },
  {
    name: 'Objects',
    emojis: [
      '💻', '🖥️', '🖱️', '⌨️', '📱', '📷', '🎥', '📺', '📻', '⏰', '🔋', '💡', '🔦', '📚', '📖',
      '✏️', '📝', '📌', '📎', '🔒', '🔑', '🔨', '🛠️', '⚙️', '🧲', '💊', '🧪', '🔭', '🚀', '✈️',
      '🚗', '🚲', '🏠', '💰', '💎', '🎁', '🎈', '📣', '🔔', '❗', '❓', '✅', '❌', '⚠️', '♻️',
    ],
  },
];

interface EmojiPickerProps {
  onPick: (emoji: string) => void;
  onClose: () => void;
  /** absolute positioning classes relative to the nearest relative parent */
  className?: string;
}

export function EmojiPicker({ onPick, onClose, className }: EmojiPickerProps) {
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const q = query.trim().toLowerCase();
  const filtered = q
    ? [
        {
          name: 'Results',
          emojis: CATEGORIES.flatMap((c) =>
            c.name.toLowerCase().includes(q) ? c.emojis : [],
          ),
        },
      ].filter((c) => c.emojis.length)
    : CATEGORIES;

  return (
    <div
      ref={ref}
      className={`z-50 w-72 rounded-lg border bg-popover p-2 shadow-lg ${className ?? ''}`}
    >
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search categories..."
        className="mb-2 w-full rounded border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
        autoFocus
      />
      <div className="max-h-64 overflow-y-auto">
        {filtered.map((cat) => (
          <div key={cat.name}>
            <p className="px-1 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              {cat.name}
            </p>
            <div className="grid grid-cols-8">
              {cat.emojis.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => onPick(emoji)}
                  className="rounded p-1 text-lg leading-none hover:bg-accent"
                  title={emoji}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
