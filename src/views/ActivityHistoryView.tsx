/**
 * Activity History View
 * Searchable, filterable audit log of every system decision, query,
 * safety checkpoint, voice transaction, and executor event.
 */

import React, { useState } from 'react';
import { ActivityLogEntry, ActivityType } from '../types';
import { activityLogger } from '../modules/activityLogger';
import { 
  Activity, 
  Search, 
  Download, 
  Trash2, 
  ShieldAlert, 
  Cpu, 
  Mic, 
  Monitor, 
  FileCheck,
  Filter
} from 'lucide-react';

interface ActivityHistoryViewProps {
  logs: ActivityLogEntry[];
}

export const ActivityHistoryView: React.FC<ActivityHistoryViewProps> = ({ logs }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const filterTabs = [
    { id: 'all', label: 'All Events' },
    { id: 'safety_block', label: 'Safety & E-Stop' },
    { id: 'task_planned', label: 'Tasks' },
    { id: 'query', label: 'Queries' },
    { id: 'voice_input', label: 'Voice' },
    { id: 'screen_captured', label: 'Screen' },
    { id: 'system_status', label: 'System' },
  ];

  const filteredLogs = logs.filter(log => {
    // Category filter
    if (selectedCategory !== 'all') {
      if (selectedCategory === 'safety_block') {
        if (log.type !== 'safety_block' && log.type !== 'emergency_stop') return false;
      } else if (selectedCategory === 'task_planned') {
        if (log.type !== 'task_planned' && log.type !== 'action_executed') return false;
      } else if (log.type !== selectedCategory) {
        return false;
      }
    }

    // Search filter
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      const matchTitle = log.title.toLowerCase().includes(term);
      const matchDesc = log.description.toLowerCase().includes(term);
      if (!matchTitle && !matchDesc) return false;
    }

    return true;
  });

  const handleExportJson = () => {
    const jsonString = activityLogger.exportLogs();
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus_audit_log_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearLogs = () => {
    if (window.confirm('Are you sure you want to clear the local activity log?')) {
      activityLogger.clearLogs();
    }
  };

  const getLogIcon = (type: ActivityType) => {
    switch (type) {
      case 'emergency_stop':
      case 'safety_block':
        return <ShieldAlert className="w-4 h-4 text-red-400" />;
      case 'voice_input':
        return <Mic className="w-4 h-4 text-purple-400" />;
      case 'screen_captured':
        return <Monitor className="w-4 h-4 text-cyan-400" />;
      case 'task_planned':
      case 'action_executed':
        return <FileCheck className="w-4 h-4 text-emerald-400" />;
      default:
        return <Cpu className="w-4 h-4 text-slate-400" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Export Tools */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">System Activity Audit Log</h1>
          <p className="text-xs text-slate-400 mt-1">
            Tamper-evident client-side event history with zero external telemetry
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportJson}
            className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-850 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>Export JSON Audit</span>
          </button>

          <button
            onClick={handleClearLogs}
            className="px-3 py-2 text-xs font-medium text-red-400 hover:text-red-300 bg-red-950/30 hover:bg-red-900/40 border border-red-500/30 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Log</span>
          </button>
        </div>
      </div>

      {/* Filter Bar & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/60 border border-slate-800">
        {/* Category Segmented Tabs */}
        <div className="flex flex-wrap items-center gap-1">
          {filterTabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setSelectedCategory(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                selectedCategory === tab.id
                  ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search input */}
        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Search audit trail..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-950 text-slate-200 placeholder-slate-500 border border-slate-700/80 rounded-lg focus:outline-none focus:border-cyan-500 font-sans"
          />
        </div>
      </div>

      {/* Audit Log Table / Stream */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 divide-y divide-slate-800/80 overflow-hidden">
        {filteredLogs.length > 0 ? (
          filteredLogs.map(log => (
            <div key={log.id} className="p-4 hover:bg-slate-850/40 transition-colors flex items-start gap-3 text-xs">
              <div className="mt-0.5 shrink-0 p-1.5 rounded-lg bg-slate-950 border border-slate-800">
                {getLogIcon(log.type)}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-semibold text-slate-100">{log.title}</span>
                  <span
                    className={`text-[10px] font-mono uppercase px-1.5 py-0.2 rounded ${
                      log.level === 'error'
                        ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                        : log.level === 'warning'
                        ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        : log.level === 'success'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {log.type.replace('_', ' ')}
                  </span>
                </div>

                <p className="text-slate-300 leading-relaxed font-sans">{log.description}</p>

                {log.metadata && (
                  <pre className="mt-2 p-2 rounded bg-slate-950 text-[11px] font-mono text-slate-400 overflow-x-auto border border-slate-850">
                    {JSON.stringify(log.metadata, null, 2)}
                  </pre>
                )}
              </div>

              <div className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </div>
            </div>
          ))
        ) : (
          <div className="p-12 text-center text-xs text-slate-500">
            No activity log entries match the current filter criteria.
          </div>
        )}
      </div>
    </div>
  );
};
