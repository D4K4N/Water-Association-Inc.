/**
 * Phase 1: Smartphone Camera Foundation Controller
 * Handles rear camera stream, continuous autofocus, torch/flashlight, permissions,
 * full-resolution frame capture, and clean hardware shutdown.
 */
(function (global) {
  'use strict';

  class ScannerCameraController {
    constructor() {
      this.stream = null;
      this.videoTrack = null;
      this.torchEnabled = false;
      this.torchSupported = false;
      this.autofocusSupported = false;
      // Reusable in-memory offscreen canvases (zero permanent photo storage)
      this._fullCanvas = null;
      this._analysisCanvas = null;
      this._roiCanvas = null;
    }

    isSupported() {
      return !!(
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices &&
        typeof navigator.mediaDevices.getUserMedia === 'function'
      );
    }

    async start(videoEl) {
      this.stop();
      if (!this.isSupported()) {
        return {
          ok: false,
          code: 'UNSUPPORTED',
          message: 'Camera API is unavailable on this browser or insecure origin (HTTPS/localhost required).'
        };
      }

      const constraintsList = [
        {
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          },
          audio: false
        },
        {
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 960 }
          },
          audio: false
        },
        { video: { facingMode: 'environment' }, audio: false },
        { video: true, audio: false }
      ];

      let lastErr = null;
      for (const constraints of constraintsList) {
        try {
          this.stream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastErr = err;
          if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
            break;
          }
        }
      }

      if (!this.stream) {
        const name = lastErr && lastErr.name ? lastErr.name : 'Error';
        const denied = name === 'NotAllowedError' || name === 'PermissionDeniedError';
        const missing = name === 'NotFoundError' || name === 'DevicesNotFoundError';
        return {
          ok: false,
          code: denied ? 'PERMISSION_DENIED' : (missing ? 'NO_CAMERA' : 'CAMERA_ERROR'),
          message: denied
            ? 'Camera permission denied. Please allow camera access in browser settings and retry.'
            : (missing
              ? 'No rear camera detected on this device.'
              : `Unable to start camera (${name}).`)
        };
      }

      if (videoEl) {
        videoEl.srcObject = this.stream;
        await videoEl.play().catch(() => {});
      }

      const tracks = this.stream.getVideoTracks();
      this.videoTrack = tracks && tracks.length > 0 ? tracks[0] : null;
      this.torchEnabled = false;
      this.torchSupported = false;
      this.autofocusSupported = false;

      if (this.videoTrack && typeof this.videoTrack.getCapabilities === 'function') {
        try {
          const caps = this.videoTrack.getCapabilities() || {};
          this.torchSupported = !!caps.torch;
          if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
            this.autofocusSupported = true;
            await this.videoTrack.applyConstraints({
              advanced: [{ focusMode: 'continuous' }]
            }).catch(() => {});
          }
        } catch (_) {}
      }

      return {
        ok: true,
        torchSupported: this.torchSupported,
        autofocusSupported: this.autofocusSupported
      };
    }

    async toggleTorch() {
      if (!this.videoTrack || !this.torchSupported) {
        return { ok: false, enabled: false, message: 'Flashlight/torch is not supported on this camera.' };
      }
      const next = !this.torchEnabled;
      try {
        await this.videoTrack.applyConstraints({ advanced: [{ torch: next }] });
        this.torchEnabled = next;
        return { ok: true, enabled: this.torchEnabled };
      } catch (err) {
        return { ok: false, enabled: this.torchEnabled, message: 'Could not toggle LED flashlight.' };
      }
    }

    captureAnalysisAndFullFrames(videoEl, simCanvas, analysisWidth = 480) {
      if (simCanvas && simCanvas.style.display !== 'none' && simCanvas.width > 0) {
        const w = simCanvas.width;
        const h = simCanvas.height;
        if (!this._fullCanvas) this._fullCanvas = document.createElement('canvas');
        if (this._fullCanvas.width !== w || this._fullCanvas.height !== h) {
          this._fullCanvas.width = w;
          this._fullCanvas.height = h;
        }
        this._fullCanvas.getContext('2d', { willReadFrequently: true }).drawImage(simCanvas, 0, 0, w, h);
        return {
          analysisCanvas: this._fullCanvas,
          analysisW: w,
          analysisH: h,
          fullCanvas: this._fullCanvas,
          fullW: w,
          fullH: h
        };
      }

      if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) {
        return null;
      }

      const fullW = videoEl.videoWidth;
      const fullH = videoEl.videoHeight;
      if (!this._fullCanvas) this._fullCanvas = document.createElement('canvas');
      if (this._fullCanvas.width !== fullW || this._fullCanvas.height !== fullH) {
        this._fullCanvas.width = fullW;
        this._fullCanvas.height = fullH;
      }
      this._fullCanvas.getContext('2d', { willReadFrequently: true }).drawImage(videoEl, 0, 0, fullW, fullH);

      const analysisW = analysisWidth;
      const analysisH = Math.max(1, Math.round(fullH * (analysisWidth / fullW)));
      if (!this._analysisCanvas) this._analysisCanvas = document.createElement('canvas');
      if (this._analysisCanvas.width !== analysisW || this._analysisCanvas.height !== analysisH) {
        this._analysisCanvas.width = analysisW;
        this._analysisCanvas.height = analysisH;
      }
      this._analysisCanvas.getContext('2d', { willReadFrequently: true }).drawImage(this._fullCanvas, 0, 0, analysisW, analysisH);

      return {
        analysisCanvas: this._analysisCanvas,
        analysisW,
        analysisH,
        fullCanvas: this._fullCanvas,
        fullW,
        fullH
      };
    }

    /**
     * Maps the fixed rectangular guide frame onto intrinsic camera/canvas pixel coordinates,
     * compensating for CSS `object-fit: cover` aspect-ratio cropping.
     */
    computeGuideRectInSource(sourceW, sourceH, wrapEl = null, guideEl = null) {
      const def = {
        x: Math.round(sourceW * 0.12),
        y: Math.round(sourceH * 0.36),
        w: Math.max(40, Math.round(sourceW * 0.76)),
        h: Math.max(20, Math.round(sourceH * 0.28))
      };
      if (!wrapEl || !guideEl || typeof wrapEl.getBoundingClientRect !== 'function') {
        return def;
      }

      const wr = wrapEl.getBoundingClientRect();
      const gr = guideEl.getBoundingClientRect();
      if (!wr.width || !wr.height || !gr.width || !gr.height) {
        return def;
      }

      // Compute object-fit: cover uniform scale & offset inside wrapEl
      const scale = Math.max(wr.width / sourceW, wr.height / sourceH);
      const dispW = sourceW * scale;
      const dispH = sourceH * scale;
      const offsetX = (wr.width - dispW) / 2;
      const offsetY = (wr.height - dispH) / 2;

      const relX = (gr.left - wr.left) - offsetX;
      const relY = (gr.top - wr.top) - offsetY;

      const sx = Math.max(0, Math.round(relX / scale));
      const sy = Math.max(0, Math.round(relY / scale));
      const sw = Math.min(sourceW - sx, Math.max(32, Math.round(gr.width / scale)));
      const sh = Math.min(sourceH - sy, Math.max(16, Math.round(gr.height / scale)));
      return { x: sx, y: sy, w: sw, h: sh };
    }

    /**
     * Captures ONLY the Region of Interest (ROI) inside the fixed rectangular guide
     * into ephemeral in-memory canvas buffers. Never runs OCR outside the guide ROI.
     */
    captureGuidedRoiFrame(videoEl, simCanvas, wrapEl = null, guideEl = null, roiTargetW = 360) {
      let source = null;
      let fullW = 0;
      let fullH = 0;
      if (simCanvas && simCanvas.style.display !== 'none' && simCanvas.width > 0) {
        source = simCanvas;
        fullW = simCanvas.width;
        fullH = simCanvas.height;
      } else if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        source = videoEl;
        fullW = videoEl.videoWidth;
        fullH = videoEl.videoHeight;
      } else {
        return null;
      }

      const analysisW = 480;
      const analysisH = Math.max(1, Math.round(fullH * (analysisW / Math.max(1, fullW))));
      const roiFullRect = this.computeGuideRectInSource(fullW, fullH, wrapEl, guideEl);

      // Crop STRICTLY the guided ROI directly from source (skips 2 unnecessary 1080p full-frame copies per tick!)
      const roiW = Math.max(160, roiTargetW);
      const roiH = Math.max(48, Math.round(roiFullRect.h * (roiW / Math.max(1, roiFullRect.w))));
      if (!this._roiCanvas) this._roiCanvas = document.createElement('canvas');
      if (this._roiCanvas.width !== roiW || this._roiCanvas.height !== roiH) {
        this._roiCanvas.width = roiW;
        this._roiCanvas.height = roiH;
      }
      const roiCtx = this._roiCanvas.getContext('2d', { willReadFrequently: true });
      roiCtx.imageSmoothingEnabled = true;
      roiCtx.drawImage(
        source,
        roiFullRect.x, roiFullRect.y, roiFullRect.w, roiFullRect.h,
        0, 0, roiW, roiH
      );

      // Also expose guide rect scaled into analysis space for clean viewfinder overlay feedback
      const roiNorm = {
        nx: roiFullRect.x / Math.max(1, fullW),
        ny: roiFullRect.y / Math.max(1, fullH),
        nw: roiFullRect.w / Math.max(1, fullW),
        nh: roiFullRect.h / Math.max(1, fullH)
      };

      return {
        roiCanvas: this._roiCanvas,
        roiW,
        roiH,
        roiFullRect,
        roiNorm,
        fullW,
        fullH,
        analysisW,
        analysisH
      };
    }

    /**
     * Captures the UNMODIFIED original full-resolution meter scene as a compressed binary Blob
     * (never cropped/enhanced-only) for permanent IndexedDB inspection & consumer audit storage.
     */
    async captureOriginalStillBlob(videoEl, simCanvas, quality = 0.88) {
      let source = null;
      let w = 0;
      let h = 0;

      if (simCanvas && simCanvas.style.display !== 'none' && simCanvas.width > 0) {
        source = simCanvas;
        w = simCanvas.width;
        h = simCanvas.height;
      } else if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        source = videoEl;
        w = videoEl.videoWidth;
        h = videoEl.videoHeight;
      }
      if (!source || !w || !h) return null;

      // Cap ultra-high-res 12MP camera captures to 1920px wide (crisp readable digits, ~150-250KB instead of 4MB)
      const maxDim = 1920;
      const scale = w > maxDim ? (maxDim / w) : 1;
      const outW = Math.max(1, Math.round(w * scale));
      const outH = Math.max(1, Math.round(h * scale));
      if (!this._fullCanvas) this._fullCanvas = document.createElement('canvas');
      if (this._fullCanvas.width !== outW || this._fullCanvas.height !== outH) {
        this._fullCanvas.width = outW;
        this._fullCanvas.height = outH;
      }
      const ctx = this._fullCanvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(source, 0, 0, outW, outH);

      const blob = await new Promise((resolve) => {
        if (typeof this._fullCanvas.toBlob === 'function') {
          this._fullCanvas.toBlob((b) => resolve(b), 'image/jpeg', quality);
        } else {
          resolve(null);
        }
      });

      if (!blob) return null;
      return {
        blob,
        mimeType: blob.type || 'image/jpeg',
        byteSize: blob.size || 0,
        width: outW,
        height: outH,
        capturedAt: new Date().toISOString()
      };
    }

    stop() {
      if (this.videoTrack && this.torchEnabled) {
        try {
          this.videoTrack.applyConstraints({ advanced: [{ torch: false }] }).catch(() => {});
        } catch (_) {}
      }
      if (this.stream) {
        this.stream.getTracks().forEach((t) => {
          try { t.stop(); } catch (_) {}
        });
      }
      this.stream = null;
      this.videoTrack = null;
      this.torchEnabled = false;

      // Scrub ephemeral frame buffers from memory immediately on stop
      [this._fullCanvas, this._analysisCanvas, this._roiCanvas].forEach((c) => {
        if (c) {
          c.width = 0;
          c.height = 0;
        }
      });
    }
  }

  if (typeof window !== 'undefined') window.ScannerCameraController = ScannerCameraController;
  if (typeof module !== 'undefined' && module.exports) module.exports = ScannerCameraController;
})(typeof window !== 'undefined' ? window : globalThis);
