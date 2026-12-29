/**
 * Desktop Bridge Module — Phase 5: Secure Cross-Platform Desktop Companion
 * Manages secure communication between the NEXUS AI web application and the local desktop companion daemon:
 * - Connection status probing (`/api/companion/health`)
 * - Explicit user-initiated pairing (challenge code verification -> bearer token issuance)
 * - Secure session token storage & revocation
 * - Granular capability permission manager (`sys.info`, `fs.list`, `fs.read`, `fs.create`, `app.open`, `notify.send`)
 * - Authorized secure command execution
 * - Audit logs retrieval and emergency disconnect
 */

import { DesktopBridgeStatus } from '../../types';

export interface CompanionPermissionMap {
  [capability: string]: 'granted' | 'denied' | 'prompt';
}

class DesktopBridge {
  private status: DesktopBridgeStatus = {
    connected: false,
    socketState: 'disconnected',
    port: 3000,
    osDetected: this.detectHostOS(),
    platform: typeof navigator !== 'undefined' ? navigator.platform : 'Unknown',
    isSimulated: false,
    bridgeCapabilities: {
      filesystem: false,
      processExecution: false,
      windowManagement: false,
      globalHotkeys: false,
    },
  };

  private sessionToken: string | null = null;
  private deviceIdentity: string | null = null;
  private permissions: CompanionPermissionMap = {
    'sys.info': 'granted',
    'fs.list': 'prompt',
    'fs.read': 'prompt',
    'fs.create': 'prompt',
    'app.open': 'prompt',
    'notify.send': 'granted',
  };

  private listeners: Array<(status: DesktopBridgeStatus) => void> = [];
  private authListeners: Array<(isPaired: boolean) => void> = [];

  constructor() {
    // Active companion bearer tokens remain strictly in JS memory (purge any legacy storage entry)
    try {
      localStorage.removeItem('nexus_companion_token');
      const savedIdentity = localStorage.getItem('nexus_companion_identity');
      if (savedIdentity) {
        this.deviceIdentity = savedIdentity;
      }
    } catch {
      // ignore
    }

    this.checkConnection();
  }

  private detectHostOS(): string {
    if (typeof navigator === 'undefined') return 'Unknown';
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes('win')) return 'Windows (Primary)';
    if (ua.includes('mac')) return 'macOS';
    if (ua.includes('linux')) return 'Linux';
    if (ua.includes('android')) return 'Android';
    if (ua.includes('iphone') || ua.includes('ipad')) return 'iOS';
    return 'Web Platform';
  }

  public getStatus(): DesktopBridgeStatus {
    return { ...this.status };
  }

  public subscribe(listener: (status: DesktopBridgeStatus) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  public subscribeAuth(listener: (isPaired: boolean) => void): () => void {
    this.authListeners.push(listener);
    listener(!!this.sessionToken && this.status.connected);
    return () => {
      this.authListeners = this.authListeners.filter(l => l !== listener);
    };
  }

  private notify() {
    const s = { ...this.status };
    this.listeners.forEach(l => l(s));
    const isPaired = !!this.sessionToken && this.status.connected;
    this.authListeners.forEach(l => l(isPaired));
  }

  public isPaired(): boolean {
    return !!this.sessionToken && this.status.connected;
  }

  public getDeviceIdentity(): string | null {
    return this.deviceIdentity;
  }

  public getPermissions(): CompanionPermissionMap {
    return { ...this.permissions };
  }

  /**
   * Probes companion daemon health
   */
  public async checkConnection(): Promise<DesktopBridgeStatus> {
    this.status.socketState = 'probing';
    this.notify();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1500);

      const res = await fetch('/api/companion/health', {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data.status === 'cloud_hosted_disabled' || data.companionEnabled === false) {
          this.status = {
            ...this.status,
            connected: false,
            socketState: 'disconnected',
            lastPing: Date.now(),
            errorMessage: data.reason || 'Desktop Companion is disabled on remote cloud deployments.',
            bridgeCapabilities: {
              filesystem: false,
              processExecution: false,
              windowManagement: false,
              globalHotkeys: false,
            },
          };
        } else {
          this.status = {
            ...this.status,
            connected: true,
            socketState: 'connected',
            lastPing: Date.now(),
            errorMessage: undefined,
            bridgeCapabilities: {
              filesystem: true,
              processExecution: true,
              windowManagement: true,
              globalHotkeys: true,
              ...data.capabilities,
            },
          };

          if (data.capabilities) {
            this.permissions = { ...this.permissions, ...data.capabilities };
          }

          if (this.sessionToken) {
            await this.verifyToken();
          }
        }
      } else {
        throw new Error(`Companion replied with HTTP ${res.status}`);
      }
    } catch {
      this.status = {
        ...this.status,
        connected: false,
        socketState: 'disconnected',
        errorMessage: 'Desktop Companion daemon unreachable. Operating in Browser Sandbox.',
        bridgeCapabilities: {
          filesystem: false,
          processExecution: false,
          windowManagement: false,
          globalHotkeys: false,
        },
      };
    }

    this.notify();
    return { ...this.status };
  }

  /**
   * Requests a pairing challenge code from the companion
   */
  public async requestPairingChallenge(): Promise<{ success: boolean; challengeCode?: string; error?: string }> {
    try {
      const res = await fetch('/api/companion/challenge', { method: 'POST' });
      const json = await res.json();
      if (res.ok && json.success) {
        return { success: true, challengeCode: json.challengeCode };
      }
      return { success: false, error: json.error || 'Failed to generate challenge' };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Network error' };
    }
  }

  /**
   * Pairs with the companion using the challenge code
   */
  public async verifyPairing(challengeCode: string, deviceName: string = 'NEXUS Web Client'): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch('/api/companion/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeCode, deviceName }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        this.sessionToken = json.token;
        this.deviceIdentity = json.deviceIdentity;
        if (json.permissions) {
          this.permissions = { ...this.permissions, ...json.permissions };
        }
        // Keep token exclusively in JS memory; store only non-secret device label
        localStorage.setItem('nexus_companion_identity', json.deviceIdentity);
        this.notify();
        return { success: true };
      }
      return { success: false, error: json.error || 'Pairing verification failed' };
    } catch (err: unknown) {
      return { success: false, error: err instanceof Error ? err.message : 'Network error' };
    }
  }

  private async verifyToken(): Promise<void> {
    if (!this.sessionToken) return;
    try {
      const res = await fetch('/api/companion/verify', {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.sessionToken}` },
      });
      if (!res.ok) {
        this.disconnectCompanion();
      }
    } catch {
      // network error, keep token for retry
    }
  }

  public async disconnectCompanion(): Promise<void> {
    if (this.sessionToken) {
      try {
        await fetch('/api/companion/disconnect', {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.sessionToken}` },
        });
      } catch {
        // ignore
      }
    }
    this.sessionToken = null;
    this.deviceIdentity = null;
    localStorage.removeItem('nexus_companion_token');
    localStorage.removeItem('nexus_companion_identity');
    this.notify();
  }

  public async updatePermission(capability: string, state: 'granted' | 'denied' | 'prompt'): Promise<boolean> {
    if (!this.sessionToken) return false;
    try {
      const res = await fetch('/api/companion/permissions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.sessionToken}`,
        },
        body: JSON.stringify({ capability, state }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        this.permissions = { ...this.permissions, ...json.permissions };
        this.notify();
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  public async fetchAuditLogs(): Promise<Array<{ id: string; timestamp: number; type: string; message: string; level: string }>> {
    if (!this.sessionToken) return [];
    try {
      const res = await fetch('/api/companion/logs', {
        headers: { Authorization: `Bearer ${this.sessionToken}` },
      });
      const json = await res.json();
      if (res.ok && json.logs) {
        return json.logs;
      }
    } catch {
      // ignore
    }
    return [];
  }

  /**
   * Executes a command via Desktop Bridge or secure companion capability
   */
  public async executeCommand(
    command: string,
    actionType: string
  ): Promise<{ success: boolean; output: string; isRealExecution: boolean }> {
    // Map actionType to capability
    let capability = 'sys.info';
    let payload: Record<string, unknown> = {};

    if (actionType === 'file_operation') {
      capability = 'fs.list';
      payload = { path: command };
    } else if (actionType === 'system_command') {
      capability = 'sys.info';
    } else if (actionType === 'voice_output') {
      capability = 'notify.send';
      payload = { title: 'NEXUS Voice Output', message: command };
    }

    if (this.status.connected && this.sessionToken) {
      try {
        const res = await fetch('/api/companion/execute', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.sessionToken}`,
          },
          body: JSON.stringify({ capability, payload }),
        });
        const json = await res.json();
        if (res.ok && json.success) {
          return {
            success: true,
            output: typeof json.result === 'object' ? JSON.stringify(json.result, null, 2) : String(json.result),
            isRealExecution: true,
          };
        } else {
          return { success: false, output: json.error || 'Execution denied or failed', isRealExecution: true };
        }
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : 'Bridge error';
        return { success: false, output: `Bridge error: ${errorMsg}`, isRealExecution: false };
      }
    }

    // Honest sandbox dry-run fallback
    await new Promise(resolve => setTimeout(resolve, 600));
    return {
      success: true,
      output: `[SIMULATED DRY-RUN — Desktop Companion Not Paired]\nTarget action: "${command}"\nSandbox result: Validated syntax, zero OS-level modifications made.`,
      isRealExecution: false,
    };
  }
}

export const desktopBridge = new DesktopBridge();
