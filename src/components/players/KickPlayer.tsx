import { useEffect, useRef } from 'react';
import type { KickSourceMode } from '../../types/watchParty';
import { buildKickEmbedUrl } from '../../utils/streamParser';

export interface KickPlayerProps {
  channel: string;
  source: KickSourceMode;
  isMuted: boolean;
  /**
   * Optional pluggable backend HLS/VOD extractor URL (for future HLS.js / Video.js syncing).
   * When omitted, uses the official Kick iframe embed with player.kick.cx fallback toggle.
   */
  hlsExtractorUrl?: string;
}

export function KickPlayer({ channel, source, isMuted, hlsExtractorUrl }: KickPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
  }, [isMuted]);

  if (hlsExtractorUrl && /^https?:\/\//i.test(hlsExtractorUrl)) {
    return (
      <video
        ref={videoRef}
        src={hlsExtractorUrl}
        controls
        autoPlay
        muted={isMuted}
        playsInline
        data-testid={`kick-hls-player-${channel}`}
        className="w-full h-full bg-black object-contain"
      />
    );
  }

  // Kick's cross-origin iframe does not expose a JS postMessage mute API,
  // so we pass autoplay/muted directly via official query parameters.
  const embedUrl = buildKickEmbedUrl(channel, source, isMuted);

  return (
    <iframe
      title={`Kick stream ${channel} (${source})`}
      src={embedUrl}
      data-testid={`kick-player-${channel}`}
      data-source={source}
      data-muted={isMuted ? 'true' : 'false'}
      className="w-full h-full border-0 bg-black"
      allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}
