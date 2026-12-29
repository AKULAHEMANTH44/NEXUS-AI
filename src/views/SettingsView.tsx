/**
 * Settings & Safety View
 * Manages local AI engine selection, honest Ollama probe,
 * device permissions, privacy safeguards, and emergency stop protocols.
 * STRICT ZERO API-KEY POLICY: No cloud API keys or subscriptions required.
 */

import React, { useState } from 'react';
import { 
  LocalAIStatus, 
  DesktopBridgeStatus, 
  DevicePermissions, 
  EmergencyStopState,
  EngineMode 
} from '../types';
import { localAIManager } from '../modules/localAIManager';
import { deviceManager } from '../modules/deviceManager';
import { safetyManager } from '../modules/safetyManager';
import { localMemory } from '../modules/localMemory';
import { activityLogger } from '../modules/activityLogger';
import { VoiceSettingsPanel } from '../components/VoiceSettingsPanel';
import { LocalBrainDiagnostics } from '../components/LocalBrainDiagnostics';
import { indexedDBManager } from '../modules/indexedDB';
import { 
  Cpu, 
  Shield, 
  AlertOctagon, 
  HardDrive, 
  Mic, 
  Monitor, 
  Bell, 
  RotateCcw, 
  Download, 
  Trash2, 
  CheckCircle2, 
  XCircle, 
  RefreshCw,
  Info,
  Lock
} from 'lucide-react';

interface SettingsViewProps {
  localAIStatus: LocalAIStatus;
  desktopBridgeStatus: DesktopBridgeStatus;
  permissions: DevicePermissions;
  emergencyState: EmergencyStopState;
  onRefreshTelemetry: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  localAIStatus,
  desktopBridgeStatus,
  permissions,
  emergencyState,
  onRefreshTelemetry,
}) => {
  const prefs = localMemory.getPreferences();
  const [ollamaUrl, setOllamaUrl] = useState(prefs.localAIEndpoint || 'http://localhost:11434');
  const [isProbingOllama, setIsProbingOllama] = useState(false);
  const [autoDryRun, setAutoDryRun] = useState(prefs.autoDryRun);
  const [privacyMaskDefault, setPrivacyMaskDefault] = useState(prefs.privacyMaskDefault);
  const [storageUsage, setStorageUsage] = useState(localMemory.getStorageUsage());

  const handleSelectEngineMode = async (mode: EngineMode) => {
    localAIManager.setMode(mode);
    activityLogger.log('system_status', 'Engine Mode Changed', `Switched active local AI mode to: ${mode}`, 'info');
    onRefreshTelemetry();
  };

  const handleProbeOllama = async () => {
    setIsProbingOllama(true);
    localMemory.savePreferences({ localAIEndpoint: ollamaUrl });
    const res = await localAIManager.probeOllama(ollamaUrl);
    setIsProbingOllama(false);
    activityLogger.log(
      'system_status',
      'Ollama Probe Result',
      res.connected ? `Discovered ${res.availableModels.length} local models` : res.statusMessage,
      res.connected ? 'success' : 'warning'
    );
    onRefreshTelemetry();
  };

  const handleRequestMic = async () => {
    const granted = await deviceManager.requestMicrophonePermission();
    activityLogger.log('permission_change', 'Microphone Permission', granted ? 'Granted' : 'Denied', granted ? 'success' : 'warning');
    onRefreshTelemetry();
  };

  const handleRequestNotifications = async () => {
    const granted = await deviceManager.requestNotificationPermission();
    activityLogger.log('permission_change', 'Notifications Permission', granted ? 'Granted' : 'Denied', granted ? 'success' : 'warning');
    onRefreshTelemetry();
  };

  const handleToggleDryRun = () => {
    const updated = !autoDryRun;
    setAutoDryRun(updated);
    localMemory.savePreferences({ autoDryRun: updated });
    activityLogger.log('system_status', 'Dry-Run Policy Toggled', `Default dry-run is now ${updated ? 'ON' : 'OFF'}`, 'info');
  };

  const handleTogglePrivacyDefault = () => {
    const updated = !privacyMaskDefault;
    setPrivacyMaskDefault(updated);
    localMemory.savePreferences({ privacyMaskDefault: updated });
  };

  const handleTriggerEmergencyStop = () => {
    safetyManager.triggerEmergencyStop('Manual safety kill-switch activated in Settings panel.');
    activityLogger.log('emergency_stop', 'Emergency Stop Activated', 'Manual trigger executed.', 'error');
    onRefreshTelemetry();
  };

  const handleResetEmergencyStop = () => {
    safetyManager.resetEmergencyStop();
    activityLogger.log('emergency_stop', 'Emergency Stop Reset', 'Normal operations restored by user.', 'info');
    onRefreshTelemetry();
  };

  const handleExportMemory = () => {
    const dump = localMemory.exportAll();
    const blob = new Blob([dump], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus_memory_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePurgeMemory = () => {
    if (window.confirm('Wipe all local NEXUS memory and preferences? This cannot be undone.')) {
      localMemory.purgeAll();
      setStorageUsage(localMemory.getStorageUsage());
      activityLogger.log('system_status', 'Local Memory Purged', 'Local preferences and cache wiped.', 'warning');
    }
  };

  return (
    <div className="space-y-8">
      {/* View Header */}
      <div>
        <h1 className="text-xl font-bold text-white tracking-tight">Settings, Safety & Privacy</h1>
        <p className="text-xs text-slate-400 mt-1">
          Zero-cloud configuration, local inference adapters, and fail-safe kill-switch governance
        </p>
      </div>

      {/* Section 1: Emergency Stop Kill-Switch */}
      <div className={`p-6 rounded-2xl border transition-all ${
        emergencyState.isTriggered
          ? 'bg-red-950/40 border-red-500/70 holo-border-alert'
          : 'bg-slate-900/80 border-slate-800'
      }`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={`p-2.5 rounded-xl shrink-0 ${
              emergencyState.isTriggered ? 'bg-red-500/20 text-red-400' : 'bg-slate-800 text-slate-400'
            }`}>
              <AlertOctagon className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white">Emergency Stop Protocol</h2>
                <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                  emergencyState.isTriggered
                    ? 'bg-red-500/10 text-red-400 border-red-500/30'
                    : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                }`}>
                  {emergencyState.isTriggered ? 'STOP ENGAGED' : 'SYSTEM NOMINAL'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Immediately suspends voice recognition, cancels speech synthesis, halts active tasks,
                and locks out all action execution.
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {emergencyState.isTriggered ? (
              <button
                onClick={handleResetEmergencyStop}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors flex items-center gap-1.5 shadow-md shadow-red-950"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset Emergency Lockout</span>
              </button>
            ) : (
              <button
                onClick={handleTriggerEmergencyStop}
                className="px-4 py-2 text-xs font-semibold text-red-300 hover:text-white bg-red-950/60 hover:bg-red-900/80 border border-red-500/40 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <AlertOctagon className="w-4 h-4 text-red-400" />
                <span>Trigger Emergency Stop</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Section 2: Local AI Engine Selector (Zero API Keys) */}
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white">Local AI Engine Adapter</h2>
          </div>
          <span className="text-xs font-mono text-emerald-400">Zero Cloud Keys Required</span>
        </div>

        {/* Engine Mode Selection */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            onClick={() => handleSelectEngineMode('local_offline')}
            className={`p-4 rounded-xl border text-left transition-all ${
              localAIStatus.mode === 'local_offline'
                ? 'bg-slate-900 border-cyan-500/80 holo-border-active'
                : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-white">Built-in Offline Engine</span>
              {localAIStatus.mode === 'local_offline' && <CheckCircle2 className="w-4 h-4 text-cyan-400" />}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              100% offline heuristic & reasoning patterns. Instant response with zero installs or external software.
            </p>
          </button>

          <button
            onClick={() => handleSelectEngineMode('ollama')}
            className={`p-4 rounded-xl border text-left transition-all ${
              localAIStatus.mode === 'ollama'
                ? 'bg-slate-900 border-cyan-500/80 holo-border-active'
                : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-white">Ollama Local Adapter</span>
              {localAIStatus.mode === 'ollama' && <CheckCircle2 className="w-4 h-4 text-cyan-400" />}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Connects to your local Ollama daemon on localhost:11434. Uses locally installed weights (llama3, mistral).
            </p>
          </button>

          <button
            onClick={() => handleSelectEngineMode('demo')}
            className={`p-4 rounded-xl border text-left transition-all ${
              localAIStatus.mode === 'demo'
                ? 'bg-slate-900 border-amber-500/80 holo-border'
                : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-white">Demo Mode</span>
              {localAIStatus.mode === 'demo' && <CheckCircle2 className="w-4 h-4 text-amber-400" />}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Explicitly labelled simulated telemetry and sample scenarios for testing and demonstration.
            </p>
          </button>
        </div>

        {/* Ollama Endpoint Configuration Bar */}
        {localAIStatus.mode === 'ollama' && (
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={ollamaUrl}
                onChange={e => setOllamaUrl(e.target.value)}
                placeholder="http://localhost:11434"
                className="flex-1 px-3.5 py-2 text-xs bg-slate-900 text-slate-200 border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500 font-mono"
              />
              <button
                onClick={handleProbeOllama}
                disabled={isProbingOllama}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg transition-colors flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isProbingOllama ? 'animate-spin' : ''}`} />
                <span>{isProbingOllama ? 'Probing...' : 'Probe Localhost'}</span>
              </button>
            </div>

            <div className="flex items-start gap-2 text-xs text-slate-400">
              <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <p>Status: <span className="text-slate-200 font-semibold">{localAIStatus.statusMessage}</span></p>
                {localAIStatus.availableModels.length > 0 && (
                  <p className="mt-1">
                    Discovered Models: <span className="font-mono text-cyan-400">{localAIStatus.availableModels.map(m => m.name).join(', ')}</span>
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Section 3: Phase 2 Local AI Brain Diagnostics & Model Sizing */}
      <LocalBrainDiagnostics />

      {/* Section 4: Voice Engine & Speech Synthesis Tuning */}
      <VoiceSettingsPanel onVoiceChanged={() => onRefreshTelemetry()} />

      {/* Section 5: Device Permissions Sandbox */}
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white">Device Permissions & Sandbox</h2>
          </div>
          <span className="text-xs font-mono text-slate-400">Browser Gated</span>
        </div>

        <div className="divide-y divide-slate-800/80">
          {/* Mic */}
          <div className="py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Mic className="w-4 h-4 text-purple-400" />
              <div>
                <p className="text-xs font-semibold text-white">Microphone Input</p>
                <p className="text-[11px] text-slate-400">Web Speech API and Web Audio mic visualizer</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                permissions.microphone === 'granted'
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}>
                {permissions.microphone.toUpperCase()}
              </span>
              {permissions.microphone !== 'granted' && (
                <button
                  onClick={handleRequestMic}
                  className="px-2.5 py-1 text-xs text-cyan-400 hover:text-cyan-300 border border-cyan-500/40 rounded transition-colors"
                >
                  Prompt
                </button>
              )}
            </div>
          </div>

          {/* Screen Capture */}
          <div className="py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Monitor className="w-4 h-4 text-cyan-400" />
              <div>
                <p className="text-xs font-semibold text-white">Screen Capture</p>
                <p className="text-[11px] text-slate-400">Consent-based display sharing via getDisplayMedia</p>
              </div>
            </div>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
              permissions.screenCapture === 'granted'
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}>
              {permissions.screenCapture.toUpperCase()}
            </span>
          </div>

          {/* Notifications */}
          <div className="py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Bell className="w-4 h-4 text-amber-400" />
              <div>
                <p className="text-xs font-semibold text-white">Desktop Notifications</p>
                <p className="text-[11px] text-slate-400">Task completion and safety alert notifications</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
                permissions.notifications === 'granted'
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}>
                {permissions.notifications.toUpperCase()}
              </span>
              {permissions.notifications !== 'granted' && (
                <button
                  onClick={handleRequestNotifications}
                  className="px-2.5 py-1 text-xs text-cyan-400 hover:text-cyan-300 border border-cyan-500/40 rounded transition-colors"
                >
                  Prompt
                </button>
              )}
            </div>
          </div>

          {/* Local Storage */}
          <div className="py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <HardDrive className="w-4 h-4 text-emerald-400" />
              <div>
                <p className="text-xs font-semibold text-white">Local Storage Sandbox</p>
                <p className="text-[11px] text-slate-400">Origin-isolated persistent memory on host machine</p>
              </div>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
              GRANTED (OFFLINE)
            </span>
          </div>
        </div>
      </div>

      {/* Section 4: Privacy & Local Data Governance */}
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white">Local Data & Memory Retention</h2>
          </div>
          <span className="text-xs font-mono text-slate-400">{storageUsage.formatted} used</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <div className="text-xs text-slate-400 space-y-1">
            <p>Allocated items: <span className="text-slate-200 font-mono">{storageUsage.itemCount} records</span></p>
            <p>All data stays 100% on your machine. No telemetry or server syncing.</p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportMemory}
              className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-850 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Export Memory</span>
            </button>

            <button
              onClick={handlePurgeMemory}
              className="px-3.5 py-2 text-xs font-medium text-red-400 hover:text-red-300 bg-red-950/30 hover:bg-red-900/40 border border-red-500/30 rounded-lg transition-colors flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Purge Local Data</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
