# NEXUS AI — Render Deployment Readiness Audit

**Deployment Executed:** **NO** (Audit complete; awaiting manual verification and user approval before deploying).

---

## 1. Render Configuration Verification

| Check | Repository Implementation | Verified Result |
| :--- | :--- | :--- |
| **Build Command** | `package.json`: `"build": "vite build && esbuild server.ts --bundle --platform=node --format=esm --outfile=server.js --packages=external"` | **PASS** (`npm run build` produced `dist/` + clean Node ESM `server.js`) |
| **Start Command** | `package.json`: `"start": "node server.js"` | **PASS** (`NODE_ENV=production RENDER=true PORT=39124 node server.js` booted cleanly & answered requests) |
| **Host & Port Binding** | `server.ts`: `app.listen(PORT, '0.0.0.0')` reading dynamic `process.env.PORT \|\| '3000'` | **PASS** (`0.0.0.0:39124` tested live; `0.0.0.0:39123` also verified previously) |
| **Graceful Shutdown** | `server.ts`: `SIGTERM` & `SIGINT` handlers clearing cleanup timer and closing HTTP server within 10s timeout | **PASS** |
| **Health & Readiness Endpoints** | `GET /health`, `GET /api/health` (`200 OK` JSON), `GET /api/readiness/status` (`persistenceMode: "ephemeral_in_memory"`) | **PASS** (live smoke probe returned `"status":"ok"` and `"persistenceMode":"ephemeral_in_memory"`) |
| **Environment Variables** | `.env.example` uses safe local-dev defaults (`NODE_ENV=development`, `PORT=3000`, `NEXUS_COMPANION_LOCAL_ENABLED=false`) and blank placeholders (`APP_URL=`, secrets blank); works locally without any Render env vars | **PASS** |
| **CORS & Origin Restrictions** | `evaluateOriginRequest`: parses normalized `APP_URL`, `RENDER_EXTERNAL_URL`, `ALLOWED_ORIGINS`, auto-allows exact same-host origin, enforces strict non-wildcard `Access-Control-Allow-Origin` | **PASS** (tested prefix spoofs & exact matches in `npm test`) |
| **Authentication, Replay, Memory & Brute-Force Protection** | Bearer HMAC-SHA256 `timingSafeEqual` guards (`401` including `/api/multidevice/status`), replay nonce checks (`409`), 5-attempt OTP lockout (`429`), periodic state pruning | **PASS** (`npm test` `10/10` passed + `bun audit` 0 vulnerabilities across 222 packages) |
| **Companion Cloud Restrictions** | When `RENDER=true` or `NODE_ENV=production` without local loopback opt-in, `/api/companion/health` returns `cloud_hosted_disabled` (`companionEnabled: false`) and companion action/pairing/log routes return `403` | **PASS** (tested live with `NODE_ENV=production RENDER=true`) |
| **Static Frontend Serving & API Errors** | Serves `dist/` statically in production, SPA fallback for client routes, JSON `404` on `/api/*`, malformed JSON `400` without stack traces | **PASS** (`npm test` verified `400` & `404`) |
| **Security Headers** | `app.disable('x-powered-by')`, `trust proxy`, `nosniff`, `Referrer-Policy`, `COOP`, `Permissions-Policy`, production `HSTS` | **PASS** (verified in `npm test`) |

---

## 2. Architecture & Cloud Constraints to Respect on Render

1. **Ollama Never Runs on Render:** Users run Ollama on their personal hardware (`http://localhost:11434` with `OLLAMA_ORIGINS="*"`). Safari or strict network environments blocking `HTTPS -> localhost` require running NEXUS locally (`npm run dev`).
2. **Desktop Companion Never Runs on Render:** Filesystem/OS companion endpoints remain intentionally locked (`cloud_hosted_disabled`) on Render so remote users cannot execute workstation actions on the Render container.
3. **Free-First Ephemeral Relay Mode (`[SEC-H1]`):** `server.ts` explicitly runs in `ephemeral_in_memory` mode (`persistenceMode`, `lostOnRestart`, `ephemeralRelayNotice` returned by `/api/readiness/status` and `/api/multidevice/status`, surfaced in UI banners). Render container restarts/redeploys clear transient pairing sessions, challenges, unconsumed handoffs, and relay records while preserving all browser-local IndexedDB data.
4. **In-App Diagnostics vs Live Readiness:** Users should open the in-app **Readiness** view (`ProductionReadinessView.tsx`) after deploying or starting locally to run live same-origin probes against `/api/health`, headers, and auth guards (`401` on `/api/multidevice/status`).

---

## 3. Manual Verification Checklist Required Before Render Deployment

- [ ] Boot local dev server (`npm run dev`), open app in Chrome/Edge and Firefox.
- [ ] Run **Readiness → Run Live Readiness Audit** and confirm all reachable runtime checks report `PASS` (including Ephemeral Relay status and locked `/api/multidevice/status`, while offline Ollama / cloud companion honestly report `NOT CONFIGURED`).
- [ ] Connect real local Ollama (`OLLAMA_ORIGINS="*" ollama serve`), test streaming chat, stop/abort, IndexedDB persistence across reload, and vision rejection on text-only models vs acceptance on `moondream`/`llava`.
- [ ] Test **Voice** tab with physical mic & speakers: STT transcript (`en-US` / `en-IN`), continuous conversation, manual interruption, and Emergency Stop cutoff.
- [ ] Test **Screen AI** tab: file upload (invalid format rejection + PNG/JPEG preview), explicit `getDisplayMedia` share + Stop Sharing, pointer drag-to-draw redaction boxes, `"Apply Redaction"`, and Visual Q&A confirmation gate.
- [ ] Test **Tasks / Devices (Local)** with `NEXUS_COMPANION_LOCAL_ENABLED=true` locally: companion pairing, lock after 5 invalid OTP codes, Dry-Run default, `fs.list` confinement, disconnect revocation.
- [ ] Test **MCP Hub** (`tools/list`, default-deny `prompt` enforcement, tool execution on `/api/mcp/server`, real error display on unreachable URL).
- [ ] Test **Devices (Multi-Device Sync)** across two browser profiles/devices: pairing challenge, opt-in toggle, sync exclusion verification, task handoff approval, and Ephemeral Relay UI notice.
- [ ] Test responsive layout & mobile browser behavior on physical Android/iOS devices.

