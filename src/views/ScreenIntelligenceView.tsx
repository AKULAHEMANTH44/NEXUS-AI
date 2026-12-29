/**
 * Screen Intelligence View — Phase 4: Screen Understanding & Visual Intelligence
 * Comprehensive visual analysis workspace:
 * - Real browser getDisplayMedia stream capture with explicit consent
 * - User-triggered screenshot upload (PNG, JPEG, WebP) with preview
 * - Genuine user-controlled manual redaction region drawing + permanent canvas pixel baking
 * - Explicit user privacy confirmation gate before local vision Q&A
 * - Local vision Q&A powered by Ollama multimodal models (e.g. moondream, llava)
 */

import React, { useState, useEffect, useRef } from 'react';
import { ScreenSession, StoredScreenshot, EmergencyStopState, VisionModelStatus } from '../types';
import { screenIntelligence } from '../modules/screenIntelligence';
import { activityLogger } from '../modules/activityLogger';
import { ScreenDiagnosticsModal } from '../components/ScreenDiagnosticsModal';
import { 
  Monitor, 
  Camera, 
  EyeOff, 
  StopCircle, 
  ShieldCheck, 
  Layers, 
  Info,
  Upload,
  Trash2,
  Sparkles,
  Send,
  Activity,
  Eraser,
  X
} from 'lucide-react';

interface ScreenIntelligenceViewProps {
  emergencyState: EmergencyStopState;
}

export const ScreenIntelligenceView: React.FC<ScreenIntelligenceViewProps> = ({
  emergencyState,
}) => {
  const [session, setSession] = useState<ScreenSession>(screenIntelligence.getSession());
  const [history, setHistory] = useState<StoredScreenshot[]>(screenIntelligence.getHistory());
  const [activeScreenshot, setActiveScreenshot] = useState<StoredScreenshot | null>(screenIntelligence.getActiveScreenshot());
  const [isLoading, setIsLoading] = useState(false);
  const [isApplyingRedaction, setIsApplyingRedaction] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [visionStatus, setVisionStatus] = useState<VisionModelStatus>(screenIntelligence.checkVisionModelStatus());
  const [isDiagnosticsOpen, setIsDiagnosticsOpen] = useState(false);

  // Manual redaction drag state (normalized [0..1] coordinates relative to preview frame)
  const [drawMode, setDrawMode] = useState(true);
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const previewFrameRef = useRef<HTMLDivElement | null>(null);

  // Q&A state
  const [questionInput, setQuestionInput] = useState('');
  const [qaMessages, setQaMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string; timestamp: number }>>([]);
  const [isAnswering, setIsAnswering] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = screenIntelligence.subscribe((updatedSession, updatedHistory, updatedActive) => {
      setSession(updatedSession);
      setHistory(updatedHistory);
      setActiveScreenshot(updatedActive);
      setVisionStatus(screenIntelligence.checkVisionModelStatus());
    });
    return unsub;
  }, []);

  const handleStartCapture = async () => {
    if (emergencyState.isTriggered) return;
    setIsLoading(true);
    setErrorMsg(null);

    const res = await screenIntelligence.startCapture();
    setIsLoading(false);

    if (res.success) {
      activityLogger.log('screen_captured', 'Screen Sharing Initialized', 'User granted display capture consent.', 'success');
    } else {
      setErrorMsg(res.error || 'Failed to initialize screen capture.');
      activityLogger.log('screen_captured', 'Screen Capture Declined', res.error || 'User cancelled.', 'warning');
    }
  };

  const handleStopCapture = () => {
    screenIntelligence.stopCapture();
    activityLogger.log('screen_captured', 'Screen Sharing Terminated', 'Capture stream closed by user.', 'info');
  };

  const handleCaptureSnapshot = async () => {
    setIsLoading(true);
    await screenIntelligence.captureSnapshot();
    setIsLoading(false);
  };

  const getNormalizedPointer = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const frame = previewFrameRef.current;
    if (!frame) return null;
    const rect = frame.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawMode || !activeScreenshot?.dataUrl) return;
    const pt = getNormalizedPointer(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragOrigin(pt);
    setDragCurrent(pt);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOrigin) return;
    const pt = getNormalizedPointer(e.clientX, e.clientY);
    if (pt) setDragCurrent(pt);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOrigin || !dragCurrent) {
      setDragOrigin(null);
      setDragCurrent(null);
      return;
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if not captured
    }
    screenIntelligence.addPendingRedaction({
      startX: dragOrigin.x,
      startY: dragOrigin.y,
      endX: dragCurrent.x,
      endY: dragCurrent.y,
      label: `Redaction #${session.pendingRedactions.length + 1}`,
    });
    setDragOrigin(null);
    setDragCurrent(null);
  };

  const handleApplyRedactions = async () => {
    if (!activeScreenshot || session.pendingRedactions.length === 0) return;
    setIsApplyingRedaction(true);
    setErrorMsg(null);
    const res = await screenIntelligence.applyPendingRedactionsToActive();
    setIsApplyingRedaction(false);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to bake redaction zones into image.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setErrorMsg(null);
    const res = await screenIntelligence.uploadScreenshotFile(file);
    setIsLoading(false);

    if (!res.success) {
      setErrorMsg(res.error || 'Failed to upload screenshot.');
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAskVision = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = questionInput.trim();
    if (!prompt || isAnswering || !activeScreenshot) return;

    setErrorMsg(null);
    const userMsg = { role: 'user' as const, content: prompt, timestamp: Date.now() };
    setQaMessages(prev => [...prev, userMsg]);
    setQuestionInput('');
    setIsAnswering(true);

    const assistantMsgId = Date.now() + 1;
    setQaMessages(prev => [...prev, { role: 'assistant', content: '', timestamp: assistantMsgId }]);

    try {
      await screenIntelligence.askVisionQuestion(prompt, (delta) => {
        setQaMessages(prev =>
          prev.map(m => (m.timestamp === assistantMsgId ? { ...m, content: m.content + delta } : m))
        );
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Visual analysis error';
      setErrorMsg(msg);
      setQaMessages(prev =>
        prev.map(m => (m.timestamp === assistantMsgId ? { ...m, content: `[BLOCKED / ERROR]: ${msg}` } : m))
      );
    } finally {
      setIsAnswering(false);
    }
  };

  const sampleVisionPrompts = [
    'Describe the overall layout of this screen',
    'What text or titles are visible in the header?',
    'Identify interactive buttons and input fields',
    'Explain any visible charts, diagrams, or documents',
  ];

  const liveDragBox =
    dragOrigin && dragCurrent
      ? {
          left: Math.min(dragOrigin.x, dragCurrent.x) * 100,
          top: Math.min(dragOrigin.y, dragCurrent.y) * 100,
          width: Math.abs(dragCurrent.x - dragOrigin.x) * 100,
          height: Math.abs(dragCurrent.y - dragOrigin.y) * 100,
        }
      : null;

  return (
    <div className="space-y-8">
      {/* Title & Capabilities Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-white tracking-tight">Screen Intelligence Workspace</h1>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
              Phase 4 Visual AI
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Consent-governed screen captures, manual pixel redaction, image uploads, and local vision Q&amp;A
          </p>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Diagnostics Modal Trigger */}
          <button
            onClick={() => setIsDiagnosticsOpen(true)}
            className="px-3 py-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-500/40 rounded-lg transition-colors flex items-center gap-1.5"
            title="Run Phase 4 Screen Intelligence Diagnostics"
          >
            <Activity className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Screen Diagnostics</span>
            <span className="sm:hidden">Tests</span>
          </button>

          {/* Upload Screenshot Button */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading || emergencyState.isTriggered}
            className="px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5 text-cyan-400" />
            <span>Upload Image</span>
          </button>

          {session.isActive ? (
            <>
              <button
                onClick={handleCaptureSnapshot}
                disabled={isLoading}
                className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5 text-cyan-400" />
                <span>New Snapshot</span>
              </button>

              <button
                onClick={handleStopCapture}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors flex items-center gap-1.5"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>Stop Stream</span>
              </button>
            </>
          ) : (
            <button
              onClick={handleStartCapture}
              disabled={isLoading || emergencyState.isTriggered}
              className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-2 shadow-sm"
            >
              <Monitor className="w-4 h-4" />
              <span>{isLoading ? 'Requesting Consent...' : 'Share Screen'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Vision Model Status & Privacy Notice Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs gap-3">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
          <div>
            <span className="text-slate-200 font-semibold">Local Vision Model Status: </span>
            <span className={visionStatus.hasVisionModel ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
              {visionStatus.hasVisionModel
                ? `Ready (${visionStatus.visionModelName})`
                : 'No Vision Model Detected (Ollama local inference)'}
            </span>
          </div>
        </div>
        <span className="text-slate-400 text-[11px]">
          NEXUS does not run automatic PII OCR detection — drag over sensitive text to manually scrub pixels before analysis.
        </span>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-950/40 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
          <Info className="w-4 h-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Grid: Left Column (Active Screen Preview & Manual Redaction) | Right Column (Visual Q&A Panel) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Active Preview & Screenshot History */}
        <div className="lg:col-span-6 space-y-6">
          {/* Active Screenshot Preview Box */}
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-4 holo-border">
            <div className="flex items-center justify-between text-xs font-mono text-slate-400 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-cyan-400" />
                <span className="text-white font-semibold truncate max-w-[200px]">
                  {activeScreenshot ? activeScreenshot.title : 'No Active Image'}
                </span>
                {activeScreenshot && (
                  <span>({activeScreenshot.width}x{activeScreenshot.height}px)</span>
                )}
              </div>
              {activeScreenshot && (
                <button
                  onClick={() => screenIntelligence.deleteScreenshot(activeScreenshot.id)}
                  className="p-1 rounded text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-colors"
                  title="Delete active screenshot"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Interactive Manual Redaction Toolbar */}
            {activeScreenshot && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950/75 border border-slate-800 text-[11px]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDrawMode(!drawMode)}
                    className={`px-2.5 py-1 rounded-md border font-medium flex items-center gap-1.5 transition-colors ${
                      drawMode
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-700'
                    }`}
                  >
                    <EyeOff className="w-3 h-3" />
                    <span>{drawMode ? 'Drag-to-Redact Active' : 'Enable Redact Draw'}</span>
                  </button>
                  <span className="text-slate-400 font-mono">
                    {session.pendingRedactions.length} pending · {session.appliedRedactionCount} baked
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {session.pendingRedactions.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => screenIntelligence.clearPendingRedactions()}
                        className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center gap-1"
                      >
                        <Eraser className="w-3 h-3" />
                        <span>Clear</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyRedactions}
                        disabled={isApplyingRedaction}
                        className="px-2.5 py-1 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold flex items-center gap-1 disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>
                          {isApplyingRedaction
                            ? 'Baking...'
                            : `Apply Redaction (${session.pendingRedactions.length})`}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-slate-950 flex items-center justify-center min-h-[280px] max-h-[425px] select-none">
              {activeScreenshot?.dataUrl ? (
                <div
                  ref={previewFrameRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  className={`relative inline-block max-w-full max-h-[400px] ${drawMode ? 'cursor-crosshair' : ''}`}
                >
                  <img
                    src={activeScreenshot.dataUrl}
                    alt="Active Screenshot Analysis"
                    draggable={false}
                    className="block max-w-full max-h-[400px] object-contain pointer-events-none"
                  />

                  {/* Pending Unbaked Manual Redaction Overlays */}
                  {session.pendingRedactions.map(region => (
                    <div
                      key={region.id}
                      style={{
                        left: `${region.x * 100}%`,
                        top: `${region.y * 100}%`,
                        width: `${region.width * 100}%`,
                        height: `${region.height * 100}%`,
                      }}
                      className="absolute bg-slate-950/80 border border-amber-400 flex items-center justify-center group"
                    >
                      <span className="text-[10px] font-mono text-amber-300 bg-slate-950/90 px-1 rounded pointer-events-none">
                        PENDING MASK
                      </span>
                      <button
                        type="button"
                        onPointerDown={e => e.stopPropagation()}
                        onClick={() => screenIntelligence.removePendingRedaction(region.id)}
                        className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-red-600 text-white flex items-center justify-center hover:bg-red-500"
                        title="Remove pending redaction box"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}

                  {/* Live Drag Preview Box */}
                  {liveDragBox && (
                    <div
                      style={{
                        left: `${liveDragBox.left}%`,
                        top: `${liveDragBox.top}%`,
                        width: `${liveDragBox.width}%`,
                        height: `${liveDragBox.height}%`,
                      }}
                      className="absolute bg-slate-950/60 border border-dashed border-cyan-400 pointer-events-none"
                    />
                  )}
                </div>
              ) : (
                <div className="py-12 px-6 text-center space-y-3">
                  <div className="w-12 h-12 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-slate-400 mx-auto">
                    <Upload className="w-5 h-5 text-cyan-400" />
                  </div>
                  <p className="text-xs text-slate-400">
                    Share your screen or upload an image file (PNG, JPEG, WebP) to begin local redaction and visual analysis.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Screenshot History Gallery */}
          {history.length > 0 && (
            <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">Local Screenshot History ({history.length})</span>
                <button
                  onClick={() => screenIntelligence.clearAllScreenshots()}
                  className="text-[11px] text-slate-400 hover:text-red-400 transition-colors"
                >
                  Clear All
                </button>
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5 max-h-48 overflow-y-auto pr-1">
                {history.map(item => {
                  const isSelected = activeScreenshot?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => screenIntelligence.setActiveScreenshot(item.id)}
                      className={`relative group rounded-lg overflow-hidden border cursor-pointer aspect-video bg-slate-950 transition-all ${
                        isSelected
                          ? 'border-cyan-400 ring-2 ring-cyan-500/30'
                          : 'border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <img src={item.dataUrl} alt={item.title} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <span className="text-[9px] font-mono text-white bg-slate-900/80 px-1 rounded">Select</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Visual Q&A Panel */}
        <div className="lg:col-span-6 flex flex-col h-full space-y-4">
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 flex flex-col h-[540px] holo-border">
            {/* Q&A Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <h3 className="text-xs font-bold text-white tracking-tight">Visual Question &amp; Answer</h3>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                {activeScreenshot ? 'Active image loaded' : 'Select an image first'}
              </span>
            </div>

            {/* Conversation Thread */}
            <div className="flex-1 overflow-y-auto py-4 space-y-3.5 pr-1">
              {qaMessages.length > 0 ? (
                qaMessages.map(m => (
                  <div
                    key={m.timestamp}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] p-3 rounded-xl text-xs leading-relaxed font-sans ${
                        m.role === 'user'
                          ? 'bg-cyan-500/10 border border-cyan-500/30 text-cyan-100'
                          : 'bg-slate-950/80 border border-slate-800 text-slate-200 font-mono text-[11px]'
                      }`}
                    >
                      {m.content || (
                        <span className="flex items-center gap-1.5 text-cyan-400 animate-pulse">
                          <Activity className="w-3.5 h-3.5 animate-spin" />
                          <span>Analyzing visual features locally...</span>
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 mt-1 font-mono px-1">
                      {new Date(m.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500 space-y-2">
                  <Sparkles className="w-8 h-8 text-slate-600 mb-1" />
                  <p className="text-xs font-medium text-slate-400">Redact confidential areas first, then ask locally</p>
                  <p className="text-[11px] text-slate-400 max-w-sm">
                    Drag on the screenshot to mark confidential zones, apply pixel redaction, confirm review, and query your local Ollama vision model.
                  </p>
                </div>
              )}
            </div>

            {/* Suggested Visual Prompts */}
            <div className="pt-2 pb-2">
              <div className="flex flex-wrap gap-1.5">
                {sampleVisionPrompts.map(prompt => (
                  <button
                    key={prompt}
                    onClick={() => {
                      if (!activeScreenshot || isAnswering) return;
                      setQuestionInput(prompt);
                    }}
                    disabled={!activeScreenshot || isAnswering}
                    className="px-2 py-1 text-[11px] bg-slate-950 hover:bg-slate-800 text-slate-300 rounded-lg border border-slate-800 transition-colors disabled:opacity-40"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            {/* Explicit User Privacy Confirmation Gate */}
            {activeScreenshot && (
              <label className="mb-2.5 p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 flex items-start gap-2 cursor-pointer text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={session.privacyShieldConfirmed}
                  onChange={e => screenIntelligence.setPrivacyShieldConfirmed(e.target.checked)}
                  className="mt-0.5 accent-cyan-400"
                />
                <span>
                  I confirm I have manually redacted any sensitive secrets/passwords (or verified none are visible) before sending pixels to local vision analysis.
                </span>
              </label>
            )}

            {/* Q&A Input Form */}
            <form onSubmit={handleAskVision} className="pt-2 border-t border-slate-800 flex items-center gap-2">
              <input
                type="text"
                value={questionInput}
                onChange={e => setQuestionInput(e.target.value)}
                placeholder={activeScreenshot ? 'Ask about this screenshot...' : 'Upload or capture a screenshot first...'}
                disabled={!activeScreenshot || isAnswering}
                className="flex-1 px-3.5 py-2 text-xs bg-slate-950 text-slate-100 border border-slate-800 rounded-xl focus:outline-none focus:border-cyan-500/80 transition-colors disabled:opacity-40 font-sans"
              />
              <button
                type="submit"
                disabled={!activeScreenshot || isAnswering || !questionInput.trim()}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 rounded-xl transition-colors flex items-center gap-1.5 shrink-0 shadow-sm"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Manual Privacy Redaction Regions Ledger */}
      <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Manual Privacy Redaction Regions</h3>
          </div>
          <span className="text-xs font-mono text-slate-400">
            {session.pendingRedactions.length} pending · {session.appliedRedactionCount} baked into PNG
          </span>
        </div>

        <div className="divide-y divide-slate-800/80">
          {session.pendingRedactions.length > 0 ? (
            session.pendingRedactions.map(region => (
              <div key={region.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border bg-amber-500/10 text-amber-300 border-amber-500/30">
                    pending mask
                  </span>
                  <span className="font-medium text-slate-200 truncate">{region.label}</span>
                </div>

                <div className="flex items-center gap-4 shrink-0 font-mono text-slate-400 text-[11px]">
                  <span>
                    {(region.x * 100).toFixed(1)}%, {(region.y * 100).toFixed(1)}% ({(region.width * 100).toFixed(1)}% x {(region.height * 100).toFixed(1)}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => screenIntelligence.removePendingRedaction(region.id)}
                    className="text-red-400 hover:text-red-300"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))
          ) : (
            <p className="py-4 text-xs text-slate-400 text-center">
              {session.appliedRedactionCount > 0
                ? `${session.appliedRedactionCount} user-drawn redaction zone(s) have already been permanently painted over the active image pixels.`
                : 'No pending redaction boxes. Click and drag across any region of the active image preview to redact confidential information manually.'}
            </p>
          )}
        </div>
      </div>

      {/* Phase 4 Automated Screen Diagnostics Modal */}
      <ScreenDiagnosticsModal
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />
    </div>
  );
};
