/**
 * Voice Engine Module — Phase 3: Advanced Voice Intelligence
 * Browser-native local speech recognition (STT) & speech synthesis (TTS).
 * 
 * Key Phase 3 Features:
 * - Hands-free Continuous Conversation Mode with auto-rearm listening
 * - Instant Interruption Handling: cancels TTS & aborts LLM generation immediately on user voice or manual stop
 * - Low-latency Sentence-by-Sentence Streaming Synthesis from local AI tokens
 * - STT Language configuration with full support for Indian English (en-IN), Hindi (hi-IN), etc.
 * - Honest Microphone Permission tracking ('granted' | 'denied' | 'prompt' | 'unsupported')
 * - Audio visualizer frequency analyzer via Web Audio API
 * - Replay last assistant response control
 * - Instant cutoff upon emergency stop
 * - Zero external API keys or paid cloud speech services
 */

import { AssistantState, MicPermissionState } from '../../types';
import { safetyManager } from '../safetyManager';
import { localMemory } from '../localMemory';
import { activityLogger } from '../activityLogger';

// Window speech recognition typings
interface IWindowSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
}

interface SpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: {
        transcript: string;
        confidence: number;
      };
    };
  };
}

export interface VoiceLanguageOption {
  code: string;
  label: string;
  count: number;
}

export interface VoicePlaybackOptions {
  voiceName?: string;
  preferredLang?: string;
  rate?: number;
  pitch?: number;
}

class VoiceEngine {
  private isListening: boolean = false;
  private isSpeaking: boolean = false;
  private wasInterrupted: boolean = false;
  private recognition: IWindowSpeechRecognition | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private micStream: MediaStream | null = null;
  private audioDataArray: Uint8Array<ArrayBuffer> | null = null;
  private cachedVoices: SpeechSynthesisVoice[] = [];
  private micPermissionState: MicPermissionState = 'prompt';

  // Sentence-by-sentence queue for streaming low latency TTS
  private sentenceQueue: string[] = [];
  private isProcessingQueue: boolean = false;
  private streamSentenceBuffer: string = '';
  private lastSpokenText: string = '';
  private activeUtterance: SpeechSynthesisUtterance | null = null;

  // Continuous conversation timer
  private autoRearmTimer: ReturnType<typeof setTimeout> | null = null;

  // Listeners
  private onTranscriptListeners: Array<(text: string, isFinal: boolean) => void> = [];
  private onStateChangeListeners: Array<(state: AssistantState) => void> = [];
  private onVoicesChangedListeners: Array<(voices: SpeechSynthesisVoice[]) => void> = [];
  private onInterruptedListeners: Array<(reason: string) => void> = [];
  private onMicPermissionListeners: Array<(perm: MicPermissionState) => void> = [];

  constructor() {
    this.initRecognition();
    this.initVoices();
    this.checkMicPermission();

    // Safety manager listener to cut voice immediately if emergency stop triggers
    safetyManager.subscribe(emergencyState => {
      if (emergencyState.isTriggered) {
        this.clearSentenceQueue();
        this.stopSpeaking();
        this.stopListening();
        this.notifyStateChange('emergency_stopped');
      }
    });
  }

  // ==========================================
  // PERMISSIONS & CAPABILITIES
  // ==========================================

  public async checkMicPermission(): Promise<MicPermissionState> {
    if (typeof window === 'undefined' || !navigator.mediaDevices) {
      this.micPermissionState = 'unsupported';
      this.notifyMicPermission('unsupported');
      return 'unsupported';
    }

    try {
      if (navigator.permissions && navigator.permissions.query) {
        const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        const mapState = (state: string): MicPermissionState => {
          if (state === 'granted') return 'granted';
          if (state === 'denied') return 'denied';
          return 'prompt';
        };
        this.micPermissionState = mapState(result.state);
        result.onchange = () => {
          this.micPermissionState = mapState(result.state);
          this.notifyMicPermission(this.micPermissionState);
        };
        this.notifyMicPermission(this.micPermissionState);
        return this.micPermissionState;
      }
    } catch {
      // Permissions query for microphone not supported in all browsers
    }

    return this.micPermissionState;
  }

  public getMicPermissionState(): MicPermissionState {
    return this.micPermissionState;
  }

  public subscribeMicPermission(listener: (perm: MicPermissionState) => void): () => void {
    this.onMicPermissionListeners.push(listener);
    listener(this.micPermissionState);
    return () => {
      this.onMicPermissionListeners = this.onMicPermissionListeners.filter(l => l !== listener);
    };
  }

  private notifyMicPermission(perm: MicPermissionState) {
    this.onMicPermissionListeners.forEach(l => l(perm));
  }

  // ==========================================
  // VOICE SYNTHESIS (TTS) SUBSYSTEM
  // ==========================================

  private initVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const populateVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        this.cachedVoices = voices;
        this.notifyVoicesChanged(voices);
      }
    };

    populateVoices();

    window.speechSynthesis.onvoiceschanged = () => {
      populateVoices();
    };

    const retryIntervals = [150, 400, 1000, 2500];
    retryIntervals.forEach(delay => {
      setTimeout(() => {
        if (this.cachedVoices.length === 0) {
          populateVoices();
        }
      }, delay);
    });
  }

  public subscribeVoices(listener: (voices: SpeechSynthesisVoice[]) => void): () => void {
    this.onVoicesChangedListeners.push(listener);
    if (this.cachedVoices.length > 0) {
      listener(this.cachedVoices);
    }
    return () => {
      this.onVoicesChangedListeners = this.onVoicesChangedListeners.filter(l => l !== listener);
    };
  }

  private notifyVoicesChanged(voices: SpeechSynthesisVoice[]) {
    this.onVoicesChangedListeners.forEach(l => l(voices));
  }

  public getAvailableVoices(): SpeechSynthesisVoice[] {
    if (this.cachedVoices.length > 0) {
      return this.cachedVoices;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const v = window.speechSynthesis.getVoices();
      if (v.length > 0) {
        this.cachedVoices = v;
      }
      return v;
    }
    return [];
  }

  public getAvailableLanguages(): VoiceLanguageOption[] {
    const voices = this.getAvailableVoices();
    const map = new Map<string, number>();

    voices.forEach(voice => {
      const lang = voice.lang || 'unknown';
      map.set(lang, (map.get(lang) || 0) + 1);
    });

    const list: VoiceLanguageOption[] = [];
    map.forEach((count, code) => {
      list.push({
        code,
        label: this.formatLanguageLabel(code),
        count,
      });
    });

    list.sort((a, b) => {
      if (a.code.toLowerCase() === 'en-in') return -1;
      if (b.code.toLowerCase() === 'en-in') return 1;
      if (a.code.startsWith('en-') && !b.code.startsWith('en-')) return -1;
      if (!a.code.startsWith('en-') && b.code.startsWith('en-')) return 1;
      return a.label.localeCompare(b.label);
    });

    return list;
  }

  public formatLanguageLabel(code: string): string {
    const c = code.replace('_', '-').toLowerCase();
    if (c === 'en-in') return 'English (India)';
    if (c === 'en-us') return 'English (United States)';
    if (c === 'en-gb') return 'English (United Kingdom)';
    if (c === 'en-au') return 'English (Australia)';
    if (c === 'en-ca') return 'English (Canada)';
    if (c === 'en-nz') return 'English (New Zealand)';
    if (c === 'en-za') return 'English (South Africa)';
    if (c === 'hi-in') return 'Hindi (India)';
    if (c === 'ta-in') return 'Tamil (India)';
    if (c === 'te-in') return 'Telugu (India)';
    if (c === 'bn-in') return 'Bengali (India)';
    if (c === 'mr-in') return 'Marathi (India)';
    if (c === 'gu-in') return 'Gujarati (India)';
    if (c === 'kn-in') return 'Kannada (India)';
    if (c === 'ml-in') return 'Malayalam (India)';
    if (c === 'pa-in') return 'Punjabi (India)';
    if (c === 'ur-in' || c === 'ur-pk') return 'Urdu';
    if (c === 'es-es') return 'Spanish (Spain)';
    if (c === 'es-mx') return 'Spanish (Mexico)';
    if (c === 'fr-fr') return 'French (France)';
    if (c === 'fr-ca') return 'French (Canada)';
    if (c === 'de-de') return 'German (Germany)';
    if (c === 'it-it') return 'Italian (Italy)';
    if (c === 'ja-jp') return 'Japanese';
    if (c === 'ko-kr') return 'Korean';
    if (c === 'zh-cn') return 'Chinese (Simplified)';
    if (c === 'zh-tw') return 'Chinese (Traditional)';
    if (c === 'pt-br') return 'Portuguese (Brazil)';
    if (c === 'ru-ru') return 'Russian';

    try {
      if (typeof Intl !== 'undefined' && Intl.DisplayNames) {
        const dn = new Intl.DisplayNames(['en'], { type: 'language' });
        const name = dn.of(code);
        if (name) return `${name} (${code})`;
      }
    } catch {
      // ignore
    }
    return code;
  }

  public scoreVoice(voice: SpeechSynthesisVoice, targetLang?: string): number {
    let score = 0;
    const nameLower = voice.name.toLowerCase();
    const langLower = voice.lang.toLowerCase().replace('_', '-');

    if (targetLang && targetLang !== 'all') {
      const t = targetLang.toLowerCase().replace('_', '-');
      if (langLower === t) {
        score += 80;
      } else if (langLower.startsWith(t.split('-')[0])) {
        score += 30;
      }
    } else {
      if (langLower.startsWith('en-')) {
        score += 40;
      }
      if (langLower === 'en-in') {
        score += 25;
      }
    }

    const naturalKeywords = [
      'natural',
      'neural',
      'online',
      'enhanced',
      'premium',
      'wavenet',
      'google',
      'siri',
      'microsoft',
    ];
    for (const kw of naturalKeywords) {
      if (nameLower.includes(kw)) {
        score += 25;
        break;
      }
    }

    const naturalNames = [
      'neerja',
      'prabhat',
      'rishi',
      'heera',
      'samantha',
      'karen',
      'daniel',
      'serena',
      'arthur',
      'guy',
      'aria',
      'jenny',
      'zira',
    ];
    for (const n of naturalNames) {
      if (nameLower.includes(n)) {
        score += 20;
        break;
      }
    }

    if (voice.default) {
      score += 15;
    }

    if (nameLower.includes('compact') || nameLower.includes('espeak')) {
      score -= 30;
    }

    return score;
  }

  public resolveVoice(voiceNameOrUri?: string, preferredLang?: string): SpeechSynthesisVoice | null {
    const voices = this.getAvailableVoices();
    if (voices.length === 0) return null;

    if (voiceNameOrUri) {
      const found = voices.find(
        v => v.name === voiceNameOrUri || v.voiceURI === voiceNameOrUri
      );
      if (found) return found;
    }

    const sorted = [...voices].sort((a, b) => {
      return this.scoreVoice(b, preferredLang) - this.scoreVoice(a, preferredLang);
    });

    return sorted[0] || voices[0] || null;
  }

  public getVoiceOfflineStatus(voice: SpeechSynthesisVoice): { isVerifiedOffline: boolean; label: string } {
    if (voice.localService === true) {
      return { isVerifiedOffline: true, label: 'Device Native (Verified Offline)' };
    }
    if (voice.localService === false) {
      return { isVerifiedOffline: false, label: 'Network Synthesized' };
    }
    return { isVerifiedOffline: false, label: 'System Voice' };
  }

  // ==========================================
  // SENTENCE STREAMING & QUEUE (PHASE 3)
  // ==========================================

  /**
   * Buffers streaming tokens from Ollama and queues sentences for progressive vocal playback.
   * Delivers ultra-low latency response without waiting for entire response completion.
   */
  public feedStreamToken(token: string, isLastToken: boolean = false): void {
    if (this.wasInterrupted || safetyManager.getEmergencyState().isTriggered) return;

    this.streamSentenceBuffer += token;

    // Check for sentence boundary (dot, exclamation, question mark, or double newline)
    const sentenceDelimiterRegex = /([.!?]+[\s\n]+|[\n]{2,})/g;
    let match: RegExpExecArray | null;

    while ((match = sentenceDelimiterRegex.exec(this.streamSentenceBuffer)) !== null) {
      const endIndex = match.index + match[0].length;
      const sentence = this.streamSentenceBuffer.slice(0, endIndex).trim();
      
      // Clean up buffer
      this.streamSentenceBuffer = this.streamSentenceBuffer.slice(endIndex);
      sentenceDelimiterRegex.lastIndex = 0;

      if (sentence.length > 0) {
        this.queueSentence(sentence);
      }
    }

    if (isLastToken) {
      const remaining = this.streamSentenceBuffer.trim();
      if (remaining.length > 0) {
        this.queueSentence(remaining);
      }
      this.streamSentenceBuffer = '';
    }
  }

  /**
   * Adds a sentence to the playback queue and kicks off queue processing if not active.
   */
  public queueSentence(sentence: string, options?: VoicePlaybackOptions): void {
    if (safetyManager.getEmergencyState().isTriggered || this.wasInterrupted) return;
    const clean = sentence.trim();
    if (!clean) return;

    this.sentenceQueue.push(clean);
    this.lastSpokenText = (this.lastSpokenText ? this.lastSpokenText + ' ' : '') + clean;

    if (!this.isProcessingQueue) {
      this.processNextQueuedSentence(options);
    }
  }

  private processNextQueuedSentence(options?: VoicePlaybackOptions): void {
    if (this.sentenceQueue.length === 0) {
      this.isProcessingQueue = false;
      this.isSpeaking = false;
      this.activeUtterance = null;
      if (!this.isListening && !safetyManager.getEmergencyState().isTriggered && !this.wasInterrupted) {
        this.notifyStateChange('idle');
        this.handleContinuousAutoRearm();
      }
      return;
    }

    if (this.wasInterrupted || safetyManager.getEmergencyState().isTriggered || !this.isSynthesisSupported()) {
      this.clearSentenceQueue();
      return;
    }

    this.isProcessingQueue = true;
    const sentence = this.sentenceQueue.shift()!;
    const prefs = localMemory.getPreferences();
    const targetVoiceName = options?.voiceName || prefs.selectedVoice;
    const targetLang = options?.preferredLang || prefs.selectedVoiceLang || 'all';
    const resolvedVoice = this.resolveVoice(targetVoiceName, targetLang);

    const utterance = new SpeechSynthesisUtterance(sentence);
    const rate = options?.rate ?? prefs.voiceSpeed ?? 1.0;
    const pitch = options?.pitch ?? prefs.voicePitch ?? 1.0;

    utterance.rate = Math.max(0.5, Math.min(2.0, rate));
    utterance.pitch = Math.max(0.5, Math.min(1.5, pitch));

    if (resolvedVoice) {
      utterance.voice = resolvedVoice;
      utterance.lang = resolvedVoice.lang || 'en-US';
    }

    this.activeUtterance = utterance;

    utterance.onstart = () => {
      this.isSpeaking = true;
      this.notifyStateChange('speaking');
    };

    utterance.onend = () => {
      this.activeUtterance = null;
      // Advance to next queued sentence
      this.processNextQueuedSentence(options);
    };

    utterance.onerror = () => {
      this.activeUtterance = null;
      // Skip failed sentence and continue
      this.processNextQueuedSentence(options);
    };

    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      this.isProcessingQueue = false;
      this.isSpeaking = false;
    }
  }

  public clearSentenceQueue(): void {
    this.sentenceQueue = [];
    this.streamSentenceBuffer = '';
    this.isProcessingQueue = false;
    this.activeUtterance = null;
  }

  public getSentenceQueueLength(): number {
    return this.sentenceQueue.length;
  }

  /**
   * Speaks entire text directly.
   * Cancels prior speech first, splits into sentences or speaks directly.
   */
  public speak(text: string, options?: VoicePlaybackOptions): Promise<void> {
    return new Promise(resolve => {
      if (safetyManager.getEmergencyState().isTriggered || !this.isSynthesisSupported()) {
        resolve();
        return;
      }

      this.stopSpeaking();
      this.wasInterrupted = false;

      const cleanText = text.trim();
      if (!cleanText) {
        resolve();
        return;
      }

      this.lastSpokenText = cleanText;

      const prefs = localMemory.getPreferences();
      // If sentenceStreaming preference is enabled and text has multiple sentences, queue them
      if (prefs.sentenceStreaming && cleanText.length > 100) {
        const sentences = cleanText.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g);
        if (sentences && sentences.length > 1) {
          sentences.forEach(s => this.queueSentence(s.trim(), options));
          resolve();
          return;
        }
      }

      const targetVoiceName = options?.voiceName || prefs.selectedVoice;
      const targetLang = options?.preferredLang || prefs.selectedVoiceLang || 'all';
      const resolvedVoice = this.resolveVoice(targetVoiceName, targetLang);

      const utterance = new SpeechSynthesisUtterance(cleanText);
      const rate = options?.rate ?? prefs.voiceSpeed ?? 1.0;
      const pitch = options?.pitch ?? prefs.voicePitch ?? 1.0;

      utterance.rate = Math.max(0.5, Math.min(2.0, rate));
      utterance.pitch = Math.max(0.5, Math.min(1.5, pitch));

      if (resolvedVoice) {
        utterance.voice = resolvedVoice;
        utterance.lang = resolvedVoice.lang || 'en-US';
      }

      this.activeUtterance = utterance;

      utterance.onstart = () => {
        this.isSpeaking = true;
        this.notifyStateChange('speaking');
      };

      utterance.onend = () => {
        this.isSpeaking = false;
        this.activeUtterance = null;
        if (!this.isListening && !safetyManager.getEmergencyState().isTriggered && !this.wasInterrupted) {
          this.notifyStateChange('idle');
          this.handleContinuousAutoRearm();
        }
        resolve();
      };

      utterance.onerror = () => {
        this.isSpeaking = false;
        this.activeUtterance = null;
        if (!this.isListening && !safetyManager.getEmergencyState().isTriggered) {
          this.notifyStateChange('idle');
        }
        resolve();
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  // ==========================================
  // INTERRUPTION & EMERGENCY STOP (PHASE 3)
  // ==========================================

  /**
   * Real-time Interruption: Stops speech synthesis instantly, purges sentence queues,
   * sets state to 'interrupted', and signals callers to cancel in-flight model generation.
   */
  public interruptSpeech(reason: string = 'User interrupted speech'): void {
    if (this.autoRearmTimer) {
      clearTimeout(this.autoRearmTimer);
      this.autoRearmTimer = null;
    }

    this.clearSentenceQueue();

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    this.isSpeaking = false;
    this.wasInterrupted = true;
    this.activeUtterance = null;

    this.notifyStateChange('interrupted');
    this.onInterruptedListeners.forEach(cb => cb(reason));
    activityLogger.log('safety_block', 'Voice Speech Interrupted', reason, 'warning');
  }

  public subscribeInterrupted(listener: (reason: string) => void): () => void {
    this.onInterruptedListeners.push(listener);
    return () => {
      this.onInterruptedListeners = this.onInterruptedListeners.filter(l => l !== listener);
    };
  }

  public isInterrupted(): boolean {
    return this.wasInterrupted;
  }

  /**
   * Resumes conversation after interruption: resets interrupted flag,
   * switches state back to idle, and optionally re-arms listening.
   */
  public async resumeVoiceConversation(): Promise<void> {
    this.wasInterrupted = false;
    this.notifyStateChange('idle');
    const prefs = localMemory.getPreferences();
    if (prefs.continuousMode) {
      await this.startListening();
    }
  }

  public stopSpeaking(): void {
    if (this.autoRearmTimer) {
      clearTimeout(this.autoRearmTimer);
      this.autoRearmTimer = null;
    }
    this.clearSentenceQueue();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.isSpeaking = false;
    this.activeUtterance = null;
    if (!this.isListening && !safetyManager.getEmergencyState().isTriggered && !this.wasInterrupted) {
      this.notifyStateChange('idle');
    }
  }

  public isSpeakingNow(): boolean {
    return this.isSpeaking;
  }

  public isSynthesisSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  public async testVoice(voiceName?: string, lang?: string): Promise<void> {
    const resolved = this.resolveVoice(voiceName, lang);
    const voiceDisplayName = resolved ? resolved.name : 'System Voice';
    const langLabel = resolved ? this.formatLanguageLabel(resolved.lang) : 'English';
    const sampleText = `NEXUS AI voice synthesis verified. Speaking with ${voiceDisplayName} in ${langLabel}.`;
    await this.speak(sampleText, { voiceName, preferredLang: lang });
  }

  /**
   * Replays the last vocalized response
   */
  public async replayLastResponse(): Promise<void> {
    if (this.lastSpokenText) {
      await this.speak(this.lastSpokenText);
    }
  }

  public getLastSpokenText(): string {
    return this.lastSpokenText;
  }

  // ==========================================
  // CONTINUOUS CONVERSATION AUTO-REARM (PHASE 3)
  // ==========================================

  private handleContinuousAutoRearm(): void {
    const prefs = localMemory.getPreferences();
    if (!prefs.continuousMode || !prefs.autoListenAfterSpeech) return;
    if (this.isListening || this.wasInterrupted || safetyManager.getEmergencyState().isTriggered) return;

    if (this.autoRearmTimer) {
      clearTimeout(this.autoRearmTimer);
    }

    // Auto-rearm microphone after a brief pause so user can reply hands-free
    this.autoRearmTimer = setTimeout(async () => {
      this.autoRearmTimer = null;
      if (!this.isSpeaking && !this.isListening && !this.wasInterrupted && !safetyManager.getEmergencyState().isTriggered) {
        await this.startListening();
      }
    }, 750);
  }

  public isContinuousMode(): boolean {
    return localMemory.getPreferences().continuousMode;
  }

  public setContinuousMode(enabled: boolean): void {
    localMemory.savePreferences({ continuousMode: enabled });
  }

  // ==========================================
  // SPEECH RECOGNITION (STT) SUBSYSTEM
  // ==========================================

  private initRecognition() {
    if (typeof window === 'undefined') return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      try {
        this.recognition = new SpeechRecognition();
        if (this.recognition) {
          const prefs = localMemory.getPreferences();
          this.recognition.continuous = true;
          this.recognition.interimResults = true;
          this.recognition.lang = prefs.sttLanguage || 'en-US';

          // Voice-triggered interruption check:
          // If the user starts speaking while assistant is speaking, interrupt immediately!
          this.recognition.onspeechstart = () => {
            if (this.isSpeaking) {
              this.interruptSpeech('User spoke during voice playback (hands-free interruption)');
            }
          };

          this.recognition.onresult = (event: SpeechRecognitionEvent) => {
            // Also catch interim tokens as interruption trigger
            if (this.isSpeaking) {
              this.interruptSpeech('User speech detected during assistant playback');
            }

            let interimTranscript = '';
            let finalTranscript = '';

            for (let i = 0; i < event.results.length; ++i) {
              const res = event.results[i];
              if (res.isFinal) {
                finalTranscript += res[0].transcript;
              } else {
                interimTranscript += res[0].transcript;
              }
            }

            if (finalTranscript.trim()) {
              this.notifyTranscript(finalTranscript.trim(), true);
            } else if (interimTranscript.trim()) {
              this.notifyTranscript(interimTranscript.trim(), false);
            }
          };

          this.recognition.onerror = (e: { error: string }) => {
            if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
              this.micPermissionState = 'denied';
              this.notifyMicPermission('denied');
            }
            if (e.error !== 'no-speech') {
              this.isListening = false;
              this.notifyStateChange('idle');
            }
          };

          this.recognition.onend = () => {
            // If continuous mode is on and we didn't deliberately stop or interrupt, restart
            const prefsNow = localMemory.getPreferences();
            if (this.isListening && !this.wasInterrupted && !safetyManager.getEmergencyState().isTriggered) {
              try {
                this.recognition?.start();
              } catch {
                if (!prefsNow.continuousMode) {
                  this.isListening = false;
                  this.notifyStateChange('idle');
                }
              }
            } else {
              this.isListening = false;
              if (!this.isSpeaking && !this.wasInterrupted) {
                this.notifyStateChange('idle');
              }
            }
          };
        }
      } catch (err) {
        console.warn('Speech recognition initialization note:', err);
      }
    } else {
      this.micPermissionState = 'unsupported';
    }
  }

  public setRecognitionLanguage(lang: string): void {
    localMemory.savePreferences({ sttLanguage: lang });
    if (this.recognition) {
      this.recognition.lang = lang;
    }
  }

  public getRecognitionLanguage(): string {
    return localMemory.getPreferences().sttLanguage || 'en-US';
  }

  public subscribeTranscript(listener: (text: string, isFinal: boolean) => void): () => void {
    this.onTranscriptListeners.push(listener);
    return () => {
      this.onTranscriptListeners = this.onTranscriptListeners.filter(l => l !== listener);
    };
  }

  public subscribeState(listener: (state: AssistantState) => void): () => void {
    this.onStateChangeListeners.push(listener);
    return () => {
      this.onStateChangeListeners = this.onStateChangeListeners.filter(l => l !== listener);
    };
  }

  private notifyTranscript(text: string, isFinal: boolean) {
    this.onTranscriptListeners.forEach(l => l(text, isFinal));
  }

  private notifyStateChange(state: AssistantState) {
    this.onStateChangeListeners.forEach(l => l(state));
  }

  public isSpeechSupported(): boolean {
    if (typeof window === 'undefined') return false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }

  public async startListening(): Promise<boolean> {
    if (safetyManager.getEmergencyState().isTriggered) {
      return false;
    }

    // Clear previous interruption flag
    this.wasInterrupted = false;

    // If currently speaking, stop it so mic doesn't pick up echo
    if (this.isSpeaking) {
      this.stopSpeaking();
    }

    try {
      if (!this.audioContext && typeof AudioContext !== 'undefined') {
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.audioContext = new AudioContextClass();
      }

      if (this.audioContext && navigator.mediaDevices?.getUserMedia) {
        if (this.audioContext.state === 'suspended') {
          await this.audioContext.resume();
        }
        this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        this.micPermissionState = 'granted';
        this.notifyMicPermission('granted');

        const source = this.audioContext.createMediaStreamSource(this.micStream);
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 64;
        source.connect(this.analyser);
        const bufferLength = this.analyser.frequencyBinCount;
        this.audioDataArray = new Uint8Array(bufferLength);
      }

      if (this.recognition) {
        const prefs = localMemory.getPreferences();
        this.recognition.lang = prefs.sttLanguage || 'en-US';
        try {
          this.recognition.start();
        } catch {
          // May already be active
        }
        this.isListening = true;
        this.notifyStateChange('listening');
        return true;
      } else {
        // Fallback: Web Speech STT not supported on this browser
        this.micPermissionState = 'unsupported';
        this.notifyMicPermission('unsupported');
        return false;
      }
    } catch (err: unknown) {
      const errorObj = err as { name?: string };
      if (errorObj?.name === 'NotAllowedError' || errorObj?.name === 'PermissionDeniedError') {
        this.micPermissionState = 'denied';
        this.notifyMicPermission('denied');
      }
      this.isListening = false;
      this.notifyStateChange('idle');
      return false;
    }
  }

  public stopListening(): void {
    if (this.autoRearmTimer) {
      clearTimeout(this.autoRearmTimer);
      this.autoRearmTimer = null;
    }
    this.isListening = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach(t => t.stop());
      this.micStream = null;
    }
    if (!this.isSpeaking && !this.wasInterrupted && !safetyManager.getEmergencyState().isTriggered) {
      this.notifyStateChange('idle');
    }
  }

  public getAudioFrequencyData(): Uint8Array | null {
    if (this.analyser && this.audioDataArray && this.isListening) {
      this.analyser.getByteFrequencyData(this.audioDataArray);
      return this.audioDataArray;
    }
    return null;
  }
}

export const voiceEngine = new VoiceEngine();
