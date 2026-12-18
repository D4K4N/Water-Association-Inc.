/**
 * Dicklum Water Association, Inc. — Modular Offline AI Water Meter Scanner (v34)
 * Orchestrates Phases 1–6:
 *  - Phase 1: ScannerCameraController (rear camera, continuous autofocus, torch, high-res capture)
 *  - Phase 2: MeterWindowDetector (physical meter body + kL number window + spatial tracker)
 *  - Phase 3: BlackKLRecognizer (full-res crop, p5..p95 contrast, red-digit exclusion, offline LSTM OCR)
 *  - Phase 4: ReadingValidator (9-state machine, consecutive-frame consensus, half-roll detection)
 *  - Phase 5: 100% Offline pre-cached WASM + LSTM models via Service Worker
 *  - Phase 6: Seamless ReadingModule & BillingEngine integration with photo proof & AI metadata
 */

class OfflineAIMeterScanner {
  constructor() {
    this.camera = typeof ScannerCameraController !== 'undefined' ? new ScannerCameraController() : null;
    this.quality = typeof DicklumImageQualityService !== 'undefined' ? new DicklumImageQualityService.MeterImageQualityService() : null;
    this.processor = typeof MeterImageProcessingService !== 'undefined' ? new MeterImageProcessingService() : null;
    this.detector = typeof MeterWindowDetector !== 'undefined' ? new MeterWindowDetector() : null;
    this.recognizer = typeof BlackKLRecognizer !== 'undefined' ? new BlackKLRecognizer() : null;
    const valMod = typeof DicklumReadingValidator !== 'undefined' ? DicklumReadingValidator : null;
    this.validator = valMod ? new valMod.ReadingValidator(3) : null;
    this.STATES = valMod ? valMod.SCANNER_STATES : {
      SEARCHING: 'SEARCHING FOR METER',
      DETECTING: 'DETECTING NUMBER WINDOW',
      ALIGNING: 'ALIGNING',
      TRACKING: 'TRACKING',
      READING: 'READING DIGITS',
      VERIFYING: 'VERIFYING READING',
      STABLE: 'READING STABLE',
      UNREADABLE: 'UNREADABLE',
      LOST: 'TRACKING LOST'
    };
    const inspMod = typeof DicklumInspectionServices !== 'undefined' ? DicklumInspectionServices : null;
    this.imageStorage = inspMod ? new inspMod.MeterImageStorageService() : null;
    this.inspectionSvc = inspMod ? new inspMod.MeterInspectionService() : null;

    this.isOpen = false;
    this.isScanningFrame = false; // Non-overlapping inference mutex
    this.filterMode = 'clahe';
    this.analysisInterval = null;
    this.rollAnimTimer = null;

    // Preserve actual detected string (including real leading zeros) — NEVER pad fake digits
    this.detectedReadingStr = '';
    this.digits = [];
    this.manualOverrideActive = false;
    this.lastRenderedDigitsStr = '';
    this.confidence = 0;
    this.registerDetected = false;
    this.lastDetectionBox = null;
    this.lastQualityAssessment = null;
    this.lastTesseractRunAt = 0;
    this.hasPlayedLockChime = false;
    this.glassStatus = 'SEARCHING';
    this.glassMessage = 'Align the water meter number display inside the rectangle';
    this.simulationMode = null;
    this.lastAiMetadata = null;
    this._pendingOriginalCapture = null; // Unmodified original Blob capture ready for IndexedDB save

    // Configurable format & provider settings (red-digit handling is never hardcoded!)
    this.redHandlingMode = localStorage.getItem('dicklum_ai_red_mode') || 'EXCLUDE_RED';
    this.polarityMode = localStorage.getItem('dicklum_ai_polarity_mode') || 'AUTO';
    this.expectedDigits = Number(localStorage.getItem('dicklum_ai_digit_count')) || 0;
    this.autoCaptureEnabled = localStorage.getItem('dicklum_ai_auto_capture') !== 'false';
    this.inferenceProvider = localStorage.getItem('dicklum_ai_provider') || 'ON_DEVICE';
    this.roboflowModelId = localStorage.getItem('dicklum_ai_rf_model') || 'water-meter-monitoring/1';
  }

  init() {
    this.bindEvents();
    // Lazy-load Tesseract WASM worker inside openScannerModal() instead of 500ms after boot
    // so Map/Records startup is instant and uses ~60MB less RAM when not scanning.
  }

  bindEvents() {
    const btnOpen = document.getElementById('btn-open-ai-scanner');
    if (btnOpen) btnOpen.addEventListener('click', () => this.openScannerModal());

    const btnClose = document.getElementById('btn-close-ai-scanner');
    const btnCancel = document.getElementById('btn-ai-cancel');
    if (btnClose) btnClose.addEventListener('click', () => this.closeScannerModal());
    if (btnCancel) btnCancel.addEventListener('click', () => this.closeScannerModal());

    const btnTorch = document.getElementById('btn-ai-toggle-torch');
    if (btnTorch) btnTorch.addEventListener('click', () => this.toggleTorch());

    const btnApply = document.getElementById('btn-ai-apply-reading');
    if (btnApply) btnApply.addEventListener('click', () => this.applyScannedReadingToForm(true));

    const btnFlag = document.getElementById('btn-ai-flag-unreadable');
    if (btnFlag) btnFlag.addEventListener('click', () => this.flagMeterAsUnreadable());

    const redSel = document.getElementById('ai-red-mode-select');
    if (redSel) {
      redSel.value = this.redHandlingMode;
      redSel.addEventListener('change', () => {
        this.redHandlingMode = redSel.value || 'EXCLUDE_RED';
        try { localStorage.setItem('dicklum_ai_red_mode', this.redHandlingMode); } catch (_) {}
        if (this.validator) this.validator.reset();
        this.detectedReadingStr = '';
        this.manualOverrideActive = false;
        this.renderRollerDrums(false);
        if (this.simulationMode) this.performAIScan(true);
      });
    }

    const polSel = document.getElementById('ai-polarity-mode-select');
    if (polSel) {
      polSel.value = this.polarityMode;
      polSel.addEventListener('change', () => {
        this.polarityMode = polSel.value || 'AUTO';
        try { localStorage.setItem('dicklum_ai_polarity_mode', this.polarityMode); } catch (_) {}
        if (this.validator) this.validator.reset();
        this.detectedReadingStr = '';
        this.manualOverrideActive = false;
        this.renderRollerDrums(false);
        if (this.simulationMode) this.performAIScan(true);
      });
    }

    const cntSel = document.getElementById('ai-digit-count-select');
    if (cntSel) {
      cntSel.value = String(this.expectedDigits || 0);
      cntSel.addEventListener('change', () => {
        this.expectedDigits = Number(cntSel.value) || 0;
        try { localStorage.setItem('dicklum_ai_digit_count', String(this.expectedDigits)); } catch (_) {}
        if (this.validator) this.validator.reset();
        this.detectedReadingStr = '';
        this.manualOverrideActive = false;
        this.renderRollerDrums(false);
        if (this.simulationMode) this.performAIScan(true);
      });
    }

    const manualInput = document.getElementById('ai-manual-reading-input');
    if (manualInput) {
      manualInput.addEventListener('input', () => {
        const cleaned = manualInput.value.replace(/[^0-9.]/g, '');
        if (cleaned !== manualInput.value) manualInput.value = cleaned;
        if (cleaned && /^\d+(\.\d+)?$/.test(cleaned)) {
          this.manualOverrideActive = true;
          this.detectedReadingStr = cleaned;
          this.digits = cleaned.replace('.', '').split('').map(Number);
          this.confidence = 100;
          this.registerDetected = true;
          this.lastAiMetadata = {
            recognizedReading: cleaned,
            numericValue: Number(cleaned),
            confidence: 100,
            profileId: 'MANUAL_CORRECTED',
            redHandlingMode: this.redHandlingMode,
            status: 'MANUALLY_CONFIRMED',
            confirmedAt: new Date().toISOString()
          };
          this.updateGlassDiagnostic('CLEAR', `Manual Verification Ready: ${cleaned} m³ — Tap Confirm to save image & fill`);
          this.renderRollerDrums(false);
        } else if (!cleaned) {
          this.manualOverrideActive = false;
          this.detectedReadingStr = '';
          this.digits = [];
          this.lastAiMetadata = null;
          this.renderRollerDrums(false);
        }
      });
    }

    const chkAutoCap = document.getElementById('chk-ai-auto-capture');
    if (chkAutoCap) {
      chkAutoCap.checked = this.autoCaptureEnabled;
      chkAutoCap.addEventListener('change', () => {
        this.autoCaptureEnabled = chkAutoCap.checked;
        try { localStorage.setItem('dicklum_ai_auto_capture', String(this.autoCaptureEnabled)); } catch (_) {}
      });
    }

    const provSel = document.getElementById('ai-provider-select');
    const rfBox = document.getElementById('ai-roboflow-config-box');
    const rfModelInp = document.getElementById('ai-roboflow-model-input');
    const rfKeyInp = document.getElementById('ai-roboflow-key-input');
    if (provSel) {
      provSel.value = this.inferenceProvider;
      if (rfBox) rfBox.classList.toggle('hidden', this.inferenceProvider !== 'ROBOFLOW_HOSTED');
      provSel.addEventListener('change', () => {
        this.inferenceProvider = provSel.value || 'ON_DEVICE';
        try { localStorage.setItem('dicklum_ai_provider', this.inferenceProvider); } catch (_) {}
        if (rfBox) rfBox.classList.toggle('hidden', this.inferenceProvider !== 'ROBOFLOW_HOSTED');
        if (this.inferenceProvider === 'ROBOFLOW_HOSTED' && !navigator.onLine && window.app && typeof window.app.showToast === 'function') {
          window.app.showToast('You are offline — scanner will automatically use On-Device OCR until internet returns.', 3500);
        }
        if (this.validator) this.validator.reset();
      });
    }
    if (rfModelInp) {
      rfModelInp.value = this.roboflowModelId;
      rfModelInp.addEventListener('change', () => {
        this.roboflowModelId = rfModelInp.value.trim() || 'water-meter-monitoring/1';
        try { localStorage.setItem('dicklum_ai_rf_model', this.roboflowModelId); } catch (_) {}
      });
    }
    if (rfKeyInp) {
      try { rfKeyInp.value = sessionStorage.getItem('dicklum_ai_rf_key') || ''; } catch (_) {}
      rfKeyInp.addEventListener('input', () => {
        try { sessionStorage.setItem('dicklum_ai_rf_key', rfKeyInp.value.trim()); } catch (_) {}
      });
    }

    document.querySelectorAll('.ai-sim-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.runClientDemoSimulation(btn.dataset.sim));
    });

    const fileInput = document.getElementById('ai-scanner-file-input');
    if (fileInput) {
      fileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          this.scanFromUploadedFile(file);
          fileInput.value = '';
        }
      });
    }
  }

  getPreviousReadingBaseline() {
    const prevInput = document.getElementById('rdg-previous-input');
    const val = prevInput ? Number(prevInput.value) : 0;
    return (!isNaN(val) && val >= 0) ? val : 0;
  }

  getNumberFromDigits() {
    if (this.detectedReadingStr && /^\d+(\.\d+)?$/.test(this.detectedReadingStr)) {
      return Number(this.detectedReadingStr);
    }
    return null;
  }

  playLockBeep() {
    try {
      if (navigator.vibrate) navigator.vibrate(75);
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1046.5, ctx.currentTime);
      osc.frequency.setValueAtTime(1318.5, ctx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
      setTimeout(() => { try { ctx.close(); } catch (_) {} }, 220);
    } catch (_) {}
  }

  async openScannerModal() {
    if (!window.app || !window.app.activeConsumer) {
      alert('Please select a consumer or water meter pin first before scanning.');
      return;
    }

    const modal = document.getElementById('modal-ai-meter-scanner');
    if (!modal) return;
    modal.classList.add('active');
    this.isOpen = true;
    this.isScanningFrame = false;
    this.simulationMode = null;
    this.registerDetected = false;
    this.lastDetectionBox = null;
    this.lastQualityAssessment = null;
    this._pendingOriginalCapture = null;
    this.lastTesseractRunAt = 0;
    this.hasPlayedLockChime = false;
    this.manualOverrideActive = false;
    this.lastAiMetadata = null;
    this.detectedReadingStr = '';
    this.digits = [];
    this.lastRenderedDigitsStr = '';
    this.confidence = 0;

    if (this.quality) this.quality.reset();
    if (this.detector) this.detector.reset();
    if (this.validator) this.validator.reset();
    if (this.recognizer) this.recognizer.initOfflineWorker();

    const prev = this.getPreviousReadingBaseline();
    const manualInput = document.getElementById('ai-manual-reading-input');
    if (manualInput) manualInput.value = '';
    const roiPreviewWrap = document.getElementById('ai-roi-preview-wrap');
    if (roiPreviewWrap) roiPreviewWrap.style.display = 'none';
    this.setGuideVisualState('searching');
    this.clearDetectionOverlay();
    this.updateGlassDiagnostic('SEARCHING', 'Align ONLY the rectangular number window inside the frame');
    this.renderRollerDrums(false);

    const prevBadge = document.getElementById('ai-scanner-prev-badge');
    if (prevBadge) prevBadge.textContent = `Prev: ${prev} m³`;

    const consumerBadge = document.getElementById('ai-scanner-consumer-label');
    if (consumerBadge && window.app.activeConsumer) {
      const meterNo = window.app.activeMeter ? window.app.activeMeter.meterNo : 'Meter';
      consumerBadge.textContent = `${window.app.activeConsumer.name} • ${meterNo}`;
    }

    await this.startCameraStream();
  }

  closeScannerModal() {
    this.stopCameraStream();
    this.isScanningFrame = false;
    this._pendingOriginalCapture = null;
    if (this.rollAnimTimer) {
      clearInterval(this.rollAnimTimer);
      this.rollAnimTimer = null;
    }
    // Scrub temporary in-memory canvases cleanly on close
    ['ai-scanner-sim-canvas', 'ai-detection-overlay-canvas', 'ai-preprocessed-strip-canvas'].forEach((id) => {
      const el = document.getElementById(id);
      if (el && typeof el.getContext === 'function') {
        const ctx = el.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, el.width, el.height);
      }
    });
    const modal = document.getElementById('modal-ai-meter-scanner');
    if (modal) modal.classList.remove('active');
    this.isOpen = false;
  }

  setGuideVisualState(mode) {
    const guide = document.getElementById('ai-register-guide-box');
    if (!guide) return;
    guide.classList.remove('is-aligned', 'is-warning', 'is-unreadable');
    if (mode === 'aligned') guide.classList.add('is-aligned');
    else if (mode === 'unreadable') guide.classList.add('is-unreadable');
    else if (mode === 'warning') guide.classList.add('is-warning');
  }

  async startCameraStream() {
    const video = document.getElementById('ai-scanner-video');
    const simCanvas = document.getElementById('ai-scanner-sim-canvas');
    if (simCanvas) simCanvas.style.display = 'none';
    if (video) video.style.display = 'block';

    if (!this.camera) return;
    const res = await this.camera.start(video);
    if (!res.ok) {
      this.updateGlassDiagnostic('SEARCHING', `⚠️ ${res.message} (You can use Photo File or Demo below)`);
      if (res.code === 'UNSUPPORTED' || res.code === 'NO_CAMERA') {
        this.runClientDemoSimulation('linflow');
      }
      return;
    }

    const torchBtn = document.getElementById('btn-ai-toggle-torch');
    if (torchBtn) {
      torchBtn.textContent = res.torchSupported ? '⚡ Flash: OFF' : '⚡ Flash: N/A';
      torchBtn.disabled = !res.torchSupported;
    }

    if (this.analysisInterval) {
      clearTimeout(this.analysisInterval);
      this.analysisInterval = null;
    }
    const scheduleNextScan = () => {
      if (!this.isOpen) return;
      this.analysisInterval = setTimeout(async () => {
        if (!this.isOpen) return;
        if (!document.hidden && !this.simulationMode && !this.manualOverrideActive) {
          await this.performAIScan(false);
        }
        if (this.isOpen) {
          requestAnimationFrame(scheduleNextScan);
        }
      }, 240);
    };
    scheduleNextScan();
  }

  stopCameraStream() {
    if (this.analysisInterval) {
      clearTimeout(this.analysisInterval);
      this.analysisInterval = null;
    }
    if (this.camera) this.camera.stop();
    const torchBtn = document.getElementById('btn-ai-toggle-torch');
    if (torchBtn) {
      torchBtn.textContent = '⚡ Flash: OFF';
      torchBtn.style.background = '';
      torchBtn.disabled = false;
    }
  }

  async toggleTorch() {
    if (!this.camera) return;
    const res = await this.camera.toggleTorch();
    const torchBtn = document.getElementById('btn-ai-toggle-torch');
    if (res.ok && torchBtn) {
      torchBtn.textContent = res.enabled ? '⚡ Flash: ON' : '⚡ Flash: OFF';
      torchBtn.style.background = res.enabled ? 'rgba(245, 158, 11, 0.25)' : '';
    } else if (!res.ok && window.app && window.app.showToast) {
      window.app.showToast(res.message || 'Flashlight unavailable on this device.', 2000);
    }
  }

  // Backward-compatible wrappers for automated verification & direct callers
  detectMeterRegisterInFrame(imgData) {
    if (!this.detector) return { found: false };
    const validator = this.recognizer
      ? (data, box) => this.recognizer.classifyTopological(data, box)
      : null;
    return this.detector.detectRaw(imgData, validator);
  }

  segmentAndClassifyRegisterDigits(imgData, box) {
    if (!this.recognizer) return { digits: [0, 0, 0, 0, 0], confidence: 0, validCharCount: 0, charBoxes: [] };
    return this.recognizer.classifyTopological(imgData, box);
  }

  async performAIScan(allowSingleStill = false) {
    if (!this.camera || !this.detector || !this.recognizer || !this.validator) return;
    if (this.manualOverrideActive || this.isScanningFrame) return;

    this.isScanningFrame = true;
    try {
      const video = document.getElementById('ai-scanner-video');
      const simCanvas = document.getElementById('ai-scanner-sim-canvas');
      const wrapEl = document.getElementById('ai-viewfinder-wrap');
      const guideEl = document.getElementById('ai-register-guide-box');

      // Stage 1: Lightweight ROI Capture inside fixed rectangular guide
      const roiFrame = this.camera.captureGuidedRoiFrame(video, simCanvas, wrapEl, guideEl, 360);
      if (!roiFrame) return;

      const { roiCanvas, roiW, roiH, roiNorm, analysisW, analysisH } = roiFrame;
      const roiCtx = roiCanvas.getContext('2d', { willReadFrequently: true });
      const roiImgData = roiCtx.getImageData(0, 0, roiW, roiH);

      // Stage 2: Dedicated Image Quality Assessment BEFORE expensive OCR
      const qAssessment = this.quality
        ? this.quality.assessQuality(roiImgData, { immediate: allowSingleStill })
        : { classification: 'READABLE', isReadable: true, isCaptureProblem: false, isPhysicalDeterioration: false, metrics: {} };
      this.lastQualityAssessment = qAssessment;
      this.updateQualityBadge(qAssessment);

      // Capture unmodified original Blob when physical deterioration is detected so inspector sees real meter image
      if (!qAssessment.isReadable) {
        this.registerDetected = false;
        this.confidence = 0;
        this.detectedReadingStr = '';
        this.digits = [];
        this.lastAiMetadata = null;
        this.clearDetectionOverlay();

        if (qAssessment.isPhysicalDeterioration) {
          this.setGuideVisualState('unreadable');
          this.validator.evaluateFrame(null, this.getPreviousReadingBaseline(), allowSingleStill, { qualityAssessment: qAssessment });
          if (!this._pendingOriginalCapture && (this.autoCaptureEnabled || allowSingleStill)) {
            this._pendingOriginalCapture = await this.camera.captureOriginalStillBlob(video, simCanvas, 0.90);
          }
          this.updateGlassDiagnostic('MOSS_ALGAE', `⚠️ ${qAssessment.classification}: ${qAssessment.reason}`);
        } else {
          // Temporary capture issue (blur, dark, glare, motion) -> ask recapture, NEVER classify as damaged meter!
          this.setGuideVisualState('warning');
          this.validator.evaluateFrame(null, this.getPreviousReadingBaseline(), allowSingleStill, { qualityAssessment: qAssessment });
          this.updateGlassDiagnostic('LOW_CONTRAST', qAssessment.reason);
        }
        this.renderRollerDrums(false);
        return;
      }

      // Stage 3: Display Region Localization inside ROI (ignores background serials & walls)
      const det = this.detector.analyzeGuidedRoi(roiImgData, {
        immediate: allowSingleStill,
        polarity: this.polarityMode,
        profileId: 'AUTO_GUIDE_REGISTER'
      });

      if (!det.found) {
        this.registerDetected = false;
        this.confidence = 0;
        if (this.validator) this.validator.reset();
        this.detectedReadingStr = '';
        this.digits = [];
        this.lastAiMetadata = null;
        this.clearDetectionOverlay();
        this.setGuideVisualState(det.status === 'OUTSIDE_GUIDE' ? 'warning' : 'searching');
        this.updateGlassDiagnostic('SEARCHING', det.reason || 'Position ONLY the rectangular number display inside guide');
        this.renderRollerDrums(false);
        return;
      }

      if (det.mossObstructed || det.type === 'MOSS_OBSTRUCTED') {
        this.registerDetected = false;
        this.confidence = 0;
        this.validator.setState(this.STATES.UNREADABLE);
        this.detectedReadingStr = '';
        this.digits = [];
        this.lastAiMetadata = null;
        this.clearDetectionOverlay();
        this.setGuideVisualState('unreadable');
        if (!this._pendingOriginalCapture && (this.autoCaptureEnabled || allowSingleStill)) {
          this._pendingOriginalCapture = await this.camera.captureOriginalStillBlob(video, simCanvas, 0.90);
        }
        this.updateGlassDiagnostic('MOSS_ALGAE', '⚠️ MOSS_ALGAE_DIRT: Heavy moss ("lumot") obstructing display — Save Image & Queue Inspection');
        this.renderRollerDrums(false);
        return;
      }

      this.registerDetected = true;
      this.lastDetectionBox = det;
      this.setGuideVisualState('aligned');
      if (this.validator.state === this.STATES.SEARCHING || this.validator.state === this.STATES.LOST) {
        this.validator.setState(det.trackingState || this.STATES.READING);
      }

      const now = Date.now();
      if (!allowSingleStill && this.recognizer.tesseractReady && (now - this.lastTesseractRunAt < 250)) {
        return;
      }
      this.lastTesseractRunAt = now;

      let rfKey = '';
      try { rfKey = sessionStorage.getItem('dicklum_ai_rf_key') || ''; } catch (_) {}

      const prevBaseline = this.getPreviousReadingBaseline();
      const rec = await this.recognizer.recognizeGuidedRoi(roiCanvas, det, {
        redHandlingMode: this.redHandlingMode,
        expectedDigits: this.expectedDigits || null,
        antiMoss: Boolean(det.hasPartialMoss || qAssessment.hasPartialMoss),
        provider: this.inferenceProvider,
        roboflowApiKey: rfKey,
        roboflowModelId: this.roboflowModelId,
        allowSyncFallback: true
      });

      if (rec && rec.normCanvas) {
        this._renderRoiPreviewStrip(rec.normCanvas);
        rec.normCanvas.width = 0;
        rec.normCanvas.height = 0;
      }

      if (!this.isOpen) return;
      await this._handleRecognitionResult(
        rec, prevBaseline, det, roiW, roiH, roiNorm, analysisW, analysisH,
        allowSingleStill, qAssessment, video, simCanvas
      );
    } finally {
      this.isScanningFrame = false;
    }
  }

  _renderRoiPreviewStrip(normCanvas) {
    const wrap = document.getElementById('ai-roi-preview-wrap');
    const stripCanvas = document.getElementById('ai-preprocessed-strip-canvas');
    if (!wrap || !stripCanvas || !normCanvas || !normCanvas.width || !normCanvas.height) return;
    wrap.style.display = 'block';
    const ctx = stripCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, stripCanvas.width, stripCanvas.height);
    ctx.drawImage(normCanvas, 0, 0, stripCanvas.width, stripCanvas.height);
  }

  updateQualityBadge(qAssessment) {
    const el = document.getElementById('ai-quality-classification-badge');
    if (!el || !qAssessment) return;
    const cls = qAssessment.classification || 'READABLE';
    el.textContent = `QUALITY: ${cls}`;
    if (cls === 'READABLE') {
      el.className = 'badge badge-success';
    } else if (cls === 'POOR_CAPTURE_QUALITY') {
      el.className = 'badge badge-warning';
    } else {
      el.className = 'badge badge-danger';
    }
  }

  async _handleRecognitionResult(rec, prevBaseline, det, roiW, roiH, roiNorm, frameW, frameH, allowSingleStill, qAssessment, video, simCanvas) {
    const rolloverChecked = Boolean(document.getElementById('rdg-override-checkbox')?.checked);
    const evalRes = this.validator.evaluateFrame(rec, prevBaseline, allowSingleStill, {
      qualityAssessment: qAssessment,
      expectedDigits: this.expectedDigits || null,
      rolloverOverride: rolloverChecked
    });
    const charBoxes = (rec && rec.charBoxes) || [];

    if (evalRes.halfRolled) {
      this.lastQualityAssessment = {
        ...(qAssessment || {}),
        classification: 'INCOMPLETE_TRANSITIONING',
        isReadable: false,
        isPhysicalDeterioration: false,
        reason: evalRes.reason
      };
      this.updateQualityBadge(this.lastQualityAssessment);
      if (!this._pendingOriginalCapture && (this.autoCaptureEnabled || allowSingleStill)) {
        this._pendingOriginalCapture = await this.camera.captureOriginalStillBlob(video, simCanvas, 0.90);
      }
      this.detectedReadingStr = evalRes.reading || '';
      this.digits = [];
      this.confidence = evalRes.confidence || 0;
      this.lastAiMetadata = null;
      this.drawDetectionOverlay(frameW, frameH, det, charBoxes, roiW, roiH, roiNorm);
      this.updateGlassDiagnostic('LOW_CONTRAST', '⚠️ Transitioning digit wheel detected — verify manually or queue inspection');
      this.renderRollerDrums(false);
      return;
    }

    if (evalRes.uncertain || (!evalRes.stable && !evalRes.matchStreak)) {
      this.detectedReadingStr = '';
      this.digits = [];
      this.confidence = evalRes.confidence || 0;
      this.lastAiMetadata = null;
      this.drawDetectionOverlay(frameW, frameH, det, charBoxes, roiW, roiH, roiNorm);
      this.updateGlassDiagnostic(
        'LOW_CONTRAST',
        evalRes.reason || 'Reading digits inside display... hold camera steady'
      );
      this.renderRollerDrums(false);
      return;
    }

    if (!evalRes.stable) {
      this.confidence = evalRes.confidence || 0;
      this.detectedReadingStr = evalRes.reading || '';
      this.digits = this.detectedReadingStr ? this.detectedReadingStr.replace('.', '').split('').map(Number) : [];
      this.lastAiMetadata = null;
      this.drawDetectionOverlay(frameW, frameH, det, charBoxes, roiW, roiH, roiNorm);
      this.updateGlassDiagnostic(
        'LOW_CONTRAST',
        `Verifying consecutive frames (${evalRes.matchStreak || 1}/${evalRes.requiredMatches || 3})... ${evalRes.reading}`
      );
      this.renderRollerDrums(false);
      return;
    }

    // Quality + Localization + Sequence + Multi-frame consistency PASSED!
    // Capture unmodified full-frame original Blob once per locked reading (avoids re-encoding 1080p JPEG every 240ms)
    if (this.detectedReadingStr && this.detectedReadingStr !== evalRes.reading) {
      this._pendingOriginalCapture = null;
    }
    if (!this._pendingOriginalCapture && (this.autoCaptureEnabled || allowSingleStill)) {
      this._pendingOriginalCapture = await this.camera.captureOriginalStillBlob(video, simCanvas, 0.88);
    }

    this.confidence = evalRes.confidence;
    this.detectedReadingStr = evalRes.reading;
    this.lastAiMetadata = {
      recognizedReading: evalRes.reading,
      numericValue: evalRes.numericValue,
      confidence: evalRes.confidence,
      minDigitConfidence: evalRes.minDigitConfidence,
      acceptanceStatus: evalRes.acceptanceStatus,
      classification: evalRes.classification || 'READABLE',
      providerUsed: rec && rec.providerUsed ? rec.providerUsed : 'ON_DEVICE',
      profileId: evalRes.profileId,
      redHandlingMode: this.redHandlingMode,
      warnings: evalRes.warnings,
      status: evalRes.status,
      confirmedAt: evalRes.confirmedAt
    };

    this.animateRollerDrumsTo(evalRes.digits || [], evalRes.reading);
    this.drawDetectionOverlay(frameW, frameH, det, charBoxes, roiW, roiH, roiNorm);

    if (!this.hasPlayedLockChime) {
      this.hasPlayedLockChime = true;
      this.playLockBeep();
    }

    const warnNote = evalRes.warnings.includes('UNUSUALLY_HIGH_CONSUMPTION')
      ? ' (⚠️ High Usage — Verify)'
      : (evalRes.warnings.includes('LOWER_THAN_PREVIOUS_OR_ROLLOVER') ? ' (⚠️ Below Previous — Verify)' : '');
    this.updateGlassDiagnostic(
      'CLEAR',
      `✓ ${evalRes.acceptanceStatus} (${evalRes.confidence}%): ${evalRes.reading} m³${warnNote} — Tap Confirm to save`
    );
  }

  drawDetectionOverlay(frameW, frameH, det, charBoxes = [], roiW = 360, roiH = 100, roiNorm = null) {
    const overlay = document.getElementById('ai-detection-overlay-canvas');
    if (!overlay || !det || !det.found) return;
    overlay.width = frameW;
    overlay.height = frameH;
    const ctx = overlay.getContext('2d');
    ctx.clearRect(0, 0, frameW, frameH);

    // Map ROI coordinates cleanly back inside the fixed rectangular guide area ONLY
    const rLeft = roiNorm ? roiNorm.nx * frameW : frameW * 0.12;
    const rTop = roiNorm ? roiNorm.ny * frameH : frameH * 0.36;
    const rWidth = roiNorm ? roiNorm.nw * frameW : frameW * 0.76;
    const rHeight = roiNorm ? roiNorm.nh * frameH : frameH * 0.28;
    const sx = rWidth / Math.max(1, roiW);
    const sy = rHeight / Math.max(1, roiH);

    if (det.redLitersBox && this.redHandlingMode === 'EXCLUDE_RED') {
      const rb = det.redLitersBox;
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(rLeft + rb.x * sx, rTop + rb.y * sy, rb.w * sx, rb.h * sy);
      ctx.restore();
    }

    if (charBoxes && charBoxes.length > 0) {
      ctx.save();
      ctx.font = 'bold 9.5px monospace';
      for (const cb of charBoxes) {
        const bx = rLeft + cb.x * sx;
        const by = rTop + cb.y * sy;
        const bw = cb.w * sx;
        const bh = cb.h * sy;
        ctx.strokeStyle = cb.isRed ? '#F87171' : '#22C55E';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, by, bw, bh);
        if (cb.digit !== undefined && cb.digit !== null) {
          const lx = bx + Math.max(0, Math.floor((bw - 10) / 2));
          const ly = Math.min(frameH - 4, by + bh + 12);
          ctx.fillStyle = 'rgba(6, 78, 59, 0.94)';
          ctx.fillRect(lx - 2, ly - 9, 13, 11);
          ctx.fillStyle = cb.isRed ? '#FCA5A5' : '#6EE7B7';
          ctx.fillText(String(cb.digit), lx + 1, ly);
        }
      }
      ctx.restore();
    }
  }

  clearDetectionOverlay() {
    const overlay = document.getElementById('ai-detection-overlay-canvas');
    if (overlay) overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height);
  }

  updateGlassDiagnostic(status, message) {
    this.glassStatus = status;
    this.glassMessage = message;
    const banner = document.getElementById('ai-glass-diagnostic-banner');
    const statusText = document.getElementById('ai-auto-hover-status-text');
    const isStable = (this.validator && this.validator.state === this.STATES.STABLE) || this.manualOverrideActive;
    if (statusText) {
      if (status === 'MOSS_ALGAE') {
        statusText.textContent = 'UNREADABLE • OBSTRUCTED';
      } else if (isStable && this.detectedReadingStr) {
        statusText.textContent = `✓ VERIFIED: ${this.detectedReadingStr} m³`;
      } else if (this.registerDetected) {
        statusText.textContent = this.validator ? this.validator.state : 'READING';
      } else {
        statusText.textContent = 'ROI LOCKED • ALIGN';
      }
    }
    if (!banner) return;

    banner.textContent = message;
    if (status === 'MOSS_ALGAE') {
      banner.style.background = 'rgba(220, 38, 38, 0.22)';
      banner.style.borderColor = 'rgba(248, 113, 113, 0.55)';
      banner.style.color = '#FCA5A5';
    } else if (status === 'LOW_CONTRAST' || status === 'GLARE' || status === 'SEARCHING') {
      banner.style.background = 'rgba(245, 158, 11, 0.18)';
      banner.style.borderColor = 'rgba(251, 191, 36, 0.45)';
      banner.style.color = '#FDE68A';
    } else {
      banner.style.background = 'rgba(16, 185, 129, 0.18)';
      banner.style.borderColor = 'rgba(52, 211, 153, 0.45)';
      banner.style.color = '#6EE7B7';
    }
  }

  runClientDemoSimulation(type = 'linflow') {
    this.simulationMode = type;
    this.isScanningFrame = false;
    this._pendingOriginalCapture = null;
    this.registerDetected = false;
    this.confidence = 0;
    this.detectedReadingStr = '';
    this.digits = [];
    this.lastRenderedDigitsStr = '';
    this.lastAiMetadata = null;
    if (this.quality) this.quality.reset();
    if (this.detector) this.detector.reset();
    if (this.validator) this.validator.reset();
    const video = document.getElementById('ai-scanner-video');
    const simCanvas = document.getElementById('ai-scanner-sim-canvas');
    if (!simCanvas) return;

    if (video) video.style.display = 'none';
    simCanvas.style.display = 'block';
    const w = 480, h = 360;
    simCanvas.width = w;
    simCanvas.height = h;

    const ctx = simCanvas.getContext('2d');
    ctx.fillStyle = '#0F141C';
    ctx.fillRect(0, 0, w, h);

    // Outer circular meter body & realistic background distractors OUTSIDE the center ROI guide
    ctx.save();
    ctx.beginPath();
    ctx.arc(240, 180, 148, 0, Math.PI * 2);
    ctx.fillStyle = '#E2E0D8';
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#9A6B4C';
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SN-99887766', 240, 62); // Serial number outside guide (must NEVER be read!)
    ctx.fillText('CLASS B Qn1.5 2026', 240, 305); // Specs outside guide
    ctx.restore();

    if (type === 'linflow') {
      ctx.fillStyle = '#0284C7';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('LINFLOW • SNI', 240, 255);

      const regX = 165, regY = 166, blackW = 92, redW = 66, regH = 30;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(regX, regY, blackW, regH);
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.strokeRect(regX, regY, blackW + redW, regH);

      const dStr = '2549';
      for (let i = 0; i < 4; i++) {
        const cx = regX + i * 23;
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx, regY, 23, regH);
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 19px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dStr[i], cx + 11, regY + regH / 2 + 1);
      }
      for (let r = 0; r < 3; r++) {
        const rx = regX + blackW + r * 22;
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(rx, regY + 1, 21, regH - 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 17px monospace';
        ctx.fillText(r === 0 ? '8' : (r === 1 ? '9' : '1'), rx + 10, regY + regH / 2 + 1);
      }
    } else if (type === 'clean' || type === 'cloudy' || type === 'itron' || type === 'scratched') {
      ctx.fillStyle = '#1E293B';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Itron', 240, 122);

      const regX = 148, regY = 165, blackW = 120, redW = 66, regH = 30;
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(regX, regY, blackW, regH);
      ctx.fillStyle = '#B91C1C';
      ctx.fillRect(regX + blackW, regY, redW, regH);

      const dStr = '01386';
      for (let i = 0; i < 5; i++) {
        const cx = regX + i * 24;
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx, regY, 24, regH);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = 'bold 19px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dStr[i], cx + 12, regY + regH / 2 + 1);
      }
      if (type === 'cloudy' || type === 'scratched') {
        // Low-contrast cloudy veil simulation -> should be flagged uncertain/blurry
        ctx.fillStyle = 'rgba(180, 190, 200, 0.88)';
        ctx.fillRect(regX - 10, regY - 10, blackW + redW + 20, regH + 20);
      }
    } else if (type === 'moss') {
      ctx.fillStyle = 'rgba(34, 139, 34, 0.85)';
      for (let m = 0; m < 180; m++) {
        ctx.beginPath();
        ctx.arc(90 + (m * 37) % 300, 95 + (m * 53) % 180, 10 + (m % 14), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    this.hasPlayedLockChime = false;
    this.manualOverrideActive = false;
    this.performAIScan(true);
  }

  animateRollerDrumsTo(targetDigits, exactReadingStr = null) {
    const str = exactReadingStr != null ? String(exactReadingStr) : targetDigits.join('');
    this.detectedReadingStr = str;
    if (this.lastRenderedDigitsStr === str) {
      this.digits = [...targetDigits];
      this.renderRollerDrums(false);
      return;
    }

    this.lastRenderedDigitsStr = str;
    if (this.rollAnimTimer) clearInterval(this.rollAnimTimer);

    let step = 0;
    const maxSteps = 4;
    this.rollAnimTimer = setInterval(() => {
      step++;
      if (step >= maxSteps) {
        clearInterval(this.rollAnimTimer);
        this.rollAnimTimer = null;
        this.digits = [...targetDigits];
        this.renderRollerDrums(true);
      } else {
        this.digits = targetDigits.map((td, idx) => (td + maxSteps - step + idx) % 10);
        this.renderRollerDrums(true);
      }
    }, 36);
  }

  adjustSingleDrum(idx, delta) {
    if (idx < 0 || idx >= this.digits.length) return;
    this.digits[idx] = (Number(this.digits[idx] || 0) + delta + 10) % 10;
    // Rebuild formatted reading preserving decimal point if BLACK_PLUS_RED_DECIMAL was active
    const hadDot = this.detectedReadingStr && this.detectedReadingStr.includes('.');
    if (hadDot) {
      const dotPos = this.detectedReadingStr.indexOf('.');
      const raw = this.digits.join('');
      this.detectedReadingStr = `${raw.slice(0, dotPos)}.${raw.slice(dotPos)}`;
    } else {
      this.detectedReadingStr = this.digits.join('');
    }
    this.manualOverrideActive = true;
    this.confidence = 100;
    this.lastAiMetadata = {
      recognizedReading: this.detectedReadingStr,
      numericValue: Number(this.detectedReadingStr),
      confidence: 100,
      profileId: 'MANUAL_CORRECTED',
      redHandlingMode: this.redHandlingMode,
      status: 'MANUALLY_CONFIRMED',
      confirmedAt: new Date().toISOString()
    };
    const manualInput = document.getElementById('ai-manual-reading-input');
    if (manualInput) manualInput.value = this.detectedReadingStr;
    this.updateGlassDiagnostic('CLEAR', `Adjusted Reading Ready: ${this.detectedReadingStr} m³ — Tap Confirm to fill form`);
    this.renderRollerDrums(false);
  }

  scanFromUploadedFile(file) {
    // Ephemeral in-memory image evaluation ONLY — never saved to DB, LocalStorage, or IndexedDB
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const video = document.getElementById('ai-scanner-video');
        const simCanvas = document.getElementById('ai-scanner-sim-canvas');
        if (!simCanvas) return;
        this.simulationMode = 'photo';
        if (video) video.style.display = 'none';
        simCanvas.style.display = 'block';
        simCanvas.width = img.width > 960 ? 960 : img.width;
        simCanvas.height = Math.round(img.height * (simCanvas.width / img.width));
        simCanvas.getContext('2d').drawImage(img, 0, 0, simCanvas.width, simCanvas.height);
        this.hasPlayedLockChime = false;
        this.manualOverrideActive = false;
        this.performAIScan(true);
      };
      img.onerror = () => {
        if (window.app && typeof window.app.showToast === 'function') {
          window.app.showToast('Could not read image file. Please select a valid JPG/PNG photo.', 2800);
        }
      };
      img.src = ev.target.result;
    };
    reader.onerror = () => {
      if (window.app && typeof window.app.showToast === 'function') {
        window.app.showToast('Failed to load selected photo file.', 2600);
      }
    };
    reader.readAsDataURL(file);
  }

  renderRollerDrums(isRolling = false) {
    const container = document.getElementById('ai-roller-drums-container');
    const confBadge = document.getElementById('ai-confidence-badge');
    const usagePreview = document.getElementById('ai-live-usage-preview');
    const pillEl = document.getElementById('ai-detected-reading-pill');
    const btnApply = document.getElementById('btn-ai-apply-reading');
    if (!container) return;

    const prev = this.getPreviousReadingBaseline();
    const curr = this.getNumberFromDigits();
    const isStable = Boolean((this.validator && this.validator.state === this.STATES.STABLE) || this.manualOverrideActive);
    const hasReading = curr !== null && this.detectedReadingStr.length > 0;

    if (pillEl) {
      pillEl.textContent = hasReading ? `${this.detectedReadingStr} m³` : '--';
    }

    if (btnApply) {
      btnApply.disabled = !(isStable && hasReading);
      btnApply.textContent = (isStable && hasReading)
        ? `✓ Confirm ${this.detectedReadingStr} m³ & Fill Billing Form`
        : 'Align & Verify Reading to Confirm';
    }

    if (confBadge) {
      if (this.glassStatus === 'MOSS_ALGAE') {
        confBadge.textContent = 'UNREADABLE (MOSS/OBSTRUCTED)';
        confBadge.className = 'badge badge-danger';
      } else if (this.manualOverrideActive) {
        confBadge.textContent = 'MANUAL CONFIRMED (100%)';
        confBadge.className = 'badge badge-success';
      } else if (isStable && this.confidence > 0) {
        confBadge.textContent = `✓ STABLE (${this.confidence}%)`;
        confBadge.className = 'badge badge-success';
      } else if (this.registerDetected && this.confidence > 0) {
        confBadge.textContent = `VERIFYING (${this.confidence}%)`;
        confBadge.className = 'badge badge-warning';
      } else {
        confBadge.textContent = this.validator ? this.validator.state : 'ALIGNING';
        confBadge.className = 'badge badge-warning';
      }
    }

    if (!this.digits || this.digits.length === 0) {
      container.innerHTML = `<div style="font-size:12px;font-weight:700;color:#64748B;padding:12px 4px;font-family:var(--font-mono);">[ Align numbers inside rectangle or use Manual Fix ]</div>`;
    } else {
      container.innerHTML = this.digits.map((d, idx) => `
        <div class="ai-drum-col">
          <button type="button" class="ai-drum-step-btn" data-drum-idx="${idx}" data-delta="1" aria-label="Increase digit">▲</button>
          <div class="ai-drum-wheel ${isRolling ? 'rolling' : ''}" style="border-color: ${isStable ? '#22C55E' : '#38BDF8'}; box-shadow: ${isStable ? '0 0 10px rgba(34, 197, 94, 0.45)' : 'none'};">${d}</div>
          <button type="button" class="ai-drum-step-btn" data-drum-idx="${idx}" data-delta="-1" aria-label="Decrease digit">▼</button>
        </div>
      `).join('') + `<div style="font-size:14px; font-weight:800; color:#94A3B8; margin-left:4px; align-self:center;">m³</div>`;

      container.querySelectorAll('.ai-drum-step-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.adjustSingleDrum(Number(btn.dataset.drumIdx), Number(btn.dataset.delta));
        });
      });
    }

    if (usagePreview) {
      const diff = hasReading ? (curr - prev) : 0;
      const usage = hasReading ? Math.max(0, Math.round(diff * 1000) / 1000) : 0;
      let estDueLabel = '—';
      if (hasReading && diff >= 0) {
        if (typeof window !== 'undefined' && window.billingEngine) {
          try {
            const rawTariff = (window.app && window.app.cachedSettings && window.app.cachedSettings.tariff) || {};
            const activeTariff = Object.assign({}, rawTariff, {
              minimumCharge: Number(rawTariff.minimumCharge ?? rawTariff.minimumChargePesos) || 100.00,
              minimumAllowance: Number(rawTariff.minimumAllowance ?? rawTariff.minimumCoverageM3) || 10,
              excessRate: Number(rawTariff.excessRate ?? rawTariff.excessPerM3Pesos) || 15.00
            });
            const calc = window.billingEngine.calculate(prev, curr, activeTariff);
            if (calc && typeof calc.totalAmountDue === 'number' && !isNaN(calc.totalAmountDue)) {
              estDueLabel = `₱${calc.totalAmountDue.toFixed(0)}`;
            }
          } catch (_) {
            estDueLabel = 'Check';
          }
        } else {
          estDueLabel = usage === 0 ? '₱0' : `₱${(100 + Math.max(0, usage - 10) * 15).toFixed(0)}`;
        }
      } else if (hasReading && diff < 0) {
        estDueLabel = 'Check';
      }
      usagePreview.innerHTML = `
        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; background: rgba(15, 23, 42, 0.9); border: 1px solid rgba(56, 189, 248, 0.3); border-radius: 6px; padding: 7px 6px; text-align: center;">
          <div>
            <div style="font-size: 8.5px; font-weight: 700; color: #94A3B8; text-transform: uppercase;">Previous</div>
            <div style="font-size: 12.5px; font-weight: 800; color: #CBD5E1; font-family: var(--font-mono);">${prev} m³</div>
          </div>
          <div>
            <div style="font-size: 8.5px; font-weight: 700; color: #34D399; text-transform: uppercase;">Detected</div>
            <div style="font-size: 12.5px; font-weight: 800; color: #FFFFFF; font-family: var(--font-mono);">${hasReading ? `${this.detectedReadingStr} m³` : '--'}</div>
          </div>
          <div>
            <div style="font-size: 8.5px; font-weight: 700; color: #38BDF8; text-transform: uppercase;">Usage</div>
            <div style="font-size: 12.5px; font-weight: 800; color: #38BDF8; font-family: var(--font-mono);">${!hasReading ? '--' : (diff >= 0 ? `${usage} m³` : '⚠️ Low')}</div>
          </div>
          <div>
            <div style="font-size: 8.5px; font-weight: 700; color: #34D399; text-transform: uppercase;">Est. Bill</div>
            <div style="font-size: 12.5px; font-weight: 800; color: #34D399; font-family: var(--font-mono);">${estDueLabel}</div>
          </div>
        </div>
      `;
    }
  }

  async applyScannedReadingToForm(closeAfterApply = true) {
    // STRICT CONFIRMATION GATE: Populates billing form ONLY when user clicks Confirm!
    const scannedValue = this.getNumberFromDigits();
    const isStable = Boolean((this.validator && this.validator.state === this.STATES.STABLE) || this.manualOverrideActive);
    if (!isStable || scannedValue === null) {
      if (window.app && typeof window.app.showToast === 'function') {
        window.app.showToast('⚠️ Reading not yet verified — align numbers inside frame or enter via Manual Fix.', 2600);
      }
      return false;
    }

    // Ensure unmodified original full-frame Blob is captured and saved to IndexedDB (`meterImages`)
    const video = document.getElementById('ai-scanner-video');
    const simCanvas = document.getElementById('ai-scanner-sim-canvas');
    if (!this._pendingOriginalCapture && this.camera) {
      this._pendingOriginalCapture = await this.camera.captureOriginalStillBlob(video, simCanvas, 0.90);
    }

    const consumer = window.app ? window.app.activeConsumer : null;
    const meter = window.app ? window.app.activeMeter : null;
    let savedImageId = null;

    if (this._pendingOriginalCapture && this._pendingOriginalCapture.blob && this.imageStorage) {
      try {
        const savedImg = await this.imageStorage.saveCapturedImage({
          originalBlob: this._pendingOriginalCapture.blob,
          mimeType: this._pendingOriginalCapture.mimeType,
          byteSize: this._pendingOriginalCapture.byteSize,
          width: this._pendingOriginalCapture.width,
          height: this._pendingOriginalCapture.height,
          createdAt: this._pendingOriginalCapture.capturedAt,
          consumerId: consumer ? consumer.id : null,
          householdId: consumer ? consumer.id : null,
          meterId: meter ? meter.id : null,
          accountNo: consumer ? consumer.accountNo : '',
          qualityAssessment: this.lastQualityAssessment,
          classification: (this.lastQualityAssessment && this.lastQualityAssessment.classification) || 'READABLE',
          recognitionResult: this.detectedReadingStr,
          confidence: this.confidence,
          inspectionStatus: null
        });
        savedImageId = savedImg ? savedImg.id : null;
      } catch (err) {
        if (window.app && typeof window.app.showToast === 'function') {
          window.app.showToast(`Image storage notice: ${err.message}`, 3200);
        }
      }
    }

    const currentInput = document.getElementById('rdg-current-input');
    if (currentInput) {
      currentInput.value = this.detectedReadingStr || String(scannedValue);
      currentInput.dispatchEvent(new Event('input', { bubbles: true }));
      if (savedImageId) currentInput.dataset.aiImageId = savedImageId;
      else delete currentInput.dataset.aiImageId;
      currentInput.dataset.aiMetadata = JSON.stringify({
        ...(this.lastAiMetadata || {}),
        recognizedReading: this.detectedReadingStr,
        confirmedReading: scannedValue,
        consumerId: consumer ? consumer.id : null,
        meterId: meter ? meter.id : null,
        imageId: savedImageId,
        photoSaved: Boolean(savedImageId)
      });
    }

    if (closeAfterApply) {
      this.closeScannerModal();
      if (window.app && typeof window.app.showToast === 'function') {
        window.app.showToast(
          savedImageId
            ? `✓ Confirmed (${this.detectedReadingStr} m³) & Original Meter Image saved!`
            : `✓ Confirmed Reading (${this.detectedReadingStr} m³) applied.`,
          2800
        );
      }
    }
    return true;
  }

  async flagMeterAsUnreadable() {
    // Capture unmodified original Blob, save to `meterImages`, and create inspection queue record
    const video = document.getElementById('ai-scanner-video');
    const simCanvas = document.getElementById('ai-scanner-sim-canvas');
    if (!this._pendingOriginalCapture && this.camera) {
      this._pendingOriginalCapture = await this.camera.captureOriginalStillBlob(video, simCanvas, 0.90);
    }

    const consumer = window.app ? window.app.activeConsumer : null;
    const meter = window.app ? window.app.activeMeter : null;
    const q = this.lastQualityAssessment || { classification: 'MOSS_ALGAE_DIRT', reason: 'Unreadable water meter display flagged by reader.' };
    const cls = (q.classification && q.classification !== 'READABLE' && q.classification !== 'POOR_CAPTURE_QUALITY')
      ? q.classification
      : 'MOSS_ALGAE_DIRT';

    let savedImageId = null;
    let initialStatus = 'PENDING_INSPECTION';

    if (this.inspectionSvc) {
      initialStatus = this.inspectionSvc.mapClassificationToInitialStatus(cls);
    }

    if (this._pendingOriginalCapture && this._pendingOriginalCapture.blob && this.imageStorage) {
      try {
        const imgRec = await this.imageStorage.saveCapturedImage({
          originalBlob: this._pendingOriginalCapture.blob,
          mimeType: this._pendingOriginalCapture.mimeType,
          byteSize: this._pendingOriginalCapture.byteSize,
          width: this._pendingOriginalCapture.width,
          height: this._pendingOriginalCapture.height,
          createdAt: this._pendingOriginalCapture.capturedAt,
          consumerId: consumer ? consumer.id : null,
          householdId: consumer ? consumer.id : null,
          meterId: meter ? meter.id : null,
          accountNo: consumer ? consumer.accountNo : '',
          qualityAssessment: q,
          classification: cls,
          recognitionResult: this.detectedReadingStr || null,
          confidence: this.confidence || 0,
          inspectionStatus: initialStatus
        });
        savedImageId = imgRec ? imgRec.id : null;
      } catch (err) {
        console.warn('Could not save unreadable meter image:', err);
        if (window.app && typeof window.app.showToast === 'function') {
          window.app.showToast(`Image save warning: ${err && err.message ? err.message : 'storage full'}`, 3000);
        }
      }
    }

    if (this.inspectionSvc) {
      try {
        await this.inspectionSvc.createInspectionCase({
          consumerId: consumer ? consumer.id : null,
          householdId: consumer ? consumer.id : null,
          meterId: meter ? meter.id : null,
          consumerName: consumer ? consumer.name : 'Consumer',
          accountNo: consumer ? consumer.accountNo : '',
          meterNo: meter ? meter.meterNo : 'N/A',
          zone: consumer ? consumer.zone : '',
          previousReading: this.getPreviousReadingBaseline(),
          imageId: savedImageId,
          classification: cls,
          qualityAssessment: q,
          aiCandidateReading: this.detectedReadingStr || null,
          confidence: this.confidence || 0,
          aiReason: q.reason || 'Display unreadable — inspection required.'
        });
      } catch (err) {
        console.warn('Could not create inspection queue record:', err);
        if (window.app && typeof window.app.showToast === 'function') {
          window.app.showToast(`Inspection queue warning: ${err && err.message ? err.message : 'database error'}`, 3000);
        }
      }
    }

    const notesInput = document.getElementById('rdg-notes-input');
    if (notesInput) {
      notesInput.value = `[INSPECTION QUEUED: ${cls} -> ${initialStatus}] ${q.reason || 'Needs cleaning/inspection'}`;
    }

    if (window.app && typeof window.app.renderInspectionQueue === 'function') {
      try { await window.app.renderInspectionQueue(); } catch (_) {}
    }

    this.closeScannerModal();
    if (window.app && typeof window.app.showToast === 'function') {
      window.app.showToast(`⚠️ Saved original image & queued for ${initialStatus} (no auto-bill created).`, 3400);
    }
  }
}

if (typeof window !== 'undefined') {
  window.aiMeterScanner = new OfflineAIMeterScanner();
  window.addEventListener('DOMContentLoaded', () => {
    window.aiMeterScanner.init();
  });
}
