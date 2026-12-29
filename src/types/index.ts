/**
 * NEXUS AI - Core Type Definitions & Interfaces
 * Phase 1: Foundation & Phase 2: Local AI Brain
 */

export type AssistantState = 
  | 'idle' 
  | 'listening' 
  | 'processing' 
  | 'speaking' 
  | 'interrupted'
  | 'executing' 
  | 'emergency_stopped';

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';


export type EngineMode = 'local_offline' | 'ollama' | 'demo';

/**
 * Honest Local Brain Runtime States per Phase 2 Spec:
 * - runtime_unavailable: Ollama local daemon not running at endpoint
 * - runtime_connected: Daemon online, probing models
 * - model_unavailable: Daemon online but requested model not downloaded
 * - model_loading: Model weights being loaded into RAM/VRAM
 * - model_ready: Model loaded and ready for multi-turn inference
 * - generating_response: Real-time token streaming active
 * - generation_failed: Generation failed with specific error
 */
export type LocalBrainState = 
  | 'runtime_unavailable'
  | 'runtime_connected'
  | 'model_unavailable'
  | 'model_loading'
  | 'model_ready'
  | 'generating_response'
  | 'generation_failed';

export interface ModelCapabilityProfile {
  supportsText: boolean;
  supportsVision: boolean;
  supportsTools: boolean;
  supportsStructuredOutput: boolean;
  contextWindow: number;
  source: 'detected' | 'metadata' | 'inferred';
}

export interface LocalModelInfo {
  name: string;
  sizeBytes: number;
  parameterSize?: string;
  quantization?: string;
  family?: string;
  families?: string[];
  modifiedAt?: string;
  memoryRequiredGB: number;
  recommendedHardware: 'cpu_light' | 'cpu_standard' | 'gpu_recommended' | 'gpu_required';
  description?: string;
  capabilities?: ModelCapabilityProfile;
  isVisionCapable?: boolean;
}

export type RoutingTaskType =
  | 'general'
  | 'reasoning'
  | 'coding'
  | 'vision'
  | 'summarization'
  | 'structured_planning';

export interface ModelRouteDecision {
  status: 'ROUTED' | 'MODEL_UNAVAILABLE';
  taskType: RoutingTaskType;
  selectedModel: string | null;
  reason: string;
  alternatives: string[];
  errorCode?: 'RUNTIME_OFFLINE' | 'MODEL_UNAVAILABLE';
}

export interface LocalAIStatus {
  connected: boolean;
  mode: EngineMode;
  brainState: LocalBrainState;
  provider: string;
  modelName: string;
  endpoint: string;
  latencyMs?: number;
  tokensPerSecond?: number;
  isRealLocal: boolean;
  statusMessage: string;
  availableModels: LocalModelInfo[];
  ollamaVersion?: string;
  lastProbeTime?: number;
  healthChecksFailed?: number;
  lastError?: string;
  activeRoute?: ModelRouteDecision;
}

export interface RetrievalMatch {
  id: string;
  sourceType: 'user_fact' | 'user_document' | 'conversation';
  sourceLabel: string;
  provenance: 'user_provided' | 'ai_generated';
  content: string;
  score: number;
  timestamp: number;
}

export interface ContextWindowBudget {
  maxTokens: number;
  estimatedUsedTokens: number;
  includedMessages: number;
  truncatedMessages: number;
  retrievedSourcesCount: number;
}

export interface ConversationMessage {
  id: string;
  sessionId: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
  timestamp: number;
  tokenCount?: number;
  latencyMs?: number;
  model?: string;
  isStreaming?: boolean;
  error?: string;
  sources?: RetrievalMatch[];
  routingReason?: string;
  taskType?: RoutingTaskType;
}

export interface ConversationSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  modelUsed: string;
  messageCount: number;
  systemPrompt?: string;
}

export interface MemoryItem {
  id: string;
  key: string;
  content: string;
  category: 'fact' | 'preference' | 'task_rule' | 'general';
  createdAt: number;
  updatedAt: number;
}

export interface DiagnosticsResult {
  timestamp: number;
  runtimeCheck: {
    passed: boolean;
    endpoint: string;
    version?: string;
    latencyMs?: number;
    error?: string;
  };
  modelCheck: {
    passed: boolean;
    modelCount: number;
    activeModel?: string;
    models: string[];
    error?: string;
  };
  inferenceCheck: {
    passed: boolean;
    latencyMs?: number;
    responsePreview?: string;
    realModelTested: boolean;
    error?: string;
  };
  streamingCheck: {
    passed: boolean;
    tokensReceived?: number;
    tokensPerSecond?: number;
    error?: string;
  };
  persistenceCheck: {
    passed: boolean;
    recordsCount?: number;
    storageEngine: 'IndexedDB';
    error?: string;
  };
  voiceCheck: {
    passed: boolean;
    voiceName?: string;
    error?: string;
  };
  privacyCheck: {
    passed: boolean;
    zeroCloudCallsVerified: boolean;
    details: string;
  };
}

export interface DesktopBridgeStatus {
  connected: boolean;
  socketState: 'disconnected' | 'probing' | 'connected';
  port: number;
  osDetected: string;
  platform: string;
  isSimulated: boolean;
  lastPing?: number;
  errorMessage?: string;
  bridgeCapabilities: {
    filesystem: boolean;
    processExecution: boolean;
    windowManagement: boolean;
    globalHotkeys: boolean;
  };
}

export type RiskLevel = 'low' | 'medium' | 'high';

export interface TaskStep {
  id: string;
  label: string;
  command: string;
  actionType: 'read_memory' | 'write_memory' | 'screen_inspect' | 'voice_output' | 'system_command' | 'file_operation' | 'network_request';
  status: 'pending' | 'running' | 'success' | 'failed' | 'skipped' | 'awaiting_confirmation';
  riskLevel: RiskLevel;
  dryRunPreview: string;
  requiresUserConfirmation: boolean;
  output?: string;
  durationMs?: number;
  isDesktopBridgeRequired?: boolean;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  category: 'productivity' | 'screen_analysis' | 'file_management' | 'system_diagnostic' | 'voice_workflow';
  status: 'pending' | 'in_progress' | 'awaiting_approval' | 'completed' | 'failed' | 'aborted';
  steps: TaskStep[];
  currentStepIndex: number;
  createdAt: number;
  completedAt?: number;
  riskLevel: RiskLevel;
  requiresDryRun: boolean;
}

export interface ScreenRedactionRegion {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScreenSession {
  isActive: boolean;
  stream: MediaStream | null;
  lastCaptureTime?: number;
  dataUrl?: string;
  dimensions?: { width: number; height: number };
  pendingRedactions: ScreenRedactionRegion[];
  appliedRedactionCount: number;
  privacyShieldConfirmed: boolean;
  privacyMaskApplied: boolean;
  userConsentGranted: boolean;
}

export interface StoredScreenshot {
  id: string;
  title: string;
  dataUrl: string;
  timestamp: number;
  width: number;
  height: number;
  source: 'upload' | 'screen_share';
  appliedRedactionCount?: number;
  analysisSummary?: string;
}

export interface VisionModelStatus {
  hasVisionModel: boolean;
  visionModelName?: string;
  supportedModels: string[];
}


export interface SafetyCheckResult {
  allowed: boolean;
  reason: string;
  severity: 'safe' | 'warning' | 'critical';
  requiresConfirmation: boolean;
  promptMessage?: string;
}

export interface EmergencyStopState {
  isTriggered: boolean;
  triggeredAt?: number;
  reason?: string;
  lockedOut: boolean;
}

export type ActivityType = 
  | 'query' 
  | 'task_planned' 
  | 'action_executed' 
  | 'voice_input' 
  | 'screen_captured' 
  | 'permission_change' 
  | 'emergency_stop' 
  | 'safety_block' 
  | 'system_status'
  | 'model_inference';

export interface ActivityLogEntry {
  id: string;
  timestamp: number;
  type: ActivityType;
  title: string;
  description: string;
  level: 'info' | 'success' | 'warning' | 'error';
  metadata?: Record<string, unknown>;
}

export interface DevicePermissions {
  microphone: 'prompt' | 'granted' | 'denied';
  screenCapture: 'prompt' | 'granted' | 'denied';
  localStorage: 'granted';
  notifications: 'prompt' | 'granted' | 'denied';
  desktopBridge: 'disconnected' | 'connected';
}

export interface MCPToolInputSchema {
  type: string;
  properties?: Record<string, { type: string; description?: string; required?: boolean }>;
  required?: string[];
}

export interface MCPTool {
  name: string;
  description: string;
  inputSchema: MCPToolInputSchema;
  serverName: string;
  enabled: boolean;
  permissionState: 'granted' | 'denied' | 'prompt';
}

export interface MCPServerConfig {
  id: string;
  name: string;
  endpointUrl: string;
  transport: 'sse' | 'http' | 'stdio';
  authToken?: string;
  connected: boolean;
  connecting: boolean;
  error?: string;
  tools: MCPTool[];
}


export interface PlatformSpec {
  id: 'windows' | 'macos' | 'linux' | 'android' | 'ios';
  name: string;
  iconName: string;
  status: 'supported_browser' | 'native_companion_planned' | 'mobile_web_ready';
  localEngineSupport: string;
  hardwareAcceleration: string;
  screenAccess: string;
  ipcBridgeProtocol: string;
  installGuide: string[];
}

export type HardwareTier = 'cpu_light' | 'cpu_standard' | 'gpu_accelerated';

export interface HardwareProfile {
  os: string;
  cpuArch: string;
  cpuCores: number;
  estimatedMemoryGB: number | null;
  memoryLabel: string;
  gpuDetected: boolean;
  gpuAdapterName: string | null;
  webGpuSupported: boolean;
  tier: HardwareTier;
  isOnline: boolean;
  detectedAt: number;
}

export interface ModelRecommendation {
  tag: string;
  name: string;
  parameterSize: string;
  estimatedDownloadGB: number;
  estimatedRamGB: number;
  fitStatus: 'optimal' | 'tight_cpu' | 'too_large';
  supportsVision: boolean;
  supportsTools: boolean;
  reason: string;
  warning?: string;
  isInstalled: boolean;
}

export interface DownloadProgress {
  modelTag: string;
  status: 'idle' | 'downloading' | 'verifying' | 'completed' | 'cancelled' | 'error';
  statusText: string;
  completedBytes: number;
  totalBytes: number;
  percent: number;
  error?: string;
}

export interface IndexedDocument {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  charCount: number;
  chunkCount: number;
  sourceType: 'user_document';
  createdAt: number;
  updatedAt: number;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  content: string;
  keywords: string[];
  createdAt: number;
}

export interface ReasoningPlanStep {
  id: string;
  title: string;
  detail: string;
  category: 'reasoning' | 'knowledge' | 'desktop_action' | 'mcp_tool';
  requiresApproval: boolean;
}

export interface ReasoningPlanResult {
  goal: string;
  steps: ReasoningPlanStep[];
  qualityScore: number;
  qualityNotes: string[];
  uncertaintyNotes: string[];
  proposedActionHint?: string;
  requiresApproval: true;
  generatedBy: 'local_model' | 'structured_heuristic';
  modelUsed: string;
  createdAt: number;
}

// ==========================================
// PHASE 9: MULTI-DEVICE INTELLIGENCE & SECURE SYNCHRONIZATION
// ==========================================

export type DevicePlatformType =
  | 'windows'
  | 'macos'
  | 'linux'
  | 'android'
  | 'ios'
  | 'browser';

export type RuntimeEnvironmentTier =
  | 'browser_only'
  | 'desktop_companion'
  | 'mobile_browser'
  | 'future_native_mobile';

export interface DeviceCapabilityMatrix {
  localAI: boolean;
  desktopCompanion: boolean;
  fileSystemApproval: boolean;
  screenCapture: boolean;
  voiceIO: boolean;
  notifications: boolean;
  backgroundSync: boolean;
  capabilityNote: string;
}

export interface DevicePermissionSet {
  syncConversations: boolean;
  syncPreferences: boolean;
  syncTasks: boolean;
  syncMemories: boolean;
  receiveTaskHandoffs: boolean;
  remoteExecutionRequiresApproval: true;
}

export interface PairedDeviceRecord {
  id: string;
  label: string;
  platform: DevicePlatformType;
  environmentTier: RuntimeEnvironmentTier;
  status: 'online' | 'offline' | 'disconnected' | 'revoked';
  isCurrentDevice?: boolean;
  isSimulated?: boolean;
  pairedAt: number;
  expiresAt: number;
  lastSeenAt: number;
  lastSyncAt: number | null;
  localAIRuntimeSummary: string;
  capabilities: DeviceCapabilityMatrix;
  permissions: DevicePermissionSet;
}

export interface PairingChallengeInfo {
  challengeId: string;
  code: string;
  targetLabel: string;
  targetPlatform: DevicePlatformType;
  targetTier: RuntimeEnvironmentTier;
  createdAt: number;
  expiresAt: number;
  used: boolean;
}

export interface PairingHistoryEntry {
  id: string;
  timestamp: number;
  deviceId: string;
  deviceLabel: string;
  event:
    | 'challenge_created'
    | 'paired'
    | 'rejected'
    | 'expired'
    | 'disconnected'
    | 'revoked'
    | 'removed'
    | 'permission_updated';
  details: string;
}

export type SyncScopeKey =
  | 'conversations'
  | 'preferences'
  | 'tasks'
  | 'memories'
  | 'deviceMetadata';

export interface SyncConsentConfig {
  enabled: boolean;
  consentedAt: number | null;
  scopes: Record<SyncScopeKey, boolean>;
  excludedByDefault: string[];
  conflictStrategy: 'manual_review' | 'newest_wins' | 'keep_local';
}

export interface SyncRecordEnvelope {
  id: string;
  scope: SyncScopeKey;
  sourceDeviceId: string;
  version: number;
  updatedAt: number;
  contentHash: string;
  summary: string;
  payload: unknown;
}

export interface SyncConflict {
  id: string;
  scope: SyncScopeKey;
  recordId: string;
  localVersion: SyncRecordEnvelope;
  incomingVersion: SyncRecordEnvelope;
  detectedAt: number;
  resolution: 'pending' | 'kept_local' | 'accepted_incoming';
}

export interface SyncStatusSummary {
  enabled: boolean;
  state: 'disabled' | 'idle' | 'syncing' | 'error' | 'offline';
  lastSyncAt: number | null;
  syncedRecordCount: number;
  pendingConflicts: number;
  lastError: string | null;
  retryAttempts: number;
}

export interface CrossDeviceHandoffTask {
  id: string;
  title: string;
  description: string;
  sourceDeviceId: string;
  sourceDeviceLabel: string;
  targetDeviceId: string;
  targetDeviceLabel: string;
  actionCategory: 'reasoning' | 'task_plan' | 'phase6_desktop_action' | 'phase7_mcp_tool';
  proposedAction?: string;
  status:
    | 'pending_acceptance'
    | 'accepted'
    | 'rejected'
    | 'cancelled'
    | 'completed'
    | 'blocked_unauthorized';
  requiresTargetApproval: true;
  requiresPhase6Or7Gate: boolean;
  createdAt: number;
  updatedAt: number;
  decisionNote?: string;
}

export interface MultiDeviceCapabilityMatrixRow {
  platformId: DevicePlatformType;
  label: string;
  browserOnlyCapabilities: string[];
  nativeDesktopCompanionCapabilities: string[];
  mobileBrowserCapabilities: string[];
  futureNativeMobileCapabilities: string[];
  localAINote: string;
}


