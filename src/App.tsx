import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createRealtimeClient,
  type RealtimeClient,
} from './utils/realtimeClient';
import {
  MAX_STREAMS,
  type ChatMessage,
  type ChatTab,
  type LayoutMode,
  type PlaybackState,
  type RoomState,
  type RoomUser,
  type StreamItem,
  type StreamPlatform,
} from './types/watchParty';
import {
  addStreamToList,
  removeStreamFromList,
  replaceStreamInList,
  resolveActiveAudioStream,
  swapStreamsInList,
  toggleKickSourceInList,
  toggleSoloAudio,
} from './utils/roomState';
import {
  buildShareableRoomUrl,
  createStreamId,
  parseRoomQueryParams,
  parseStreamInput,
  sanitizeUserName,
} from './utils/streamParser';
import { resolveKickChannelSlug } from './utils/kickResolver';
import { TopBar } from './components/TopBar';
import { AudioSelectorBar } from './components/AudioSelectorBar';
import { StreamsStage } from './components/StreamsStage';
import { ChatSidebar } from './components/ChatSidebar';
import { StreamModal } from './components/StreamModal';

const USERNAME_STORAGE_KEY = 'dualcast_username';

function getInitialUserName(): string {
  try {
    const saved = localStorage.getItem(USERNAME_STORAGE_KEY);
    if (saved) return sanitizeUserName(saved);
  } catch {
    // Ignore storage access errors in restricted iframes
  }
  const suffix = Math.floor(100 + Math.random() * 900);
  return `Viewer${suffix}`;
}

export default function App() {
  const initialHydration = useMemo(
    () => parseRoomQueryParams(typeof window !== 'undefined' ? window.location.search : ''),
    []
  );

  const [roomId] = useState(initialHydration.roomId);
  const [streams, setStreams] = useState<StreamItem[]>(initialHydration.streams);
  const [layout, setLayout] = useState<LayoutMode>(initialHydration.layout);
  const [focusedStreamId, setFocusedStreamId] = useState<string | null>(
    initialHydration.streams[0]?.id ?? null
  );
  // Local solo audio focus: only one stream plays sound at a time (defaults to stream 1)
  const [activeAudioStreamId, setActiveAudioStreamId] = useState<string | null>(
    initialHydration.streams[0]?.id ?? null
  );
  const [users, setUsers] = useState<RoomUser[]>([]);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [hostId, setHostId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [remotePlaybackByStream, setRemotePlaybackByStream] = useState<
    Record<string, PlaybackState>
  >({});

  const [chatOpen, setChatOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<ChatTab>('party');
  const [autoSync, setAutoSync] = useState(true);
  const [syncStatusText, setSyncStatusText] = useState('Auto-sync active (YouTube host heartbeat)');
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [modalState, setModalState] = useState<
    { mode: 'add'; targetStream: null } | { mode: 'replace'; targetStream: StreamItem } | null
  >(null);

  const [toast, setToast] = useState<string | null>(null);

  const socketRef = useRef<RealtimeClient | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const isHost = Boolean(selfId && hostId === selfId);

  // Connect to watch party realtime backend (Socket.io on Node.js, Durable Object WS on Cloudflare)
  useEffect(() => {
    const socket = createRealtimeClient(initialHydration.roomId);
    socketRef.current = socket;

    const join = () => {
      socket.emit('room:join', {
        roomId: initialHydration.roomId,
        userName: getInitialUserName(),
        initialStreams: initialHydration.streams,
        initialLayout: initialHydration.layout,
      });
    };

    socket.on('connect', join);

    socket.on('room:state', (raw) => {
      const payload = raw as { room: RoomState; selfId: string };
      setSelfId(payload.selfId);
      setHostId(payload.room.hostId);
      setUsers(payload.room.users);
      setStreams(payload.room.streams);
      setLayout(payload.room.layout);
      setFocusedStreamId(payload.room.focusedStreamId);
      setMessages(payload.room.messages);
      if (payload.room.playback) {
        setRemotePlaybackByStream(payload.room.playback);
      }
    });

    socket.on('room:presence', (raw) => {
      const payload = raw as { users: RoomUser[]; hostId: string | null };
      setUsers(payload.users);
      setHostId(payload.hostId);
    });

    socket.on('room:streams', (raw) => {
      const payload = raw as {
        streams: StreamItem[];
        focusedStreamId: string | null;
        layout: LayoutMode;
      };
      setStreams(payload.streams);
      setFocusedStreamId(payload.focusedStreamId);
      setLayout(payload.layout);
    });

    socket.on('chat:message', (raw) => {
      const msg = raw as ChatMessage;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev.slice(-199), msg];
      });
    });

    socket.on('player:sync', (raw) => {
      const playback = raw as PlaybackState;
      setRemotePlaybackByStream((prev) => ({
        ...prev,
        [playback.streamId]: { ...playback },
      }));
    });

    socket.on('player:heartbeat', (raw) => {
      const playback = raw as PlaybackState;
      setRemotePlaybackByStream((prev) => ({
        ...prev,
        [playback.streamId]: { ...playback },
      }));
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [initialHydration]);

  // Keep activeAudioStreamId valid if the selected stream is removed by any viewer
  useEffect(() => {
    setActiveAudioStreamId((prev) => resolveActiveAudioStream(streams, prev));
  }, [streams]);

  const handleSelectAudio = useCallback(
    (streamId: string) => {
      const next = toggleSoloAudio(streams, activeAudioStreamId, streamId);
      setActiveAudioStreamId(next);
      if (next) {
        const idx = streams.findIndex((s) => s.id === next);
        const target = streams[idx];
        if (target) {
          showToast(`Audio: ${idx + 1}. ${target.title}`);
        }
      } else {
        showToast('All streams muted');
      }
    },
    [streams, activeAudioStreamId, showToast]
  );

  const handleMuteAll = useCallback(() => {
    setActiveAudioStreamId(null);
    showToast('All streams muted');
  }, [showToast]);

  // Keyboard shortcuts 1–6 to switch active stream audio when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const num = Number(e.key);
      if (Number.isInteger(num) && num >= 1 && num <= streams.length) {
        const stream = streams[num - 1];
        if (stream) {
          handleSelectAudio(stream.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [streams, handleSelectAudio]);

  // Keep shareable URL query params synced with current room state (without page reload)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const shareUrl = buildShareableRoomUrl(window.location.origin, roomId, streams, layout);
    window.history.replaceState(null, '', shareUrl);
  }, [roomId, streams, layout]);

  const handleLayoutChange = useCallback((nextLayout: LayoutMode) => {
    setLayout(nextLayout);
    if (nextLayout === 'focus' && !focusedStreamId && streams[0]) {
      setFocusedStreamId(streams[0].id);
    }
    socketRef.current?.emit('layout:update', {
      layout: nextLayout,
      focusedStreamId: nextLayout === 'focus' ? (focusedStreamId ?? streams[0]?.id ?? null) : focusedStreamId,
    });
  }, [focusedStreamId, streams]);

  const handleFocusStream = useCallback((streamId: string) => {
    if (layout === 'focus' && focusedStreamId === streamId) {
      setLayout('split');
      socketRef.current?.emit('layout:update', { layout: 'split', focusedStreamId: streamId });
    } else {
      setFocusedStreamId(streamId);
      setLayout('focus');
      socketRef.current?.emit('layout:update', { layout: 'focus', focusedStreamId: streamId });
    }
  }, [layout, focusedStreamId]);

  const handleSwapWithPrimary = useCallback((index: number) => {
    const targetIdx = index === 0 ? 1 : index;
    setStreams((prev) => swapStreamsInList(prev, 0, targetIdx));
    socketRef.current?.emit('stream:swap', { indexA: 0, indexB: targetIdx });
  }, []);

  const handleToggleKickSource = useCallback((streamId: string) => {
    setStreams((prev) => toggleKickSourceInList(prev, streamId));
    socketRef.current?.emit('stream:toggleKickSource', { streamId });
  }, []);

  const handleRemoveStream = useCallback((streamId: string) => {
    setStreams((prev) => {
      const next = removeStreamFromList(prev, streamId, focusedStreamId);
      setFocusedStreamId(next.focusedStreamId);
      return next.streams;
    });
    socketRef.current?.emit('stream:remove', { streamId });
  }, [focusedStreamId]);

  const handleModalSubmit = useCallback(
    async (input: string, platformHint?: StreamPlatform): Promise<{ ok: boolean; reason?: string }> => {
      const socket = socketRef.current;
      let submitInput = input;
      let submitHint = platformHint;

      const parsed = parseStreamInput(input, platformHint);
      if (!parsed) {
        return { ok: false, reason: 'Paste a valid YouTube URL/ID or Kick URL/username.' };
      }

      if (parsed.platform === 'kick') {
        const resolved = await resolveKickChannelSlug(parsed.channelId);
        if (!resolved.found) {
          return {
            ok: false,
            reason: `Kick channel "${parsed.channelId}" wasn't found. Copy the exact URL slug from kick.com (underscores are often hyphens).`,
          };
        }
        submitInput = resolved.slug;
        submitHint = 'kick';
        if (resolved.correctedFrom) {
          showToast(`Resolved Kick slug "${resolved.correctedFrom}" → "${resolved.slug}".`);
        }
      }

      const finalParsed = parseStreamInput(submitInput, submitHint) ?? parsed;

      if (modalState?.mode === 'replace' && modalState.targetStream) {
        const targetId = modalState.targetStream.id;
        if (socket && socket.isConnected()) {
          return new Promise((resolve) => {
            socket.emit(
              'stream:replace',
              { streamId: targetId, input: submitInput, platformHint: submitHint },
              (res) => {
                resolve((res as { ok: boolean; reason?: string }) ?? { ok: true });
              }
            );
          });
        }
        setStreams((prev) => replaceStreamInList(prev, targetId, finalParsed));
        return { ok: true };
      }

      // Add mode
      if (socket && socket.isConnected()) {
        return new Promise((resolve) => {
          socket.emit(
            'stream:add',
            { input: submitInput, platformHint: submitHint },
            (res) => {
              resolve((res as { ok: boolean; reason?: string }) ?? { ok: true });
            }
          );
        });
      }

      const added = addStreamToList(streams, {
        id: createStreamId(finalParsed.platform, finalParsed.channelId),
        platform: finalParsed.platform,
        channelId: finalParsed.channelId,
        title: finalParsed.title,
        kickSource: finalParsed.platform === 'kick' ? 'official' : undefined,
      });
      if (!added.added) return { ok: false, reason: added.reason };
      setStreams(added.streams);
      return { ok: true };
    },
    [modalState, streams, showToast]
  );

  const handleSendMessage = useCallback((text: string) => {
    socketRef.current?.emit('chat:send', { text });
  }, []);

  const handleRename = useCallback((name: string) => {
    const clean = sanitizeUserName(name);
    try {
      localStorage.setItem(USERNAME_STORAGE_KEY, clean);
    } catch {
      // Ignore storage access errors
    }
    socketRef.current?.emit('user:rename', { name: clean });
  }, []);

  const handleClaimHost = useCallback(() => {
    socketRef.current?.emit('room:claimHost');
  }, []);

  const handleEmitSync = useCallback((payload: Omit<PlaybackState, 'updatedAt'>) => {
    socketRef.current?.emit('player:sync', payload);
  }, []);

  const handleEmitHeartbeat = useCallback((payload: Omit<PlaybackState, 'updatedAt'>) => {
    socketRef.current?.emit('player:heartbeat', payload);
  }, []);

  const handleSlashCommand = useCallback(
    (cmd: string) => {
      const appendLocalSystem = (text: string) => {
        setMessages((prev) => [
          ...prev.slice(-199),
          {
            id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            kind: 'system',
            senderName: 'System',
            text,
            timestamp: Date.now(),
          },
        ]);
      };

      switch (cmd) {
        case '/streams': {
          const list = streams
            .map((s, i) => `${i + 1}. ${s.platform === 'kick' ? 'Kick' : 'YouTube'} · ${s.title}`)
            .join(' | ');
          appendLocalSystem(`Active streams (${streams.length}/${MAX_STREAMS}): ${list}`);
          return;
        }
        case '/mute': {
          handleMuteAll();
          appendLocalSystem('All streams muted.');
          return;
        }
        case '/swap': {
          handleSwapWithPrimary(0);
          appendLocalSystem('Swapped primary streams.');
          return;
        }
        case '/help': {
          appendLocalSystem(
            'Commands: /recap (room summary), /streams (list active), /mute (mute all), /swap (swap left/right). Keys 1–6 switch solo audio.'
          );
          return;
        }
      }
    },
    [streams, handleMuteAll, handleSwapWithPrimary]
  );

  const handleCopyInvite = useCallback(async () => {
    const shareUrl = buildShareableRoomUrl(window.location.origin, roomId, streams, layout);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedInvite(true);
      showToast('Invite link copied to clipboard.');
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // Fallback for restricted clipboard contexts
      const input = document.createElement('textarea');
      input.value = shareUrl;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      try {
        document.execCommand('copy');
        setCopiedInvite(true);
        showToast('Invite link copied.');
        window.setTimeout(() => setCopiedInvite(false), 1800);
      } catch {
        showToast('Share the current address bar URL to invite friends.');
      } finally {
        document.body.removeChild(input);
      }
    }
  }, [roomId, streams, layout, showToast]);

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#0A0B0E] text-[#F3F4F6]">
      <TopBar
        roomId={roomId}
        viewerCount={users.length}
        layout={layout}
        streamCount={streams.length}
        maxStreams={MAX_STREAMS}
        chatOpen={chatOpen}
        autoSync={autoSync}
        syncStatusText={syncStatusText}
        copiedInvite={copiedInvite}
        onLayoutChange={handleLayoutChange}
        onAddStream={() => setModalState({ mode: 'add', targetStream: null })}
        onSwapStreams={() => handleSwapWithPrimary(0)}
        onToggleAutoSync={() => {
          setAutoSync((prev) => {
            const next = !prev;
            setSyncStatusText(next ? 'Auto-sync active (YouTube host heartbeat)' : 'Auto-sync paused');
            return next;
          });
        }}
        onCopyInvite={handleCopyInvite}
        onToggleChat={() => setChatOpen((prev) => !prev)}
      />

      {/* Single-stream numbered audio selector bar (1, 2, 3, 4...) */}
      <AudioSelectorBar
        streams={streams}
        activeAudioStreamId={activeAudioStreamId}
        onSelectAudio={handleSelectAudio}
        onMuteAll={handleMuteAll}
      />

      {/* Main Workspace: Persistent Streams Stage + Collapsible Sidebar */}
      <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-y-auto md:overflow-hidden">
        <div className="flex flex-col shrink-0 md:shrink md:flex-1 min-w-0 md:min-h-0 bg-[#08090C]">
          <StreamsStage
            streams={streams}
            layout={layout}
            focusedStreamId={focusedStreamId}
            activeAudioStreamId={activeAudioStreamId}
            isHost={isHost}
            autoSync={autoSync}
            remotePlaybackByStream={remotePlaybackByStream}
            onSelectAudio={handleSelectAudio}
            onFocus={handleFocusStream}
            onSwapWithPrimary={handleSwapWithPrimary}
            onToggleKickSource={handleToggleKickSource}
            onReplace={(stream) => setModalState({ mode: 'replace', targetStream: stream })}
            onRemove={handleRemoveStream}
            onEmitSync={handleEmitSync}
            onEmitHeartbeat={handleEmitHeartbeat}
            onSyncEvent={(note) => {
              setSyncStatusText(note);
              showToast(note);
            }}
          />

          {/* Compact Desktop Room Lineup Strip */}
          <div className="hidden md:flex items-center justify-between gap-4 h-10 px-3 border-t border-white/[0.06] bg-[#0D0F14] text-xs shrink-0">
            <div className="flex items-center gap-3 min-w-0 overflow-x-auto">
              <span className="text-[#6B7280] shrink-0">
                {streams.length}/{MAX_STREAMS} streams
              </span>
              <span className="text-white/15 shrink-0" aria-hidden="true">·</span>
              {streams.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleFocusStream(s.id)}
                  className="flex items-center gap-1.5 text-[#D1D5DB] hover:text-[#F3F4F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span
                    className={`text-[10px] font-semibold ${
                      s.platform === 'kick' ? 'text-[#53FC18]' : 'text-[#FF2D3A]'
                    }`}
                  >
                    {s.platform === 'kick' ? 'K' : 'YT'}
                  </span>
                  <span className="max-w-[140px] truncate">{s.title}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[#6B7280] whitespace-nowrap shrink-0">
              <span>{isHost ? 'You are host' : 'Synced to host'}</span>
              <span className="text-white/15" aria-hidden="true">·</span>
              <span>Keys 1–{streams.length} for audio</span>
            </div>
          </div>
        </div>

        {chatOpen && (
          <ChatSidebar
            roomId={roomId}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            streams={streams}
            users={users}
            selfId={selfId}
            hostId={hostId}
            messages={messages}
            onSendMessage={handleSendMessage}
            onSlashCommand={handleSlashCommand}
            onRename={handleRename}
            onClaimHost={handleClaimHost}
            onCloseMobile={() => setChatOpen(false)}
          />
        )}
      </div>

      {/* Add / Replace Stream Modal */}
      {modalState && (
        <StreamModal
          mode={modalState.mode}
          targetStream={modalState.targetStream}
          onClose={() => setModalState(null)}
          onSubmit={handleModalSubmit}
        />
      )}

      {/* Subtle transient feedback toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 text-xs font-medium text-[#F3F4F6] bg-[#171A21] border border-white/[0.14] rounded-md shadow-xl pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
