import {
  ArrowLeftRight,
  Check,
  Columns2,
  LayoutGrid,
  Link2,
  Maximize2,
  MessageSquare,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type { LayoutMode } from '../types/watchParty';

interface TopBarProps {
  roomId: string;
  viewerCount: number;
  layout: LayoutMode;
  streamCount: number;
  maxStreams: number;
  chatOpen: boolean;
  autoSync: boolean;
  syncStatusText: string;
  copiedInvite: boolean;
  onLayoutChange: (layout: LayoutMode) => void;
  onAddStream: () => void;
  onSwapStreams: () => void;
  onToggleAutoSync: () => void;
  onCopyInvite: () => void;
  onToggleChat: () => void;
}

export function TopBar({
  roomId,
  viewerCount,
  layout,
  streamCount,
  maxStreams,
  chatOpen,
  autoSync,
  syncStatusText,
  copiedInvite,
  onLayoutChange,
  onAddStream,
  onSwapStreams,
  onToggleAutoSync,
  onCopyInvite,
  onToggleChat,
}: TopBarProps) {
  return (
    <header className="flex items-center justify-between gap-2 md:gap-4 h-12 px-3 bg-[#111318] border-b border-white/[0.08] shrink-0 overflow-x-auto">
      {/* Brand + quiet inline room context */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <span className="text-sm font-bold tracking-tight text-[#F3F4F6] whitespace-nowrap">
          DualCast
        </span>
        <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#9CA3AF] whitespace-nowrap">
          <span className="text-white/20" aria-hidden="true">/</span>
          <span className="font-mono-tabular text-[#D1D5DB] max-w-[110px] truncate">{roomId}</span>
          <span className="text-white/20" aria-hidden="true">·</span>
          <span className="font-mono-tabular">{viewerCount || 1} watching</span>
        </div>
      </div>

      {/* Layout & Stream Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div
          role="group"
          aria-label="Stream layout"
          className="hidden md:flex items-center gap-0.5 p-0.5 bg-[#0A0B0E] border border-white/[0.08] rounded-md"
        >
          <LayoutButton
            active={layout === 'split'}
            onClick={() => onLayoutChange('split')}
            label="Split"
            icon={<Columns2 className="w-3.5 h-3.5" />}
          />
          <LayoutButton
            active={layout === 'grid'}
            onClick={() => onLayoutChange('grid')}
            label="Grid"
            icon={<LayoutGrid className="w-3.5 h-3.5" />}
          />
          <LayoutButton
            active={layout === 'focus'}
            onClick={() => onLayoutChange('focus')}
            label="Focus"
            icon={<Maximize2 className="w-3.5 h-3.5" />}
          />
        </div>

        {streamCount >= 2 && (
          <button
            type="button"
            onClick={onSwapStreams}
            title="Swap left and right streams"
            aria-label="Swap streams"
            className="hidden sm:flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[#D1D5DB] bg-[#171A21] hover:bg-white/[0.10] border border-white/[0.08] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Swap</span>
          </button>
        )}

        <button
          type="button"
          onClick={onAddStream}
          disabled={streamCount >= maxStreams}
          title={
            streamCount >= maxStreams
              ? `Maximum ${maxStreams} streams reached`
              : 'Add YouTube or Kick stream'
          }
          className="flex items-center gap-1.5 h-8 px-2.5 text-xs font-semibold text-[#0A0B0E] bg-[#53FC18] hover:bg-[#6BFF36] disabled:opacity-45 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Add Stream</span>
          <span className="sm:hidden">Add</span>
        </button>
      </div>

      {/* Sync, Share & Chat Toggle */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleAutoSync}
          title={syncStatusText}
          aria-label={`Auto-sync is ${autoSync ? 'on' : 'off'}`}
          className={`hidden sm:flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            autoSync
              ? 'text-[#53FC18] bg-[#53FC18]/10 border-[#53FC18]/25 hover:bg-[#53FC18]/15'
              : 'text-[#9CA3AF] bg-[#171A21] border-white/[0.08] hover:text-[#F3F4F6]'
          }`}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{autoSync ? 'Auto-Sync' : 'Sync Off'}</span>
        </button>

        <button
          type="button"
          onClick={onCopyInvite}
          className="flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[#D1D5DB] bg-[#171A21] hover:bg-white/[0.10] border border-white/[0.08] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copiedInvite ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#53FC18]" />
              <span className="hidden sm:inline text-[#53FC18]">Copied</span>
            </>
          ) : (
            <>
              <Link2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Copy Invite</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleChat}
          aria-expanded={chatOpen}
          aria-label={chatOpen ? 'Hide chat' : 'Show chat'}
          className={`flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            chatOpen
              ? 'text-[#F3F4F6] bg-white/[0.10] border-white/[0.16]'
              : 'text-[#9CA3AF] bg-[#171A21] border-white/[0.08] hover:text-[#F3F4F6]'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{chatOpen ? 'Hide Chat' : 'Show Chat'}</span>
        </button>
      </div>
    </header>
  );
}

function LayoutButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center gap-1.5 h-7 px-2.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
        active
          ? 'bg-white/[0.14] text-[#F3F4F6]'
          : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
