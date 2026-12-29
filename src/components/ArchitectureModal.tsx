/**
 * Architecture Guide Modal
 * Comprehensive in-app technical reference for NEXUS AI Phase 1: Foundation
 */

import React from 'react';
import { 
  X, 
  Cpu, 
  ShieldCheck, 
  Layers, 
  Terminal, 
  CheckCircle2, 
  Lock, 
  Mic, 
  Monitor, 
  AlertOctagon, 
  HardDrive 
} from 'lucide-react';

interface ArchitectureModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ArchitectureModal: React.FC<ArchitectureModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl max-h-[85vh] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">NEXUS AI — Architecture Specification</h2>
              <p className="text-xs text-slate-400">Phases 1–10: Local Runtime, Voice, Vision, Companion, Safe Control, MCP, Intelligence, Multi-Device Sync &amp; Production Readiness</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-slate-300 text-xs leading-relaxed">
          {/* Section 1: Core Principles */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
            <h3 className="text-sm font-bold text-cyan-400 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>1. Zero Mandatory API-Key Architecture</span>
            </h3>
            <p className="text-slate-300">
              Unlike cloud-tethered assistants, NEXUS AI does not mandate OpenAI, Gemini, Groq, or Anthropic API keys.
              It incorporates a built-in offline heuristic reasoning engine and an adapter architecture ready for local
              Ollama (<code className="text-cyan-300">localhost:11434</code>) and WebGPU models. Once downloaded, local models
              operate 100% offline without internet or recurring subscription fees.
            </p>
          </div>

          {/* Section 2: 10 Modular Components */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-400" />
              <span>2. Decoupled Modular Architecture</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">voiceEngine (Phase 3 Advanced)</span>
                <p className="text-slate-400 text-[11px]">
                  Continuous hands-free conversation with auto-rearm listening; instant speech interruption that cuts speech synthesis and aborts in-flight LLM token generation; low-latency sentence-by-sentence queue synthesis; and multi-dialect STT supporting Indian English (<code className="text-cyan-300 font-mono">en-IN</code>), Hindi, and British/American dialects.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">localAIManager (Phase 8 Unified Runtime)</span>
                <p className="text-slate-400 text-[11px]">
                  Unified Ollama runtime with text/vision capability verification, task-based model routing, MODEL_UNAVAILABLE honesty guards, NDJSON streaming & cancellation, controlled /api/pull downloads, context budgeting, and structured planning.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">screenIntelligence</span>
                <p className="text-slate-400 text-[11px]">
                  Consent-governed display capture via getDisplayMedia with automated confidential field redaction.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">taskPlanner</span>
                <p className="text-slate-400 text-[11px]">
                  Synthesizes structured multi-step tasks with explicit risk classification and dry-run previews.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">actionExecutor</span>
                <p className="text-slate-400 text-[11px]">
                  Safely iterates tasks; browser sandbox steps run directly; OS steps route to desktop bridge.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">safetyManager</span>
                <p className="text-slate-400 text-[11px]">
                  Destructive command detection, user confirmation gates, and hardware Emergency Stop kill-switch.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">deviceManager</span>
                <p className="text-slate-400 text-[11px]">
                  Hardware profiling, WebGPU capability probing, and cross-platform compatibility specifications.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">indexedDB & localMemory</span>
                <p className="text-slate-400 text-[11px]">
                  Persistent multi-turn conversation sessions, messages, and long-term memory retrieval stored 100% offline in browser IndexedDB.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">activityLogger</span>
                <p className="text-slate-400 text-[11px]">
                  Tamper-evident append-only audit trail logging all queries, safety blocks, and system events.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">desktopBridge</span>
                <p className="text-slate-400 text-[11px]">
                  Honest IPC interface probing localhost:9876 for the Native Desktop Companion daemon.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-950/40 border border-slate-800 space-y-1">
                <span className="font-mono text-cyan-300 font-semibold">multiDeviceManager (Phase 9)</span>
                <p className="text-slate-400 text-[11px]">
                  In-memory token pairing, replay-protected hub sync (disabled by default, private files/screenshots excluded), and target-approved task handoffs across desktop and mobile browsers.
                </p>
              </div>
            </div>
          </div>

          {/* Section 3: Honest Functionality Contract */}
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
            <h3 className="text-sm font-bold text-amber-400 flex items-center gap-2">
              <Terminal className="w-4 h-4" />
              <span>3. Honest Functionality Contract (Phase 1 vs Phase 2)</span>
            </h3>
            <ul className="space-y-1.5 text-slate-300 text-[11px]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span><strong>No Fake Computer Control:</strong> In Phase 1, NEXUS operates inside the secure browser sandbox. OS-level filesystem modifications and process execution run as verified Dry-Runs.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span><strong>No Fake Connections:</strong> When Ollama or the Desktop Companion is offline, NEXUS honestly displays disconnection status instead of hallucinating.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span><strong>Explicit Consent:</strong> Screen capture requests native browser consent dialogs and displays an active indicator.</span>
              </li>
            </ul>
          </div>

          {/* Section 4: Emergency Stop Protocol */}
          <div className="p-4 rounded-xl bg-red-950/20 border border-red-500/30 space-y-2">
            <h3 className="text-sm font-bold text-red-400 flex items-center gap-2">
              <AlertOctagon className="w-4 h-4" />
              <span>4. Fail-Safe Emergency Stop Kill-Switch</span>
            </h3>
            <p className="text-slate-300 text-[11px]">
              Clicking the Emergency Stop button immediately broadcasts an interrupt to all ten modules. Active tasks
              are aborted, speech synthesis is silenced, speech recognition is disengaged, and a critical lockout
              is persisted in session storage until deliberately reset by the user.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between">
          <span className="text-[11px] font-mono text-slate-400">NEXUS AI Architecture v1.0.0-Phase1</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors"
          >
            Close Documentation
          </button>
        </div>
      </div>
    </div>
  );
};
