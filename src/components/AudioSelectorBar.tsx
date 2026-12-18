import { Volume2, VolumeX } from 'lucide-react';
import type { StreamItem } from '../types/watchParty';

interface AudioSelectorBarProps {
  streams: StreamItem[];
  activeAudioStreamId: string | null;
  onSelectAudio: (streamId: string) => void;
  onMuteAll: () => void;
}

export function AudioSelectorBar({
  streams,
  activeAudioStreamId,
  onSelectAudio,
  onMuteAll,
}: AudioSelectorBarProps) {
  const activeIndex = streams.findIndex((s) => s.id === activeAudioStreamId);
  const activeStream = activeIndex >= 0 ? streams[activeIndex] : null;

  return (
    <div
      role="region"
      aria-label="Single-stream audio selector"
      className="flex items-center justify-between gap-3 h-9 px-3 bg-[#0D0F14] border-b border-white/[0.07] shrink-0 overflow-x-auto"
    >
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1.5 text-xs font-medium text-[#9CA3AF] whitespace-nowrap">
          {activeStream ? (
            <Volume2
              className={`w-3.5 h-3.5 ${
                activeStream.platform === 'kick' ? 'text-[#53FC18]' : 'text-[#FF2D3A]'
              }`}
            />
          ) : (
            <VolumeX className="w-3.5 h-3.5 text-[#6B7280]" />
          )}
          <span>Audio</span>
        </div>

        <div role="group" aria-label="Play audio from stream number" className="flex items-center gap-1">
          {streams.map((stream, index) => {
            const slotNumber = index + 1;
            const isActive = stream.id === activeAudioStreamId;
            const isKick = stream.platform === 'kick';

            return (
              <button
                key={stream.id}
                type="button"
                onClick={() => onSelectAudio(stream.id)}
                aria-pressed={isActive}
                aria-label={`Play audio from stream ${slotNumber}: ${stream.title}`}
                title={`${isActive ? 'Mute' : 'Play audio from'} ${slotNumber}. ${stream.title}`}
                data-testid={`audio-slot-${slotNumber}`}
                className={`flex items-center justify-center min-w-[28px] h-6 px-2 text-xs font-mono-tabular font-semibold rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? isKick
                      ? 'bg-[#53FC18] text-[#0A0B0E] border-[#53FC18]'
                      : 'bg-[#FF2D3A] text-white border-[#FF2D3A]'
                    : 'bg-[#151820] text-[#9CA3AF] border-white/[0.10] hover:text-[#F3F4F6] hover:border-white/25'
                }`}
              >
                {slotNumber}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onMuteAll}
          disabled={!activeStream}
          aria-label="Mute all streams"
          title="Mute all streams"
          className="flex items-center gap-1 h-6 px-2 text-[11px] font-medium text-[#9CA3AF] hover:text-[#F3F4F6] disabled:opacity-40 disabled:cursor-not-allowed border border-white/[0.08] hover:border-white/20 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <VolumeX className="w-3 h-3" />
          <span className="hidden sm:inline">Mute All</span>
        </button>
      </div>

      <div className="hidden sm:flex items-center gap-2 text-[11px] text-[#9CA3AF] whitespace-nowrap shrink-0">
        {activeStream ? (
          <span className="flex items-center gap-1.5">
            <span className="text-[#6B7280]">Playing sound:</span>
            <span className="font-medium text-[#F3F4F6] max-w-[180px] truncate">
              {activeIndex + 1}. {activeStream.title}
            </span>
          </span>
        ) : (
          <span className="text-[#6B7280]">All streams muted</span>
        )}
        <span className="text-white/15" aria-hidden="true">·</span>
        <span className="hidden lg:inline text-[#6B7280]">Keys 1–{streams.length}</span>
      </div>
    </div>
  );
}
