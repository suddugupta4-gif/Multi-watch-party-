import {
  ArrowLeftRight,
  Maximize2,
  Minimize2,
  RefreshCw,
  Replace,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PlaybackState, StreamItem } from '../types/watchParty';
import { KickPlayer } from './players/KickPlayer';
import { YouTubePlayer } from './players/YouTubePlayer';

interface StreamTileProps {
  stream: StreamItem;
  index: number;
  totalStreams: number;
  isFocused: boolean;
  isHost: boolean;
  autoSync: boolean;
  isAudioActive: boolean;
  gridStyle?: React.CSSProperties;
  remoteCommand: PlaybackState | null;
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

export function StreamTile({
  stream,
  index,
  totalStreams,
  isFocused,
  isHost,
  autoSync,
  isAudioActive,
  gridStyle,
  remoteCommand,
  onSelectAudio,
  onFocus,
  onSwapWithPrimary,
  onToggleKickSource,
  onReplace,
  onRemove,
  onEmitSync,
  onEmitHeartbeat,
  onSyncEvent,
}: StreamTileProps) {
  const isKick = stream.platform === 'kick';
  const kickSource = stream.kickSource ?? 'official';
  const slotNumber = index + 1;

  const borderClass = isAudioActive
    ? isKick
      ? 'border-[#53FC18]/50'
      : 'border-[#FF2D3A]/50'
    : 'border-white/[0.08]';

  return (
    <section
      style={gridStyle}
      data-testid={`stream-tile-${stream.id}`}
      data-platform={stream.platform}
      data-audio-active={isAudioActive ? 'true' : 'false'}
      className={`group relative flex flex-col min-w-0 min-h-0 bg-[#111318] border rounded-md overflow-hidden transition-colors ${borderClass}`}
    >
      {/* Slim broadcast tile toolbar sitting above the player so native controls stay unobstructed */}
      <div className="flex items-center justify-between gap-2 h-8 px-2.5 bg-[#14171E] border-b border-white/[0.07] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => onSelectAudio(stream.id)}
            aria-pressed={isAudioActive}
            aria-label={`${isAudioActive ? 'Mute' : 'Play audio from'} stream ${slotNumber}: ${stream.title}`}
            title={
              isAudioActive
                ? `Audio ON (Stream ${slotNumber}) — click to mute`
                : `Play audio from Stream ${slotNumber} (mutes others)`
            }
            className={`flex items-center gap-1 h-5 px-1.5 text-[10px] font-mono-tabular font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isAudioActive
                ? isKick
                  ? 'bg-[#53FC18] text-[#0A0B0E]'
                  : 'bg-[#FF2D3A] text-white'
                : 'bg-white/[0.06] text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.12]'
            }`}
          >
            {isAudioActive ? (
              <Volume2 className="w-3 h-3" />
            ) : (
              <VolumeX className="w-3 h-3" />
            )}
            <span>{slotNumber}</span>
          </button>

          <span
            className={`text-[10px] font-semibold tracking-wider whitespace-nowrap shrink-0 ${
              isKick ? 'text-[#53FC18]' : 'text-[#FF2D3A]'
            }`}
          >
            {isKick ? 'KICK' : 'YOUTUBE'}
          </span>
          <span className="text-white/20 shrink-0" aria-hidden="true">
            ·
          </span>
          <span className="text-xs font-medium text-[#F3F4F6] truncate">
            {stream.title}
          </span>
          {isKick && kickSource === 'fallback' && (
            <span className="text-[10px] font-mono-tabular text-amber-300/90 whitespace-nowrap shrink-0">
              cx
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {isKick && (
            <button
              type="button"
              onClick={() => onToggleKickSource(stream.id)}
              title={
                kickSource === 'official'
                  ? 'Switch to fallback embed (player.kick.cx)'
                  : 'Switch to official embed (player.kick.com)'
              }
              aria-label={`Toggle Kick embed source for ${stream.title}`}
              className="flex items-center gap-1 px-1.5 h-6 text-[10px] font-mono-tabular text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.07] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span className="hidden sm:inline">
                {kickSource === 'official' ? 'kick.com' : 'kick.cx'}
              </span>
            </button>
          )}

          {totalStreams > 1 && (
            <button
              type="button"
              onClick={() => onSwapWithPrimary(index)}
              title={index === 0 ? 'Swap left and right streams' : 'Swap with primary stream'}
              aria-label={`Swap ${stream.title}`}
              className="flex items-center justify-center w-6 h-6 text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.07] rounded transition-colors shrink-0 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
            </button>
          )}

          {totalStreams > 1 && (
            <button
              type="button"
              onClick={() => onFocus(stream.id)}
              title={isFocused ? 'Return to split view' : 'Focus this stream'}
              aria-label={isFocused ? `Unfocus ${stream.title}` : `Focus ${stream.title}`}
              className={`flex items-center justify-center w-6 h-6 rounded transition-colors shrink-0 cursor-pointer ${
                isFocused
                  ? 'text-[#53FC18] bg-[#53FC18]/10 hover:bg-[#53FC18]/20'
                  : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.07]'
              }`}
            >
              {isFocused ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => onReplace(stream)}
            title="Change channel or video"
            aria-label={`Replace ${stream.title}`}
            className="flex items-center justify-center w-6 h-6 text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-white/[0.07] rounded transition-colors shrink-0 cursor-pointer"
          >
            <Replace className="w-3.5 h-3.5" />
          </button>

          {totalStreams > 1 && (
            <button
              type="button"
              onClick={() => onRemove(stream.id)}
              title="Remove stream"
              aria-label={`Remove ${stream.title}`}
              className="flex items-center justify-center w-6 h-6 text-[#9CA3AF] hover:text-[#FF2D3A] hover:bg-[#FF2D3A]/10 rounded transition-colors shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Video Player Surface (16:9 widescreen theater framing) */}
      <div className="relative w-full aspect-video bg-black">
        {isKick ? (
          <KickPlayer
            channel={stream.channelId}
            source={kickSource}
            isMuted={!isAudioActive}
            hlsExtractorUrl={stream.hlsExtractorUrl}
            onEditChannel={() => onReplace(stream)}
            onTryFallback={() => onToggleKickSource(stream.id)}
          />
        ) : (
          <YouTubePlayer
            streamId={stream.id}
            videoId={stream.channelId}
            isHost={isHost}
            autoSync={autoSync}
            isMuted={!isAudioActive}
            remoteCommand={remoteCommand}
            onEmitSync={onEmitSync}
            onEmitHeartbeat={onEmitHeartbeat}
            onSyncEvent={onSyncEvent}
          />
        )}
      </div>
    </section>
  );
}
