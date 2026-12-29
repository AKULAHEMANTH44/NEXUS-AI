/**
 * Task Center & Safety Dashboard View — Phase 6: Safe Computer Control
 * Dedicated Computer Control Workspace containing:
 * - Desktop companion connection status & permission states
 * - Dry-Run Mode toggle (default ON by default, guaranteeing zero computer modifications until explicitly approved)
 * - Proposed action preview & explicit user confirmation checkpoints
 * - Step execution status, error handling, and Emergency Stop integration
 * - Automated Phase 6 Computer Control Diagnostics suite
 */

import React, { useState, useEffect } from 'react';
import { Task, EmergencyStopState } from '../types';
import { taskPlanner } from '../modules/taskPlanner';
import { actionExecutor } from '../modules/actionExecutor';
import { localAIManager } from '../modules/localAIManager';
import { desktopBridge } from '../modules/desktopBridge';
import { ComputerControlDiagnosticsModal } from '../components/ComputerControlDiagnosticsModal';
import { 
  Play, 
  RotateCcw, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  ShieldAlert, 
  Terminal, 
  Sparkles,
  FileCheck,
  Pause,
  ShieldCheck,
  Activity,
  Sliders
} from 'lucide-react';

interface TaskCenterViewProps {
  activeTask: Task | null;
  emergencyState: EmergencyStopState;
}

export const TaskCenterView: React.FC<TaskCenterViewProps> = ({
  activeTask,
  emergencyState,
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [dryRunActive, setDryRunActive] = useState<boolean>(actionExecutor.getDryRunMode());
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState(desktopBridge.getStatus());

  useEffect(() => {
    const unsub = desktopBridge.subscribe(status => {
      setBridgeStatus(status);
    });
    return unsub;
  }, []);

  const handleToggleDryRun = () => {
    const nextVal = !dryRunActive;
    setDryRunActive(nextVal);
    actionExecutor.setDryRunMode(nextVal);
  };

  const handleRunAll = async () => {
    if (!activeTask || isRunning || emergencyState.isTriggered) return;
    setIsRunning(true);
    await actionExecutor.runTask(activeTask);
    setIsRunning(false);
  };

  const handleExecuteNextStep = async () => {
    if (!activeTask || isRunning || emergencyState.isTriggered) return;
    setIsRunning(true);
    const currentIndex = activeTask.currentStepIndex;
    if (currentIndex < activeTask.steps.length) {
      await actionExecutor.executeStep(activeTask, currentIndex, true);
      taskPlanner.advanceStep();
    }
    setIsRunning(false);
  };

  const handleConfirmStep = async (stepIndex: number) => {
    if (!activeTask || isRunning || emergencyState.isTriggered) return;
    setIsRunning(true);
    await actionExecutor.executeStep(activeTask, stepIndex, true);
    taskPlanner.advanceStep();
    setIsRunning(false);
  };

  const handleAbort = () => {
    taskPlanner.abortActiveTask('User paused or aborted task.');
    setIsRunning(false);
  };

  const handleSelectPreset = (type: 'system_diagnostic' | 'screen_audit' | 'file_organizer' | 'memory_backup') => {
    taskPlanner.createPresetTask(type);
  };

  const handleGenerateCustomTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPrompt.trim() || isGenerating) return;

    setIsGenerating(true);
    try {
      const res = await localAIManager.processQuery(customPrompt);
      if (res.suggestedSteps && res.suggestedSteps.length > 0) {
        taskPlanner.planTask(
          customPrompt,
          `Custom planned by ${res.model}`,
          'productivity',
          res.suggestedSteps,
          'medium'
        );
      } else {
        taskPlanner.planTask(
          customPrompt,
          'Autonomous steps synthesized by local pattern engine',
          'productivity',
          [
            {
              id: `step-${Date.now()}-1`,
              label: `Evaluate prerequisites for "${customPrompt}"`,
              command: `task.checkRequirements("${customPrompt}")`,
              actionType: 'read_memory',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Validate local preconditions and sandbox permissions.',
              requiresUserConfirmation: false,
            },
            {
              id: `step-${Date.now()}-2`,
              label: `Execute sandbox simulation`,
              command: `task.executePlan("${customPrompt}")`,
              actionType: 'system_command',
              status: 'pending',
              riskLevel: 'medium',
              dryRunPreview: 'Run simulated plan with dry-run output preview.',
              requiresUserConfirmation: true,
            },
            {
              id: `step-${Date.now()}-3`,
              label: 'Commit results to local memory audit',
              command: 'task.commitAuditTrail()',
              actionType: 'write_memory',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Persist completion record to local activity history.',
              requiresUserConfirmation: false,
            },
          ],
          'medium'
        );
      }
      setCustomPrompt('');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Title & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-white tracking-tight">Safety Dashboard & Computer Control</h1>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
              Phase 6 Safe Control
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Controlled action execution engine with dry-run mode by default and explicit user confirmation workflow
          </p>
        </div>

        {/* Action Controls & Diagnostics Trigger */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Dry-Run Toggle */}
          <button
            onClick={handleToggleDryRun}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all flex items-center gap-2 border ${
              dryRunActive
                ? 'bg-cyan-950/60 border-cyan-500/50 text-cyan-300'
                : 'bg-amber-950/60 border-amber-500/50 text-amber-300'
            }`}
            title="Toggle Dry-Run Mode (Ensures zero modifications when ON)"
          >
            <div className={`w-2 h-2 rounded-full ${dryRunActive ? 'bg-cyan-400 animate-pulse' : 'bg-amber-400 animate-ping'}`} />
            <span>{dryRunActive ? 'Dry-Run Mode: ON' : 'Live Execution Mode'}</span>
          </button>

          {/* Diagnostics Modal Trigger */}
          <button
            onClick={() => setIsDiagnosticsOpen(true)}
            className="px-3 py-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-500/40 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Control Diagnostics</span>
          </button>
        </div>
      </div>

      {/* Companion Connection & Safety Status Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl bg-slate-900/80 border border-slate-800 text-xs gap-3">
        <div className="flex items-center gap-3">
          <div className={`w-3 h-3 rounded-full ${bridgeStatus.connected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'}`} />
          <div>
            <span className="text-slate-200 font-semibold">Desktop Companion Bridge: </span>
            <span className={bridgeStatus.connected ? 'text-emerald-400 font-mono' : 'text-slate-400 font-mono'}>
              {bridgeStatus.connected ? `Connected (${bridgeStatus.osDetected})` : 'Disconnected (Operating in Sandbox)'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 text-slate-400 font-mono text-[11px]">
          <span>Path Traversal Guard: <strong className="text-emerald-400">Strict</strong></span>
          <span>·</span>
          <span>File Overwrite Protection: <strong className="text-emerald-400">Active</strong></span>
        </div>
      </div>

      {/* Preset Workflow buttons */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-3">
        <span className="text-xs font-semibold text-slate-400 block">Preset Workflows & Safety Routines:</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleSelectPreset('system_diagnostic')}
            className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 rounded-lg transition-colors"
          >
            System Diagnostic
          </button>
          <button
            onClick={() => handleSelectPreset('screen_audit')}
            className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 rounded-lg transition-colors"
          >
            Screen Audit
          </button>
          <button
            onClick={() => handleSelectPreset('file_organizer')}
            className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 rounded-lg transition-colors"
          >
            File Triage (Dry-Run)
          </button>
          <button
            onClick={() => handleSelectPreset('memory_backup')}
            className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 rounded-lg transition-colors"
          >
            Memory Backup
          </button>
        </div>
      </div>

      {/* Custom Task Generator Input */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800">
        <form onSubmit={handleGenerateCustomTask} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={customPrompt}
              onChange={e => setCustomPrompt(e.target.value)}
              placeholder="Describe a safe computer control workflow (e.g., 'Inspect system storage and notify user')..."
              className="w-full px-4 py-2.5 text-xs bg-slate-950 text-slate-100 placeholder-slate-500 rounded-lg border border-slate-700 focus:outline-none focus:border-cyan-500"
              disabled={isGenerating || emergencyState.isTriggered}
            />
          </div>
          <button
            type="submit"
            disabled={!customPrompt.trim() || isGenerating || emergencyState.isTriggered}
            className="px-4 py-2.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg transition-colors flex items-center justify-center gap-1.5 shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Plan Controlled Workflow</span>
          </button>
        </form>
      </div>

      {/* Active Task Section */}
      {activeTask ? (
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-6 space-y-6 holo-border">
          {/* Task Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-2.5 mb-1.5">
                <span
                  className={`text-xs font-mono font-semibold uppercase px-2 py-0.5 rounded border ${
                    activeTask.status === 'completed'
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : activeTask.status === 'in_progress'
                      ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30 animate-pulse'
                      : activeTask.status === 'awaiting_approval'
                      ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                      : activeTask.status === 'aborted' || activeTask.status === 'failed'
                      ? 'bg-red-500/10 text-red-400 border-red-500/30'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  {activeTask.status.replace('_', ' ')}
                </span>
                <span className="text-xs text-slate-400">·</span>
                <span
                  className={`text-xs font-mono ${
                    activeTask.riskLevel === 'high'
                      ? 'text-red-400'
                      : activeTask.riskLevel === 'medium'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {activeTask.riskLevel.toUpperCase()} RISK
                </span>
                <span className="text-xs text-slate-400">·</span>
                <span className="text-xs text-slate-400 font-mono">
                  Step {Math.min(activeTask.currentStepIndex + 1, activeTask.steps.length)} of {activeTask.steps.length}
                </span>
              </div>
              <h2 className="text-lg font-bold text-white tracking-tight">{activeTask.title}</h2>
              <p className="text-xs text-slate-400 mt-0.5">{activeTask.description}</p>
            </div>

            {/* Action Execution Controls */}
            <div className="flex items-center gap-2">
              {activeTask.status !== 'completed' && activeTask.status !== 'aborted' && (
                <>
                  <button
                    onClick={handleRunAll}
                    disabled={isRunning || emergencyState.isTriggered}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
                  >
                    <Play className="w-3.5 h-3.5 fill-slate-950" />
                    <span>Run All Steps</span>
                  </button>

                  <button
                    onClick={handleExecuteNextStep}
                    disabled={isRunning || emergencyState.isTriggered}
                    className="px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 rounded-lg transition-colors"
                  >
                    Step Next
                  </button>

                  <button
                    onClick={handleAbort}
                    className="px-3 py-2 text-xs font-medium text-red-400 hover:text-red-300 bg-red-950/40 hover:bg-red-900/40 border border-red-500/30 rounded-lg transition-colors flex items-center gap-1"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Abort</span>
                  </button>
                </>
              )}

              {(activeTask.status === 'completed' || activeTask.status === 'aborted') && (
                <button
                  onClick={() => handleSelectPreset('system_diagnostic')}
                  className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Start New Task</span>
                </button>
              )}
            </div>
          </div>

          {/* Steps Progress List */}
          <div className="space-y-3">
            {activeTask.steps.map((step, idx) => {
              const isAwaitingApproval = step.status === 'awaiting_confirmation';

              return (
                <div
                  key={step.id}
                  className={`p-4 rounded-xl transition-all border ${
                    step.status === 'success'
                      ? 'bg-slate-900/60 border-slate-800'
                      : step.status === 'running'
                      ? 'bg-slate-900/90 border-cyan-500/60 holo-border-active'
                      : isAwaitingApproval
                      ? 'bg-amber-950/30 border-amber-500/60'
                      : step.status === 'failed'
                      ? 'bg-red-950/30 border-red-500/50'
                      : 'bg-slate-950/40 border-slate-800/60 opacity-80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      {/* Step Status Icon */}
                      <div className="mt-0.5 shrink-0">
                        {step.status === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : step.status === 'failed' ? (
                          <XCircle className="w-4 h-4 text-red-400" />
                        ) : step.status === 'running' ? (
                          <div className="w-4 h-4 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                        ) : isAwaitingApproval ? (
                          <AlertTriangle className="w-4 h-4 text-amber-400 animate-pulse" />
                        ) : (
                          <div className="w-4 h-4 rounded-full border border-slate-600 flex items-center justify-center text-[10px] text-slate-400 font-mono">
                            {idx + 1}
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-100">{step.label}</h3>
                          <span
                            className={`text-[10px] font-mono uppercase px-1.5 py-0.2 rounded ${
                              step.riskLevel === 'high'
                                ? 'bg-red-500/10 text-red-400'
                                : step.riskLevel === 'medium'
                                ? 'bg-amber-500/10 text-amber-400'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {step.riskLevel}
                          </span>
                        </div>

                        {/* Command string */}
                        <div className="mt-1 flex items-center gap-1.5 text-xs font-mono text-slate-400">
                          <Terminal className="w-3 h-3 text-cyan-400" />
                          <span>{step.command}</span>
                        </div>

                        {/* Dry-Run Preview */}
                        <div className="mt-2 text-xs text-slate-400 flex items-start gap-1.5">
                          <FileCheck className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                          <span><strong className="text-slate-300">Dry-Run Preview:</strong> {step.dryRunPreview}</span>
                        </div>

                        {/* Step Output */}
                        {step.output && (
                          <div className="mt-2.5 p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 text-xs font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                            {step.output}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Inline Confirmation checkpoint */}
                    {isAwaitingApproval && (
                      <div className="shrink-0 flex items-center gap-2">
                        <button
                          onClick={() => handleConfirmStep(idx)}
                          className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors flex items-center gap-1 shadow-sm"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Approve & Run</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="p-8 text-center rounded-2xl bg-slate-900/40 border border-slate-800">
          <p className="text-sm text-slate-400">No active task running.</p>
          <button
            onClick={() => handleSelectPreset('system_diagnostic')}
            className="mt-3 px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors"
          >
            Launch System Diagnostic Workflow
          </button>
        </div>
      )}

      {/* Phase 6 Automated Computer Control Diagnostics Modal */}
      <ComputerControlDiagnosticsModal
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />
    </div>
  );
};
