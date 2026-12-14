/**
 * Dicklum Water Association, Inc. — Meter Image Quality Assessment & Deterioration Classifier
 * Explicitly separates temporary camera/capture issues (blur, poor lighting, misalignment)
 * from physical meter deterioration (foggy/condensation, moss/algae/dirt, scratched/damaged glass).
 */
(function (global) {
  'use strict';

  const QUALITY_CLASSIFICATIONS = {
    READABLE: 'READABLE',
    FOGGY_CONDENSATION: 'FOGGY_CONDENSATION',
    MOSS_ALGAE_DIRT: 'MOSS_ALGAE_DIRT',
    DAMAGED_GLASS: 'DAMAGED_GLASS',
    INCOMPLETE_TRANSITIONING: 'INCOMPLETE_TRANSITIONING',
    POOR_CAPTURE_QUALITY: 'POOR_CAPTURE_QUALITY'
  };

  class MeterImageQualityService {
    constructor() {
      this._prevLumaSample = null;
    }

    reset() {
      this._prevLumaSample = null;
    }

    /**
     * Evaluates an ImageData patch (the localized meter display region) plus optional bezel sharpness.
     * Distinguishes temporary capture issues from physical deterioration.
     */
    assessQuality(roiImgData, opts = {}) {
      if (!roiImgData || !roiImgData.width || !roiImgData.height) {
        return {
          classification: QUALITY_CLASSIFICATIONS.POOR_CAPTURE_QUALITY,
          isReadable: false,
          isCaptureProblem: true,
          isPhysicalDeterioration: false,
          reason: 'No image data captured.',
          metrics: { meanLum: 0, contrastSpan: 0, sharpness: 0, motionDelta: 0, glareRatio: 0, mossRatio: 0, dirtRatio: 0 }
        };
      }

      const w = roiImgData.width;
      const h = roiImgData.height;
      const data = roiImgData.data;

      const cx1 = Math.floor(w * 0.08);
      const cx2 = Math.ceil(w * 0.92);
      const cy1 = Math.floor(h * 0.14);
      const cy2 = Math.ceil(h * 0.86);

      const lumHist = new Int32Array(256);
      const sample = [];
      let totalPx = 0;
      let sumLum = 0;
      let glarePx = 0;
      let darkPx = 0;
      let greenMossPx = 0;
      let mudDirtPx = 0;
      let horizEdges = 0;
      let diagScatter = 0;

      for (let y = cy1; y < cy2; y++) {
        for (let x = cx1; x < cx2; x++) {
          const p = (y * w + x) * 4;
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          const l = Math.max(0, Math.min(255, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));

          lumHist[l]++;
          totalPx++;
          sumLum += l;

          if (l >= 242) glarePx++;
          if (l <= 30) darkPx++;

          // Green algae ("lumot") detection
          if (g > 58 && g > r * 1.18 && g > b * 1.20 && (g - Math.max(r, b)) > 15) {
            greenMossPx++;
          }
          // Brown/dark organic mud & sediment deposits inside glass
          if (r > 55 && r < 145 && g > 40 && g < 120 && b < 80 && (r - b) > 22 && (g - b) > 12) {
            mudDirtPx++;
          }

          if (y % 2 === 0 && x % 2 === 0) {
            sample.push(l);
            if (x + 2 < cx2) {
              const pRight = (y * w + (x + 2)) * 4;
              const lRight = Math.round(0.299 * data[pRight] + 0.587 * data[pRight + 1] + 0.114 * data[pRight + 2]);
              horizEdges += Math.abs(l - lRight);
            }
            if (x + 2 < cx2 && y + 2 < cy2) {
              const pDiag = ((y + 2) * w + (x + 2)) * 4;
              const lDiag = Math.round(0.299 * data[pDiag] + 0.587 * data[pDiag + 1] + 0.114 * data[pDiag + 2]);
              if (Math.abs(l - lDiag) > 30) diagScatter++;
            }
          }
        }
      }

      const denom = Math.max(1, totalPx);
      const meanLum = sumLum / denom;
      const glareRatio = glarePx / denom;
      const darkRatio = darkPx / denom;
      const mossRatio = greenMossPx / denom;
      const dirtRatio = mudDirtPx / denom;
      const obstructionRatio = mossRatio + dirtRatio;
      const sharpness = sample.length > 0 ? horizEdges / sample.length : 0;
      const scratchDensity = sample.length > 0 ? diagScatter / sample.length : 0;

      // Compute p5..p95 contrast span strictly inside center display
      let p5 = 0, p95 = 255, acc = 0;
      for (let v = 0; v < 256; v++) {
        acc += lumHist[v];
        if (acc <= totalPx * 0.05) p5 = v;
        if (acc <= totalPx * 0.95) p95 = v;
      }
      const contrastSpan = p95 - p5;

      let motionDelta = 0;
      if (this._prevLumaSample && this._prevLumaSample.length === sample.length) {
        let diff = 0;
        for (let i = 0; i < sample.length; i++) diff += Math.abs(sample[i] - this._prevLumaSample[i]);
        motionDelta = diff / sample.length;
      }
      this._prevLumaSample = sample;

      const metrics = {
        meanLum: Math.round(meanLum),
        contrastSpan,
        sharpness: Math.round(sharpness * 10) / 10,
        motionDelta: Math.round(motionDelta),
        glareRatio: Number(glareRatio.toFixed(2)),
        darkRatio: Number(darkRatio.toFixed(2)),
        mossRatio: Number(mossRatio.toFixed(2)),
        dirtRatio: Number(dirtRatio.toFixed(2)),
        scratchDensity: Number(scratchDensity.toFixed(2))
      };

      // 1. Heavy Moss / Algae / Mud Obstruction (physical meter cleaning needed)
      if (mossRatio >= 0.34 || obstructionRatio >= 0.44) {
        return {
          classification: QUALITY_CLASSIFICATIONS.MOSS_ALGAE_DIRT,
          isReadable: false,
          isCaptureProblem: false,
          isPhysicalDeterioration: true,
          recommendedAction: 'CLEANING_REQUIRED',
          reason: 'Display obstructed by moss/algae ("lumot") or dirt deposits — save photo & recommend cleaning.',
          metrics
        };
      }

      // 2. Temporary Camera Shake / Fast Motion (request steady recapture, NOT meter damage)
      if (!opts.immediate && motionDelta > 30) {
        return {
          classification: QUALITY_CLASSIFICATIONS.POOR_CAPTURE_QUALITY,
          isReadable: false,
          isCaptureProblem: true,
          isPhysicalDeterioration: false,
          recommendedAction: 'RECAPTURE',
          reason: 'Camera is moving too much — hold phone steady and recapture.',
          metrics
        };
      }

      // 3. Poor Lighting: Too Dark or Severe Specular Reflection (request recapture / torch, NOT meter damage)
      if (meanLum < 38 || darkRatio > 0.78) {
        return {
          classification: QUALITY_CLASSIFICATIONS.POOR_CAPTURE_QUALITY,
          isReadable: false,
          isCaptureProblem: true,
          isPhysicalDeterioration: false,
          recommendedAction: 'RECAPTURE_LIGHTING',
          reason: 'Image too dark — turn ON Flashlight/Torch or add light and recapture.',
          metrics
        };
      }
      if (glareRatio > 0.42) {
        return {
          classification: QUALITY_CLASSIFICATIONS.POOR_CAPTURE_QUALITY,
          isReadable: false,
          isCaptureProblem: true,
          isPhysicalDeterioration: false,
          recommendedAction: 'RECAPTURE_GLARE',
          reason: 'Strong glare/reflection hiding digits — tilt phone slightly and recapture.',
          metrics
        };
      }

      // 4. Foggy / Internal Condensation vs Temporary Camera Out-of-Focus Blur
      const bezelSharpness = opts.bezelSharpness !== undefined ? Number(opts.bezelSharpness) : null;
      if (contrastSpan < 40 && meanLum >= 95 && glareRatio <= 0.35) {
        // Diffused milky veil inside display box
        if (bezelSharpness === null || bezelSharpness >= 7.5 || sharpness >= 4.0) {
          return {
            classification: QUALITY_CLASSIFICATIONS.FOGGY_CONDENSATION,
            isReadable: false,
            isCaptureProblem: false,
            isPhysicalDeterioration: true,
            recommendedAction: 'PENDING_INSPECTION',
            reason: 'Meter glass appears foggy or has internal condensation — save original photo for inspection.',
            metrics
          };
        }
      }

      // 5. Severe Scratched / Cracked Glass (chaotic scatter without readable digit contrast)
      if (scratchDensity > 0.46 && contrastSpan < 58 && sharpness < 7.0) {
        return {
          classification: QUALITY_CLASSIFICATIONS.DAMAGED_GLASS,
          isReadable: false,
          isCaptureProblem: false,
          isPhysicalDeterioration: true,
          recommendedAction: 'PENDING_INSPECTION',
          reason: 'Meter glass appears heavily scratched or cracked — save photo for inspection.',
          metrics
        };
      }

      // 6. Camera Blur (low edge sharpness -> ask reader to hold still/focus, NOT damaged meter)
      if (!opts.immediate && sharpness < 6.8) {
        return {
          classification: QUALITY_CLASSIFICATIONS.POOR_CAPTURE_QUALITY,
          isReadable: false,
          isCaptureProblem: true,
          isPhysicalDeterioration: false,
          recommendedAction: 'RECAPTURE_BLUR',
          reason: 'Camera image is blurry — hold phone steady or adjust distance (~15-25cm).',
          metrics
        };
      }

      // 7. Partial/light moss warning (still potentially readable via stain suppression)
      return {
        classification: QUALITY_CLASSIFICATIONS.READABLE,
        isReadable: true,
        isCaptureProblem: false,
        isPhysicalDeterioration: false,
        hasPartialMoss: mossRatio > 0.06 || dirtRatio > 0.08,
        recommendedAction: 'RECOGNIZE',
        reason: mossRatio > 0.06
          ? 'Partial moss/tint detected — applying anti-moss contrast enhancement.'
          : 'Display quality clear — ready for digit recognition.',
        metrics
      };
    }
  }

  const exported = { QUALITY_CLASSIFICATIONS, MeterImageQualityService };
  if (typeof window !== 'undefined') window.DicklumImageQualityService = exported;
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
