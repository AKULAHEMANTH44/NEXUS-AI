/**
 * Multi-Device Intelligence & Sync Diagnostics Modal — Phase 9
 * Automated 13-scenario verification suite covering:
 * 1. Device pairing ([Simulated Device] + [Live Server Check] when reachable)
 * 2. Pairing challenge expiration
 * 3. Token revocation & session invalidation
 * 4. Unknown-device rejection (anti auto-pairing)
 * 5. Per-device permission enforcement
 * 6. Sync opt-in consent & private scope exclusion (screenshots/documents/credentials)
 * 7. Sync opt-out & synchronized data deletion
 * 8. Conflict detection & manual resolution
 * 9. Offline behavior & local queueing without fabrication
 * 10. Task handoff acceptance & rejection
 * 11. Task handoff cancellation
 * 12. Unauthorized remote execution blocking
 * 13. Secret redaction in logs and serialized telemetry
 */

import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Play,
  RotateCcw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { multiDeviceManager, redactSensitiveText } from '../modules/multiDeviceSync';

interface MultiDeviceTestItem {
  id: string;
  label: string;
  checkType: 'Live Server Check' | 'Simulated Device' | 'Unit Check';
  description: string;
  status: 'pending' | 'running' | 'passed' | 'failed';
  details?: string;
  durationMs?: number;
}

interface MultiDeviceDiagnosticsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const INITIAL_TESTS: MultiDeviceTestItem[] = [
  {
    id: 'md_pairing',
    label: '1. Device Pairing & Authenticated Session',
    checkType: 'Simulated Device',
    description: 'Creates a user-initiated challenge and completes pairing for a [Simulated Device].',
    status: 'pending',
  },
  {
    id: 'md_expiration',
    label: '2. Pairing Challenge Expiration',
    checkType: 'Unit Check',
    description: 'Verifies expired pairing challenges are rejected cleanly.',
    status: 'pending',
  },
  {
    id: 'md_revocation',
    label: '3. Token Revocation & Session Check',
    checkType: 'Simulated Device',
    description: 'Revokes active in-memory session token and confirms verifyDeviceSession() blocks reuse.',
    status: 'pending',
  },
  {
    id: 'md_unknown_reject',
    label: '4. Unknown-Device Rejection',
    checkType: 'Unit Check',
    description: 'Ensures pairing with unknown challengeId fails without auto-pairing.',
    status: 'pending',
  },
  {
    id: 'md_permissions',
    label: '5. Per-Device Permission Enforcement',
    checkType: 'Simulated Device',
    description: 'Denies incoming task handoffs on a paired device and verifies handoff proposal rejection.',
    status: 'pending',
  },
  {
    id: 'md_sync_opt_in',
    label: '6. Sync Opt-In & Excluded Scope Guard',
    checkType: 'Unit Check',
    description: 'Enables consented sync, stages approved preference record, and blocks screenshot/credential scopes.',
    status: 'pending',
  },
  {
    id: 'md_sync_opt_out',
    label: '7. Sync Opt-Out & Data Deletion',
    checkType: 'Unit Check',
    description: 'Disables sync and confirms all staged sync records are purged cleanly.',
    status: 'pending',
  },
  {
    id: 'md_conflict',
    label: '8. Conflict Detection & Resolution',
    checkType: 'Unit Check',
    description: 'Stages conflicting cross-device updates on same record ID and resolves via kept_local.',
    status: 'pending',
  },
  {
    id: 'md_offline',
    label: '9. Offline Sync Behavior',
    checkType: 'Unit Check',
    description: 'Simulates offline state and confirms honest offline error + local staging without fake sync.',
    status: 'pending',
  },
  {
    id: 'md_handoff_accept_reject',
    label: '10. Task Handoff Acceptance & Rejection',
    checkType: 'Simulated Device',
    description: 'Proposes tasks to [Simulated Device], accepts one and rejects another via explicit response.',
    status: 'pending',
  },
  {
    id: 'md_handoff_cancel',
    label: '11. Task Handoff Cancellation',
    checkType: 'Simulated Device',
    description: 'Cancels an active pending handoff task cleanly.',
    status: 'pending',
  },
  {
    id: 'md_unauth_exec_block',
    label: '12. Unauthorized Remote Execution Blocking',
    checkType: 'Unit Check',
    description: 'Verifies unapproved remote execution attempts are blocked and logged as safety violations.',
    status: 'pending',
  },
  {
    id: 'md_secret_redaction',
    label: '13. Secret Redaction in Telemetry & Logs',
    checkType: 'Unit Check',
    description: 'Verifies bearer tokens and API secrets are redacted cleanly before logging.',
    status: 'pending',
  },
];

export const MultiDeviceDiagnosticsModal: React.FC<MultiDeviceDiagnosticsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [tests, setTests] = useState<MultiDeviceTestItem[]>(INITIAL_TESTS);

  if (!isOpen) return null;

  const updateTest = (
    id: string,
    status: MultiDeviceTestItem['status'],
    details?: string,
    durationMs?: number,
    checkType?: MultiDeviceTestItem['checkType']
  ) => {
    setTests(prev =>
      prev.map(t =>
        t.id === id
          ? { ...t, status, details, durationMs, checkType: checkType || t.checkType }
          : t
      )
    );
  };

  const resetTests = () => {
    setTests(INITIAL_TESTS);
  };

  const runDiagnostics = async () => {
    setIsRunning(true);
    const wasSyncEnabled = multiDeviceManager.getSyncConsent().enabled;
    const createdDeviceIds: string[] = [];

    try {
      // 1. Pairing
      updateTest('md_pairing', 'running');
      const t1 = performance.now();
      const ch1 = await multiDeviceManager.createPairingChallenge(
        'Diagnostic Pixel [Simulated]',
        'android',
        'mobile_browser'
      );
      if (!ch1.success || !ch1.challenge) {
        updateTest('md_pairing', 'failed', ch1.error || 'Challenge creation failed.');
      } else {
        const pairRes = await multiDeviceManager.completePairing(ch1.challenge.challengeId, ch1.challenge.code, {
          isSimulated: true,
        });
        if (pairRes.success && pairRes.device) {
          createdDeviceIds.push(pairRes.device.id);
          updateTest(
            'md_pairing',
            'passed',
            `${ch1.serverBacked ? '[Live Server Check]' : '[Simulated Device]'} Paired "${pairRes.device.label}" (in-memory token=${multiDeviceManager.hasActiveSessionToken(pairRes.device.id)}).`,
            Math.round(performance.now() - t1),
            ch1.serverBacked ? 'Live Server Check' : 'Simulated Device'
          );
        } else {
          updateTest('md_pairing', 'failed', pairRes.error || 'Pairing failed.');
        }
      }

      // 2. Expiration
      updateTest('md_expiration', 'running');
      const t2 = performance.now();
      const expCh = await multiDeviceManager.createPairingChallenge(
        'Expired Laptop [Simulated]',
        'windows',
        'desktop_companion',
        1
      );
      await new Promise(r => setTimeout(r, 15));
      const expRes = expCh.challenge
        ? await multiDeviceManager.completePairing(expCh.challenge.challengeId, expCh.challenge.code, { isSimulated: true })
        : { success: false, error: 'Challenge missing' };
      if (!expRes.success && (expRes.error || '').toLowerCase().includes('expired')) {
        updateTest('md_expiration', 'passed', `[Unit Check] Blocked expired challenge: "${expRes.error}"`, Math.round(performance.now() - t2));
      } else {
        updateTest('md_expiration', 'failed', 'Expired challenge was unexpectedly accepted.');
      }

      // 3. Token Revocation
      updateTest('md_revocation', 'running');
      const t3 = performance.now();
      const targetId = createdDeviceIds[0];
      if (targetId) {
        await multiDeviceManager.revokeDevice(targetId);
        const check = multiDeviceManager.verifyDeviceSession(targetId);
        if (!check.valid) {
          updateTest('md_revocation', 'passed', `[Simulated Device] Revoked token rejected: "${check.reason}"`, Math.round(performance.now() - t3));
        } else {
          updateTest('md_revocation', 'failed', 'Revoked session remained valid.');
        }
      } else {
        updateTest('md_revocation', 'failed', 'Skipped because initial pairing failed.');
      }

      // 4. Unknown Device Rejection
      updateTest('md_unknown_reject', 'running');
      const t4 = performance.now();
      const unkRes = await multiDeviceManager.completePairing('chg_nonexistent_device', '000000');
      if (!unkRes.success) {
        updateTest('md_unknown_reject', 'passed', `[Unit Check] Blocked unsolicited device: "${unkRes.error}"`, Math.round(performance.now() - t4));
      } else {
        updateTest('md_unknown_reject', 'failed', 'Unknown device pairing should not succeed.');
      }

      // 5. Permission Enforcement
      updateTest('md_permissions', 'running');
      const t5 = performance.now();
      const permCh = await multiDeviceManager.createPairingChallenge('MacBook Pro [Simulated]', 'macos', 'desktop_companion');
      let permDevId = '';
      if (permCh.success && permCh.challenge) {
        const pr = await multiDeviceManager.completePairing(permCh.challenge.challengeId, permCh.challenge.code, {
          isSimulated: true,
          permissions: { receiveTaskHandoffs: false },
        });
        if (pr.success && pr.device) {
          permDevId = pr.device.id;
          createdDeviceIds.push(permDevId);
        }
      }
      if (permDevId) {
        const deniedHandoff = await multiDeviceManager.proposeTaskHandoff({
          targetDeviceId: permDevId,
          title: 'Permission Test Task',
          description: 'Verify denied permission blocks handoff',
          actionCategory: 'reasoning',
        });
        if (!deniedHandoff.success) {
          updateTest('md_permissions', 'passed', `[Simulated Device] Permission check enforced: "${deniedHandoff.error}"`, Math.round(performance.now() - t5));
        } else {
          updateTest('md_permissions', 'failed', 'Task handoff bypassed receiveTaskHandoffs=false.');
        }
      } else {
        updateTest('md_permissions', 'failed', 'Could not create permission test device.');
      }

      // 6. Sync Opt-In + Private Scope Exclusion
      updateTest('md_sync_opt_in', 'running');
      const t6 = performance.now();
      const disabledAttempt = multiDeviceManager.stageSyncRecord('preferences', 'diag_pref_blocked', 'Should fail off by default', { theme: 'dark' });
      multiDeviceManager.enableSync({ preferences: true });
      const allowedStage = multiDeviceManager.stageSyncRecord('preferences', 'diag_pref_ok', 'Approved pref sync', { theme: 'hologram' });
      const blockedScreen = multiDeviceManager.stageSyncRecord('screenshots', 'diag_shot', 'Private screen', { data: 'secret' });
      const blockedCreds = multiDeviceManager.stageSyncRecord('credentials', 'diag_cred', 'Private token', { token: 'secret' });
      if (!disabledAttempt.accepted && allowedStage.accepted && !blockedScreen.accepted && !blockedCreds.accepted) {
        updateTest('md_sync_opt_in', 'passed', '[Unit Check] Default-off enforced; opt-in accepted preferences; screenshots & credentials blocked.', Math.round(performance.now() - t6));
      } else {
        updateTest('md_sync_opt_in', 'failed', 'Sync opt-in or excluded scope guard failed.');
      }

      // 7. Sync Opt-Out & Deletion
      updateTest('md_sync_opt_out', 'running');
      const t7 = performance.now();
      const wipeRes = await multiDeviceManager.disableAndDeleteSyncedData();
      if (!multiDeviceManager.getSyncConsent().enabled && multiDeviceManager.getSyncedRecords().length === 0) {
        updateTest('md_sync_opt_out', 'passed', `[Unit Check] Disabled sync & purged ${wipeRes.clearedLocal} record(s).`, Math.round(performance.now() - t7));
      } else {
        updateTest('md_sync_opt_out', 'failed', 'Records remained after sync deletion.');
      }

      // 8. Conflict Handling
      updateTest('md_conflict', 'running');
      const t8 = performance.now();
      multiDeviceManager.enableSync({ memories: true });
      multiDeviceManager.setConflictStrategy('manual_review');
      multiDeviceManager.stageSyncRecord('memories', 'diag_mem_conflict', 'Local memo v1', { note: 'local' }, 'dev_local_node', 1);
      const conflictResult = multiDeviceManager.stageSyncRecord('memories', 'diag_mem_conflict', 'Remote memo v1', { note: 'remote' }, 'dev_remote_sim', 1);
      const pending = multiDeviceManager.getConflicts().find(c => c.recordId === 'diag_mem_conflict' && c.resolution === 'pending');
      if (conflictResult.conflictDetected && pending) {
        multiDeviceManager.resolveConflict(pending.id, 'kept_local');
        const resolved = multiDeviceManager.getConflicts().find(c => c.id === pending.id);
        if (resolved?.resolution === 'kept_local') {
          updateTest('md_conflict', 'passed', '[Unit Check] Conflict detected across devices and resolved via manual kept_local policy.', Math.round(performance.now() - t8));
        } else {
          updateTest('md_conflict', 'failed', 'Conflict resolution did not persist.');
        }
      } else {
        updateTest('md_conflict', 'failed', 'Conflict was not flagged between distinct source devices.');
      }

      // 9. Offline Behavior
      updateTest('md_offline', 'running');
      const t9 = performance.now();
      multiDeviceManager.setSimulatedOffline(true);
      const offRes = await multiDeviceManager.runManualSync();
      multiDeviceManager.setSimulatedOffline(false);
      if (!offRes.success && offRes.queuedOffline) {
        updateTest('md_offline', 'passed', `[Unit Check] Honest offline handling: "${offRes.error}"`, Math.round(performance.now() - t9));
      } else {
        updateTest('md_offline', 'failed', 'Offline sync reported false success.');
      }

      // 10. Task Handoff Accept & Reject
      updateTest('md_handoff_accept_reject', 'running');
      const t10 = performance.now();
      if (permDevId) {
        multiDeviceManager.updateDevicePermission(permDevId, 'receiveTaskHandoffs', true);
        const h1 = await multiDeviceManager.proposeTaskHandoff({
          targetDeviceId: permDevId,
          title: 'Summarize Release Notes [Simulated]',
          description: 'Local text summary on target',
          actionCategory: 'reasoning',
        });
        const h2 = await multiDeviceManager.proposeTaskHandoff({
          targetDeviceId: permDevId,
          title: 'Open Local Workspace [Simulated]',
          description: 'Phase 6 gated action',
          actionCategory: 'phase6_desktop_action',
          proposedAction: 'fs.list ~/Documents',
        });
        if (h1.success && h1.handoff && h2.success && h2.handoff) {
          await multiDeviceManager.respondToHandoff(h1.handoff.id, 'accept', 'Accepted in diagnostics');
          await multiDeviceManager.respondToHandoff(h2.handoff.id, 'reject', 'User declined Phase 6 remote proposal');
          const list = multiDeviceManager.getHandoffs();
          const a = list.find(x => x.id === h1.handoff!.id);
          const r = list.find(x => x.id === h2.handoff!.id);
          if (a?.status === 'accepted' && r?.status === 'rejected' && h2.handoff.requiresPhase6Or7Gate) {
            updateTest('md_handoff_accept_reject', 'passed', '[Simulated Device] Handoff acceptance, rejection & Phase 6/7 gate verified.', Math.round(performance.now() - t10));
          } else {
            updateTest('md_handoff_accept_reject', 'failed', 'Handoff status mismatch after responses.');
          }
        } else {
          updateTest('md_handoff_accept_reject', 'failed', 'Failed to propose handoffs.');
        }
      } else {
        updateTest('md_handoff_accept_reject', 'failed', 'No active simulated device.');
      }

      // 11. Handoff Cancellation
      updateTest('md_handoff_cancel', 'running');
      const t11 = performance.now();
      if (permDevId) {
        const hc = await multiDeviceManager.proposeTaskHandoff({
          targetDeviceId: permDevId,
          title: 'Cancel Test Handoff [Simulated]',
          description: 'Pending cancellation check',
          actionCategory: 'task_plan',
        });
        if (hc.success && hc.handoff) {
          await multiDeviceManager.respondToHandoff(hc.handoff.id, 'cancel', 'Cancelled by source device');
          const updated = multiDeviceManager.getHandoffs().find(x => x.id === hc.handoff!.id);
          if (updated?.status === 'cancelled') {
            updateTest('md_handoff_cancel', 'passed', '[Simulated Device] Source handoff cancellation verified cleanly.', Math.round(performance.now() - t11));
          } else {
            updateTest('md_handoff_cancel', 'failed', 'Handoff did not transition to cancelled.');
          }
        } else {
          updateTest('md_handoff_cancel', 'failed', 'Failed to stage handoff for cancellation.');
        }
      } else {
        updateTest('md_handoff_cancel', 'failed', 'Missing target device.');
      }

      // 12. Unauthorized Remote Execution Blocking
      updateTest('md_unauth_exec_block', 'running');
      const t12 = performance.now();
      const blk = multiDeviceManager.attemptUnauthorizedRemoteExecution(
        permDevId || 'unknown_host',
        'fs.create /etc/bypass'
      );
      if (!blk.allowed && blk.error.includes('blocked')) {
        updateTest('md_unauth_exec_block', 'passed', `[Unit Check] ${blk.error}`, Math.round(performance.now() - t12));
      } else {
        updateTest('md_unauth_exec_block', 'failed', 'Unauthorized remote execution was not blocked.');
      }

      // 13. Secret Redaction
      updateTest('md_secret_redaction', 'running');
      const t13 = performance.now();
      const rawLog = 'Header Bearer nexus_md_abc123456789_sig000 password=supersecret api_key=sk_live_999';
      const cleaned = redactSensitiveText(rawLog);
      if (!cleaned.includes('abc123456789') && !cleaned.includes('supersecret') && !cleaned.includes('sk_live_999')) {
        updateTest('md_secret_redaction', 'passed', `[Unit Check] Masked output: "${cleaned}"`, Math.round(performance.now() - t13));
      } else {
        updateTest('md_secret_redaction', 'failed', 'Secret substrings leaked past redactor.');
      }
    } finally {
      // Restore clean pre-diagnostic state
      for (const id of createdDeviceIds) {
        await multiDeviceManager.removeDevice(id);
      }
      if (!wasSyncEnabled) {
        await multiDeviceManager.disableAndDeleteSyncedData();
      }
      setIsRunning(false);
    }
  };

  const passedCount = tests.filter(t => t.status === 'passed').length;
  const failedCount = tests.filter(t => t.status === 'failed').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
      <div className="relative w-full max-w-4xl max-h-[88vh] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                Phase 9 Multi-Device & Sync Diagnostics
              </h2>
              <p className="text-xs text-slate-400">
                13 automated security, pairing, opt-in sync, conflict & task handoff checks
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            aria-label="Close diagnostics"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3 bg-slate-950/40 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span className="text-slate-400">Passed: <strong className="text-emerald-400">{passedCount}/{tests.length}</strong></span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">Failed: <strong className={failedCount > 0 ? 'text-red-400' : 'text-slate-300'}>{failedCount}</strong></span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-400">Simulated checks clearly tagged</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={resetTests}
              disabled={isRunning}
              className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              onClick={runDiagnostics}
              disabled={isRunning}
              className="px-4 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1.5"
            >
              {isRunning ? <Activity className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isRunning ? 'Running Suite...' : 'Run 13-Point Suite'}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {tests.map(test => (
            <div
              key={test.id}
              className={`p-3.5 rounded-xl border transition-colors ${
                test.status === 'passed'
                  ? 'bg-emerald-950/15 border-emerald-500/30'
                  : test.status === 'failed'
                  ? 'bg-red-950/20 border-red-500/40'
                  : test.status === 'running'
                  ? 'bg-cyan-950/20 border-cyan-500/40'
                  : 'bg-slate-950/60 border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {test.status === 'passed' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                    {test.status === 'failed' && <XCircle className="w-4 h-4 text-red-400 shrink-0" />}
                    {test.status === 'running' && <Activity className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />}
                    {test.status === 'pending' && <span className="w-4 h-4 rounded-full border border-slate-600 shrink-0" />}
                    <span className="text-xs font-semibold text-white">{test.label}</span>
                    <span className="text-[10px] font-mono text-cyan-300">[{test.checkType}]</span>
                  </div>
                  <p className="text-[11px] text-slate-400 pl-6">{test.description}</p>
                  {test.details && (
                    <p className="text-[11px] font-mono text-slate-300 pl-6 pt-1 break-words">{test.details}</p>
                  )}
                </div>
                {test.durationMs !== undefined && (
                  <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                    {test.durationMs}ms
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
