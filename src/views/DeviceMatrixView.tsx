/**
 * Device Matrix, Multi-Device Hub & Desktop Companion View — Phases 5 & 9
 * Preserves 100% of Phase 5 Secure Cross-Platform Desktop Companion and adds:
 * - Phase 9 Paired Devices & Hub (explicit pairing challenges, token lifecycle, per-device permissions)
 * - Phase 9 Optional Synchronization Engine (disabled by default, opt-in consent, conflict resolution, delete synced data)
 * - Phase 9 Cross-Device Task Handoff (explicit target-device acceptance + Phase 6/7 safety gates)
 * - Phase 9 Multi-Device Platform Capability Matrix (Windows, macOS, Linux, Android, iOS, Browser)
 * - Phase 9 13-point Automated Diagnostics Suite
 */

import React, { useState, useEffect } from 'react';
import { deviceManager, PLATFORM_SPECS } from '../modules/deviceManager';
import { desktopBridge, CompanionPermissionMap } from '../modules/desktopBridge';
import { multiDeviceManager, PLATFORM_CAPABILITY_MATRIX } from '../modules/multiDeviceSync';
import { CompanionDiagnosticsModal } from '../components/CompanionDiagnosticsModal';
import { MultiDeviceDiagnosticsModal } from '../components/MultiDeviceDiagnosticsModal';
import {
  CrossDeviceHandoffTask,
  DevicePermissionSet,
  DevicePlatformType,
  RuntimeEnvironmentTier,
  SyncScopeKey,
} from '../types';
import {
  Laptop,
  Terminal,
  Smartphone,
  Tablet,
  Apple,
  Cpu,
  Wifi,
  WifiOff,
  Zap,
  ShieldCheck,
  Key,
  Lock,
  Unlock,
  Activity,
  RefreshCw,
  Sliders,
  FileText,
  Globe,
  Send,
  Trash2,
  Share2,
  GitBranch,
  History,
  XCircle,
} from 'lucide-react';

type HubSectionTab = 'hub' | 'sync' | 'handoff' | 'companion' | 'capabilities';

export const DeviceMatrixView: React.FC = () => {
  const [activeSection, setActiveSection] = useState<HubSectionTab>('hub');

  // Phase 5 Companion State
  const specs = deviceManager.getHardwareSpecs();
  const [bridgeStatus, setBridgeStatus] = useState(desktopBridge.getStatus());
  const [isPaired, setIsPaired] = useState(desktopBridge.isPaired());
  const [deviceIdentity, setDeviceIdentity] = useState<string | null>(desktopBridge.getDeviceIdentity());
  const [permissions, setPermissions] = useState<CompanionPermissionMap>(desktopBridge.getPermissions());
  const [challengeCode, setChallengeCode] = useState('');
  const [pairingInput, setPairingInput] = useState('');
  const [pairingLoading, setPairingLoading] = useState(false);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; timestamp: number; type: string; message: string; level: string; origin?: string }>>([]);
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [selectedPlatformId, setSelectedPlatformId] = useState<string>('windows');

  // Phase 9 Multi-Device Hub State
  const [isMdDiagnosticsOpen, setIsMdDiagnosticsOpen] = useState(false);
  const [currentDevice, setCurrentDevice] = useState(multiDeviceManager.getCurrentDeviceRecord());
  const [pairedDevices, setPairedDevices] = useState(multiDeviceManager.getPairedDevices());
  const [pairingHistory, setPairingHistory] = useState(multiDeviceManager.getPairingHistory());
  const [syncConsent, setSyncConsent] = useState(multiDeviceManager.getSyncConsent());
  const [syncStatus, setSyncStatus] = useState(multiDeviceManager.getSyncStatus());
  const [syncedRecords, setSyncedRecords] = useState(multiDeviceManager.getSyncedRecords());
  const [conflicts, setConflicts] = useState(multiDeviceManager.getConflicts());
  const [handoffs, setHandoffs] = useState(multiDeviceManager.getHandoffs());

  // Phase 9 Pairing Form State
  const [editingLabel, setEditingLabel] = useState(currentDevice.label);
  const [newDeviceLabel, setNewDeviceLabel] = useState('Personal Android Phone');
  const [newDevicePlatform, setNewDevicePlatform] = useState<DevicePlatformType>('android');
  const [newDeviceTier, setNewDeviceTier] = useState<RuntimeEnvironmentTier>('mobile_browser');
  const [activeMdChallenge, setActiveMdChallenge] = useState<{ challengeId: string; code: string; expiresAt: number; serverBacked: boolean } | null>(null);
  const [mdVerifyInput, setMdVerifyInput] = useState('');
  const [mdPairingMsg, setMdPairingMsg] = useState<string | null>(null);

  // Phase 9 Handoff Form State
  const [handoffTargetId, setHandoffTargetId] = useState('');
  const [handoffTitle, setHandoffTitle] = useState('');
  const [handoffDesc, setHandoffDesc] = useState('');
  const [handoffCategory, setHandoffCategory] = useState<CrossDeviceHandoffTask['actionCategory']>('reasoning');
  const [handoffAction, setHandoffAction] = useState('');
  const [handoffStatusMsg, setHandoffStatusMsg] = useState<string | null>(null);

  // Sync Manual Feedback
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  const selectedPlatform = PLATFORM_SPECS.find(p => p.id === selectedPlatformId) || PLATFORM_SPECS[0];

  useEffect(() => {
    const unsubBridge = desktopBridge.subscribe(status => {
      setBridgeStatus(status);
      setCurrentDevice(multiDeviceManager.getCurrentDeviceRecord());
    });
    const unsubAuth = desktopBridge.subscribeAuth(paired => {
      setIsPaired(paired);
      setDeviceIdentity(desktopBridge.getDeviceIdentity());
      setPermissions(desktopBridge.getPermissions());
      setCurrentDevice(multiDeviceManager.getCurrentDeviceRecord());
    });

    if (desktopBridge.isPaired()) {
      desktopBridge.fetchAuditLogs().then(logs => setAuditLogs(logs));
    }

    const unsubMd = multiDeviceManager.subscribe(() => {
      setCurrentDevice(multiDeviceManager.getCurrentDeviceRecord());
      const devs = multiDeviceManager.getPairedDevices();
      setPairedDevices(devs);
      setPairingHistory(multiDeviceManager.getPairingHistory());
      setSyncConsent(multiDeviceManager.getSyncConsent());
      setSyncStatus(multiDeviceManager.getSyncStatus());
      setSyncedRecords(multiDeviceManager.getSyncedRecords());
      setConflicts(multiDeviceManager.getConflicts());
      setHandoffs(multiDeviceManager.getHandoffs());
    });

    return () => {
      unsubBridge();
      unsubAuth();
      unsubMd();
    };
  }, []);

  // Phase 5 Companion Handlers
  const handleRequestChallenge = async () => {
    setPairingLoading(true);
    setPairingError(null);
    const res = await desktopBridge.requestPairingChallenge();
    setPairingLoading(false);
    if (res.success && res.challengeCode) {
      setChallengeCode(res.challengeCode);
    } else {
      setPairingError(res.error || 'Failed to generate challenge code.');
    }
  };

  const handleVerifyPairing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairingInput.trim()) return;
    setPairingLoading(true);
    setPairingError(null);
    const res = await desktopBridge.verifyPairing(pairingInput.trim());
    setPairingLoading(false);
    if (res.success) {
      setPairingInput('');
      setChallengeCode('');
      const logs = await desktopBridge.fetchAuditLogs();
      setAuditLogs(logs);
    } else {
      setPairingError(res.error || 'Pairing verification failed.');
    }
  };

  const handleDisconnect = async () => {
    await desktopBridge.disconnectCompanion();
    setAuditLogs([]);
  };

  const handlePermissionChange = async (capability: string, state: 'granted' | 'denied' | 'prompt') => {
    const success = await desktopBridge.updatePermission(capability, state);
    if (success) {
      setPermissions(desktopBridge.getPermissions());
      const logs = await desktopBridge.fetchAuditLogs();
      setAuditLogs(logs);
    }
  };

  // Phase 9 Hub Handlers
  const handleSaveDeviceLabel = (e: React.FormEvent) => {
    e.preventDefault();
    multiDeviceManager.updateCurrentDeviceLabel(editingLabel);
  };

  const handleCreateMdChallenge = async () => {
    setMdPairingMsg(null);
    const res = await multiDeviceManager.createPairingChallenge(
      newDeviceLabel,
      newDevicePlatform,
      newDeviceTier
    );
    if (res.success && res.challenge) {
      setActiveMdChallenge({
        challengeId: res.challenge.challengeId,
        code: res.challenge.code,
        expiresAt: res.challenge.expiresAt,
        serverBacked: res.serverBacked,
      });
    } else {
      setMdPairingMsg(res.error || 'Failed to issue challenge.');
    }
  };

  const handleCompleteMdPairing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMdChallenge || !mdVerifyInput.trim()) return;
    const res = await multiDeviceManager.completePairing(activeMdChallenge.challengeId, mdVerifyInput.trim(), {
      isSimulated: !activeMdChallenge.serverBacked,
    });
    if (res.success && res.device) {
      setActiveMdChallenge(null);
      setMdVerifyInput('');
      setHandoffTargetId(res.device.id);
      setMdPairingMsg(`Paired "${res.device.label}" with authenticated session token (in-memory only).`);
    } else {
      setMdPairingMsg(res.error || 'Pairing failed.');
    }
  };

  const handleManualSync = async () => {
    setSyncFeedback(null);
    const res = await multiDeviceManager.runManualSync();
    if (res.success) {
      setSyncFeedback(`Synchronized ${res.syncedCount} consented record(s).`);
    } else {
      setSyncFeedback(res.error || 'Sync paused or failed.');
    }
  };

  const handleProposeHandoff = async (e: React.FormEvent) => {
    e.preventDefault();
    setHandoffStatusMsg(null);
    const targetId = handoffTargetId || pairedDevices.find(d => d.status === 'online')?.id || '';
    if (!targetId || !handoffTitle.trim()) {
      setHandoffStatusMsg('Select an online paired device and enter a task title.');
      return;
    }
    const res = await multiDeviceManager.proposeTaskHandoff({
      targetDeviceId: targetId,
      title: handoffTitle,
      description: handoffDesc || 'Cross-device user-approved task proposal.',
      actionCategory: handoffCategory,
      proposedAction: handoffAction.trim() || undefined,
    });
    if (res.success) {
      setHandoffTitle('');
      setHandoffDesc('');
      setHandoffAction('');
      setHandoffStatusMsg('Task handoff queued — requires explicit acceptance on target device.');
    } else {
      setHandoffStatusMsg(res.error || 'Handoff rejected.');
    }
  };

  const getPlatformIcon = (id: string) => {
    switch (id) {
      case 'windows': return <Laptop className="w-4 h-4 text-cyan-400" />;
      case 'macos': return <Apple className="w-4 h-4 text-purple-400" />;
      case 'linux': return <Terminal className="w-4 h-4 text-emerald-400" />;
      case 'android': return <Smartphone className="w-4 h-4 text-amber-400" />;
      case 'ios': return <Tablet className="w-4 h-4 text-blue-400" />;
      default: return <Globe className="w-4 h-4 text-slate-300" />;
    }
  };

  const capabilityLabels: Record<string, { title: string; desc: string }> = {
    'sys.info': { title: 'Read System Information', desc: 'OS release, CPU count, RAM statistics, hostname.' },
    'fs.list': { title: 'List User-Approved Folders', desc: 'Directory traversal within approved user paths.' },
    'fs.read': { title: 'Read User-Selected Files', desc: 'Securely read text contents of user files.' },
    'fs.create': { title: 'Create Files in Approved Locations', desc: 'Write new files to designated sandbox folders.' },
    'app.open': { title: 'Launch Approved Applications', desc: 'Open pre-approved local system binaries.' },
    'notify.send': { title: 'Display Desktop Notifications', desc: 'Send native OS banner alerts.' },
  };

  const activeDeviceCount = pairedDevices.filter(d => d.status === 'online').length;
  const pendingHandoffCount = handoffs.filter(h => h.status === 'pending_acceptance').length;

  return (
    <div className="space-y-6">
      {/* View Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-bold text-white tracking-tight">
              Multi-Device Intelligence & Device Hub
            </h1>
            <span className="text-xs font-mono text-cyan-400">
              Phase 9 Hub · Phase 5 Companion
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Local-first device pairing, opt-in synchronization (disabled by default), target-gated task handoffs &amp; desktop companion
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setIsMdDiagnosticsOpen(true)}
            className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Phase 9 Diagnostics (13)</span>
          </button>
          <button
            onClick={() => setIsDiagnosticsOpen(true)}
            className="px-3 py-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-500/40 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Companion Diagnostics</span>
          </button>
        </div>
      </div>

      {/* Section Navigation */}
      <div className="flex items-center gap-1.5 p-1 bg-slate-900/80 border border-slate-800 rounded-xl overflow-x-auto">
        {[
          { id: 'hub', label: `Device Hub (${activeDeviceCount})`, icon: <Share2 className="w-3.5 h-3.5" /> },
          { id: 'sync', label: `Sync Engine (${syncConsent.enabled ? 'Opted In' : 'Off'})`, icon: <RefreshCw className="w-3.5 h-3.5" /> },
          { id: 'handoff', label: `Task Handoff (${pendingHandoffCount})`, icon: <Send className="w-3.5 h-3.5" /> },
          { id: 'companion', label: `Desktop Companion (${isPaired ? 'Paired' : 'Unpaired'})`, icon: <Lock className="w-3.5 h-3.5" /> },
          { id: 'capabilities', label: 'Platform Matrix', icon: <Cpu className="w-3.5 h-3.5" /> },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveSection(tab.id as HubSectionTab)}
            className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeSection === tab.id
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* ========================================== */}
      {/* TAB 1: PHASE 9 PAIRED DEVICES & HUB        */}
      {/* ========================================== */}
      {activeSection === 'hub' && (
        <div className="space-y-6">
          {/* Ephemeral Relay Disclosure Banner */}
          <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px] text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              <strong className="text-cyan-300">Ephemeral Relay Mode:</strong>{' '}
              The Express hub holds pairing challenges, active device session tokens, and transient sync cache in process RAM only. Restarting or redeploying the server clears remote relay sessions (requiring re-pairing), while your browser IndexedDB memory and preferences remain local.
            </span>
            <span className="font-mono text-amber-300 shrink-0">ephemeral_in_memory</span>
          </div>
          {/* Summary Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-slate-900/85 border border-slate-800">
              <span className="text-[11px] text-slate-400 block">This Device Runtime</span>
              <span className="text-sm font-bold text-white mt-0.5 block truncate">{currentDevice.label}</span>
              <span className="text-[11px] font-mono text-cyan-400 mt-1 block">
                {currentDevice.platform} · {currentDevice.environmentTier}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-slate-900/85 border border-slate-800">
              <span className="text-[11px] text-slate-400 block">Local AI Isolation</span>
              <span className="text-sm font-bold text-white mt-0.5 block truncate">{currentDevice.localAIRuntimeSummary}</span>
              <span className="text-[11px] font-mono text-slate-400 mt-1 block">Zero silent cloud fallback</span>
            </div>
            <div className="p-4 rounded-xl bg-slate-900/85 border border-slate-800">
              <span className="text-[11px] text-slate-400 block">Paired Remote Devices</span>
              <span className="text-lg font-bold text-white font-mono tabular-nums mt-0.5 block">
                {activeDeviceCount} active / {pairedDevices.length} total
              </span>
              <span className="text-[11px] font-mono text-emerald-400 mt-1 block">In-memory bearer tokens only</span>
            </div>
            <div className="p-4 rounded-xl bg-slate-900/85 border border-slate-800">
              <span className="text-[11px] text-slate-400 block">Synchronization State</span>
              <span className={`text-sm font-bold font-mono mt-0.5 block ${syncConsent.enabled ? 'text-emerald-400' : 'text-slate-300'}`}>
                {syncConsent.enabled ? `Opt-In (${syncStatus.state})` : 'Disabled by Default'}
              </span>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums mt-1 block">
                {syncStatus.lastSyncAt ? `Last sync ${new Date(syncStatus.lastSyncAt).toLocaleTimeString()}` : 'Never synced'}
              </span>
            </div>
          </div>

          {/* Current Device Identity & Pair New Device Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Current Device Card */}
            <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  {getPlatformIcon(currentDevice.platform)}
                  <div>
                    <h2 className="text-sm font-bold text-white">Local Device Identity</h2>
                    <p className="text-[11px] text-slate-400 font-mono">ID: {currentDevice.id}</p>
                  </div>
                </div>
                <span className={`text-xs font-mono ${currentDevice.status === 'online' ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {currentDevice.status === 'online' ? '● Online' : '● Offline'}
                </span>
              </div>

              <form onSubmit={handleSaveDeviceLabel} className="flex items-center gap-2">
                <input
                  type="text"
                  value={editingLabel}
                  onChange={e => setEditingLabel(e.target.value)}
                  maxLength={64}
                  className="flex-1 px-3 py-2 text-xs bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                  placeholder="Label this device..."
                />
                <button
                  type="submit"
                  className="px-3 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors"
                >
                  Save Label
                </button>
              </form>

              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] space-y-1.5 text-slate-300">
                <p className="font-semibold text-cyan-300">Honest Capability Boundary:</p>
                <p>{currentDevice.capabilities.capabilityNote}</p>
                <p className="text-slate-400">
                  Each paired device prefers its own local AI runtime, hardware limits, and IndexedDB storage. Mobile browsers never claim native OS control.
                </p>
              </div>
            </div>

            {/* Explicit User-Initiated Pairing Card */}
            <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Key className="w-4 h-4 text-cyan-400" />
                  <h2 className="text-sm font-bold text-white">Pair Additional Device</h2>
                </div>
                <span className="text-[11px] font-mono text-slate-400">Short-lived 6-digit challenge</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={newDeviceLabel}
                  onChange={e => setNewDeviceLabel(e.target.value)}
                  placeholder="Device label"
                  className="px-3 py-2 text-xs bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                />
                <select
                  value={newDevicePlatform}
                  onChange={e => setNewDevicePlatform(e.target.value as DevicePlatformType)}
                  className="px-2.5 py-2 text-xs bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                >
                  <option value="android">Android</option>
                  <option value="ios">iPhone / iPad</option>
                  <option value="windows">Windows</option>
                  <option value="macos">macOS</option>
                  <option value="linux">Linux</option>
                  <option value="browser">Browser Sandbox</option>
                </select>
                <select
                  value={newDeviceTier}
                  onChange={e => setNewDeviceTier(e.target.value as RuntimeEnvironmentTier)}
                  className="px-2.5 py-2 text-xs bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                >
                  <option value="mobile_browser">Mobile Browser</option>
                  <option value="desktop_companion">Desktop Companion</option>
                  <option value="browser_only">Browser Only</option>
                  <option value="future_native_mobile">Future Native Mobile</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleCreateMdChallenge}
                  className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <Key className="w-3.5 h-3.5" />
                  <span>Generate Pairing Challenge</span>
                </button>
              </div>

              {activeMdChallenge && (
                <div className="p-4 rounded-xl bg-cyan-950/30 border border-cyan-500/40 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-cyan-300">
                      Challenge Code ({activeMdChallenge.serverBacked ? 'Server Hub' : 'Local Mode'})
                    </span>
                    <span className="font-mono text-lg font-bold text-white tracking-widest">
                      {activeMdChallenge.code}
                    </span>
                  </div>
                  <form onSubmit={handleCompleteMdPairing} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={mdVerifyInput}
                      onChange={e => setMdVerifyInput(e.target.value)}
                      placeholder="Confirm 6-digit code..."
                      maxLength={6}
                      className="flex-1 px-3 py-1.5 text-xs font-mono bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors"
                    >
                      Verify &amp; Pair
                    </button>
                  </form>
                </div>
              )}

              {mdPairingMsg && (
                <p className="text-xs text-cyan-300 font-mono bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-2">
                  {mdPairingMsg}
                </p>
              )}
            </div>
          </div>

          {/* Paired Devices List */}
          <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-bold text-white">Paired Devices &amp; Per-Device Permissions</h2>
              <span className="text-xs font-mono text-slate-400">Unknown devices never auto-pair</span>
            </div>

            {pairedDevices.length === 0 ? (
              <div className="p-6 text-center rounded-xl bg-slate-950/50 border border-slate-800 space-y-1">
                <p className="text-xs font-semibold text-slate-300">No remote devices paired yet</p>
                <p className="text-[11px] text-slate-500">
                  Use the explicit challenge workflow above to pair a trusted desktop, laptop, or mobile browser.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {pairedDevices.map(dev => (
                  <div key={dev.id} className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {getPlatformIcon(dev.platform)}
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-white">{dev.label}</span>
                            {dev.isSimulated && (
                              <span className="text-[10px] font-mono text-amber-300">[Simulated Device]</span>
                            )}
                            <span className={`text-[11px] font-mono ${
                              dev.status === 'online'
                                ? 'text-emerald-400'
                                : dev.status === 'revoked'
                                ? 'text-red-400'
                                : 'text-amber-400'
                            }`}>
                              ● {dev.status}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                            {dev.platform} · {dev.environmentTier} · {dev.localAIRuntimeSummary}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {dev.status === 'online' && (
                          <button
                            onClick={() => multiDeviceManager.disconnectDevice(dev.id)}
                            className="px-2.5 py-1 text-[11px] text-amber-300 bg-amber-950/40 hover:bg-amber-900/50 border border-amber-500/30 rounded-lg transition-colors"
                          >
                            Disconnect
                          </button>
                        )}
                        {dev.status !== 'revoked' && (
                          <button
                            onClick={() => multiDeviceManager.revokeDevice(dev.id)}
                            className="px-2.5 py-1 text-[11px] text-red-300 bg-red-950/40 hover:bg-red-900/50 border border-red-500/30 rounded-lg transition-colors"
                          >
                            Revoke Token
                          </button>
                        )}
                        <button
                          onClick={() => multiDeviceManager.removeDevice(dev.id)}
                          className="px-2.5 py-1 text-[11px] text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    {/* Per-device permissions */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-800/80">
                      {(
                        [
                          ['syncConversations', 'Sync Chats'],
                          ['syncPreferences', 'Sync Prefs'],
                          ['syncTasks', 'Sync Tasks'],
                          ['syncMemories', 'Sync Memory'],
                          ['receiveTaskHandoffs', 'Receive Handoffs'],
                        ] as Array<[keyof Omit<DevicePermissionSet, 'remoteExecutionRequiresApproval'>, string]>
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          onClick={() => multiDeviceManager.updateDevicePermission(dev.id, key, !dev.permissions[key])}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono border text-left transition-colors ${
                            dev.permissions[key]
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                              : 'bg-slate-900 text-slate-400 border-slate-800'
                          }`}
                        >
                          {dev.permissions[key] ? '✓ ' : '✕ '}
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pairing History */}
          {pairingHistory.length > 0 && (
            <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-cyan-400" />
                <h2 className="text-sm font-bold text-white">Pairing &amp; Session History</h2>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-1.5 font-mono text-[11px]">
                {pairingHistory.slice(0, 15).map(item => (
                  <div key={item.id} className="flex items-center justify-between gap-3 py-1 border-b border-slate-800/70 last:border-0">
                    <span className="text-slate-300 truncate">
                      <strong className="text-cyan-300">[{item.event}]</strong> {item.deviceLabel} — {item.details}
                    </span>
                    <span className="text-slate-500 tabular-nums shrink-0">
                      {new Date(item.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 2: OPTIONAL SYNCHRONIZATION ENGINE     */}
      {/* ========================================== */}
      {activeSection === 'sync' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
              <div>
                <h2 className="text-base font-bold text-white">
                  Opt-In Multi-Device Synchronization Engine
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Disabled by default. Synchronization occurs only with explicit consent for approved non-private scopes.
                </p>
              </div>

              <div className="flex items-center gap-2">
                {!syncConsent.enabled ? (
                  <button
                    onClick={() => multiDeviceManager.enableSync()}
                    className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors"
                  >
                    Opt In &amp; Enable Sync
                  </button>
                ) : (
                  <>
                    <button
                      onClick={handleManualSync}
                      className="px-3 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Run Manual Sync</span>
                    </button>
                    <button
                      onClick={() => multiDeviceManager.disableAndDeleteSyncedData()}
                      className="px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Disable &amp; Delete Synced Data</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {syncFeedback && (
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-cyan-300">
                {syncFeedback}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Approved Scopes */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  User-Approved Sync Scopes
                </h3>
                <div className="space-y-2">
                  {(
                    [
                      ['conversations', 'User-Approved Conversation History'],
                      ['preferences', 'Voice, Theme & Assistant Preferences'],
                      ['tasks', 'Approved Task Plan History'],
                      ['memories', 'Selected Local Memory Facts'],
                      ['deviceMetadata', 'Device Identity & Capability Metadata'],
                    ] as Array<[SyncScopeKey, string]>
                  ).map(([scopeKey, desc]) => (
                    <label
                      key={scopeKey}
                      className="flex items-center justify-between gap-2 text-xs text-slate-300 cursor-pointer py-1"
                    >
                      <span>{desc}</span>
                      <input
                        type="checkbox"
                        checked={syncConsent.scopes[scopeKey]}
                        onChange={e => multiDeviceManager.updateSyncScope(scopeKey, e.target.checked)}
                        className="accent-cyan-400"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Excluded By Default & Conflict Strategy */}
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-4">
                <div className="space-y-2">
                  <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                    Strictly Excluded By Default (Never Synced)
                  </h3>
                  <ul className="space-y-1 text-xs text-slate-400">
                    {syncConsent.excludedByDefault.map(item => (
                      <li key={item} className="flex items-center gap-1.5">
                        <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-800 space-y-2">
                  <label className="text-xs font-semibold text-white block">
                    Conflict Detection &amp; Resolution Policy
                  </label>
                  <select
                    value={syncConsent.conflictStrategy}
                    onChange={e =>
                      multiDeviceManager.setConflictStrategy(
                        e.target.value as 'manual_review' | 'newest_wins' | 'keep_local'
                      )
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-900 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                  >
                    <option value="manual_review">Manual Review (Require explicit decision)</option>
                    <option value="newest_wins">Newest Timestamp Wins</option>
                    <option value="keep_local">Always Keep Local Device Version</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Pending Conflicts */}
            {conflicts.length > 0 && (
              <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/30 space-y-3">
                <div className="flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-amber-400" />
                  <h3 className="text-xs font-bold text-white">Sync Conflicts ({conflicts.length})</h3>
                </div>
                <div className="space-y-2">
                  {conflicts.map(c => (
                    <div key={c.id} className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-mono text-amber-300">{c.recordId}</span>
                        <p className="text-[11px] text-slate-400">
                          Local: &quot;{c.localVersion.summary}&quot; vs Incoming: &quot;{c.incomingVersion.summary}&quot;
                        </p>
                      </div>
                      {c.resolution === 'pending' ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => multiDeviceManager.resolveConflict(c.id, 'kept_local')}
                            className="px-2.5 py-1 text-[11px] bg-slate-800 hover:bg-slate-700 text-white rounded"
                          >
                            Keep Local
                          </button>
                          <button
                            onClick={() => multiDeviceManager.resolveConflict(c.id, 'accepted_incoming')}
                            className="px-2.5 py-1 text-[11px] bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded"
                          >
                            Accept Incoming
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] font-mono text-emerald-400">Resolved: {c.resolution}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Synced Record Ledger */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">Synchronized Records ({syncedRecords.length})</span>
                <span className="font-mono text-slate-400 tabular-nums">Retry attempts: {syncStatus.retryAttempts}</span>
              </div>
              {syncedRecords.length === 0 ? (
                <p className="text-xs text-slate-500 p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                  No synchronized records stored.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5">
                  {syncedRecords.map(rec => (
                    <div key={rec.id} className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3 text-xs">
                      <span className="text-slate-200 truncate">
                        <strong className="font-mono text-cyan-400">[{rec.scope}]</strong> {rec.summary}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
                        #{rec.contentHash}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 3: CROSS-DEVICE TASK HANDOFF           */}
      {/* ========================================== */}
      {activeSection === 'handoff' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Propose Task Handoff */}
            <form onSubmit={handleProposeHandoff} className="rounded-2xl bg-slate-900/85 border border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Send className="w-4 h-4 text-cyan-400" />
                  <h2 className="text-sm font-bold text-white">Propose Cross-Device Task Handoff</h2>
                </div>
                <span className="text-[11px] font-mono text-amber-300">Target Acceptance Required</span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Target Paired Device</label>
                  <select
                    value={handoffTargetId}
                    onChange={e => setHandoffTargetId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                  >
                    <option value="">Select paired device...</option>
                    {pairedDevices
                      .filter(d => d.status === 'online')
                      .map(d => (
                        <option key={d.id} value={d.id}>
                          {d.label} ({d.platform})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Task Title</label>
                  <input
                    type="text"
                    value={handoffTitle}
                    onChange={e => setHandoffTitle(e.target.value)}
                    placeholder="e.g., Continue local code summary on workstation"
                    className="w-full px-3 py-2 text-xs bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Action Category &amp; Safety Gate</label>
                  <select
                    value={handoffCategory}
                    onChange={e => setHandoffCategory(e.target.value as CrossDeviceHandoffTask['actionCategory'])}
                    className="w-full px-3 py-2 text-xs bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                  >
                    <option value="reasoning">Local Reasoning / Summary</option>
                    <option value="task_plan">Structured Task Plan Draft</option>
                    <option value="phase6_desktop_action">Phase 6 Desktop Action (Strict Target Approval)</option>
                    <option value="phase7_mcp_tool">Phase 7 MCP Tool Proposal (Strict Target Approval)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-slate-400 block mb-1">Description / Context</label>
                  <textarea
                    rows={2}
                    value={handoffDesc}
                    onChange={e => setHandoffDesc(e.target.value)}
                    placeholder="Explain what the receiving device should review..."
                    className="w-full px-3 py-2 text-xs bg-slate-950 text-white border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                  />
                </div>

                {(handoffCategory === 'phase6_desktop_action' || handoffCategory === 'phase7_mcp_tool') && (
                  <div>
                    <label className="text-[11px] text-amber-300 block mb-1">
                      Proposed Action Target (Gated by Phase 6/7 Confirmation on Target Device)
                    </label>
                    <input
                      type="text"
                      value={handoffAction}
                      onChange={e => setHandoffAction(e.target.value)}
                      placeholder="e.g., fs.list ~/Projects"
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-950 text-white border border-amber-500/40 rounded-lg focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors"
              >
                Send Handoff Proposal
              </button>

              {handoffStatusMsg && (
                <p className="text-xs font-mono text-cyan-300 bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2">
                  {handoffStatusMsg}
                </p>
              )}
            </form>

            {/* Handoff Queue & Approval Inbox */}
            <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h2 className="text-sm font-bold text-white">Handoff Queue &amp; Approval Log</h2>
                <span className="text-xs font-mono text-slate-400">{handoffs.length} total</span>
              </div>

              {handoffs.length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-500">
                  No task handoffs proposed yet. Remote actions never execute without receiving-device acceptance.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto">
                  {handoffs.map(task => (
                    <div key={task.id} className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold text-white block">{task.title}</span>
                          <span className="text-[11px] font-mono text-slate-400">
                            {task.sourceDeviceLabel} → {task.targetDeviceLabel} · {task.actionCategory}
                          </span>
                        </div>
                        <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                          task.status === 'accepted' || task.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : task.status === 'rejected' || task.status === 'blocked_unauthorized'
                            ? 'bg-red-500/15 text-red-300 border-red-500/40'
                            : task.status === 'cancelled'
                            ? 'bg-slate-800 text-slate-400 border-slate-700'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                        }`}>
                          {task.status}
                        </span>
                      </div>

                      {task.description && <p className="text-[11px] text-slate-300">{task.description}</p>}
                      {task.proposedAction && (
                        <p className="text-[11px] font-mono text-amber-300">Action: {task.proposedAction} (Phase 6/7 Gate)</p>
                      )}

                      {task.status === 'pending_acceptance' && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            onClick={() => multiDeviceManager.respondToHandoff(task.id, 'accept', 'Approved on target')}
                            className="px-2.5 py-1 text-[11px] font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded"
                          >
                            Accept on Target
                          </button>
                          <button
                            onClick={() => multiDeviceManager.respondToHandoff(task.id, 'reject', 'Declined by user')}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-500 rounded"
                          >
                            Reject
                          </button>
                          <button
                            onClick={() => multiDeviceManager.respondToHandoff(task.id, 'cancel', 'Cancelled by sender')}
                            className="px-2.5 py-1 text-[11px] text-slate-300 bg-slate-800 hover:bg-slate-700 rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 4: PRESERVED PHASE 5 DESKTOP COMPANION */}
      {/* ========================================== */}
      {activeSection === 'companion' && (
        <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-6 space-y-6 holo-border">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
                isPaired
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : bridgeStatus.connected
                  ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
              }`}>
                {isPaired ? <Lock className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  {isPaired ? `Connected & Paired (${deviceIdentity})` : bridgeStatus.connected ? 'Companion Online · Unpaired' : 'Companion Daemon Offline'}
                </h2>
                <p className="text-xs text-slate-400">
                  {isPaired
                    ? 'Cryptographic session token active. Localhost IPC secured.'
                    : bridgeStatus.connected
                    ? 'Local daemon detected on port 3000/9876. Initiate pairing to authorize.'
                    : 'Start companion daemon or run local full-stack server to enable desktop bridge.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => desktopBridge.checkConnection()}
                className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
                <span>Probe Connection</span>
              </button>

              {isPaired && (
                <button
                  onClick={handleDisconnect}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Revoke &amp; Disconnect</span>
                </button>
              )}
            </div>
          </div>

          {!isPaired && bridgeStatus.connected && (
            <div className="p-5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-4 max-w-xl mx-auto">
              <div className="text-center space-y-1">
                <h3 className="text-sm font-bold text-white">Explicit User-Initiated Pairing</h3>
                <p className="text-xs text-slate-400">
                  Generate a short-lived challenge code from the companion daemon to establish a secure session token.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3 justify-center">
                <button
                  onClick={handleRequestChallenge}
                  disabled={pairingLoading}
                  className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <Key className="w-3.5 h-3.5" />
                  <span>{pairingLoading ? 'Generating...' : 'Generate Pairing Challenge'}</span>
                </button>
              </div>

              {challengeCode && (
                <div className="p-4 rounded-xl bg-cyan-950/40 border border-cyan-500/40 text-center space-y-3">
                  <span className="text-xs text-cyan-300 font-medium block">Pairing Challenge Code (Valid 5 mins):</span>
                  <span className="text-2xl font-mono font-bold text-white tracking-widest bg-slate-950 px-4 py-2 rounded-lg border border-cyan-500/30 inline-block">
                    {challengeCode}
                  </span>

                  <form onSubmit={handleVerifyPairing} className="flex items-center gap-2 max-w-sm mx-auto pt-2">
                    <input
                      type="text"
                      value={pairingInput}
                      onChange={e => setPairingInput(e.target.value)}
                      placeholder="Enter challenge code..."
                      maxLength={6}
                      className="flex-1 px-3 py-2 text-xs bg-slate-950 text-white font-mono tracking-wider border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
                    />
                    <button
                      type="submit"
                      disabled={pairingLoading || !pairingInput.trim()}
                      className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-lg transition-colors"
                    >
                      Authorize
                    </button>
                  </form>
                </div>
              )}

              {pairingError && (
                <div className="p-3 rounded-lg bg-red-950/40 border border-red-500/30 text-xs text-red-300 text-center">
                  {pairingError}
                </div>
              )}
            </div>
          )}

          {isPaired && (
            <div className="space-y-4 pt-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-sm font-bold text-white">Granular Permission Manager</h3>
                </div>
                <span className="text-xs font-mono text-emerald-400">All capabilities securely governed</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {Object.entries(permissions).map(([capKey, state]) => {
                  const info = capabilityLabels[capKey] || { title: capKey, desc: 'System capability' };
                  return (
                    <div key={capKey} className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-semibold text-white">{info.title}</span>
                          <span className="text-[10px] font-mono text-slate-500">{capKey}</span>
                        </div>
                        <p className="text-[11px] text-slate-400">{info.desc}</p>
                      </div>

                      <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800/80">
                        {(['granted', 'prompt', 'denied'] as const).map(s => (
                          <button
                            key={s}
                            onClick={() => handlePermissionChange(capKey, s)}
                            className={`flex-1 py-1 text-[10px] font-mono uppercase rounded transition-colors border ${
                              state === s
                                ? s === 'granted'
                                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50 font-semibold'
                                  : s === 'prompt'
                                  ? 'bg-amber-500/20 text-amber-400 border-amber-500/50 font-semibold'
                                  : 'bg-red-500/20 text-red-400 border-red-500/50 font-semibold'
                                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {isPaired && auditLogs.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-purple-400" />
                  <h3 className="text-sm font-bold text-white">Auditable Security &amp; Activity Logs</h3>
                </div>
                <span className="text-xs font-mono text-slate-400">{auditLogs.length} events recorded</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 font-mono text-[11px] max-h-48 overflow-y-auto space-y-1.5">
                {auditLogs.map(log => (
                  <div key={log.id} className="flex items-center justify-between gap-4 py-1 border-b border-slate-900 last:border-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-500 shrink-0">{new Date(log.timestamp).toLocaleTimeString()}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] uppercase border shrink-0 ${
                        log.level === 'success'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                          : log.level === 'warning'
                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                          : log.level === 'error'
                          ? 'bg-red-500/10 text-red-400 border-red-500/30'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}>
                        {log.type}
                      </span>
                      <span className="text-slate-300 truncate">{log.message}</span>
                    </div>
                    {log.origin && <span className="text-[10px] text-slate-500 shrink-0">{log.origin}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================== */}
      {/* TAB 5: PLATFORM CAPABILITIES & HARDWARE    */}
      {/* ========================================== */}
      {activeSection === 'capabilities' && (
        <div className="space-y-6">
          {/* Host Hardware Profile */}
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-cyan-400" />
                <h2 className="text-sm font-semibold text-white">Current Host Hardware Profile</h2>
              </div>
              <span className="text-xs font-mono text-cyan-400">
                Detected: {bridgeStatus.osDetected}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="text-[11px] text-slate-400 block mb-1">CPU Cores</span>
                <span className="text-sm font-bold text-white font-mono tabular-nums">{specs.cores} Cores</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="text-[11px] text-slate-400 block mb-1">System Memory</span>
                <span className="text-sm font-bold text-white font-mono tabular-nums">{specs.memoryGB}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="text-[11px] text-slate-400 block mb-1">WebGPU Compute</span>
                <span className="text-sm font-bold font-mono flex items-center gap-1 text-emerald-400">
                  <Zap className="w-3.5 h-3.5" />
                  <span>{specs.webGpuSupported ? 'Available' : 'Fallback'}</span>
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="text-[11px] text-slate-400 block mb-1">Network State</span>
                <span className={`text-sm font-bold font-mono flex items-center gap-1 ${specs.isOnline ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {specs.isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                  <span>{specs.isOnline ? 'Online' : 'Offline'}</span>
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="text-[11px] text-slate-400 block mb-1">Display Dimensions</span>
                <span className="text-sm font-bold text-white font-mono tabular-nums">{specs.screenWidth}x{specs.screenHeight}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="text-[11px] text-slate-400 block mb-1">Companion Status</span>
                <span className={`text-sm font-bold font-mono ${isPaired ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {isPaired ? 'Paired & Secure' : bridgeStatus.connected ? 'Online' : 'Disconnected'}
                </span>
              </div>
            </div>
          </div>

          {/* Multi-Device Capability Separation Matrix */}
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-white">Multi-Device Capability Boundaries</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Clear separation between browser-only sandboxes, desktop companions, mobile browsers, and future native mobile apps
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {PLATFORM_CAPABILITY_MATRIX.map(row => (
                <div key={row.platformId} className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                  <div className="flex items-center gap-2">
                    {getPlatformIcon(row.platformId)}
                    <h3 className="text-xs font-bold text-white">{row.label}</h3>
                  </div>

                  <p className="text-[11px] text-cyan-300">{row.localAINote}</p>

                  <div className="space-y-1.5 text-[11px]">
                    {row.browserOnlyCapabilities.length > 0 && (
                      <div>
                        <span className="font-semibold text-slate-300">Browser-Only: </span>
                        <span className="text-slate-400">{row.browserOnlyCapabilities.join(' · ')}</span>
                      </div>
                    )}
                    {row.nativeDesktopCompanionCapabilities.length > 0 && (
                      <div>
                        <span className="font-semibold text-emerald-300">Desktop Companion: </span>
                        <span className="text-slate-400">{row.nativeDesktopCompanionCapabilities.join(' · ')}</span>
                      </div>
                    )}
                    {row.mobileBrowserCapabilities.length > 0 && (
                      <div>
                        <span className="font-semibold text-amber-300">Mobile Browser: </span>
                        <span className="text-slate-400">{row.mobileBrowserCapabilities.join(' · ')}</span>
                      </div>
                    )}
                    {row.futureNativeMobileCapabilities.length > 0 && (
                      <div>
                        <span className="font-semibold text-purple-300">Future Native Mobile: </span>
                        <span className="text-slate-400">{row.futureNativeMobileCapabilities.join(' · ')}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Original Platform Selector Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {PLATFORM_SPECS.map(platform => {
              const isSelected = platform.id === selectedPlatformId;
              return (
                <button
                  key={platform.id}
                  onClick={() => setSelectedPlatformId(platform.id)}
                  className={`p-4 rounded-xl border text-left transition-all ${
                    isSelected
                      ? 'bg-slate-900 border-cyan-500/80 holo-border-active'
                      : 'bg-slate-900/40 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    {getPlatformIcon(platform.id)}
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                        platform.status === 'supported_browser'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                          : 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
                      }`}
                    >
                      {platform.status === 'supported_browser' ? 'Browser Ready' : 'Mobile Web'}
                    </span>
                  </div>
                  <h3 className="text-xs font-semibold text-white leading-tight">{platform.name}</h3>
                </button>
              );
            })}
          </div>

          {/* Selected Platform Detailed Architecture */}
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-800 flex items-center justify-center">
                  {getPlatformIcon(selectedPlatform.id)}
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">{selectedPlatform.name}</h3>
                  <p className="text-xs text-slate-400">Target Platform Runtime Architecture</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                <span className="text-xs font-semibold text-cyan-400 uppercase tracking-wider">
                  Local Inference Stack
                </span>
                <p className="text-sm font-medium text-white">{selectedPlatform.localEngineSupport}</p>
                <p className="text-xs text-slate-400 mt-1">
                  Supports zero-cloud offline intelligence via quantized weights (GGUF, safetensors).
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                <span className="text-xs font-semibold text-purple-400 uppercase tracking-wider">
                  Hardware Acceleration
                </span>
                <p className="text-sm font-medium text-white">{selectedPlatform.hardwareAcceleration}</p>
                <p className="text-xs text-slate-400 mt-1">
                  Direct access to system GPU/NPU for zero latency tokens/sec offline inference.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">
                  Screen &amp; Vision Access
                </span>
                <p className="text-sm font-medium text-white">{selectedPlatform.screenAccess}</p>
                <p className="text-xs text-slate-400 mt-1">
                  Consent-gated display sharing with explicit user permission.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                <span className="text-xs font-semibold text-amber-400 uppercase tracking-wider">
                  Secure IPC Bridge Protocol (Phase 5)
                </span>
                <p className="text-sm font-medium text-white">{selectedPlatform.ipcBridgeProtocol}</p>
                <p className="text-xs text-slate-400 mt-1">
                  Bi-directional low-latency socket between web dashboard and secure native system companion.
                </p>
              </div>
            </div>

            <div className="p-5 rounded-xl bg-slate-950/80 border border-slate-800">
              <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-3">
                Offline Setup &amp; Local Model Deployment Guide
              </h4>
              <ol className="space-y-2.5">
                {selectedPlatform.installGuide.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-300">
                    <span className="w-5 h-5 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-mono text-[10px] text-cyan-400 shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* Phase 5 Automated Companion Diagnostics Modal */}
      <CompanionDiagnosticsModal
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />

      {/* Phase 9 Multi-Device & Sync Diagnostics Modal */}
      <MultiDeviceDiagnosticsModal
        isOpen={isMdDiagnosticsOpen}
        onClose={() => setIsMdDiagnosticsOpen(false)}
      />
    </div>
  );
};
