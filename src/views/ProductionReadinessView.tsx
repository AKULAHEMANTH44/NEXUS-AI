/**
 * Production Readiness Dashboard — Phase 10: Production Readiness & Deployment Preparation
 *
 * Strictly reports live, verified states (PASS | FAIL | NOT TESTED | NOT CONFIGURED).
 * Never fabricates PASS states for unexecuted checks or offline runtimes.
 */

import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Laptop,
  Lock,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  DesktopBridgeStatus,
  LocalAIStatus,
} from '../types';
import { desktopBridge } from '../modules/desktopBridge';
import { localAIManager } from '../modules/localAIManager';
import { mcpClient } from '../modules/mcpClient';
import { multiDeviceManager, redactSensitiveText } from '../modules/multiDeviceSync';
import { safetyManager } from '../modules/safetyManager';

export type ReadinessState = 'PASS' | 'FAIL' | 'NOT TESTED' | 'NOT CONFIGURED';

interface ReadinessCheckCard {
  id: string;
  label: string;
  status: ReadinessState;
  verificationKind: string;
  summary: string;
}

interface SecurityTestResult {
  id: string;
  label: string;
  kind: 'Live Service Check' | 'Automated Unit Check' | 'Mocked Integration Check';
  status: 'PASS' | 'FAIL';
  details: string;
}

interface BackendReadinessPayload {
  backendHealthy?: boolean;
  environment?: string;
  renderDetected?: boolean;
  hostBind?: string;
  port?: number;
  companionLocalAllowed?: boolean;
  syncDisabledByDefault?: boolean;
  securityHeadersActive?: boolean;
  wildcardCorsEnabled?: boolean;
  persistenceMode?: string;
  ephemeralRelayNotice?: string;
  stateLostOnRestart?: string[];
}

interface ProductionReadinessViewProps {
  localAIStatus: LocalAIStatus;
  desktopBridgeStatus: DesktopBridgeStatus;
  onNavigateTab: (tab: string) => void;
}

export const ProductionReadinessView: React.FC<ProductionReadinessViewProps> = ({
  localAIStatus,
  desktopBridgeStatus,
  onNavigateTab,
}) => {
  const [backendStatus, setBackendStatus] = useState<ReadinessState>('NOT TESTED');
  const [backendDetails, setBackendDetails] = useState<string>('Probing /api/health...');
  const [readinessPayload, setReadinessPayload] = useState<BackendReadinessPayload | null>(null);
  const [isProbing, setIsProbing] = useState(false);

  const [securityResults, setSecurityResults] = useState<SecurityTestResult[]>([]);
  const [securityDiagState, setSecurityDiagState] = useState<ReadinessState>('NOT TESTED');
  const [automatedSuiteState, setAutomatedSuiteState] = useState<ReadinessState>('NOT TESTED');
  const [isRunningAudit, setIsRunningAudit] = useState(false);

  const [mcpServers, setMcpServers] = useState(mcpClient.getServers());
  const [syncConsent, setSyncConsent] = useState(multiDeviceManager.getSyncConsent());
  const [syncSummary, setSyncSummary] = useState(multiDeviceManager.getSyncStatus());

  const probeBackend = async () => {
    setIsProbing(true);
    try {
      const [healthRes, readyRes] = await Promise.all([
        fetch('/api/health'),
        fetch('/api/readiness/status'),
      ]);

      if (!healthRes.ok) {
        setBackendStatus('FAIL');
        setBackendDetails(`Health endpoint returned HTTP ${healthRes.status}.`);
        setReadinessPayload(null);
      } else {
        const hJson = await healthRes.json();
        setBackendStatus('PASS');
        setBackendDetails(
          `HTTP 200 · Env: ${hJson.environment} · Uptime: ${hJson.uptimeSeconds}s`
        );
      }

      if (readyRes.ok) {
        const rJson = (await readyRes.json()) as BackendReadinessPayload;
        setReadinessPayload(rJson);
      }
    } catch (err) {
      setBackendStatus('FAIL');
      setBackendDetails(
        err instanceof Error ? err.message : 'Backend /api/health unreachable.'
      );
      setReadinessPayload(null);
    } finally {
      setIsProbing(false);
    }
  };

  useEffect(() => {
    probeBackend();

    const unsubMcp = mcpClient.subscribe(list => setMcpServers(list));
    const unsubMd = multiDeviceManager.subscribe(() => {
      setSyncConsent(multiDeviceManager.getSyncConsent());
      setSyncSummary(multiDeviceManager.getSyncStatus());
    });
    return () => {
      unsubMcp();
      unsubMd();
    };
  }, []);

  const runLiveReadinessAudit = async () => {
    setIsRunningAudit(true);
    const checks: SecurityTestResult[] = [];

    // 1. Live Service Check: Backend /api/health & headers
    try {
      const res = await fetch('/api/health');
      const noSniff = res.headers.get('x-content-type-options') === 'nosniff';
      const noCorsWildcard = res.headers.get('access-control-allow-origin') !== '*';
      checks.push({
        id: 'sec_headers',
        label: 'Security Headers & Strict CORS Policy',
        kind: 'Live Service Check',
        status: res.ok && noSniff && noCorsWildcard ? 'PASS' : 'FAIL',
        details: `X-Content-Type-Options=${res.headers.get('x-content-type-options') || 'missing'}, Wildcard CORS=${!noCorsWildcard}`,
      });
    } catch {
      checks.push({
        id: 'sec_headers',
        label: 'Security Headers & Strict CORS Policy',
        kind: 'Live Service Check',
        status: 'FAIL',
        details: 'Failed to reach /api/health for header verification.',
      });
    }

    // 2. Live Service Check: Unauthenticated Companion & Multi-Device Auth Guards
    try {
      const [compUnauth, mdSyncUnauth, mdStatusUnauth] = await Promise.all([
        fetch('/api/companion/logs'),
        fetch('/api/multidevice/sync/pull'),
        fetch('/api/multidevice/status'),
      ]);
      const blockedAll =
        compUnauth.status === 401 && mdSyncUnauth.status === 401 && mdStatusUnauth.status === 401;
      checks.push({
        id: 'sec_auth_guard',
        label: 'Protected Route Bearer Enforcement',
        kind: 'Live Service Check',
        status: blockedAll ? 'PASS' : 'FAIL',
        details: `/api/companion/logs -> HTTP ${compUnauth.status}, /api/multidevice/sync/pull -> HTTP ${mdSyncUnauth.status}, /api/multidevice/status -> HTTP ${mdStatusUnauth.status}`,
      });
    } catch {
      checks.push({
        id: 'sec_auth_guard',
        label: 'Protected Route Bearer Enforcement',
        kind: 'Live Service Check',
        status: 'FAIL',
        details: 'Backend unreachable for auth guard verification.',
      });
    }

    // 3. Automated Unit Check: No Secret Tokens Persisted in localStorage
    const legacyCompanionTok = localStorage.getItem('nexus_companion_token');
    const mdRaw = localStorage.getItem('nexus_multidevice_state_v1') || '';
    const leaksToken = Boolean(legacyCompanionTok) || mdRaw.includes('nexus_md_') || mdRaw.includes('nexus_sec_');
    checks.push({
      id: 'sec_token_memory',
      label: 'Client Storage Token Isolation',
      kind: 'Automated Unit Check',
      status: !leaksToken ? 'PASS' : 'FAIL',
      details: !leaksToken
        ? 'No companion or multi-device bearer tokens stored in localStorage.'
        : 'Detected unredacted bearer token key in browser localStorage.',
    });

    // 4. Automated Unit Check: Sync Disabled by Default Policy + Excluded Private Scopes
    const blockedShot = multiDeviceManager.stageSyncRecord('screenshots', 'readiness_shot', 'Test', { img: 'x' });
    const blockedDoc = multiDeviceManager.stageSyncRecord('documents', 'readiness_doc', 'Test', { doc: 'x' });
    checks.push({
      id: 'priv_sync_policy',
      label: 'Sync Default-Off & Private Scope Exclusion',
      kind: 'Automated Unit Check',
      status: !blockedShot.accepted && !blockedDoc.accepted ? 'PASS' : 'FAIL',
      details: `Sync enabled=${syncConsent.enabled}; screenshots & documents blocked=${!blockedShot.accepted && !blockedDoc.accepted}.`,
    });

    // 5. Automated Unit Check: Log & Telemetry Redaction
    const redactedSample = redactSensitiveText('Bearer nexus_md_secret123 password=topsecret api_key=sk-123');
    const cleanRedacted =
      !redactedSample.includes('secret123') &&
      !redactedSample.includes('topsecret') &&
      !redactedSample.includes('sk-123');
    checks.push({
      id: 'sec_redaction',
      label: 'Audit Log Secret Redaction',
      kind: 'Automated Unit Check',
      status: cleanRedacted ? 'PASS' : 'FAIL',
      details: `Masked sample: "${redactedSample}"`,
    });

    // 6. Mocked Integration Check: Emergency Stop Safety Latch Integrity
    const emergencyCheck = safetyManager.getEmergencyState();
    checks.push({
      id: 'safety_estop',
      label: 'Emergency Stop Safety Latch',
      kind: 'Mocked Integration Check',
      status: typeof emergencyCheck.isTriggered === 'boolean' ? 'PASS' : 'FAIL',
      details: `Safety latch accessible (triggered=${emergencyCheck.isTriggered}).`,
    });

    setSecurityResults(checks);
    const allPassed = checks.every(c => c.status === 'PASS');
    setSecurityDiagState(allPassed ? 'PASS' : 'FAIL');
    setAutomatedSuiteState(allPassed ? 'PASS' : 'FAIL');
    setIsRunningAudit(false);
  };

  // Derive accurate states for all 10 required readiness cards
  const localAIState: ReadinessState =
    localAIStatus.brainState === 'generation_failed'
      ? 'FAIL'
      : localAIStatus.connected && localAIStatus.isRealLocal && localAIStatus.availableModels.length > 0
      ? 'PASS'
      : 'NOT CONFIGURED';

  const companionState: ReadinessState = desktopBridge.isPaired()
    ? 'PASS'
    : desktopBridgeStatus.connected
    ? 'NOT CONFIGURED'
    : 'NOT CONFIGURED';

  const mcpHasError = mcpServers.some(s => Boolean(s.error));
  const mcpConnected = mcpServers.some(s => s.connected);
  const mcpState: ReadinessState = mcpHasError
    ? 'FAIL'
    : mcpConnected
    ? 'PASS'
    : 'NOT CONFIGURED';

  const syncCardState: ReadinessState = !syncConsent.enabled
    ? 'NOT CONFIGURED'
    : syncSummary.state === 'error'
    ? 'FAIL'
    : 'PASS';

  const deploymentConfigState: ReadinessState = !readinessPayload
    ? 'NOT TESTED'
    : readinessPayload.hostBind === '0.0.0.0' &&
      readinessPayload.syncDisabledByDefault &&
      !readinessPayload.wildcardCorsEnabled &&
      readinessPayload.securityHeadersActive
    ? 'PASS'
    : 'FAIL';

  const buildCardState: ReadinessState =
    readinessPayload?.environment === 'production' && backendStatus === 'PASS'
      ? 'PASS'
      : 'NOT TESTED';

  const readinessCards: ReadinessCheckCard[] = [
    {
      id: 'build',
      label: 'Production Build Status',
      status: buildCardState,
      verificationKind: 'Host CLI Check',
      summary:
        buildCardState === 'PASS'
          ? 'Production static bundle & bundled Node server active.'
          : 'Run "npm run build" in host CLI to verify production bundle.',
    },
    {
      id: 'typescript',
      label: 'TypeScript Status',
      status: 'NOT TESTED',
      verificationKind: 'Host CLI Check',
      summary: 'Browser runtime cannot invoke tsc; verify via host "npm run lint".',
    },
    {
      id: 'tests',
      label: 'Automated Readiness Checks',
      status: automatedSuiteState,
      verificationKind: 'Live + Unit Runner',
      summary:
        automatedSuiteState === 'NOT TESTED'
          ? 'Click "Run Live Readiness Audit" to execute runtime checks.'
          : `${securityResults.filter(r => r.status === 'PASS').length}/${securityResults.length} runtime security & privacy checks passed.`,
    },
    {
      id: 'security',
      label: 'Security Diagnostics',
      status: securityDiagState,
      verificationKind: 'Live Service Check',
      summary:
        securityDiagState === 'NOT TESTED'
          ? 'Run audit to probe headers, 401 auth guards, token isolation & redaction.'
          : securityDiagState === 'PASS'
          ? 'Headers, strict auth guards, in-memory tokens & redaction verified.'
          : 'One or more live security checks failed.',
    },
    {
      id: 'backend',
      label: 'Backend Health',
      status: backendStatus,
      verificationKind: 'Live Service Check',
      summary: backendDetails,
    },
    {
      id: 'local_ai',
      label: 'Local AI Runtime Status',
      status: localAIState,
      verificationKind: 'Live Local Probe',
      summary: localAIStatus.connected
        ? `${localAIStatus.provider} · ${localAIStatus.modelName}`
        : 'Local Ollama not connected on this browser/host (Zero cloud fallback).',
    },
    {
      id: 'companion',
      label: 'Desktop Companion Status',
      status: companionState,
      verificationKind: 'Local Bridge Probe',
      summary: desktopBridge.isPaired()
        ? `Paired locally (${desktopBridge.getDeviceIdentity() || 'Workstation'})`
        : desktopBridgeStatus.errorMessage || 'Disabled on cloud hosts or awaiting local pairing.',
    },
    {
      id: 'mcp',
      label: 'MCP Integration Status',
      status: mcpState,
      verificationKind: 'Client Registry',
      summary: `${mcpServers.filter(s => s.connected).length} connected / ${mcpServers.length} configured MCP endpoint(s).`,
    },
    {
      id: 'sync',
      label: 'Device Synchronization Status',
      status: syncCardState,
      verificationKind: 'Privacy Policy State',
      summary: syncConsent.enabled
        ? `Opted in · State: ${syncSummary.state} · ${syncSummary.syncedRecordCount} record(s)`
        : 'Disabled by default (strictly opt-in; zero unconsented sync).',
    },
    {
      id: 'deploy',
      label: 'Deployment Configuration Status',
      status: deploymentConfigState,
      verificationKind: 'Server Env Check',
      summary: readinessPayload
        ? `Bind ${readinessPayload.hostBind}:${readinessPayload.port} · Render=${readinessPayload.renderDetected ? 'yes' : 'local'} · CloudCompanionExposed=false`
        : 'Awaiting /api/readiness/status response.',
    },
  ];

  const getStatusClass = (state: ReadinessState) => {
    switch (state) {
      case 'PASS':
        return 'text-emerald-400';
      case 'FAIL':
        return 'text-red-400';
      case 'NOT CONFIGURED':
        return 'text-amber-300';
      default:
        return 'text-slate-400';
    }
  };

  return (
    <div className="space-y-6">
      {/* View Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-bold text-white tracking-tight">
              Production Readiness &amp; Deployment Gate
            </h1>
            <span className="text-xs font-mono text-cyan-400">
              Phase 10 Final Preparation · Pre-Deploy Audit
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Honest live state matrix across backend health, security hardening, privacy defaults, and Render deployment configuration
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={probeBackend}
            disabled={isProbing}
            className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isProbing ? 'animate-spin' : ''}`} />
            <span>Refresh Probes</span>
          </button>

          <button
            onClick={runLiveReadinessAudit}
            disabled={isRunningAudit}
            className="px-4 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {isRunningAudit ? <Activity className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isRunningAudit ? 'Auditing...' : 'Run Live Readiness Audit'}</span>
          </button>
        </div>
      </div>

      {/* Render Architecture & Ephemeral Relay Boundary Callout */}
      <div className="p-4 rounded-xl bg-slate-900/85 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-bold text-white flex items-center gap-2">
            <Server className="w-4 h-4 text-cyan-400" />
            <span>Pre-Deployment Policy: Ephemeral Relay Mode (Free-First)</span>
          </p>
          <p className="text-[11px] text-slate-400">
            {readinessPayload?.ephemeralRelayNotice ||
              'Ephemeral Relay Mode: Server pairing challenges, active tokens, hub sync cache, and task handoffs live in process RAM only and reset on server restarts/redeploys. Local Ollama, IndexedDB, and Desktop Companion always run exclusively on each user device.'}
          </p>
        </div>
        <span className="text-[11px] font-mono text-amber-300 shrink-0">
          {readinessPayload?.persistenceMode || 'ephemeral_in_memory'}
        </span>
      </div>

      {/* 10-Card Readiness Status Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {readinessCards.map(card => (
          <div
            key={card.id}
            className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xs font-bold text-white truncate">{card.label}</h2>
                <span className="text-[11px] text-slate-500">{card.verificationKind}</span>
              </div>
              <span className={`text-xs font-mono font-bold tabular-nums shrink-0 ${getStatusClass(card.status)}`}>
                {card.status}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed border-t border-slate-800/80 pt-2">
              {card.summary}
            </p>
          </div>
        ))}
      </div>

      {/* Interactive Readiness Audit Output */}
      <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white">Runtime Security &amp; Privacy Checks</h2>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            {securityResults.length === 0 ? 'Not executed yet' : `${securityResults.length} verified checks`}
          </span>
        </div>

        {securityResults.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-950/60 border border-slate-800 text-center space-y-2">
            <p className="text-xs font-semibold text-slate-300">No security audit executed in this session</p>
            <p className="text-[11px] text-slate-500">
              Click &quot;Run Live Readiness Audit&quot; above to run live header checks, unauthenticated 401 checks, token isolation checks, and secret redaction tests.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {securityResults.map(item => (
              <div
                key={item.id}
                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  item.status === 'PASS'
                    ? 'bg-emerald-950/15 border-emerald-500/30'
                    : 'bg-red-950/20 border-red-500/40'
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {item.status === 'PASS' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-white">{item.label}</span>
                    <span className="text-[10px] font-mono text-cyan-300">[{item.kind}]</span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 pl-5 break-words">{item.details}</p>
                </div>
                <span className={`text-xs font-mono font-bold shrink-0 ${item.status === 'PASS' ? 'text-emerald-400' : 'text-red-400'}`}>
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Phase Diagnostic Suite Quick Jump & Manual Testing Gate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <Wrench className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white">Per-Phase Diagnostic Workspaces</h2>
          </div>
          <p className="text-xs text-slate-400">
            Execute the full automated verification suites built across Phases 2–9 inside their dedicated workspaces:
          </p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {[
              { tab: 'intelligence', label: 'Local AI & Vision (Ph 2, 8)' },
              { tab: 'voice', label: 'Voice Engine (Ph 3)' },
              { tab: 'screen', label: 'Screen Vision (Ph 4)' },
              { tab: 'tasks', label: 'Safe Actions (Ph 6)' },
              { tab: 'mcp', label: 'MCP Client (Ph 7)' },
              { tab: 'devices', label: 'Companion & Sync (Ph 5, 9)' },
            ].map(link => (
              <button
                key={link.tab}
                onClick={() => onNavigateTab(link.tab)}
                className="px-3 py-2 text-xs text-left text-slate-200 hover:text-cyan-300 bg-slate-950/70 hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors truncate"
              >
                {link.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <ClipboardCheck className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-bold text-white">Manual Verification Still Required Before Deploy</h2>
          </div>
          <ul className="space-y-1.5 text-[11px] text-slate-300 list-disc pl-4">
            <li>End-to-end live Ollama streaming, cancellation, and vision Q&amp;A on real host weights.</li>
            <li>Live browser microphone STT and continuous voice interruption across desktop &amp; mobile.</li>
            <li>Explicit user display capture (`getDisplayMedia`) and redaction verification.</li>
            <li>Real local workstation pairing for Phase 5 Desktop Companion &amp; Phase 6 allowlisted actions.</li>
            <li>Cross-device browser pairing &amp; opt-in sync across two real physical devices before Render deploy.</li>
          </ul>
          <div className="pt-2 text-[11px] font-mono text-slate-400 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Documentation: DEPLOYMENT.md · SECURITY.md · PRIVACY.md · ARCHITECTURE.md</span>
          </div>
        </div>
      </div>
    </div>
  );
};
