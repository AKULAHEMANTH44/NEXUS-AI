# NEXUS AI — Privacy & Data Protection Policy

## 1. Core Privacy Guarantees

1. **Zero Hidden Telemetry**: NEXUS AI collects zero analytics, crash beacons, or background usage telemetry by default.
2. **Zero Mandatory Cloud Inference**: Local AI conversations execute locally on your host hardware (via Ollama) or via the offline heuristic engine. Cloud inference is never silently enabled as a fallback.
3. **Sync Disabled by Default**: Multi-device synchronization (`syncConsent.enabled`) starts `false` and never transmits data unless explicitly enabled by the user.
4. **No Background Hardware Access**: Microphone audio, display capture (`getDisplayMedia`), and file inputs activate **only** via explicit user gestures, with visible indicators and instant stop controls.
5. **No Automatic Filesystem Indexing**: Local knowledge retrieval processes only text/markdown/code files explicitly selected by the user.

---

## 2. Exact Data Inventory

### Data Stored Locally on Your Device (Browser `IndexedDB` & `localStorage`)
- **IndexedDB (`nexus_local_brain_db`)**:
  - Conversation sessions and turn history (`sessions`, `messages`)
  - Explicit user memory facts (`memories`)
  - User-selected indexed documents & chunks (`documents`, `documentChunks`)
- **`localStorage` (`nexus_*`)**:
  - Assistant preferences (`theme`, voice pitch/speed/dialect, Ollama endpoint URL, selected model tag, dry-run/privacy defaults)
  - Non-secret paired device metadata, sync consent preferences, and redacted activity logs (`nexus_activity_logs`)
  - User-captured screenshot history (`nexus_screenshots_history`)
  - *Note:* Active pairing/companion bearer tokens are **never** stored in `localStorage` or `sessionStorage`; they stay exclusively in browser RAM until disconnect or page reload.

### Data Stored by Optional Backend Synchronization (Only When Opted In)
- Only explicitly enabled non-private scopes are accepted by `/api/multidevice/sync/push`:
  - `conversations`: User-approved conversation summaries/history
  - `preferences`: Non-secret UI/voice preferences
  - `tasks`: Approved task plan summaries
  - `memories`: Selected memory items
  - `deviceMetadata`: Device label, OS/platform tag, runtime tier
- **Strictly Excluded From Sync (Client & Server Enforced)**:
  - Screenshots and screen captures (`screenshots`)
  - Indexed local documents (`documents`)
  - Passwords, API keys, and bearer tokens (`credentials`)
  - Private host files (`private_files`)

---

## 3. User Deletion & Revocation Controls

- **Local Data**: Use **Settings → Export Memory** or **Purge Local Data** (plus per-item/bulk deletion in Conversation & Local Knowledge views) to delete local records anytime.
- **Paired Devices & Synced Hub Data**: Open **Devices → Sync Engine** and click **Disable & Delete Synced Data** to wipe all synchronized records on client & server hubs, or use **Disconnect / Revoke Token / Remove** per device.
