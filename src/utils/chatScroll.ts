/**
 * Deterministic Chat Scroll Helpers
 * Keeps scrolling strictly inside the conversation scroll container rather than calling
 * Element.scrollIntoView() (which cascades to ancestor scrollable containers and window).
 */

export interface ScrollMetrics {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

export const AUTO_SCROLL_BOTTOM_THRESHOLD_PX = 64;

export function getDistanceFromBottom(metrics: ScrollMetrics): number {
  const raw = metrics.scrollHeight - metrics.clientHeight - metrics.scrollTop;
  return Number.isFinite(raw) ? Math.max(0, raw) : 0;
}

export function isNearBottom(
  metrics: ScrollMetrics,
  thresholdPx: number = AUTO_SCROLL_BOTTOM_THRESHOLD_PX
): boolean {
  return getDistanceFromBottom(metrics) <= Math.max(0, thresholdPx);
}

/**
 * Evaluates whether auto-scroll should remain active after a user-initiated scroll.
 * Scrolling upward past `thresholdPx` immediately pauses auto-scroll; returning near
 * the bottom resumes it cleanly.
 */
export function resolveAutoScrollOnUserScroll(
  metrics: ScrollMetrics,
  thresholdPx: number = AUTO_SCROLL_BOTTOM_THRESHOLD_PX
): boolean {
  return isNearBottom(metrics, thresholdPx);
}

export function shouldPinToBottom(params: {
  shouldAutoScroll: boolean;
  isStreaming: boolean;
  hasNewContent: boolean;
}): boolean {
  if (!params.shouldAutoScroll) {
    return false;
  }
  return params.isStreaming || params.hasNewContent;
}

/**
 * Pins only the target scrollable container via scrollTop without invoking
 * Element.scrollIntoView() or mutating ancestor window scroll coordinates.
 */
export function pinContainerToBottom(
  container: { scrollTop: number; scrollHeight: number } | null | undefined
): boolean {
  if (!container) {
    return false;
  }
  const targetTop = Math.max(0, container.scrollHeight);
  if (Math.abs(container.scrollTop - targetTop) > 1) {
    container.scrollTop = targetTop;
  }
  return true;
}
