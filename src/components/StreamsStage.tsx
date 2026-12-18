import { useEffect, useState, type CSSProperties } from 'react';
import type { LayoutMode, PlaybackState, StreamItem } from '../types/watchParty';
import { StreamTile } from './StreamTile';

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return isDesktop;
}

interface StreamsStageProps {
  streams: StreamItem[];
  layout: LayoutMode;
  focusedStreamId: string | null;
  activeAudioStreamId: string | null;
  isHost: boolean;
  autoSync: boolean;
  remotePlaybackByStream: Record<string, PlaybackState>;
  onSelectAudio: (streamId: string) => void;
  onFocus: (streamId: string) => void;
  onSwapWithPrimary: (index: number) => void;
  onToggleKickSource: (streamId: string) => void;
  onReplace: (stream: StreamItem) => void;
  onRemove: (streamId: string) => void;
  onEmitSync: (payload: Omit<PlaybackState, 'updatedAt'>) => void;
  onEmitHeartbeat: (payload: Omit<PlaybackState, 'updatedAt'>) => void;
  onSyncEvent?: (note: string) => void;
}

/**
 * Single persistent DOM container for all streams.
 * Layout changes (Split / Grid / Focus) only alter CSS Grid placement rules so
 * React never unmounts or reloads Kick / YouTube iframes.
 */
export function StreamsStage({
  streams,
  layout,
  focusedStreamId,
  activeAudioStreamId,
  isHost,
  autoSync,
  remotePlaybackByStream,
  onSelectAudio,
  onFocus,
  onSwapWithPrimary,
  onToggleKickSource,
  onReplace,
  onRemove,
  onEmitSync,
  onEmitHeartbeat,
  onSyncEvent,
}: StreamsStageProps) {
  const isDesktop = useIsDesktop();
  const count = streams.length;
  const activeFocusId =
    focusedStreamId && streams.some((s) => s.id === focusedStreamId)
      ? focusedStreamId
      : (streams[0]?.id ?? null);

  // Desktop CSS grid definitions keep every tile mounted under one direct parent.
  const isFocusMode = layout === 'focus' && count > 1;
  const isSplitMode = layout === 'split';

  let containerClass =
    'grid shrink-0 md:shrink md:flex-1 md:min-h-0 min-w-0 gap-3 p-3 bg-[#08090C] md:overflow-y-auto ';

  if (count === 1) {
    containerClass += 'grid-cols-1 place-content-center';
  } else if (isFocusMode) {
    // Primary stream occupies 3fr left column; secondary streams stack in 1fr right strip on desktop
    containerClass += 'grid-cols-1 md:grid-cols-[minmax(0,3fr)_minmax(240px,1fr)] md:content-center items-start';
  } else if (isSplitMode) {
    if (count === 2) {
      // Exact 50/50 side-by-side 16:9 theater split on desktop, stacked cleanly on mobile
      containerClass += 'grid-cols-1 md:grid-cols-2 md:content-center items-center';
    } else if (count <= 4) {
      containerClass += 'grid-cols-1 md:grid-cols-2 md:content-center items-center';
    } else {
      containerClass += 'grid-cols-1 md:grid-cols-3 md:content-center items-center';
    }
  } else {
    // Grid view subdivides evenly
    if (count === 2) {
      containerClass += 'grid-cols-1 md:grid-cols-2 md:content-center items-center';
    } else if (count <= 4) {
      containerClass += 'grid-cols-1 sm:grid-cols-2 md:content-center items-center';
    } else {
      containerClass += 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 md:content-center items-center';
    }
  }

  const secondaryStreams = isFocusMode
    ? streams.filter((s) => s.id !== activeFocusId)
    : [];

  return (
    <main
      data-testid="streams-stage"
      data-layout={layout}
      className={containerClass}
    >
      {streams.map((stream, index) => {
        const isPrimaryFocus = isFocusMode && stream.id === activeFocusId;
        let tileStyle: CSSProperties | undefined;

        if (isFocusMode) {
          if (isPrimaryFocus) {
            tileStyle = {
              gridColumn: '1',
              gridRow: `1 / span ${Math.max(1, secondaryStreams.length)}`,
              order: 0,
            };
          } else {
            const secIdx = secondaryStreams.findIndex((s) => s.id === stream.id);
            tileStyle = {
              order: secIdx + 1,
            };
          }
        } else {
          tileStyle = { order: index };
        }

        return (
          <StreamTile
            key={stream.id}
            stream={stream}
            index={index}
            totalStreams={count}
            isFocused={isFocusMode && isPrimaryFocus}
            isHost={isHost}
            autoSync={autoSync}
            isAudioActive={stream.id === activeAudioStreamId}
            gridStyle={
              isFocusMode && isDesktop
                ? tileStyle
                : isFocusMode && isPrimaryFocus
                  ? { order: -1 }
                  : { order: index }
            }
            remoteCommand={remotePlaybackByStream[stream.id] ?? null}
            onSelectAudio={onSelectAudio}
            onFocus={onFocus}
            onSwapWithPrimary={onSwapWithPrimary}
            onToggleKickSource={onToggleKickSource}
            onReplace={onReplace}
            onRemove={onRemove}
            onEmitSync={onEmitSync}
            onEmitHeartbeat={onEmitHeartbeat}
            onSyncEvent={onSyncEvent}
          />
        );
      })}
    </main>
  );
}
