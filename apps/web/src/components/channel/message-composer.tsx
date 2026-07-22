'use client';

import { useEffect, useRef, useState } from 'react';
import { SendHorizonal } from 'lucide-react';

interface MessageComposerProps {
  placeholder: string;
  onSend: (content: string) => void;
  onTypingStart: () => void;
  onTypingStop: () => void;
  disabled?: boolean;
}

const TYPING_THROTTLE_MS = 3000;

export function MessageComposer({
  placeholder,
  onSend,
  onTypingStart,
  onTypingStop,
  disabled,
}: MessageComposerProps) {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastTypingEmit = useRef(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto-resize
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  useEffect(() => {
    return () => {
      if (stopTimer.current) clearTimeout(stopTimer.current);
    };
  }, []);

  const emitTyping = () => {
    const now = Date.now();
    if (now - lastTypingEmit.current > TYPING_THROTTLE_MS) {
      lastTypingEmit.current = now;
      onTypingStart();
    }
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = setTimeout(() => onTypingStop(), 4000);
  };

  const submit = () => {
    const content = value.trim();
    if (!content || disabled) return;
    setValue('');
    if (stopTimer.current) clearTimeout(stopTimer.current);
    onTypingStop();
    onSend(content);
    textareaRef.current?.focus();
  };

  return (
    <div className="border-t px-4 py-3">
      <div className="flex items-end gap-2 rounded-lg border bg-muted/40 px-3 py-2 focus-within:ring-1 focus-within:ring-ring">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (e.target.value) emitTyping();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          rows={1}
          className="max-h-[200px] flex-1 resize-none bg-transparent text-sm leading-relaxed placeholder:text-muted-foreground focus:outline-none disabled:opacity-50"
        />
        <button
          onClick={submit}
          disabled={!value.trim() || disabled}
          className="rounded p-1.5 text-muted-foreground transition-colors hover:text-primary disabled:opacity-40"
          title="Send"
        >
          <SendHorizonal className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
