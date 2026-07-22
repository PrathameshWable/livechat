'use client';

import { useState } from 'react';
import { Download, FileText, File as FileIcon, X } from 'lucide-react';
import { IAttachment } from '@livechat/shared';

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function ImageAttachment({ attachment }: { attachment: IAttachment }) {
  const [open, setOpen] = useState(false);
  const ratio =
    attachment.width && attachment.height ? attachment.width / attachment.height : null;
  const maxW = 360;
  const w = ratio ? Math.min(maxW, attachment.width ?? maxW) : maxW;
  const h = ratio ? Math.round(w / ratio) : undefined;

  return (
    <>
      <button onClick={() => setOpen(true)} className="block overflow-hidden rounded-md border">
        <img
          src={attachment.url}
          alt={attachment.fileName}
          width={w}
          height={h}
          loading="lazy"
          className="max-h-72 max-w-[360px] object-cover"
        />
      </button>

      {/* Lightbox */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-8"
          onClick={() => setOpen(false)}
        >
          <button
            className="absolute right-4 top-4 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
            onClick={() => setOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={attachment.url}
            alt={attachment.fileName}
            className="max-h-full max-w-full rounded object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <a
            href={attachment.url}
            download={attachment.fileName}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute bottom-4 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs text-white hover:bg-black/80"
            onClick={(e) => e.stopPropagation()}
          >
            <Download className="h-3.5 w-3.5" /> {attachment.fileName}
          </a>
        </div>
      )}
    </>
  );
}

function FileCard({ attachment, icon }: { attachment: IAttachment; icon: React.ReactNode }) {
  return (
    <a
      href={attachment.url}
      target="_blank"
      rel="noopener noreferrer"
      download={attachment.fileName}
      className="flex w-fit max-w-[360px] items-center gap-3 rounded-md border bg-muted/40 px-3 py-2 transition-colors hover:bg-muted"
    >
      <span className="text-muted-foreground">{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-primary">
          {attachment.fileName}
        </span>
        <span className="text-[11px] text-muted-foreground">{formatSize(attachment.size)}</span>
      </span>
      <Download className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
    </a>
  );
}

export function AttachmentView({ attachment }: { attachment: IAttachment }) {
  const type = attachment.contentType;

  if (type.startsWith('image/')) return <ImageAttachment attachment={attachment} />;

  if (type.startsWith('video/')) {
    return (
      <video
        src={attachment.url}
        controls
        preload="metadata"
        className="max-h-72 max-w-[420px] rounded-md border"
      />
    );
  }

  if (type.startsWith('audio/')) {
    return (
      <div className="w-fit rounded-md border bg-muted/40 p-2">
        <p className="mb-1 px-1 text-xs font-medium">{attachment.fileName}</p>
        <audio src={attachment.url} controls preload="metadata" className="h-10 max-w-[320px]" />
      </div>
    );
  }

  if (type === 'application/pdf') {
    return <FileCard attachment={attachment} icon={<FileText className="h-8 w-8" />} />;
  }

  return <FileCard attachment={attachment} icon={<FileIcon className="h-8 w-8" />} />;
}

export function AttachmentList({ attachments }: { attachments: IAttachment[] }) {
  if (!attachments?.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-2">
      {attachments.map((a) => (
        <AttachmentView key={a.id} attachment={a} />
      ))}
    </div>
  );
}
