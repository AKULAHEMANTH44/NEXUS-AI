# NEXUS AI — UI Stability & Screen Jumping Fix Report

**Report Date:** 2026-12-17  
**Verification Verdict:** **ROOT CAUSE IDENTIFIED & FIXED — READY FOR USER VISUAL REVIEW (NO RENDER DEPLOYMENT PERFORMED)**

---

## 1. Root Cause Analysis

Inspection of `src/components/LocalBrainConversation.tsx`, `src/views/DashboardView.tsx`, `src/views/VoiceAssistantView.tsx`, `src/components/HolographicCore.tsx`, `src/modules/localAIManager/index.ts`, and `src/index.css` identified four compounding causes behind the severe dashboard jumping during streamed AI responses:

1. **Ancestor Viewport Scrolling via `Element.scrollIntoView()` (`LocalBrainConversation.tsx:100-103`):**
   - A `useEffect` depending on `[messages, streamingText]` executed `messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })` on **every streamed token**.
   - Per the CSSOM View specification, `scrollIntoView()` scrolls every scrollable ancestor up to `window`. Because `LocalBrainConversation` sits partway down `DashboardView`, every token queued competing smooth-scroll animations on the **entire browser window**, continuously pulling the user back even if they scrolled upward to read older messages or view sections below.
2. **Unbounded / Variable Chat Container Dimensions & Missing `min-h-0` (`LocalBrainConversation.tsx:171`, `VoiceAssistantView.tsx:378`):**
   - Compact Dashboard mode used `max-h-[500px]` without a fixed target height, causing the chat card to grow downward incrementally from empty state until reaching `500px`, shifting **Autonomous Workflow Starters** and **Recent Activity Audit Trail** during initial replies.
   - Full Voice Cockpit mode used `min-h-[560px]` with no upper height bound, forcing the composer downward and growing outer page height instead of scrolling internally.
   - The scrollable message container lacked `min-h-0`, `overscroll-contain`, and `overflow-anchor: none`, allowing boundary wheel scroll and Chromium scroll-anchoring nudges to shift outer page position.
3. **Adjacent Dashboard Height Mutations & Focus Jitter (`DashboardView.tsx`, `LocalBrainConversation.tsx`):**
   - When generation started/completed, `localAIStatus.statusMessage` inside Telemetry Card 1 wrapped between 1 and 2 lines directly above the chat panel, shifting everything below.
   - `Recent Activity Audit Trail` grew dynamically from `0` to `4` variable-height rows as `activityLogger.log()` entries fired per prompt/inference, shifting surrounding sections.
   - Hero `Active Response Card` expanded unboundedly on long text.
   - Toggling `disabled={isStreaming}` on the composer `<input>` blurred focus upon submission, while toggling `Send` vs `Stop` buttons and showing/hiding `tok/s` subtly jittered the composer bar.
4. **Full-History Re-Renders on Every Token:**
   - Every streamed token re-rendered all previous message bubbles in `messages.map(...)` and re-formatted `toLocaleTimeString()` across the full transcript.

---

## 2. Files Changed

| File | Summary of Changes |
| :--- | :--- |
| `src/utils/chatScroll.ts` *(new)* | Pure deterministic bottom-proximity detection (`isNearBottom`, `resolveAutoScrollOnUserScroll`), `shouldPinToBottom`, and container-only `pinContainerToBottom` (`scrollTop = scrollHeight`, zero `scrollIntoView()`). |
| `src/components/LocalBrainConversation.tsx` | Replaced `scrollIntoView` with `requestAnimationFrame`-coalesced container-only pinning + `shouldAutoScrollRef` tracking + floating non-shifting `Resume Live Stream` / `Jump to Latest` pill; fixed deterministic heights (`h-[min(500px,68dvh)]` compact / `h-[min(640px,74dvh)]` full); added `min-h-0`, `overscroll-contain`, `[contain:layout_style]`, `[overflow-anchor:none]`; memoized `MessageBubble` with `h-[1em]` cursor; switched composer `<input>` to `readOnly={isStreaming}` + `min-w-0 flex-1` + `focus({ preventScroll: true })`; reserved `min-w-[84px]` button and `min-h-[24px]` footer row. |
| `src/views/DashboardView.tsx` | Added `[overflow-anchor:none]` & `[contain:layout_style]` on sections; locked Telemetry Cards (`min-h-[136px]`, clamped `line-clamp-2 min-h-[2.25em]`); bounded Hero `Active Response Card` (`max-h-56 overflow-y-auto overscroll-contain`); stabilized Workflow Starter cards (`min-h-[152px]`) and Recent Activity Audit Trail (`min-h-[164px]` container, `h-[41px]` rows); switched Hero input to `readOnly={isProcessing}`. |
| `src/views/VoiceAssistantView.tsx` | Added `min-h-0` to `lg:col-span-7` grid wrapper around `LocalBrainConversation`. |
| `src/components/HolographicCore.tsx` | Wrapped in `React.memo`, stabilized subtext slot height (`min-h-[3.25rem]`), and added `prefers-reduced-motion: reduce` listener to render a clean static canvas frame instead of continuous 60fps rotation when reduced motion is preferred. |
| `src/components/Header.tsx` | Adjusted `lg:` nav link spacing (`gap-2.5 xl:gap-5`, `text-xs xl:text-sm`) for cleaner fit on smaller laptops and applied `motion-safe:animate-pulse` on the Reset Emergency Stop button. |
| `src/index.css` | Set `html, body { overflow-anchor: none; }` and `@media (prefers-reduced-motion: reduce)` smooth-scroll suppression. |
| `src/modules/localAIManager/index.ts` | Wired `activeAbortController` inside `streamDemoResponse` so Stop / interruption halts demo streaming cleanly just like live Ollama streaming. |
| `tests/phase10.test.ts` | Added 4 dedicated UI stability & responsive regression tests (`UI Stability 1` through `UI Stability 7`). |

---

## 3. Verification Results

| Check | Command Executed | Result | Details |
| :--- | :--- | :--- | :--- |
| **TypeScript Check** | `npm run lint` (`tsc --noEmit`) | **PASS** | 0 errors across all source modules, views, components, and tests |
| **Automated Test Suite** | `npm test` (`tsx --test tests/phase10.test.ts`) | **PASS (14/14)** | All 10 existing security/remediation tests + 4 UI stability & scroll tests passed |
| **Production Build** | `npm run build` | **PASS** | Built Vite frontend (`dist/`) and Node ESM server (`server.js`) cleanly |
| **`scrollIntoView` Check** | `grep -rnIE 'scrollIntoView' src/` | **PASS** | Zero active calls remain anywhere in `src/` |

---

## 4. Remaining Limitations

- **Live Browser & Multi-Viewport Manual Review Pending:** Automated verification runs via TypeScript, Vite/esbuild bundling, and Node `tsx --test` assertions on pure scroll state helpers and source invariants rather than a live Chromium/Firefox DOM engine. Physical visual confirmation during real Ollama streaming on Windows desktop, laptop, tablet, and mobile viewports is recommended during your review.
- **No Render Deployment Performed:** Local edits and production bundle compilation only; nothing was deployed to Render.
