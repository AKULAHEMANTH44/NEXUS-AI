/**
 * Activity Logger Module
 * Manages an immutable local audit log of all system decisions, queries,
 * safety checkpoints, voice transactions, and executor events.
 */

import { ActivityLogEntry, ActivityType } from '../../types';
import { redactSensitiveObject, redactSensitiveText } from '../../utils/redact';

const LOG_STORAGE_KEY = 'nexus_activity_logs';
const MAX_LOG_ENTRIES = 200;

export function sanitizeActivityEntry(entry: ActivityLogEntry): ActivityLogEntry {
  return {
    ...entry,
    title: redactSensitiveText(entry.title),
    description: redactSensitiveText(entry.description),
    metadata: entry.metadata ? redactSensitiveObject(entry.metadata) : undefined,
  };
}

export class ActivityLogger {
  private logs: ActivityLogEntry[] = [];
  private listeners: Array<(logs: ActivityLogEntry[]) => void> = [];

  constructor() {
    this.loadLogs();
  }

  private getStorage(): Storage | null {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  }

  private loadLogs() {
    try {
      const storage = this.getStorage();
      const stored = storage ? storage.getItem(LOG_STORAGE_KEY) : null;
      if (stored) {
        const parsed = JSON.parse(stored);
        this.logs = Array.isArray(parsed)
          ? parsed.slice(0, MAX_LOG_ENTRIES).map(item => sanitizeActivityEntry(item))
          : [];
        // Re-save scrubbed normalization if legacy unredacted values existed
        this.saveLogs();
      } else {
        // Initial bootstrap logs showing honest initialization
        this.logs = [
          {
            id: 'init-1',
            timestamp: Date.now() - 4000,
            type: 'system_status',
            title: 'NEXUS Core Initialized',
            description: 'Phase 1 local-first foundation booted. Zero cloud API keys required.',
            level: 'info',
          },
          {
            id: 'init-2',
            timestamp: Date.now() - 2500,
            type: 'safety_block',
            title: 'Safety Guardrails Active',
            description: 'Sandbox verification enabled. Destructive commands gated by confirmation.',
            level: 'success',
          },
          {
            id: 'init-3',
            timestamp: Date.now() - 1000,
            type: 'system_status',
            title: 'Local Engine Standby',
            description: 'Local Ollama runtime probe configured. Demo mode disabled by default.',
            level: 'info',
          },
        ];
        this.saveLogs();
      }
    } catch {
      this.logs = [];
    }
  }

  private saveLogs() {
    try {
      const storage = this.getStorage();
      if (!storage) return;
      const sanitized = this.logs.slice(0, MAX_LOG_ENTRIES).map(sanitizeActivityEntry);
      storage.setItem(LOG_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // ignore
    }
  }

  public subscribe(listener: (logs: ActivityLogEntry[]) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    const copy = [...this.logs];
    this.listeners.forEach(l => l(copy));
  }

  public getLogs(): ActivityLogEntry[] {
    return [...this.logs];
  }

  public log(
    type: ActivityType,
    title: string,
    description: string,
    level: 'info' | 'success' | 'warning' | 'error' = 'info',
    metadata?: Record<string, unknown>
  ): ActivityLogEntry {
    const entry = sanitizeActivityEntry({
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      timestamp: Date.now(),
      type,
      title,
      description,
      level,
      metadata,
    });

    this.logs.unshift(entry);
    if (this.logs.length > MAX_LOG_ENTRIES) {
      this.logs = this.logs.slice(0, MAX_LOG_ENTRIES);
    }

    this.saveLogs();
    this.notify();
    return entry;
  }

  public clearLogs(): void {
    this.logs = [
      {
        id: `clear-${Date.now()}`,
        timestamp: Date.now(),
        type: 'system_status',
        title: 'Activity Log Cleared',
        description: 'Audit history reset by user. Previous log entries purged from local storage.',
        level: 'info',
      },
    ];
    this.saveLogs();
    this.notify();
  }

  public exportLogs(): string {
    return JSON.stringify(this.logs.map(sanitizeActivityEntry), null, 2);
  }
}

export const activityLogger = new ActivityLogger();
