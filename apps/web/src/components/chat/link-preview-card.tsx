'use client';

import { ILinkPreview } from '@livechat/shared';

function YouTubeEmbed({ videoId }: { videoId: string }) {
  return (
    <iframe
      src={`https://www.youtube-nocookie.com/embed/${videoId}`}
      title="YouTube video"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      allowFullScreen
      className="aspect-video w-full max-w-[420px] rounded-md border"
    />
  );
}

export function LinkPreviewCard({ preview }: { preview: ILinkPreview }) {
  if (preview.youtubeId) return <YouTubeEmbed videoId={preview.youtubeId} />;

  let host = '';
  try {
    host = new URL(preview.url).hostname.replace(/^www\./, '');
  } catch {
    /* ignore */
  }

  return (
    <a
      href={preview.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex max-w-[440px] gap-3 overflow-hidden rounded-md border border-l-4 border-l-primary/60 bg-muted/40 p-3 transition-colors hover:bg-muted"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-muted-foreground">{preview.siteName ?? host}</p>
        {preview.title && (
          <p className="mt-0.5 line-clamp-2 text-sm font-semibold text-primary">{preview.title}</p>
        )}
        {preview.description && (
          <p className="mt-0.5 line-clamp-3 text-xs text-muted-foreground">{preview.description}</p>
        )}
      </div>
      {preview.image && (
        <img
          src={preview.image}
          alt=""
          loading="lazy"
          className="h-16 w-16 shrink-0 rounded object-cover"
        />
      )}
    </a>
  );
}

export function LinkPreviewList({ previews }: { previews: ILinkPreview[] | null }) {
  if (!previews?.length) return null;
  return (
    <div className="mt-1.5 flex flex-col gap-1.5">
      {previews.map((p, i) => (
        <LinkPreviewCard key={`${p.url}-${i}`} preview={p} />
      ))}
    </div>
  );
}
