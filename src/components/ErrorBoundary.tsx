/**
 * Global React Error Boundary — Phase 10 Reliability Hardening
 * Prevents uncaught view exceptions from crashing the entire workspace shell.
 */

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onResetTab?: () => void;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected rendering error.',
    };
  }

  public componentDidCatch(error: Error) {
    console.error('NEXUS UI ErrorBoundary caught error:', error.message);
  }

  private handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onResetTab) {
      this.props.onResetTab();
    }
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl bg-slate-900/90 border border-red-500/40 p-8 max-w-xl mx-auto my-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-white">Workspace Module Interrupted</h2>
            <p className="text-xs text-slate-400">
              A rendering error occurred in this panel. Local memory and active data remain safe.
            </p>
            <p className="text-[11px] font-mono text-red-300 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 mt-2">
              {this.state.errorMessage}
            </p>
          </div>
          <button
            onClick={this.handleRecover}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Recover Workspace</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
