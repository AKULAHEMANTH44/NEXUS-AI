/**
 * Voice Settings Panel Component — Phase 3: Advanced Voice Intelligence
 * Comprehensive speech synthesis & recognition control center:
 * - Dynamic system voice loader (speechSynthesis.getVoices() & onvoiceschanged)
 * - Language selection filter (with Indian English en-IN prioritized)
 * - Voice selection dropdown with verified offline & natural indicators
 * - Speech Recognition (STT) input language selector (supporting en-IN, hi-IN, etc.)
 * - Hands-Free Continuous Conversation Mode toggle
 * - Sentence-by-sentence streaming synthesis toggle
 * - Speed (rate) and pitch sliders
 * - Real-time microphone permission state monitor
 * - Test Voice, Replay Last Output, and Stop Speaking controls
 * - Local persistent storage
 */

import React, { useState, useEffect } from 'react';
import { voiceEngine, VoiceLanguageOption } from '../modules/voiceEngine';
import { localMemory } from '../modules/localMemory';
import { MicPermissionState } from '../types';
import { 
  Volume2, 
  VolumeX, 
  Sliders, 
  Play, 
  RotateCcw,
  Globe,
  Radio,
  Info,
  Mic,
  Activity,
  Zap,
  Repeat
} from 'lucide-react';

interface VoiceSettingsPanelProps {
  onVoiceChanged?: (voiceName: string) => void;
  isSpeaking?: boolean;
  onOpenDiagnostics?: () => void;
}

export const VoiceSettingsPanel: React.FC<VoiceSettingsPanelProps> = ({
  onVoiceChanged,
  isSpeaking: externalIsSpeaking,
  onOpenDiagnostics,
}) => {
  const prefs = localMemory.getPreferences();

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [languages, setLanguages] = useState<VoiceLanguageOption[]>([]);
  const [selectedLang, setSelectedLang] = useState<string>(prefs.selectedVoiceLang || 'all');
  const [selectedVoiceName, setSelectedVoiceName] = useState<string>(prefs.selectedVoice || '');
  const [voiceSpeed, setVoiceSpeed] = useState<number>(prefs.voiceSpeed || 1.0);
  const [voicePitch, setVoicePitch] = useState<number>(prefs.voicePitch || 1.0);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [internalSpeaking, setInternalSpeaking] = useState<boolean>(voiceEngine.isSpeakingNow());
  
  // Phase 3 settings
  const [sttLang, setSttLang] = useState<string>(prefs.sttLanguage || 'en-US');
  const [continuousMode, setContinuousMode] = useState<boolean>(prefs.continuousMode || false);
  const [sentenceStreaming, setSentenceStreaming] = useState<boolean>(prefs.sentenceStreaming ?? true);
  const [micPerm, setMicPerm] = useState<MicPermissionState>(voiceEngine.getMicPermissionState());

  // Subscribe to voices, state, and permissions
  useEffect(() => {
    const updateVoiceList = (loadedVoices: SpeechSynthesisVoice[]) => {
      setVoices(loadedVoices);
      const langs = voiceEngine.getAvailableLanguages();
      setLanguages(langs);

      const currentPrefs = localMemory.getPreferences();
      const resolved = voiceEngine.resolveVoice(
        currentPrefs.selectedVoice,
        currentPrefs.selectedVoiceLang
      );
      if (resolved && (!selectedVoiceName || !loadedVoices.some(v => v.name === selectedVoiceName))) {
        setSelectedVoiceName(resolved.name);
        localMemory.savePreferences({ selectedVoice: resolved.name });
        onVoiceChanged?.(resolved.name);
      }
    };

    const unsubVoices = voiceEngine.subscribeVoices(updateVoiceList);
    const unsubState = voiceEngine.subscribeState(state => {
      setInternalSpeaking(state === 'speaking');
      if (state !== 'speaking') {
        setIsTesting(false);
      }
    });

    const unsubPerm = voiceEngine.subscribeMicPermission(perm => {
      setMicPerm(perm);
    });

    return () => {
      unsubVoices();
      unsubState();
      unsubPerm();
    };
  }, [onVoiceChanged, selectedVoiceName]);

  // Filter voices by selected language
  const filteredVoices = voices.filter(voice => {
    if (selectedLang === 'all') return true;
    const vLang = (voice.lang || '').replace('_', '-').toLowerCase();
    const target = selectedLang.toLowerCase();
    if (vLang === target) return true;
    if (vLang.startsWith(target.split('-')[0])) return true;
    return false;
  });

  const currentVoiceObj = voiceEngine.resolveVoice(selectedVoiceName, selectedLang);
  const isSpeaking = externalIsSpeaking ?? internalSpeaking;

  const handleVoiceSelect = (voiceName: string) => {
    setSelectedVoiceName(voiceName);
    localMemory.savePreferences({ selectedVoice: voiceName });
    onVoiceChanged?.(voiceName);
  };

  const handleLanguageSelect = (langCode: string) => {
    setSelectedLang(langCode);
    localMemory.savePreferences({ selectedVoiceLang: langCode });

    const bestVoice = voiceEngine.resolveVoice(undefined, langCode);
    if (bestVoice) {
      setSelectedVoiceName(bestVoice.name);
      localMemory.savePreferences({ selectedVoice: bestVoice.name });
      onVoiceChanged?.(bestVoice.name);
    }
  };

  const handleSttLanguageSelect = (langCode: string) => {
    setSttLang(langCode);
    voiceEngine.setRecognitionLanguage(langCode);
  };

  const handleToggleContinuous = (enabled: boolean) => {
    setContinuousMode(enabled);
    voiceEngine.setContinuousMode(enabled);
  };

  const handleToggleSentenceStreaming = (enabled: boolean) => {
    setSentenceStreaming(enabled);
    localMemory.savePreferences({ sentenceStreaming: enabled });
  };

  const handleSpeedChange = (val: number) => {
    setVoiceSpeed(val);
    localMemory.savePreferences({ voiceSpeed: val });
  };

  const handlePitchChange = (val: number) => {
    setVoicePitch(val);
    localMemory.savePreferences({ voicePitch: val });
  };

  const handleResetToDefault = () => {
    const naturalVoice = voiceEngine.resolveVoice(undefined, 'en-IN') || voiceEngine.resolveVoice();
    if (naturalVoice) {
      setSelectedVoiceName(naturalVoice.name);
      setSelectedLang('all');
      setVoiceSpeed(1.0);
      setVoicePitch(1.0);
      setSttLang('en-US');
      setContinuousMode(false);
      setSentenceStreaming(true);
      localMemory.savePreferences({
        selectedVoice: naturalVoice.name,
        selectedVoiceLang: 'all',
        voiceSpeed: 1.0,
        voicePitch: 1.0,
        sttLanguage: 'en-US',
        continuousMode: false,
        sentenceStreaming: true,
      });
      voiceEngine.setRecognitionLanguage('en-US');
      onVoiceChanged?.(naturalVoice.name);
    }
  };

  const handleTestVoice = async () => {
    if (isSpeaking) {
      voiceEngine.stopSpeaking();
      setIsTesting(false);
      return;
    }
    setIsTesting(true);
    await voiceEngine.testVoice(selectedVoiceName, selectedLang);
    setIsTesting(false);
  };

  const handleReplayLast = async () => {
    await voiceEngine.replayLastResponse();
  };

  const handleStopSpeaking = () => {
    voiceEngine.stopSpeaking();
    setIsTesting(false);
  };

  const offlineInfo = currentVoiceObj
    ? voiceEngine.getVoiceOfflineStatus(currentVoiceObj)
    : { isVerifiedOffline: false, label: 'Standard Voice' };

  const sttLanguageOptions = [
    { code: 'en-US', label: 'English (United States)' },
    { code: 'en-IN', label: 'English (India)' },
    { code: 'en-GB', label: 'English (United Kingdom)' },
    { code: 'en-AU', label: 'English (Australia)' },
    { code: 'hi-IN', label: 'Hindi (India)' },
    { code: 'ta-IN', label: 'Tamil (India)' },
    { code: 'te-IN', label: 'Telugu (India)' },
    { code: 'bn-IN', label: 'Bengali (India)' },
    { code: 'mr-IN', label: 'Marathi (India)' },
    { code: 'es-ES', label: 'Spanish (Spain)' },
    { code: 'fr-FR', label: 'French (France)' },
    { code: 'de-DE', label: 'German (Germany)' },
    { code: 'ja-JP', label: 'Japanese' },
  ];

  return (
    <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 sm:p-6 space-y-5 holo-border">
      {/* Panel Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white tracking-tight">Voice Intelligence Settings</h2>
            <p className="text-xs text-slate-400">Web Speech Engine · Zero Paid Cloud AI Subscriptions</p>
          </div>
        </div>

        {/* Quick Actions (Diagnostics & Reset & Stop) */}
        <div className="flex items-center gap-2">
          {onOpenDiagnostics && (
            <button
              onClick={onOpenDiagnostics}
              className="px-2.5 py-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/60 rounded-lg transition-colors flex items-center gap-1 border border-cyan-500/40"
              title="Run Phase 3 Voice Intelligence Diagnostics"
            >
              <Activity className="w-3 h-3" />
              <span>Diagnostics</span>
            </button>
          )}

          {isSpeaking && (
            <button
              onClick={handleStopSpeaking}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
              title="Immediately cancel ongoing voice synthesis"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Stop Speaking</span>
            </button>
          )}

          <button
            onClick={handleResetToDefault}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 bg-slate-800/80 hover:bg-slate-700/80 rounded-lg transition-colors flex items-center gap-1 border border-slate-700/60"
            title="Reset voice, speed, and pitch to defaults"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>

      {/* Mic Permission Banner */}
      <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950/50 border border-slate-800 text-xs">
        <div className="flex items-center gap-2">
          <Mic className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-slate-300 font-medium">Microphone Permission Status:</span>
        </div>
        <span
          className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
            micPerm === 'granted'
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
              : micPerm === 'denied'
              ? 'bg-red-500/10 text-red-400 border-red-500/30 font-semibold'
              : micPerm === 'unsupported'
              ? 'bg-slate-800 text-slate-400 border-slate-700'
              : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
          }`}
        >
          {micPerm === 'granted'
            ? 'Granted (Hardware Active)'
            : micPerm === 'denied'
            ? 'Denied (Check Browser Settings)'
            : micPerm === 'unsupported'
            ? 'Unsupported Browser'
            : 'Prompt Needed'}
        </span>
      </div>

      {/* Phase 3 Feature Switches: Continuous Mode & Sentence Streaming */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        {/* Continuous Conversation Toggle */}
        <div className="p-3.5 rounded-xl bg-slate-950/40 border border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-200">Continuous Hands-Free</span>
              {continuousMode && (
                <span className="px-1.5 py-0.2 text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 rounded font-mono">
                  LIVE
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Auto-listen after assistant speaks</p>
          </div>
          <button
            onClick={() => handleToggleContinuous(!continuousMode)}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 relative shrink-0 ${
              continuousMode ? 'bg-emerald-500' : 'bg-slate-800'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white transition-transform ${
                continuousMode ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Sentence Streaming Toggle */}
        <div className="p-3.5 rounded-xl bg-slate-950/40 border border-slate-800 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-200">Sentence Queue TTS</span>
              <span className="px-1.5 py-0.2 text-[9px] bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 rounded font-mono">
                LOW-LATENCY
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">Speak sentences as tokens arrive</p>
          </div>
          <button
            onClick={() => handleToggleSentenceStreaming(!sentenceStreaming)}
            className={`w-11 h-6 rounded-full transition-colors p-0.5 relative shrink-0 ${
              sentenceStreaming ? 'bg-cyan-500' : 'bg-slate-800'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white transition-transform ${
                sentenceStreaming ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Grid: STT Recognition Language & TTS Language Filter */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
        {/* STT Input Language */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5 text-emerald-400" />
            <span>Speech Recognition (STT) Dialect</span>
          </label>
          <select
            value={sttLang}
            onChange={e => handleSttLanguageSelect(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-950 text-slate-100 border border-slate-700/80 rounded-lg focus:outline-none focus:border-cyan-500/80 transition-colors font-sans"
          >
            {sttLanguageOptions.map(opt => (
              <option key={opt.code} value={opt.code}>
                {opt.label} ({opt.code})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-400">
            Microphone speech recognition language model for voice dictation.
          </p>
        </div>

        {/* TTS Language Filter */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-cyan-400" />
            <span>Filter Synthesis Voices by Language</span>
          </label>
          <select
            value={selectedLang}
            onChange={e => handleLanguageSelect(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-slate-950 text-slate-100 border border-slate-700/80 rounded-lg focus:outline-none focus:border-cyan-500/80 transition-colors font-sans"
          >
            <option value="all">All Installed Languages ({voices.length} voices)</option>
            {languages.map(lang => (
              <option key={lang.code} value={lang.code}>
                {lang.label} ({lang.count} {lang.count === 1 ? 'voice' : 'voices'})
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-400">
            Indian English (<code className="text-cyan-400 font-mono">en-IN</code>) prioritized by heuristic.
          </p>
        </div>
      </div>

      {/* Voice Selection Dropdown */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
          <Volume2 className="w-3.5 h-3.5 text-purple-400" />
          <span>Synthesis Voice</span>
        </label>
        <select
          value={selectedVoiceName}
          onChange={e => handleVoiceSelect(e.target.value)}
          className="w-full px-3 py-2 text-xs bg-slate-950 text-slate-100 border border-slate-700/80 rounded-lg focus:outline-none focus:border-cyan-500/80 transition-colors font-sans"
          disabled={filteredVoices.length === 0}
        >
          {filteredVoices.map(v => {
            const isDefault = v.default ? ' [Default]' : '';
            const offlineTag = v.localService ? ' (Offline Verified)' : '';
            return (
              <option key={v.name} value={v.name}>
                {v.name} ({v.lang}){isDefault}{offlineTag}
              </option>
            );
          })}
        </select>

        {currentVoiceObj && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
            <span className="text-cyan-400 font-medium">
              {currentVoiceObj.name}
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-400 font-mono">{currentVoiceObj.lang}</span>
            <span className="text-slate-500">·</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                offlineInfo.isVerifiedOffline
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {offlineInfo.label}
            </span>
          </div>
        )}
      </div>

      {/* Speed & Pitch Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/60">
        {/* Speed / Rate Slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-medium">Speaking Rate (Speed)</span>
            <span className="font-mono text-cyan-400 font-semibold">{voiceSpeed.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.5"
            max="2.0"
            step="0.05"
            value={voiceSpeed}
            onChange={e => handleSpeedChange(parseFloat(e.target.value))}
            className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-400">
            <span>0.5x Slow</span>
            <span>1.0x Normal</span>
            <span>2.0x Fast</span>
          </div>
        </div>

        {/* Pitch Slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-medium">Voice Pitch</span>
            <span className="font-mono text-cyan-400 font-semibold">{voicePitch.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0.5"
            max="1.5"
            step="0.05"
            value={voicePitch}
            onChange={e => handlePitchChange(parseFloat(e.target.value))}
            className="w-full accent-cyan-400 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-400">
            <span>0.5x Deep</span>
            <span>1.0x Balanced</span>
            <span>1.5x High</span>
          </div>
        </div>
      </div>

      {/* Action Bar: Test Voice + Replay + Stop */}
      <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span>Settings persist automatically in local device storage.</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Replay Last Response */}
          {voiceEngine.getLastSpokenText() && (
            <button
              onClick={handleReplayLast}
              disabled={isSpeaking}
              className="px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5"
              title="Replay the last response spoken by the assistant"
            >
              <Repeat className="w-3.5 h-3.5 text-cyan-400" />
              <span>Replay Last</span>
            </button>
          )}

          {isSpeaking && (
            <button
              onClick={handleStopSpeaking}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors flex items-center gap-1.5"
            >
              <VolumeX className="w-3.5 h-3.5 text-red-400" />
              <span>Stop</span>
            </button>
          )}

          <button
            onClick={handleTestVoice}
            disabled={isTesting || voices.length === 0}
            className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
          >
            {isTesting ? (
              <Radio className="w-3.5 h-3.5 animate-pulse text-slate-950" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-slate-950" />
            )}
            <span>{isTesting ? 'Speaking...' : 'Test Voice'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
