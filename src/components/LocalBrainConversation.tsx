/**
 * Local Brain Conversation Component — Phase 2
 * Embeddable multi-turn chat interface with:
 * - Session selector & session management (IndexedDB)
 * - Honest local brain status telemetry
 * - Live token streaming with stop-generation control
 * - Direct voice output & microphone input triggers
 * - No cloud API fallback
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ConversationMessage,
  ConversationSession,
  LocalAIStatus,
  RetrievalMatch,
} from '../types';
import { conversationManager } from '../modules/conversation';
import { localAIManager } from '../modules/localAIManager';
import { voiceEngine } from '../modules/voiceEngine';
import { indexedDBManager } from '../modules/indexedDB';
import {
  pinContainerToBottom,
  resolveAutoScrollOnUserScroll,
  shouldPinToBottom,
} from '../utils/chatScroll';
import {
  Send,
  Square,
  Plus,
  Trash2,
  Volume2,
  RotateCcw,
  Cpu,
  AlertTriangle,
  RefreshCw,
  Mic,
  Radio,
  Zap,
  Info,
  ArrowDown,
} from 'lucide-react';

interface LocalBrainConversationProps {
  onToggleVoiceMic?: () => void;
  isListeningMic?: boolean;
  compactMode?: boolean;
}

interface MessageBubbleProps {
  role: ConversationMessage['role'];
  content: string;
  timestamp: number;
  model?: string;
  isStreaming: boolean;
  latencyMs?: number;
  routingReason?: string;
  sources?: RetrievalMatch[];
  fallbackModelName: string;
  onSpeak: (text: string) => void;
}

const MessageBubble: React.FC<MessageBubbleProps> = React.memo(({
  role,
  content,
  timestamp,
  model,
  isStreaming,
  latencyMs,
  routingReason,
  sources,
  fallbackModelName,
  onSpeak,
}) => {
  const isUser = role === 'user';
  const timeLabel = new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div className={`flex flex-col [contain:layout_style] [overflow-anchor:none] ${isUser ? 'items-end' : 'items-start'}`}>
      <div
        className={`max-w-[92%] sm:max-w-[82%] rounded-2xl p-4 text-xs leading-relaxed space-y-1.5 break-words ${
          isUser
            ? 'bg-cyan-500/10 text-cyan-50 border border-cyan-500/30 rounded-tr-sm'
            : 'bg-slate-950/90 text-slate-200 border border-slate-800 rounded-tl-sm'
        }`}
      >
        <div className="flex items-center justify-between gap-4 text-[10px] font-mono text-slate-400 pb-1 border-b border-slate-800/60">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={isUser ? 'text-cyan-400 font-bold truncate' : 'text-purple-400 font-bold truncate'}>
              {isUser ? 'USER' : `NEXUS AI · ${model || fallbackModelName}`}
            </span>
            <span>·</span>
            <span className="shrink-0">{timeLabel}</span>
          </div>

          {!isUser && content && (
            <div className="flex items-center gap-2 shrink-0">
              {latencyMs ? <span className="text-slate-500">{latencyMs}ms</span> : null}
              <button
                type="button"
                onClick={() => onSpeak(content)}
                className="text-slate-400 hover:text-cyan-300 transition-colors flex items-center gap-1"
                title="Read aloud with selected voice"
              >
                <Volume2 className="w-3 h-3 text-cyan-400" />
                <span>Speak</span>
              </button>
            </div>
          )}
        </div>

        <div className="whitespace-pre-wrap font-sans text-slate-200 leading-relaxed min-h-[1.25rem]">
          {content}
          {isStreaming && (
            <span
              aria-hidden="true"
              className="inline-block w-1.5 h-[1em] bg-cyan-400 ml-0.5 align-[-0.125em] motion-safe:animate-pulse"
            />
          )}
        </div>

        {!isUser && (sources?.length || routingReason) && (
          <div className="pt-2 mt-2 border-t border-slate-800/70 text-[10px] text-slate-400 space-y-1">
            {routingReason && (
              <div className="font-mono text-slate-500 truncate" title={routingReason}>
                Route: {routingReason}
              </div>
            )}
            {sources && sources.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-400">
                <span className="text-cyan-400 font-medium">Local Sources:</span>
                {sources.map((src, idx) => (
                  <span key={src.id}>
                    {idx > 0 && <span className="mr-2 text-slate-600">·</span>}
                    <span className={src.provenance === 'user_provided' ? 'text-emerald-400' : 'text-amber-300'}>
                      [{src.provenance === 'user_provided' ? 'User' : 'AI'}]
                    </span>{' '}
                    {src.sourceLabel}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

MessageBubble.displayName = 'MessageBubble';

export const LocalBrainConversation: React.FC<LocalBrainConversationProps> = ({
  onToggleVoiceMic,
  isListeningMic = false,
  compactMode = false,
}) => {
  const [sessions, setSessions] = useState<ConversationSession[]>([]);
  const [activeSession, setActiveSession] = useState<ConversationSession | null>(conversationManager.getActiveSession());
  const [messages, setMessages] = useState<ConversationMessage[]>(conversationManager.getMessages());
  const [inputPrompt, setInputPrompt] = useState('');
  const [isStreaming, setIsStreaming] = useState(conversationManager.getIsStreaming());
  const [streamingText, setStreamingText] = useState(conversationManager.getStreamingText());
  const [aiStatus, setAiStatus] = useState<LocalAIStatus>(localAIManager.getStatus());
  const [isSpeaking, setIsSpeaking] = useState(voiceEngine.isSpeakingNow());
  const [isProbing, setIsProbing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);
  const shouldAutoScrollRef = useRef<boolean>(true);
  const isProgrammaticScrollRef = useRef<boolean>(false);
  const pinRafRef = useRef<number | null>(null);
  const prevSessionIdRef = useRef<string | null>(activeSession?.id || null);
  const prevMessageCountRef = useRef<number>(messages.length);

  // Schedule container-only bottom pinning without scrolling ancestor window/page
  const schedulePinToBottom = useCallback(() => {
    if (pinRafRef.current !== null) {
      cancelAnimationFrame(pinRafRef.current);
    }
    pinRafRef.current = requestAnimationFrame(() => {
      pinRafRef.current = null;
      const container = scrollContainerRef.current;
      if (!container) return;
      isProgrammaticScrollRef.current = true;
      pinContainerToBottom(container);
      requestAnimationFrame(() => {
        isProgrammaticScrollRef.current = false;
      });
    });
  }, []);

  useEffect(() => {
    return () => {
      if (pinRafRef.current !== null) {
        cancelAnimationFrame(pinRafRef.current);
      }
    };
  }, []);

  // Sync with conversationManager and localAIManager
  useEffect(() => {
    const refreshSessions = async () => {
      const allSessions = await indexedDBManager.getSessions();
      setSessions(allSessions);
      setActiveSession(conversationManager.getActiveSession());
      setMessages(conversationManager.getMessages());
      setIsStreaming(conversationManager.getIsStreaming());
      setStreamingText(conversationManager.getStreamingText());
    };

    refreshSessions();

    const unsubConv = conversationManager.subscribe(() => {
      setActiveSession(conversationManager.getActiveSession());
      setMessages(conversationManager.getMessages());
      setIsStreaming(conversationManager.getIsStreaming());
      setStreamingText(conversationManager.getStreamingText());
    });

    const unsubAI = localAIManager.subscribe(st => {
      setAiStatus(st);
    });

    const unsubVoice = voiceEngine.subscribeState(st => {
      setIsSpeaking(st === 'speaking');
    });

    return () => {
      unsubConv();
      unsubAI();
      unsubVoice();
    };
  }, []);

  // Track user scroll position inside the chat box only
  const handleScrollContainer = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container || isProgrammaticScrollRef.current) {
      return;
    }

    const nextAutoScroll = resolveAutoScrollOnUserScroll({
      scrollTop: container.scrollTop,
      scrollHeight: container.scrollHeight,
      clientHeight: container.clientHeight,
    });

    shouldAutoScrollRef.current = nextAutoScroll;
    setShowJumpToLatest(!nextAutoScroll && (messages.length > 0 || isStreaming));
  }, [messages.length, isStreaming]);

  // Auto-pin strictly within the chat container when already near bottom
  useEffect(() => {
    const sessionChanged = (activeSession?.id || null) !== prevSessionIdRef.current;
    const messageAdded = messages.length > prevMessageCountRef.current;

    prevSessionIdRef.current = activeSession?.id || null;
    prevMessageCountRef.current = messages.length;

    if (sessionChanged) {
      shouldAutoScrollRef.current = true;
      setShowJumpToLatest(false);
      schedulePinToBottom();
      return;
    }

    if (
      shouldPinToBottom({
        shouldAutoScroll: shouldAutoScrollRef.current,
        isStreaming,
        hasNewContent: messageAdded || Boolean(streamingText),
      })
    ) {
      schedulePinToBottom();
    }
  }, [activeSession?.id, messages.length, streamingText, isStreaming, schedulePinToBottom]);

  const handleJumpToLatest = useCallback(() => {
    shouldAutoScrollRef.current = true;
    setShowJumpToLatest(false);
    schedulePinToBottom();
  }, [schedulePinToBottom]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const textToSend = inputPrompt.trim();
    if (!textToSend || isStreaming) return;

    setErrorMessage(null);
    setInputPrompt('');
    shouldAutoScrollRef.current = true;
    setShowJumpToLatest(false);

    try {
      await conversationManager.sendMessage(textToSend, {
        speakResponse: false,
      });
      const allSessions = await indexedDBManager.getSessions();
      setSessions(allSessions);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      composerInputRef.current?.focus({ preventScroll: true });
    }
  };

  const handleCreateNewSession = async () => {
    setErrorMessage(null);
    shouldAutoScrollRef.current = true;
    setShowJumpToLatest(false);
    await conversationManager.createNewSession();
    const allSessions = await indexedDBManager.getSessions();
    setSessions(allSessions);
  };

  const handleDeleteCurrentSession = async () => {
    if (!activeSession) return;
    if (window.confirm(`Delete conversation "${activeSession.title}"? This cannot be undone.`)) {
      await conversationManager.deleteSession(activeSession.id);
      const allSessions = await indexedDBManager.getSessions();
      setSessions(allSessions);
    }
  };

  const handleClearMessages = async () => {
    if (window.confirm('Clear all messages in this conversation session?')) {
      shouldAutoScrollRef.current = true;
      setShowJumpToLatest(false);
      await conversationManager.clearActiveSessionMessages();
    }
  };

  const handleStopGeneration = () => {
    conversationManager.stopGeneration();
    composerInputRef.current?.focus({ preventScroll: true });
  };

  const handleSpeakMessage = useCallback(
    (text: string) => {
      if (isSpeaking) {
        voiceEngine.stopSpeaking();
      } else {
        voiceEngine.speak(text);
      }
    },
    [isSpeaking]
  );

  const handleProbeRuntime = async () => {
    setIsProbing(true);
    setErrorMessage(null);
    await localAIManager.probeRuntime();
    setIsProbing(false);
  };

  const handleModelChange = (modelName: string) => {
    localAIManager.setModel(modelName);
  };

  return (
    <div
      className={`rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col min-h-0 overflow-hidden holo-border [contain:layout_style] ${
        compactMode ? 'h-[min(500px,68dvh)]' : 'h-[min(640px,74dvh)]'
      }`}
    >
      {/* Session Header & Model Selector */}
      <div className="shrink-0 p-4 border-b border-slate-800 bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Session Selector */}
        <div className="flex items-center gap-2 min-w-0">
          <select
            value={activeSession?.id || ''}
            onChange={e => conversationManager.selectSession(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-900 text-slate-200 border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500 font-sans max-w-[200px] min-w-0 truncate"
          >
            {sessions.map(s => (
              <option key={s.id} value={s.id}>
                {s.title} ({s.messageCount} msgs)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCreateNewSession}
            className="p-1.5 text-slate-300 hover:text-white bg-slate-850 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors shrink-0"
            title="Create new conversation session"
          >
            <Plus className="w-4 h-4 text-cyan-400" />
          </button>

          <button
            type="button"
            onClick={handleDeleteCurrentSession}
            disabled={sessions.length <= 1}
            className="p-1.5 text-slate-400 hover:text-red-400 disabled:opacity-40 bg-slate-850 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors shrink-0"
            title="Delete active session"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleClearMessages}
            disabled={messages.length === 0}
            className="p-1.5 text-slate-400 hover:text-amber-400 disabled:opacity-40 bg-slate-850 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors shrink-0"
            title="Clear messages in session"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Local Model Selector & Honest Status Badge */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {aiStatus.availableModels.length > 0 ? (
            <select
              value={aiStatus.modelName}
              onChange={e => handleModelChange(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-900 text-cyan-300 border border-cyan-500/40 rounded-lg focus:outline-none focus:border-cyan-400 font-mono"
            >
              {aiStatus.availableModels.map(m => (
                <option key={m.name} value={m.name}>
                  {m.name} ({m.parameterSize})
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-mono text-slate-400">
              {aiStatus.mode === 'demo' ? 'demo-scenarios-v1' : 'No models'}
            </span>
          )}

          {/* Honest Status Tag */}
          <div className="flex items-center gap-1.5">
            <span
              className={`text-[11px] font-mono px-2 py-0.5 rounded border flex items-center gap-1 whitespace-nowrap ${
                aiStatus.brainState === 'model_ready'
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : aiStatus.brainState === 'generating_response'
                  ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30 motion-safe:animate-pulse'
                  : aiStatus.brainState === 'runtime_connected'
                  ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  aiStatus.brainState === 'model_ready'
                    ? 'bg-emerald-400'
                    : aiStatus.brainState === 'generating_response'
                    ? 'bg-cyan-400 motion-safe:animate-ping'
                    : 'bg-amber-400'
                }`}
              />
              <span className="capitalize">{aiStatus.brainState.replace('_', ' ')}</span>
            </span>

            <button
              type="button"
              onClick={handleProbeRuntime}
              disabled={isProbing}
              className="p-1.5 text-slate-400 hover:text-cyan-300 bg-slate-850 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors shrink-0"
              title="Probe Ollama runtime"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isProbing ? 'motion-safe:animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Disconnection / Warning Notice when runtime is unavailable */}
      {!aiStatus.connected && aiStatus.mode === 'ollama' && (
        <div className="shrink-0 p-3 bg-amber-950/40 border-b border-amber-500/30 text-xs text-amber-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-semibold text-amber-100">Local Inference Service Offline</p>
              <p className="text-[11px] text-amber-300/80 mt-0.5">
                Ollama runtime is not detected on <code className="text-cyan-300 font-mono">{aiStatus.endpoint}</code>.
                To start, run <code className="text-white font-mono bg-slate-900 px-1 py-0.5 rounded">ollama serve</code> in your terminal.
                For browser CORS access, set environment variable: <code className="text-white font-mono bg-slate-900 px-1 py-0.5 rounded">OLLAMA_ORIGINS="*"</code>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleProbeRuntime}
            className="px-2.5 py-1 text-[11px] font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded transition-colors shrink-0"
          >
            Reconnect
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="shrink-0 p-3 bg-red-950/40 border-b border-red-500/40 text-xs text-red-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-4 h-4 text-red-400 shrink-0" />
            <span className="truncate">{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-red-400 hover:text-red-200 text-xs shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Independent Scroll Viewport Wrapper */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={scrollContainerRef}
          onScroll={handleScrollContainer}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain [overflow-anchor:none] p-4 sm:p-5 space-y-4"
        >
          {messages.length === 0 && !isStreaming ? (
            <div className="py-10 px-4 text-center max-w-md mx-auto space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 mx-auto">
                <Cpu className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-white">Multi-Turn Local Conversation</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Every message is stored locally in IndexedDB with zero cloud exposure.
                Connect local Ollama on localhost:11434 to stream genuine offline neural tokens.
              </p>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isActiveStreamBubble = Boolean(msg.isStreaming) && idx === messages.length - 1;
              return (
                <MessageBubble
                  key={msg.id}
                  role={msg.role}
                  content={isActiveStreamBubble ? streamingText || msg.content : msg.content}
                  timestamp={msg.timestamp}
                  model={msg.model}
                  isStreaming={Boolean(msg.isStreaming)}
                  latencyMs={msg.latencyMs}
                  routingReason={msg.routingReason}
                  sources={msg.sources}
                  fallbackModelName={aiStatus.modelName}
                  onSpeak={handleSpeakMessage}
                />
              );
            })
          )}
        </div>

        {/* Non-layout-shifting Jump-to-Latest control when user scrolls upward */}
        {showJumpToLatest && (
          <button
            type="button"
            onClick={handleJumpToLatest}
            className="absolute bottom-3 right-4 z-20 px-3 py-1.5 rounded-full bg-slate-900/95 border border-cyan-500/50 text-cyan-300 hover:text-white hover:border-cyan-400 shadow-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors"
            title="Scroll back to latest streamed output"
          >
            <ArrowDown className="w-3.5 h-3.5" />
            <span>{isStreaming ? 'Resume Live Stream' : 'Jump to Latest'}</span>
          </button>
        )}
      </div>

      {/* Input Form & Action Bar — locked height to prevent focus/button jitter */}
      <div className="shrink-0 p-3 sm:p-4 bg-slate-950/80 border-t border-slate-800">
        <form onSubmit={handleSendMessage} className="relative flex items-center gap-2">
          {onToggleVoiceMic && (
            <button
              type="button"
              onClick={onToggleVoiceMic}
              className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
                isListeningMic
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50 motion-safe:animate-pulse'
                  : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-cyan-300'
              }`}
              title={isListeningMic ? 'Stop listening' : 'Start microphone input'}
            >
              {isListeningMic ? <Radio className="w-4 h-4 text-emerald-400" /> : <Mic className="w-4 h-4" />}
            </button>
          )}

          <input
            ref={composerInputRef}
            type="text"
            value={inputPrompt}
            onChange={e => setInputPrompt(e.target.value)}
            placeholder={isStreaming ? 'Streaming local response... press Stop to interrupt' : 'Type your message or ask NEXUS to reason locally...'}
            className={`min-w-0 flex-1 px-4 py-2.5 text-xs bg-slate-900 text-slate-100 placeholder-slate-500 rounded-xl border border-slate-700 focus:outline-none focus:border-cyan-500/80 font-sans ${
              isStreaming ? 'opacity-80 cursor-wait' : ''
            }`}
            readOnly={isStreaming}
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={handleStopGeneration}
              className="min-w-[84px] justify-center px-3.5 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-xl transition-colors flex items-center gap-1.5 shrink-0 shadow-md shadow-red-950/40"
              title="Stop token generation"
            >
              <Square className="w-3.5 h-3.5 fill-white" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!inputPrompt.trim()}
              className="min-w-[84px] justify-center px-4 py-2.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 rounded-xl transition-colors flex items-center gap-1.5 shrink-0"
            >
              <span>Send</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          )}
        </form>

        {/* Reserved Footer Info Row */}
        <div className="flex items-center justify-between text-[10px] text-slate-500 pt-2 px-1 min-h-[24px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Zap className="w-3 h-3 text-cyan-400 shrink-0" />
            <span className="truncate">IndexedDB persistent history · Zero external servers</span>
          </div>
          <span className="font-mono text-cyan-400 shrink-0 min-w-[68px] text-right">
            {aiStatus.tokensPerSecond ? `${aiStatus.tokensPerSecond} tok/s` : ''}
          </span>
        </div>
      </div>
    </div>
  );
};

