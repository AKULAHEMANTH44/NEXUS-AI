# NEXUS AI — Security Audit Report

**Audit Method:** Direct line-by-line review of `server.ts`, all 14 modules under `src/modules/`, diagnostic components, `.env.example`, `package.json`, `tests/phase10.test.ts`, plus `bun audit` and live HTTP integration testing.

---

## 1. Security Posture Summary

| Severity | Count | Status |
| :--- | :---: | :--- |
| **CRITICAL** | **0** | None identified |
| **HIGH** | **2** | 1 **REMEDIATED** (`[SEC-H2]`), 1 formalized as free-first **Ephemeral Relay Mode** (`[SEC-H1]`) |
| **MEDIUM** | **5** | 4 **REMEDIATED & TESTED** (`M1`, `M2`, `M3`, `M5`), 1 open backlog (`[SEC-M4]`) |
| **LOW** | **3** | 2 **REMEDIATED & TESTED** (`[SEC-L1]`, `[SEC-L3]`), 1 open backlog (`[SEC-L2]`) |
| **INFORMATIONAL** | **2** | Environment & operational notes |

*(No secrets, tokens, or live environment credentials appear in source code or this report. See `AUDIT_REMEDIATION_REPORT.md` for full verification details.)*

---

## 2. Detailed Findings

### HIGH Findings

#### [SEC-H1] **DOCUMENTED ARCHITECTURAL TRADEOFF:** Ephemeral In-Memory Hub Relay (`server.ts`)
- **Affected Files:** `server.ts`, `src/views/ProductionReadinessView.tsx`, `src/views/DeviceMatrixView.tsx`, `DEPLOYMENT.md`, `ARCHITECTURE.md`
- **Status:** **Formalized Free-First Ephemeral Relay Mode (`ephemeral_in_memory`)** — Avoids paid external databases or fake disk persistence. `server.ts` explicitly exposes `persistenceMode: 'ephemeral_in_memory'`, `lostOnRestart` keys, and `ephemeralRelayNotice` via `/api/readiness/status` and `/api/multidevice/status`, surfaced prominently in both Readiness and Device Hub UI views. Single-node restarts clear active remote tokens/unconsumed handoffs while user local IndexedDB data remains unaffected.

#### [SEC-H2] **REMEDIATED:** Honest Manual Screen Redaction & Privacy Gate (`screenIntelligence`)
- **Affected Files:** `src/modules/screenIntelligence/redaction.ts`, `src/modules/screenIntelligence/index.ts`, `src/views/ScreenIntelligenceView.tsx`, `src/components/ScreenDiagnosticsModal.tsx`, `tests/phase10.test.ts`
- **Resolution Applied:** Removed fake `analyzeVisualElements()` bounding-box placeholders and static center mask. Added user-controlled manual drag-to-draw redaction regions with visible overlay boxes, genuine `<canvas>` RGBA pixel masking (`applyRedactionRegionsToRgbaBuffer`), honest UI disclaimer noting no automatic PII OCR is performed, and a mandatory confirmation gate (`validateVisionPrivacyGate`) blocking `askVisionQuestion()` until pending regions are applied and user privacy confirmation is checked. Verified by `npm test` Test 6.

---

### MEDIUM Findings

#### [SEC-M1] **REMEDIATED:** Authenticated Device Metadata Endpoint (`/api/multidevice/status`)
- **Affected Files:** `server.ts`, `src/views/ProductionReadinessView.tsx`, `tests/phase10.test.ts`
- **Resolution Applied:** Added `authenticateMultiDevice` middleware to `GET /api/multidevice/status`. Unauthenticated requests fail closed with `HTTP 401`; authenticated requests return hub device state plus `persistenceMode` notices. Verified by `npm test` Test 5 and live `node server.js` smoke probe.

#### [SEC-M2] **REMEDIATED:** Client `activityLogger` Secret Scrubbing (`src/utils/redact.ts`, `src/modules/activityLogger/index.ts`)
- **Affected Files:** `src/utils/redact.ts`, `src/modules/activityLogger/index.ts`, `src/modules/multiDeviceSync/index.ts`, `tests/phase10.test.ts`
- **Resolution Applied:** Created shared `redactSensitiveText` and `redactSensitiveObject` scrubbing `Bearer`/`Basic`/`Token` headers, `Authorization`/`x-api-key`/`x-auth-token` headers, API keys, NEXUS tokens, passwords, and session credentials. Wired into `ActivityLogger` on load, log insertion, persistence, and export. Verified by `npm test` Test 7.

#### [SEC-M3] **REMEDIATED:** Bounded `rateLimitMap` & Periodic Server State Pruning (`server.ts`)
- **Affected Files:** `server.ts`, `tests/phase10.test.ts`
- **Resolution Applied:** Added `pruneExpiredServerState(now)` pruning expired rate limits, challenges, companion/multi-device sessions, nonces, and 7-day terminal handoffs on a `.unref()` 5-minute interval (cleared cleanly on `SIGTERM`/`SIGINT`) plus lazy rate-limit pruning above 500 entries, preserving active records. Verified by `npm test` Test 8.

#### [SEC-M4] Unencrypted Base64 Screenshots in `localStorage` (`screenIntelligence`) — *OPEN BACKLOG*
- **Affected Files:** `src/modules/screenIntelligence/index.ts`
- **Risk:** Stores up to 20 raw base64 PNG/JPEG screenshots (`nexus_screenshots_history`) directly in `localStorage`, which is synchronous, limited (~5–10 MB total origin quota), and shared across same-origin scripts.
- **Proposed Fix:** Migrate screenshot binary history from `localStorage` into `IndexedDB` (`nexus_local_brain_db`) with strict storage cap monitoring and one-click wipe.

#### [SEC-M5] **REMEDIATED:** Honest Fresh-Install Offline Mode Default (`localMemory`, `localAIManager`)
- **Affected Files:** `src/modules/localMemory/index.ts`, `src/modules/localAIManager/index.ts`, `ARCHITECTURE.md`, `tests/phase10.test.ts`
- **Resolution Applied:** Switched `DEFAULT_PREFERENCES.demoModeActive` to `false` and `LocalAIManager` fresh boot mode (`resolveBootMode`) to `'ollama'`, keeping explicit user toggle to Demo Mode intact. Verified by `npm test` Test 9.

---

### LOW Findings

#### [SEC-L1] **FIXED IN INITIAL AUDIT:** Missing OTP Attempt Lockout, Fake MCP Fallback Success & Default-Granted MCP Tool
- **Affected Files:** `server.ts`, `src/modules/mcpClient/index.ts`, `src/views/MCPHubView.tsx`, `src/components/McpDiagnosticsModal.tsx`
- **Resolution Applied:** Added 5-attempt `429` OTP lockout, removed fake MCP offline success fallbacks, enforced default-deny (`prompt`) on built-in `list_platform_boundaries`, and fixed `/api/mcp/server` URL validation.

#### [SEC-L2] Built-In Read-Only MCP Endpoint (`/api/mcp/server`) Unauthenticated — *OPEN BACKLOG*
- **Affected Files:** `server.ts`
- **Risk:** Accepts `tools/list` and `tools/call` for two read-only diagnostic tools (`query_system_metrics`, `list_platform_boundaries`) without a bearer header (gated by `rateLimiter` and `validateOrigin`). No filesystem or command access exists.
- **Proposed Fix:** Optional bearer check if deployed on multi-user hubs where even host uptime/memory RSS should remain private.

#### [SEC-L3] **REMEDIATED:** Unused Dependency `@google/genai` Removed (`package.json`, `bun.lock`)
- **Affected Files:** `package.json`, `bun.lock`, `tests/phase10.test.ts`
- **Resolution Applied:** Removed `@google/genai`, refreshed lockfile (222 packages, 0 vulnerabilities via `bun audit`), verified 0 imports across repo, and added regression check in `npm test` Test 10.


---

### INFORMATIONAL Findings

#### [SEC-I1] Client Bearer Token Isolation & Security Headers Verified
- Active companion (`DesktopBridge`) and multi-device (`MultiDeviceManager`) bearer tokens remain strictly in JS memory (`private sessionToken` / `Map<string, string>`) with boot-time removal of legacy `nexus_companion_token`, HMAC-SHA256 hashing + `crypto.timingSafeEqual` on server, non-wildcard `ALLOWED_ORIGINS` CORS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `app.disable('x-powered-by')`, and malformed JSON `400` sanitization.

#### [SEC-I2] Prompt Injection Mitigations for Untrusted Content
- Screen vision system prompt explicitly instructs local models to treat screenshot text strictly as visual data (`screenIntelligence/index.ts:427`); Phase 8 RAG separates `USER-PROVIDED FACTS` from `PRIOR AI-GENERATED NOTES`; `safetyManager` intercepts destructive shell/credential keywords before execution. Note that LLM prompt-injection resilience ultimately still depends on the local model weights chosen by the user.
