export interface ParsedVideoSource {
  kind: 'native' | 'iframe' | 'external' | 'invalid';
  embedUrl?: string;
  originalUrl: string;
  platform: 'Direct Video' | 'YouTube' | 'TikTok' | 'Facebook' | 'Instagram' | 'Vimeo' | 'Video Link';
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function parseVideoUrl(rawUrl?: string): ParsedVideoSource | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  if (!isSafeHttpUrl(trimmed)) {
    return { kind: 'invalid', originalUrl: trimmed, platform: 'Video Link' };
  }

  // Relative local video or Firebase Storage / direct video file URL
  const lower = trimmed.toLowerCase();
  if (
    trimmed.startsWith('/') ||
    /\.(mp4|webm|mov|m4v|ogg)(\?|#|$)/i.test(lower) ||
    (lower.includes('firebasestorage.googleapis.com') && lower.includes('videos'))
  ) {
    return {
      kind: 'native',
      embedUrl: trimmed,
      originalUrl: trimmed,
      platform: 'Direct Video',
    };
  }

  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');

    // YouTube (standard, shorts, live, youtu.be)
    if (host === 'youtu.be') {
      const id = url.pathname.replace(/^\/+/, '').split('/')[0];
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return {
          kind: 'iframe',
          embedUrl: `https://www.youtube.com/embed/${id}?rel=0`,
          originalUrl: trimmed,
          platform: 'YouTube',
        };
      }
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      let id = url.searchParams.get('v') || '';
      if (!id) {
        const match = url.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{6,20})/);
        if (match) id = match[1];
      }
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return {
          kind: 'iframe',
          embedUrl: `https://www.youtube.com/embed/${id}?rel=0`,
          originalUrl: trimmed,
          platform: 'YouTube',
        };
      }
    }

    // TikTok
    if (host === 'tiktok.com' || host === 'm.tiktok.com' || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
      const match = url.pathname.match(/\/video\/(\d+)/);
      if (match?.[1]) {
        return {
          kind: 'iframe',
          embedUrl: `https://www.tiktok.com/embed/v2/${match[1]}`,
          originalUrl: trimmed,
          platform: 'TikTok',
        };
      }
      return {
        kind: 'external',
        originalUrl: trimmed,
        platform: 'TikTok',
      };
    }

    // Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = url.pathname.match(/\/(\d+)/);
      if (match?.[1]) {
        return {
          kind: 'iframe',
          embedUrl: `https://player.vimeo.com/video/${match[1]}`,
          originalUrl: trimmed,
          platform: 'Vimeo',
        };
      }
    }

    // Facebook Video / Reel
    if (host === 'facebook.com' || host === 'm.facebook.com' || host === 'fb.watch' || host === 'web.facebook.com') {
      return {
        kind: 'iframe',
        embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(trimmed)}&show_text=false`,
        originalUrl: trimmed,
        platform: 'Facebook',
      };
    }

    // Instagram Reel / Post
    if (host === 'instagram.com') {
      const match = url.pathname.match(/^\/(reel|p|tv)\/([a-zA-Z0-9_-]+)/);
      if (match) {
        return {
          kind: 'iframe',
          embedUrl: `https://www.instagram.com/${match[1]}/${match[2]}/embed`,
          originalUrl: trimmed,
          platform: 'Instagram',
        };
      }
    }

    return {
      kind: 'external',
      originalUrl: trimmed,
      platform: 'Video Link',
    };
  } catch {
    return { kind: 'invalid', originalUrl: trimmed, platform: 'Video Link' };
  }
}
