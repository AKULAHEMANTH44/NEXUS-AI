# NEXUS AI — Cross-Platform Compatibility Report

**Audit Principle:** Never claim that browser-based code can independently control any desktop or mobile operating system. Every capability below is classified strictly from actual repository code inspection.

---

## 1. Platform Support Matrix

| Platform | Runtime Tier | What Works in Browser Today | Requires Local Desktop Companion (`server.ts`) | Requires Future Native App | Verification Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Windows 10 / 11** (Chrome, Edge, Firefox) | Desktop Web + Optional Local Daemon | React SPA, IndexedDB (`nexus_local_brain_db`), `localStorage`, Web Speech STT/TTS (Chromium/Edge best), `getDisplayMedia` screen capture, direct `http://localhost:11434` Ollama (`OLLAMA_ORIGINS="*"`), `/api/mcp/server` | Real `sys.info`, `fs.list`, `fs.read`, `fs.create`, `fs.mkdir` inside user home dir when `server.ts` runs locally on workstation; `app.open` & `notify.send` are **simulated** | Dedicated Windows installer/tray app (`Tauri`/`Electron`) for global hotkeys, real app launching, native toast notifications | Code verified; **Not manually tested on Windows hardware** |
| **macOS** (Chrome, Edge, Safari) | Desktop Web + Optional Local Daemon | React SPA, IndexedDB, Web Speech (Safari dictation / Chromium STT), `getDisplayMedia`, local Ollama (Safari blocks `https -> http://localhost` mixed content on hosted Render URLs unless run locally) | Same Node local daemon constraints when running `server.ts` locally (`fs.*` inside home dir, `sys.info`); `app.open` & `notify.send` **simulated** | Native macOS `.dmg` helper for ScreenCaptureKit, Accessibility, native Notification Center & hotkeys | Code verified; **Not manually tested on macOS** |
| **Linux** (Ubuntu, Fedora, etc.) | Desktop Web + Optional Local Daemon | React SPA, IndexedDB, Chrome/Firefox TTS & `getDisplayMedia` (Wayland/X11 Portal), local Ollama (`http://localhost:11434`) | Real `sys.info` & home-confined `fs.*` via local `server.ts` (**Auto-Tested** on Linux container host); `app.open`/`notify.send` **simulated** | Native AppImage/Flatpak companion for DBus notifications & app launch | Backend HTTP & `fs` confinement **Auto-Tested** on Linux container; browser UI **Manual Required** |
| **Android 12+** (Chrome, Edge) | Mobile Browser Sandbox | Responsive Tailwind SPA, IndexedDB, mobile mic speech recognition/synthesis (browser-dependent), screenshot image upload, task handoff approvals | **Unavailable** (cannot run workstation companion on Android browser; remote cloud host locks `/api/companion/*`) | Native Android APK companion (MediaProjection, foreground services) — **Not Implemented** | Responsive layout verified in code; **Not tested on physical Android device** |
| **iPhone / iPad (iOS / iPadOS 16+)** (Safari) | Mobile Browser Sandbox | Responsive SPA, IndexedDB, Safari TTS & dictation, image upload, pairing/task handoff approvals; no `getDisplayMedia` screen capture in mobile Safari | **Unavailable** (iOS sandbox prohibits background daemons & local OS control) | Native Swift/iOS app (ReplayKit, Bonjour/local network extensions) — **Not Implemented** | Code verified; **Not tested on physical iPhone/iPad** |

---

## 2. Explicit Capability Demarcation

1. **Browser-Only Capabilities (Zero Companion Required):**
   - Holographic UI navigation, chat persistence (IndexedDB), memory/document search, demo simulator, Web Speech synthesis/recognition, screenshot file upload, desktop browser `getDisplayMedia` capture, and direct client fetch to user's own `localhost:11434` Ollama (where browser CORS allows).
2. **Local Desktop Companion Capabilities (Only When Running Server Locally, Not on Render):**
   - Implemented in `server.ts`: host hardware/OS summary (`sys.info`), directory listing (`fs.list`), 10 KB capped file reading (`fs.read`), non-overwriting file/folder creation (`fs.create`, `fs.mkdir`) confined strictly to `os.homedir()`.
   - Simulated in `server.ts`: application launch (`app.open`) and desktop notification (`notify.send`).
   - Not implemented: arbitrary shell execution, registry edits, background process killing, file deletion/overwriting, global hotkeys, or standalone `.exe`/`.dmg`/`.AppImage` installers.
3. **Mobile Browser Realities:**
   - Strictly respects iOS/Android OS sandboxes (`deviceManager` & `PLATFORM_CAPABILITY_MATRIX` explicitly state browser-only mobile scope and zero native mobile OS control).
