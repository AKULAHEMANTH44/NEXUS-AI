/**
 * Local AI Intelligence View — Phase 8: Advanced Local AI Intelligence
 * Dedicated Unified Runtime, Hardware Manager, Task Router, Knowledge Indexer & Reasoning Workspace
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  DownloadProgress,
  EmergencyStopState,
  HardwareProfile,
  IndexedDocument,
  LocalAIStatus,
  MemoryItem,
  ModelRecommendation,
  ModelRouteDecision,
  ReasoningPlanResult,
  RetrievalMatch,
  RoutingTaskType,
} from '../types';
import { localAIManager } from '../modules/localAIManager';
import { deviceManager } from '../modules/deviceManager';
import { indexedDBManager } from '../modules/indexedDB';
import { activityLogger } from '../modules/activityLogger';
import { LocalAIDiagnosticsModal } from '../components/LocalAIDiagnosticsModal';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  FileText,
  HardDrive,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';

interface LocalIntelligenceViewProps {
  localAIStatus: LocalAIStatus;
  emergencyState: EmergencyStopState;
}

const TASK_TYPES: Array<{ id: RoutingTaskType; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'reasoning', label: 'Reasoning' },
  { id: 'coding', label: 'Coding' },
  { id: 'vision', label: 'Vision' },
  { id: 'summarization', label: 'Summarize' },
  { id: 'structured_planning', label: 'Planning' },
];

export const LocalIntelligenceView: React.FC<LocalIntelligenceViewProps> = ({
  localAIStatus,
  emergencyState,
}) => {
  const [hwProfile, setHwProfile] = useState<HardwareProfile | null>(null);
  const [recommendations, setRecommendations] = useState<ModelRecommendation[]>([]);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress>(
    localAIManager.getDownloadProgress()
  );
  const [isProbing, setIsProbing] = useState(false);
  const [healthMonitorOn, setHealthMonitorOn] = useState(false);
  const [endpointInput, setEndpointInput] = useState(localAIStatus.endpoint);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  // Intelligent Routing & Streaming Studio
  const [selectedTask, setSelectedTask] = useState<RoutingTaskType>('general');
  const [routeDecision, setRouteDecision] = useState<ModelRouteDecision>(
    localAIManager.routeTask('general')
  );
  const [studioPrompt, setStudioPrompt] = useState('');
  const [streamOutput, setStreamOutput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [planResult, setPlanResult] = useState<ReasoningPlanResult | null>(null);
  const [isPlanning, setIsPlanning] = useState(false);

  // Local Knowledge & Document Indexing
  const [documents, setDocuments] = useState<IndexedDocument[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [dbStats, setDbStats] = useState({
    sessionCount: 0,
    messageCount: 0,
    memoryCount: 0,
    documentCount: 0,
    formattedStorage: '0 KB',
  });
  const [knowledgeQuery, setKnowledgeQuery] = useState('');
  const [searchResults, setSearchResults] = useState<RetrievalMatch[]>([]);
  const [factKey, setFactKey] = useState('');
  const [factContent, setFactContent] = useState('');
  const [knowledgeNotice, setKnowledgeNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadKnowledgeData = async () => {
    const [docs, mems, stats] = await Promise.all([
      indexedDBManager.getDocuments(),
      indexedDBManager.getMemories(),
      indexedDBManager.getDatabaseStats(),
    ]);
    setDocuments(docs);
    setMemories(mems);
    setDbStats(stats);
  };

  useEffect(() => {
    let mounted = true;
    deviceManager.getDetailedHardwareProfile().then(profile => {
      if (!mounted) return;
      setHwProfile(profile);
      setRecommendations(
        deviceManager.getModelRecommendations(profile, localAIStatus.availableModels)
      );
    });
    loadKnowledgeData();

    const unsubDownload = localAIManager.subscribeDownload(p => {
      setDownloadProgress(p);
    });

    return () => {
      mounted = false;
      unsubDownload();
    };
  }, []);

  useEffect(() => {
    setRouteDecision(localAIManager.routeTask(selectedTask));
    if (hwProfile) {
      setRecommendations(
        deviceManager.getModelRecommendations(hwProfile, localAIStatus.availableModels)
      );
    }
  }, [localAIStatus, selectedTask, hwProfile]);

  useEffect(() => {
    return () => {
      localAIManager.stopHealthMonitor();
    };
  }, []);

  const handleProbeRuntime = async () => {
    setIsProbing(true);
    localAIManager.setEndpoint(endpointInput);
    await localAIManager.probeRuntime(endpointInput);
    setIsProbing(false);
  };

  const handleToggleHealthMonitor = () => {
    if (healthMonitorOn) {
      localAIManager.stopHealthMonitor();
      setHealthMonitorOn(false);
    } else {
      localAIManager.startHealthMonitor(15000);
      setHealthMonitorOn(true);
    }
  };

  const handlePullModel = async (rec: ModelRecommendation) => {
    if (emergencyState.isTriggered) return;
    activityLogger.log(
      'system_status',
      'Local Model Download Started',
      `User authorized pull of ${rec.tag} (~${rec.estimatedDownloadGB} GB).`,
      'info'
    );
    await localAIManager.pullModel(rec.tag);
  };

  const handleRunRoutedInference = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = studioPrompt.trim();
    if (!prompt || isStreaming || emergencyState.isTriggered) return;

    setStreamError(null);
    setStreamOutput('');
    setIsStreaming(true);

    try {
      const knowledgeMatches = await indexedDBManager.searchKnowledge(prompt, 4);
      const messagesPayload: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];

      if (knowledgeMatches.length > 0) {
        const contextBlock = knowledgeMatches
          .map(
            m =>
              `[${m.provenance === 'user_provided' ? 'USER SOURCE' : 'AI NOTE'}: ${m.sourceLabel}] ${m.content}`
          )
          .join('\n');
        messagesPayload.push({
          role: 'system',
          content: `Use retrieved local knowledge honestly:\n${contextBlock}`,
        });
      }
      messagesPayload.push({ role: 'user', content: prompt });

      await localAIManager.streamChat(messagesPayload, {
        taskType: selectedTask,
        retrievedSourcesCount: knowledgeMatches.length,
        onToken: (_delta, acc) => setStreamOutput(acc),
      });
    } catch (err: unknown) {
      setStreamError(err instanceof Error ? err.message : 'Inference failed');
    } finally {
      setIsStreaming(false);
    }
  };

  const handleGeneratePlan = async () => {
    const goal = studioPrompt.trim() || 'Analyze uploaded project notes and prepare an execution checklist';
    if (isPlanning || emergencyState.isTriggered) return;
    setIsPlanning(true);
    setStreamError(null);
    try {
      const plan = await localAIManager.generateStructuredPlan(goal);
      setPlanResult(plan);
      activityLogger.log('task_planned', 'Phase 8 Structured Plan Created', plan.goal, 'info');
    } finally {
      setIsPlanning(false);
    }
  };

  const handleUploadDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setKnowledgeNotice(null);

    try {
      for (let i = 0; i < files.length; i++) {
        const indexed = await indexedDBManager.indexUserDocument(files[i]);
        activityLogger.log(
          'task_planned',
          'User Document Indexed Locally',
          `${indexed.fileName} (${indexed.chunkCount} chunks)`,
          'success'
        );
      }
      await loadKnowledgeData();
      setKnowledgeNotice(`Indexed ${files.length} user-selected document(s) into local IndexedDB.`);
    } catch (err: unknown) {
      setKnowledgeNotice(err instanceof Error ? err.message : 'Document indexing failed');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSearchKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!knowledgeQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const hits = await indexedDBManager.searchKnowledge(knowledgeQuery, 8);
    setSearchResults(hits);
  };

  const handleAddFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factKey.trim() || !factContent.trim()) return;
    await indexedDBManager.saveMemory(factKey, factContent, 'fact');
    setFactKey('');
    setFactContent('');
    await loadKnowledgeData();
    setKnowledgeNotice('Saved local user fact to IndexedDB.');
  };

  const handleDeleteDocument = async (id: string) => {
    await indexedDBManager.deleteDocument(id);
    await loadKnowledgeData();
    if (knowledgeQuery.trim()) {
      setSearchResults(await indexedDBManager.searchKnowledge(knowledgeQuery, 8));
    }
  };

  const handleDeleteMemory = async (id: string) => {
    await indexedDBManager.deleteMemory(id);
    await loadKnowledgeData();
    if (knowledgeQuery.trim()) {
      setSearchResults(await indexedDBManager.searchKnowledge(knowledgeQuery, 8));
    }
  };

  const handlePurgeIndex = async () => {
    if (window.confirm('Clear all indexed user documents from local IndexedDB?')) {
      await indexedDBManager.clearAllDocuments();
      setSearchResults([]);
      await loadKnowledgeData();
      setKnowledgeNotice('All indexed documents removed.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">
            Local AI Intelligence Runtime
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
            <span>100% On-Device Inference</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400">Zero Cloud Fallback</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {localAIStatus.availableModels.length} Installed Model(s)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={handleToggleHealthMonitor}
            className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              healthMonitorOn
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-600'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{healthMonitorOn ? 'Health Watch: ON' : 'Health Watch: OFF'}</span>
          </button>

          <button
            onClick={() => setDiagnosticsOpen(true)}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Run Phase 8 Diagnostics</span>
          </button>
        </div>
      </div>

      {/* Section 1: Runtime Connection & Hardware Profile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Runtime Endpoint & Connection Recovery */}
        <div className="lg:col-span-6 p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-cyan-400" />
                <h2 className="text-sm font-bold text-white">Unified Local Runtime</h2>
              </div>
              <span
                className={`text-xs font-mono ${
                  localAIStatus.mode === 'demo'
                    ? 'text-amber-400'
                    : localAIStatus.connected
                    ? 'text-emerald-400'
                    : 'text-red-400'
                }`}
              >
                {localAIStatus.mode === 'demo'
                  ? 'Demo Simulator'
                  : localAIStatus.connected
                  ? `Online (${localAIStatus.latencyMs ?? 0}ms)`
                  : 'Disconnected'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={endpointInput}
                onChange={e => setEndpointInput(e.target.value)}
                placeholder="http://localhost:11434"
                className="flex-1 px-3.5 py-2 text-xs font-mono bg-slate-950 text-slate-200 border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
              />
              <button
                onClick={handleProbeRuntime}
                disabled={isProbing}
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isProbing ? 'animate-spin' : ''}`} />
                <span>{isProbing ? 'Probing...' : 'Probe & Recover'}</span>
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">{localAIStatus.statusMessage}</p>
          </div>

          <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
            <span>
              Engine: {localAIStatus.provider}
              {localAIStatus.ollamaVersion ? ` · v${localAIStatus.ollamaVersion}` : ''}
            </span>
            <span>
              Failed Probes: {localAIStatus.healthChecksFailed ?? 0} · Throughput:{' '}
              {localAIStatus.tokensPerSecond ? `${localAIStatus.tokensPerSecond} tok/s` : 'Standby'}
            </span>
          </div>
        </div>

        {/* Hardware Profile & Memory Telemetry */}
        <div className="lg:col-span-6 p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-cyan-400" />
                <h2 className="text-sm font-bold text-white">Hardware & Memory Telemetry</h2>
              </div>
              <span className="text-xs font-mono text-cyan-400">
                {hwProfile ? hwProfile.tier.replace('_', ' ') : 'Detecting...'}
              </span>
            </div>

            {hwProfile ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-[11px] text-slate-400 block">Operating System</span>
                  <span className="font-semibold text-white">{hwProfile.os}</span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">CPU Architecture</span>
                  <span className="font-semibold text-white font-mono">
                    {hwProfile.cpuArch} · {hwProfile.cpuCores}c
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">Host RAM Estimate</span>
                  <span className="font-semibold text-white font-mono tabular-nums">
                    {hwProfile.estimatedMemoryGB !== null
                      ? `${hwProfile.estimatedMemoryGB} GB+`
                      : 'Browser Masked'}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-[11px] text-slate-400 block">GPU / WebGPU Acceleration</span>
                  <span className="font-semibold text-slate-200 truncate block">
                    {hwProfile.gpuDetected
                      ? hwProfile.gpuAdapterName || 'WebGPU Hardware Detected'
                      : 'No WebGPU Adapter (CPU Inference Mode)'}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 block">IndexedDB Footprint</span>
                  <span className="font-semibold text-cyan-300 font-mono tabular-nums">
                    {dbStats.formattedStorage}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Probing host hardware capabilities...</p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-800/80 text-[11px] text-slate-400">
            CPU-only operation remains fully functional. Web browsers cap RAM reporting at 8 GB for fingerprinting privacy.
          </div>
        </div>
      </div>

      {/* Section 2: Installed Local Models & Capability Matrix */}
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-white">Installed Models & Verified Capabilities</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Text-only models (including llama3.2:3b) are never misclassified as vision models
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            Active Default: {localAIStatus.modelName}
          </span>
        </div>

        {localAIStatus.availableModels.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-medium">
                  <th className="py-2.5 pr-4">Model Tag</th>
                  <th className="py-2.5 pr-4">Params / Quant</th>
                  <th className="py-2.5 pr-4 text-right">Est. RAM</th>
                  <th className="py-2.5 pr-4">Text</th>
                  <th className="py-2.5 pr-4">Vision</th>
                  <th className="py-2.5 pr-4">Tools</th>
                  <th className="py-2.5 text-right">Selection</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {localAIStatus.availableModels.map(m => {
                  const caps =
                    m.capabilities ||
                    localAIManager.detectModelCapabilities(m.name, {
                      family: m.family,
                      families: m.families,
                    });
                  const isActive = localAIStatus.modelName === m.name;
                  return (
                    <tr key={m.name} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 pr-4 font-mono font-semibold text-white">{m.name}</td>
                      <td className="py-3 pr-4 font-mono text-slate-300 tabular-nums">
                        {m.parameterSize || '—'} · {m.quantization || 'Q4'}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-300 text-right tabular-nums">
                        {m.memoryRequiredGB} GB
                      </td>
                      <td className="py-3 pr-4 text-emerald-400 font-mono">Yes</td>
                      <td className={`py-3 pr-4 font-mono ${caps.supportsVision ? 'text-cyan-400' : 'text-slate-500'}`}>
                        {caps.supportsVision ? 'Yes (Multimodal)' : 'No (Text-Only)'}
                      </td>
                      <td className={`py-3 pr-4 font-mono ${caps.supportsTools ? 'text-emerald-400' : 'text-slate-500'}`}>
                        {caps.supportsTools ? 'Yes' : 'No'}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => localAIManager.setModel(m.name)}
                          className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                            isActive
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                          }`}
                        >
                          {isActive ? 'Active' : 'Set Active'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-6 text-center space-y-2 text-xs text-slate-400">
            <p className="text-slate-200 font-medium">No local Ollama models detected.</p>
            <p>
              Start Ollama with <code className="font-mono text-cyan-300">OLLAMA_ORIGINS="*" ollama serve</code> and install a lightweight model below or via terminal.
            </p>
          </div>
        )}
      </div>

      {/* Section 3: Intelligent Model Router & Context / Reasoning Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Router & Prompt Console */}
        <div className="lg:col-span-7 p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-white">Intelligent Task Router & Reasoning</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Select task type to verify model selection, grounding retrieval, and plan decomposition
              </p>
            </div>
          </div>

          {/* Interactive Task Type Selector */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            {TASK_TYPES.map(t => (
              <button
                key={t.id}
                onClick={() => setSelectedTask(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selectedTask === t.id
                    ? 'bg-cyan-400 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Active Route Decision Readout */}
          <div
            className={`p-3.5 rounded-xl border text-xs space-y-1 ${
              routeDecision.status === 'ROUTED'
                ? 'bg-slate-950/70 border-slate-800 text-slate-200'
                : 'bg-amber-950/30 border-amber-500/40 text-amber-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold">
                {routeDecision.status === 'ROUTED'
                  ? `Routed Model: ${routeDecision.selectedModel}`
                  : 'MODEL_UNAVAILABLE'}
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                Task: {routeDecision.taskType}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">{routeDecision.reason}</p>
          </div>

          {/* Prompt & Plan Controls */}
          <form onSubmit={handleRunRoutedInference} className="space-y-3">
            <textarea
              value={studioPrompt}
              onChange={e => setStudioPrompt(e.target.value)}
              rows={3}
              placeholder="Enter a coding question, analysis request, or goal to test routed inference & structured planning..."
              className="w-full px-3.5 py-2.5 text-xs bg-slate-950 text-slate-100 placeholder-slate-500 border border-slate-700 rounded-xl focus:outline-none focus:border-cyan-500"
              disabled={isStreaming || emergencyState.isTriggered}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={() => localAIManager.abortGeneration()}
                    className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
                  >
                    <Square className="w-3.5 h-3.5 fill-white" />
                    <span>Cancel Stream</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!studioPrompt.trim() || emergencyState.isTriggered}
                    className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Run Routed Inference</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleGeneratePlan}
                  disabled={isPlanning || emergencyState.isTriggered}
                  className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{isPlanning ? 'Decomposing...' : 'Decompose Structured Plan'}</span>
                </button>
              </div>

              <span className="text-[11px] text-slate-400">
                Uses local IndexedDB retrieval automatically
              </span>
            </div>
          </form>

          {streamError && (
            <div className="p-3 rounded-lg bg-red-950/40 border border-red-500/40 text-xs text-red-200 flex items-start gap-2">
              <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{streamError}</span>
            </div>
          )}

          {streamOutput && (
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="text-[11px] font-mono text-cyan-400">Live Local Output Stream</div>
              <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                {streamOutput}
              </div>
            </div>
          )}
        </div>

        {/* Structured Plan & Uncertainty Inspector */}
        <div className="lg:col-span-5 p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <h2 className="text-sm font-bold text-white">Task Decomposition & Quality Check</h2>
            <span className="text-[11px] font-mono text-slate-400">Approval-Gated</span>
          </div>

          {planResult ? (
            <div className="space-y-4 text-xs">
              <div>
                <p className="font-semibold text-white">{planResult.goal}</p>
                <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                  Source: {planResult.generatedBy} · Model: {planResult.modelUsed}
                </p>
              </div>

              <div className="space-y-2">
                {planResult.steps.map((s, idx) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-200">
                        {idx + 1}. {s.title}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {s.category}
                        {s.requiresApproval ? ' · Approval Required' : ''}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{s.detail}</p>
                  </div>
                ))}
              </div>

              {planResult.uncertaintyNotes.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-500/30 text-[11px] text-amber-200 space-y-1">
                  <span className="font-semibold block">Uncertainty & Verification Notes</span>
                  {planResult.uncertaintyNotes.map((note, idx) => (
                    <p key={idx} className="text-amber-200/80">
                      · {note}
                    </p>
                  ))}
                </div>
              )}

              {planResult.proposedActionHint && (
                <p className="text-[11px] text-cyan-300 font-medium">
                  {planResult.proposedActionHint}
                </p>
              )}
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400 space-y-2">
              <p className="text-slate-300 font-medium">No active reasoning plan</p>
              <p className="max-w-xs mx-auto leading-relaxed">
                Click "Decompose Structured Plan" to break down a goal with uncertainty reporting. Desktop and MCP actions stay gated behind Phase 6 & 7 confirmations.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Section 4: Hardware-Aware Recommendations & Controlled Model Downloader */}
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-white">
              Hardware-Aware Model Recommendations & Explicit Downloads
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Models are never downloaded automatically. Storage sizes are displayed before any pull.
            </p>
          </div>
          {downloadProgress.status !== 'idle' && (
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-cyan-300">
                {downloadProgress.modelTag}: {downloadProgress.statusText} ({downloadProgress.percent}%)
              </span>
              {(downloadProgress.status === 'downloading' ||
                downloadProgress.status === 'verifying') && (
                <button
                  onClick={() => localAIManager.cancelModelPull()}
                  className="px-2.5 py-1 text-xs font-sans font-semibold text-white bg-red-600 hover:bg-red-500 rounded transition-colors"
                >
                  Cancel Pull
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {recommendations.map(rec => (
            <div
              key={rec.tag}
              className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col justify-between space-y-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-bold text-white">{rec.name}</span>
                  <span
                    className={`text-[10px] font-mono shrink-0 ${
                      rec.fitStatus === 'optimal'
                        ? 'text-emerald-400'
                        : rec.fitStatus === 'tight_cpu'
                        ? 'text-amber-400'
                        : 'text-red-400'
                    }`}
                  >
                    {rec.fitStatus === 'optimal'
                      ? 'Optimal Fit'
                      : rec.fitStatus === 'tight_cpu'
                      ? 'Tight CPU'
                      : 'Too Large'}
                  </span>
                </div>

                <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {rec.parameterSize} · Download ~{rec.estimatedDownloadGB} GB · RAM ~{rec.estimatedRamGB} GB
                </div>

                <div className="text-[11px] text-slate-300">
                  Capabilities: Text{rec.supportsVision ? ' · Vision' : ' Only'}
                  {rec.supportsTools ? ' · Tools' : ''}
                </div>

                <p className="text-[11px] text-slate-400 leading-snug">{rec.reason}</p>

                {rec.warning && (
                  <p className="text-[11px] text-amber-300 flex items-start gap-1 leading-snug">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{rec.warning}</span>
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                <code className="text-[10px] font-mono text-slate-400 truncate">{rec.tag}</code>
                {rec.isInstalled ? (
                  <span className="text-[11px] font-mono text-emerald-400 flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Installed
                  </span>
                ) : (
                  <button
                    onClick={() => handlePullModel(rec)}
                    disabled={
                      !localAIStatus.connected ||
                      downloadProgress.status === 'downloading' ||
                      emergencyState.isTriggered
                    }
                    className="px-2.5 py-1 text-[11px] font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 rounded transition-colors flex items-center gap-1 shrink-0"
                    title={`Pull ${rec.tag} (${rec.estimatedDownloadGB} GB)`}
                  >
                    <Download className="w-3 h-3" />
                    <span>Pull ({rec.estimatedDownloadGB}GB)</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 5: Local Knowledge & User-Selected Document Indexer */}
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-bold text-white">
                Local Knowledge, Memory & Document Index
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Indexes strictly user-selected files and facts in IndexedDB. Never scans local folders automatically.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.py,.html,.css,.log,.yaml,.yml,.sql"
              onChange={handleUploadDocument}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Index User File</span>
            </button>
            {documents.length > 0 && (
              <button
                onClick={handlePurgeIndex}
                className="px-3 py-2 text-xs font-medium text-red-300 hover:text-white bg-red-950/40 hover:bg-red-900/60 border border-red-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Clear Docs
              </button>
            )}
          </div>
        </div>

        {knowledgeNotice && (
          <div className="text-xs text-cyan-300 font-mono">{knowledgeNotice}</div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Hybrid Search & Source Attribution */}
          <div className="lg:col-span-7 space-y-4">
            <form onSubmit={handleSearchKnowledge} className="flex gap-2">
              <input
                type="text"
                value={knowledgeQuery}
                onChange={e => setKnowledgeQuery(e.target.value)}
                placeholder="Search local documents, user facts, and indexed conversations..."
                className="flex-1 px-3.5 py-2 text-xs bg-slate-950 text-slate-100 border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-cyan-400" />
                <span>Search</span>
              </button>
            </form>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {searchResults.length > 0 ? (
                searchResults.map(match => (
                  <div
                    key={match.id}
                    className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-white">
                        {match.sourceLabel}
                        <span className="mx-1.5 text-slate-600">·</span>
                        <span
                          className={
                            match.provenance === 'user_provided'
                              ? 'text-emerald-400 font-mono'
                              : 'text-amber-300 font-mono'
                          }
                        >
                          {match.provenance === 'user_provided'
                            ? 'User-Provided Fact/Doc'
                            : 'AI-Generated History'}
                        </span>
                      </span>
                      <span className="font-mono text-cyan-400 tabular-nums shrink-0">
                        score {match.score.toFixed(2)}
                      </span>
                    </div>
                    <p className="text-slate-300 text-[11px] leading-relaxed">{match.content}</p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500 py-4">
                  Enter a query above to verify local retrieval and source attribution across {dbStats.documentCount} document(s), {dbStats.memoryCount} user fact(s), and {dbStats.messageCount} message(s).
                </p>
              )}
            </div>

            {/* Quick Add User Fact */}
            <form onSubmit={handleAddFact} className="pt-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={factKey}
                onChange={e => setFactKey(e.target.value)}
                placeholder="Fact key (e.g. project_goal)"
                className="sm:col-span-4 px-3 py-2 text-xs bg-slate-950 text-slate-100 border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
              />
              <input
                type="text"
                value={factContent}
                onChange={e => setFactContent(e.target.value)}
                placeholder="Trusted user-provided fact content..."
                className="sm:col-span-6 px-3 py-2 text-xs bg-slate-950 text-slate-100 border border-slate-700 rounded-lg focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                disabled={!factKey.trim() || !factContent.trim()}
                className="sm:col-span-2 px-3 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 rounded-lg transition-colors"
              >
                Save Fact
              </button>
            </form>
          </div>

          {/* Right: Indexed Documents & Facts Inventory with Deletion */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>Indexed User Files ({documents.length}) & Facts ({memories.length})</span>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {documents.map(doc => (
                <div
                  key={doc.id}
                  className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-slate-200 font-medium truncate">{doc.fileName}</p>
                      <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {doc.chunkCount} chunk(s) · {doc.charCount} chars
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDeleteDocument(doc.id)}
                    className="p-1 text-slate-400 hover:text-red-400 transition-colors shrink-0"
                    title="Delete indexed document"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              {memories.map(mem => (
                <div
                  key={mem.id}
                  className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-emerald-300 font-mono text-[11px] truncate">{mem.key}</p>
                    <p className="text-slate-300 text-[11px] truncate">{mem.content}</p>
                  </div>
                  <button
                    onClick={() => handleDeleteMemory(mem.id)}
                    className="p-1 text-slate-400 hover:text-red-400 transition-colors shrink-0"
                    title="Delete stored fact"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              {documents.length === 0 && memories.length === 0 && (
                <p className="text-xs text-slate-500 py-4">
                  No indexed user documents or stored facts yet.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Phase 8 Automated Diagnostics Modal */}
      <LocalAIDiagnosticsModal
        isOpen={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
      />
    </div>
  );
};
