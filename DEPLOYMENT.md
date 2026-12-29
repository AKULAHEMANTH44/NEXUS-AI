# NEXUS AI — Deployment Guide (Render & Local Workstations)

> **Status:** Prepared for deployment. Do **not** deploy to production until the complete manual verification and security walk-through across Phases 1–10 are finished.

## 1. Deployment Architecture Overview

NEXUS AI preserves strict **local-first intelligence**:

- **Hosted on Render (Web Service):**
  - Compiled React SPA (`dist/`) served by hardened Express (`server.js`).
  - Backend health endpoints (`/health`, `/api/health`, `/api/readiness/status`).
  - Safe, read-only JSON-RPC built-in MCP endpoint (`/api/mcp/server`).
  - Authenticated, replay-protected Multi-Device pairing & opt-in sync hub (`/api/multidevice/*`, sync disabled by default).
  - **Ephemeral Relay Mode:** Server pairing challenges, active device session tokens, synced hub records, handoffs, replay nonces, rate-limit windows, and server audit logs live strictly in Node RAM and reset on every Render restart or redeploy.
- **Runs Locally on User Devices (Never Hosted on Render):**
  - **Ollama Local AI Runtime (`localhost:11434`)**: Each user's desktop/laptop executes its own local models. Render never pretends to run or bridge the user's laptop Ollama daemon.
  - **Desktop Companion OS Control (`/api/companion/*`)**: Automatically disabled (`HTTP 403` / `cloud_hosted_disabled`) on remote Render deployments so local filesystem/OS companion routes are never exposed to the public internet.

---

## 2. Render Web Service Configuration

| Setting | Value |
| :--- | :--- |
| **Environment** | `Node` (Node.js 20+ recommended) |
| **Build Command** | `npm install && npm run build` |
| **Start Command** | `npm run start` (executes `node server.js`) |
| **Bind Address & Port** | Server binds `0.0.0.0` using Render's dynamic `process.env.PORT` |
| **Health Check Path** | `/api/health` (or `/health`) |

### Graceful Shutdown
`server.ts` handles `SIGTERM` and `SIGINT`, closing active HTTP connections cleanly within a 10-second timeout window during Render deploys and restarts.

---

## 3. Environment Variables

### Required in Production
- `NODE_ENV=production`
- `PORT` — Automatically provided by Render at runtime (defaults to `3000` locally).

### Recommended / Optional
- `APP_URL` — Public HTTPS origin of your deployed service (e.g., `https://<your-render-service>.onrender.com`), configured in Render **after** deployment. Not required during local development.
- `ALLOWED_ORIGINS` — Comma-separated allowlist of trusted origins (e.g., `https://<custom-domain>`). During non-production local development, `http://localhost:3000` and `http://127.0.0.1:3000` are safely permitted by default.
- `NEXUS_COMPANION_LOCAL_ENABLED` — Remains `false` in cloud production on Render so Desktop Companion OS routes stay disabled. Set to `true` only when explicitly running on an appropriate local workstation.
- `NEXUS_SYNC_SECRET` / `NEXUS_COMPANION_SECRET` — Optional HMAC signing secrets configured privately in Render's Environment dashboard (falls back cleanly to ephemeral `crypto.randomBytes(32)` per boot during development or when unset).

**Security Rule:** Never expose private tokens or secrets in `VITE_*` client environment variables or `.env.example`.

---

## 4. Local Workstation Setup (Ollama & Desktop Companion)

### Local Ollama Inference (User Device)
1. Install Ollama on Windows, macOS, or Linux (`https://ollama.com`).
2. Pull local models explicitly as needed (e.g., `ollama pull llama3.2:3b`, `ollama pull moondream`).
3. Allow browser CORS origin for local inference:
   - macOS/Linux: `OLLAMA_ORIGINS="*" ollama serve`
   - Windows PowerShell: `$env:OLLAMA_ORIGINS="*"; ollama serve`
4. Open NEXUS AI → **Local AI** → configure `http://localhost:11434` (or keep built-in offline heuristic engine when offline).

### Local Desktop Companion Mode
- Run the local server directly on your trusted machine (`npm run dev` or `NODE_ENV=production NEXUS_COMPANION_LOCAL_ENABLED=true npm run start`), then open **Devices → Desktop Companion (Phase 5)** to complete short-lived 6-digit challenge pairing.

---

## 5. Supported Platform Limitations

| Platform | Capabilities & Constraints |
| :--- | :--- |
| **Windows / macOS / Linux Browsers** | Full SPA, IndexedDB memory, Web Speech voice, `getDisplayMedia` capture, local Ollama (`localhost:11434`), and local Companion when running daemon locally. |
| **Android / iOS Mobile Browsers** | Responsive web workspace, IndexedDB storage, browser speech recognition/synthesis, screenshot upload, and task handoff approvals. Mobile browsers run inside an OS sandbox and **never** claim native Android/iOS OS control. |

---

## 6. Troubleshooting

1. **Ollama Unreachable from Hosted Web App (`HTTPS -> localhost`)**: Modern Chromium/Firefox allow `http://localhost:11434` as a potentially trustworthy local origin if Ollama is launched with `OLLAMA_ORIGINS="*"` (on Safari or strict corporate firewalls, run NEXUS locally via `npm run dev`).
2. **`403` on Companion Tab in Render**: Expected security behavior — Desktop Companion execution routes are locked off on remote cloud deployments (`cloud_hosted_disabled`).
3. **Origin Validation `403` Behind Custom Domain**: Add your exact `https://...` URL to `APP_URL` or `ALLOWED_ORIGINS` in Render Environment settings.

---

## 7. Rollback Procedure

1. Open the Render Dashboard → select `<your-nexus-service>` Web Service → **Events / Deploys**.
2. Locate the last known healthy deployment commit and select **Rollback to this deploy**.
3. Verify `GET /api/health` returns `HTTP 200` (`{"status":"ok"}`) and open **Readiness** in the app UI to re-verify live probes.
