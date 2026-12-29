/**
 * Pure Manual Screen Redaction Geometry & Pixel-Masking Helpers
 * Used by screenIntelligence and automated regression tests without requiring DOM canvas globals.
 */

export interface ManualRedactionRegion {
  id: string;
  label: string;
  /** Normalized horizontal origin [0..1] */
  x: number;
  /** Normalized vertical origin [0..1] */
  y: number;
  /** Normalized width (0..1] */
  width: number;
  /** Normalized height (0..1] */
  height: number;
}

export interface PixelRedactionReport {
  maskedPixels: number;
  regionCount: number;
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

/**
 * Normalizes pointer drag coordinates into a bounded [0..1] redaction region.
 * Returns null if the selection is trivially small (< 1% width or height) to avoid accidental clicks.
 */
export function normalizeRedactionRegion(params: {
  id?: string;
  label?: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}): ManualRedactionRegion | null {
  const x1 = clamp01(Math.min(params.startX, params.endX));
  const y1 = clamp01(Math.min(params.startY, params.endY));
  const x2 = clamp01(Math.max(params.startX, params.endX));
  const y2 = clamp01(Math.max(params.startY, params.endY));

  const width = Number((x2 - x1).toFixed(4));
  const height = Number((y2 - y1).toFixed(4));

  if (width < 0.01 || height < 0.01) {
    return null;
  }

  return {
    id: params.id || `redact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: (params.label || 'Manual Redaction Zone').trim().slice(0, 60),
    x: Number(x1.toFixed(4)),
    y: Number(y1.toFixed(4)),
    width,
    height,
  };
}

/**
 * Scales a normalized [0..1] region into clamped integer pixel bounds for an image.
 */
export function scaleRedactionRegionToPixels(
  region: ManualRedactionRegion,
  imgWidth: number,
  imgHeight: number
): { pxX: number; pxY: number; pxW: number; pxH: number } {
  const safeW = Math.max(1, Math.floor(imgWidth));
  const safeH = Math.max(1, Math.floor(imgHeight));
  const pxX = Math.max(0, Math.min(safeW - 1, Math.floor(clamp01(region.x) * safeW)));
  const pxY = Math.max(0, Math.min(safeH - 1, Math.floor(clamp01(region.y) * safeH)));
  const maxX = Math.max(pxX + 1, Math.min(safeW, Math.ceil(clamp01(region.x + region.width) * safeW)));
  const maxY = Math.max(pxY + 1, Math.min(safeH, Math.ceil(clamp01(region.y + region.height) * safeH)));
  return {
    pxX,
    pxY,
    pxW: maxX - pxX,
    pxH: maxY - pxY,
  };
}

/**
 * Destructively overwrites RGBA image buffer pixels inside every manual redaction box
 * with opaque dark slate mask pixels (15, 23, 42, 255).
 * Leaves all pixels outside the redaction boxes untouched.
 */
export function applyRedactionRegionsToRgbaBuffer(
  rgba: Uint8ClampedArray,
  imgWidth: number,
  imgHeight: number,
  regions: ManualRedactionRegion[]
): PixelRedactionReport {
  if (!regions || regions.length === 0 || imgWidth <= 0 || imgHeight <= 0) {
    return { maskedPixels: 0, regionCount: 0 };
  }

  let maskedPixels = 0;
  const maskedIndices = new Set<number>();

  for (const region of regions) {
    const { pxX, pxY, pxW, pxH } = scaleRedactionRegionToPixels(region, imgWidth, imgHeight);
    for (let y = pxY; y < pxY + pxH; y++) {
      for (let x = pxX; x < pxX + pxW; x++) {
        const pixelIndex = y * imgWidth + x;
        const offset = pixelIndex * 4;
        if (offset + 3 < rgba.length) {
          rgba[offset] = 15;
          rgba[offset + 1] = 23;
          rgba[offset + 2] = 42;
          rgba[offset + 3] = 255;
          if (!maskedIndices.has(pixelIndex)) {
            maskedIndices.add(pixelIndex);
            maskedPixels++;
          }
        }
      }
    }
  }

  return {
    maskedPixels,
    regionCount: regions.length,
  };
}

/**
 * Enforces explicit user privacy confirmation before sending any screenshot to local vision Q&A.
 */
export function validateVisionPrivacyGate(params: {
  hasImage: boolean;
  pendingRegionsCount: number;
  privacyShieldConfirmed: boolean;
}): { allowed: boolean; reason?: string } {
  if (!params.hasImage) {
    return {
      allowed: false,
      reason: 'No active screenshot selected for visual analysis.',
    };
  }
  if (params.pendingRegionsCount > 0) {
    return {
      allowed: false,
      reason: `You have ${params.pendingRegionsCount} unapplied manual redaction zone(s). Click "Apply Redaction to Image" (or clear the pending zones) before running visual analysis.`,
    };
  }
  if (!params.privacyShieldConfirmed) {
    return {
      allowed: false,
      reason: 'Explicit privacy confirmation required: confirm sensitive data is manually redacted or safe to analyze locally before querying the vision model.',
    };
  }
  return { allowed: true };
}
