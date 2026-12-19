import { useEffect, useRef, useState } from 'react';
import { ExternalLink, RefreshCw, Replace } from 'lucide-react';
import type { KickSourceMode } from '../../types/watchParty';
import { getCachedKickResolution, resolveKickChannelSlug } from '../../utils/kickResolver';
import { buildKickEmbedUrl, parseKickUsername } from '../../utils/streamParser';

export interface KickPlayerProps {
  channel: string;
  source: KickSourceMode;
  isMuted: boolean;
  /**
   * Optional pluggable backend HLS/VOD extractor URL (for future HLS.js / Video.js syncing).
   * When omitted, uses the official Kick iframe embed with player.kick.cx fallback toggle.
   */
  hlsExtractorUrl?: string;
  onEditChannel?: () => void;
  onTryFallback?: () => void;
}

export function KickPlayer({
  channel,
  source,
  isMuted,
  hlsExtractorUrl,
  onEditChannel,
  onTryFallback,
}: KickPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const normalized = parseKickUsername(channel) ?? channel.trim().toLowerCase();
  const hasSeparator = normalized.includes('_') || normalized.includes('-');

  const [state, setState] = useState<{
    forChannel: string;
    slug: string;
    found: boolean;
    ready: boolean;
  }>(() => {
    const cached = getCachedKickResolution(normalized);
    if (cached) {
      return {
        forChannel: normalized,
        slug: cached.slug,
        found: cached.found,
        ready: true,
      };
    }
    return {
      forChannel: normalized,
      slug: normalized,
      found: true,
      // Wait briefly only when the handle contains `_` or `-` so we avoid flashing Kick's 404 error.
      ready: !hasSeparator,
    };
  });

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  useEffect(() => {
    if (hlsExtractorUrl) return;
    const cached = getCachedKickResolution(normalized);
    if (cached) {
      setState({
        forChannel: normalized,
        slug: cached.slug,
        found: cached.found,
        ready: true,
      });
      return;
    }

    const controller = new AbortController();
    setState({
      forChannel: normalized,
      slug: normalized,
      found: true,
      ready: !hasSeparator,
    });

    resolveKickChannelSlug(normalized, controller.signal).then((resolved) => {
      if (controller.signal.aborted) return;
      setState({
        forChannel: normalized,
        slug: resolved.slug,
        found: resolved.found,
        ready: true,
      });
    });

    return () => controller.abort();
  }, [normalized, hasSeparator, hlsExtractorUrl]);

  if (hlsExtractorUrl && /^https?:\/\//i.test(hlsExtractorUrl)) {
    return (
      <video
        ref={videoRef}
        src={hlsExtractorUrl}
        controls
        autoPlay
        muted={isMuted}
        playsInline
        data-testid={`kick-hls-player-${normalized}`}
        className="w-full h-full bg-black object-contain"
      />
    );
  }

  const current =
    state.forChannel === normalized
      ? state
      : { forChannel: normalized, slug: normalized, found: true, ready: !hasSeparator };

  if (!current.ready) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#0A0B0E] text-xs text-[#9CA3AF]">
        Loading Kick channel…
      </div>
    );
  }

  if (!current.found && source === 'official') {
    return (
      <div
        data-testid={`kick-not-found-${normalized}`}
        className="w-full h-full flex flex-col items-center justify-center gap-3 p-5 text-center bg-[#0A0B0E]"
      >
        <div className="space-y-1 max-w-xs">
          <p className="text-sm font-semibold text-[#F3F4F6]">
            Kick channel &ldquo;{normalized}&rdquo; not found
          </p>
          <p className="text-xs text-[#9CA3AF] leading-relaxed">
            Kick URL slugs often differ from display names (for example, hyphens{' '}
            <span className="font-mono-tabular text-[#D1D5DB]">-</span> instead of underscores{' '}
            <span className="font-mono-tabular text-[#D1D5DB]">_</span>).
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onEditChannel && (
            <button
              type="button"
              onClick={onEditChannel}
              className="flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-[#0A0B0E] bg-[#53FC18] hover:bg-[#6BFF36] rounded-md transition-colors cursor-pointer"
            >
              <Replace className="w-3.5 h-3.5" />
              Edit Handle
            </button>
          )}
          {onTryFallback && (
            <button
              type="button"
              onClick={onTryFallback}
              className="flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#D1D5DB] hover:text-[#F3F4F6] border border-white/[0.14] hover:border-white/25 rounded-md transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try kick.cx
            </button>
          )}
          <a
            href={`https://kick.com/${encodeURIComponent(normalized)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#9CA3AF] hover:text-[#F3F4F6] border border-white/[0.10] hover:border-white/25 rounded-md transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Kick
          </a>
        </div>
      </div>
    );
  }

  // Kick's cross-origin iframe does not expose a JS postMessage mute API,
  // so we pass autoplay/muted directly via official query parameters.
  const embedUrl = buildKickEmbedUrl(current.slug, source, isMuted);

  return (
    <iframe
      title={`Kick stream ${current.slug} (${source})`}
      src={embedUrl}
      data-testid={`kick-player-${current.slug}`}
      data-source={source}
      data-muted={isMuted ? 'true' : 'false'}
      className="w-full h-full border-0 bg-black"
      allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}
