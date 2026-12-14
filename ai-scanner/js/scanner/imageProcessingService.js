/**
 * Dicklum Water Association, Inc. — Ephemeral Meter Display Image Processing Service
 * Performs ROI cropping, tilt/perspective deskewing, anti-moss channel suppression,
 * and adaptive local normalization strictly in memory (never mutates original Blob).
 */
(function (global) {
  'use strict';

  class MeterImageProcessingService {
    /**
     * Crops and deskews ONLY the localized register window inside roiCanvas into a normalized
     * high-contrast binary strip for digit segmentation & recognition.
     */
    prepareNormalizedDisplay(roiCanvas, subBox, opts = {}) {
      const rw = roiCanvas.width;
      const rh = roiCanvas.height;
      const tiltDeg = Number(opts.tiltDeg || 0);

      const deskewCanvas = document.createElement('canvas');
      deskewCanvas.width = rw;
      deskewCanvas.height = rh;
      const dCtx = deskewCanvas.getContext('2d', { willReadFrequently: true });
      dCtx.fillStyle = '#FFFFFF';
      dCtx.fillRect(0, 0, rw, rh);

      if (Math.abs(tiltDeg) >= 2) {
        const cx = subBox.x + subBox.w / 2;
        const cy = subBox.y + subBox.h / 2;
        dCtx.translate(cx, cy);
        dCtx.rotate((-tiltDeg * Math.PI) / 180);
        dCtx.drawImage(roiCanvas, -cx, -cy);
      } else {
        dCtx.drawImage(roiCanvas, 0, 0);
      }

      const sx = Math.max(0, Math.round(subBox.x));
      const sy = Math.max(0, Math.round(subBox.y + subBox.h * 0.06));
      const sw = Math.max(16, Math.min(rw - sx, Math.round(subBox.w)));
      const sh = Math.max(12, Math.min(rh - sy, Math.round(subBox.h * 0.88)));

      const targetH = Math.max(44, Math.min(72, sh * 2));
      const targetW = Math.max(96, Math.round(sw * (targetH / Math.max(1, sh))));

      const normCanvas = document.createElement('canvas');
      normCanvas.width = targetW;
      normCanvas.height = targetH;
      const nCtx = normCanvas.getContext('2d', { willReadFrequently: true });
      nCtx.imageSmoothingEnabled = true;
      nCtx.drawImage(deskewCanvas, sx, sy, sw, sh, 0, 0, targetW, targetH);

      const imgData = nCtx.getImageData(0, 0, targetW, targetH);
      const px = imgData.data;

      const redStartScaled = (subBox.redStartX != null)
        ? Math.max(0, Math.round(((subBox.redStartX - sx) / Math.max(1, sw)) * targetW))
        : targetW + 1;

      const lums = new Float32Array(targetW * targetH);
      const isRedZonePx = new Uint8Array(targetW * targetH);

      for (let y = 0; y < targetH; y++) {
        for (let x = 0; x < targetW; x++) {
          const i = y * targetW + x;
          const p = i * 4;
          const r = px[p], g = px[p + 1], b = px[p + 2];

          const inRedArea = x >= redStartScaled || ((r - g) > 22 && r > 80);
          let l;
          if (inRedArea && opts.colorAwareRed) {
            // Cyan-channel luminance handles BOTH red-ink-on-white AND white-on-solid-red
            l = 0.45 * g + 0.55 * b;
            isRedZonePx[i] = 1;
          } else if (opts.antiMoss && g > r * 1.12 && g > b * 1.12) {
            // Suppress green algae haze using R+B channels
            l = 0.62 * r + 0.18 * g + 0.20 * b;
          } else {
            l = 0.299 * r + 0.587 * g + 0.114 * b;
          }
          lums[i] = l;
        }
      }

      // 4-zone adaptive local contrast stretch & polarity normalization -> black strokes on white background
      const zones = 4;
      const zoneW = Math.ceil(targetW / zones);
      for (let z = 0; z < zones; z++) {
        const zx1 = z * zoneW;
        const zx2 = Math.min(targetW, (z + 1) * zoneW);
        const vals = [];
        for (let y = 2; y < targetH - 2; y++) {
          for (let x = zx1; x < zx2; x++) vals.push(lums[y * targetW + x]);
        }
        vals.sort((a, b) => a - b);
        const p5 = vals.length ? vals[Math.floor(vals.length * 0.05)] : 0;
        const p50 = vals.length ? vals[Math.floor(vals.length * 0.50)] : 128;
        const p95 = vals.length ? vals[Math.floor(vals.length * 0.95)] : 255;
        const span = Math.max(26, p95 - p5);

        let redCount = 0, zonePx = 0;
        for (let y = 2; y < targetH - 2; y++) {
          for (let x = zx1; x < zx2; x++) {
            if (isRedZonePx[y * targetW + x]) redCount++;
            zonePx++;
          }
        }
        const localIsRedBg = opts.colorAwareRed && zonePx > 0 && (redCount / zonePx) > 0.35 && ((p50 - p5) / span) < 0.48;
        const invertZone = localIsRedBg || (opts.polarity === 'WHITE_ON_BLACK' && !(zonePx > 0 && (redCount / zonePx) > 0.35));

        for (let y = 0; y < targetH; y++) {
          for (let x = zx1; x < zx2; x++) {
            const i = y * targetW + x;
            let norm = Math.max(0, Math.min(255, Math.round(((lums[i] - p5) / span) * 255)));
            if (invertZone) norm = 255 - norm;
            const bin = norm > 142 ? 255 : (norm < 92 ? 0 : norm);
            const p = i * 4;
            px[p] = bin; px[p + 1] = bin; px[p + 2] = bin; px[p + 3] = 255;
          }
        }
      }

      // Suppress full-height drum-divider vertical seams
      for (let x = 0; x < targetW; x++) {
        let darkRows = 0;
        for (let y = 0; y < targetH; y++) {
          if (px[(y * targetW + x) * 4] < 110) darkRows++;
        }
        if (darkRows >= Math.floor(targetH * 0.88)) {
          for (let y = 0; y < targetH; y++) {
            const p = (y * targetW + x) * 4;
            px[p] = 255; px[p + 1] = 255; px[p + 2] = 255;
          }
        }
      }
      nCtx.putImageData(imgData, 0, 0);

      // Segment individual candidate digit columns (bounding box proposals)
      const colInk = new Int16Array(targetW);
      const yTop = Math.floor(targetH * 0.12);
      const yBot = Math.ceil(targetH * 0.88);
      for (let x = 0; x < targetW; x++) {
        let cnt = 0;
        for (let y = yTop; y < yBot; y++) {
          if (px[(y * targetW + x) * 4] < 110) cnt++;
        }
        colInk[x] = cnt;
      }

      const rawSegs = [];
      let inSeg = false, segStart = 0;
      for (let x = 1; x < targetW - 1; x++) {
        if (colInk[x] >= 2) {
          if (!inSeg) { inSeg = true; segStart = x; }
        } else if (inSeg) {
          if (x - segStart >= 3) rawSegs.push({ x1: segStart, x2: x - 1 });
          inSeg = false;
        }
      }
      if (inSeg && (targetW - 1 - segStart) >= 3) rawSegs.push({ x1: segStart, x2: targetW - 2 });

      const cleanSegs = rawSegs.filter(s => {
        const w = s.x2 - s.x1 + 1;
        return w >= 3 && w <= Math.floor(targetW * 0.34);
      });

      const pad = 20;
      const gap = 16;
      const ocrCanvas = document.createElement('canvas');
      if (cleanSegs.length >= 3 && cleanSegs.length <= 8) {
        const totalSegW = cleanSegs.reduce((acc, s) => acc + (s.x2 - s.x1 + 1), 0);
        ocrCanvas.width = totalSegW + (cleanSegs.length - 1) * gap + pad * 2;
        ocrCanvas.height = targetH + pad * 2;
        const oCtx = ocrCanvas.getContext('2d');
        oCtx.fillStyle = '#FFFFFF';
        oCtx.fillRect(0, 0, ocrCanvas.width, ocrCanvas.height);
        let cx = pad;
        for (const s of cleanSegs) {
          const dW = s.x2 - s.x1 + 1;
          oCtx.drawImage(normCanvas, s.x1, 0, dW, targetH, cx, pad, dW, targetH);
          cx += dW + gap;
        }
      } else {
        ocrCanvas.width = targetW + pad * 2;
        ocrCanvas.height = targetH + pad * 2;
        const oCtx = ocrCanvas.getContext('2d');
        oCtx.fillStyle = '#FFFFFF';
        oCtx.fillRect(0, 0, ocrCanvas.width, ocrCanvas.height);
        oCtx.drawImage(normCanvas, pad, pad);
      }

      deskewCanvas.width = 0;
      deskewCanvas.height = 0;

      return { normCanvas, ocrCanvas, imgData, segs: cleanSegs, targetW, targetH };
    }
  }

  if (typeof window !== 'undefined') window.MeterImageProcessingService = MeterImageProcessingService;
  if (typeof module !== 'undefined' && module.exports) module.exports = MeterImageProcessingService;
})(typeof window !== 'undefined' ? window : globalThis);
