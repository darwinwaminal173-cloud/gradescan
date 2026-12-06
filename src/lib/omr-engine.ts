// ==============================================================================
// GradeScan - Advanced Computer Vision & OMR Recognition Engine
// High-Precision Fiducial Alignment, Auto-Capture & Optical Mark Scoring
// Pure TypeScript 3x3 Projective Homography & Local-Adaptive Bubble Analysis
// ==============================================================================

import { 
  Point, 
  SheetCornerMarkers, 
  BubbleCoordinate, 
  StudentIdBubbleCoordinate, 
  BubbleDetectionResult, 
  QuestionScanResult, 
  ScannedSheetData, 
  GradingEvaluation 
} from '@/types/omr';
import { Quiz, AnswerKey } from '@/types/database';

declare global {
  interface Window {
    cv: any;
    cvReady?: boolean;
  }
}

/**
 * Checks whether the OpenCV.js WebAssembly runtime is loaded and ready.
 */
export function isOpenCvReady(): boolean {
  return typeof window !== 'undefined' && !!window.cv && typeof window.cv.Mat === 'function';
}

// Canonical rectified dimensions for standard examination sheet
export const CANONICAL_WIDTH = 1000;
export const CANONICAL_HEIGHT = 1414; // ~1:1.414 standard A4 aspect ratio

// -----------------------------------------------------------------------------
// TEMPLATE COORDINATE GENERATORS
// -----------------------------------------------------------------------------

/**
 * Returns canonical coordinates for registration corner markers.
 * Standardized 35x35 black squares centered at 45px margins from edges.
 */
export function getCornerMarkerSpecs() {
  const marginX = 45;
  const marginY = 45;
  const size = 35; // width and height of solid black square

  return {
    topLeft: { x: marginX, y: marginY, size },
    topRight: { x: CANONICAL_WIDTH - marginX - size, y: marginY, size },
    bottomRight: { x: CANONICAL_WIDTH - marginX - size, y: CANONICAL_HEIGHT - marginY - size, size },
    bottomLeft: { x: marginX, y: CANONICAL_HEIGHT - marginY - size, size },
  };
}

/**
 * Returns exact centroids of the 4 registration corner markers in canonical space.
 * Used as destination anchors for 3x3 projective homography transformation.
 */
export function getCornerMarkerCentroids(): SheetCornerMarkers {
  return {
    topLeft: { x: 62.5, y: 62.5 },
    topRight: { x: 937.5, y: 62.5 },
    bottomRight: { x: 937.5, y: 1351.5 },
    bottomLeft: { x: 62.5, y: 1351.5 },
  };
}

export type IdentifierMode = 'student_id_5' | 'lrn_12';

/**
 * Computes exact canonical coordinates of the Student ID or LRN bubble grid.
 * - 'student_id_5': 5 columns (digits 0..4) and 10 rows (values 0..9) for standard Student ID
 * - 'lrn_12': 12 columns (digits 0..11) and 10 rows (values 0..9) for 12-digit DepEd LRN
 * Exactly synchronized with sheet-generator layout.
 */
export function getStudentIdBubbleCoordinates(mode: IdentifierMode = 'student_id_5'): StudentIdBubbleCoordinate[] {
  const coords: StudentIdBubbleCoordinate[] = [];

  if (mode === 'lrn_12') {
    // 12 columns for full DepEd LRN (columns 0..11, digits 0..9)
    const startX = 576;
    const startY = 175;
    const colSpacing = 28;
    const rowSpacing = 26;
    const radius = 7.5;

    for (let col = 0; col < 12; col++) {
      for (let digit = 0; digit <= 9; digit++) {
        const x = startX + col * colSpacing;
        const y = startY + digit * rowSpacing;
        coords.push({
          digitColumn: col,
          digitValue: digit,
          normX: x / CANONICAL_WIDTH,
          normY: y / CANONICAL_HEIGHT,
          normRadius: radius / CANONICAL_WIDTH,
        });
      }
    }
    return coords;
  }

  // 5 columns for standard Student ID (columns 0..4, digits 0..9)
  const startX = 650;
  const startY = 195;
  const colSpacing = 36;
  const rowSpacing = 28;
  const radius = 10;

  for (let col = 0; col < 5; col++) {
    for (let digit = 0; digit <= 9; digit++) {
      const x = startX + col * colSpacing;
      const y = startY + digit * rowSpacing;
      coords.push({
        digitColumn: col,
        digitValue: digit,
        normX: x / CANONICAL_WIDTH,
        normY: y / CANONICAL_HEIGHT,
        normRadius: radius / CANONICAL_WIDTH,
      });
    }
  }
  return coords;
}

/**
 * Computes exact canonical coordinates for question bubbles based on quiz question count & options.
 * Generates clean multi-column layouts:
 * - <= 25 questions: 1 column
 * - 26 to 50 questions: 2 columns
 * - 51 to 100 questions: 4 columns
 */
export function getQuestionBubbleCoordinates(totalQuestions: number, optionsCount: number = 4): BubbleCoordinate[] {
  const coords: BubbleCoordinate[] = [];
  const optionLabels = ['A', 'B', 'C', 'D', 'E'].slice(0, optionsCount);

  let numColumns = 1;
  if (totalQuestions > 50) numColumns = 4;
  else if (totalQuestions > 25) numColumns = 2;

  const questionsPerCol = Math.ceil(totalQuestions / numColumns);
  const startY = 480;
  const availableWidth = CANONICAL_WIDTH - 120;
  const colWidth = availableWidth / numColumns;
  const rowHeight = Math.min(32, (CANONICAL_HEIGHT - startY - 80) / questionsPerCol);
  const bubbleSpacing = 26;
  const radius = 9;

  for (let q = 1; q <= totalQuestions; q++) {
    const colIndex = Math.floor((q - 1) / questionsPerCol);
    const rowIndex = (q - 1) % questionsPerCol;

    const colStartX = 70 + colIndex * colWidth;
    const qLabelWidth = 35;
    const bubblesStartX = colStartX + qLabelWidth + 15;
    const y = startY + rowIndex * rowHeight;

    optionLabels.forEach((label, optIdx) => {
      const x = bubblesStartX + optIdx * bubbleSpacing;
      coords.push({
        questionNumber: q,
        optionIndex: optIdx,
        optionLabel: label,
        normX: x / CANONICAL_WIDTH,
        normY: y / CANONICAL_HEIGHT,
        normRadius: radius / CANONICAL_WIDTH,
      });
    });
  }

  return coords;
}

// -----------------------------------------------------------------------------
// IMAGE QUALITY, BLUR & LIGHTING DETECTION
// -----------------------------------------------------------------------------

/**
 * Estimates image sharpness using Laplacian variance on luminance.
 * Fast algorithm (< 3ms) that prevents blurry auto-captures.
 */
export function measureSharpness(ctx: CanvasRenderingContext2D, width: number, height: number): number {
  const step = 3;
  if (width < 3 || height < 3) return 0;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let y = 1; y < height - 1; y += step) {
    for (let x = 1; x < width - 1; x += step) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

      const iUp = ((y - 1) * width + x) * 4;
      const iDown = ((y + 1) * width + x) * 4;
      const iLeft = (y * width + (x - 1)) * 4;
      const iRight = (y * width + (x + 1)) * 4;

      const lumUp = 0.299 * data[iUp] + 0.587 * data[iUp + 1] + 0.114 * data[iUp + 2];
      const lumDown = 0.299 * data[iDown] + 0.587 * data[iDown + 1] + 0.114 * data[iDown + 2];
      const lumLeft = 0.299 * data[iLeft] + 0.587 * data[iLeft + 1] + 0.114 * data[iLeft + 2];
      const lumRight = 0.299 * data[iRight] + 0.587 * data[iRight + 1] + 0.114 * data[iRight + 2];

      const lap = Math.abs(4 * lum - (lumUp + lumDown + lumLeft + lumRight));
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }

  if (count === 0) return 0;
  const mean = sum / count;
  const variance = sumSq / count - mean * mean;
  return Math.round(variance);
}

/**
 * Evaluates illumination quality to detect poorly lit (shadows/dim) or overexposed frames.
 */
export function measureLightingQuality(ctx: CanvasRenderingContext2D, width: number, height: number): {
  avgLum: number;
  isPoorlyLit: boolean;
  isOverexposed: boolean;
  lightingQuality: 'good' | 'too_dark' | 'too_bright';
} {
  const step = 8;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  let lumSum = 0;
  let count = 0;

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      count++;
    }
  }

  const avgLum = lumSum / (count || 1);
  const isPoorlyLit = avgLum < 65;
  const isOverexposed = avgLum > 245;
  const lightingQuality = isPoorlyLit ? 'too_dark' : isOverexposed ? 'too_bright' : 'good';

  return { avgLum: Math.round(avgLum), isPoorlyLit, isOverexposed, lightingQuality };
}

// -----------------------------------------------------------------------------
// CORNER REGISTRATION MARKER DETECTION
// -----------------------------------------------------------------------------

interface MarkerCandidate {
  x: number;
  y: number;
  size: number;
  score: number;
}

/**
 * Attempts OpenCV-based contour fiducial detection when OpenCV.js is initialized.
 */
export function findCornersOpenCv(canvas: HTMLCanvasElement): SheetCornerMarkers | null {
  if (!isOpenCvReady()) return null;
  let src: any = null;
  let gray: any = null;
  let thresh: any = null;
  let contours: any = null;
  let hierarchy: any = null;

  try {
    const cv = window.cv;
    const width = canvas.width;
    const height = canvas.height;
    src = cv.imread(canvas);
    gray = new cv.Mat();
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

    thresh = new cv.Mat();
    cv.adaptiveThreshold(gray, thresh, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 25, 10);

    contours = new cv.MatVector();
    hierarchy = new cv.Mat();
    cv.findContours(thresh, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

    interface OpenCvCandidate {
      x: number;
      y: number;
      area: number;
      solidity: number;
      score: number;
    }

    const candidates: OpenCvCandidate[] = [];
    const baseSpan = Math.min(width, height);
    const expectedMarkerArea = (baseSpan * 0.035) * (baseSpan * 0.035);
    const minArea = (baseSpan * 0.012) * (baseSpan * 0.012);
    const maxArea = (baseSpan * 0.078) * (baseSpan * 0.078);

    for (let i = 0; i < contours.size(); i++) {
      const cnt = contours.get(i);
      try {
        const area = cv.contourArea(cnt);
        if (area >= minArea && area <= maxArea) {
          const rect = cv.boundingRect(cnt);
          const aspect = rect.width / (rect.height || 1);
          const rectArea = rect.width * rect.height;
          const solidity = rectArea > 0 ? area / rectArea : 0;
          if (aspect >= 0.65 && aspect <= 1.55 && solidity >= 0.60) {
            const moments = cv.moments(cnt);
            if (moments.m00 > 0) {
              const cx = moments.m10 / moments.m00;
              const cy = moments.m01 / moments.m00;
              const sizeRatio = Math.max(area, expectedMarkerArea) / Math.max(1, Math.min(area, expectedMarkerArea));
              const squareness = 1 - Math.min(0.4, Math.abs(1 - aspect) * 0.4);
              const score = (solidity * squareness) / (1 + Math.log2(Math.max(1, sizeRatio)) * 0.35);
              candidates.push({ x: cx, y: cy, area, solidity, score });
            }
          }
        }
      } finally {
        cnt.delete();
      }
    }

    if (candidates.length < 4) return null;

    const qW = width * 0.38;
    const qH = height * 0.38;
    const tlC = candidates.filter((c) => c.x <= qW && c.y <= qH);
    const trC = candidates.filter((c) => c.x >= width - qW && c.y <= qH);
    const brC = candidates.filter((c) => c.x >= width - qW && c.y >= height - qH);
    const blC = candidates.filter((c) => c.x <= qW && c.y >= height - qH);

    if (!tlC.length || !trC.length || !brC.length || !blC.length) {
      return null;
    }

    const pickCorner = (list: OpenCvCandidate[], rx: number, ry: number): OpenCvCandidate =>
      list.reduce((best, c) => {
        const cScore = c.score * (1000 / (Math.hypot(c.x - rx, c.y - ry) + 100));
        const bScore = best.score * (1000 / (Math.hypot(best.x - rx, best.y - ry) + 100));
        return cScore > bScore ? c : best;
      });

    const tl = pickCorner(tlC, 0, 0);
    const tr = pickCorner(trC, width, 0);
    const br = pickCorner(brC, width, height);
    const bl = pickCorner(blC, 0, height);

    // Reject wildly mismatched marker areas across the 4 corners (e.g., stray glyph vs solid square)
    const areas = [tl.area, tr.area, br.area, bl.area];
    const minPickedArea = Math.min(...areas);
    const maxPickedArea = Math.max(...areas);
    if (minPickedArea <= 0 || maxPickedArea / minPickedArea > 3.5) {
      return null;
    }

    const corners: SheetCornerMarkers = {
      topLeft: { x: tl.x, y: tl.y },
      topRight: { x: tr.x, y: tr.y },
      bottomRight: { x: br.x, y: br.y },
      bottomLeft: { x: bl.x, y: bl.y },
    };

    if (!validateCornersGeometry(corners, width, height)) {
      return null;
    }

    const ctx = canvas.getContext('2d');
    if (ctx && !verifySolidCornerMarkers(ctx, corners, width, height)) {
      return null;
    }

    return corners;
  } catch (err) {
    console.warn('[omr-engine] OpenCV corner extraction error, falling back:', err);
    return null;
  } finally {
    try { src?.delete?.(); } catch { /* ignore */ }
    try { gray?.delete?.(); } catch { /* ignore */ }
    try { thresh?.delete?.(); } catch { /* ignore */ }
    try { contours?.delete?.(); } catch { /* ignore */ }
    try { hierarchy?.delete?.(); } catch { /* ignore */ }
  }
}

/**
 * Verifies that all four detected corner coordinates sit on genuine solid dark fiducial squares
 * rather than hollow outlines, text glyphs, QR finder rings, or bright paper reflections.
 */
export function verifySolidCornerMarkers(
  ctx: CanvasRenderingContext2D,
  corners: SheetCornerMarkers,
  width: number,
  height: number
): boolean {
  const { topLeft: tl, topRight: tr, bottomRight: br, bottomLeft: bl } = corners;
  const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);

  // Estimate sheet scale from the shorter sheet side (875 canonical units between marker centers)
  const shortSpan = Math.min((topW + botW) / 2, (leftH + rightH) / 2);
  const markerHalf = Math.max(4, shortSpan * (17.5 / 875));
  const coreR = Math.max(2, Math.round(markerHalf * 0.55));
  const ringInner = Math.max(coreR + 3, Math.round(markerHalf * 1.65));
  const ringOuter = Math.max(ringInner + 4, Math.round(markerHalf * 2.6));

  const points = [tl, tr, br, bl];
  for (const pt of points) {
    const cx = Math.round(pt.x);
    const cy = Math.round(pt.y);
    if (cx < 0 || cx >= width || cy < 0 || cy >= height) return false;

    const x0 = Math.max(0, cx - ringOuter);
    const y0 = Math.max(0, cy - ringOuter);
    const x1 = Math.min(width, cx + ringOuter + 1);
    const y1 = Math.min(height, cy + ringOuter + 1);
    const rw = Math.max(1, x1 - x0);
    const rh = Math.max(1, y1 - y0);

    const data = ctx.getImageData(x0, y0, rw, rh).data;
    const coreSq = coreR * coreR;
    const ringMinSq = ringInner * ringInner;
    const ringMaxSq = ringOuter * ringOuter;

    let coreLumSum = 0;
    let coreCount = 0;
    const ringLums: number[] = [];
    const coreLums: number[] = [];

    for (let py = y0; py < y1; py++) {
      const dy = py - cy;
      const ly = py - y0;
      for (let px = x0; px < x1; px++) {
        const dx = px - cx;
        const dSq = dx * dx + dy * dy;
        const idx = (ly * rw + (px - x0)) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];

        if (dSq <= coreSq) {
          coreLumSum += lum;
          coreCount++;
          coreLums.push(lum);
        } else if (dSq >= ringMinSq && dSq <= ringMaxSq) {
          ringLums.push(lum);
        }
      }
    }

    if (coreCount < 4) return false;

    let localPaperLum = 220;
    if (ringLums.length > 0) {
      ringLums.sort((a, b) => a - b);
      localPaperLum = ringLums[Math.min(ringLums.length - 1, Math.floor(ringLums.length * 0.75))];
    }

    const coreMeanLum = coreLumSum / coreCount;
    const contrastDrop = localPaperLum - coreMeanLum;
    const darkThresh = Math.min(165, localPaperLum * 0.75);
    let darkCount = 0;
    for (const lum of coreLums) {
      if (lum < darkThresh) darkCount++;
    }
    const coreDarkRatio = darkCount / coreCount;

    if (coreMeanLum >= localPaperLum * 0.72 || contrastDrop < 28 || coreDarkRatio < 0.55) {
      return false;
    }
  }

  return true;
}

/**
 * Validates quadrilateral geometry and topological ordering of detected corners.
 */
export function validateCornersGeometry(corners: SheetCornerMarkers, width: number, height: number): boolean {
  const { topLeft: tl, topRight: tr, bottomRight: br, bottomLeft: bl } = corners;

  const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);

  // Must have minimum width and height (at least 25% of frame)
  if (topW < width * 0.25 || botW < width * 0.25 || leftH < height * 0.25 || rightH < height * 0.25) {
    return false;
  }

  // Must obey topological order: tl left of tr, bl left of br, tl above bl, tr above br
  if (tl.x >= tr.x || bl.x >= br.x || tl.y >= bl.y || tr.y >= br.y) {
    return false;
  }

  // Opposite edges must stay within realistic perspective keystone bounds
  const widthSymmetry = Math.min(topW, botW) / Math.max(topW, botW || 1);
  const heightSymmetry = Math.min(leftH, rightH) / Math.max(leftH, rightH || 1);
  if (widthSymmetry < 0.55 || heightSymmetry < 0.55) {
    return false;
  }

  // Convex quadrilateral check (clockwise screen order: tl -> tr -> br -> bl)
  const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  if (cross(tl, tr, br) <= 0 || cross(tr, br, bl) <= 0 || cross(br, bl, tl) <= 0 || cross(bl, tl, tr) <= 0) {
    return false;
  }

  // Sheet aspect ratio H/W should match A4/Letter portrait [0.85..2.20] or 90/270 deg landscape [0.45..0.85)
  const avgW = (topW + botW) / 2;
  const avgH = (leftH + rightH) / 2;
  const aspect = avgH / (avgW || 1);

  if (aspect < 0.45 || aspect > 2.20) {
    return false;
  }

  return true;
}

/**
 * Rotates corner correspondences -90 degrees when a detected sheet quad is wider than tall
 * (90° CW or 270° CW / 90° CCW landscape capture) so warping preserves A4/Letter portrait
 * proportions without stretching; subsequent 180° inversion check resolves CW vs CCW.
 */
export function orientCornersForCanonical(corners: SheetCornerMarkers): SheetCornerMarkers {
  const topW = Math.hypot(corners.topRight.x - corners.topLeft.x, corners.topRight.y - corners.topLeft.y);
  const botW = Math.hypot(corners.bottomRight.x - corners.bottomLeft.x, corners.bottomRight.y - corners.bottomLeft.y);
  const leftH = Math.hypot(corners.bottomLeft.x - corners.topLeft.x, corners.bottomLeft.y - corners.topLeft.y);
  const rightH = Math.hypot(corners.bottomRight.x - corners.topRight.x, corners.bottomRight.y - corners.topRight.y);

  const avgW = (topW + botW) / 2;
  const avgH = (leftH + rightH) / 2;

  if (avgW > avgH * 1.08) {
    return {
      topLeft: corners.topRight,
      topRight: corners.bottomRight,
      bottomRight: corners.bottomLeft,
      bottomLeft: corners.topLeft,
    };
  }
  return corners;
}

/**
 * Searches the 4 outer corner quadrants of the video frame or photo for the solid black square fiducials.
 * Uses OpenCV.js when available, validating all four solid markers before accepting and safely
 * falling back to local quadrant-adaptive native detection on failure.
 */
export function findRegistrationCorners(
  ctx: CanvasRenderingContext2D, 
  width: number, 
  height: number
): SheetCornerMarkers | null {
  // 1. If OpenCV is ready and canvas is accessible, try OpenCV contour detection first
  if (ctx.canvas && isOpenCvReady()) {
    const cvCorners = findCornersOpenCv(ctx.canvas);
    if (
      cvCorners &&
      validateCornersGeometry(cvCorners, width, height) &&
      verifySolidCornerMarkers(ctx, cvCorners, width, height)
    ) {
      return cvCorners;
    }
    console.warn('[omr-engine] OpenCV corner detection failed validation, falling back to native detector.');
  }

  // 2. Native quadrant-adaptive thresholding engine
  const nativeCorners = findRegistrationCornersNative(ctx, width, height);
  if (
    nativeCorners &&
    validateCornersGeometry(nativeCorners, width, height) &&
    verifySolidCornerMarkers(ctx, nativeCorners, width, height)
  ) {
    return nativeCorners;
  }
  return null;
}

/**
 * Native pure TypeScript corner fiducial detector with local quadrant adaptive thresholding.
 */
export function findRegistrationCornersNative(
  ctx: CanvasRenderingContext2D, 
  width: number, 
  height: number
): SheetCornerMarkers | null {
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Expected marker size range in current frame
  // Markers are 35px per 1000px short sheet span (~3.5% of min(width, height))
  const shortSide = Math.min(width, height);
  const expectedSize = Math.max(10, Math.round(shortSide * 0.035));
  const minSize = Math.max(5, Math.round(expectedSize * 0.4));
  const maxSize = Math.round(expectedSize * 2.5);
  const edgePad = Math.max(2, Math.min(8, Math.round(shortSide * 0.005)));

  // Quadrant boundaries: outer 36% of frame gives ample margin for rotation and perspective tilt
  const qW = Math.floor(width * 0.36);
  const qH = Math.floor(height * 0.36);

  // Helper to scan a specific corner quadrant and find the best matching solid square marker
  function findBestMarkerInROI(
    minX: number, maxX: number, 
    minY: number, maxY: number, 
    cornerType: 'tl' | 'tr' | 'br' | 'bl'
  ): Point | null {
    // 1. Compute local quadrant average luminance for adaptive threshold
    let quadLumSum = 0;
    let quadCount = 0;
    const lumStep = 6;
    for (let sy = minY; sy < maxY; sy += lumStep) {
      for (let sx = minX; sx < maxX; sx += lumStep) {
        const i = (sy * width + sx) * 4;
        quadLumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        quadCount++;
      }
    }
    const quadAvgLum = quadLumSum / (quadCount || 1);
    const localDarkThresh = Math.max(32, Math.min(140, quadAvgLum * 0.60));

    const roiW = maxX - minX;
    const roiH = maxY - minY;
    const visited = new Uint8Array(roiW * roiH);
    const candidates: MarkerCandidate[] = [];
    const step = 2;

    for (let y = 0; y < roiH; y += step) {
      for (let x = 0; x < roiW; x += step) {
        const vIdx = y * roiW + x;
        if (visited[vIdx]) continue;

        const gx = minX + x;
        const gy = minY + y;
        const i = (gy * width + gx) * 4;
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

        if (lum < localDarkThresh) {
          // Connected component flood fill for solid fiducial marker
          let count = 0;
          let sumX = 0;
          let sumY = 0;
          let minBx = gx, maxBx = gx, minBy = gy, maxBy = gy;

          const stack = [x, y];
          visited[vIdx] = 1;

          while (stack.length > 0) {
            const cy = stack.pop()!;
            const cx = stack.pop()!;

            const curGx = minX + cx;
            const curGy = minY + cy;
            count++;
            sumX += curGx;
            sumY += curGy;
            if (curGx < minBx) minBx = curGx;
            if (curGx > maxBx) maxBx = curGx;
            if (curGy < minBy) minBy = curGy;
            if (curGy > maxBy) maxBy = curGy;

            const neighbors = [
              [cx + 2, cy],
              [cx - 2, cy],
              [cx, cy + 2],
              [cx, cy - 2],
            ];

            for (let n = 0; n < 4; n++) {
              const nx = neighbors[n][0];
              const ny = neighbors[n][1];
              if (nx >= 0 && nx < roiW && ny >= 0 && ny < roiH) {
                const nIdx = ny * roiW + nx;
                if (!visited[nIdx]) {
                  visited[nIdx] = 1;
                  const ngx = minX + nx;
                  const ngy = minY + ny;
                  const nI = (ngy * width + ngx) * 4;
                  const nLum = 0.299 * data[nI] + 0.587 * data[nI + 1] + 0.114 * data[nI + 2];
                  if (nLum < localDarkThresh + 18) {
                    stack.push(nx, ny);
                  }
                }
              }
            }
          }

          const bW = maxBx - minBx + 1;
          const bH = maxBy - minBy + 1;

          if (bW >= minSize && bW <= maxSize && bH >= minSize && bH <= maxSize) {
            const aspect = bW / (bH || 1);
            if (aspect >= 0.55 && aspect <= 1.8) {
              const area = bW * bH;
              const pixelArea = count * 4;
              const fillDensity = pixelArea / area;

              if (fillDensity > 0.35 && pixelArea >= minSize * minSize * 0.4) {
                const cx = sumX / count;
                const cy = sumY / count;

                let distToCorner = 0;
                if (cornerType === 'tl') distToCorner = Math.hypot(cx - 0, cy - 0);
                else if (cornerType === 'tr') distToCorner = Math.hypot(cx - width, cy - 0);
                else if (cornerType === 'br') distToCorner = Math.hypot(cx - width, cy - height);
                else if (cornerType === 'bl') distToCorner = Math.hypot(cx - 0, cy - height);

                const sizeDev = Math.abs((bW + bH) / 2 - expectedSize) / expectedSize;
                const squareness = 1 - Math.min(0.4, Math.abs(1 - aspect) * 0.35);
                const score = (1000 / (distToCorner + 80)) * (1 - sizeDev * 0.25) * (fillDensity * fillDensity) * squareness;
                candidates.push({ x: cx, y: cy, size: (bW + bH) / 2, score });
              }
            }
          }
        }
      }
    }

    if (candidates.length === 0) return null;
    // Return candidate with highest score
    candidates.sort((a, b) => b.score - a.score);
    return { x: candidates[0].x, y: candidates[0].y };
  }

  // Detect 4 corner centroids in their respective quadrants
  const tl = findBestMarkerInROI(edgePad, qW, edgePad, qH, 'tl');
  const tr = findBestMarkerInROI(width - qW, width - edgePad, edgePad, qH, 'tr');
  const br = findBestMarkerInROI(width - qW, width - edgePad, height - qH, height - edgePad, 'br');
  const bl = findBestMarkerInROI(edgePad, qW, height - qH, height - edgePad, 'bl');

  if (!tl || !tr || !br || !bl) {
    return null;
  }

  const corners: SheetCornerMarkers = {
    topLeft: tl,
    topRight: tr,
    bottomRight: br,
    bottomLeft: bl,
  };

  return validateCornersGeometry(corners, width, height) ? corners : null;
}

// -----------------------------------------------------------------------------
// PURE TYPESCRIPT 3x3 PROJECTIVE HOMOGRAPHY RECTIFICATION (WARP)
// -----------------------------------------------------------------------------

/**
 * Solves an 8x8 linear system using Gaussian elimination with partial pivoting.
 */
function solve8x8(A: number[][], b: number[]): number[] | null {
  const n = 8;
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
    }
    const tmpA = A[i]; A[i] = A[maxRow]; A[maxRow] = tmpA;
    const tmpB = b[i]; b[i] = b[maxRow]; b[maxRow] = tmpB;

    const pivot = A[i][i];
    if (Math.abs(pivot) < 1e-11) return null;

    for (let k = i + 1; k < n; k++) {
      const factor = A[k][i] / pivot;
      for (let j = i; j < n; j++) {
        A[k][j] -= factor * A[i][j];
      }
      b[k] -= factor * b[i];
    }
  }

  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i];
    for (let j = i + 1; j < n; j++) {
      sum -= A[i][j] * x[j];
    }
    x[i] = sum / A[i][i];
  }
  return x;
}

/**
 * Computes the 3x3 homography matrix coefficients [h0..h7] mapping destination canonical coordinates (u, v)
 * backward to source image coordinates (x, y) with sub-pixel precision.
 */
export function computeHomographyCoefficients(
  dstPts: { u: number; v: number }[],
  srcPts: { x: number; y: number }[]
): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const u = dstPts[i].u;
    const v = dstPts[i].v;
    const x = srcPts[i].x;
    const y = srcPts[i].y;

    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    b.push(x);

    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    b.push(y);
  }

  return solve8x8(A, b);
}

/**
 * Pure TypeScript projective homography warp with bilinear subpixel interpolation.
 * Rectifies rotated, skewed, or perspective-distorted answer sheets into the standard 1000x1414 canonical canvas.
 * Zero external dependencies — runs on any browser, mobile WebView, or desktop offline.
 */
export function pureHomographyWarp(
  sourceCanvas: HTMLCanvasElement, 
  corners: SheetCornerMarkers, 
  destCanvas: HTMLCanvasElement
): void {
  destCanvas.width = CANONICAL_WIDTH;
  destCanvas.height = CANONICAL_HEIGHT;
  const destCtx = destCanvas.getContext('2d');
  const srcCtx = sourceCanvas.getContext('2d');
  if (!destCtx || !srcCtx) return;

  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

  const dstImgData = destCtx.createImageData(CANONICAL_WIDTH, CANONICAL_HEIGHT);
  const dstData = dstImgData.data;

  const canonicalCentroids = getCornerMarkerCentroids();
  const dstCorners = [
    { u: canonicalCentroids.topLeft.x, v: canonicalCentroids.topLeft.y },
    { u: canonicalCentroids.topRight.x, v: canonicalCentroids.topRight.y },
    { u: canonicalCentroids.bottomRight.x, v: canonicalCentroids.bottomRight.y },
    { u: canonicalCentroids.bottomLeft.x, v: canonicalCentroids.bottomLeft.y },
  ];

  const srcCorners = [
    corners.topLeft,
    corners.topRight,
    corners.bottomRight,
    corners.bottomLeft,
  ];

  const h = computeHomographyCoefficients(dstCorners, srcCorners);
  if (!h) {
    destCtx.drawImage(sourceCanvas, 0, 0, CANONICAL_WIDTH, CANONICAL_HEIGHT);
    return;
  }

  const [h0, h1, h2, h3, h4, h5, h6, h7] = h;

  for (let v = 0; v < CANONICAL_HEIGHT; v++) {
    let w = h6 * 0 + h7 * v + 1;
    let xw = h0 * 0 + h1 * v + h2;
    let yw = h3 * 0 + h4 * v + h5;
    const rowOffset = v * CANONICAL_WIDTH;

    for (let u = 0; u < CANONICAL_WIDTH; u++) {
      const invW = 1 / w;
      const sx = xw * invW;
      const sy = yw * invW;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dstIdx = (rowOffset + u) * 4;

      if (x0 >= 0 && x0 < srcW - 1 && y0 >= 0 && y0 < srcH - 1) {
        const fx = sx - x0;
        const fy = sy - y0;
        const fx1 = 1 - fx;
        const fy1 = 1 - fy;

        const idx00 = (y0 * srcW + x0) * 4;
        const idx10 = idx00 + 4;
        const idx01 = idx00 + srcW * 4;
        const idx11 = idx01 + 4;

        dstData[dstIdx] = Math.round(fy1 * (fx1 * srcData[idx00] + fx * srcData[idx10]) + fy * (fx1 * srcData[idx01] + fx * srcData[idx11]));
        dstData[dstIdx + 1] = Math.round(fy1 * (fx1 * srcData[idx00 + 1] + fx * srcData[idx10 + 1]) + fy * (fx1 * srcData[idx01 + 1] + fx * srcData[idx11 + 1]));
        dstData[dstIdx + 2] = Math.round(fy1 * (fx1 * srcData[idx00 + 2] + fx * srcData[idx10 + 2]) + fy * (fx1 * srcData[idx01 + 2] + fx * srcData[idx11 + 2]));
        dstData[dstIdx + 3] = 255;
      } else {
        dstData[dstIdx] = 255;
        dstData[dstIdx + 1] = 255;
        dstData[dstIdx + 2] = 255;
        dstData[dstIdx + 3] = 255;
      }

      w += h6;
      xw += h0;
      yw += h3;
    }
  }

  destCtx.putImageData(dstImgData, 0, 0);
}

/**
 * Warps the quadrilateral defined by the 4 corners into standard canonical dimensions.
 * Uses OpenCV.js warpPerspective when available, or our pure TypeScript projective homography engine.
 */
export function warpSheetToCanonical(
  sourceCanvas: HTMLCanvasElement, 
  corners: SheetCornerMarkers, 
  destCanvas: HTMLCanvasElement
): void {
  destCanvas.width = CANONICAL_WIDTH;
  destCanvas.height = CANONICAL_HEIGHT;

  const canonicalCentroids = getCornerMarkerCentroids();

  // 1. Check if OpenCV is loaded and available
  if (typeof window !== 'undefined' && window.cv && window.cv.matFromArray && window.cv.warpPerspective) {
    try {
      const cv = window.cv;
      const srcMat = cv.imread(sourceCanvas);
      const dstMat = new cv.Mat();
      const dsize = new cv.Size(CANONICAL_WIDTH, CANONICAL_HEIGHT);

      const srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
        corners.topLeft.x, corners.topLeft.y,
        corners.topRight.x, corners.topRight.y,
        corners.bottomRight.x, corners.bottomRight.y,
        corners.bottomLeft.x, corners.bottomLeft.y,
      ]);

      const dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
        canonicalCentroids.topLeft.x, canonicalCentroids.topLeft.y,
        canonicalCentroids.topRight.x, canonicalCentroids.topRight.y,
        canonicalCentroids.bottomRight.x, canonicalCentroids.bottomRight.y,
        canonicalCentroids.bottomLeft.x, canonicalCentroids.bottomLeft.y,
      ]);

      const M = cv.getPerspectiveTransform(srcTri, dstTri);
      cv.warpPerspective(srcMat, dstMat, M, dsize, cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
      cv.imshow(destCanvas, dstMat);

      srcMat.delete();
      dstMat.delete();
      srcTri.delete();
      dstTri.delete();
      M.delete();
      return;
    } catch (e) {
      console.warn('OpenCV warpPerspective fallback to pure TypeScript homography:', e);
    }
  }

  // 2. Pure TypeScript Homography Warp with Bilinear Subpixel Sampling
  pureHomographyWarp(sourceCanvas, corners, destCanvas);
}

// -----------------------------------------------------------------------------
// BUBBLE FILL SAMPLING & OMR RECOGNITION
// -----------------------------------------------------------------------------

/**
 * Samples the darkness ratio inside a circular bubble on the rectified canvas.
 * Compares inner bubble against surrounding paper baseline to normalize against shadows and uneven lighting.
 */
export function sampleBubbleFill(
  ctx: CanvasRenderingContext2D, 
  centerX: number, 
  centerY: number, 
  radius: number
): { fillRatio: number; contrast: number; rawMeanLum: number; basePaperLum: number } {
  const r = Math.max(2, Math.round(radius));
  const cx = Math.round(centerX);
  const cy = Math.round(centerY);

  // Sample bounding box of the bubble plus outer baseline paper ring (clamped safely to canvas bounds)
  const sampleR = r + 4;
  const maxW = ctx.canvas?.width || CANONICAL_WIDTH;
  const maxH = ctx.canvas?.height || CANONICAL_HEIGHT;
  const readX0 = Math.max(0, cx - sampleR);
  const readY0 = Math.max(0, cy - sampleR);
  const readX1 = Math.min(maxW, cx + sampleR);
  const readY1 = Math.min(maxH, cy + sampleR);
  const readW = Math.max(1, readX1 - readX0);
  const readH = Math.max(1, readY1 - readY0);

  const imgData = ctx.getImageData(readX0, readY0, readW, readH);
  const data = imgData.data;

  const innerThresholdSq = (r * 0.72) * (r * 0.72);
  const glyphInnerRadiusSq = (r * 0.40) * (r * 0.40);
  const outerMinSq = (r + 2) * (r + 2);
  const outerMaxSq = sampleR * sampleR;

  let innerLumSum = 0;
  let innerTotalPixels = 0;
  const outerLums: number[] = [];

  // First pass: measure inner luminance and collect outer local paper pixels
  for (let py = readY0; py < readY1; py++) {
    const dy = py - cy;
    const localY = py - readY0;
    for (let px = readX0; px < readX1; px++) {
      const dx = px - cx;
      const distSq = dx * dx + dy * dy;
      const localX = px - readX0;
      const idx = (localY * readW + localX) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];

      if (distSq <= innerThresholdSq) {
        innerLumSum += lum;
        innerTotalPixels++;
      } else if (distSq >= outerMinSq && distSq <= outerMaxSq) {
        outerLums.push(lum);
      }
    }
  }

  // Use 75th percentile of outer ring so slight student over-shading or adjacent strokes
  // cannot drag down the local paper baseline luminance.
  let basePaperLum = 220;
  if (outerLums.length > 0) {
    outerLums.sort((a, b) => a - b);
    basePaperLum = outerLums[Math.min(outerLums.length - 1, Math.floor(outerLums.length * 0.75))];
  }
  const meanInnerLum = innerTotalPixels > 0 ? innerLumSum / innerTotalPixels : basePaperLum;

  // Second pass: measure both binary dark ratio and continuous annular luminance contrast.
  // Evaluating the outer interior annulus (outside center glyph A-E / 0-9) ensures:
  // 1. Blank dark printed letters in the center do not outscore lighter graphite pencil marks.
  // 2. Real HB/No.2 pencil marks with moderate gray reflectance are still captured accurately.
  const localDarkDelta = Math.max(20, basePaperLum * 0.17);
  const markThresh = Math.max(30, basePaperLum - localDarkDelta);

  let innerDarkPixels = 0;
  let annularPixels = 0;
  let annularDarkPixels = 0;
  let annularLumSum = 0;
  let annularSoftSum = 0;
  let centerPixels = 0;
  let centerDarkPixels = 0;
  let centerLumSum = 0;
  const noiseFloor = Math.max(12, basePaperLum * 0.08);
  const softSpan = Math.max(28, basePaperLum * 0.28);

  for (let py = readY0; py < readY1; py++) {
    const dy = py - cy;
    const localY = py - readY0;
    for (let px = readX0; px < readX1; px++) {
      const dx = px - cx;
      const distSq = dx * dx + dy * dy;
      if (distSq <= innerThresholdSq) {
        const localX = px - readX0;
        const idx = (localY * readW + localX) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        const isDark = lum < markThresh;
        if (isDark) innerDarkPixels++;

        if (distSq > glyphInnerRadiusSq) {
          annularPixels++;
          annularLumSum += lum;
          if (isDark) annularDarkPixels++;
          const drop = basePaperLum - lum;
          if (drop > noiseFloor) {
            annularSoftSum += Math.min(1, (drop - noiseFloor) / softSpan);
          }
        } else {
          centerPixels++;
          centerLumSum += lum;
          if (isDark) centerDarkPixels++;
        }
      }
    }
  }

  const darkRatio = innerTotalPixels > 0 ? innerDarkPixels / innerTotalPixels : 0;
  const annularDarkRatio = annularPixels > 0 ? annularDarkPixels / annularPixels : darkRatio;
  const annularMeanLum = annularPixels > 0 ? annularLumSum / annularPixels : meanInnerLum;
  const annularDarknessDelta = Math.max(0, (basePaperLum - annularMeanLum) / Math.max(1, basePaperLum));
  const annularSoftMean = annularPixels > 0 ? annularSoftSum / annularPixels : 0;
  const darknessDelta = Math.max(0, (basePaperLum - meanInnerLum) / Math.max(1, basePaperLum));

  const centerDarkRatio = centerPixels > 0 ? centerDarkPixels / centerPixels : 0;
  const centerMeanLum = centerPixels > 0 ? centerLumSum / centerPixels : basePaperLum;
  const centerDarknessDelta = Math.max(0, (basePaperLum - centerMeanLum) / Math.max(1, basePaperLum));

  // Distinguish a genuine center-only HB pencil mark (dense graphite covering >= 78% of
  // the center disk) from thin/slightly-blurred printed center glyphs and erased smudges.
  const isCenterOnlyMark =
    centerPixels >= 10 &&
    centerDarkRatio >= 0.78 &&
    centerDarknessDelta >= 0.25;

  // Blend annular pixel darkness (immune to blank printed letter glyphs) with soft pencil response.
  // Small faint smudges (softMean ~ 0.14) stay distinguishable from solid blank bubbles (< 0.05).
  const effectiveDarkRatio = annularPixels >= 12
    ? Math.max(annularDarkRatio, annularSoftMean * 0.65)
    : darkRatio;
  const effectiveDelta = annularPixels >= 12
    ? Math.max(annularDarknessDelta, darknessDelta * 0.85)
    : darknessDelta;

  let fillRatio = Math.min(1.0, effectiveDarkRatio * 0.65 + effectiveDelta * 0.35 * 1.6);

  if (isCenterOnlyMark) {
    const centerFillScore = Math.min(
      0.52,
      centerDarkRatio * 0.28 + centerDarknessDelta * 0.38
    );
    fillRatio = Math.max(fillRatio, centerFillScore);
  } else if (annularPixels >= 16 && annularDarkRatio < 0.08 && annularDarknessDelta < 0.065 && annularSoftMean < 0.06) {
    // Protect against blank printed letters (bold center glyphs) triggering false positives:
    // If the outer interior annulus has clean paper contrast (< 7% drop and negligible dark pixels)
    // and the center lacks dense solid coverage, interior darkness is only the printed letter label.
    fillRatio = Math.min(fillRatio, Math.max(0.03, annularDarknessDelta + annularSoftMean * 0.5));
  }

  const contrast = Math.max(0, (basePaperLum - 100) / 140);

  return { fillRatio, contrast, rawMeanLum: annularPixels >= 12 ? annularMeanLum : meanInnerLum, basePaperLum };
}

/**
 * Scans all student ID / LRN bubbles and extracts the identification number.
 * Automatically detects whether the sheet uses a 12-digit DepEd LRN or standard 5-digit Student ID,
 * avoiding cross-grid overlap false positives and flagging incomplete/multi-marked columns.
 */
export function extractStudentNumber(
  ctx: CanvasRenderingContext2D,
  preferredMode?: IdentifierMode
): {
  identifier: string;
  mode: IdentifierMode;
  lrn?: string;
  isComplete: boolean;
  markedCount: number;
  ambiguousCount: number;
} {
  const sampleGrid = (mode: IdentifierMode, numCols: number) => {
    const coords = getStudentIdBubbleCoordinates(mode);
    const digits: string[] = [];
    let markedCount = 0;
    let ambiguousCount = 0;
    const markedColSet = new Set<number>();

    for (let col = 0; col < numCols; col++) {
      const colBubbles = coords.filter(b => b.digitColumn === col);
      let maxFill = -1;
      let secondFill = -1;
      let selectedDigit = -1;

      for (const b of colBubbles) {
        const x = b.normX * CANONICAL_WIDTH;
        const y = b.normY * CANONICAL_HEIGHT;
        const r = b.normRadius * CANONICAL_WIDTH;
        const { fillRatio } = sampleBubbleFill(ctx, x, y, r);

        if (fillRatio > maxFill) {
          secondFill = maxFill;
          maxFill = fillRatio;
          selectedDigit = b.digitValue;
        } else if (fillRatio > secondFill) {
          secondFill = fillRatio;
        }
      }

      if (maxFill > 0.20 && selectedDigit >= 0) {
        const margin = maxFill - secondFill;
        if ((secondFill >= 0.22 && margin <= 0.10) || secondFill >= 0.28) {
          ambiguousCount++;
        }
        digits.push(selectedDigit.toString());
        markedCount++;
        markedColSet.add(col);
      } else {
        digits.push('0');
      }
    }

    return { digits, markedCount, ambiguousCount, markedColSet };
  };

  // 1. Evaluate 12-digit LRN layout & 5-digit Student ID layout
  const lrnEval = sampleGrid('lrn_12', 12);
  const idEval = sampleGrid('student_id_5', 5);

  // Outer LRN columns (0, 1, 2, 9, 10, 11) sit outside the 5-digit bubble columns (x=650..794);
  // columns 9, 10, 11 are in pure white margin on 5-digit sheets.
  const outerLrnCols = [0, 1, 2, 9, 10, 11];
  const outerLrnHits = outerLrnCols.filter(c => lrnEval.markedColSet.has(c)).length;
  const rightOuterLrnHits = [9, 10, 11].filter(c => lrnEval.markedColSet.has(c)).length;

  const isLrnMode =
    preferredMode === 'lrn_12' ||
    (preferredMode !== 'student_id_5' &&
      (lrnEval.markedCount >= 9 ||
        (lrnEval.markedCount >= 6 && outerLrnHits >= 3 && rightOuterLrnHits >= 1) ||
        (idEval.markedCount < 4 && lrnEval.markedCount >= 5 && outerLrnHits >= 2)));

  if (isLrnMode) {
    const lrnStr = lrnEval.digits.join('');
    return {
      identifier: lrnStr,
      mode: 'lrn_12',
      lrn: lrnStr,
      isComplete: lrnEval.markedCount === 12 && lrnEval.ambiguousCount === 0,
      markedCount: lrnEval.markedCount,
      ambiguousCount: lrnEval.ambiguousCount,
    };
  }

  const idStr = idEval.digits.join('');
  return {
    identifier: idStr,
    mode: 'student_id_5',
    isComplete: idEval.markedCount === 5 && idEval.ambiguousCount === 0,
    markedCount: idEval.markedCount,
    ambiguousCount: idEval.ambiguousCount,
  };
}

/**
 * Scans all question bubbles, determines marked answers, identifies blank or multiple marks,
 * and calculates individual confidence ratings.
 */
export function scanQuestionBubbles(
  ctx: CanvasRenderingContext2D, 
  totalQuestions: number, 
  optionsCount: number = 4
): QuestionScanResult[] {
  const coords = getQuestionBubbleCoordinates(totalQuestions, optionsCount);
  const results: QuestionScanResult[] = [];

  for (let q = 1; q <= totalQuestions; q++) {
    const qCoords = coords.filter(c => c.questionNumber === q);
    const bubbleDetails: BubbleDetectionResult[] = [];

    let highestFill = -1;
    let secondHighestFill = -1;
    let highestOpt = '';

    for (const c of qCoords) {
      const x = c.normX * CANONICAL_WIDTH;
      const y = c.normY * CANONICAL_HEIGHT;
      const r = c.normRadius * CANONICAL_WIDTH;
      const { fillRatio } = sampleBubbleFill(ctx, x, y, r);

      bubbleDetails.push({
        questionNumber: q,
        optionLabel: c.optionLabel,
        fillRatio,
        isMarked: false,
        confidence: 0,
      });

      if (fillRatio > highestFill) {
        secondHighestFill = highestFill;
        highestFill = fillRatio;
        highestOpt = c.optionLabel;
      } else if (fillRatio > secondHighestFill) {
        secondHighestFill = fillRatio;
      }
    }

    // Decision Logic:
    // Calibrated absolute thresholds + within-question sibling baseline comparison
    const BLANK_THRESH = 0.18;
    const LIGHT_PENCIL_THRESH = 0.22;
    const SHADED_THRESH = 0.28;

    const sortedFills = bubbleDetails.map(b => b.fillRatio).sort((a, b) => a - b);
    const lowHalfCount = Math.max(1, Math.floor(sortedFills.length / 2));
    const rowBaselineFill =
      sortedFills.slice(0, lowHalfCount).reduce((sum, val) => sum + val, 0) / lowHalfCount;
    const relativeLift = highestFill - rowBaselineFill;
    const margin = highestFill - secondHighestFill;

    // A faint pencil mark that clearly stands out above sibling blank options in the same row
    // is NEVER silently discarded as Unanswered — mark it as tentative/uncertain for Manual Review.
    const isFaintStandout =
      highestFill < BLANK_THRESH &&
      ((highestFill >= 0.145 && relativeLift >= 0.08 && margin >= 0.045) ||
        (highestFill >= 0.09 && relativeLift >= 0.055 && margin >= 0.045));

    const isBlank = highestFill < BLANK_THRESH && !isFaintStandout;

    // 2. Is Multiple?
    // Detects when student shaded 2 or more options (including dual light-pencil marks),
    // while using the score margin (highestFill - secondHighestFill) so a heavy intended
    // mark paired with an imperfectly erased residual (~0.28-0.38) is not misread as multi-mark.
    const MULTI_STRONG_SECOND_THRESH = 0.45;
    const isMultiple = !isBlank && (
      (secondHighestFill >= LIGHT_PENCIL_THRESH && margin <= 0.14) ||
      (secondHighestFill >= SHADED_THRESH && margin <= 0.26) ||
      (secondHighestFill >= MULTI_STRONG_SECOND_THRESH) ||
      (secondHighestFill >= 0.175 && (secondHighestFill - rowBaselineFill) >= 0.10 && margin <= 0.08)
    );

    const markedOptions: string[] = [];
    if (!isBlank) {
      if (isMultiple) {
        const multiThresh = secondHighestFill < LIGHT_PENCIL_THRESH ? 0.175 : LIGHT_PENCIL_THRESH;
        bubbleDetails.forEach(b => {
          if (b.fillRatio >= multiThresh) {
            b.isMarked = true;
            markedOptions.push(b.optionLabel);
          }
        });
      } else {
        const topBubble = bubbleDetails.find(b => b.optionLabel === highestOpt);
        if (topBubble) topBubble.isMarked = true;
        markedOptions.push(highestOpt);
      }
    }

    // 3. Ambiguous / Uncertain Mark?
    // - Faint pencil mark (0.125 - 0.25) or close competition between choices
    // - Near-blank smudge right below BLANK_THRESH with partial elevation -> send to Manual Review
    // - Multi-mark where any marked option is faint (< SHADED_THRESH) or poorly separated from unmarked options
    let isAmbiguous = false;
    if (isBlank) {
      isAmbiguous = highestFill >= 0.145 && relativeLift >= 0.065;
    } else if (isFaintStandout) {
      isAmbiguous = true;
    } else if (isMultiple) {
      const markedFills = bubbleDetails.filter(b => b.isMarked).map(b => b.fillRatio);
      const unmarkedFills = bubbleDetails.filter(b => !b.isMarked).map(b => b.fillRatio);
      const minMarked = markedFills.length > 0 ? Math.min(...markedFills) : 0;
      const maxUnmarked = unmarkedFills.length > 0 ? Math.max(...unmarkedFills) : 0;
      isAmbiguous = minMarked < SHADED_THRESH || (minMarked - maxUnmarked) < 0.12;
    } else {
      isAmbiguous = (highestFill < LIGHT_PENCIL_THRESH + 0.03) || (margin < 0.10 && highestFill < 0.35);
    }

    const needsReview = isMultiple || isAmbiguous;

    // Calibrated Confidence Calculation
    let confidence = 98;
    if (isMultiple) {
      confidence = 30;
    } else if (isAmbiguous && isBlank) {
      confidence = 52;
    } else if (isAmbiguous) {
      confidence = Math.max(35, Math.min(58, Math.round(42 + margin * 100)));
    } else if (!isBlank) {
      confidence = Math.min(100, Math.round(75 + margin * 80));
    }

    results.push({
      questionNumber: q,
      markedOptions,
      isMultiple,
      isBlank,
      isAmbiguous,
      needsReview,
      confidence,
      bubbleDetails,
    });
  }

  return results;
}

/**
 * Detects whether the rectified sheet is inverted 180 degrees (upside down).
 * Compares content density of top header region (title, student ID box) vs bottom footer region.
 * Automatically rotates canonical canvas 180° if sheet is inverted.
 */
export function checkAndCorrectInvertedSheet(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const w = canvas.width;
  const h = canvas.height;

  // Compare top header band (y: 45..225) vs symmetric upside-down header zone at bottom (y: h-225..h-45)
  // using local adaptive baseline luminance so uneven bottom shadows never trigger false 180-deg flips.
  const countAdaptiveDark = (band: Uint8ClampedArray): number => {
    const lums: number[] = [];
    for (let i = 0; i < band.length; i += 16) {
      lums.push(0.299 * band[i] + 0.587 * band[i + 1] + 0.114 * band[i + 2]);
    }
    if (lums.length === 0) return 0;
    const sorted = [...lums].sort((a, b) => a - b);
    const localPaperLum = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))];
    const darkThresh = Math.max(30, localPaperLum * 0.55);
    let darkCount = 0;
    for (const lum of lums) {
      if (lum < darkThresh) darkCount++;
    }
    return darkCount;
  };

  const bandHeight = Math.min(100, Math.floor(h * 0.08));
  const topImg = ctx.getImageData(100, 45, w - 200, bandHeight).data;
  const botImg = ctx.getImageData(100, h - 45 - bandHeight, w - 200, bandHeight).data;

  const topDark = countAdaptiveDark(topImg);
  const botDark = countAdaptiveDark(botImg);

  // If bottom margin/header zone has much denser dark content than top header zone, sheet was inverted 180 deg
  if (botDark > topDark * 1.8 && botDark > 300) {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tempCtx = tempCanvas.getContext('2d')!;
    tempCtx.drawImage(canvas, 0, 0);

    ctx.save();
    ctx.translate(w, h);
    ctx.rotate(Math.PI);
    ctx.drawImage(tempCanvas, 0, 0);
    ctx.restore();
    return true;
  }
  return false;
}

// -----------------------------------------------------------------------------
// COMPLETE OMR RECOGNITION PIPELINE
// -----------------------------------------------------------------------------

/**
 * Main entry point: Processes a raw video frame or uploaded photo canvas.
 */
export async function processOMRCanvas(
  sourceCanvas: HTMLCanvasElement, 
  totalQuestions: number = 20, 
  optionsCount: number = 4
): Promise<ScannedSheetData> {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const srcCtx = sourceCanvas.getContext('2d');

  if (!srcCtx) throw new Error('Could not access canvas context');

  // 1. Measure blur
  const sharpness = measureSharpness(srcCtx, width, height);
  const isBlurry = sharpness < 45;

  // 2. Measure lighting quality
  const lighting = measureLightingQuality(srcCtx, width, height);

  // 3. Locate 4 corner fiducial markers
  const corners = findRegistrationCorners(srcCtx, width, height);

  // Create rectified canonical canvas
  const canonicalCanvas = document.createElement('canvas');
  canonicalCanvas.width = CANONICAL_WIDTH;
  canonicalCanvas.height = CANONICAL_HEIGHT;
  const canCtx = canonicalCanvas.getContext('2d')!;

  if (corners) {
    const orientedCorners = orientCornersForCanonical(corners);
    warpSheetToCanonical(sourceCanvas, orientedCorners, canonicalCanvas);
    checkAndCorrectInvertedSheet(canonicalCanvas);
  } else {
    // Preserve aspect ratio instead of stretching unaligned landscape/misframed uploads
    canCtx.fillStyle = '#ffffff';
    canCtx.fillRect(0, 0, CANONICAL_WIDTH, CANONICAL_HEIGHT);
    const fitScale = Math.min(CANONICAL_WIDTH / Math.max(1, width), CANONICAL_HEIGHT / Math.max(1, height));
    const drawW = Math.round(width * fitScale);
    const drawH = Math.round(height * fitScale);
    const offsetX = Math.round((CANONICAL_WIDTH - drawW) / 2);
    const offsetY = Math.round((CANONICAL_HEIGHT - drawH) / 2);
    canCtx.drawImage(sourceCanvas, offsetX, offsetY, drawW, drawH);
  }

  // 4. Extract Student ID / LRN Number
  const {
    identifier: detectedStudentNumber,
    mode: detectedIdMode,
    lrn: detectedLrn,
    isComplete: idIsComplete,
    markedCount: idMarkedCount,
    ambiguousCount: idAmbiguousCount,
  } = extractStudentNumber(canCtx);

  // 5. Scan Question Bubbles
  const rawQuestions = scanQuestionBubbles(canCtx, totalQuestions, optionsCount);

  // Never trust an unaligned or severely blurry scan without manual review
  const cornersDetected = Boolean(corners);
  const questions = rawQuestions.map(q => {
    if (!cornersDetected) {
      return {
        ...q,
        isAmbiguous: true,
        needsReview: true,
        confidence: Math.min(q.confidence, 20),
      };
    }
    if (isBlurry) {
      return {
        ...q,
        isAmbiguous: true,
        needsReview: true,
        confidence: Math.min(q.confidence, 45),
      };
    }
    return q;
  });

  // 6. Calculate overall confidence score
  const avgConf = Math.round(
    questions.reduce((acc, q) => acc + q.confidence, 0) / (questions.length || 1)
  );

  return {
    detectedStudentNumber,
    detectedLrn,
    idMode: detectedIdMode,
    idIsComplete,
    idMarkedCount,
    idAmbiguousCount,
    questions,
    overallConfidence: avgConf,
    isBlurry,
    blurScore: sharpness,
    isPoorlyLit: lighting.isPoorlyLit,
    isOverexposed: lighting.isOverexposed,
    lightingScore: lighting.avgLum,
    cornersDetected: Boolean(corners),
    corners: corners || undefined,
    warpedCanvas: canonicalCanvas,
    timestamp: Date.now(),
  };
}

// -----------------------------------------------------------------------------
// AUTOMATIC GRADING ENGINE
// -----------------------------------------------------------------------------

/**
 * Evaluates scanned questions against the official quiz answer key.
 * Implements weighted scoring, bonus points, excluded questions, and pass/fail determination.
 */
export function gradeScannedAnswers(
  scanResults: QuestionScanResult[], 
  quiz: Quiz, 
  answerKeys: AnswerKey[]
): GradingEvaluation {
  let totalScore = 0;
  let maxScore = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let missingKeyCount = 0;
  let needsReviewCount = 0;

  const normalizeOptions = (opts: string[] | undefined | null): string[] => {
    if (!Array.isArray(opts)) return [];
    return Array.from(
      new Set(opts.map(o => String(o).trim().toUpperCase()).filter(Boolean))
    ).sort();
  };

  const itemResults = scanResults.map(scan => {
    const key = answerKeys.find(k => k.question_number === scan.questionNumber);
    const correctOpts = normalizeOptions(key?.correct_options);
    const points = Number.isFinite(key?.points) ? Number(key!.points) : quiz.default_points_per_question;
    const isBonus = key?.is_bonus ?? false;
    const isExcluded = key?.is_excluded ?? false;
    const hasAnswerKey = isExcluded || correctOpts.length > 0;

    if (!isExcluded && !isBonus) {
      maxScore += points;
    }

    if (isExcluded) {
      const markedOpts = scan.isBlank ? [] : normalizeOptions(scan.markedOptions);
      return {
        questionNumber: scan.questionNumber,
        marked: markedOpts,
        correct: correctOpts,
        isCorrect: false,
        pointsAwarded: 0,
        isBonus,
        isExcluded: true,
        hasAnswerKey: true,
        confidence: scan.confidence,
        isMultiple: scan.isMultiple && markedOpts.length > 1,
        isBlank: scan.isBlank || markedOpts.length === 0,
        needsReview: false,
      };
    }

    // Never assume a fallback answer when no key exists for this question
    if (!hasAnswerKey) {
      missingKeyCount++;
      needsReviewCount++;
      const markedOpts = scan.isBlank ? [] : normalizeOptions(scan.markedOptions);
      const isBlankItem = scan.isBlank || markedOpts.length === 0;
      if (isBlankItem) {
        unansweredCount++;
      }
      return {
        questionNumber: scan.questionNumber,
        marked: markedOpts,
        correct: [],
        isCorrect: false,
        pointsAwarded: 0,
        isBonus,
        isExcluded: false,
        hasAnswerKey: false,
        confidence: scan.confidence,
        isMultiple: !isBlankItem && (scan.isMultiple || markedOpts.length > 1),
        isBlank: isBlankItem,
        needsReview: true,
      };
    }

    if (scan.isBlank) {
      unansweredCount++;
      const blankNeedsReview = Boolean(scan.needsReview || scan.isAmbiguous);
      if (blankNeedsReview) needsReviewCount++;
      return {
        questionNumber: scan.questionNumber,
        marked: [],
        correct: correctOpts,
        isCorrect: false,
        pointsAwarded: 0,
        isBonus,
        isExcluded: false,
        hasAnswerKey: true,
        confidence: scan.confidence,
        isMultiple: false,
        isBlank: true,
        needsReview: blankNeedsReview,
      };
    }

    const markedOpts = normalizeOptions(scan.markedOptions);
    const isMultiKey = correctOpts.length > 1;
    const isExactMatch =
      correctOpts.length > 0 &&
      markedOpts.length === correctOpts.length &&
      correctOpts.every((opt, idx) => markedOpts[idx] === opt);

    // Uncertain / low-confidence / unaligned / ambiguous marks are NEVER awarded points automatically.
    // Note: cleanly shaded multi-answer items (isMultiKey && !scan.isAmbiguous) keep confidence=30
    // for compatibility with multi-mark scanners, so distinguish ambiguous uncertainty explicitly.
    const hasAmbiguousSignal =
      scan.isAmbiguous === true ||
      (!scan.isMultiple && (scan.needsReview === true || scan.confidence < 50));

    // A valid multi-answer match is scored as correct when cleanly detected;
    // a single-answer question with multiple marks never gets points and goes to manual review.
    const isValidMultiAnswerMatch = isMultiKey && isExactMatch && !hasAmbiguousSignal;
    const isCorrect =
      !hasAmbiguousSignal &&
      isExactMatch &&
      (!scan.isMultiple || isValidMultiAnswerMatch);

    const itemNeedsReview =
      hasAmbiguousSignal ||
      (!isMultiKey && scan.isMultiple) ||
      (isMultiKey && scan.isMultiple && !isExactMatch) ||
      (!isCorrect && Boolean(scan.needsReview) && !isValidMultiAnswerMatch);

    if (itemNeedsReview) {
      needsReviewCount++;
    }

    let awarded = 0;
    if (isCorrect) {
      awarded = points;
      totalScore += points;
      correctCount++;
    } else {
      incorrectCount++;
    }

    return {
      questionNumber: scan.questionNumber,
      marked: markedOpts,
      correct: correctOpts,
      isCorrect,
      pointsAwarded: awarded,
      isBonus,
      isExcluded: false,
      hasAnswerKey: true,
      confidence: scan.confidence,
      isMultiple: scan.isMultiple || markedOpts.length > 1,
      isBlank: false,
      needsReview: itemNeedsReview,
    };
  });

  const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;
  const passed = percentage >= quiz.passing_percentage;

  return {
    totalScore: Math.round(totalScore * 10) / 10,
    maxScore: Math.round(maxScore * 10) / 10,
    percentage,
    correctCount,
    incorrectCount,
    unansweredCount,
    missingKeyCount,
    needsReviewCount,
    passed,
    itemResults,
  };
}
