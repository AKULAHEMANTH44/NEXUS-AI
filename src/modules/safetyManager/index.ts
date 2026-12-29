/**
 * Safety Manager Module
 * Handles risk classification, user confirmation gates, dry-run safety enforcement,
 * and emergency kill-switch state.
 */

import { EmergencyStopState, RiskLevel, SafetyCheckResult } from '../../types';

class SafetyManager {
  private emergencyState: EmergencyStopState = {
    isTriggered: false,
    lockedOut: false,
  };

  private listeners: Array<(state: EmergencyStopState) => void> = [];

  constructor() {
    // Check if previous emergency stop was persisted in sessionStorage
    const stored = sessionStorage.getItem('nexus_emergency_stop');
    if (stored) {
      try {
        this.emergencyState = JSON.parse(stored);
      } catch {
        // ignore parse error
      }
    }
  }

  public getEmergencyState(): EmergencyStopState {
    return { ...this.emergencyState };
  }

  public subscribe(listener: (state: EmergencyStopState) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach(l => l({ ...this.emergencyState }));
  }

  /**
   * Activates the Emergency Stop mechanism immediately.
   * Halts task execution, cuts voice synthesis, and blocks actions.
   */
  public triggerEmergencyStop(reason: string = 'User initiated emergency stop'): void {
    this.emergencyState = {
      isTriggered: true,
      triggeredAt: Date.now(),
      reason,
      lockedOut: true,
    };
    sessionStorage.setItem('nexus_emergency_stop', JSON.stringify(this.emergencyState));
    this.notify();
  }

  /**
   * Resets the Emergency Stop after deliberate user confirmation.
   */
  public resetEmergencyStop(): void {
    this.emergencyState = {
      isTriggered: false,
      lockedOut: false,
    };
    sessionStorage.removeItem('nexus_emergency_stop');
    this.notify();
  }

  /**
   * Evaluates an intended action or command against strict safety rules.
   */
  public evaluateAction(
    actionType: string,
    command: string,
    risk: RiskLevel
  ): SafetyCheckResult {
    if (this.emergencyState.isTriggered) {
      return {
        allowed: false,
        reason: 'SYSTEM LOCKED: Emergency Stop is active. Reset emergency stop to continue.',
        severity: 'critical',
        requiresConfirmation: false,
      };
    }

    const lowerCmd = command.toLowerCase();

    // High risk checks: irreversible file deletion, sudo/root, formatting, credential exposure
    const destructivePatterns = [
      'rm -rf',
      'del /f',
      'format ',
      'sudo ',
      'mkfs',
      'drop table',
      'truncate',
      'chmod 777',
      'api_key',
      'password',
      'private_key',
      'credentials',
    ];

    for (const pattern of destructivePatterns) {
      if (lowerCmd.includes(pattern)) {
        return {
          allowed: false,
          reason: `Potentially destructive pattern detected: "${pattern}". Execution blocked by safety policy.`,
          severity: 'critical',
          requiresConfirmation: true,
          promptMessage: `This command contains dangerous syntax (${pattern}). Do you explicitly approve executing in dry-run mode?`,
        };
      }
    }

    if (risk === 'high' || actionType === 'file_operation' || actionType === 'system_command') {
      return {
        allowed: true,
        reason: 'Sensitive system operation requires explicit user authorization.',
        severity: 'warning',
        requiresConfirmation: true,
        promptMessage: `High-risk action "${command}". Proceed with execution?`,
      };
    }

    return {
      allowed: true,
      reason: 'Action verified safe under standard sandboxed permissions.',
      severity: 'safe',
      requiresConfirmation: false,
    };
  }
}

export const safetyManager = new SafetyManager();
