import { useEffect, useRef, useState } from 'react';
import {
  DRIFT_THRESHOLD_SECONDS,
  HEARTBEAT_INTERVAL_MS,
  type PlaybackState,
} from '../../types/watchParty';
import { shouldSnapDrift } from '../../utils/roomState';
import { buildYouTubeEmbedUrl } from '../../utils/streamParser';
import {
  loadYouTubeIframeApi,
  mapYtStateToPlayback,
  type YTPlayerInstance,
} from './youtubeApi';

interface YouTubePlayerProps {
  streamId: string;
  videoId: string;
  isHost: boolean;
  autoSync: boolean;
  isMuted: boolean;
  remoteCommand: PlaybackState | null;
  onEmitSync: (payload: Omit<PlaybackState, 'updatedAt'>) => void;
  onEmitHeartbeat: (payload: Omit<PlaybackState, 'updatedAt'>) => void;
  onSyncEvent?: (note: string) => void;
}

export function YouTubePlayer({
  streamId,
  videoId,
  isHost,
  autoSync,
  isMuted,
  remoteCommand,
  onEmitSync,
  onEmitHeartbeat,
  onSyncEvent,
}: YouTubePlayerProps) {
  const hostContainerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const isReadyRef = useRef(false);
  const isRemoteUpdateRef = useRef(false);
  const activeVideoIdRef = useRef(videoId);
  const isHostRef = useRef(isHost);
  const autoSyncRef = useRef(autoSync);
  const isMutedRef = useRef(isMuted);
  const onEmitSyncRef = useRef(onEmitSync);
  const onEmitHeartbeatRef = useRef(onEmitHeartbeat);
  const onSyncEventRef = useRef(onSyncEvent);
  const [usePlainFallback, setUsePlainFallback] = useState(false);

  isHostRef.current = isHost;
  autoSyncRef.current = autoSync;
  isMutedRef.current = isMuted;
  onEmitSyncRef.current = onEmitSync;
  onEmitHeartbeatRef.current = onEmitHeartbeat;
  onSyncEventRef.current = onSyncEvent;

  // Mount YT.Player once per tile instance so layout switches never reload the iframe
  useEffect(() => {
    let cancelled = false;
    const mountTarget = hostContainerRef.current;
    if (!mountTarget) return;

    const playerNode = document.createElement('div');
    playerNode.className = 'w-full h-full';
    mountTarget.innerHTML = '';
    mountTarget.appendChild(playerNode);

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled) return;
      if (!YT || !YT.Player) {
        setUsePlainFallback(true);
        return;
      }

      try {
        const player = new YT.Player(playerNode, {
          videoId: activeVideoIdRef.current,
          width: '100%',
          height: '100%',
          host: 'https://www.youtube.com',
          playerVars: {
            enablejsapi: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              isReadyRef.current = true;
              try {
                if (isMutedRef.current) {
                  event.target.mute();
                } else {
                  event.target.unMute();
                  event.target.setVolume(100);
                }
              } catch {
                // Ignore cross-origin audio restriction before user gesture
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              if (!isHostRef.current || !autoSyncRef.current || isRemoteUpdateRef.current) {
                return;
              }
              const mapped = mapYtStateToPlayback(event.data);
              if (!mapped) return;
              const currentTime = safeGetTime(event.target);
              onEmitSyncRef.current({
                streamId,
                state: mapped,
                currentTime,
              });
            },
          },
        });
        playerRef.current = player;
      } catch {
        setUsePlainFallback(true);
      }
    });

    return () => {
      cancelled = true;
      isReadyRef.current = false;
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore teardown errors from cross-origin YouTube player
      }
      playerRef.current = null;
    };
  }, [streamId]);

  // Apply solo audio mute / unmute live without reloading the YouTube iframe
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isReadyRef.current) return;
    try {
      if (isMuted) {
        player.mute();
      } else {
        player.unMute();
        player.setVolume(100);
      }
    } catch {
      // Ignore cross-origin audio calls prior to player readiness
    }
  }, [isMuted]);

  // Swap video inside the existing player instance when replaced
  useEffect(() => {
    if (activeVideoIdRef.current === videoId) return;
    activeVideoIdRef.current = videoId;
    if (playerRef.current && isReadyRef.current) {
      try {
        playerRef.current.cueVideoById(videoId);
      } catch {
        // Player may still be buffering
      }
    }
  }, [videoId]);

  // Host 3-second heartbeat anti-drift broadcast
  useEffect(() => {
    if (!isHost || !autoSync) return;
    const interval = window.setInterval(() => {
      if (!playerRef.current || !isReadyRef.current) return;
      try {
        const rawState = playerRef.current.getPlayerState();
        const mapped = mapYtStateToPlayback(rawState) ?? 'paused';
        const currentTime = safeGetTime(playerRef.current);
        onEmitHeartbeatRef.current({
          streamId,
          state: mapped,
          currentTime,
        });
      } catch {
        // Ignore transient player reads
      }
    }, HEARTBEAT_INTERVAL_MS);

    return () => window.clearInterval(interval);
  }, [isHost, autoSync, streamId]);

  // Guest receives host sync & heartbeat anti-drift check
  useEffect(() => {
    if (!remoteCommand || remoteCommand.streamId !== streamId) return;
    if (isHost || !autoSync) return;
    const player = playerRef.current;
    if (!player || !isReadyRef.current) return;

    isRemoteUpdateRef.current = true;
    try {
      const localTime = safeGetTime(player);
      const drift = shouldSnapDrift(localTime, remoteCommand.currentTime, DRIFT_THRESHOLD_SECONDS);
      if (drift) {
        player.seekTo(remoteCommand.currentTime, true);
        onSyncEventRef.current?.(`Synced (${Math.abs(localTime - remoteCommand.currentTime).toFixed(1)}s drift corrected)`);
      }

      const localState = mapYtStateToPlayback(player.getPlayerState());
      if (remoteCommand.state === 'playing' && localState !== 'playing') {
        player.playVideo();
      } else if (remoteCommand.state === 'paused' && localState === 'playing') {
        player.pauseVideo();
      }
    } catch {
      // Cross-origin frame may reject before user interaction
    } finally {
      window.setTimeout(() => {
        isRemoteUpdateRef.current = false;
      }, 450);
    }
  }, [remoteCommand, isHost, autoSync, streamId]);

  if (usePlainFallback) {
    return (
      <iframe
        title={`YouTube stream ${videoId}`}
        src={buildYouTubeEmbedUrl(videoId, typeof window !== 'undefined' ? window.location.origin : undefined)}
        className="w-full h-full border-0 bg-black"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      />
    );
  }

  return (
    <div
      ref={hostContainerRef}
      data-testid={`youtube-player-${videoId}`}
      className="w-full h-full bg-black [&>iframe]:w-full [&>iframe]:h-full [&>iframe]:border-0"
    />
  );
}

function safeGetTime(player: YTPlayerInstance): number {
  try {
    const t = player.getCurrentTime();
    return Number.isFinite(t) && t >= 0 ? t : 0;
  } catch {
    return 0;
  }
}
