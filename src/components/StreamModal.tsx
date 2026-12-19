import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { StreamItem, StreamPlatform } from '../types/watchParty';
import { parseStreamInput } from '../utils/streamParser';

interface StreamModalProps {
  mode: 'add' | 'replace';
  targetStream?: StreamItem | null;
  onClose: () => void;
  onSubmit: (input: string, platformHint?: StreamPlatform) => Promise<{ ok: boolean; reason?: string }>;
}

const QUICK_PICKS: Array<{ label: string; platform: StreamPlatform; value: string }> = [
  { label: 'xQc', platform: 'kick', value: 'xqc' },
  { label: 'Trainwreckstv', platform: 'kick', value: 'trainwreckstv' },
  { label: 'Big Buck Bunny 4K', platform: 'youtube', value: 'aqz-KE-bpKQ' },
  { label: 'Sintel 4K', platform: 'youtube', value: 'eRsGyueVLvQ' },
];

export function StreamModal({ mode, targetStream, onClose, onSubmit }: StreamModalProps) {
  const [input, setInput] = useState(
    mode === 'replace' && targetStream ? targetStream.channelId : ''
  );
  const [platformHint, setPlatformHint] = useState<StreamPlatform | undefined>(
    mode === 'replace' ? targetStream?.platform : undefined
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const preview = useMemo(
    () => parseStreamInput(input, platformHint),
    [input, platformHint]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!input.trim()) {
      setError('Enter a YouTube URL/video ID or Kick URL/username.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSubmit(input.trim(), platformHint);
      if (!res.ok) {
        setError(res.reason || 'Could not load that stream.');
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stream-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#14171E] border border-white/[0.12] rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
          <h2 id="stream-modal-title" className="text-sm font-semibold text-[#F3F4F6]">
            {mode === 'add' ? 'Add Stream to Watch Party' : `Replace ${targetStream?.title ?? 'Stream'}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-[#9CA3AF] hover:text-[#F3F4F6] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="stream-url-input" className="block text-xs font-medium text-[#D1D5DB]">
              YouTube URL / Video ID or Kick URL / Username
            </label>
            <input
              id="stream-url-input"
              type="text"
              autoFocus
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setError(null);
              }}
              placeholder="e.g. https://kick.com/xqc, mr-beast, or youtu.be/aqz-KE-bpKQ"
              className="w-full h-10 px-3 text-sm bg-[#0A0B0E] border border-white/[0.14] rounded-md text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-[#53FC18]"
            />
          </div>

          {/* Optional Platform Selector for bare IDs */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9CA3AF]">Platform detection</span>
            <div className="flex items-center gap-1 p-0.5 bg-[#0A0B0E] border border-white/[0.08] rounded-md">
              <button
                type="button"
                onClick={() => setPlatformHint(undefined)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                  platformHint === undefined
                    ? 'bg-white/[0.12] text-[#F3F4F6]'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                Auto
              </button>
              <button
                type="button"
                onClick={() => setPlatformHint('kick')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                  platformHint === 'kick'
                    ? 'bg-[#53FC18]/20 text-[#53FC18]'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                Kick
              </button>
              <button
                type="button"
                onClick={() => setPlatformHint('youtube')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                  platformHint === 'youtube'
                    ? 'bg-[#FF2D3A]/20 text-[#FF6B74]'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                YouTube
              </button>
            </div>
          </div>

          {/* Live Detection Feedback */}
          {preview && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-[#0A0B0E] border border-white/[0.08] rounded-md">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`font-semibold tracking-wider text-[10px] shrink-0 ${
                    preview.platform === 'kick' ? 'text-[#53FC18]' : 'text-[#FF2D3A]'
                  }`}
                >
                  {preview.platform === 'kick' ? 'KICK' : 'YOUTUBE'}
                </span>
                <span className="text-white/20 shrink-0" aria-hidden="true">·</span>
                <span className="font-mono-tabular text-[#E5E7EB] truncate">{preview.channelId}</span>
              </div>
              {platformHint === undefined &&
                !input.toLowerCase().includes('youtube') &&
                !input.toLowerCase().includes('youtu.be') &&
                !input.toLowerCase().includes('kick.') && (
                  <button
                    type="button"
                    onClick={() =>
                      setPlatformHint(preview.platform === 'youtube' ? 'kick' : 'youtube')
                    }
                    className="text-[11px] font-medium text-[#9CA3AF] hover:text-[#F3F4F6] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Use {preview.platform === 'youtube' ? 'Kick' : 'YouTube'}
                  </button>
                )}
            </div>
          )}

          {/* Quick Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] text-[#6B7280]">Quick picks</div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PICKS.map((pick) => (
                <button
                  key={`${pick.platform}-${pick.value}`}
                  type="button"
                  onClick={() => {
                    setInput(pick.value);
                    setPlatformHint(pick.platform);
                    setError(null);
                  }}
                  className="px-2.5 py-1 text-xs bg-[#0A0B0E] hover:bg-white/[0.08] border border-white/[0.08] rounded text-[#D1D5DB] transition-colors cursor-pointer"
                >
                  <span
                    className={`mr-1.5 text-[10px] font-semibold ${
                      pick.platform === 'kick' ? 'text-[#53FC18]' : 'text-[#FF2D3A]'
                    }`}
                  >
                    {pick.platform === 'kick' ? 'K' : 'YT'}
                  </span>
                  {pick.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#FF6B74]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-[#9CA3AF] hover:text-[#F3F4F6] rounded-md transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-[#0A0B0E] bg-[#53FC18] hover:bg-[#6BFF36] disabled:opacity-50 rounded-md transition-colors cursor-pointer"
            >
              {mode === 'add' ? 'Add Stream' : 'Update Stream'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
