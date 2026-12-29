# NEXUS AI — Remaining Issues & Fix Plan

This document catalogs every issue resolved during the initial audit and subsequent remediation pass alongside the remaining non-blocking backlog and pre-deployment manual QA gate.

---

## 1. Issues Fixed & Verified

| ID | Summary | Files Modified | Verification |
| :--- | :--- | :--- | :--- |
| **[SEC-L1a]** | Added 5-attempt OTP brute-force lockout (`HTTP 429`) to both `/api/companion/pair` and `/api/multidevice/pair` | `server.ts` | Verified by `npm test` (`10/10`) |
| **[SEC-L1b]** | Removed misleading fake offline/HTTP-error mock fallbacks in `mcpClient` & defaulted `list_platform_boundaries` to `'prompt'` | `src/modules/mcpClient/index.ts`, `src/components/McpDiagnosticsModal.tsx` | Verified by `npm run lint` & `npm run build` |
| **[SEC-L1c]** | Changed MCP Add Server URL input from `type="url"` to `type="text"` so relative `/api/mcp/server` validates cleanly | `src/views/MCPHubView.tsx` | Verified by `npm run lint` & `npm run build` |
| **[SEC-H1]** | Formalized free-first **Ephemeral Relay Mode** (`ephemeral_in_memory`) across `/api/readiness/status`, `/api/multidevice/status`, Readiness UI, Device Hub UI, and docs | `server.ts`, `src/views/ProductionReadinessView.tsx`, `src/views/DeviceMatrixView.tsx`, `DEPLOYMENT.md`, `ARCHITECTURE.md` | Verified by `npm test` (Test 5) & live `node server.js` smoke probe |
| **[SEC-H2]** | Replaced static screen placeholders with interactive manual redaction regions, real `<canvas>` RGBA pixel baking, explicit UI warning, and mandatory Q&A confirmation gate | `src/modules/screenIntelligence/redaction.ts`, `src/modules/screenIntelligence/index.ts`, `src/views/ScreenIntelligenceView.tsx`, `src/components/ScreenDiagnosticsModal.tsx`, `src/types/index.ts` | Verified by `npm test` (Test 6 pixel scrub & gate assertions) |
| **[SEC-M1]** | Required `authenticateMultiDevice` bearer verification on `GET /api/multidevice/status` | `server.ts`, `src/views/ProductionReadinessView.tsx` | Verified `401` & `200` via `npm test` (Test 5) & live `node server.js` |
| **[SEC-M2]** | Created `src/utils/redact.ts` and scrubbed secrets inside `activityLogger` on load, log write, persistence, and export | `src/utils/redact.ts`, `src/modules/activityLogger/index.ts`, `src/modules/multiDeviceSync/index.ts` | Verified by `npm test` (Test 7 mock `localStorage` test) |
| **[SEC-M3]** | Added `pruneExpiredServerState()` periodic + lazy cleanup for `rateLimitMap`, challenges, sessions, devices, nonces, and old handoffs | `server.ts` | Verified by `npm test` (Test 8 active vs expired retention check) |
| **[SEC-M5]** | Changed fresh-install `DEFAULT_PREFERENCES.demoModeActive` to `false` (honest Ollama probe first, explicit Demo toggle kept) | `src/modules/localMemory/index.ts`, `src/modules/localAIManager/index.ts`, `ARCHITECTURE.md` | Verified by `npm test` (Test 9) |
| **[SEC-L3]** | Removed unused `@google/genai` starter package and synchronized `bun.lock` | `package.json`, `bun.lock` | Verified by `npm test` (Test 10), `grep`, & `bun audit` (0 vulns / 222 pkgs) |
| **[BUILD-1]** | Updated `esbuild` build script to `--packages=external` so production `node server.js` boots cleanly without `Dynamic require of "fs"` ESM failure | `package.json` | Verified live `NODE_ENV=production RENDER=true node server.js` startup |

---

## 2. Remaining Open Backlog (Non-Blocking for Manual Testing)

### MEDIUM

#### 1. `[SEC-M4]` Screenshot History Stored in `localStorage` (`src/modules/screenIntelligence/index.ts`)
- **Problem:** Up to 20 base64 screenshots reside in synchronous `localStorage` (`nexus_screenshots_history`), risking `QuotaExceededError` (~5–10 MB origin limit).
- **Proposed Solution:** Migrate `screenshots` storage to a dedicated object store in `IndexedDB` (`nexus_local_brain_db` v3) while keeping instant delete/clear controls.

### LOW

#### 2. `[SEC-L2]` Built-In `/api/mcp/server` Unauthenticated Read-Only Metrics (`server.ts`)
- **Proposed Solution:** Optionally gate `query_system_metrics` behind a companion/session bearer token if hosted publicly where host uptime/memory stats should stay private.

#### 3. Real Negative Assertions Inside `McpDiagnosticsModal.tsx`
- **Problem:** Tests 3, 4, 5, 7, 8, 9, 11, and 12 in `src/components/McpDiagnosticsModal.tsx` simulate checks with `setTimeout` instead of exercising negative error paths directly.
- **Proposed Solution:** Update each modal test step to invoke real `mcpClient` calls (malformed schema input rejection, aborted timeout simulation, credential stripping check on `localStorage`).

---

## 3. Recommended Action Sequence Before Render Deployment

1. Execute the complete manual browser, Ollama, Voice, Screen Redaction, Companion, MCP, and Multi-Device verification checklist in `RENDER_DEPLOYMENT_READINESS.md`.
2. Optionally schedule `[SEC-M4]` (IndexedDB screenshot store) and `[SEC-L2]` for a follow-up maintenance sprint.
3. After manual QA passes, provision the Render Web Service (`npm install && npm run build` / `npm run start`), configure real Render environment variables (`NODE_ENV=production`, `APP_URL`, `ALLOWED_ORIGINS`, `NEXUS_COMPANION_LOCAL_ENABLED=false`), and verify `GET /api/health` + **Readiness** view post-deploy.

