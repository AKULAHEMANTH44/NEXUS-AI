/**
 * Header Component
 * Strict compliance with frontend-design Top Bar Contract:
 * Zone 1: Brand wordmark (single line)
 * Zone 2: Navigation links (single line, no wrapping)
 * Zone 3: Primary action (Emergency Stop / Safety Control)
 */

import React, { useState } from 'react';
import { Shield, AlertOctagon, HelpCircle, Menu, X, Cpu } from 'lucide-react';
import { AssistantState, EmergencyStopState } from '../types';

interface HeaderProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  assistantState: AssistantState;
  emergencyState: EmergencyStopState;
  onTriggerEmergencyStop: () => void;
  onResetEmergencyStop: () => void;
  onOpenArchitecture: () => void;
  demoModeActive: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onSelectTab,
  emergencyState,
  onTriggerEmergencyStop,
  onResetEmergencyStop,
  onOpenArchitecture,
  demoModeActive,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navLinks = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'intelligence', label: 'Local AI' },
    { id: 'voice', label: 'Voice' },
    { id: 'screen', label: 'Screen AI' },
    { id: 'tasks', label: 'Tasks' },
    { id: 'devices', label: 'Devices' },
    { id: 'mcp', label: 'MCP Hub' },
    { id: 'activity', label: 'Activity' },
    { id: 'readiness', label: 'Readiness' },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <header className="sticky top-0 z-50 bg-slate-950/85 backdrop-blur-md border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => onSelectTab('dashboard')}
            className="flex items-center gap-2.5 text-left group cursor-pointer focus:outline-none"
          >
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 group-hover:border-cyan-400/60 transition-colors">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap block">
                NEXUS AI
              </span>
            </div>
          </button>

          {/* Honest Demo Mode Indicator */}
          {demoModeActive && (
            <span className="hidden xl:inline-block text-[11px] font-mono text-amber-400/90 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded whitespace-nowrap shrink-0">
              Demo Mode
            </span>
          )}
        </div>

        {/* Zone 2: Navigation Links */}
        <nav className="hidden lg:flex items-center gap-2.5 xl:gap-5 text-xs xl:text-sm font-medium text-slate-300">
          {navLinks.map(link => {
            const isActive = currentTab === link.id;
            return (
              <button
                key={link.id}
                onClick={() => onSelectTab(link.id)}
                className={`transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 text-xs xl:text-sm ${
                  isActive
                    ? 'text-cyan-400 border-cyan-400 font-semibold'
                    : 'text-slate-400 border-transparent hover:text-slate-200'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary Actions (Architecture Guide + Emergency Stop) */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Architecture Documentation Modal Trigger */}
          <button
            onClick={onOpenArchitecture}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-700/80 rounded-lg hover:border-slate-600 transition-colors whitespace-nowrap shrink-0"
            title="View Phase 1 Architecture Documentation"
          >
            <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
            <span>Architecture</span>
          </button>

          {/* Emergency Stop Button */}
          {emergencyState.isTriggered ? (
            <button
              onClick={onResetEmergencyStop}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-lg shadow-red-900/30 motion-safe:animate-pulse"
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              <span>Reset Emergency Stop</span>
            </button>
          ) : (
            <button
              onClick={onTriggerEmergencyStop}
              className="px-3.5 py-1.5 text-xs font-semibold text-red-200 hover:text-white bg-red-950/60 hover:bg-red-900/80 border border-red-500/40 rounded-lg transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Immediately halts all active tasks, voice output, and command execution"
            >
              <Shield className="w-3.5 h-3.5 text-red-400" />
              <span className="hidden sm:inline">Emergency Stop</span>
              <span className="sm:hidden">E-Stop</span>
            </button>
          )}

          {/* Mobile Menu Toggle Button */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-900 transition-colors"
            aria-label="Toggle Navigation Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-slate-950 border-b border-slate-800 px-4 pt-2 pb-4 space-y-1">
          {navLinks.map(link => {
            const isActive = currentTab === link.id;
            return (
              <button
                key={link.id}
                onClick={() => {
                  onSelectTab(link.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/30'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                {link.label}
              </button>
            );
          })}
          <div className="pt-2 border-t border-slate-800">
            <button
              onClick={() => {
                onOpenArchitecture();
                setMobileMenuOpen(false);
              }}
              className="w-full text-left px-3 py-2 rounded-md text-sm font-medium text-slate-300 hover:bg-slate-900 hover:text-white flex items-center gap-2"
            >
              <HelpCircle className="w-4 h-4 text-cyan-400" />
              Architecture & Phase 1 Specs
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
