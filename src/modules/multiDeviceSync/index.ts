/**
 * Multi-Device Intelligence & Secure Synchronization Module — Phase 9
 *
 * Key Guarantees:
 * - Zero mandatory cloud dependencies; local-first AI per device
 * - Synchronization disabled by default (opt-in explicit user consent only)
 * - Active session bearer tokens stored strictly in JS memory (never localStorage/sessionStorage)
 * - Excluded by default: screenshots, indexed documents, credentials, and private files
 * - Replay protection (single-use nonces + timestamps) on authenticated server calls
 * - Target-device approval gate + Phase 6/7 gate mandatory for cross-device task handoffs
 */

import {
  CrossDeviceHandoffTask,
  DeviceCapabilityMatrix,
  DevicePermissionSet,
  DevicePlatformType,
  MultiDeviceCapabilityMatrixRow,
  PairedDeviceRecord,
  PairingChallengeInfo,
  PairingHistoryEntry,
  RuntimeEnvironmentTier,
  SyncConflict,
  SyncConsentConfig,
  SyncRecordEnvelope,
  SyncScopeKey,
  SyncStatusSummary,
} from '../../types';
import { activityLogger } from '../activityLogger';
import { desktopBridge } from '../desktopBridge';
import { localAIManager } from '../localAIManager';
import { localMemory } from '../localMemory';
import { taskPlanner } from '../taskPlanner';
import { redactSensitiveObject, redactSensitiveText } from '../../utils/redact';

export { redactSensitiveObject, redactSensitiveText };

const MD_STORAGE_KEY = 'nexus_multidevice_state_v1';
const ALLOWED_SYNC_SCOPES: ReadonlyArray<SyncScopeKey> = [
  'conversations',
  'preferences',
  'tasks',
  'memories',
  'deviceMetadata',
];
const DISALLOWED_SYNC_SCOPES = new Set([
  'screenshots',
  'documents',
  'credentials',
  'private_files',
]);

export const PLATFORM_CAPABILITY_MATRIX: MultiDeviceCapabilityMatrixRow[] = [
  {
    platformId: 'windows',
    label: 'Windows Desktop & Laptop (10/11)',
    browserOnlyCapabilities: [
      'Local Web UI & IndexedDB memory',
      'Browser Web Speech voice I/O',
      'Consent-gated getDisplayMedia capture',
      'Direct localhost Ollama connection (CORS enabled)',
    ],
    nativeDesktopCompanionCapabilities: [
      'Authenticated localhost IPC bridge',
      'Phase 6 allowlisted folder listing & file creation',
      'Approved app launcher & desktop notifications',
      'Hardware telemetry (CPU/RAM/OS)',
    ],
    mobileBrowserCapabilities: [],
    futureNativeMobileCapabilities: [],
    localAINote: 'Runs Ollama locally via CPU, CUDA, or DirectML without cloud dependency.',
  },
  {
    platformId: 'macos',
    label: 'macOS Desktop & MacBook (Apple Silicon / Intel)',
    browserOnlyCapabilities: [
      'Local Web UI & IndexedDB memory',
      'Safari/Chromium Web Speech API',
      'Consent-gated screen share & image upload',
      'Direct localhost Ollama inference',
    ],
    nativeDesktopCompanionCapabilities: [
      'Authenticated localhost companion bridge',
      'Phase 6 allowlisted workspace actions',
      'User-approved macOS folder inspection',
      'Approved app & notification triggers',
    ],
    mobileBrowserCapabilities: [],
    futureNativeMobileCapabilities: [],
    localAINote: 'Runs Ollama / MLX locally using Metal Unified Memory.',
  },
  {
    platformId: 'linux',
    label: 'Linux Workstation & Laptop',
    browserOnlyCapabilities: [
      'Privacy-hardened local SPA & IndexedDB',
      'Local screenshot Q&A & Web Speech synthesis',
      'Offline heuristic reasoning engine',
      'Direct Ollama endpoint connectivity',
    ],
    nativeDesktopCompanionCapabilities: [
      'Authenticated localhost companion daemon',
      'Phase 6 path-validated file/folder actions',
      'System info & Wayland/X11 notifications',
      'Modular MCP local stdio/HTTP server support',
    ],
    mobileBrowserCapabilities: [],
    futureNativeMobileCapabilities: [],
    localAINote: 'Native Ollama CPU/ROCm/CUDA daemon on host hardware.',
  },
  {
    platformId: 'android',
    label: 'Android Phone & Tablet',
    browserOnlyCapabilities: [
      'Responsive web workspace & IndexedDB',
      'On-device screenshot upload & visual Q&A',
    ],
    nativeDesktopCompanionCapabilities: [],
    mobileBrowserCapabilities: [
      'Touch-adaptive holographic UI',
      'Browser microphone dictation & TTS playback',
      'Task handoff proposal & approval inbox',
      'Opt-in encrypted hub sync (disabled by default)',
    ],
    futureNativeMobileCapabilities: [
      'Background sync service & push wakeup (Future Native App)',
      'On-device local NPU/SLC runtime packaging (Future Native App)',
      'Android-scoped notification & share-sheet intents (Future Native App)',
    ],
    localAINote:
      'Mobile browsers cannot execute native Android OS actions or inherit laptop Ollama unless explicitly paired over a local trusted endpoint.',
  },
  {
    platformId: 'ios',
    label: 'iPhone & iPad (iOS / iPadOS)',
    browserOnlyCapabilities: [
      'Responsive web workspace & IndexedDB',
      'User-uploaded screenshot & document Q&A',
    ],
    nativeDesktopCompanionCapabilities: [],
    mobileBrowserCapabilities: [
      'Safari responsive UI & Add-to-Home-Screen support',
      'Safari Web Speech dictation & playback',
      'Task handoff review & approval controls',
      'Opt-in consented preference/session sync',
    ],
    futureNativeMobileCapabilities: [
      'iOS Share Extension & Siri Shortcuts handoff (Future Native App)',
      'Keychain-backed device attestation (Future Native App)',
      'Background refresh sync (Future Native App)',
    ],
    localAINote:
      'Browser sandbox only: NEXUS never claims native iOS OS control in Safari. Uses lightweight on-device or explicitly connected host endpoints.',
  },
  {
    platformId: 'browser',
    label: 'Modern Desktop & Mobile Browsers (Sandbox)',
    browserOnlyCapabilities: [
      'IndexedDB multi-turn conversations & knowledge chunks',
      'Web Speech voice assistant & interruption engine',
      'Screenshot upload & privacy-masked getDisplayMedia',
      'Offline heuristic planner & MCP HTTP/SSE tools',
    ],
    nativeDesktopCompanionCapabilities: [
      'Requires explicit Phase 5 Companion pairing on host OS',
    ],
    mobileBrowserCapabilities: [
      'Responsive single-column panels & touch-friendly buttons',
    ],
    futureNativeMobileCapabilities: [
      'Requires native mobile binary beyond browser APIs',
    ],
    localAINote:
      'Operates completely offline in browser storage; local Ollama inference depends on host machine availability.',
  },
];

// Shared secret redaction helpers imported from ../../utils/redact above

function computeContentHash(payload: unknown): string {
  const str = JSON.stringify(payload) || '';
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function detectCurrentPlatform(): {
  platform: DevicePlatformType;
  tier: RuntimeEnvironmentTier;
  defaultLabel: string;
} {
  if (typeof navigator === 'undefined') {
    return { platform: 'browser', tier: 'browser_only', defaultLabel: 'NEXUS Web Node' };
  }
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) {
    return { platform: 'android', tier: 'mobile_browser', defaultLabel: 'Android Mobile Browser' };
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return { platform: 'ios', tier: 'mobile_browser', defaultLabel: 'iOS Safari Browser' };
  }
  if (/Win/i.test(ua)) {
    return {
      platform: 'windows',
      tier: desktopBridge.isPaired() ? 'desktop_companion' : 'browser_only',
      defaultLabel: 'Windows Workstation Browser',
    };
  }
  if (/Mac/i.test(ua)) {
    return {
      platform: 'macos',
      tier: desktopBridge.isPaired() ? 'desktop_companion' : 'browser_only',
      defaultLabel: 'macOS Browser Node',
    };
  }
  if (/Linux/i.test(ua)) {
    return {
      platform: 'linux',
      tier: desktopBridge.isPaired() ? 'desktop_companion' : 'browser_only',
      defaultLabel: 'Linux Browser Node',
    };
  }
  return { platform: 'browser', tier: 'browser_only', defaultLabel: 'Desktop Browser Node' };
}

function buildCapabilityMatrixForTier(
  platform: DevicePlatformType,
  tier: RuntimeEnvironmentTier,
  localAIRunning: boolean
): DeviceCapabilityMatrix {
  const isDesktopCompanion = tier === 'desktop_companion';
  const isMobile = platform === 'android' || platform === 'ios' || tier === 'mobile_browser';

  if (tier === 'future_native_mobile') {
    return {
      localAI: false,
      desktopCompanion: false,
      fileSystemApproval: false,
      screenCapture: false,
      voiceIO: true,
      notifications: false,
      backgroundSync: false,
      capabilityNote: 'Future native mobile capability target; browser access only on current runtime.',
    };
  }

  return {
    localAI: localAIRunning,
    desktopCompanion: isDesktopCompanion,
    fileSystemApproval: isDesktopCompanion,
    screenCapture: !isMobile && typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia),
    voiceIO: typeof window !== 'undefined' && ('speechSynthesis' in window),
    notifications: typeof window !== 'undefined' && 'Notification' in window,
    backgroundSync: false,
    capabilityNote: isDesktopCompanion
      ? 'Desktop browser + authenticated Phase 5/6 local companion bridge.'
      : isMobile
      ? 'Mobile browser sandbox only (no native OS control claimed).'
      : 'Browser-only sandbox (companion not paired).',
  };
}

interface PersistedNonSecretHubState {
  currentDeviceId: string;
  currentDeviceLabel: string;
  pairedDevices: PairedDeviceRecord[];
  pairingHistory: PairingHistoryEntry[];
  syncConsent: SyncConsentConfig;
  syncedRecords: SyncRecordEnvelope[];
  offlineQueue: SyncRecordEnvelope[];
  conflicts: SyncConflict[];
  handoffs: CrossDeviceHandoffTask[];
  lastSyncAt: number | null;
}

const DEFAULT_SYNC_CONSENT: SyncConsentConfig = {
  enabled: false,
  consentedAt: null,
  scopes: {
    conversations: true,
    preferences: true,
    tasks: true,
    memories: true,
    deviceMetadata: true,
  },
  excludedByDefault: [
    'Screenshots & Screen Captures',
    'Indexed Local Documents',
    'API Keys & Bearer Tokens',
    'Private System Files',
  ],
  conflictStrategy: 'manual_review',
};

class MultiDeviceManager {
  // Active bearer tokens remain in memory ONLY (never stored in localStorage/sessionStorage)
  private sessionTokens = new Map<string, string>();
  private localChallenges = new Map<string, PairingChallengeInfo>();
  private listeners: Array<() => void> = [];

  private currentDeviceId = '';
  private currentDeviceLabel = '';
  private pairedDevices: PairedDeviceRecord[] = [];
  private pairingHistory: PairingHistoryEntry[] = [];
  private syncConsent: SyncConsentConfig = { ...DEFAULT_SYNC_CONSENT, scopes: { ...DEFAULT_SYNC_CONSENT.scopes } };
  private syncedRecords: SyncRecordEnvelope[] = [];
  private offlineQueue: SyncRecordEnvelope[] = [];
  private conflicts: SyncConflict[] = [];
  private handoffs: CrossDeviceHandoffTask[] = [];
  private syncState: SyncStatusSummary['state'] = 'disabled';
  private lastSyncAt: number | null = null;
  private lastSyncError: string | null = null;
  private retryAttempts = 0;
  private forceOfflineSimulation = false;

  constructor() {
    this.loadState();
  }

  private loadState() {
    const detected = detectCurrentPlatform();
    try {
      const raw = localStorage.getItem(MD_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedNonSecretHubState>;
        this.currentDeviceId = parsed.currentDeviceId || `dev_local_${Math.random().toString(36).slice(2, 10)}`;
        this.currentDeviceLabel = parsed.currentDeviceLabel || detected.defaultLabel;
        this.pairedDevices = Array.isArray(parsed.pairedDevices) ? parsed.pairedDevices : [];
        this.pairingHistory = Array.isArray(parsed.pairingHistory) ? parsed.pairingHistory : [];
        this.syncConsent = parsed.syncConsent
          ? {
              ...DEFAULT_SYNC_CONSENT,
              ...parsed.syncConsent,
              scopes: { ...DEFAULT_SYNC_CONSENT.scopes, ...(parsed.syncConsent.scopes || {}) },
            }
          : { ...DEFAULT_SYNC_CONSENT, scopes: { ...DEFAULT_SYNC_CONSENT.scopes } };
        this.syncedRecords = Array.isArray(parsed.syncedRecords) ? parsed.syncedRecords : [];
        this.offlineQueue = Array.isArray(parsed.offlineQueue) ? parsed.offlineQueue : [];
        this.conflicts = Array.isArray(parsed.conflicts) ? parsed.conflicts : [];
        this.handoffs = Array.isArray(parsed.handoffs) ? parsed.handoffs : [];
        this.lastSyncAt = parsed.lastSyncAt ?? null;
      } else {
        this.currentDeviceId = `dev_local_${Math.random().toString(36).slice(2, 10)}`;
        this.currentDeviceLabel = detected.defaultLabel;
        this.saveState();
      }
    } catch {
      this.currentDeviceId = `dev_local_${Math.random().toString(36).slice(2, 10)}`;
      this.currentDeviceLabel = detected.defaultLabel;
    }

    this.syncState = this.syncConsent.enabled ? 'idle' : 'disabled';
  }

  private saveState() {
    try {
      const state: PersistedNonSecretHubState = {
        currentDeviceId: this.currentDeviceId,
        currentDeviceLabel: this.currentDeviceLabel,
        pairedDevices: this.pairedDevices,
        pairingHistory: this.pairingHistory.slice(0, 60),
        syncConsent: this.syncConsent,
        syncedRecords: this.syncedRecords.slice(0, 100),
        offlineQueue: this.offlineQueue.slice(0, 50),
        conflicts: this.conflicts.slice(0, 40),
        handoffs: this.handoffs.slice(0, 50),
        lastSyncAt: this.lastSyncAt,
      };
      // Redact any accidental secret strings before persisting non-secret metadata
      localStorage.setItem(MD_STORAGE_KEY, JSON.stringify(redactSensitiveObject(state)));
    } catch {
      // ignore storage quota failures
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    this.saveState();
    this.listeners.forEach(l => l());
  }

  public getCurrentDeviceRecord(): PairedDeviceRecord {
    const detected = detectCurrentPlatform();
    const aiStatus = localAIManager.getStatus();
    const companionPaired = desktopBridge.isPaired();
    const effectiveTier: RuntimeEnvironmentTier = companionPaired ? 'desktop_companion' : detected.tier;

    const localAIRuntimeSummary = aiStatus.connected
      ? aiStatus.isRealLocal
        ? `Ollama Ready (${aiStatus.modelName || 'Local'})`
        : `Demo Mode (${aiStatus.modelName})`
      : 'Local Runtime Offline (Device Isolated)';

    return {
      id: this.currentDeviceId,
      label: this.currentDeviceLabel,
      platform: detected.platform,
      environmentTier: effectiveTier,
      status: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
      isCurrentDevice: true,
      pairedAt: Date.now(),
      expiresAt: Number.MAX_SAFE_INTEGER,
      lastSeenAt: Date.now(),
      lastSyncAt: this.lastSyncAt,
      localAIRuntimeSummary,
      capabilities: buildCapabilityMatrixForTier(detected.platform, effectiveTier, aiStatus.connected),
      permissions: {
        syncConversations: this.syncConsent.scopes.conversations,
        syncPreferences: this.syncConsent.scopes.preferences,
        syncTasks: this.syncConsent.scopes.tasks,
        syncMemories: this.syncConsent.scopes.memories,
        receiveTaskHandoffs: true,
        remoteExecutionRequiresApproval: true,
      },
    };
  }

  public updateCurrentDeviceLabel(label: string) {
    const clean = label.trim().slice(0, 64);
    if (!clean) return;
    this.currentDeviceLabel = clean;
    this.notify();
  }

  public getPairedDevices(): PairedDeviceRecord[] {
    const now = Date.now();
    return this.pairedDevices.map(d => {
      if (d.status === 'online' && d.expiresAt <= now) {
        return { ...d, status: 'revoked' };
      }
      return d;
    });
  }

  public getPairingHistory(): PairingHistoryEntry[] {
    return [...this.pairingHistory];
  }

  public getSyncConsent(): SyncConsentConfig {
    return {
      ...this.syncConsent,
      scopes: { ...this.syncConsent.scopes },
      excludedByDefault: [...this.syncConsent.excludedByDefault],
    };
  }

  public getSyncStatus(): SyncStatusSummary {
    return {
      enabled: this.syncConsent.enabled,
      state: !this.syncConsent.enabled
        ? 'disabled'
        : this.isEffectivelyOffline()
        ? 'offline'
        : this.syncState,
      lastSyncAt: this.lastSyncAt,
      syncedRecordCount: this.syncedRecords.length,
      pendingConflicts: this.conflicts.filter(c => c.resolution === 'pending').length,
      lastError: this.lastSyncError,
      retryAttempts: this.retryAttempts,
    };
  }

  public getSyncedRecords(): SyncRecordEnvelope[] {
    return [...this.syncedRecords];
  }

  public getConflicts(): SyncConflict[] {
    return [...this.conflicts];
  }

  public getHandoffs(): CrossDeviceHandoffTask[] {
    return [...this.handoffs];
  }

  public hasActiveSessionToken(deviceId: string): boolean {
    return this.sessionTokens.has(deviceId);
  }

  public setSimulatedOffline(offline: boolean) {
    this.forceOfflineSimulation = offline;
    this.notify();
  }

  private isEffectivelyOffline(): boolean {
    return this.forceOfflineSimulation || (typeof navigator !== 'undefined' && navigator.onLine === false);
  }

  private appendHistory(
    deviceId: string,
    deviceLabel: string,
    event: PairingHistoryEntry['event'],
    rawDetails: string
  ) {
    this.pairingHistory.unshift({
      id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      deviceId,
      deviceLabel,
      event,
      details: redactSensitiveText(rawDetails),
    });
    if (this.pairingHistory.length > 60) this.pairingHistory.pop();
  }

  private createReplayHeaders(token?: string): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-nexus-nonce': `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`,
      'x-nexus-timestamp': String(Date.now()),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }

  /**
   * Step 1: Explicit user-initiated pairing challenge
   */
  public async createPairingChallenge(
    targetLabel: string,
    targetPlatform: DevicePlatformType,
    targetTier: RuntimeEnvironmentTier,
    ttlMs = 5 * 60 * 1000
  ): Promise<{ success: boolean; challenge?: PairingChallengeInfo; error?: string; serverBacked: boolean }> {
    const cleanLabel = targetLabel.trim() || 'Remote Device';
    try {
      const resp = await fetch('/api/multidevice/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetLabel: cleanLabel, targetPlatform, targetTier, ttlMs }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const challenge: PairingChallengeInfo = {
          challengeId: data.challengeId,
          code: data.code,
          targetLabel: data.targetLabel,
          targetPlatform,
          targetTier,
          createdAt: data.createdAt,
          expiresAt: data.expiresAt,
          used: false,
        };
        this.localChallenges.set(challenge.challengeId, challenge);
        this.appendHistory(challenge.challengeId, cleanLabel, 'challenge_created', `Generated 6-digit pairing challenge (${targetPlatform}).`);
        activityLogger.log('permission_change', 'Multi-Device Challenge Created', `Short-lived pairing challenge generated for "${cleanLabel}".`, 'info');
        this.notify();
        return { success: true, challenge, serverBacked: true };
      }
    } catch {
      // Fallback to local verification when static/offline preview
    }

    const now = Date.now();
    const challenge: PairingChallengeInfo = {
      challengeId: `chg_loc_${Math.random().toString(36).slice(2, 10)}`,
      code: String(Math.floor(100000 + Math.random() * 899999)),
      targetLabel: cleanLabel,
      targetPlatform,
      targetTier,
      createdAt: now,
      expiresAt: now + ttlMs,
      used: false,
    };
    this.localChallenges.set(challenge.challengeId, challenge);
    this.appendHistory(challenge.challengeId, cleanLabel, 'challenge_created', `Generated offline pairing challenge (${targetPlatform}).`);
    this.notify();
    return { success: true, challenge, serverBacked: false };
  }

  /**
   * Step 2: Verify challenge code and issue authenticated session
   * Strictly rejects unknown, expired, reused, or invalid challenge codes.
   */
  public async completePairing(
    challengeId: string,
    codeInput: string,
    options?: { isSimulated?: boolean; permissions?: Partial<DevicePermissionSet>; ttlMs?: number }
  ): Promise<{ success: boolean; device?: PairedDeviceRecord; error?: string }> {
    const challenge = this.localChallenges.get(challengeId);
    if (!challenge) {
      this.appendHistory('unknown_device', 'Unknown Device', 'rejected', 'Blocked pairing attempt without valid user-created challenge.');
      activityLogger.log('safety_block', 'Unknown Device Pairing Blocked', 'Rejected unsolicited device pairing without an active challenge.', 'warning');
      this.notify();
      return { success: false, error: 'Unknown pairing challenge. Automatic pairing of unknown devices is forbidden.' };
    }

    if (challenge.used) {
      return { success: false, error: 'Pairing challenge has already been consumed.' };
    }

    if (Date.now() > challenge.expiresAt) {
      challenge.used = true;
      this.appendHistory(challengeId, challenge.targetLabel, 'expired', 'Pairing challenge expired before verification.');
      this.notify();
      return { success: false, error: 'Pairing challenge expired.' };
    }

    if (challenge.code !== codeInput.trim()) {
      this.appendHistory(challengeId, challenge.targetLabel, 'rejected', 'Invalid verification code entered.');
      this.notify();
      return { success: false, error: 'Invalid pairing challenge code.' };
    }

    const perms: DevicePermissionSet = {
      syncConversations: Boolean(options?.permissions?.syncConversations),
      syncPreferences: Boolean(options?.permissions?.syncPreferences),
      syncTasks: Boolean(options?.permissions?.syncTasks),
      syncMemories: Boolean(options?.permissions?.syncMemories),
      receiveTaskHandoffs: options?.permissions?.receiveTaskHandoffs !== false,
      remoteExecutionRequiresApproval: true,
    };

    const newDeviceId = `dev_${Math.random().toString(36).slice(2, 10)}`;
    const now = Date.now();
    const sessionTtl = options?.ttlMs ?? 24 * 60 * 60 * 1000;

    // Attempt real server pairing when challenge isn't offline-only
    if (!challengeId.startsWith('chg_loc_')) {
      try {
        const resp = await fetch('/api/multidevice/pair', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            challengeId,
            code: codeInput.trim(),
            deviceId: newDeviceId,
            label: challenge.targetLabel,
            platform: challenge.targetPlatform,
            environmentTier: challenge.targetTier,
            permissions: perms,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          return { success: false, error: data.error || 'Server rejected pairing.' };
        }
        challenge.used = true;
        // Token stored in JS memory only
        this.sessionTokens.set(data.device.deviceId, data.token);
        const record: PairedDeviceRecord = {
          id: data.device.deviceId,
          label: data.device.label,
          platform: challenge.targetPlatform,
          environmentTier: challenge.targetTier,
          status: 'online',
          isSimulated: Boolean(options?.isSimulated),
          pairedAt: data.device.pairedAt,
          expiresAt: options?.ttlMs ? now + options.ttlMs : data.device.expiresAt,
          lastSeenAt: data.device.lastSeenAt,
          lastSyncAt: null,
          localAIRuntimeSummary:
            challenge.targetTier === 'mobile_browser' || challenge.targetTier === 'future_native_mobile'
              ? 'Device-local browser state (remote laptop Ollama isolated)'
              : 'Independent device-local AI runtime',
          capabilities: buildCapabilityMatrixForTier(challenge.targetPlatform, challenge.targetTier, false),
          permissions: perms,
        };
        this.pairedDevices.unshift(record);
        this.appendHistory(record.id, record.label, 'paired', `Authenticated pairing succeeded (${record.platform}).`);
        activityLogger.log('permission_change', 'Device Paired', redactSensitiveText(`Paired "${record.label}" (${record.platform}) with short-lived session token.`), 'success');
        this.notify();
        return { success: true, device: record };
      } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Server communication failed during pairing.' };
      }
    }

    // Local fallback when server hub unreachable
    challenge.used = true;
    const localToken = `nexus_md_loc_${Math.random().toString(36).slice(2, 14)}`;
    this.sessionTokens.set(newDeviceId, localToken);
    const record: PairedDeviceRecord = {
      id: newDeviceId,
      label: challenge.targetLabel,
      platform: challenge.targetPlatform,
      environmentTier: challenge.targetTier,
      status: this.isEffectivelyOffline() ? 'offline' : 'online',
      isSimulated: Boolean(options?.isSimulated),
      pairedAt: now,
      expiresAt: now + sessionTtl,
      lastSeenAt: now,
      lastSyncAt: null,
      localAIRuntimeSummary: 'Isolated local device runtime',
      capabilities: buildCapabilityMatrixForTier(challenge.targetPlatform, challenge.targetTier, false),
      permissions: perms,
    };
    this.pairedDevices.unshift(record);
    this.appendHistory(record.id, record.label, 'paired', `Paired in local hub mode (${record.platform}).`);
    this.notify();
    return { success: true, device: record };
  }

  public rejectUnknownDeviceAttempt(deviceLabel: string, reason: string) {
    this.appendHistory('unknown_device', deviceLabel || 'Unknown Device', 'rejected', reason);
    activityLogger.log('safety_block', 'Rejected Unknown Device', redactSensitiveText(`${deviceLabel}: ${reason}`), 'warning');
    this.notify();
  }

  public verifyDeviceSession(deviceId: string): { valid: boolean; reason?: string } {
    const dev = this.pairedDevices.find(d => d.id === deviceId);
    if (!dev) return { valid: false, reason: 'Device is not paired.' };
    if (dev.status === 'revoked') return { valid: false, reason: 'Session token has been revoked.' };
    if (dev.status === 'disconnected') return { valid: false, reason: 'Device session is disconnected.' };
    if (Date.now() > dev.expiresAt) {
      dev.status = 'revoked';
      this.notify();
      return { valid: false, reason: 'Session token expired.' };
    }
    if (!this.sessionTokens.has(deviceId)) {
      return { valid: false, reason: 'No active in-memory session token (re-pair required).' };
    }
    return { valid: true };
  }

  public async disconnectDevice(deviceId: string): Promise<void> {
    const token = this.sessionTokens.get(deviceId);
    if (token) {
      try {
        await fetch('/api/multidevice/devices/disconnect', {
          method: 'POST',
          headers: this.createReplayHeaders(token),
          body: JSON.stringify({ targetDeviceId: deviceId }),
        });
      } catch {
        // ignore network errors during local disconnect
      }
      this.sessionTokens.delete(deviceId);
    }
    const dev = this.pairedDevices.find(d => d.id === deviceId);
    if (dev) {
      dev.status = 'disconnected';
      this.appendHistory(dev.id, dev.label, 'disconnected', 'Device disconnected and in-memory token cleared.');
      activityLogger.log('permission_change', 'Device Disconnected', `Disconnected "${dev.label}".`, 'info');
    }
    this.notify();
  }

  public async revokeDevice(deviceId: string): Promise<void> {
    const token = this.sessionTokens.get(deviceId);
    if (token) {
      try {
        await fetch('/api/multidevice/devices/revoke', {
          method: 'POST',
          headers: this.createReplayHeaders(token),
          body: JSON.stringify({ targetDeviceId: deviceId }),
        });
      } catch {
        // ignore offline errors
      }
      this.sessionTokens.delete(deviceId);
    }
    const dev = this.pairedDevices.find(d => d.id === deviceId);
    if (dev) {
      dev.status = 'revoked';
      this.appendHistory(dev.id, dev.label, 'revoked', 'Session token permanently revoked.');
      activityLogger.log('safety_block', 'Device Session Revoked', `Revoked session token for "${dev.label}".`, 'warning');
    }
    this.notify();
  }

  public async removeDevice(deviceId: string): Promise<void> {
    const token = this.sessionTokens.get(deviceId);
    if (token) {
      try {
        await fetch('/api/multidevice/devices/remove', {
          method: 'POST',
          headers: this.createReplayHeaders(token),
          body: JSON.stringify({ targetDeviceId: deviceId }),
        });
      } catch {
        // ignore
      }
      this.sessionTokens.delete(deviceId);
    }
    const existing = this.pairedDevices.find(d => d.id === deviceId);
    this.pairedDevices = this.pairedDevices.filter(d => d.id !== deviceId);
    if (existing) {
      this.appendHistory(existing.id, existing.label, 'removed', 'Device permanently removed from paired device hub.');
      activityLogger.log('permission_change', 'Device Removed', `Removed "${existing.label}" from paired hub.`, 'info');
    }
    this.notify();
  }

  public updateDevicePermission(
    deviceId: string,
    permissionKey: keyof Omit<DevicePermissionSet, 'remoteExecutionRequiresApproval'>,
    value: boolean
  ): boolean {
    const dev = this.pairedDevices.find(d => d.id === deviceId);
    if (!dev) return false;
    dev.permissions[permissionKey] = value;
    this.appendHistory(dev.id, dev.label, 'permission_updated', `Permission "${permissionKey}" set to ${value}.`);
    activityLogger.log('permission_change', 'Device Permission Updated', `"${dev.label}" -> ${permissionKey}: ${value}`, 'info');
    this.notify();
    return true;
  }

  // ==========================================
  // OPTIONAL SYNCHRONIZATION ENGINE (OFF BY DEFAULT)
  // ==========================================

  public enableSync(scopes?: Partial<Record<SyncScopeKey, boolean>>) {
    this.syncConsent.enabled = true;
    this.syncConsent.consentedAt = Date.now();
    if (scopes) {
      this.syncConsent.scopes = { ...this.syncConsent.scopes, ...scopes };
    }
    this.syncState = this.isEffectivelyOffline() ? 'offline' : 'idle';
    this.lastSyncError = null;
    activityLogger.log(
      'permission_change',
      'Multi-Device Sync Enabled',
      'User explicitly opted into selective multi-device synchronization (screenshots, documents, credentials excluded).',
      'success'
    );
    this.notify();
  }

  public updateSyncScope(scope: SyncScopeKey, enabled: boolean) {
    this.syncConsent.scopes[scope] = enabled;
    this.notify();
  }

  public setConflictStrategy(strategy: SyncConsentConfig['conflictStrategy']) {
    this.syncConsent.conflictStrategy = strategy;
    this.notify();
  }

  public async disableAndDeleteSyncedData(): Promise<{ clearedLocal: number }> {
    const clearedLocal = this.syncedRecords.length + this.offlineQueue.length;
    // Notify paired server nodes to wipe synced data if active token exists
    for (const [devId, token] of this.sessionTokens.entries()) {
      const dev = this.pairedDevices.find(d => d.id === devId);
      if (dev && dev.status === 'online') {
        try {
          await fetch('/api/multidevice/sync/data', {
            method: 'DELETE',
            headers: this.createReplayHeaders(token),
          });
        } catch {
          // continue wiping locally regardless of server reachability
        }
      }
    }

    this.syncConsent.enabled = false;
    this.syncConsent.consentedAt = null;
    this.syncedRecords = [];
    this.offlineQueue = [];
    this.conflicts = [];
    this.lastSyncAt = null;
    this.syncState = 'disabled';
    this.lastSyncError = null;
    this.pairedDevices.forEach(d => {
      d.lastSyncAt = null;
    });

    activityLogger.log(
      'permission_change',
      'Sync Disabled & Data Purged',
      `Synchronization turned off and ${clearedLocal} synced record(s) deleted.`,
      'warning'
    );
    this.notify();
    return { clearedLocal };
  }

  public stageSyncRecord(
    rawScope: string,
    recordId: string,
    summary: string,
    rawPayload: unknown,
    sourceDeviceId = this.currentDeviceId,
    version = 1
  ): { accepted: boolean; blockedReason?: string; conflictDetected?: boolean } {
    if (!this.syncConsent.enabled) {
      return {
        accepted: false,
        blockedReason: 'Synchronization is disabled by default. Enable opt-in sync consent first.',
      };
    }

    if (DISALLOWED_SYNC_SCOPES.has(rawScope) || !ALLOWED_SYNC_SCOPES.includes(rawScope as SyncScopeKey)) {
      activityLogger.log(
        'safety_block',
        'Blocked Prohibited Sync Scope',
        `Scope "${rawScope}" is permanently excluded from multi-device sync.`,
        'warning'
      );
      return {
        accepted: false,
        blockedReason: `Privacy policy excludes "${rawScope}" from synchronization.`,
      };
    }

    const scope = rawScope as SyncScopeKey;
    if (!this.syncConsent.scopes[scope]) {
      return { accepted: false, blockedReason: `Sync scope "${scope}" is currently unchecked by user.` };
    }

    const safePayload = redactSensitiveObject(rawPayload);
    const contentHash = computeContentHash(safePayload);
    const now = Date.now();
    const envelope: SyncRecordEnvelope = {
      id: recordId,
      scope,
      sourceDeviceId,
      version,
      updatedAt: now,
      contentHash,
      summary: redactSensitiveText(summary),
      payload: safePayload,
    };

    const existingIndex = this.syncedRecords.findIndex(r => r.id === recordId);
    if (existingIndex >= 0) {
      const existing = this.syncedRecords[existingIndex];
      // Duplicate prevention
      if (existing.contentHash === contentHash) {
        return { accepted: true, conflictDetected: false };
      }
      // Conflict detection if edited from another device concurrently
      if (existing.sourceDeviceId !== sourceDeviceId && this.syncConsent.conflictStrategy === 'manual_review') {
        this.conflicts.unshift({
          id: `conf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          scope,
          recordId,
          localVersion: existing,
          incomingVersion: envelope,
          detectedAt: now,
          resolution: 'pending',
        });
        this.notify();
        return { accepted: false, conflictDetected: true };
      }
      if (this.syncConsent.conflictStrategy === 'keep_local' && existing.sourceDeviceId === this.currentDeviceId) {
        return { accepted: false, conflictDetected: false };
      }
      this.syncedRecords[existingIndex] = envelope;
    } else {
      this.syncedRecords.unshift(envelope);
    }

    if (this.isEffectivelyOffline()) {
      this.offlineQueue.push(envelope);
    }
    this.notify();
    return { accepted: true, conflictDetected: false };
  }

  public resolveConflict(conflictId: string, resolution: 'kept_local' | 'accepted_incoming') {
    const conflict = this.conflicts.find(c => c.id === conflictId);
    if (!conflict || conflict.resolution !== 'pending') return;

    conflict.resolution = resolution;
    const chosen = resolution === 'kept_local' ? conflict.localVersion : conflict.incomingVersion;
    const idx = this.syncedRecords.findIndex(r => r.id === conflict.recordId);
    if (idx >= 0) {
      this.syncedRecords[idx] = chosen;
    } else {
      this.syncedRecords.unshift(chosen);
    }
    activityLogger.log(
      'permission_change',
      'Sync Conflict Resolved',
      `Conflict on "${conflict.recordId}" resolved via ${resolution}.`,
      'info'
    );
    this.notify();
  }

  public async runManualSync(): Promise<{
    success: boolean;
    syncedCount: number;
    queuedOffline?: boolean;
    error?: string;
  }> {
    if (!this.syncConsent.enabled) {
      return {
        success: false,
        syncedCount: 0,
        error: 'Synchronization is disabled by default. Opt in before running manual sync.',
      };
    }

    // Stage user-approved non-sensitive items from current device
    const prefs = localMemory.getPreferences();
    if (this.syncConsent.scopes.preferences) {
      this.stageSyncRecord('preferences', 'prefs_current', `Theme: ${prefs.theme}, STT: ${prefs.sttLanguage}`, {
        theme: prefs.theme,
        sttLanguage: prefs.sttLanguage,
        voiceSpeed: prefs.voiceSpeed,
      });
    }
    if (this.syncConsent.scopes.deviceMetadata) {
      const current = this.getCurrentDeviceRecord();
      this.stageSyncRecord('deviceMetadata', `meta_${current.id}`, `${current.label} (${current.platform})`, {
        label: current.label,
        platform: current.platform,
        environmentTier: current.environmentTier,
      });
    }
    if (this.syncConsent.scopes.tasks) {
      const historyCount = taskPlanner.getTaskHistory().length;
      this.stageSyncRecord('tasks', 'task_history_summary', `${historyCount} local task record(s)`, {
        count: historyCount,
      });
    }

    if (this.isEffectivelyOffline()) {
      this.syncState = 'offline';
      this.lastSyncError = 'Device is offline. Records staged locally for retry when connection resumes.';
      this.notify();
      return { success: false, syncedCount: 0, queuedOffline: true, error: this.lastSyncError };
    }

    const activeTokenEntry = Array.from(this.sessionTokens.entries()).find(([devId]) =>
      this.pairedDevices.some(d => d.id === devId && d.status === 'online')
    );

    if (!activeTokenEntry) {
      this.lastSyncAt = Date.now();
      this.syncState = 'idle';
      this.lastSyncError = null;
      this.notify();
      return { success: true, syncedCount: this.syncedRecords.length };
    }

    const [devId, token] = activeTokenEntry;
    this.syncState = 'syncing';
    this.notify();

    try {
      const resp = await fetch('/api/multidevice/sync/push', {
        method: 'POST',
        headers: {
          ...this.createReplayHeaders(token),
          'x-nexus-sync-consent': 'true',
        },
        body: JSON.stringify({ records: this.syncedRecords }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        this.retryAttempts += 1;
        this.syncState = 'error';
        this.lastSyncError = data.error || 'Sync rejected by remote hub.';
        this.notify();
        return { success: false, syncedCount: 0, error: this.lastSyncError || undefined };
      }

      this.offlineQueue = [];
      this.retryAttempts = 0;
      this.lastSyncAt = Date.now();
      this.syncState = 'idle';
      this.lastSyncError = null;

      const target = this.pairedDevices.find(d => d.id === devId);
      if (target) target.lastSyncAt = this.lastSyncAt;

      activityLogger.log('system_status', 'Manual Sync Completed', `Synchronized ${data.acceptedCount} record(s) with consent.`, 'success');
      this.notify();
      return { success: true, syncedCount: data.acceptedCount ?? this.syncedRecords.length };
    } catch (err) {
      this.retryAttempts += 1;
      this.syncState = 'error';
      this.lastSyncError = err instanceof Error ? err.message : 'Sync network failure.';
      this.notify();
      return { success: false, syncedCount: 0, error: this.lastSyncError };
    }
  }

  // ==========================================
  // CROSS-DEVICE TASK HANDOFF
  // ==========================================

  public async proposeTaskHandoff(params: {
    targetDeviceId: string;
    title: string;
    description: string;
    actionCategory: CrossDeviceHandoffTask['actionCategory'];
    proposedAction?: string;
  }): Promise<{ success: boolean; handoff?: CrossDeviceHandoffTask; error?: string }> {
    const target = this.pairedDevices.find(d => d.id === params.targetDeviceId);
    if (!target || target.status === 'revoked' || target.status === 'disconnected') {
      return { success: false, error: 'Target device is not actively paired.' };
    }
    if (!target.permissions.receiveTaskHandoffs) {
      return { success: false, error: `Permission denied: "${target.label}" has disabled incoming task handoffs.` };
    }

    const current = this.getCurrentDeviceRecord();
    const now = Date.now();
    const handoff: CrossDeviceHandoffTask = {
      id: `hof_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: redactSensitiveText(params.title.trim()),
      description: redactSensitiveText(params.description.trim()),
      sourceDeviceId: current.id,
      sourceDeviceLabel: current.label,
      targetDeviceId: target.id,
      targetDeviceLabel: target.label,
      actionCategory: params.actionCategory,
      proposedAction: params.proposedAction ? redactSensitiveText(params.proposedAction) : undefined,
      status: 'pending_acceptance',
      requiresTargetApproval: true,
      requiresPhase6Or7Gate:
        params.actionCategory === 'phase6_desktop_action' ||
        params.actionCategory === 'phase7_mcp_tool',
      createdAt: now,
      updatedAt: now,
    };

    const token = this.sessionTokens.get(target.id);
    if (token && !this.isEffectivelyOffline()) {
      try {
        const resp = await fetch('/api/multidevice/handoff', {
          method: 'POST',
          headers: this.createReplayHeaders(token),
          body: JSON.stringify(params),
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data.handoff?.id) handoff.id = data.handoff.id;
        }
      } catch {
        // Store handoff proposal locally if offline/unreachable
      }
    }

    this.handoffs.unshift(handoff);
    activityLogger.log(
      'task_planned',
      'Cross-Device Handoff Proposed',
      `Sent "${handoff.title}" -> "${target.label}" (awaiting target device acceptance).`,
      'info'
    );
    this.notify();
    return { success: true, handoff };
  }

  public async respondToHandoff(
    handoffId: string,
    decision: 'accept' | 'reject' | 'cancel',
    note?: string
  ): Promise<boolean> {
    const task = this.handoffs.find(h => h.id === handoffId);
    if (!task) return false;

    task.status =
      decision === 'accept' ? 'accepted' : decision === 'reject' ? 'rejected' : 'cancelled';
    task.decisionNote = note ? redactSensitiveText(note) : undefined;
    task.updatedAt = Date.now();

    const token = this.sessionTokens.get(task.targetDeviceId);
    if (token && !this.isEffectivelyOffline()) {
      try {
        await fetch(`/api/multidevice/handoff/${encodeURIComponent(handoffId)}/respond`, {
          method: 'POST',
          headers: this.createReplayHeaders(token),
          body: JSON.stringify({ decision, note }),
        });
      } catch {
        // ignore network error
      }
    }

    activityLogger.log(
      'action_executed',
      `Handoff ${task.status.toUpperCase()}`,
      `Task "${task.title}" (${task.targetDeviceLabel}) marked ${task.status}.`,
      decision === 'accept' ? 'success' : 'warning'
    );
    this.notify();
    return true;
  }

  /**
   * Security invariant check: never allow remote execution without target approval & Phase 6/7 gate.
   */
  public attemptUnauthorizedRemoteExecution(
    targetDeviceId: string,
    proposedAction: string
  ): { allowed: false; error: string } {
    const target = this.pairedDevices.find(d => d.id === targetDeviceId);
    const label = target?.label || targetDeviceId;
    const now = Date.now();

    this.handoffs.unshift({
      id: `hof_blk_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: 'Blocked Unapproved Remote Execution',
      description: `Denied direct remote action "${redactSensitiveText(proposedAction)}" without target device acceptance.`,
      sourceDeviceId: this.currentDeviceId,
      sourceDeviceLabel: this.currentDeviceLabel,
      targetDeviceId,
      targetDeviceLabel: label,
      actionCategory: 'phase6_desktop_action',
      proposedAction: redactSensitiveText(proposedAction),
      status: 'blocked_unauthorized',
      requiresTargetApproval: true,
      requiresPhase6Or7Gate: true,
      createdAt: now,
      updatedAt: now,
      decisionNote: 'Blocked by Phase 9 target-device approval & Phase 6/7 safety gate.',
    });

    activityLogger.log(
      'safety_block',
      'Unauthorized Remote Execution Blocked',
      `Blocked unapproved remote execution targeting "${label}".`,
      'error'
    );
    this.notify();
    return {
      allowed: false,
      error: `Unauthorized remote execution blocked: "${label}" requires explicit target-device acceptance and Phase 6/7 confirmation.`,
    };
  }
}

export const multiDeviceManager = new MultiDeviceManager();
