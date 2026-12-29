/**
 * NEXUS AI — Phase 1: Foundation
 * Main Application Orchestrator
 */

import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { 
  AssistantState, 
  LocalAIStatus, 
  DesktopBridgeStatus, 
  DevicePermissions, 
  EmergencyStopState, 
  Task, 
  ActivityLogEntry 
} from './types';

// Core Modules
import { safetyManager } from './modules/safetyManager';
import { localAIManager } from './modules/localAIManager';
import { desktopBridge } from './modules/desktopBridge';
import { deviceManager } from './modules/deviceManager';
import { taskPlanner } from './modules/taskPlanner';
import { activityLogger } from './modules/activityLogger';
import { voiceEngine } from './modules/voiceEngine';

// Components & Primary Dashboard (eager) + Secondary Views (lazy code-split)
import { Header } from './components/Header';
import { ArchitectureModal } from './components/ArchitectureModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardView } from './views/DashboardView';

const LocalIntelligenceView = lazy(() => import('./views/LocalIntelligenceView').then(m => ({ default: m.LocalIntelligenceView })));
const VoiceAssistantView = lazy(() => import('./views/VoiceAssistantView').then(m => ({ default: m.VoiceAssistantView })));
const ScreenIntelligenceView = lazy(() => import('./views/ScreenIntelligenceView').then(m => ({ default: m.ScreenIntelligenceView })));
const TaskCenterView = lazy(() => import('./views/TaskCenterView').then(m => ({ default: m.TaskCenterView })));
const DeviceMatrixView = lazy(() => import('./views/DeviceMatrixView').then(m => ({ default: m.DeviceMatrixView })));
const MCPHubView = lazy(() => import('./views/MCPHubView').then(m => ({ default: m.MCPHubView })));
const ActivityHistoryView = lazy(() => import('./views/ActivityHistoryView').then(m => ({ default: m.ActivityHistoryView })));
const ProductionReadinessView = lazy(() => import('./views/ProductionReadinessView').then(m => ({ default: m.ProductionReadinessView })));
const SettingsView = lazy(() => import('./views/SettingsView').then(m => ({ default: m.SettingsView })));

export default function App() {
  const [currentTab, setCurrentTab] = useState<string>('dashboard');
  const [assistantState, setAssistantState] = useState<AssistantState>('idle');
  const [localAIStatus, setLocalAIStatus] = useState<LocalAIStatus>(localAIManager.getStatus());
  const [desktopBridgeStatus, setDesktopBridgeStatus] = useState<DesktopBridgeStatus>(desktopBridge.getStatus());
  const [permissions, setPermissions] = useState<DevicePermissions>(deviceManager.getPermissions());
  const [emergencyState, setEmergencyState] = useState<EmergencyStopState>(safetyManager.getEmergencyState());
  const [activeTask, setActiveTask] = useState<Task | null>(taskPlanner.getActiveTask());
  const [logs, setLogs] = useState<ActivityLogEntry[]>(activityLogger.getLogs());
  const [architectureOpen, setArchitectureOpen] = useState<boolean>(false);

  // Sync module subscriptions
  useEffect(() => {
    const unsubSafety = safetyManager.subscribe(state => {
      setEmergencyState(state);
      if (state.isTriggered) {
        setAssistantState('emergency_stopped');
      } else {
        setAssistantState('idle');
      }
    });

    const unsubLocalAI = localAIManager.subscribe(status => {
      setLocalAIStatus(status);
    });

    const unsubBridge = desktopBridge.subscribe(status => {
      setDesktopBridgeStatus(status);
    });

    const unsubDevice = deviceManager.subscribe(perms => {
      setPermissions(perms);
    });

    const unsubTask = taskPlanner.subscribe(task => {
      setActiveTask(task);
    });

    const unsubLogs = activityLogger.subscribe(allLogs => {
      setLogs(allLogs);
    });

    const unsubVoice = voiceEngine.subscribeState(state => {
      if (!safetyManager.getEmergencyState().isTriggered) {
        setAssistantState(state);
      }
    });

    return () => {
      unsubSafety();
      unsubLocalAI();
      unsubBridge();
      unsubDevice();
      unsubTask();
      unsubLogs();
      unsubVoice();
    };
  }, []);

  const handleRefreshTelemetry = useCallback(() => {
    setLocalAIStatus(localAIManager.getStatus());
    setDesktopBridgeStatus(desktopBridge.getStatus());
    setPermissions(deviceManager.getPermissions());
    setEmergencyState(safetyManager.getEmergencyState());
  }, []);

  const handleTriggerEmergencyStop = () => {
    safetyManager.triggerEmergencyStop('Direct user trigger via top bar button.');
    activityLogger.log('emergency_stop', 'Emergency Stop Engaged', 'All tasks, speech, and operations terminated.', 'error');
  };

  const handleResetEmergencyStop = () => {
    safetyManager.resetEmergencyStop();
    activityLogger.log('emergency_stop', 'Emergency Stop Cleared', 'System returned to nominal ready state.', 'info');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-cyan-500/20 selection:text-cyan-200 relative overflow-x-hidden">
      {/* Background Holographic Texture */}
      <div className="fixed inset-0 holo-grid pointer-events-none opacity-40 z-0" />
      <div className="fixed inset-0 holo-radial pointer-events-none z-0" />

      {/* Main Top Navigation Header */}
      <Header
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        assistantState={assistantState}
        emergencyState={emergencyState}
        onTriggerEmergencyStop={handleTriggerEmergencyStop}
        onResetEmergencyStop={handleResetEmergencyStop}
        onOpenArchitecture={() => setArchitectureOpen(true)}
        demoModeActive={localAIStatus.mode === 'demo'}
      />

      {/* Main Viewport Content Area */}
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8">
        <ErrorBoundary onResetTab={() => setCurrentTab('dashboard')}>
          <Suspense
            fallback={
              <div className="p-8 rounded-2xl bg-slate-900/70 border border-slate-800 text-center text-xs font-mono text-slate-400">
                Loading workspace module...
              </div>
            }
          >
            {currentTab === 'dashboard' && (
              <DashboardView
                assistantState={assistantState}
                setAssistantState={setAssistantState}
                localAIStatus={localAIStatus}
                desktopBridgeStatus={desktopBridgeStatus}
                permissions={permissions}
                emergencyState={emergencyState}
                onNavigateTab={setCurrentTab}
                recentLogs={logs}
              />
            )}

            {currentTab === 'intelligence' && (
              <LocalIntelligenceView
                localAIStatus={localAIStatus}
                emergencyState={emergencyState}
              />
            )}

            {currentTab === 'voice' && (
              <VoiceAssistantView
                assistantState={assistantState}
                setAssistantState={setAssistantState}
                emergencyState={emergencyState}
              />
            )}

            {currentTab === 'screen' && (
              <ScreenIntelligenceView
                emergencyState={emergencyState}
              />
            )}

            {currentTab === 'tasks' && (
              <TaskCenterView
                activeTask={activeTask}
                emergencyState={emergencyState}
              />
            )}

            {currentTab === 'devices' && (
              <DeviceMatrixView />
            )}

            {currentTab === 'mcp' && (
              <MCPHubView emergencyState={emergencyState} />
            )}

            {currentTab === 'activity' && (
              <ActivityHistoryView logs={logs} />
            )}

            {currentTab === 'readiness' && (
              <ProductionReadinessView
                localAIStatus={localAIStatus}
                desktopBridgeStatus={desktopBridgeStatus}
                onNavigateTab={setCurrentTab}
              />
            )}

            {currentTab === 'settings' && (
              <SettingsView
                localAIStatus={localAIStatus}
                desktopBridgeStatus={desktopBridgeStatus}
                permissions={permissions}
                emergencyState={emergencyState}
                onRefreshTelemetry={handleRefreshTelemetry}
              />
            )}
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Architecture Documentation Modal */}
      <ArchitectureModal
        isOpen={architectureOpen}
        onClose={() => setArchitectureOpen(false)}
      />

      {/* Quiet Footer */}
      <footer className="relative z-10 border-t border-slate-900 bg-slate-950/70 text-slate-500 text-xs py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-400">NEXUS AI</span>
            <span>·</span>
            <span>Local-First Architecture</span>
            <span>·</span>
            <span className="text-emerald-400">Zero Mandatory Cloud Keys</span>
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <span>Local-First & Offline Capable</span>
            <span>·</span>
            <button
              onClick={() => setArchitectureOpen(true)}
              className="text-cyan-400 hover:text-cyan-300 transition-colors"
            >
              Architecture Specs
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
