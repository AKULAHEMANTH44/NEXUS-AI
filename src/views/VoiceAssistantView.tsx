/**
 * Voice Assistant View — Phase 3: Advanced Voice Intelligence
 * End-to-end hands-free voice cockpit:
 * Flow:
 * Microphone → Speech Recognition (STT) → Conversation Manager → Ollama Local AI → Sentence Queue Streaming → Natural TTS.
 * 
 * Key Phase 3 Features:
 * - Hands-Free Continuous Conversation Mode with configurable auto-rearm
 * - Real-Time Interruption Handling: cancels TTS & aborts Ollama generation instantly
 * - Responsive resume controls and interruption reason indicators
 * - Live interim transcript ticker & reactive audio frequency visualizer
 * - Real microphone permission reporting (granted / denied / prompt / unsupported)
 * - Multi-turn conversation sessions persisted locally in IndexedDB
 * - Automated Voice Intelligence Diagnostics test suite
 */

import React, { useState, useEffect } from 'react';
import { AssistantState, EmergencyStopState, MicPermissionState } from '../types';
import { voiceEngine } from '../modules/voiceEngine';
import { conversationManager } from '../modules/conversation';
import { activityLogger } from '../modules/activityLogger';
import { localMemory } from '../modules/localMemory';
import { HolographicCore } from '../components/HolographicCore';
import { VoiceSettingsPanel } from '../components/VoiceSettingsPanel';
import { LocalBrainConversation } from '../components/LocalBrainConversation';
import { VoiceDiagnosticsModal } from '../components/VoiceDiagnosticsModal';
import { 
  Mic, 
  MicOff,
  VolumeX, 
  Radio, 
  CheckCircle2, 
  Sparkles,
  Zap,
  Hand,
  Play,
  Activity,
  AlertTriangle,
  RotateCcw,
  Volume2
} from 'lucide-react';

interface VoiceAssistantViewProps {
  assistantState: AssistantState;
  setAssistantState: (state: AssistantState) => void;
  emergencyState: EmergencyStopState;
}

export const VoiceAssistantView: React.FC<VoiceAssistantViewProps> = ({
  assistantState,
  setAssistantState,
  emergencyState,
}) => {
  const [isListening, setIsListening] = useState(false);
  const [liveInterimText, setLiveInterimText] = useState('');
  const [lastPromptError, setLastPromptError] = useState<string | null>(null);
  const [interruptionReason, setInterruptionReason] = useState<string | null>(null);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [micPermission, setMicPermission] = useState<MicPermissionState>(voiceEngine.getMicPermissionState());
  const [continuousMode, setContinuousMode] = useState<boolean>(voiceEngine.isContinuousMode());

  useEffect(() => {
    // 1. Subscribe to Voice Transcripts (STT -> LLM -> TTS)
    const unsubTranscript = voiceEngine.subscribeTranscript(async (text, isFinal) => {
      if (isFinal) {
        setLiveInterimText('');
        setLastPromptError(null);
        setInterruptionReason(null);
        activityLogger.log('voice_input', 'Voice Command Dictated', text);

        if (emergencyState.isTriggered) return;

        setAssistantState('processing');
        try {
          // Flow: Speech Recognition → Local AI Brain → Sentence Queue TTS
          await conversationManager.sendMessage(text, {
            speakResponse: true,
          });
          if (!voiceEngine.isSpeakingNow() && !voiceEngine.isInterrupted()) {
            setAssistantState('idle');
          }
        } catch (err: unknown) {
          if (!voiceEngine.isInterrupted()) {
            setAssistantState('idle');
            setLastPromptError(err instanceof Error ? err.message : 'Inference error');
          }
        }
      } else {
        setLiveInterimText(text);
      }
    });

    // 2. Subscribe to Voice Engine State Changes
    const unsubVoiceState = voiceEngine.subscribeState(state => {
      setAssistantState(state);
      setIsListening(state === 'listening');
      if (state !== 'interrupted') {
        setInterruptionReason(null);
      }
    });

    // 3. Subscribe to Interruption Events
    const unsubInterrupted = voiceEngine.subscribeInterrupted(reason => {
      setInterruptionReason(reason);
      setAssistantState('interrupted');
      setLiveInterimText('');
    });

    // 4. Subscribe to Microphone Permission
    const unsubPerm = voiceEngine.subscribeMicPermission(perm => {
      setMicPermission(perm);
    });

    return () => {
      unsubTranscript();
      unsubVoiceState();
      unsubInterrupted();
      unsubPerm();
      voiceEngine.stopListening();
      voiceEngine.stopSpeaking();
    };
  }, [emergencyState.isTriggered, setAssistantState]);

  const handleToggleListening = async () => {
    if (emergencyState.isTriggered) return;

    if (isListening) {
      voiceEngine.stopListening();
      setIsListening(false);
      setAssistantState('idle');
      setLiveInterimText('');
    } else {
      setInterruptionReason(null);
      const started = await voiceEngine.startListening();
      if (started) {
        setIsListening(true);
        setAssistantState('listening');
      } else {
        setMicPermission(voiceEngine.getMicPermissionState());
      }
    }
  };

  const handleInterruptSpeech = () => {
    voiceEngine.interruptSpeech('Manual user stop');
    conversationManager.stopGeneration();
    setAssistantState('interrupted');
    setInterruptionReason('Interrupted manually by user');
  };

  const handleResumeConversation = async () => {
    setInterruptionReason(null);
    await voiceEngine.resumeVoiceConversation();
    setAssistantState('idle');
  };

  const handleToggleContinuous = () => {
    const nextVal = !continuousMode;
    setContinuousMode(nextVal);
    voiceEngine.setContinuousMode(nextVal);
  };

  const handlePromptClick = async (prompt: string) => {
    if (emergencyState.isTriggered) return;
    setLastPromptError(null);
    setInterruptionReason(null);
    setAssistantState('processing');
    try {
      await conversationManager.sendMessage(prompt, {
        speakResponse: true,
      });
      if (!voiceEngine.isSpeakingNow() && !voiceEngine.isInterrupted()) {
        setAssistantState('idle');
      }
    } catch (err: unknown) {
      if (!voiceEngine.isInterrupted()) {
        setAssistantState('idle');
        setLastPromptError(err instanceof Error ? err.message : 'Inference error');
      }
    }
  };

  const sampleVoicePrompts = [
    'Explain your local inference architecture',
    'What model is currently loaded in memory?',
    'Plan a diagnostic check for my system',
    'Demonstrate offline Indian English speech',
  ];

  return (
    <div className="space-y-8">
      {/* View Header with Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-white tracking-tight">Voice Assistant Cockpit</h1>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
              Phase 3 Advanced
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Hands-Free Continuous Pipeline: Dictation → Local AI Brain → Sentence Queue Streaming → Natural Voice
          </p>
        </div>

        {/* Audio Action Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Continuous Mode Toggle Button */}
          <button
            onClick={handleToggleContinuous}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-1.5 border ${
              continuousMode
                ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                : 'bg-slate-900 border-slate-700/80 text-slate-400 hover:text-slate-200'
            }`}
            title="Toggle Hands-Free Continuous Conversation Mode"
          >
            <div className={`w-2 h-2 rounded-full ${continuousMode ? 'bg-emerald-400 animate-ping' : 'bg-slate-600'}`} />
            <span>{continuousMode ? 'Continuous Mode ON' : 'Continuous Mode OFF'}</span>
          </button>

          {/* Diagnostics Suite Button */}
          <button
            onClick={() => setIsDiagnosticsOpen(true)}
            className="px-3 py-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-500/40 rounded-lg transition-colors flex items-center gap-1.5"
            title="Run Voice Intelligence Diagnostics test suite"
          >
            <Activity className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Voice Diagnostics</span>
            <span className="sm:hidden">Tests</span>
          </button>

          {/* Interruption Button */}
          {(assistantState === 'speaking' || assistantState === 'processing') && (
            <button
              onClick={handleInterruptSpeech}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors flex items-center gap-1.5 shadow-md shadow-orange-950/50"
              title="Stop ongoing voice output and cancel in-flight model tokens"
            >
              <Hand className="w-3.5 h-3.5" />
              <span>Interrupt / Stop</span>
            </button>
          )}

          {/* Resume Conversation Button */}
          {assistantState === 'interrupted' && (
            <button
              onClick={handleResumeConversation}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors flex items-center gap-1.5 shadow-md animate-pulse"
              title="Resume conversation from interrupted state"
            >
              <Play className="w-3.5 h-3.5 fill-slate-950" />
              <span>Resume Voice</span>
            </button>
          )}

          {/* Mic Toggle Button */}
          <button
            onClick={handleToggleListening}
            disabled={emergencyState.isTriggered}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 shadow-sm ${
              isListening
                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 animate-pulse'
                : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300 disabled:opacity-50'
            }`}
          >
            {isListening ? <Radio className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{isListening ? 'Listening (Tap to Stop)' : 'Start Voice Input'}</span>
          </button>
        </div>
      </div>

      {/* Interruption Banner */}
      {interruptionReason && assistantState === 'interrupted' && (
        <div className="p-4 rounded-xl bg-orange-950/40 border border-orange-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-orange-200">
          <div className="flex items-center gap-2.5">
            <Hand className="w-4 h-4 text-orange-400 shrink-0" />
            <div>
              <span className="font-semibold text-orange-100">Speech Interrupted: </span>
              <span className="text-orange-300">{interruptionReason}</span>
            </div>
          </div>
          <button
            onClick={handleResumeConversation}
            className="px-3 py-1 text-xs font-semibold text-slate-950 bg-orange-400 hover:bg-orange-300 rounded-lg transition-colors flex items-center gap-1.5 self-start sm:self-auto shrink-0"
          >
            <Play className="w-3 h-3 fill-slate-950" />
            <span>Resume Conversation</span>
          </button>
        </div>
      )}

      {/* Permission Warning if Denied */}
      {micPermission === 'denied' && (
        <div className="p-3.5 rounded-xl bg-red-950/40 border border-red-500/40 text-xs text-red-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-red-100">Microphone Permission Denied: </span>
            <span className="text-red-300/90">
              The browser or operating system has denied microphone access. Click the lock/permission icon in your browser address bar to allow audio input.
            </span>
          </div>
        </div>
      )}

      {/* Local AI Error Note */}
      {lastPromptError && (
        <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200">
          <p className="font-semibold text-amber-100">Local AI Note:</p>
          <p className="text-[11px] text-amber-300/80 mt-0.5">{lastPromptError}</p>
        </div>
      )}

      {/* Grid: Left Column (Orb, Interruption status, Settings) | Right Column (Conversation chat) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Visualizer Orb & Speech Config */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 flex flex-col items-center text-center holo-border">
            <HolographicCore
              state={assistantState}
              onToggleVoice={handleToggleListening}
              isListening={isListening}
              subtext="Click holographic orb to toggle voice mic"
              size="md"
            />

            {/* Live interim speech indicator */}
            {liveInterimText && (
              <div className="mt-4 px-3 py-2 rounded-lg bg-emerald-950/50 border border-emerald-500/50 text-xs text-emerald-300 font-mono animate-pulse w-full max-w-sm flex items-center gap-2">
                <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">"{liveInterimText}..."</span>
              </div>
            )}

            {/* Status indicators */}
            <div className="mt-6 pt-4 border-t border-slate-800/80 w-full flex items-center justify-around text-xs text-slate-400 font-mono">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Web Speech STT</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-cyan-400" />
                <span>Sentence Queue</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-purple-400" />
                <span>Natural TTS</span>
              </div>
            </div>
          </div>

          {/* Quick Voice Inquiries */}
          <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-2">
            <span className="text-xs font-semibold text-slate-400 block">Suggested Voice Queries:</span>
            <div className="flex flex-wrap gap-2">
              {sampleVoicePrompts.map(prompt => (
                <button
                  key={prompt}
                  onClick={() => handlePromptClick(prompt)}
                  disabled={emergencyState.isTriggered}
                  className="px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-cyan-300 rounded-lg border border-slate-700/60 transition-colors flex items-center gap-1.5 text-left"
                >
                  <Sparkles className="w-3 h-3 text-cyan-400 shrink-0" />
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Voice Settings Panel Component */}
          <VoiceSettingsPanel
            isSpeaking={assistantState === 'speaking'}
            onOpenDiagnostics={() => setIsDiagnosticsOpen(true)}
          />
        </div>

        {/* Right Column: Multi-Turn Local Brain Conversation */}
        <div className="lg:col-span-7 flex flex-col min-h-0 space-y-4">
          <LocalBrainConversation
            onToggleVoiceMic={handleToggleListening}
            isListeningMic={isListening}
          />
        </div>
      </div>

      {/* Phase 3 Automated Voice Diagnostics Modal */}
      <VoiceDiagnosticsModal
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />
    </div>
  );
};
