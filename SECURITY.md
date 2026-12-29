# NEXUS AI — Security Architecture & Hardening Policy

## 1. Threat Model & Security Boundaries

NEXUS AI separates untrusted external/user inputs from privileged backend or local execution through strict layers:

1. **Web Client Sandbox**: Holds no long-lived backend secrets or private keys. All active session bearer tokens (`DesktopBridge` and `MultiDeviceManager`) reside **strictly in JS memory** (`Map` / private fields), never in `localStorage` or `sessionStorage`.
2. **Express Backend (`server.ts`)**:
   - Sets `app.disable('x-powered-by')` and `app.set('trust proxy', 1)` for accurate IP rate limiting behind Render's reverse proxy.
   - Emits security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Permissions-Policy`, and `Strict-Transport-Security` in production).
   - Never sets wildcard CORS (`Access-Control-Allow-Origin: *`) on authenticated endpoints.
   - Handles malformed JSON payloads cleanly with HTTP `400` without exposing stack traces.

---

## 2. Authentication, Pairing & Token Lifecycle

- **Explicit Pairing Only**: Both Phase 5 Companion and Phase 9 Multi-Device Hub require short-lived, single-use 6-digit pairing challenges generated via Node `crypto.randomInt`. Unknown/unsolicited devices are rejected and logged.
- **Session Signing & Comparison**: Bearer tokens are generated with `crypto.randomBytes`, hashed server-side using HMAC-SHA256, and verified in constant time via `crypto.timingSafeEqual`.
- **Expiration & Revocation**: Tokens expire automatically (24h max), are revoked immediately on disconnect/revoke calls, and can be permanently removed per device.
- **Replay Protection**: Mutating `/api/multidevice/*` requests validate `x-nexus-nonce` (single-use tracking cache) and `x-nexus-timestamp` (5-minute freshness window).

---

## 3. Cloud Isolation & Path Safety

- **No Public Desktop Companion Exposure**: When deployed on Render or any non-local cloud host (unless `NEXUS_COMPANION_LOCAL_ENABLED=true`), `/api/companion/challenge`, `/api/companion/pair`, and `/api/companion/execute` are blocked with HTTP `403`.
- **Path Traversal & Home Confinement**: Local companion filesystem actions normalize paths with `path.resolve`, reject `..` and null bytes, confine operations strictly within `os.homedir()` via `path.sep` boundary verification, and forbid overwriting existing files by default.
- **Safe Computer Control & MCP Gates**:
  - Phase 6 actions default to Dry-Run mode and block arbitrary shell execution.
  - Phase 7 MCP tools follow a default-deny permission model (`prompt` until explicitly granted per tool).
  - Phase 9 cross-device handoffs never execute on a remote device without target-device acceptance + Phase 6/7 confirmation.

---

## 4. Audit Logging & Secret Redaction

- All server and client audit logs run inputs through `redactServerSecretText` / `redactSensitiveText` / `redactSensitiveObject`, scrubbing bearer tokens (`nexus_md_*`, `nexus_sec_*`, `Bearer ...`), `password`, `api_key`, `private_key`, `secret`, and `credentials` before persistence or display.
- Audit records never log raw pairing verification codes.
