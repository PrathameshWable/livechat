'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor, type JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { Extension } from '@tiptap/core';
import {
  Bold,
  Code,
  FileUp,
  Italic,
  Loader2,
  SendHorizonal,
  SmilePlus,
  SquareCode,
  Strikethrough,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PendingUpload } from '@/hooks/use-upload';
import { EmojiPicker } from './emoji-picker';

const TYPING_THROTTLE_MS = 3000;

/** Serialize the TipTap document to chat markdown (what we store and render). */
function serializeToMarkdown(doc: JSONContent): string {
  const blocks: string[] = [];

  const inline = (nodes: JSONContent[] | undefined): string =>
    (nodes ?? [])
      .map((n) => {
        if (n.type === 'hardBreak') return '\n';
        let text = n.text ?? '';
        for (const mark of n.marks ?? []) {
          if (mark.type === 'code') text = `\`${text}\``;
          else if (mark.type === 'bold') text = `**${text}**`;
          else if (mark.type === 'italic') text = `*${text}*`;
          else if (mark.type === 'strike') text = `~~${text}~~`;
        }
        return text;
      })
      .join('');

  for (const node of doc.content ?? []) {
    if (node.type === 'codeBlock') {
      const lang = (node.attrs?.language as string) ?? '';
      blocks.push(`\`\`\`${lang}\n${inline(node.content)}\n\`\`\``);
    } else if (node.type === 'blockquote') {
      const innerLines = (node.content ?? [])
        .map((p) => inline(p.content))
        .join('\n')
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n');
      blocks.push(innerLines);
    } else {
      blocks.push(inline(node.content));
    }
  }
  return blocks.join('\n').trim();
}

interface RichComposerProps {
  placeholder: string;
  onSend: (content: string) => boolean | void;
  onTypingStart?: () => void;
  onTypingStop?: () => void;
  onFiles?: (files: File[]) => void;
  uploads?: PendingUpload[];
  onRemoveUpload?: (localId: string) => void;
  isUploading?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}

export function RichComposer({
  placeholder,
  onSend,
  onTypingStart,
  onTypingStop,
  onFiles,
  uploads = [],
  onRemoveUpload,
  isUploading,
  disabled,
  autoFocus,
}: RichComposerProps) {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [isEmpty, setIsEmpty] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastTypingEmit = useRef(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendRef = useRef<() => void>(() => {});

  const emitTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingEmit.current > TYPING_THROTTLE_MS) {
      lastTypingEmit.current = now;
      onTypingStart?.();
    }
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = setTimeout(() => onTypingStop?.(), 4000);
  }, [onTypingStart, onTypingStop]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        horizontalRule: false,
      }),
      Placeholder.configure({ placeholder }),
      // Enter sends; Shift+Enter inserts a line break (except inside code blocks)
      Extension.create({
        name: 'sendOnEnter',
        addKeyboardShortcuts() {
          return {
            Enter: () => {
              if (this.editor.isActive('codeBlock')) return false;
              sendRef.current();
              return true;
            },
            'Shift-Enter': () =>
              this.editor.commands.first(({ commands }) => [
                () => commands.newlineInCode(),
                () => commands.setHardBreak(),
              ]),
          };
        },
      }),
    ],
    editorProps: {
      attributes: {
        class:
          'tiptap-composer max-h-[220px] min-h-[24px] overflow-y-auto text-sm leading-relaxed focus:outline-none',
      },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        if (files.length && onFiles) {
          event.preventDefault();
          onFiles(files);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => {
      setIsEmpty(e.isEmpty);
      if (!e.isEmpty) emitTyping();
    },
  });

  const submit = useCallback(() => {
    if (!editor || disabled || isUploading) return;
    const content = serializeToMarkdown(editor.getJSON());
    if (!content && !uploads.some((u) => u.status === 'done')) return;

    if (stopTimer.current) clearTimeout(stopTimer.current);
    onTypingStop?.();

    const result = onSend(content);
    if (result !== false) {
      editor.commands.clearContent(true);
      setIsEmpty(true);
      editor.commands.focus();
    }
  }, [editor, disabled, isUploading, uploads, onSend, onTypingStop]);

  useEffect(() => {
    sendRef.current = submit;
  }, [submit]);

  useEffect(() => {
    if (autoFocus) editor?.commands.focus();
  }, [editor, autoFocus]);

  useEffect(() => {
    return () => {
      if (stopTimer.current) clearTimeout(stopTimer.current);
    };
  }, []);

  const toggle = (fn: (e: Editor) => void) => () => {
    if (editor) {
      fn(editor);
      editor.commands.focus();
    }
  };

  const canSend = (!isEmpty || uploads.some((u) => u.status === 'done')) && !disabled && !isUploading;

  return (
    <div
      className="border-t px-4 py-3"
      onDragOver={(e) => {
        if (onFiles && e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (!onFiles) return;
        e.preventDefault();
        setDragging(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
    >
      {/* Pending attachments */}
      {uploads.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {uploads.map((u) => (
            <div
              key={u.localId}
              className={cn(
                'relative flex items-center gap-2 rounded-md border bg-muted/40 px-2 py-1.5 text-xs',
                u.status === 'error' && 'border-destructive/60 bg-destructive/10',
              )}
            >
              {u.previewUrl ? (
                <img src={u.previewUrl} alt="" className="h-8 w-8 rounded object-cover" />
              ) : (
                <FileUp className="h-4 w-4 text-muted-foreground" />
              )}
              <div className="max-w-[140px]">
                <p className="truncate font-medium">{u.fileName}</p>
                {u.status === 'uploading' && (
                  <div className="mt-0.5 h-1 w-full overflow-hidden rounded bg-muted">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${u.progress}%` }}
                    />
                  </div>
                )}
                {u.status === 'error' && (
                  <p className="text-[10px] text-destructive">{u.error ?? 'Failed'}</p>
                )}
              </div>
              <button
                onClick={() => onRemoveUpload?.(u.localId)}
                className="rounded-full p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                title="Remove"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div
        className={cn(
          'relative rounded-lg border bg-muted/40 focus-within:ring-1 focus-within:ring-ring',
          dragging && 'ring-2 ring-primary',
        )}
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-primary/10 text-sm font-medium text-primary">
            Drop files to attach
          </div>
        )}

        {/* Formatting toolbar */}
        <div className="flex items-center gap-0.5 border-b px-2 py-1">
          <ToolbarButton
            active={editor?.isActive('bold')}
            onClick={toggle((e) => e.chain().toggleBold().run())}
            title="Bold (Ctrl+B)"
          >
            <Bold className="h-3.5 w-3.5" />
          </ToolbarButton>
          <ToolbarButton
            active={editor?.isActive('italic')}
            onClick={toggle((e) => e.chain().toggleItalic().run())}
            title="Italic (Ctrl+I)"
          >
            <Italic className="h-3.5 w-3.5" />
          </ToolbarButton>
          <ToolbarButton
            active={editor?.isActive('strike')}
            onClick={toggle((e) => e.chain().toggleStrike().run())}
            title="Strikethrough"
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </ToolbarButton>
          <ToolbarButton
            active={editor?.isActive('code')}
            onClick={toggle((e) => e.chain().toggleCode().run())}
            title="Inline code"
          >
            <Code className="h-3.5 w-3.5" />
          </ToolbarButton>
          <ToolbarButton
            active={editor?.isActive('codeBlock')}
            onClick={toggle((e) => e.chain().toggleCodeBlock().run())}
            title="Code block (```)"
          >
            <SquareCode className="h-3.5 w-3.5" />
          </ToolbarButton>
          <span className="mx-1 text-[10px] text-muted-foreground">
            **bold** *italic* `code` ``` block
          </span>
        </div>

        <div className="flex items-end gap-2 px-3 py-2">
          <div className="min-w-0 flex-1">
            <EditorContent editor={editor} />
          </div>

          {onFiles && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length) onFiles(files);
                  e.target.value = '';
                }}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled}
                className="rounded p-1.5 text-muted-foreground transition-colors hover:text-primary disabled:opacity-40"
                title="Attach files"
              >
                <FileUp className="h-5 w-5" />
              </button>
            </>
          )}

          <div className="relative">
            <button
              onClick={() => setEmojiOpen((v) => !v)}
              disabled={disabled}
              className="rounded p-1.5 text-muted-foreground transition-colors hover:text-primary disabled:opacity-40"
              title="Emoji"
            >
              <SmilePlus className="h-5 w-5" />
            </button>
            {emojiOpen && (
              <EmojiPicker
                className="absolute bottom-10 right-0"
                onClose={() => setEmojiOpen(false)}
                onPick={(emoji) => {
                  editor?.chain().focus().insertContent(emoji).run();
                  setEmojiOpen(false);
                }}
              />
            )}
          </div>

          <button
            onClick={submit}
            disabled={!canSend}
            className="rounded p-1.5 text-muted-foreground transition-colors hover:text-primary disabled:opacity-40"
            title="Send (Enter)"
          >
            {isUploading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <SendHorizonal className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function ToolbarButton({
  active,
  onClick,
  title,
  children,
}: {
  active?: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onMouseDown={(e) => e.preventDefault()} // keep editor focus
      onClick={onClick}
      title={title}
      className={cn(
        'rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
        active && 'bg-accent text-foreground',
      )}
    >
      {children}
    </button>
  );
}
