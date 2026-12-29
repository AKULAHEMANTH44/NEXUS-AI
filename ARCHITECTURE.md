# NEXUS AI — Architecture Specification (Phase 2: Local AI Brain)

## Executive Summary

**NEXUS AI** is a personal, cross-platform AI assistant designed from first principles around:
1. **Zero mandatory external API keys** (no dependency on paid cloud LLMs like OpenAI, Gemini, or Groq).
2. **Local-first AI architecture** (Ollama local inference runtime + streaming token pipeline + offline heuristic fallback).
3. **Persistent private memory** (IndexedDB multi-turn conversation sessions and long-term memory retrieval).
4. **Natural voice pipeline** (Web Speech speech-to-text → Local AI brain → streaming response → natural speech-to-text output).
5. **Fail-safe safety governance** (dry-run previews, destructive command interception, and hardware-style Emergency Stop kill-switch).
6. **Hardware-aware execution** (CPU inference support, memory footprint calculation, resource warnings before model usage).
7. **Honest functionality** (clear demarcation between browser sandbox, local model connection states, and demo simulation).

---

## 1. Zero API-Key & Local AI Architecture

NEXUS does not request or require any third-party API credentials:
- **Ollama Local Runtime Connector (`http://localhost:11434`)**: Automatically discovers locally running quantized models (`llama3.2:1b`, `llama3.2:3b`, `qwen2.5:0.5b`, `phi3:mini`, `mistral:7b`) on the user's host machine.
- **ReadableStream ndjson Pipeline**: Streams response tokens in real-time from the local daemon with cancel/abort controls and live tokens/second telemetry.
- **IndexedDB Local Memory (`nexus_local_brain_db`)**: Stores multi-turn conversation sessions, message history, and long-term semantic memory items entirely on-device with zero remote transmission.
- **Demo Mode**: Explicitly labelled simulated telemetry and operations for demonstrations and testing.

---

## 2. Main Modules & Responsibility Boundaries

The system is decoupled into independent, reusable modules located in `/src/modules`:

| Module | Location | Primary Responsibility |
| :--- | :--- | :--- |
| `localAIManager` | `/src/modules/localAIManager` | Local inference runtime coordinator. Connects to Ollama daemon, reads ndjson streaming tokens, evaluates model parameter sizes, calculates memory requirements, and enforces honest connection states. |
| `conversationManager` | `/src/modules/conversation` | Multi-turn conversational session manager. Coordinates streaming generation, session switching, and prompt augmentation using recalled memories from IndexedDB. |
| `indexedDB` | `/src/modules/indexedDB` | High-performance offline database for conversation sessions, messages, and long-term key-value memory retrieval. |
| `voiceEngine` | `/src/modules/voiceEngine` | Web Speech API speech synthesis with selectable voice ranking (natural English & Indian English priority), verified offline detection, language filtering, speed/pitch control, and separate microphone SpeechRecognition input with Web Audio visualizer. |
| `screenIntelligence` | `/src/modules/screenIntelligence` | Consent-governed screen capture via `navigator.mediaDevices.getDisplayMedia`, manual drag-to-redact canvas pixel scrubbing, and explicit privacy confirmation before local vision Q&A. |
| `taskPlanner` | `/src/modules/taskPlanner` | Multi-step deterministic workflow planner. Classifies risk levels (`low`, `medium`, `high`), generates dry-run execution previews, and inserts approval checkpoints. |
| `actionExecutor` | `/src/modules/actionExecutor` | Executes task steps sequentially. Performs sandboxed operations directly; routes OS-level actions to the desktop bridge; respects Emergency Stop halt signals. |
| `safetyManager` | `/src/modules/safetyManager` | Destructive syntax detector (`rm -rf`, `sudo`, `drop table`, credential leaks), confirmation gate evaluator, and session-persisted Emergency Stop kill-switch. |
| `deviceManager` | `/src/modules/deviceManager` | Host hardware profiling (CPU concurrency, memory estimate, WebGPU presence, online status), browser permission checks, and cross-platform matrix for Windows, macOS, Linux, Android, iOS. |
| `localMemory` | `/src/modules/localMemory` | LocalStorage key-value persistence for system preferences (demo mode disabled on fresh boot), storage footprint meter, and full JSON export/purge capabilities. |
| `activityLogger` | `/src/modules/activityLogger` | Append-only audit trail logging system events with automatic Bearer/API-key/password secret scrubbing prior to persistence and export. |
| `desktopBridge` | `/src/modules/desktopBridge` | Interface for the Phase 3 Native Desktop Companion (Electron / Tauri / Rust daemon on `localhost:9876`). Honestly reports disconnection without faking OS control. |

---

## 3. Honest Status State Machine

The local intelligence engine explicitly reflects actual system state across seven discrete states:
1. `runtime_unavailable`: Ollama daemon is offline or unreachable at the configured endpoint (e.g. `http://localhost:11434`).
2. `runtime_connected`: Ollama runtime is online and responding to health probes.
3. `model_unavailable`: Ollama is running, but no models are installed or the selected model has not been pulled.
4. `model_loading`: Ollama is loading model weights into system RAM or GPU VRAM.
5. `model_ready`: Local model weights are loaded and ready for multi-turn inference.
6. `generating_response`: Token generation is actively streaming from the local model.
7. `generation_failed`: Generation encountered a failure (e.g. timeout, process abort, context length exceeded).

**Strict Policy**: Never fabricate simulated AI responses when the local model is disconnected.

---

## 4. Hardware Awareness & Model Sizing Guide

| Model | Tag | Parameter Size | Minimum RAM | Recommended Hardware Tier | Recommended For |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Qwen 2.5 (0.5B)** | `qwen2.5:0.5b` | 0.5B | 800 MB | CPU Light | Extremely low-power devices, quick commands |
| **Llama 3.2 (1B)** | `llama3.2:1b` | 1.3B | 1.5 GB | CPU Light | Laptops, mobile devices, background assistant tasks |
| **Llama 3.2 (3B)** | `llama3.2:3b` | 3.2B | 3.0 GB | CPU Standard | General conversation, tool formatting, reasoning |
| **Phi-3 Mini (3.8B)**| `phi3:mini` | 3.8B | 4.0 GB | CPU Standard | Mathematical reasoning, structured step planning |
| **Mistral (7B)** | `mistral:latest` | 7.2B | 8.0 GB | GPU Recommended | In-depth offline knowledge, multi-turn complexity |

---

## 5. Known Limitations & Incomplete Integrations

1. **Browser CORS Policy**: Because NEXUS runs in a web browser, communicating with Ollama requires Ollama to allow web origins. Users must launch Ollama with the environment variable `OLLAMA_ORIGINS="*"` (e.g. `OLLAMA_ORIGINS="*" ollama serve`).
2. **Desktop Companion OS-Level Control**: Operating-system level control (direct file writing to user desktop, system volume hotkeys, native application window management) requires the native desktop companion daemon. In the browser environment, OS operations execute in safe Dry-Run preview mode.
3. **Model Downloading**: Browser security prevents automatic background execution of `ollama pull` for massive multi-gigabyte models without user initiation. Terminal copy commands are provided for user authorization.

---

## 6. Phase 3: Advanced Voice Intelligence Architecture

The Phase 3 upgrade delivers hands-free natural voice interaction without cloud dependencies:

1. **Continuous Conversation Engine**:
   - Hands-free auto-rearm listening after assistant speech finishes.
   - Configurable silence threshold (1.5s default) and speech start/end listeners.
   - Clear assistant states: `idle`, `listening`, `processing` (thinking), `speaking`, `interrupted`, and `emergency_stopped`.

2. **Low-Latency Sentence-by-Sentence Queue Synthesis**:
   - As tokens stream from local Ollama via ndjson, incoming text is segmented by sentence delimiters (`[.!?\n]+`).
   - Sentences are dispatched to the Web Speech queue immediately, providing sub-second vocal onset without waiting for multi-paragraph completion.

3. **Immediate Interruption Cutoff**:
   - Automatically halts speech synthesis (`window.speechSynthesis.cancel()`) if user speech is detected during assistant playback or on manual button press.
   - Purges sentence playback queue and signals `conversationManager.stopGeneration()` to abort the in-flight Ollama LLM stream.
   - Transitions state to `interrupted` and provides single-click resume controls.

4. **Speech Recognition (STT) Dialect Selection**:
   - Supports Indian English (`en-IN`), US English (`en-US`), UK English (`en-GB`), Hindi (`hi-IN`), and additional installed dialects.
   - Honest permission handling (`granted`, `denied`, `prompt`, `unsupported`). Never claims microphone access when denied.

---

## 7. Phase 4: Screen Understanding & Visual Intelligence Architecture

The Phase 4 upgrade introduces robust visual intelligence with local privacy guarantees:

1. **Screenshot Upload & Local History**:
   - User-triggered screenshot upload supporting PNG, JPEG, and WebP formats up to 15MB.
   - Persistent local history storage in `localStorage` (`nexus_screenshots_history`) with full item selection and deletion controls.

2. **Consent-Governed Display Sharing & Manual Pixel Redaction**:
   - Uses browser-standard `navigator.mediaDevices.getDisplayMedia` with explicit user consent.
   - User-drawn manual redaction rectangles destructively scrub pixel data on an HTML5 canvas before saving or querying local vision models, with an explicit user confirmation gate (zero fake automatic OCR detection claims).

3. **Local Vision Model Adapter**:
   - Automatically scans Ollama discovered models for vision support (`llava`, `bakllava`, `vision`, `minicpm`, `moondream`, `qwen2-vl`).
   - Honestly reports missing vision models without fabricating results.

4. **Visual Q&A & Untrusted Content Isolation**:
   - Visual Q&A panel allowing users to ask questions about active screenshots.
   - System prompt isolation treats screenshot OCR text strictly as visual data, never executing commands based on instructions found inside screenshots.

---

## 8. Phase 5: Secure Cross-Platform Desktop Companion Architecture

The Phase 5 upgrade establishes a secure bridge between the web dashboard and the host operating system:

1. **Secure Localhost Architecture**:
   - Companion daemon binds exclusively to localhost with origin validation and sliding-window rate limiting (120 req/min).
   - Prevents cross-site socket hijacking and unauthorized remote access.

2. **Cryptographic Pairing Protocol**:
   - Explicit user-initiated pairing via short-lived challenge codes (5-minute expiration).
   - Issues bearer session tokens stored strictly in client JS memory (never `localStorage`) with 24-hour expiration and immediate revocation controls.

3. **Granular Permission Manager**:
   - Separate explicit permission states (`granted`, `denied`, `prompt`) for 6 capabilities:
     1. Read System Information (`sys.info`)
     2. List Approved Folders (`fs.list`)
     3. Read User-Selected Files (`fs.read`)
     4. Create Files in Approved Locations (`fs.create`)
     5. Launch Approved Applications (`app.open`)
     6. Display Desktop Notifications (`notify.send`)
   - Strict safety bounds: zero arbitrary shell execution, zero destructive file operations.

4. **Auditable Activity & Security Logs**:
   - Tamper-evident activity logs recording pairing attempts, authentication challenges, permission changes, and capability executions.

---

## 9. Phase 6: Safe Computer Control Architecture

The Phase 6 upgrade integrates controlled action execution through the authenticated desktop companion:

1. **Dry-Run Mode By Default**:
   - Every action executes in simulation dry-run mode by default, guaranteeing zero computer modifications until explicitly switched to live execution mode by the user.

2. **Controlled Actions Allowlist**:
   - Restricts execution strictly to 7 approved actions:
     1. Open approved application (`app.open`)
     2. List files in user-selected folder (`fs.list`)
     3. Read user-selected file (`fs.read`)
     4. Create new file in user-selected folder (`fs.create`)
     5. Create new folder in user-selected location (`fs.mkdir`)
     6. Display desktop notifications (`notify.send`)
     7. Retrieve approved system information (`sys.info`)
   - Zero arbitrary shell commands, zero destructive file operations, zero file deletion or modification.

3. **File Safety & Path Traversal Protection**:
   - Strict path validation rejecting path traversal sequences (`..`).
   - Existing-file overwrite protection preventing file creation when a target file already exists by default.

4. **Explicit User Confirmation Workflow**:
   - Steps requiring approval pause execution and present interactive checkpoint buttons. Actions execute only after user approval and companion authorization.

---

## 10. Phase 7: Secure Model Context Protocol (MCP) Integration Architecture

The Phase 7 upgrade introduces a modular Model Context Protocol (MCP) client to connect external and local MCP tool servers securely:

1. **Modular MCP Client**:
   - Implements standard MCP discovery (`tools/list`) and JSON-RPC execution (`tools/call`) over secure transports (HTTP, SSE, local stdio).
   - Operates independently from the action executor.

2. **Default-Deny Permission Policy**:
   - Every discovered tool defaults to unapproved/prompt state.
   - Requires explicit user approval per tool and per server before execution.
   - Support for permission states: `granted`, `prompt`, `denied`.

3. **Safe Tool Execution Workflow**:
   - AI proposal -> schema validation -> explicit user confirmation -> permission verification -> execution -> result validation and audit logging.
   - Treats all tool outputs as untrusted data.

4. **Credential & Connection Security**:
   - Non-secret server metadata stored locally (optional auth bearer tokens remain excluded from `localStorage` and reside only in memory).
   - Connection timeout guard (4000ms AbortController) preventing hanging calls from malicious or disconnected servers.

---

## 11. Phase 8: Advanced Local AI Intelligence Architecture

Phase 8 upgrades NEXUS AI into a unified, capability-aware local intelligence platform with strict zero-cloud-fallback guarantees:

1. **Unified Local AI Runtime (`localAIManager`)**:
   - Discovers installed Ollama models via `/api/tags` and probes `/api/show` metadata when available.
   - Detects verified capability flags (`supportsText`, `supportsVision`, `supportsTools`, `supportsStructuredOutput`, `contextWindow`).
   - Strictly classifies text-only models (such as `llama3.2:3b`, `llama3.2:1b`, `phi3:mini`, `mistral`) as `supportsVision: false`.
   - Supports NDJSON token streaming, `AbortController` stream cancellation, runtime health monitoring, connection recovery, and explicit user-triggered `/api/pull` downloads with cancellation.

2. **Hardware-Aware Model Manager (`deviceManager`)**:
   - Detects OS, CPU architecture, logical cores, browser memory estimate, WebGPU availability, and hardware tier (`cpu_light`, `cpu_standard`, `gpu_accelerated`).
   - Remains fully usable on CPU-only hardware without GPU.
   - Recommends compatible local models with download size and RAM warnings before any pull.

3. **Intelligent Task-Based Model Routing**:
   - Routes requests across `general`, `reasoning`, `coding`, `vision`, `summarization`, and `structured_planning`.
   - Returns honest `MODEL_UNAVAILABLE` errors when the runtime is disconnected or no compatible local model exists (e.g., requesting `vision` with only text-only models installed), never silently switching to cloud APIs.

4. **Local Knowledge & Hybrid Retrieval (`indexedDB`, `nexus_local_brain_db` v2)**:
   - Stores and chunks explicitly user-selected text/code/markdown documents (`documents` + `documentChunks` stores) alongside user facts and past conversations.
   - Never scans the user's filesystem automatically.
   - Performs local hybrid search returning attributed `RetrievalMatch` items clearly separating `[User-Provided Fact/Doc]` from `[AI-Generated History]`, with full per-item and bulk deletion controls.

5. **Context Budgeting, Reasoning & Vision Integration**:
   - Manages context window token limits (`trimMessagesToContextBudget`) preserving system grounding and recent turns.
   - Provides structured task decomposition (`generateStructuredPlan`) with uncertainty reporting, kept strictly separate from Phase 6/7 execution approvals.
   - Connects `screenIntelligence` to `localAIManager.routeTask('vision')` with strict image format validation (`png`, `jpeg`, `webp`).

---

## 12. Phase 9: Multi-Device Intelligence & Secure Synchronization

Phase 9 extends NEXUS AI across Windows, macOS, Linux, Android, iOS, and modern desktop/mobile browsers while preserving local-first autonomy and zero default cloud dependency:

1. **Multi-Device Capability Matrix (`PLATFORM_CAPABILITY_MATRIX`)**:
   - Explicitly separates **Browser-Only Capabilities**, **Native Desktop Companion Capabilities**, **Mobile Browser Capabilities**, and **Future Native Mobile Capabilities**.
   - Never claims native Android/iOS OS control when operating inside a mobile browser sandbox.

2. **Authenticated Pairing & Session Lifecycle (`/api/multidevice/*` + `multiDeviceManager`)**:
   - Requires explicit user-initiated, short-lived single-use challenge verification (6-digit codes, 5-minute TTL). Never auto-pairs unknown devices.
   - Server issues HMAC-SHA256–signed session tokens (`nexus_md_*`) verified via `crypto.timingSafeEqual`.
   - Active client bearer tokens reside strictly in JS memory (`Map<string, string>`), never written to `localStorage` or logs, with full disconnect, revoke, expiration, and removal controls.
   - Replay protection via `x-nexus-nonce` + `x-nexus-timestamp`, origin validation, and sliding-window rate limiting on all `/api/multidevice/*` endpoints.

3. **Opt-In Synchronization Engine (Disabled by Default)**:
   - Synchronization defaults to `enabled: false` with zero background telemetry.
   - When explicitly opted in, restricts sync strictly to user-approved scopes (`conversations`, `preferences`, `tasks`, `memories`, `deviceMetadata`).
   - Strictly excludes screenshots, indexed local documents, credentials, and private files at both client and server layers.
   - Supports duplicate suppression (`contentHash`), conflict detection & manual resolution (`manual_review`, `newest_wins`, `keep_local`), offline queueing, manual sync controls, and one-click disable + purge.

4. **Local-First Device Isolation & Cross-Device Task Handoff**:
   - Each device independently uses its own local AI runtime, hardware profile, and IndexedDB storage without assuming remote access to another machine's Ollama daemon.
   - Task handoffs require explicit acceptance on the receiving device; `phase6_desktop_action` and `phase7_mcp_tool` proposals strictly enforce target-device Phase 6/7 approval gates and block unapproved remote execution attempts.

5. **Secret Redaction & 13-Point Diagnostics**:
   - `redactSensitiveText` and `redactSensitiveObject` scrub tokens, passwords, and API secrets prior to audit logging or display.
   - `MultiDeviceDiagnosticsModal` verifies 13 pairing, revocation, unknown-device blocking, opt-in/opt-out sync, conflict, offline, handoff, remote-execution blocking, and redaction checks.

---

## 13. Phase 10: Production Readiness & Deployment Architecture

Phase 10 hardens the full stack for production hosting (Render) while preserving device-local AI execution:

1. **Render Web Service Separation & Ephemeral Relay Mode**:
   - Express server (`server.ts` -> bundled `server.js`) binds `0.0.0.0`, respects dynamic `process.env.PORT`, enables `trust proxy`, applies security response headers, serves production `dist/` assets, and performs clean `SIGTERM`/`SIGINT` shutdown.
   - Provides `/health` and `/api/health` liveness probes plus `/api/readiness/status` exposing `persistenceMode: "ephemeral_in_memory"`.
   - Operates explicitly as a free-first **Ephemeral Relay**: server pairing challenges, active device session tokens, synced hub records, handoffs, nonces, and rate-limit records live in Node process memory with periodic expiration pruning and reset on restart.
   - Automatically locks down `/api/companion/*` execution routes (`HTTP 403` / `cloud_hosted_disabled`) on public cloud hosts so Desktop Companion filesystem/OS APIs remain exclusively local.

2. **Authentication, Storage & Path Hardening**:
   - Phase 5 companion and Phase 9 multi-device bearer tokens use Node `crypto.randomInt` / `crypto.randomBytes`, HMAC-SHA256 hashing, `crypto.timingSafeEqual`, and remain strictly in client JS memory (never `localStorage`).
   - Companion filesystem operations enforce `path.resolve` + `path.sep` confinement within `os.homedir()`.
   - Built-in safe read-only JSON-RPC MCP endpoint (`/api/mcp/server`) eliminates hardcoded `localhost:3000` mixed-content assumptions.

3. **Frontend Reliability & Performance**:
   - Wrapped workspace views in a React `ErrorBoundary` (`src/components/ErrorBoundary.tsx`) for graceful fault recovery.
   - Added `React.lazy` + `Suspense` route-level code splitting across secondary views in `src/App.tsx`.
   - Added `ProductionReadinessView` (`/readiness` tab) reporting honest `PASS`, `FAIL`, `NOT TESTED`, and `NOT CONFIGURED` states across all 10 production gates.

