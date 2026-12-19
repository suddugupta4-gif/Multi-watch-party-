import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crown,
  ListChecks,
  Pencil,
  Send,
  Users,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatTab,
  RoomUser,
  StreamItem,
} from '../types/watchParty';
import { buildKickChatUrl, buildYouTubeChatUrl } from '../utils/streamParser';
import { getCachedKickResolution, resolveKickChannelSlug } from '../utils/kickResolver';
import { buildLocalRoomRecap, type LocalRecapSummary } from '../utils/roomRecap';

interface ChatSidebarProps {
  roomId: string;
  activeTab: ChatTab;
  onTabChange: (tab: ChatTab) => void;
  streams: StreamItem[];
  users: RoomUser[];
  selfId: string | null;
  hostId: string | null;
  messages: ChatMessage[];
  onSendMessage: (text: string) => void;
  onSlashCommand: (command: string) => void;
  onRename: (name: string) => void;
  onClaimHost: () => void;
  onCloseMobile?: () => void;
}

export function ChatSidebar({
  roomId,
  activeTab,
  onTabChange,
  streams,
  users,
  selfId,
  hostId,
  messages,
  onSendMessage,
  onSlashCommand,
  onRename,
  onClaimHost,
  onCloseMobile,
}: ChatSidebarProps) {
  const [draft, setDraft] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [showUsersList, setShowUsersList] = useState(false);
  const [recap, setRecap] = useState<LocalRecapSummary | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);

  const kickStreams = useMemo(
    () => streams.filter((s) => s.platform === 'kick'),
    [streams]
  );
  const ytStreams = useMemo(
    () => streams.filter((s) => s.platform === 'youtube'),
    [streams]
  );

  const [selectedKickId, setSelectedKickId] = useState<string>('');
  const [selectedYtId, setSelectedYtId] = useState<string>('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (kickStreams.length > 0 && !kickStreams.some((s) => s.id === selectedKickId)) {
      setSelectedKickId(kickStreams[0].id);
    }
  }, [kickStreams, selectedKickId]);

  useEffect(() => {
    if (ytStreams.length > 0 && !ytStreams.some((s) => s.id === selectedYtId)) {
      setSelectedYtId(ytStreams[0].id);
    }
  }, [ytStreams, selectedYtId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const selfUser = users.find((u) => u.id === selfId) ?? null;
  const isHost = Boolean(selfId && hostId === selfId);

  const selectedKick =
    kickStreams.find((s) => s.id === selectedKickId) ?? kickStreams[0] ?? null;
  const selectedYt =
    ytStreams.find((s) => s.id === selectedYtId) ?? ytStreams[0] ?? null;

  const [resolvedKickChatSlug, setResolvedKickChatSlug] = useState<string>('');
  useEffect(() => {
    const channel = selectedKick?.channelId;
    if (!channel || activeTab !== 'kick') {
      if (!channel) setResolvedKickChatSlug('');
      return;
    }
    const cached = getCachedKickResolution(channel);
    if (cached) {
      setResolvedKickChatSlug(cached.slug);
      return;
    }
    setResolvedKickChatSlug(channel);
    const controller = new AbortController();
    resolveKickChannelSlug(channel, controller.signal).then((res) => {
      if (!controller.signal.aborted) {
        setResolvedKickChatSlug(res.slug);
      }
    });
    return () => controller.abort();
  }, [selectedKick?.channelId, activeTab]);

  const runtimeHost =
    typeof window !== 'undefined' && window.location.hostname
      ? window.location.hostname
      : 'localhost';

  const handleOpenRecap = () => {
    setRecap(buildLocalRoomRecap(streams, messages));
    setRecapOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('/')) {
      const cmd = trimmed.split(/\s+/)[0].toLowerCase();
      if (cmd === '/recap') {
        handleOpenRecap();
        setDraft('');
        return;
      }
      if (['/streams', '/mute', '/swap', '/help'].includes(cmd)) {
        onSlashCommand(cmd);
        setDraft('');
        return;
      }
    }

    onSendMessage(trimmed);
    setDraft('');
  };

  const handleNameSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (trimmed) {
      onRename(trimmed);
    }
    setEditingName(false);
  };

  return (
    <aside
      aria-label="Watch party chat sidebar"
      className="flex flex-col w-full md:w-[340px] lg:w-[360px] flex-1 md:flex-none min-h-[300px] md:min-h-0 md:h-full bg-[#111318] border-t md:border-t-0 md:border-l border-white/[0.08] shrink-0"
    >
      {/* Tab Bar */}
      <div className="flex items-center justify-between h-10 px-2 border-b border-white/[0.08] bg-[#14171E] shrink-0">
        <div role="tablist" aria-label="Chat tabs" className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'party'}
            onClick={() => onTabChange('party')}
            className={`px-2.5 h-7 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'party'
                ? 'bg-white/[0.10] text-[#F3F4F6]'
                : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
            }`}
          >
            Party Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'kick'}
            onClick={() => onTabChange('kick')}
            className={`px-2.5 h-7 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'kick'
                ? 'bg-[#53FC18]/15 text-[#53FC18]'
                : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
            }`}
          >
            Kick Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'youtube'}
            onClick={() => onTabChange('youtube')}
            className={`px-2.5 h-7 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'youtube'
                ? 'bg-[#FF2D3A]/15 text-[#FF6B74]'
                : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
            }`}
          >
            YouTube
          </button>
        </div>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Hide chat panel"
            className="flex md:hidden items-center justify-center w-7 h-7 text-[#9CA3AF] hover:text-[#F3F4F6] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Party Chat Tab */}
      {activeTab === 'party' && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Room Presence & Host Strip */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/[0.06] text-xs shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowUsersList((v) => !v)}
                className="flex items-center gap-1.5 text-[#9CA3AF] hover:text-[#F3F4F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                aria-expanded={showUsersList}
              >
                <Users className="w-3.5 h-3.5" />
                <span className="font-mono-tabular">{users.length || 1}</span>
              </button>
              <span className="text-white/20" aria-hidden="true">·</span>

              {editingName ? (
                <form onSubmit={handleNameSave} className="flex items-center gap-1 min-w-0">
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    maxLength={24}
                    aria-label="Display name"
                    autoFocus
                    className="w-24 px-1.5 py-0.5 text-xs bg-[#0A0B0E] border border-white/20 rounded text-[#F3F4F6] focus:outline-none focus:border-[#53FC18]"
                  />
                  <button
                    type="submit"
                    aria-label="Save name"
                    className="p-0.5 text-[#53FC18] hover:bg-white/[0.08] rounded cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(selfUser?.name ?? '');
                    setEditingName(true);
                  }}
                  title="Rename yourself"
                  className="flex items-center gap-1 text-[#F3F4F6] hover:text-[#53FC18] truncate transition-colors cursor-pointer"
                >
                  <span className="truncate">{selfUser?.name ?? 'Viewer'}</span>
                  <Pencil className="w-3 h-3 text-[#6B7280] shrink-0" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isHost ? (
                <span className="flex items-center gap-1 text-[11px] font-medium text-[#53FC18] whitespace-nowrap">
                  <Crown className="w-3 h-3" />
                  Host
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onClaimHost}
                  className="px-2 py-0.5 text-[11px] font-medium text-[#9CA3AF] hover:text-[#F3F4F6] border border-white/[0.12] hover:border-white/25 rounded transition-colors whitespace-nowrap cursor-pointer"
                >
                  Claim Host
                </button>
              )}

              <button
                type="button"
                onClick={handleOpenRecap}
                className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#F3F4F6] bg-white/[0.08] hover:bg-white/[0.14] rounded transition-colors whitespace-nowrap cursor-pointer"
                title="Instant local recap of room activity (unlimited, no API)"
              >
                <ListChecks className="w-3 h-3 text-[#53FC18]" />
                Recap
              </button>
            </div>
          </div>

          {/* Expandable Viewers List */}
          {showUsersList && (
            <div className="px-3 py-2 bg-[#0D0F13] border-b border-white/[0.06] shrink-0">
              <div className="text-[11px] text-[#6B7280] mb-1.5">Viewers in {roomId}</div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                {users.map((u) => (
                  <span key={u.id} className="flex items-center gap-1 text-[#D1D5DB]">
                    {u.isHost && <Crown className="w-3 h-3 text-[#53FC18]" />}
                    <span>{u.name}</span>
                    {u.id === selfId && <span className="text-[#6B7280]">(you)</span>}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Collapsible Instant Local Recap Drawer */}
          {recapOpen && recap && (
            <div className="px-3 py-2.5 bg-[#0F1319] border-b border-white/[0.08] shrink-0">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F3F4F6]">
                  <ListChecks className="w-3.5 h-3.5 text-[#53FC18]" />
                  <span>Room Recap</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRecapOpen(false)}
                  aria-label="Close room recap"
                  className="text-[#6B7280] hover:text-[#F3F4F6] p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-1.5 text-xs leading-relaxed">
                <p className="text-[#F3F4F6] font-medium">{recap.headline}</p>
                {recap.topChatters.length > 0 && (
                  <div className="text-[11px] text-[#9CA3AF]">
                    Top chatters: {recap.topChatters.join(' · ')}
                  </div>
                )}
                {recap.highlights.length > 0 && (
                  <ul className="space-y-1 text-[#9CA3AF] list-disc pl-4">
                    {recap.highlights.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
                {recap.streamBreakdown.length > 0 && (
                  <div className="pt-1 border-t border-white/[0.06] text-[11px] text-[#9CA3AF] space-y-0.5">
                    {recap.streamBreakdown.map((line, idx) => (
                      <div key={idx}>{line}</div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2 min-h-0">
            {messages.length === 0 && (
              <div className="py-6 text-center text-xs text-[#6B7280] leading-relaxed">
                Say hello to the room or try{' '}
                <span className="font-mono-tabular text-[#9CA3AF]">/recap</span>,{' '}
                <span className="font-mono-tabular text-[#9CA3AF]">/streams</span>, or{' '}
                <span className="font-mono-tabular text-[#9CA3AF]">/help</span>.
              </div>
            )}

            {messages.map((msg) => {
              const timeStr = formatTimestamp(msg.timestamp);

              if (msg.kind === 'system') {
                return (
                  <div
                    key={msg.id}
                    className="flex items-baseline gap-2 text-[11px] text-[#6B7280] leading-snug"
                  >
                    <span className="font-mono-tabular shrink-0">{timeStr}</span>
                    <span>{msg.text}</span>
                  </div>
                );
              }

              const isSelf = msg.senderId === selfId;
              return (
                <div key={msg.id} className="text-xs leading-relaxed break-words">
                  <span className="text-[10px] font-mono-tabular text-[#6B7280] mr-1.5">
                    {timeStr}
                  </span>
                  <span
                    className={`font-semibold mr-1.5 ${
                      isSelf ? 'text-[#53FC18]' : 'text-[#D1D5DB]'
                    }`}
                  >
                    {msg.senderName}
                  </span>
                  <span className="text-[#E5E7EB]">{msg.text}</span>
                </div>
              );
            })}

            <div ref={messagesEndRef} />
          </div>

          {/* Chat Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 border-t border-white/[0.08] bg-[#14171E] shrink-0"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Message room or /help"
                maxLength={500}
                aria-label="Chat message"
                className="flex-1 min-w-0 h-9 px-3 text-xs bg-[#0A0B0E] border border-white/[0.10] rounded-md text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:border-[#53FC18]/60"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="flex items-center justify-center w-9 h-9 bg-[#53FC18] text-[#0A0B0E] hover:bg-[#6BFF36] rounded-md transition-colors shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Kick Chat Tab */}
      {activeTab === 'kick' && (
        <div className="flex flex-col flex-1 min-h-0">
          {kickStreams.length > 1 && (
            <div className="flex items-center gap-2 px-3 py-2 border-b border-white/[0.06] shrink-0">
              <label htmlFor="kick-chat-select" className="text-[11px] text-[#9CA3AF] shrink-0">
                Channel
              </label>
              <select
                id="kick-chat-select"
                value={selectedKick?.id ?? ''}
                onChange={(e) => setSelectedKickId(e.target.value)}
                className="flex-1 h-7 px-2 text-xs bg-[#0A0B0E] border border-white/[0.12] rounded text-[#F3F4F6] focus:outline-none focus:border-[#53FC18]"
              >
                {kickStreams.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {selectedKick ? (
            <iframe
              key={resolvedKickChatSlug || selectedKick.channelId}
              title={`Kick chat for ${selectedKick.title}`}
              src={buildKickChatUrl(resolvedKickChatSlug || selectedKick.channelId)}
              className="flex-1 w-full border-0 bg-[#0A0B0E]"
            />
          ) : (
            <div className="flex-1 flex items-center justify-center p-6 text-center text-xs text-[#6B7280]">
              Add a Kick stream to view its live chat here.
            </div>
          )}
        </div>
      )}

      {/* YouTube Chat Tab */}
      {activeTab === 'youtube' && (
        <div className="flex flex-col flex-1 min-h-0">
          {ytStreams.length > 1 && (
            <div className="flex items-center gap-2 px-3 py-2 border-b border-white/[0.06] shrink-0">
              <label htmlFor="yt-chat-select" className="text-[11px] text-[#9CA3AF] shrink-0">
                Stream
              </label>
              <select
                id="yt-chat-select"
                value={selectedYt?.id ?? ''}
                onChange={(e) => setSelectedYtId(e.target.value)}
                className="flex-1 h-7 px-2 text-xs bg-[#0A0B0E] border border-white/[0.12] rounded text-[#F3F4F6] focus:outline-none focus:border-[#FF2D3A]"
              >
                {ytStreams.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="px-3 py-1.5 text-[11px] text-[#9CA3AF] bg-[#0E1015] border-b border-white/[0.06] shrink-0">
            Embedded for <span className="font-mono-tabular text-[#D1D5DB]">{runtimeHost}</span>.
            YouTube disables live chat on VODs, mobile web, or restricted streams.
          </div>

          {selectedYt ? (
            <iframe
              key={`${selectedYt.channelId}-${runtimeHost}`}
              title={`YouTube live chat for ${selectedYt.title}`}
              src={buildYouTubeChatUrl(selectedYt.channelId, runtimeHost)}
              className="flex-1 w-full border-0 bg-[#0A0B0E]"
            />
          ) : (
            <div className="flex-1 flex items-center justify-center p-6 text-center text-xs text-[#6B7280]">
              Add a YouTube live stream to embed its chat here.
            </div>
          )}
        </div>
      )}
    </aside>
  );
}

function formatTimestamp(ts: number): string {
  const date = new Date(ts);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}
