/**
 * Local AI Manager Module — Phase 8: Unified Local AI Runtime
 * Zero Cloud Fallback Architecture:
 * - Real Ollama runtime connector (`http://localhost:11434`)
 * - Text & Vision capability detection (llama3.2:3b strictly text-only)
 * - Intelligent task-based model routing with honest MODEL_UNAVAILABLE errors
 * - Live NDJSON token streaming & stream cancellation
 * - Controlled Ollama /api/pull downloads with AbortController cancellation
 * - Connection recovery, health monitoring, context budgeting & structured planning
 */

import {
  ContextWindowBudget,
  DownloadProgress,
  EngineMode,
  LocalAIStatus,
  LocalModelInfo,
  ModelCapabilityProfile,
  ModelRouteDecision,
  ReasoningPlanResult,
  ReasoningPlanStep,
  RoutingTaskType,
  TaskStep,
} from '../../types';
import { localMemory } from '../localMemory';

export interface StreamChatResult {
  text: string;
  latencyMs: number;
  tokensPerSecond?: number;
  model: string;
  source: 'offline_heuristic' | 'ollama_local' | 'demo_simulation';
  suggestedSteps?: TaskStep[];
  routingDecision?: ModelRouteDecision;
  contextBudget?: ContextWindowBudget;
}

export type AIResponse = StreamChatResult;

export interface ModelPresetGuide {
  id: string;
  name: string;
  tag: string;
  paramSize: string;
  ramRequirement: string;
  speedRating: string;
  recommendedFor: string;
  command: string;
  supportsVision: boolean;
}

export const RECOMMENDED_LOCAL_MODELS: ModelPresetGuide[] = [
  {
    id: 'llama3.2-1b',
    name: 'Llama 3.2 (1B)',
    tag: 'llama3.2:1b',
    paramSize: '1.3B',
    ramRequirement: '1.8 GB RAM',
    speedRating: 'Fastest (CPU-Friendly)',
    recommendedFor: 'Laptops, CPU-only devices, fast general chat and summarization.',
    command: 'ollama pull llama3.2:1b',
    supportsVision: false,
  },
  {
    id: 'llama3.2-3b',
    name: 'Llama 3.2 (3B)',
    tag: 'llama3.2:3b',
    paramSize: '3.2B',
    ramRequirement: '3.5 GB RAM',
    speedRating: 'Balanced Text-Only',
    recommendedFor: 'General conversation, summarization, tool formatting, and planning.',
    command: 'ollama pull llama3.2:3b',
    supportsVision: false,
  },
  {
    id: 'qwen2.5-0.5b',
    name: 'Qwen 2.5 (0.5B)',
    tag: 'qwen2.5:0.5b',
    paramSize: '0.5B',
    ramRequirement: '800 MB RAM',
    speedRating: 'Ultra-Lightweight',
    recommendedFor: 'Extremely resource-constrained hardware and low-power CPU inference.',
    command: 'ollama pull qwen2.5:0.5b',
    supportsVision: false,
  },
  {
    id: 'phi3-mini',
    name: 'Phi-3 Mini (3.8B)',
    tag: 'phi3:mini',
    paramSize: '3.8B',
    ramRequirement: '4.2 GB RAM',
    speedRating: 'High Logic Density',
    recommendedFor: 'Mathematical, logical reasoning and structured step synthesis.',
    command: 'ollama pull phi3:mini',
    supportsVision: false,
  },
  {
    id: 'moondream',
    name: 'Moondream 2 (Vision)',
    tag: 'moondream:latest',
    paramSize: '1.8B',
    ramRequirement: '2.6 GB RAM',
    speedRating: 'Lightweight Vision',
    recommendedFor: 'Local screenshot analysis & UI Q&A on CPU-only or modest GPUs.',
    command: 'ollama pull moondream',
    supportsVision: true,
  },
  {
    id: 'mistral-7b',
    name: 'Mistral (7B)',
    tag: 'mistral:latest',
    paramSize: '7.2B',
    ramRequirement: '8.0 GB RAM / VRAM',
    speedRating: 'Desktop / GPU Recommended',
    recommendedFor: 'Complex multi-turn conversations and deep offline reasoning.',
    command: 'ollama pull mistral',
    supportsVision: false,
  },
];

const VISION_MODEL_PATTERNS = [
  'llava',
  'bakllava',
  'llama3.2-vision',
  'llama-3.2-vision',
  'moondream',
  'minicpm-v',
  'qwen2-vl',
  'qwen2.5vl',
  'qwen2.5-vl',
  'paligemma',
  'vision',
];

export function resolveBootMode(prefs: { demoModeActive?: boolean }): EngineMode {
  return prefs.demoModeActive === true ? 'demo' : 'ollama';
}

export class LocalAIManager {
  private status: LocalAIStatus = {
    connected: false,
    mode: 'ollama',
    brainState: 'runtime_unavailable',
    provider: 'Ollama Local Daemon',
    modelName: 'None',
    endpoint: 'http://localhost:11434',
    isRealLocal: false,
    statusMessage: 'Local runtime standby. Checking localhost:11434...',
    availableModels: [],
    healthChecksFailed: 0,
  };

  private activeAbortController: AbortController | null = null;
  private pullAbortController: AbortController | null = null;
  private healthMonitorId: ReturnType<typeof setInterval> | null = null;
  private listeners: Array<(status: LocalAIStatus) => void> = [];
  private pullListeners: Array<(progress: DownloadProgress) => void> = [];

  private currentDownload: DownloadProgress = {
    modelTag: '',
    status: 'idle',
    statusText: 'Idle',
    completedBytes: 0,
    totalBytes: 0,
    percent: 0,
  };

  constructor(options?: { skipInitialProbe?: boolean }) {
    const prefs = localMemory.getPreferences();
    this.status.endpoint = prefs.localAIEndpoint || 'http://localhost:11434';
    if (resolveBootMode(prefs) === 'demo') {
      this.status.mode = 'demo';
      this.status.connected = true;
      this.status.isRealLocal = false;
      this.status.provider = 'NEXUS Demo Simulator';
      this.status.modelName = 'demo-scenarios-v1';
      this.status.brainState = 'model_ready';
      this.status.statusMessage = 'Demo Simulation Mode (Explicitly Marked)';
    } else if (!options?.skipInitialProbe && typeof window !== 'undefined') {
      this.probeRuntime();
    } else {
      this.status.mode = 'ollama';
      this.status.connected = false;
      this.status.isRealLocal = false;
      this.status.brainState = 'runtime_unavailable';
      this.status.statusMessage = `Local Ollama offline at ${this.status.endpoint}. Run local probe or opt into Demo Mode explicitly.`;
    }
  }

  public getStatus(): LocalAIStatus {
    return { ...this.status };
  }

  public getDownloadProgress(): DownloadProgress {
    return { ...this.currentDownload };
  }

  public subscribe(listener: (status: LocalAIStatus) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  public subscribeDownload(listener: (progress: DownloadProgress) => void): () => void {
    this.pullListeners.push(listener);
    listener({ ...this.currentDownload });
    return () => {
      this.pullListeners = this.pullListeners.filter(l => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach(l => l({ ...this.status }));
  }

  private notifyPull(progress: DownloadProgress) {
    this.currentDownload = { ...progress };
    this.pullListeners.forEach(l => l({ ...this.currentDownload }));
  }

  public setMode(mode: EngineMode): void {
    this.status.mode = mode;
    if (mode === 'demo') {
      this.status.connected = true;
      this.status.provider = 'NEXUS Demo Simulator';
      this.status.modelName = 'demo-scenarios-v1';
      this.status.isRealLocal = false;
      this.status.brainState = 'model_ready';
      this.status.statusMessage = 'Demo Mode (Simulated Synthetic Telemetry)';
      localMemory.savePreferences({ demoModeActive: true });
      this.notify();
    } else {
      this.status.provider = 'Ollama Local Daemon';
      this.status.isRealLocal = true;
      localMemory.savePreferences({ demoModeActive: false });
      this.probeRuntime();
    }
  }

  public setEndpoint(endpoint: string): void {
    this.status.endpoint = endpoint.trim().replace(/\/+$/, '');
    localMemory.savePreferences({ localAIEndpoint: this.status.endpoint });
    this.probeRuntime();
  }

  public setModel(modelName: string): void {
    this.status.modelName = modelName;
    localMemory.savePreferences({ ollamaModel: modelName });
    if (this.status.brainState !== 'runtime_unavailable' && this.status.brainState !== 'model_unavailable') {
      this.status.brainState = 'model_ready';
      this.status.statusMessage = `Ready for inference with model: ${modelName}`;
    }
    this.notify();
  }

  /**
   * Authoritative Phase 8 Capability Detection
   * Strictly classifies llama3.2:3b, llama3.2:1b, phi3, mistral, qwen2.5 text weights as TEXT-ONLY.
   * Vision requires explicit multimodal projector/clip metadata or verified vision model tags.
   */
  public detectModelCapabilities(
    modelName: string,
    metadata?: {
      family?: string;
      families?: string[];
      ollamaCapabilities?: string[];
      contextWindow?: number;
    }
  ): ModelCapabilityProfile {
    const lower = modelName.toLowerCase();
    const families = (metadata?.families || []).map(f => f.toLowerCase());
    const ollamaCaps = (metadata?.ollamaCapabilities || []).map(c => c.toLowerCase());

    const isExplicitTextOnlyLlama =
      lower.startsWith('llama3.2:') && !lower.includes('vision');

    let supportsVision = false;
    let source: ModelCapabilityProfile['source'] = 'inferred';

    if (ollamaCaps.length > 0) {
      supportsVision = ollamaCaps.includes('vision') && !isExplicitTextOnlyLlama;
      source = 'detected';
    } else if (families.some(f => f === 'clip' || f === 'mllama' || f.includes('vision'))) {
      supportsVision = !isExplicitTextOnlyLlama;
      source = 'metadata';
    } else {
      supportsVision =
        !isExplicitTextOnlyLlama &&
        VISION_MODEL_PATTERNS.some(pattern => lower.includes(pattern));
      source = 'inferred';
    }

    const supportsTools =
      ollamaCaps.includes('tools') ||
      lower.includes('llama3.1') ||
      lower.includes('llama3.2') ||
      lower.includes('llama3.3') ||
      lower.includes('qwen2.5') ||
      lower.includes('mistral') ||
      lower.includes('command-r');

    const supportsStructuredOutput =
      !lower.includes('moondream') && !lower.includes('bakllava');

    const contextWindow =
      metadata?.contextWindow ||
      (lower.includes('llama3.2') || lower.includes('qwen2.5') || lower.includes('mistral')
        ? 8192
        : 4096);

    return {
      supportsText: true,
      supportsVision,
      supportsTools,
      supportsStructuredOutput,
      contextWindow,
      source,
    };
  }

  public probeOllama(endpointUrl?: string): Promise<LocalAIStatus> {
    return this.probeRuntime(endpointUrl);
  }

  /**
   * Honest probe to check if Ollama runtime is available at the configured endpoint
   * and inspect discovered models + real capabilities.
   */
  public async probeRuntime(endpointUrl?: string): Promise<LocalAIStatus> {
    const targetUrl = (endpointUrl || this.status.endpoint).trim().replace(/\/+$/, '');
    this.status.endpoint = targetUrl;
    this.status.brainState = 'runtime_connected';
    this.status.statusMessage = `Probing local Ollama service at ${targetUrl}...`;
    this.notify();

    const startTime = Date.now();
    try {
      const versionController = new AbortController();
      const versionTimeout = setTimeout(() => versionController.abort(), 2000);

      let versionString = '';
      try {
        const verRes = await fetch(`${targetUrl}/api/version`, {
          method: 'GET',
          signal: versionController.signal,
        });
        if (verRes.ok) {
          const verData = await verRes.json();
          versionString = verData.version || '';
        }
      } catch {
        // Optional on older Ollama builds
      } finally {
        clearTimeout(versionTimeout);
      }

      const tagsController = new AbortController();
      const tagsTimeout = setTimeout(() => tagsController.abort(), 2500);

      const res = await fetch(`${targetUrl}/api/tags`, {
        method: 'GET',
        signal: tagsController.signal,
      });

      clearTimeout(tagsTimeout);

      if (!res.ok) {
        throw new Error(`Ollama returned HTTP ${res.status}`);
      }

      const data = await res.json();
      const rawModels: Array<{
        name: string;
        size?: number;
        modified_at?: string;
        details?: {
          family?: string;
          families?: string[];
          parameter_size?: string;
          quantization_level?: string;
        };
      }> = data.models || [];

      // Best-effort /api/show metadata inspection for up to first 6 models
      const showMetadataMap = new Map<
        string,
        { families?: string[]; ollamaCapabilities?: string[] }
      >();

      await Promise.all(
        rawModels.slice(0, 6).map(async m => {
          const showCtrl = new AbortController();
          const showTimer = setTimeout(() => showCtrl.abort(), 1200);
          try {
            const showRes = await fetch(`${targetUrl}/api/show`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: m.name }),
              signal: showCtrl.signal,
            });
            if (showRes.ok) {
              const showJson = await showRes.json();
              showMetadataMap.set(m.name, {
                families: showJson.details?.families || m.details?.families,
                ollamaCapabilities: Array.isArray(showJson.capabilities)
                  ? showJson.capabilities
                  : undefined,
              });
            }
          } catch {
            // Fall back to /api/tags details
          } finally {
            clearTimeout(showTimer);
          }
        })
      );

      const parsedModels: LocalModelInfo[] = rawModels.map(m => {
        const sizeBytes = m.size || 0;
        const paramSize = m.details?.parameter_size || this.estimateParameterSize(m.name, sizeBytes);
        const quantization = m.details?.quantization_level || 'Q4_0';
        const family = m.details?.family || m.name.split(':')[0] || 'llama';
        const extra = showMetadataMap.get(m.name);
        const families = extra?.families || m.details?.families || [family];
        const capabilities = this.detectModelCapabilities(m.name, {
          family,
          families,
          ollamaCapabilities: extra?.ollamaCapabilities,
        });
        const memoryReq = this.calculateRequiredMemoryGB(sizeBytes, paramSize);
        const recHardware = this.evaluateRecommendedHardware(memoryReq);

        return {
          name: m.name,
          sizeBytes,
          parameterSize: paramSize,
          quantization,
          family,
          families,
          modifiedAt: m.modified_at,
          memoryRequiredGB: memoryReq,
          recommendedHardware: recHardware,
          capabilities,
          isVisionCapable: capabilities.supportsVision,
          description: `${paramSize} · ${quantization} · ~${memoryReq} GB RAM · ${
            capabilities.supportsVision ? 'Text + Vision' : 'Text-Only'
          }`,
        };
      });

      const latency = Date.now() - startTime;

      if (parsedModels.length === 0) {
        this.status = {
          ...this.status,
          connected: true,
          mode: 'ollama',
          brainState: 'model_unavailable',
          modelName: 'None',
          latencyMs: latency,
          isRealLocal: true,
          availableModels: [],
          ollamaVersion: versionString,
          lastProbeTime: Date.now(),
          healthChecksFailed: 0,
          lastError: undefined,
          statusMessage: 'Ollama online, but 0 models installed. Pull a model before running inference.',
        };
      } else {
        const savedPref = localMemory.getPreferences().ollamaModel;
        const activeModel = parsedModels.some(m => m.name === savedPref)
          ? savedPref
          : parsedModels[0].name;

        const route = this.routeTask('general', activeModel, parsedModels, true);

        this.status = {
          ...this.status,
          connected: true,
          mode: 'ollama',
          brainState: 'model_ready',
          modelName: activeModel,
          latencyMs: latency,
          isRealLocal: true,
          availableModels: parsedModels,
          ollamaVersion: versionString,
          lastProbeTime: Date.now(),
          healthChecksFailed: 0,
          lastError: undefined,
          activeRoute: route,
          statusMessage: `Ready: ${parsedModels.length} local model(s) discovered. Active: ${activeModel}`,
        };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Connection refused';
      this.status = {
        ...this.status,
        connected: false,
        mode: 'ollama',
        brainState: 'runtime_unavailable',
        modelName: 'None',
        latencyMs: undefined,
        isRealLocal: false,
        availableModels: [],
        ollamaVersion: undefined,
        lastProbeTime: Date.now(),
        healthChecksFailed: (this.status.healthChecksFailed || 0) + 1,
        lastError: msg,
        activeRoute: {
          status: 'MODEL_UNAVAILABLE',
          taskType: 'general',
          selectedModel: null,
          reason: `Ollama runtime unavailable at ${targetUrl}. Start Ollama with OLLAMA_ORIGINS="*".`,
          alternatives: [],
          errorCode: 'RUNTIME_OFFLINE',
        },
        statusMessage: `Ollama unavailable at ${targetUrl}. Run "OLLAMA_ORIGINS=\"*\" ollama serve" in terminal.`,
      };
    }

    this.notify();
    return { ...this.status };
  }

  public startHealthMonitor(intervalMs: number = 15000): void {
    this.stopHealthMonitor();
    this.healthMonitorId = setInterval(() => {
      if (this.status.mode === 'ollama' && this.status.brainState !== 'generating_response') {
        this.probeRuntime();
      }
    }, intervalMs);
  }

  public stopHealthMonitor(): void {
    if (this.healthMonitorId) {
      clearInterval(this.healthMonitorId);
      this.healthMonitorId = null;
    }
  }

  /**
   * Intelligent Task-Based Model Router (Phase 8)
   * Pure capability-checked routing. Never switches silently to cloud and never fakes capability.
   */
  public routeTask(
    taskType: RoutingTaskType,
    preferredModel?: string,
    overrideModels?: LocalModelInfo[],
    overrideConnected?: boolean
  ): ModelRouteDecision {
    const models = overrideModels ?? this.status.availableModels;
    const isConnected = overrideConnected ?? this.status.connected;
    const isDemo = this.status.mode === 'demo' && !overrideModels;

    if (isDemo) {
      return {
        status: 'ROUTED',
        taskType,
        selectedModel: 'demo-scenarios-v1',
        reason: `Demo mode active: routing "${taskType}" to explicit demo simulator.`,
        alternatives: [],
      };
    }

    if (!isConnected) {
      return {
        status: 'MODEL_UNAVAILABLE',
        taskType,
        selectedModel: null,
        reason: `Local runtime is disconnected at ${this.status.endpoint}. No cloud fallback will be attempted.`,
        alternatives: [],
        errorCode: 'RUNTIME_OFFLINE',
      };
    }

    if (models.length === 0) {
      return {
        status: 'MODEL_UNAVAILABLE',
        taskType,
        selectedModel: null,
        reason: 'No local models are installed in Ollama. Download a local model (e.g. llama3.2:1b) to enable inference.',
        alternatives: ['llama3.2:1b', 'llama3.2:3b', 'qwen2.5:0.5b'],
        errorCode: 'MODEL_UNAVAILABLE',
      };
    }

    // Ensure every model carries evaluated capabilities
    const normalized = models.map(m => ({
      ...m,
      capabilities:
        m.capabilities ||
        this.detectModelCapabilities(m.name, { family: m.family, families: m.families }),
    }));

    // 1. Vision tasks require verified supportsVision === true
    if (taskType === 'vision') {
      const visionModels = normalized.filter(m => m.capabilities.supportsVision);
      if (visionModels.length === 0) {
        const installedNames = normalized.map(m => m.name).join(', ');
        return {
          status: 'MODEL_UNAVAILABLE',
          taskType,
          selectedModel: null,
          reason: `MODEL_UNAVAILABLE: None of the installed models (${installedNames}) support multimodal vision. Text-only models such as llama3.2:3b cannot inspect images.`,
          alternatives: ['moondream:latest', 'llama3.2-vision:11b', 'llava:7b'],
          errorCode: 'MODEL_UNAVAILABLE',
        };
      }

      const preferredVision = preferredModel
        ? visionModels.find(m => m.name === preferredModel)
        : undefined;
      const chosen = preferredVision || visionModels[0];
      return {
        status: 'ROUTED',
        taskType,
        selectedModel: chosen.name,
        reason: `Selected "${chosen.name}" because it passed local multimodal vision capability verification (${chosen.capabilities.source}).`,
        alternatives: visionModels.filter(m => m.name !== chosen.name).map(m => m.name),
      };
    }

    // If caller explicitly prefers a specific installed model for a non-vision task
    if (preferredModel) {
      const exact = normalized.find(m => m.name === preferredModel);
      if (exact) {
        return {
          status: 'ROUTED',
          taskType,
          selectedModel: exact.name,
          reason: `Using user-selected local model "${exact.name}" for ${taskType} task (${exact.parameterSize || 'local weights'}).`,
          alternatives: normalized.filter(m => m.name !== exact.name).map(m => m.name),
        };
      }
    }

    // Score models per task specialization
    const scoreModelForTask = (m: LocalModelInfo & { capabilities: ModelCapabilityProfile }): number => {
      const n = m.name.toLowerCase();
      let score = 10;

      if (taskType === 'coding') {
        if (n.includes('coder') || n.includes('codellama') || n.includes('deepseek')) score += 40;
        if (n.includes('qwen2.5')) score += 20;
        if (n.includes('llama3.2:3b') || n.includes('mistral')) score += 15;
      } else if (taskType === 'reasoning' || taskType === 'structured_planning') {
        if (n.includes('phi3') || n.includes('deepseek-r1') || n.includes('mistral')) score += 30;
        if (m.capabilities.supportsTools) score += 12;
        if (m.memoryRequiredGB >= 3) score += 10;
        if (n.includes('0.5b')) score -= 8;
      } else if (taskType === 'summarization') {
        if (n.includes('llama3.2:1b') || n.includes('qwen2.5') || n.includes('llama3.2:3b')) score += 22;
        if (m.memoryRequiredGB <= 4.5) score += 10; // faster throughput
      } else {
        // general
        if (m.name === this.status.modelName) score += 15;
        if (!m.capabilities.supportsVision) score += 8; // prefer dedicated text model for text chat
        if (n.includes('llama3.2') || n.includes('mistral') || n.includes('qwen2.5')) score += 10;
      }

      return score;
    };

    const ranked = [...normalized].sort((a, b) => scoreModelForTask(b) - scoreModelForTask(a));
    const chosen = ranked[0];

    const reasonMap: Record<RoutingTaskType, string> = {
      general: `Balanced local text model "${chosen.name}" selected for general conversation.`,
      reasoning: `Selected "${chosen.name}" for logical density and multi-step reasoning capability.`,
      coding: `Selected "${chosen.name}" based on code generation & syntax accuracy affinity.`,
      summarization: `Selected "${chosen.name}" for fast local context condensation.`,
      structured_planning: `Selected "${chosen.name}" (${chosen.capabilities.supportsStructuredOutput ? 'structured JSON capable' : 'text planning'}) for task decomposition.`,
      vision: '',
    };

    return {
      status: 'ROUTED',
      taskType,
      selectedModel: chosen.name,
      reason: reasonMap[taskType],
      alternatives: ranked.slice(1).map(m => m.name),
    };
  }

  /**
   * Controlled Ollama /api/pull Downloader with Cancel Support
   * Never invoked automatically; user must trigger explicitly after reviewing download size.
   */
  public async pullModel(
    modelTag: string,
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<DownloadProgress> {
    const cleanTag = modelTag.trim();
    if (!cleanTag) {
      throw new Error('Model tag is required to pull a local model.');
    }

    if (this.pullAbortController) {
      throw new Error('Another model download is already in progress. Cancel it before starting a new pull.');
    }

    this.pullAbortController = new AbortController();
    const emit = (p: DownloadProgress) => {
      onProgress?.(p);
      this.notifyPull(p);
    };

    emit({
      modelTag: cleanTag,
      status: 'downloading',
      statusText: `Requesting Ollama pull for "${cleanTag}"...`,
      completedBytes: 0,
      totalBytes: 0,
      percent: 0,
    });

    try {
      const response = await fetch(`${this.status.endpoint}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanTag, stream: true }),
        signal: this.pullAbortController.signal,
      });

      if (!response.ok) {
        throw new Error(`Ollama pull failed with HTTP ${response.status}: ${response.statusText}`);
      }

      if (!response.body) {
        throw new Error('Pull response stream unavailable from Ollama.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let lastCompleted = 0;
      let lastTotal = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const evt = JSON.parse(line);
            if (evt.error) {
              throw new Error(evt.error);
            }
            if (typeof evt.completed === 'number') lastCompleted = evt.completed;
            if (typeof evt.total === 'number') lastTotal = evt.total;
            const percent = lastTotal > 0 ? Math.min(100, Math.round((lastCompleted / lastTotal) * 100)) : 0;
            const statusText = evt.status || 'Downloading layers...';
            const isVerifying = statusText.toLowerCase().includes('verifying');

            emit({
              modelTag: cleanTag,
              status: isVerifying ? 'verifying' : 'downloading',
              statusText,
              completedBytes: lastCompleted,
              totalBytes: lastTotal,
              percent,
            });
          } catch (parseErr) {
            if (parseErr instanceof Error && parseErr.message && !parseErr.message.includes('JSON')) {
              throw parseErr;
            }
          }
        }
      }

      const completed: DownloadProgress = {
        modelTag: cleanTag,
        status: 'completed',
        statusText: `Installed "${cleanTag}" locally.`,
        completedBytes: lastTotal || lastCompleted,
        totalBytes: lastTotal || lastCompleted,
        percent: 100,
      };
      emit(completed);
      await this.probeRuntime();
      return completed;
    } catch (err: unknown) {
      const isAborted = err instanceof Error && err.name === 'AbortError';
      const finalProgress: DownloadProgress = {
        modelTag: cleanTag,
        status: isAborted ? 'cancelled' : 'error',
        statusText: isAborted ? 'Download cancelled by user.' : 'Model pull failed.',
        completedBytes: 0,
        totalBytes: 0,
        percent: 0,
        error: isAborted ? undefined : err instanceof Error ? err.message : 'Download error',
      };
      emit(finalProgress);
      return finalProgress;
    } finally {
      this.pullAbortController = null;
    }
  }

  public cancelModelPull(): void {
    if (this.pullAbortController) {
      this.pullAbortController.abort();
      this.pullAbortController = null;
    }
  }

  /**
   * Context Window Budgeting (Phase 8)
   * Keeps system messages and most recent turns within safe local model context size.
   */
  public trimMessagesToContextBudget(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    maxTokens: number = 4096,
    retrievedSourcesCount: number = 0
  ): {
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
    budget: ContextWindowBudget;
  } {
    const estimateTokens = (text: string) => Math.max(1, Math.ceil(text.length / 4));
    const systemMessages = messages.filter(m => m.role === 'system');
    const turnMessages = messages.filter(m => m.role !== 'system');

    let usedTokens = systemMessages.reduce((acc, m) => acc + estimateTokens(m.content), 0);
    const reservedOutputTokens = Math.min(1024, Math.floor(maxTokens * 0.25));
    const inputCap = Math.max(512, maxTokens - reservedOutputTokens);

    const keptTurns: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
    for (let i = turnMessages.length - 1; i >= 0; i--) {
      const msg = turnMessages[i];
      const msgTokens = estimateTokens(msg.content);
      if (usedTokens + msgTokens <= inputCap || keptTurns.length === 0) {
        keptTurns.unshift(msg);
        usedTokens += msgTokens;
      } else {
        break;
      }
    }

    const truncatedMessages = turnMessages.length - keptTurns.length;
    return {
      messages: [...systemMessages, ...keptTurns],
      budget: {
        maxTokens,
        estimatedUsedTokens: usedTokens,
        includedMessages: systemMessages.length + keptTurns.length,
        truncatedMessages,
        retrievedSourcesCount,
      },
    };
  }

  /**
   * Task Decomposition & Reasoning Engine (Phase 8)
   * Separates planning & quality checks strictly from Phase 6/7 execution approval.
   */
  public async generateStructuredPlan(goal: string): Promise<ReasoningPlanResult> {
    const cleanGoal = goal.trim();
    const route = this.routeTask('structured_planning');

    const fallbackHeuristicPlan = (uncertaintyReason: string): ReasoningPlanResult => {
      const lower = cleanGoal.toLowerCase();
      const mentionsDesktop = /\b(file|folder|open|app|notify|system|desktop)\b/.test(lower);
      const mentionsMcp = /\b(mcp|server|tool|database|fetch)\b/.test(lower);

      const steps: ReasoningPlanStep[] = [
        {
          id: `plan-step-${Date.now()}-1`,
          title: 'Clarify objective & verify local context',
          detail: `Search IndexedDB user facts and user-selected documents for context relevant to "${cleanGoal.slice(0, 60)}".`,
          category: 'knowledge',
          requiresApproval: false,
        },
        {
          id: `plan-step-${Date.now()}-2`,
          title: 'Analyze constraints & safety boundaries',
          detail: 'Confirm zero cloud fallback and validate required local model capabilities.',
          category: 'reasoning',
          requiresApproval: false,
        },
      ];

      if (mentionsDesktop) {
        steps.push({
          id: `plan-step-${Date.now()}-3`,
          title: 'Propose safe desktop companion action (Phase 6)',
          detail: 'Route any file or app launch proposal through Task Center dry-run & user approval.',
          category: 'desktop_action',
          requiresApproval: true,
        });
      }

      if (mentionsMcp) {
        steps.push({
          id: `plan-step-${Date.now()}-4`,
          title: 'Propose gated MCP tool call (Phase 7)',
          detail: 'Validate JSON-RPC schema and obtain explicit per-tool approval in MCP Hub.',
          category: 'mcp_tool',
          requiresApproval: true,
        });
      }

      return {
        goal: cleanGoal,
        steps,
        qualityScore: 82,
        qualityNotes: [
          'Plan steps are isolated from direct execution.',
          'Any desktop or external tool action explicitly requires user confirmation.',
        ],
        uncertaintyNotes: [uncertaintyReason],
        proposedActionHint: mentionsDesktop || mentionsMcp ? 'Review and approve proposed actions in Task Center or MCP Hub before execution.' : undefined,
        requiresApproval: true,
        generatedBy: 'structured_heuristic',
        modelUsed: route.selectedModel || 'none',
        createdAt: Date.now(),
      };
    };

    if (route.status === 'MODEL_UNAVAILABLE' || !route.selectedModel) {
      return fallbackHeuristicPlan(
        `Local LLM unavailable (${route.reason}). Generated deterministic safety skeleton without fabricating AI reasoning.`
      );
    }

    if (this.status.mode === 'demo') {
      return fallbackHeuristicPlan(
        'Demo Mode active: structured plan generated with synthetic local planner.'
      );
    }

    try {
      const prompt = [
        `Decompose the user goal into 3 to 5 concrete, safe steps: "${cleanGoal}".`,
        'Return strict JSON only with keys: steps (array of {title, detail, category: "reasoning"|"knowledge"|"desktop_action"|"mcp_tool", requiresApproval: boolean}), qualityNotes (string[]), uncertaintyNotes (string[]).',
        'Mark desktop_action or mcp_tool steps with requiresApproval: true. Never claim actions already executed.',
      ].join(' ');

      const res = await this.streamChat([{ role: 'user', content: prompt }], {
        model: route.selectedModel,
        taskType: 'structured_planning',
      });

      const jsonMatch = res.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const steps: ReasoningPlanStep[] = Array.isArray(parsed.steps)
          ? parsed.steps.slice(0, 6).map((s: Record<string, unknown>, idx: number) => {
              const cat =
                s.category === 'knowledge' ||
                s.category === 'desktop_action' ||
                s.category === 'mcp_tool'
                  ? s.category
                  : 'reasoning';
              return {
                id: `plan-step-${Date.now()}-${idx}`,
                title: String(s.title || `Step ${idx + 1}`),
                detail: String(s.detail || ''),
                category: cat,
                requiresApproval: cat === 'desktop_action' || cat === 'mcp_tool' || Boolean(s.requiresApproval),
              };
            })
          : [];

        if (steps.length > 0) {
          return {
            goal: cleanGoal,
            steps,
            qualityScore: 90,
            qualityNotes: Array.isArray(parsed.qualityNotes)
              ? parsed.qualityNotes.map(String)
              : [`Decomposed locally by ${route.selectedModel}.`],
            uncertaintyNotes: Array.isArray(parsed.uncertaintyNotes) && parsed.uncertaintyNotes.length > 0
              ? parsed.uncertaintyNotes.map(String)
              : ['Verify factual assumptions against your indexed documents before execution.'],
            proposedActionHint: steps.some(s => s.requiresApproval)
              ? 'Approval-gated actions detected. Dispatch manually via Task Center or MCP Hub.'
              : undefined,
            requiresApproval: true,
            generatedBy: 'local_model',
            modelUsed: route.selectedModel,
            createdAt: Date.now(),
          };
        }
      }

      return fallbackHeuristicPlan(
        `Model "${route.selectedModel}" responded with freeform text rather than strict JSON; applied deterministic structured parser.`
      );
    } catch (err) {
      return fallbackHeuristicPlan(
        `Local model planning interrupted: ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    }
  }

  private estimateParameterSize(name: string, sizeBytes: number): string {
    const lower = name.toLowerCase();
    if (lower.includes(':0.5b') || lower.includes('0.5b')) return '0.5B';
    if (lower.includes(':1b') || lower.includes('1b')) return '1B';
    if (lower.includes(':1.8b') || lower.includes('moondream')) return '1.8B';
    if (lower.includes(':2b') || lower.includes('2b')) return '2B';
    if (lower.includes(':3b') || lower.includes('3b') || lower.includes('3.2b')) return '3.2B';
    if (lower.includes(':7b') || lower.includes('7b')) return '7B';
    if (lower.includes(':8b') || lower.includes('8b')) return '8B';
    if (lower.includes(':11b') || lower.includes('11b')) return '11B';
    if (lower.includes(':14b') || lower.includes('14b')) return '14B';

    const gb = sizeBytes / (1024 * 1024 * 1024);
    if (gb < 1.2) return '1B';
    if (gb < 2.5) return '3B';
    if (gb < 5.5) return '7B';
    if (gb < 10) return '14B';
    return `${Math.round(gb * 1.5)}B`;
  }

  private calculateRequiredMemoryGB(sizeBytes: number, paramSize: string): number {
    const gb = sizeBytes / (1024 * 1024 * 1024);
    if (gb > 0.1) {
      return Math.round(gb * 1.25 * 10) / 10;
    }
    const num = parseFloat(paramSize);
    if (!isNaN(num)) {
      return Math.round(num * 0.9 * 10) / 10;
    }
    return 2.0;
  }

  private evaluateRecommendedHardware(memoryReqGB: number): LocalModelInfo['recommendedHardware'] {
    if (memoryReqGB <= 2.0) return 'cpu_light';
    if (memoryReqGB <= 4.5) return 'cpu_standard';
    if (memoryReqGB <= 9.0) return 'gpu_recommended';
    return 'gpu_required';
  }

  /**
   * Aborts any ongoing stream generation
   */
  public abortGeneration(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
    if (this.status.brainState === 'generating_response') {
      this.status.brainState = 'model_ready';
      this.notify();
    }
  }

  /**
   * Multi-turn chat with real-time response streaming, context budgeting & capability routing
   */
  public async streamChat(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    options?: {
      model?: string;
      taskType?: RoutingTaskType;
      onToken?: (token: string, accumulated: string) => void;
      signal?: AbortSignal;
      retrievedSourcesCount?: number;
    }
  ): Promise<StreamChatResult> {
    const startTime = Date.now();
    const taskType: RoutingTaskType = options?.taskType || 'general';

    // 1. EXPLICIT DEMO SIMULATION MODE
    if (this.status.mode === 'demo') {
      return this.streamDemoResponse(messages, options);
    }

    // 2. STRICT HONESTY & ZERO-CLOUD-FALLBACK CHECK
    if (!this.status.connected || this.status.brainState === 'runtime_unavailable') {
      this.status.brainState = 'runtime_unavailable';
      this.notify();
      throw new Error(
        `MODEL_UNAVAILABLE: Local AI Brain is disconnected. Ollama runtime is not running on ${this.status.endpoint}. Zero cloud fallback permitted.`
      );
    }

    const routeDecision = this.routeTask(taskType, options?.model);
    this.status.activeRoute = routeDecision;

    if (routeDecision.status === 'MODEL_UNAVAILABLE' || !routeDecision.selectedModel) {
      this.status.brainState = 'model_unavailable';
      this.status.statusMessage = routeDecision.reason;
      this.notify();
      throw new Error(routeDecision.reason);
    }

    const targetModel = routeDecision.selectedModel;
    const modelObj = this.status.availableModels.find(m => m.name === targetModel);
    const maxCtx = modelObj?.capabilities?.contextWindow || 4096;

    const systemPrompt: { role: 'system'; content: string } = {
      role: 'system',
      content: [
        'You are NEXUS AI, a private local personal AI assistant running strictly on the user machine.',
        'Zero cloud APIs are used. Clearly distinguish retrieved user documents/facts from AI inferences.',
        'If context is insufficient or uncertain, state uncertainty honestly instead of fabricating facts.',
      ].join(' '),
    };

    const existingSystemMessages = messages.filter(m => m.role === 'system');
    const nonSystemMessages = messages.filter(m => m.role !== 'system');
    const rawPayload = [systemPrompt, ...existingSystemMessages, ...nonSystemMessages];

    const { messages: budgetedMessages, budget } = this.trimMessagesToContextBudget(
      rawPayload,
      maxCtx,
      options?.retrievedSourcesCount || 0
    );

    this.status.brainState = 'generating_response';
    this.status.statusMessage = `Generating (${taskType}) with ${targetModel}...`;
    this.notify();

    this.activeAbortController = new AbortController();
    const internalSignal = this.activeAbortController.signal;

    // Link external signal if provided
    if (options?.signal) {
      if (options.signal.aborted) {
        this.activeAbortController.abort();
      } else {
        options.signal.addEventListener('abort', () => this.activeAbortController?.abort(), { once: true });
      }
    }

    let fullText = '';
    let tokenCount = 0;

    try {
      const response = await fetch(`${this.status.endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: targetModel,
          messages: budgetedMessages,
          stream: true,
          options: {
            temperature: taskType === 'coding' || taskType === 'structured_planning' ? 0.25 : 0.7,
            num_ctx: maxCtx,
          },
        }),
        signal: internalSignal,
      });

      if (!response.ok) {
        throw new Error(`Ollama returned status ${response.status}: ${response.statusText}`);
      }

      if (!response.body) {
        throw new Error('Response stream body not available.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line);
            if (parsed.message?.content) {
              const delta = parsed.message.content;
              fullText += delta;
              tokenCount += 1;
              options?.onToken?.(delta, fullText);
            }
          } catch {
            // Ignore partial chunk line
          }
        }
      }

      const elapsedMs = Math.max(Date.now() - startTime, 100);
      const tokensPerSec = Math.round((tokenCount / (elapsedMs / 1000)) * 10) / 10;

      this.status.brainState = 'model_ready';
      this.status.latencyMs = elapsedMs;
      this.status.tokensPerSecond = tokensPerSec;
      this.status.statusMessage = `Completed: ${tokenCount} tokens (${tokensPerSec} tok/s) via ${targetModel}`;
      this.notify();

      return {
        text: fullText,
        latencyMs: elapsedMs,
        tokensPerSecond: tokensPerSec,
        model: targetModel,
        source: 'ollama_local',
        routingDecision: routeDecision,
        contextBudget: budget,
      };
    } catch (err: unknown) {
      const wasAborted = err instanceof Error && err.name === 'AbortError';
      this.status.brainState = wasAborted ? 'model_ready' : 'generation_failed';
      this.status.statusMessage = wasAborted
        ? 'Generation cancelled by user.'
        : err instanceof Error
        ? err.message
        : 'Inference failed';
      this.status.lastError = wasAborted ? undefined : this.status.statusMessage;
      this.notify();
      throw err;
    } finally {
      this.activeAbortController = null;
    }
  }

  private async streamDemoResponse(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    options?: { onToken?: (token: string, accumulated: string) => void; signal?: AbortSignal }
  ): Promise<StreamChatResult> {
    this.status.brainState = 'generating_response';
    this.notify();

    this.activeAbortController = new AbortController();
    const internalSignal = this.activeAbortController.signal;
    if (options?.signal) {
      if (options.signal.aborted) {
        this.activeAbortController.abort();
      } else {
        options.signal.addEventListener('abort', () => this.activeAbortController?.abort(), { once: true });
      }
    }

    const lastUserMsg = [...messages].reverse().find(m => m.role === 'user')?.content || '';
    const sampleReply = `[DEMO SIMULATION]: Operating in explicit demo mode. Token streaming simulated locally with zero cloud calls. Prompt received: "${lastUserMsg.slice(0, 60)}". Connect Ollama at ${this.status.endpoint} for live neural weights.`;

    const tokens = sampleReply.split(' ');
    let full = '';
    const startTime = Date.now();

    try {
      for (let i = 0; i < tokens.length; i++) {
        if (internalSignal.aborted || options?.signal?.aborted) {
          this.status.brainState = 'model_ready';
          this.notify();
          throw new DOMException('Aborted', 'AbortError');
        }
        const piece = (i === 0 ? '' : ' ') + tokens[i];
        full += piece;
        options?.onToken?.(piece, full);
        await new Promise(r => setTimeout(r, 35));
      }

      const elapsed = Date.now() - startTime;
      this.status.brainState = 'model_ready';
      this.notify();

      return {
        text: full,
        latencyMs: elapsed,
        tokensPerSecond: 25.0,
        model: 'demo-scenarios-v1',
        source: 'demo_simulation',
      };
    } finally {
      this.activeAbortController = null;
    }
  }

  /**
   * One-click benchmark to test real inference on the host model
   */
  public async testRealInference(): Promise<{
    passed: boolean;
    latencyMs: number;
    tokensPerSecond: number;
    responsePreview: string;
    error?: string;
  }> {
    if (!this.status.connected || this.status.availableModels.length === 0) {
      return {
        passed: false,
        latencyMs: 0,
        tokensPerSecond: 0,
        responsePreview: '',
        error: 'Local runtime or model unavailable. Start Ollama and verify connection.',
      };
    }

    const testPrompt = [{ role: 'user' as const, content: 'Say "NEXUS verified" in 3 words.' }];
    const startTime = Date.now();

    try {
      const res = await this.streamChat(testPrompt, {
        model: this.status.modelName,
      });

      return {
        passed: true,
        latencyMs: res.latencyMs,
        tokensPerSecond: res.tokensPerSecond || 0,
        responsePreview: res.text.trim().slice(0, 80),
      };
    } catch (err: unknown) {
      return {
        passed: false,
        latencyMs: Date.now() - startTime,
        tokensPerSecond: 0,
        responsePreview: '',
        error: err instanceof Error ? err.message : 'Inference test failed',
      };
    }
  }

  /**
   * Query processor wrapper with honest disconnection handling (never fakes AI answers when ollama is disconnected)
   */
  public async processQuery(query: string): Promise<{
    text: string;
    source: 'offline_heuristic' | 'ollama_local' | 'demo_simulation';
    latencyMs: number;
    model: string;
    suggestedSteps?: TaskStep[];
  }> {
    if (this.status.mode === 'ollama') {
      if (this.status.connected && this.status.availableModels.length > 0) {
        const res = await this.streamChat([{ role: 'user', content: query }]);
        return {
          text: res.text,
          source: 'ollama_local',
          latencyMs: res.latencyMs,
          model: res.model,
        };
      }
      // Honest disconnection message rather than fabricating an AI answer
      return {
        text: `MODEL_UNAVAILABLE: Local Ollama runtime is not connected at ${this.status.endpoint}. Start Ollama ("OLLAMA_ORIGINS=\\"*\\" ollama serve") and ensure a local model is installed. No cloud inference fallback will be used.`,
        source: 'offline_heuristic',
        latencyMs: 15,
        model: 'runtime-offline',
      };
    }

    if (this.status.mode === 'demo') {
      const res = await this.streamDemoResponse([{ role: 'user', content: query }]);
      return {
        text: res.text,
        source: 'demo_simulation',
        latencyMs: res.latencyMs,
        model: res.model,
      };
    }

    // Explicit local_offline pattern mode
    await new Promise(r => setTimeout(r, 80));
    return {
      text: `NEXUS Offline Pattern Engine: Received "${query}". Zero cloud API calls made. Switch to Ollama Local Adapter for full neural generation.`,
      source: 'offline_heuristic',
      latencyMs: 80,
      model: 'nexus-pattern-core-v1',
    };
  }
}

export const localAIManager = new LocalAIManager();
