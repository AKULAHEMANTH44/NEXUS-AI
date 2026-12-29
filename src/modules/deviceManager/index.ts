/**
 * Device Manager Module
 * Manages cross-platform compatibility, hardware acceleration detection,
 * and browser/device permission gating.
 */

import {
  DevicePermissions,
  HardwareProfile,
  HardwareTier,
  LocalModelInfo,
  ModelRecommendation,
  PlatformSpec,
} from '../../types';

export const PLATFORM_SPECS: PlatformSpec[] = [
  {
    id: 'windows',
    name: 'Windows 10 / 11 (x64 / ARM64)',
    iconName: 'Laptop',
    status: 'supported_browser',
    localEngineSupport: 'Ollama, Llama.cpp, DirectML, WebLLM (DirectX 12 / Vulkan)',
    hardwareAcceleration: 'DirectML / NVIDIA CUDA / Intel oneAPI / WebGPU',
    screenAccess: 'Native Desktop Companion + Browser getDisplayMedia API',
    ipcBridgeProtocol: 'Local WebSocket / Named Pipes (Phase 2 Native Daemon)',
    installGuide: [
      'Phase 1: Run directly in modern Chromium / Edge / Firefox.',
      'Local Models: Install Ollama (ollama.com) -> run "ollama run llama3".',
      'Phase 2 Native: Install NEXUS.exe (Tauri/Rust companion) for global hotkeys and desktop control.',
    ],
  },
  {
    id: 'macos',
    name: 'macOS (Apple Silicon & Intel)',
    iconName: 'Apple',
    status: 'supported_browser',
    localEngineSupport: 'Ollama, MLX, Metal Acceleration, WebLLM',
    hardwareAcceleration: 'Apple Metal 3 / Unified Memory Architecture / WebGPU',
    screenAccess: 'ScreenCaptureKit (Phase 2) + Browser getDisplayMedia with System Consent',
    ipcBridgeProtocol: 'Unix Domain Sockets / Local HTTP daemon (Phase 2)',
    installGuide: [
      'Phase 1: Zero install, operates offline in Safari / Chrome / Brave.',
      'Local Models: "brew install ollama" -> "ollama run mistral".',
      'Phase 2 Native: NEXUS.dmg companion for macOS Accessibility & Notification center.',
    ],
  },
  {
    id: 'linux',
    name: 'Linux (Ubuntu, Fedora, Arch, Debian)',
    iconName: 'Terminal',
    status: 'supported_browser',
    localEngineSupport: 'Ollama, llama.cpp, vLLM, ROCm / Vulkan',
    hardwareAcceleration: 'NVIDIA CUDA / AMD ROCm / Vulkan compute',
    screenAccess: 'Wayland Portal / X11 PipeWire screen sharing',
    ipcBridgeProtocol: 'DBus / Local IPC socket / Port 9876',
    installGuide: [
      'Phase 1: Fully open-source browser interface, privacy-hardened.',
      'Local Models: "curl -fsSL https://ollama.com/install.sh | sh".',
      'Phase 2 Native: AppImage & Flatpak with systemd user unit.',
    ],
  },
  {
    id: 'android',
    name: 'Android Phones & Tablets (Android 12+)',
    iconName: 'Smartphone',
    status: 'mobile_web_ready',
    localEngineSupport: 'Termux + Ollama, MLC-LLM, WebLLM (Adreno / Mali GPU)',
    hardwareAcceleration: 'Vulkan Mobile / Qualcomm NPU / WebGPU',
    screenAccess: 'Android MediaProjection API (Native Companion) or browser screen share',
    ipcBridgeProtocol: 'Android Local Socket / Foreground Service',
    installGuide: [
      'Phase 1: Progressive Web App (PWA) with offline caching and touch UI.',
      'Microphone: Native Web Speech API speech-to-text.',
      'Phase 2: Android APK companion with quick settings tile.',
    ],
  },
  {
    id: 'ios',
    name: 'iPhones & iPads (iOS / iPadOS 16+)',
    iconName: 'Tablet',
    status: 'mobile_web_ready',
    localEngineSupport: 'WebLLM (Safari WebGPU), Network Local Ollama node',
    hardwareAcceleration: 'Apple A-Series / M-Series GPU via WebGPU',
    screenAccess: 'iOS ReplayKit / Safari window capture dialog',
    ipcBridgeProtocol: 'Local Network Bonjour / App Group IPC',
    installGuide: [
      'Phase 1: "Add to Home Screen" in Safari for full-screen offline experience.',
      'Local AI: Pairs with local Mac/PC Ollama instance over private Wi-Fi.',
      'Voice: Safari Web Speech synthesis and high-accuracy dictation.',
    ],
  },
];

interface CuratedModelCatalogEntry {
  tag: string;
  name: string;
  parameterSize: string;
  estimatedDownloadGB: number;
  estimatedRamGB: number;
  supportsVision: boolean;
  supportsTools: boolean;
  roleSummary: string;
}

const CURATED_LOCAL_CATALOG: CuratedModelCatalogEntry[] = [
  {
    tag: 'qwen2.5:0.5b',
    name: 'Qwen 2.5 (0.5B)',
    parameterSize: '0.5B',
    estimatedDownloadGB: 0.4,
    estimatedRamGB: 0.8,
    supportsVision: false,
    supportsTools: false,
    roleSummary: 'Ultra-lightweight CPU model for fast chat and low-RAM devices.',
  },
  {
    tag: 'llama3.2:1b',
    name: 'Llama 3.2 (1B)',
    parameterSize: '1.3B',
    estimatedDownloadGB: 1.3,
    estimatedRamGB: 1.8,
    supportsVision: false,
    supportsTools: true,
    roleSummary: 'Fast CPU-friendly assistant for general conversation and summarization.',
  },
  {
    tag: 'llama3.2:3b',
    name: 'Llama 3.2 (3B)',
    parameterSize: '3.2B',
    estimatedDownloadGB: 2.0,
    estimatedRamGB: 3.5,
    supportsVision: false,
    supportsTools: true,
    roleSummary: 'Balanced text-only model for reasoning, planning, and general tasks.',
  },
  {
    tag: 'qwen2.5-coder:3b',
    name: 'Qwen 2.5 Coder (3B)',
    parameterSize: '3.1B',
    estimatedDownloadGB: 1.9,
    estimatedRamGB: 3.4,
    supportsVision: false,
    supportsTools: false,
    roleSummary: 'Specialized local coding and TypeScript/Python debugging assistant.',
  },
  {
    tag: 'phi3:mini',
    name: 'Phi-3 Mini (3.8B)',
    parameterSize: '3.8B',
    estimatedDownloadGB: 2.2,
    estimatedRamGB: 4.2,
    supportsVision: false,
    supportsTools: false,
    roleSummary: 'High reasoning density for structured task decomposition and logic.',
  },
  {
    tag: 'moondream:latest',
    name: 'Moondream 2 (1.8B Vision)',
    parameterSize: '1.8B',
    estimatedDownloadGB: 1.7,
    estimatedRamGB: 2.6,
    supportsVision: true,
    supportsTools: false,
    roleSummary: 'Lightweight CPU-capable local vision model for screenshot understanding.',
  },
  {
    tag: 'mistral:latest',
    name: 'Mistral (7B)',
    parameterSize: '7.2B',
    estimatedDownloadGB: 4.1,
    estimatedRamGB: 8.0,
    supportsVision: false,
    supportsTools: true,
    roleSummary: 'Full 7B local reasoning & multi-turn text model (8GB+ RAM / GPU ideal).',
  },
  {
    tag: 'llama3.2-vision:11b',
    name: 'Llama 3.2 Vision (11B)',
    parameterSize: '11B',
    estimatedDownloadGB: 7.9,
    estimatedRamGB: 11.5,
    supportsVision: true,
    supportsTools: false,
    roleSummary: 'High-accuracy local multimodal vision model (GPU / 16GB+ RAM required).',
  },
];

class DeviceManager {
  private permissions: DevicePermissions = {
    microphone: 'prompt',
    screenCapture: 'prompt',
    localStorage: 'granted',
    notifications: 'prompt',
    desktopBridge: 'disconnected',
  };

  private listeners: Array<(perms: DevicePermissions) => void> = [];

  constructor() {
    this.probeInitialPermissions();
  }

  private async probeInitialPermissions() {
    if (typeof navigator !== 'undefined' && 'permissions' in navigator) {
      try {
        // Query mic permission
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const micStatus = await navigator.permissions.query({ name: 'microphone' as any });
        this.permissions.microphone = micStatus.state as 'prompt' | 'granted' | 'denied';
        micStatus.onchange = () => {
          this.permissions.microphone = micStatus.state as 'prompt' | 'granted' | 'denied';
          this.notify();
        };
      } catch {
        // Not all browsers support querying microphone permission
      }

      try {
        if ('Notification' in window) {
          const perm = Notification.permission;
          this.permissions.notifications = perm === 'default' ? 'prompt' : perm;
        }
      } catch {
        // ignore
      }
    }
    this.notify();
  }

  public getPermissions(): DevicePermissions {
    return { ...this.permissions };
  }

  public subscribe(listener: (perms: DevicePermissions) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach(l => l({ ...this.permissions }));
  }

  public async requestMicrophonePermission(): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(t => t.stop());
      this.permissions.microphone = 'granted';
      this.notify();
      return true;
    } catch {
      this.permissions.microphone = 'denied';
      this.notify();
      return false;
    }
  }

  public async requestNotificationPermission(): Promise<boolean> {
    if (!('Notification' in window)) return false;
    try {
      const result = await Notification.requestPermission();
      this.permissions.notifications = result === 'default' ? 'prompt' : result;
      this.notify();
      return result === 'granted';
    } catch {
      return false;
    }
  }

  public getHardwareSpecs(): {
    cores: number;
    memoryGB: string;
    isOnline: boolean;
    webGpuSupported: boolean;
    screenWidth: number;
    screenHeight: number;
  } {
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const memory = typeof navigator !== 'undefined' && (navigator as any).deviceMemory
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ? `${(navigator as any).deviceMemory} GB+`
      : 'Standard';
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const webGpuSupported = typeof navigator !== 'undefined' && 'gpu' in navigator;
    const screenWidth = typeof window !== 'undefined' ? window.screen.width : 1920;
    const screenHeight = typeof window !== 'undefined' ? window.screen.height : 1080;

    return {
      cores,
      memoryGB: memory,
      isOnline,
      webGpuSupported,
      screenWidth,
      screenHeight,
    };
  }

  /**
   * Phase 8: Detailed Hardware Profiling (OS, CPU arch, memory, WebGPU adapter)
   * Keeps operation usable without GPU; never exaggerates detected capabilities.
   */
  public async getDetailedHardwareProfile(): Promise<HardwareProfile> {
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rawMemory = typeof navigator !== 'undefined' ? ((navigator as any).deviceMemory as number | undefined) : undefined;
    const estimatedMemoryGB = typeof rawMemory === 'number' ? rawMemory : null;
    const memoryLabel = estimatedMemoryGB !== null ? `${estimatedMemoryGB} GB+ (Browser Reported)` : 'Unavailable (Browser Masked)';

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const platform = typeof navigator !== 'undefined' ? navigator.platform : '';

    let os = 'Unknown OS';
    if (/Win/i.test(platform) || /Windows/i.test(ua)) os = 'Windows';
    else if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) os = 'macOS';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Linux/i.test(platform) || /Linux/i.test(ua)) os = 'Linux';

    let cpuArch = 'Unknown Arch';
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const uaData = (navigator as any).userAgentData;
      if (uaData && typeof uaData.getHighEntropyValues === 'function') {
        const values = await uaData.getHighEntropyValues(['architecture', 'bitness']);
        if (values?.architecture) {
          cpuArch = `${values.architecture}${values.bitness ? ` (${values.bitness}-bit)` : ''}`;
        }
      }
    } catch {
      // Ignore unsupported high-entropy userAgentData
    }
    if (cpuArch === 'Unknown Arch') {
      if (/arm64|aarch64|Apple/i.test(ua) || (/Mac/i.test(platform) && cores >= 8)) {
        cpuArch = os === 'macOS' ? 'ARM64 / x86_64' : 'ARM64';
      } else if (/x86_64|x64|Win64|WOW64|amd64/i.test(ua)) {
        cpuArch = 'x86_64';
      } else {
        cpuArch = 'CPU Multi-Core';
      }
    }

    const webGpuSupported = typeof navigator !== 'undefined' && 'gpu' in navigator;
    let gpuDetected = false;
    let gpuAdapterName: string | null = null;

    if (webGpuSupported) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const adapter = await (navigator as any).gpu.requestAdapter();
        if (adapter) {
          gpuDetected = true;
          const info = adapter.info || (typeof adapter.requestAdapterInfo === 'function' ? await adapter.requestAdapterInfo() : null);
          if (info) {
            const parts = [info.vendor, info.architecture, info.description].filter(Boolean);
            gpuAdapterName = parts.length > 0 ? parts.join(' · ') : 'WebGPU Hardware Adapter';
          } else {
            gpuAdapterName = 'WebGPU Adapter Available';
          }
        }
      } catch {
        gpuDetected = false;
        gpuAdapterName = null;
      }
    }

    let tier: HardwareTier = 'cpu_standard';
    if (gpuDetected && (estimatedMemoryGB === null || estimatedMemoryGB >= 8)) {
      tier = 'gpu_accelerated';
    } else if (estimatedMemoryGB !== null && estimatedMemoryGB <= 4 && !gpuDetected) {
      tier = 'cpu_light';
    } else if (!gpuDetected && cores <= 4) {
      tier = 'cpu_light';
    }

    return {
      os,
      cpuArch,
      cpuCores: cores,
      estimatedMemoryGB,
      memoryLabel,
      gpuDetected,
      gpuAdapterName,
      webGpuSupported,
      tier,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      detectedAt: Date.now(),
    };
  }

  /**
   * Phase 8: Hardware-Aware Local Model Recommendations
   * Evaluates RAM/GPU headroom and flags storage size warnings cleanly.
   */
  public getModelRecommendations(
    hwProfile: HardwareProfile,
    installedModels: LocalModelInfo[]
  ): ModelRecommendation[] {
    // Note: Browsers cap navigator.deviceMemory at 8 GB for privacy even on 16/32 GB systems.
    const reportedRam = hwProfile.estimatedMemoryGB ?? 8;
    const installedTags = new Set(installedModels.map(m => m.name.toLowerCase()));

    return CURATED_LOCAL_CATALOG.map(entry => {
      const isInstalled =
        installedTags.has(entry.tag.toLowerCase()) ||
        installedModels.some(m => m.name.toLowerCase().startsWith(entry.tag.split(':')[0].toLowerCase() + ':') && entry.tag.endsWith(':latest'));

      let fitStatus: ModelRecommendation['fitStatus'] = 'optimal';
      let reason = entry.roleSummary;
      let warning: string | undefined;

      if (entry.estimatedRamGB > reportedRam && hwProfile.estimatedMemoryGB !== null && hwProfile.estimatedMemoryGB < 8) {
        fitStatus = 'too_large';
        warning = `Needs ~${entry.estimatedRamGB} GB RAM; browser reports ${hwProfile.estimatedMemoryGB} GB. May swap or fail on CPU.`;
      } else if (entry.estimatedRamGB >= 8 && !hwProfile.gpuDetected) {
        fitStatus = 'tight_cpu';
        warning = `Requires ~${entry.estimatedRamGB} GB memory without detected WebGPU acceleration; generation on CPU may be slow.`;
      } else if (hwProfile.tier === 'cpu_light' && entry.estimatedRamGB > 2.5) {
        fitStatus = 'tight_cpu';
        warning = `Tight fit on CPU-light hardware (${hwProfile.cpuCores} cores). Consider 0.5B–1B weights for faster tokens/s.`;
      }

      if (!hwProfile.gpuDetected && fitStatus === 'optimal') {
        reason = `${entry.roleSummary} Runs cleanly on CPU without GPU.`;
      }

      return {
        tag: entry.tag,
        name: entry.name,
        parameterSize: entry.parameterSize,
        estimatedDownloadGB: entry.estimatedDownloadGB,
        estimatedRamGB: entry.estimatedRamGB,
        fitStatus,
        supportsVision: entry.supportsVision,
        supportsTools: entry.supportsTools,
        reason,
        warning,
        isInstalled,
      };
    });
  }
}

export const deviceManager = new DeviceManager();
