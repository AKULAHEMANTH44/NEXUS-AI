/**
 * Task Planner Module
 * Plans and manages multi-step autonomous workflows with dry-run safety gates,
 * step-by-step approval checkpoints, and immediate emergency halt compliance.
 */

import { RiskLevel, Task, TaskStep } from '../../types';
import { safetyManager } from '../safetyManager';
import { activityLogger } from '../activityLogger';

class TaskPlanner {
  private activeTask: Task | null = null;
  private taskHistory: Task[] = [];
  private listeners: Array<(task: Task | null) => void> = [];

  constructor() {
    safetyManager.subscribe(emergencyState => {
      if (emergencyState.isTriggered && this.activeTask && this.activeTask.status === 'in_progress') {
        this.abortActiveTask('Emergency stop triggered by user');
      }
    });

    // Seed preset sample task
    this.createPresetTask('system_diagnostic');
  }

  public getActiveTask(): Task | null {
    return this.activeTask ? { ...this.activeTask } : null;
  }

  public getTaskHistory(): Task[] {
    return [...this.taskHistory];
  }

  public subscribe(listener: (task: Task | null) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach(l => l(this.activeTask ? { ...this.activeTask } : null));
  }

  /**
   * Generates a structured multi-step task
   */
  public planTask(
    title: string,
    description: string,
    category: Task['category'],
    steps: TaskStep[],
    riskLevel: RiskLevel = 'low'
  ): Task {
    const newTask: Task = {
      id: `task-${Date.now()}`,
      title,
      description,
      category,
      status: 'pending',
      steps,
      currentStepIndex: 0,
      createdAt: Date.now(),
      riskLevel,
      requiresDryRun: true,
    };

    this.activeTask = newTask;
    activityLogger.log('task_planned', `Task Planned: ${title}`, `${steps.length} steps prepared for safe execution.`);
    this.notify();
    return newTask;
  }

  /**
   * Creates one of the standard vetted workflow tasks
   */
  public createPresetTask(type: 'system_diagnostic' | 'screen_audit' | 'file_organizer' | 'memory_backup'): Task {
    switch (type) {
      case 'system_diagnostic':
        return this.planTask(
          'Local System Diagnostic & Security Check',
          'Audit local browser sandbox, memory allocation, audio hardware, and offline inference status.',
          'system_diagnostic',
          [
            {
              id: 'diag-1',
              label: 'Verify local storage & memory bounds',
              command: 'memory.auditStorageIsolation()',
              actionType: 'read_memory',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Read localStorage keys, calculate footprint, verify prefix isolation.',
              requiresUserConfirmation: false,
            },
            {
              id: 'diag-2',
              label: 'Audit microphone and audio latency',
              command: 'voice.verifyAudioStream()',
              actionType: 'read_memory',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Check Web Audio API sample rate and FFT visualizer pipeline.',
              requiresUserConfirmation: false,
            },
            {
              id: 'diag-3',
              label: 'Probe Ollama local connection (localhost:11434)',
              command: 'ai.probeLocalEndpoint("http://localhost:11434")',
              actionType: 'network_request',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Send local GET request to verify local LLM readiness without internet.',
              requiresUserConfirmation: false,
            },
            {
              id: 'diag-4',
              label: 'Generate local diagnostic report',
              command: 'log.compileDiagnosticReport()',
              actionType: 'write_memory',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Format audit findings into local activity history.',
              requiresUserConfirmation: false,
            },
          ]
        );

      case 'screen_audit':
        return this.planTask(
          'Screen Intelligence Inspection & Masking',
          'Request screen capture, identify UI elements, and redact sensitive input fields.',
          'screen_analysis',
          [
            {
              id: 'scr-1',
              label: 'Request user consent for screen sharing',
              command: 'screen.requestCaptureConsent()',
              actionType: 'screen_inspect',
              status: 'pending',
              riskLevel: 'medium',
              dryRunPreview: 'Open browser-native window selector dialog with user consent.',
              requiresUserConfirmation: true,
            },
            {
              id: 'scr-2',
              label: 'Analyze active display bounds and typography',
              command: 'screen.detectBoundingBoxes()',
              actionType: 'screen_inspect',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Extract visual hierarchy and active text segments.',
              requiresUserConfirmation: false,
            },
            {
              id: 'scr-3',
              label: 'Apply privacy redaction overlay',
              command: 'screen.applyPrivacyShield()',
              actionType: 'screen_inspect',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Render cryptographic mask over confidential text inputs.',
              requiresUserConfirmation: false,
            },
          ],
          'medium'
        );

      case 'file_organizer':
        return this.planTask(
          'Downloads Directory Triage (Dry-Run)',
          'Simulate categorizing unorganized files into structured folders.',
          'file_management',
          [
            {
              id: 'file-1',
              label: 'Scan download folder for files',
              command: 'fs.scanDirectory("~/Downloads")',
              actionType: 'file_operation',
              status: 'pending',
              riskLevel: 'medium',
              dryRunPreview: 'Preview file candidates [.pdf, .zip, .png, .mp4] without moving.',
              requiresUserConfirmation: true,
              isDesktopBridgeRequired: true,
            },
            {
              id: 'file-2',
              label: 'Verify destination folder permissions',
              command: 'fs.checkPermissions("~/Documents/Organized")',
              actionType: 'file_operation',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Validate folder write permissions in sandbox.',
              requiresUserConfirmation: false,
              isDesktopBridgeRequired: true,
            },
            {
              id: 'file-3',
              label: 'Execute file migration preview',
              command: 'fs.dryRunMoveFiles()',
              actionType: 'file_operation',
              status: 'pending',
              riskLevel: 'high',
              dryRunPreview: 'Simulate file movement plan. Zero files modified on host OS.',
              requiresUserConfirmation: true,
              isDesktopBridgeRequired: true,
            },
          ],
          'high'
        );

      case 'memory_backup':
        return this.planTask(
          'Local Assistant State Snapshot',
          'Create a verified offline JSON archive of all local assistant memory and audit records.',
          'productivity',
          [
            {
              id: 'mem-1',
              label: 'Aggregate local preferences and memory keys',
              command: 'memory.exportAll()',
              actionType: 'read_memory',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Collect all nexus_mem_* items into structured object.',
              requiresUserConfirmation: false,
            },
            {
              id: 'mem-2',
              label: 'Export activity audit log',
              command: 'logger.exportLogs()',
              actionType: 'read_memory',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Extract formatted JSON array of logged system events.',
              requiresUserConfirmation: false,
            },
            {
              id: 'mem-3',
              label: 'Prepare client-side download blob',
              command: 'sys.createDownloadBlob("nexus_backup.json")',
              actionType: 'write_memory',
              status: 'pending',
              riskLevel: 'low',
              dryRunPreview: 'Generate local in-browser download URL without cloud contact.',
              requiresUserConfirmation: false,
            },
          ]
        );
    }
  }

  public updateStepStatus(
    stepIndex: number,
    status: TaskStep['status'],
    output?: string
  ): void {
    if (!this.activeTask || !this.activeTask.steps[stepIndex]) return;

    this.activeTask.steps[stepIndex].status = status;
    if (output) {
      this.activeTask.steps[stepIndex].output = output;
    }
    this.notify();
  }

  public advanceStep(): void {
    if (!this.activeTask) return;
    this.activeTask.currentStepIndex++;
    if (this.activeTask.currentStepIndex >= this.activeTask.steps.length) {
      this.activeTask.status = 'completed';
      this.activeTask.completedAt = Date.now();
      activityLogger.log('action_executed', `Task Completed: ${this.activeTask.title}`, 'All planned steps verified and executed safely.', 'success');
      this.taskHistory.unshift({ ...this.activeTask });
    }
    this.notify();
  }

  public abortActiveTask(reason: string = 'User requested cancellation'): void {
    if (!this.activeTask) return;
    this.activeTask.status = 'aborted';
    activityLogger.log('emergency_stop', `Task Aborted: ${this.activeTask.title}`, reason, 'warning');
    this.taskHistory.unshift({ ...this.activeTask });
    this.notify();
  }
}

export const taskPlanner = new TaskPlanner();
