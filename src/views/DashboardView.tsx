/**
 * Dashboard View
 * Primary command cockpit for NEXUS AI:
 * - Animated holographic central core
 * - Natural language command prompt
 * - System status telemetry (Zero API keys, Local Engine, Bridge status)
 * - Quick task workflow starters
 * - Recent activity stream
 */

import React, { useState } from 'react';
import { HolographicCore } from '../components/HolographicCore';
import { 
  AssistantState, 
  LocalAIStatus, 
  DesktopBridgeStatus, 
  DevicePermissions, 
  EmergencyStopState,
  ActivityLogEntry 
} from '../types';
import { localAIManager, AIResponse } from '../modules/localAIManager';
import { voiceEngine } from '../modules/voiceEngine';
import { activityLogger } from '../modules/activityLogger';
import { taskPlanner } from '../modules/taskPlanner';
import { LocalBrainConversation } from '../components/LocalBrainConversation';
import { conversationManager } from '../modules/conversation';
import { 
  ShieldCheck, 
  Cpu, 
  HardDrive, 
  Layers, 
  Send, 
  Volume2, 
  VolumeX, 
  Play, 
  ArrowRight, 
  CheckCircle2, 
  AlertTriangle,
  Monitor,
  Terminal,
  Clock
} from 'lucide-react';

interface DashboardViewProps {
  assistantState: AssistantState;
  setAssistantState: (state: AssistantState) => void;
  localAIStatus: LocalAIStatus;
  desktopBridgeStatus: DesktopBridgeStatus;
  permissions: DevicePermissions;
  emergencyState: EmergencyStopState;
  onNavigateTab: (tab: string) => void;
  recentLogs: ActivityLogEntry[];
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  assistantState,
  setAssistantState,
  localAIStatus,
  desktopBridgeStatus,
  permissions,
  emergencyState,
  onNavigateTab,
  recentLogs,
}) => {
  const [queryInput, setQueryInput] = useState('');
  const [activeResponse, setActiveResponse] = useState<AIResponse | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isListening, setIsListening] = useState(false);

  // Quick preset questions / commands
  const samplePrompts = [
    'Run system diagnostic',
    'Explain active screen layout',
    'Organize ~/Downloads dry-run',
    'Backup local assistant state',
  ];

  const handleToggleVoice = async () => {
    if (isListening) {
      voiceEngine.stopListening();
      setIsListening(false);
      setAssistantState('idle');
    } else {
      const started = await voiceEngine.startListening();
      if (started) {
        setIsListening(true);
        setAssistantState('listening');
      }
    }
  };

  const handleExecuteQuery = async (queryText: string) => {
    const textToRun = queryText || queryInput;
    if (!textToRun.trim() || isProcessing) return;

    setIsProcessing(true);
    setAssistantState('processing');
    activityLogger.log('query', 'User Query Submitted', textToRun);

    try {
      const response = await localAIManager.processQuery(textToRun);
      setActiveResponse(response);
      setAssistantState('idle');

      // Also record to conversation manager
      try {
        await conversationManager.sendMessage(textToRun);
      } catch {
        // conversation manager error handled
      }

      // If response has suggested steps, load into task planner
      if (response.suggestedSteps && response.suggestedSteps.length > 0) {
        taskPlanner.planTask(
          `Workflow: ${textToRun}`,
          `Autonomous sequence planned by ${response.model}`,
          'productivity',
          response.suggestedSteps,
          'low'
        );
      }
    } catch {
      setAssistantState('idle');
    } finally {
      setIsProcessing(false);
      setQueryInput('');
    }
  };

  const handleSpeakResponse = () => {
    if (assistantState === 'speaking') {
      voiceEngine.stopSpeaking();
    } else if (activeResponse?.text) {
      voiceEngine.speak(activeResponse.text);
    }
  };

  const handleLaunchPreset = (type: 'system_diagnostic' | 'screen_audit' | 'file_organizer' | 'memory_backup') => {
    taskPlanner.createPresetTask(type);
    onNavigateTab('tasks');
  };

  return (
    <div className="space-y-8 [overflow-anchor:none]">
      {/* Emergency Stop Notice if active */}
      {emergencyState.isTriggered && (
        <div className="p-4 rounded-xl bg-red-950/60 border border-red-500/50 flex items-center justify-between gap-4 [contain:layout_style]">
          <div className="flex items-center gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-red-200">Emergency Stop Activated</p>
              <p className="text-xs text-red-300/80">
                All voice playback, task operations, and network probes are completely suspended.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('settings')}
            className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-500 rounded-lg whitespace-nowrap transition-colors shrink-0"
          >
            Manage Safety Lock
          </button>
        </div>
      )}

      {/* Hero Cockpit Section: Central Holographic Core + Query Bar */}
      <div className="relative rounded-2xl bg-gradient-to-b from-slate-900/90 to-slate-950/90 border border-slate-800/80 p-6 md:p-8 holo-border overflow-hidden [contain:layout_style]">
        {/* Subtle grid backdrop */}
        <div className="absolute inset-0 holo-grid pointer-events-none opacity-40" />
        <div className="absolute inset-0 holo-radial pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center">
          {/* Central Holographic Core */}
          <HolographicCore
            state={assistantState}
            onToggleVoice={handleToggleVoice}
            isListening={isListening}
            subtext="Click holographic orb to toggle voice input or type below"
            size="lg"
          />

          {/* Natural Language Command Bar */}
          <div className="w-full max-w-2xl mt-6">
            <form
              onSubmit={e => {
                e.preventDefault();
                handleExecuteQuery(queryInput);
              }}
              className="relative flex items-center"
            >
              <input
                type="text"
                value={queryInput}
                onChange={e => setQueryInput(e.target.value)}
                placeholder="Ask NEXUS or plan a task (e.g. 'Run system diagnostic', 'Inspect screen')..."
                className={`w-full px-4 py-3.5 pr-24 text-sm bg-slate-950/80 text-slate-100 placeholder-slate-500 rounded-xl border border-slate-700/80 focus:outline-none focus:border-cyan-500/80 focus:ring-1 focus:ring-cyan-500/50 transition-colors font-sans ${
                  isProcessing ? 'opacity-80 cursor-wait' : ''
                }`}
                readOnly={isProcessing}
                disabled={emergencyState.isTriggered}
              />
              <button
                type="submit"
                disabled={!queryInput.trim() || isProcessing || emergencyState.isTriggered}
                className="absolute right-2 min-w-[82px] justify-center px-3.5 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 disabled:hover:bg-cyan-400 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <span>{isProcessing ? 'Busy' : 'Process'}</span>
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>

            {/* Quick Prompt Suggestions */}
            <div className="flex flex-wrap items-center justify-center gap-2 mt-3 text-xs text-slate-400">
              <span className="text-slate-500">Try:</span>
              {samplePrompts.map(prompt => (
                <button
                  type="button"
                  key={prompt}
                  onClick={() => handleExecuteQuery(prompt)}
                  disabled={isProcessing || emergencyState.isTriggered}
                  className="px-2.5 py-1 rounded-md bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 hover:text-cyan-300 transition-colors border border-slate-700/50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          {/* Active Response Card (internally bounded so long outputs never jump dashboard) */}
          {activeResponse && (
            <div className="w-full max-w-2xl mt-6 p-5 rounded-xl bg-slate-900/90 border border-cyan-500/30 text-left motion-safe:animate-in motion-safe:fade-in duration-200 [contain:layout_style]">
              <div className="flex items-center justify-between gap-4 mb-3 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0 flex-wrap">
                  <span className="text-cyan-400 font-mono font-medium truncate">{activeResponse.model}</span>
                  <span>·</span>
                  <span>{activeResponse.latencyMs}ms local</span>
                  <span>·</span>
                  <span className="text-slate-500">
                    {activeResponse.source === 'offline_heuristic'
                      ? 'Offline Heuristic Engine'
                      : activeResponse.source === 'ollama_local'
                      ? 'Local Ollama Model'
                      : 'Demo Simulation'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSpeakResponse}
                  className={`flex items-center gap-1.5 text-xs transition-colors shrink-0 ${
                    assistantState === 'speaking'
                      ? 'text-red-400 hover:text-red-300 font-semibold'
                      : 'text-cyan-400 hover:text-cyan-300'
                  }`}
                  title={assistantState === 'speaking' ? 'Stop speaking' : 'Read aloud with selected voice'}
                >
                  {assistantState === 'speaking' ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{assistantState === 'speaking' ? 'Stop Speaking' : 'Speak'}</span>
                </button>
              </div>

              <div className="max-h-56 overflow-y-auto overscroll-contain pr-1">
                <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">{activeResponse.text}</p>
              </div>

              {/* If suggested steps were generated */}
              {activeResponse.suggestedSteps && activeResponse.suggestedSteps.length > 0 && (
                <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between">
                  <span className="text-xs text-cyan-300 font-mono">
                    {activeResponse.suggestedSteps.length} Step(s) Ready in Task Planner
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('tasks')}
                    className="flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300 font-semibold"
                  >
                    <span>Open Task Center</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Telemetry & Architecture Status Grid — locked heights prevent vertical shifts during streaming */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 [contain:layout_style]">
        {/* Card 1: Local AI Engine */}
        <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-slate-700 transition-colors min-h-[136px] flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Local AI Engine</span>
            <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
          </div>
          <div className="text-base font-bold text-white tracking-tight truncate" title={localAIStatus.provider}>
            {localAIStatus.provider}
          </div>
          <div className="mt-2 text-xs text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="truncate">Model: <span className="font-mono text-slate-300">{localAIStatus.modelName}</span></span>
            </div>
            <p className="text-slate-400 text-[11px] leading-tight line-clamp-2 min-h-[2.25em]" title={localAIStatus.statusMessage}>
              {localAIStatus.statusMessage}
            </p>
          </div>
        </div>

        {/* Card 2: Desktop Companion Bridge */}
        <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-slate-700 transition-colors min-h-[136px] flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Desktop Bridge</span>
            <Terminal className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <div className="text-base font-bold text-white tracking-tight truncate">
            {desktopBridgeStatus.connected ? 'Connected (Port 9876)' : 'Disconnected (Sandbox)'}
          </div>
          <div className="mt-2 text-xs text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={`w-2 h-2 rounded-full shrink-0 ${desktopBridgeStatus.connected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              <span className="truncate">Host OS: <span className="text-slate-300">{desktopBridgeStatus.osDetected}</span></span>
            </div>
            <p className="text-slate-400 text-[11px] leading-tight line-clamp-2 min-h-[2.25em]">
              OS-level actions run in Safe Dry-Run until local companion pairing.
            </p>
          </div>
        </div>

        {/* Card 3: Safety Perimeter & Keys */}
        <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-slate-700 transition-colors min-h-[136px] flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Safety & Privacy</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <div className="text-base font-bold text-white tracking-tight truncate">
            Zero External API Keys
          </div>
          <div className="mt-2 text-xs text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">Local Storage Isolation</span>
            </div>
            <p className="text-slate-400 text-[11px] leading-tight line-clamp-2 min-h-[2.25em]">
              Zero cloud telemetry. Destructive commands gated by safety confirmation.
            </p>
          </div>
        </div>

        {/* Card 4: Device Permissions */}
        <div className="p-5 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-slate-700 transition-colors min-h-[136px] flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Hardware Permissions</span>
            <Layers className="w-4 h-4 text-purple-400 shrink-0" />
          </div>
          <div className="text-base font-bold text-white tracking-tight truncate">
            Browser Sandboxed
          </div>
          <div className="mt-2 text-xs text-slate-400 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">Mic: <span className="font-mono text-slate-300">{permissions.microphone}</span></span>
              <span className="truncate">Screen: <span className="font-mono text-slate-300">{permissions.screenCapture}</span></span>
            </div>
            <p className="text-slate-400 text-[11px] leading-tight line-clamp-2 min-h-[2.25em]">
              Display and microphone access require explicit user consent.
            </p>
          </div>
        </div>
      </div>

      {/* Multi-Turn Local AI Brain Conversation */}
      <div className="space-y-3 [contain:layout_style]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white tracking-tight">Active Neural Conversation</h2>
            <p className="text-xs text-slate-400 truncate">Multi-turn streaming from local model with IndexedDB session persistence</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('voice')}
            className="text-xs text-cyan-400 hover:text-cyan-300 font-medium flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <span>Open Full Voice Cockpit</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <LocalBrainConversation
          compactMode={true}
          onToggleVoiceMic={handleToggleVoice}
          isListeningMic={isListening}
        />
      </div>

      {/* Preset Workflow Launchers */}
      <div className="[contain:layout_style]">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white tracking-tight">Autonomous Workflow Starters</h2>
            <p className="text-xs text-slate-400 truncate">Pre-built verifiable routines executed within local boundaries</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('tasks')}
            className="text-xs text-cyan-400 hover:text-cyan-300 font-medium flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <span>View All Workflows</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => handleLaunchPreset('system_diagnostic')}
            className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-cyan-500/40 text-left transition-colors group min-h-[152px] flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center mb-3 motion-safe:group-hover:scale-105 motion-safe:transition-transform">
                <Cpu className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-semibold text-white group-hover:text-cyan-300 transition-colors">
                System Diagnostic
              </h3>
              <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                Audits memory sandbox, audio latency, and local Ollama endpoint status.
              </p>
            </div>
            <div className="mt-3 flex items-center gap-1 text-[11px] text-cyan-400 font-medium">
              <span>Launch 4-step routine</span>
              <Play className="w-3 h-3 fill-cyan-400" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleLaunchPreset('screen_audit')}
            className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-purple-500/40 text-left transition-colors group min-h-[152px] flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-400 flex items-center justify-center mb-3 motion-safe:group-hover:scale-105 motion-safe:transition-transform">
                <Monitor className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-semibold text-white group-hover:text-purple-300 transition-colors">
                Screen Intelligence
              </h3>
              <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                Requests display consent, supports manual pixel redaction, and checks local vision support.
              </p>
            </div>
            <div className="mt-3 flex items-center gap-1 text-[11px] text-purple-400 font-medium">
              <span>Launch 3-step routine</span>
              <Play className="w-3 h-3 fill-purple-400" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleLaunchPreset('file_organizer')}
            className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-amber-500/40 text-left transition-colors group min-h-[152px] flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center mb-3 motion-safe:group-hover:scale-105 motion-safe:transition-transform">
                <HardDrive className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-semibold text-white group-hover:text-amber-300 transition-colors">
                Downloads Triage (Dry-Run)
              </h3>
              <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                Simulates sorting loose downloads into category folders with safety gates.
              </p>
            </div>
            <div className="mt-3 flex items-center gap-1 text-[11px] text-amber-400 font-medium">
              <span>Dry-Run Preview</span>
              <Play className="w-3 h-3 fill-amber-400" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleLaunchPreset('memory_backup')}
            className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-emerald-500/40 text-left transition-colors group min-h-[152px] flex flex-col justify-between"
          >
            <div>
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center mb-3 motion-safe:group-hover:scale-105 motion-safe:transition-transform">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors">
                State Backup Archive
              </h3>
              <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                Compiles local memory and audit history into verifiable offline JSON archive.
              </p>
            </div>
            <div className="mt-3 flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
              <span>Create Snapshot</span>
              <Play className="w-3 h-3 fill-emerald-400" />
            </div>
          </button>
        </div>
      </div>

      {/* Recent Activity Mini-Feed — reserved 4-row height prevents vertical jumps on log updates */}
      <div className="p-5 rounded-xl bg-slate-900/40 border border-slate-800/80 [contain:layout_style]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Recent Activity Audit Trail
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('activity')}
            className="text-xs text-cyan-400 hover:text-cyan-300 font-medium"
          >
            Open Full Log
          </button>
        </div>

        <div className="divide-y divide-slate-800/60 min-h-[164px]">
          {recentLogs.length === 0 ? (
            <div className="h-[164px] flex items-center justify-center text-xs text-slate-500">
              No local audit events recorded yet. Activity logs stay isolated on your device.
            </div>
          ) : (
            recentLogs.slice(0, 4).map(log => (
              <div key={log.id} className="h-[41px] flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      log.level === 'error'
                        ? 'bg-red-400'
                        : log.level === 'warning'
                        ? 'bg-amber-400'
                        : log.level === 'success'
                        ? 'bg-emerald-400'
                        : 'bg-cyan-400'
                    }`}
                  />
                  <span className="font-medium text-slate-200 truncate">{log.title}</span>
                  <span className="text-slate-400 hidden sm:inline truncate max-w-md">· {log.description}</span>
                </div>
                <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                  {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
