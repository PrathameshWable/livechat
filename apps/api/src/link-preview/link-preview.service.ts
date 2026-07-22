import { Injectable, Logger } from '@nestjs/common';
import { ILinkPreview } from '@livechat/shared';

const URL_REGEX = /https?:\/\/[^\s<>"']+/g;
const MAX_URLS_PER_MESSAGE = 3;
const FETCH_TIMEOUT_MS = 5000;
const MAX_HTML_BYTES = 512 * 1024;

const YOUTUBE_REGEX =
  /(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/;

@Injectable()
export class LinkPreviewService {
  private readonly logger = new Logger(LinkPreviewService.name);

  extractUrls(content: string): string[] {
    const urls = content.match(URL_REGEX) ?? [];
    // strip trailing punctuation that commonly rides along in prose
    const cleaned = urls.map((u) => u.replace(/[).,;!?]+$/, ''));
    return [...new Set(cleaned)].slice(0, MAX_URLS_PER_MESSAGE);
  }

  /** Resolve Open Graph previews for all URLs in a message. Never throws. */
  async resolve(content: string): Promise<ILinkPreview[]> {
    const urls = this.extractUrls(content);
    if (!urls.length) return [];

    const previews = await Promise.all(urls.map((url) => this.fetchPreview(url)));
    return previews.filter((p): p is ILinkPreview => p !== null);
  }

  private async fetchPreview(url: string): Promise<ILinkPreview | null> {
    // SSRF guard: refuse obviously-internal hosts (best-effort for dev)
    try {
      const { hostname, protocol } = new URL(url);
      if (protocol !== 'http:' && protocol !== 'https:') return null;
      if (
        hostname === 'localhost' ||
        hostname === '0.0.0.0' ||
        /^127\./.test(hostname) ||
        /^10\./.test(hostname) ||
        /^192\.168\./.test(hostname) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
        hostname === '[::1]' ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.internal')
      ) {
        return null;
      }
    } catch {
      return null;
    }

    const youtubeId = url.match(YOUTUBE_REGEX)?.[1];

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      const res = await fetch(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; LiveChatBot/1.0; +link-preview)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      clearTimeout(timer);

      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok || !contentType.includes('text/html')) {
        return youtubeId ? { url, title: null, description: null, image: null, siteName: 'YouTube', youtubeId } : null;
      }

      const html = (await res.text()).slice(0, MAX_HTML_BYTES);
      const preview: ILinkPreview = {
        url,
        title: this.meta(html, 'og:title') ?? this.titleTag(html),
        description: this.meta(html, 'og:description') ?? this.meta(html, 'description', 'name'),
        image: this.absolutize(this.meta(html, 'og:image'), url),
        siteName: this.meta(html, 'og:site_name'),
        ...(youtubeId ? { youtubeId } : {}),
      };

      // Nothing useful scraped → no card
      if (!preview.title && !preview.description && !preview.image && !youtubeId) return null;
      return preview;
    } catch (err) {
      this.logger.debug(`Preview fetch failed for ${url}: ${(err as Error).message}`);
      return youtubeId
        ? { url, title: null, description: null, image: null, siteName: 'YouTube', youtubeId }
        : null;
    }
  }

  private meta(html: string, key: string, attr: 'property' | 'name' = 'property'): string | null {
    // matches <meta property="og:x" content="..."> with either attribute order
    const patterns = [
      new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]+content=["']([^"']*)["']`, 'i'),
      new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+${attr}=["']${key}["']`, 'i'),
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m?.[1]) return this.decodeEntities(m[1]).slice(0, 300);
    }
    return null;
  }

  private titleTag(html: string): string | null {
    const m = html.match(/<title[^>]*>([^<]*)<\/title>/i);
    return m?.[1] ? this.decodeEntities(m[1].trim()).slice(0, 300) : null;
  }

  private absolutize(src: string | null, baseUrl: string): string | null {
    if (!src) return null;
    try {
      return new URL(src, baseUrl).toString();
    } catch {
      return null;
    }
  }

  private decodeEntities(s: string): string {
    return s
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;|&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
  }
}
