/**
 * Phase 3: Black kL Digit-Only Recognition Engine
 * - Crops the detected kL number window at full native camera resolution.
 * - Strictly excludes red/black liter drums.
 * - Normalizes polarity & contrast (p5..p95) before adding quiet border.
 * - Detects partially rotated / half-rolled drum digits.
 * - Runs 100% offline Tesseract LSTM WASM OCR with topological fallback.
 */
(function (global) {
  'use strict';

  class BlackKLRecognizer {
    constructor() {
      this.tesseractWorker = null;
      this.tesseractReady = false;
      this.tesseractBusy = false;
      this.digitTemplates = this._buildMechanicalDigitTemplates();
    }

    _buildMechanicalDigitTemplates() {
      const raw = {
        0: ['01110', '11011', '10001', '10001', '10001', '11011', '01110'],
        1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
        2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
        3: ['01110', '10001', '00001', '00110', '00001', '10001', '01110'],
        4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
        5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
        6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
        7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
        8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
        9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100']
      };
      const out = {};
      for (let d = 0; d <= 9; d++) {
        out[d] = raw[d].map(row => row.split('').map(ch => Number(ch)));
      }
      return out;
    }

    async initOfflineWorker() {
      if (this.tesseractWorker || typeof window === 'undefined' || typeof window.Tesseract === 'undefined') {
        return false;
      }
      try {
        const worker = await window.Tesseract.createWorker('eng', 1, {
          workerPath: './vendor/tesseract/worker.min.js',
          corePath: './vendor/tesseract/tesseract-core-lstm.wasm.js',
          langPath: './vendor/tesseract',
          workerBlobURL: false,
          cacheMethod: 'none'
        });
        await worker.setParameters({
          tessedit_char_whitelist: '0123456789',
          tessedit_pageseg_mode: '7'
        });
        this.tesseractWorker = worker;
        this.tesseractReady = true;
        return true;
      } catch (err) {
        console.warn('Offline LSTM worker fallback to topological classifier:', err);
        return false;
      }
    }

    /**
     * Checks whether any drum cell has split top/bottom ink indicating a half-rolled mechanical drum.
     */
    detectHalfRolledDrums(normImgData, expectedDigits = 5) {
      const { width: w, height: h, data } = normImgData;
      const cellW = w / Math.max(1, expectedDigits);
      const halfRolledFlags = [];
      for (let k = 0; k < expectedDigits; k++) {
        const x1 = Math.floor(k * cellW + cellW * 0.2);
        const x2 = Math.ceil((k + 1) * cellW - cellW * 0.2);
        let topInk = 0, midInk = 0, botInk = 0;
        let topCnt = 0, midCnt = 0, botCnt = 0;
        const yTopEnd = Math.floor(h * 0.25);
        const yMidStart = Math.floor(h * 0.40);
        const yMidEnd = Math.floor(h * 0.60);
        const yBotStart = Math.floor(h * 0.75);

        for (let y = 0; y < h; y++) {
          for (let x = x1; x < x2; x++) {
            const isInk = data[(y * w + x) * 4] < 110;
            if (y < yTopEnd) { topCnt++; if (isInk) topInk++; }
            else if (y >= yMidStart && y <= yMidEnd) { midCnt++; if (isInk) midInk++; }
            else if (y >= yBotStart) { botCnt++; if (isInk) botInk++; }
          }
        }
        const topRatio = topCnt > 0 ? topInk / topCnt : 0;
        const midRatio = midCnt > 0 ? midInk / midCnt : 0;
        const botRatio = botCnt > 0 ? botInk / botCnt : 0;
        // Classic half-rolled drum: ink at both top and bottom edges with a blank gap across the center
        const isHalf = topRatio > 0.22 && botRatio > 0.22 && midRatio < 0.05;
        halfRolledFlags.push(isHalf);
      }
      return halfRolledFlags;
    }

    /**
     * Normalizes a cropped kL register canvas (p5..p95 contrast stretch + polarity inversion).
     * Does NOT include white padding so contrast statistics are never skewed.
     */
    prepareNormalizedCrop(fullCanvas, det, analysisW, analysisH) {
      const scaleX = fullCanvas.width / Math.max(1, analysisW);
      const scaleY = fullCanvas.height / Math.max(1, analysisH);

      const srcX = Math.max(0, Math.round(det.x * scaleX));
      const rawSrcY = Math.round(det.y * scaleY);
      const rawSrcH = Math.round(det.h * scaleY);
      const srcY = Math.max(0, rawSrcY + Math.round(rawSrcH * 0.08));
      const srcW = Math.max(12, Math.min(fullCanvas.width - srcX, Math.round(det.w * scaleX)));
      const srcH = Math.max(8, Math.min(fullCanvas.height - srcY, Math.round(rawSrcH * 0.86)));

      const targetH = Math.max(40, Math.min(64, srcH * 2));
      const targetW = Math.max(88, Math.round(srcW * (targetH / Math.max(1, srcH))));

      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = targetW;
      rawCanvas.height = targetH;
      const rawCtx = rawCanvas.getContext('2d');
      rawCtx.imageSmoothingEnabled = true;
      rawCtx.drawImage(fullCanvas, srcX, srcY, srcW, srcH, 0, 0, targetW, targetH);

      const imgData = rawCtx.getImageData(0, 0, targetW, targetH);
      const d = imgData.data;
      const hist = new Int32Array(256);
      const totalPx = targetW * targetH;
      for (let i = 0; i < d.length; i += 4) {
        const l = Math.max(0, Math.min(255, Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])));
        hist[l]++;
      }
      let p5 = 0, p95 = 255, acc = 0;
      for (let v = 0; v < 256; v++) {
        acc += hist[v];
        if (acc <= totalPx * 0.05) p5 = v;
        if (acc <= totalPx * 0.95) p95 = v;
      }
      const span = Math.max(28, p95 - p5);
      for (let i = 0; i < d.length; i += 4) {
        const rawL = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        let norm = Math.max(0, Math.min(255, Math.round(((rawL - p5) / span) * 255)));
        if (det.polarity === 'WHITE_ON_BLACK') norm = 255 - norm;
        const val = norm > 142 ? 255 : (norm < 92 ? 0 : norm);
        d[i] = val; d[i + 1] = val; d[i + 2] = val;
      }

      // Remove full-height thin vertical drum-divider seams (prevents Tesseract reading "|" as "1")
      for (let x = 0; x < targetW; x++) {
        let darkRows = 0;
        for (let y = 0; y < targetH; y++) {
          if (d[(y * targetW + x) * 4] < 110) darkRows++;
        }
        if (darkRows >= Math.floor(targetH * 0.88)) {
          for (let y = 0; y < targetH; y++) {
            const idx = (y * targetW + x) * 4;
            d[idx] = 255; d[idx + 1] = 255; d[idx + 2] = 255;
          }
        }
      }
      rawCtx.putImageData(imgData, 0, 0);

      // Step 2B: Dynamically segment individual digit columns (4, 5, or 6 digits — never hardcoded!)
      const colInk = new Int16Array(targetW);
      const yTop = Math.floor(targetH * 0.12);
      const yBot = Math.ceil(targetH * 0.88);
      for (let x = 0; x < targetW; x++) {
        let cnt = 0;
        for (let y = yTop; y < yBot; y++) {
          if (d[(y * targetW + x) * 4] < 110) cnt++;
        }
        colInk[x] = cnt;
      }

      const segs = [];
      let inSeg = false, segStart = 0;
      for (let x = 1; x < targetW - 1; x++) {
        if (colInk[x] >= 2) {
          if (!inSeg) { inSeg = true; segStart = x; }
        } else if (inSeg) {
          if (x - segStart >= 3) segs.push({ x1: segStart, x2: x - 1 });
          inSeg = false;
        }
      }
      if (inSeg && targetW - 1 - segStart >= 3) segs.push({ x1: segStart, x2: targetW - 2 });

      // Filter out tiny noise specks and split merged double-wide blobs if needed
      const cleanSegs = [];
      const maxDigitW = Math.max(12, Math.floor(targetW * 0.24));
      for (const s of segs) {
        const sw = s.x2 - s.x1 + 1;
        if (sw > maxDigitW && sw < targetW * 0.65) {
          const parts = Math.max(2, Math.round(sw / Math.max(10, targetW / 5)));
          const pw = sw / parts;
          for (let k = 0; k < parts; k++) {
            cleanSegs.push({ x1: Math.round(s.x1 + k * pw), x2: Math.round(s.x1 + (k + 1) * pw - 1) });
          }
        } else if (sw >= 3 && sw <= targetW * 0.45) {
          cleanSegs.push(s);
        }
      }

      const pad = 22;
      const digitGap = 18;
      let prepCanvas;
      if (cleanSegs.length >= 4 && cleanSegs.length <= 6) {
        // Assemble clean spaced digits with wide white gaps (zero drum dividers!)
        const totalSegW = cleanSegs.reduce((acc, s) => acc + (s.x2 - s.x1 + 1), 0);
        prepCanvas = document.createElement('canvas');
        prepCanvas.width = totalSegW + (cleanSegs.length - 1) * digitGap + pad * 2;
        prepCanvas.height = targetH + pad * 2;
        const prepCtx = prepCanvas.getContext('2d');
        prepCtx.fillStyle = '#FFFFFF';
        prepCtx.fillRect(0, 0, prepCanvas.width, prepCanvas.height);
        let curX = pad;
        for (const s of cleanSegs) {
          const sw = s.x2 - s.x1 + 1;
          prepCtx.drawImage(rawCanvas, s.x1, 0, sw, targetH, curX, pad, sw, targetH);
          curX += sw + digitGap;
        }
      } else {
        prepCanvas = document.createElement('canvas');
        prepCanvas.width = targetW + pad * 2;
        prepCanvas.height = targetH + pad * 2;
        const prepCtx = prepCanvas.getContext('2d');
        prepCtx.fillStyle = '#FFFFFF';
        prepCtx.fillRect(0, 0, prepCanvas.width, prepCanvas.height);
        prepCtx.drawImage(rawCanvas, pad, pad);
      }

      return { rawCanvas, prepCanvas, imgData, segmentedCount: cleanSegs.length, segs: cleanSegs, targetW };
    }

    async recognizeWithTesseract(fullCanvas, det, analysisW, analysisH, analysisImgData = null) {
      if (!this.tesseractWorker || !this.tesseractReady || this.tesseractBusy) {
        return null;
      }
      this.tesseractBusy = true;
      try {
        const { rawCanvas, prepCanvas, imgData, segs, targetW } = this.prepareNormalizedCrop(fullCanvas, det, analysisW, analysisH);
        const previewDataUrl = rawCanvas.toDataURL('image/png');
        const { data: res } = await this.tesseractWorker.recognize(prepCanvas);
        const digitsOnly = (res && res.text ? res.text : '').replace(/\D/g, '');
        const conf = res && typeof res.confidence === 'number' ? Math.round(res.confidence) : 0;

        const isAllOnes = /^1+$/.test(digitsOnly) && conf < 82;
        if (digitsOnly.length < 4 || digitsOnly.length > 6 || conf < 35 || isAllOnes) {
          if (analysisImgData) {
            const topo = this.classifyTopological(analysisImgData, det);
            if (topo && topo.validCharCount >= 4 && topo.overallConfidence >= 94) {
              return { ...topo, previewDataUrl };
            }
          }
          return {
            reading: digitsOnly.padStart(5, '0').slice(-5),
            numericValue: Number(digitsOnly) || 0,
            digits: digitsOnly.padStart(5, '0').slice(-5).split('').map(Number),
            digitPredictions: [],
            overallConfidence: conf,
            profileId: det.type || 'UNKNOWN',
            status: 'UNCERTAIN',
            previewDataUrl
          };
        }

        const halfFlags = this.detectHalfRolledDrums(imgData, digitsOnly.length);
        const hasHalfRolled = halfFlags.some(Boolean);
        const paddedStr = digitsOnly.length <= 5 ? digitsOnly.padStart(5, '0') : digitsOnly.slice(-5);
        const digitsArr = paddedStr.split('').map(Number);

        const digitPredictions = digitsArr.map((d, idx) => ({
          digit: d,
          confidence: Math.max(55, Math.min(99, conf)),
          halfRolled: halfFlags[idx] || false
        }));

        // Map individual green digit boxes directly from detected digit segments when available
        const boxConf = Math.max(75, Math.min(99, conf));
        let charBoxes;
        if (segs && segs.length === digitsOnly.length && targetW > 0) {
          charBoxes = segs.map((s, idx) => ({
            x: Math.round(det.x + (s.x1 / targetW) * det.w) - 1,
            y: det.y + 1,
            w: Math.max(6, Math.round(((s.x2 - s.x1 + 1) / targetW) * det.w) + 2),
            h: Math.max(8, det.h - 2),
            digit: Number(digitsOnly[idx]),
            confidence: boxConf
          }));
        } else {
          const count = digitsOnly.length;
          const cellW = det.w / Math.max(1, count);
          charBoxes = digitsOnly.split('').map((ch, idx) => ({
            x: Math.round(det.x + idx * cellW + 1),
            y: det.y + 1,
            w: Math.max(6, Math.round(cellW - 2)),
            h: Math.max(8, det.h - 2),
            digit: Number(ch),
            confidence: boxConf
          }));
        }

        // Ensure 5 separate tracking boxes (Box 1..Box 5)
        if (charBoxes.length === 4) {
          const first = charBoxes[0];
          const estW = first.w;
          charBoxes.unshift({
            x: Math.max(2, first.x - estW - 2),
            y: first.y,
            w: estW,
            h: first.h,
            digit: 0,
            confidence: 99,
            isLeadingZeroSlot: true
          });
        }
        charBoxes = charBoxes.slice(0, 5).map((cb, idx) => ({ ...cb, boxIndex: idx + 1 }));

        return {
          reading: paddedStr,
          numericValue: Number(paddedStr),
          digits: digitsArr,
          digitPredictions,
          charBoxes,
          overallConfidence: Math.max(82, Math.min(99, conf)),
          profileId: det.type || 'LINFLOW_BLACK_ON_WHITE',
          status: hasHalfRolled ? 'HALF_ROLLED' : 'CONFIRMED',
          previewDataUrl
        };
      } catch (err) {
        return null;
      } finally {
        this.tesseractBusy = false;
      }
    }

    /**
     * Fast synchronous topological classifier (used for detector scoring & fallback before WASM boots).
     */
    classifyTopological(imgData, box) {
      const { width: W, data } = imgData;
      const { x: bx, y: by, w: bw, h: bh, polarity } = box;

      let lumSum = 0;
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          const idx = ((by + y) * W + (bx + x)) * 4;
          lumSum += Math.round(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
        }
      }
      const patchMean = lumSum / Math.max(1, bw * bh);
      const targetMean = polarity === 'BLACK_ON_WHITE' ? 121 : 119;
      const lumShift = Math.abs(targetMean - patchMean) > 4 ? Math.round(targetMean - patchMean) : 0;

      const patch = [];
      for (let y = 0; y < bh; y++) {
        const row = new Int16Array(bw);
        for (let x = 0; x < bw; x++) {
          const idx = ((by + y) * W + (bx + x)) * 4;
          const rawL = Math.round(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
          const l = Math.max(0, Math.min(255, rawL + lumShift));
          row[x] = polarity === 'BLACK_ON_WHITE' ? (255 - l) : l;
        }
        patch.push(row);
      }

      const inkThresh = polarity === 'BLACK_ON_WHITE' ? 136 : 134;
      const yStart = 0;
      const yEnd = bh;

      const colBrightCount = new Int16Array(bw);
      for (let x = 0; x < bw; x++) {
        for (let y = yStart; y < yEnd; y++) {
          if (patch[y][x] >= inkThresh) colBrightCount[x]++;
        }
      }

      const expectedDrums = polarity === 'BLACK_ON_WHITE'
        ? ((box.type === 'MONO_ODOMETER_REGISTER' || bw >= bh * 3.55) ? 5 : 4)
        : 5;

      // Extract connected digit blobs horizontally across [1 .. bw - 2]
      const blobs = [];
      let inBlob = false;
      let sX = 0;
      for (let x = 1; x < bw - 1; x++) {
        if (colBrightCount[x] >= 2) {
          if (!inBlob) {
            inBlob = true;
            sX = x;
          }
        } else if (inBlob) {
          if (x + 1 < bw - 1 && colBrightCount[x + 1] >= 2 && (x - sX) < 6) {
            continue;
          }
          inBlob = false;
          const eX = x - 1;
          if (eX - sX + 1 >= 3) {
            blobs.push({ x1: sX, x2: eX, w: eX - sX + 1 });
          }
        }
      }
      if (inBlob && (bw - 2 - sX + 1) >= 3) {
        blobs.push({ x1: sX, x2: bw - 2, w: bw - 2 - sX + 1 });
      }

      const validBlobs = blobs.filter((b) => {
        let sumBright = 0;
        for (let x = b.x1; x <= b.x2; x++) sumBright += colBrightCount[x];
        return sumBright >= 7 && b.w <= Math.floor(bw * 0.30);
      });

      const digits = [];
      const charBoxes = [];
      let sumScore = 0;
      let validCells = validBlobs.slice(0, expectedDrums);
      // Fallback to equal drum cells when blobs touch or miss a drum
      if (validCells.length !== expectedDrums && bw >= bh * 2.4) {
        validCells = [];
        const cellW = bw / expectedDrums;
        for (let k = 0; k < expectedDrums; k++) {
          let tx1 = Math.max(1, Math.floor(k * cellW + cellW * 0.08));
          let tx2 = Math.min(bw - 2, Math.floor((k + 1) * cellW - cellW * 0.08));
          while (tx1 < tx2 && colBrightCount[tx1] < 2) tx1++;
          while (tx2 > tx1 && colBrightCount[tx2] < 2) tx2--;
          validCells.push({ x1: tx1, x2: tx2, w: Math.max(4, tx2 - tx1 + 1) });
        }
      }
      for (const c of validCells) {
        const res = this.classifySingleRollerBlob(patch, c.x1, c.x2, yStart, yEnd, inkThresh);
        digits.push(res.digit);
        sumScore += res.score * 100;
        charBoxes.push({ x: bx + c.x1, y: by + yStart, w: c.w, h: yEnd - yStart, digit: res.digit });
      }

      const hasUnknown = digits.some(d => d === null || d === undefined);
      const avgConf = validCells.length > 0 ? Math.min(99, Math.round(sumScore / validCells.length)) : 0;
      const strDigits = hasUnknown ? '' : digits.join('');

      return {
        reading: strDigits,
        numericValue: strDigits ? Number(strDigits) : 0,
        digits: hasUnknown ? [] : digits,
        confidence: hasUnknown ? Math.min(60, avgConf) : avgConf,
        overallConfidence: hasUnknown ? Math.min(60, avgConf) : avgConf,
        validCharCount: hasUnknown ? 0 : validCells.length,
        charBoxes,
        profileId: box.type || (polarity === 'BLACK_ON_WHITE' ? 'LINFLOW_BLACK_ON_WHITE' : 'ITRON_WHITE_ON_BLACK'),
        status: (!hasUnknown && validCells.length >= 4 && avgConf >= 91) ? 'CONFIRMED' : 'UNCERTAIN'
      };
    }

    classifySingleRollerBlob(patch, x1, x2, y1, y2, inkThresh = 134) {
      const trimThresh = inkThresh - 2;
      let ty1 = y1, ty2 = y2 - 1;
      while (ty1 < ty2) {
        let hasBright = false;
        for (let x = x1; x <= x2; x++) if (patch[ty1][x] >= trimThresh) hasBright = true;
        if (hasBright) break;
        ty1++;
      }
      while (ty2 > ty1) {
        let hasBright = false;
        for (let x = x1; x <= x2; x++) if (patch[ty2][x] >= trimThresh) hasBright = true;
        if (hasBright) break;
        ty2--;
      }

      const cw = x2 - x1 + 1;
      const ch = Math.max(1, ty2 - ty1 + 1);
      if (cw <= Math.max(5, Math.floor(ch * 0.45))) return { digit: 1, score: 0.98 };

      function zoneDensity(rx0, rx1, ry0, ry1) {
        let on = 0, tot = 0;
        const sx0 = x1 + Math.floor(rx0 * cw);
        const sx1 = Math.max(sx0 + 1, x1 + Math.ceil(rx1 * cw));
        const sy0 = ty1 + Math.floor(ry0 * ch);
        const sy1 = Math.max(sy0 + 1, ty1 + Math.ceil(ry1 * ch));
        for (let y = sy0; y < sy1 && y <= ty2; y++) {
          for (let x = sx0; x < sx1 && x <= x2; x++) {
            if (patch[y][x] >= inkThresh) on++;
            tot++;
          }
        }
        return tot > 0 ? Number((on / tot).toFixed(2)) : 0;
      }

      const topBar     = zoneDensity(0.15, 0.85, 0.00, 0.24);
      const midBar     = zoneDensity(0.20, 0.80, 0.38, 0.62);
      const botBar     = zoneDensity(0.15, 0.85, 0.76, 1.00);
      const centerHole = zoneDensity(0.30, 0.70, 0.36, 0.64);
      const upperLeft  = zoneDensity(0.00, 0.36, 0.22, 0.42);
      const lowerLeft  = zoneDensity(0.00, 0.36, 0.58, 0.80);
      const upperRight = zoneDensity(0.64, 1.00, 0.22, 0.42);
      const lowerRight = zoneDensity(0.64, 1.00, 0.58, 0.80);

      // Recognize serif/base '1' cleanly (center stem without right/left outer vertical strokes)
      if (upperRight < 0.30 && lowerRight < 0.30 && lowerLeft < 0.30 && centerHole >= 0.45) return { digit: 1, score: 0.96 };
      if (centerHole < 0.48 && midBar < 0.45 && upperLeft >= 0.42 && lowerLeft >= 0.42 && upperRight >= 0.42 && lowerRight >= 0.42) return { digit: 0, score: 0.96 };
      if (lowerLeft < 0.35 && upperRight >= 0.42 && lowerRight >= 0.42 && midBar >= 0.28 && (upperLeft < 0.40 || cw <= 7)) return { digit: 3, score: 0.95 };
      if (upperLeft >= 0.45 && lowerLeft >= 0.48 && lowerRight >= 0.48 && botBar >= 0.42 && upperRight < Math.min(0.32, lowerRight - 0.14) && midBar >= 0.36) return { digit: 6, score: 0.95 };
      if (topBar >= 0.45 && botBar >= 0.45 && midBar >= 0.45 && centerHole >= 0.40 && upperLeft >= 0.42 && lowerLeft >= 0.42 && upperRight >= 0.42 && lowerRight >= 0.42) return { digit: 8, score: 0.94 };
      if (topBar >= 0.45 && botBar >= 0.55 && upperRight >= 0.48 && lowerLeft >= 0.45 && lowerRight < 0.42) return { digit: 2, score: 0.96 };
      if (topBar >= 0.50 && midBar >= 0.46 && upperLeft >= 0.40 && upperRight >= 0.45 && lowerLeft < 0.38) return { digit: 9, score: 0.96 };
      if (topBar >= 0.48 && botBar >= 0.46 && upperLeft >= 0.46 && lowerLeft < 0.42 && lowerRight >= 0.44) return { digit: 5, score: 0.95 };
      if (topBar < 0.55 && midBar >= 0.46 && (upperLeft < 0.48 || botBar < 0.42)) return { digit: 4, score: 0.95 };
      if (topBar >= 0.56 && upperLeft < 0.35 && lowerLeft < 0.35 && botBar < 0.45) return { digit: 7, score: 0.92 };

      // 5x7 normalized template correlation fallback (for crisp monospace / stencil fonts)
      if (this.digitTemplates && cw >= 6 && ch >= 10) {
        const grid = [];
        for (let r = 0; r < 7; r++) {
          for (let c = 0; c < 5; c++) {
            grid.push(zoneDensity(c / 5, (c + 1) / 5, r / 7, (r + 1) / 7));
          }
        }
        let normA = 0;
        for (let i = 0; i < grid.length; i++) normA += grid[i] * grid[i];
        normA = Math.sqrt(normA);
        if (normA > 0.5) {
          let bestDigit = null;
          let bestSim = -1;
          let secondSim = -1;
          for (let d = 0; d <= 9; d++) {
            const tmpl = this.digitTemplates[d];
            let dot = 0, normB = 0;
            for (let r = 0; r < 7; r++) {
              for (let c = 0; c < 5; c++) {
                const tv = tmpl[r][c];
                dot += grid[r * 5 + c] * tv;
                normB += tv * tv;
              }
            }
            const sim = dot / (normA * Math.sqrt(normB));
            if (sim > bestSim) {
              secondSim = bestSim;
              bestSim = sim;
              bestDigit = d;
            } else if (sim > secondSim) {
              secondSim = sim;
            }
          }
          if (bestDigit !== null && bestSim >= 0.72 && (bestSim - secondSim) >= 0.04) {
            return { digit: bestDigit, score: Math.min(0.95, Math.max(0.86, bestSim)) };
          }
        }
      }
      return { digit: null, score: 0.35 };
    }

    /**
     * Extracts & deskews ONLY the aligned sub-box inside the guided ROI canvas.
     * Supports anti-moss stain suppression and black + red digit contrast normalization.
     * Never accesses pixels outside roiCanvas.
     */
    prepareRoiStrip(roiCanvas, subBox, opts = {}) {
      const rw = roiCanvas.width;
      const rh = roiCanvas.height;
      const tiltDeg = Number(opts.tiltDeg || 0);

      // Step 1: Apply small perspective/tilt deskew strictly within ROI buffer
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

      // Map red zone boundaries inside normalized strip coordinates if red zone exists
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
            // Cyan-channel luminance turns BOTH red-ink-on-white AND white-on-solid-red crisp!
            l = 0.45 * g + 0.55 * b;
            isRedZonePx[i] = 1;
          } else if (opts.antiMoss && g > r * 1.12 && g > b * 1.12) {
            // Anti-lumot green algae suppression: rely on R & B channels instead of high-luminance G
            l = 0.62 * r + 0.18 * g + 0.20 * b;
          } else {
            l = 0.299 * r + 0.587 * g + 0.114 * b;
          }
          lums[i] = l;
        }
      }

      // Adaptive local contrast normalization (4 overlapping horizontal zones handles partial moss/shadow)
      const zones = 4;
      const zoneW = Math.ceil(targetW / zones);
      for (let z = 0; z < zones; z++) {
        const zx1 = z * zoneW;
        const zx2 = Math.min(targetW, (z + 1) * zoneW);
        const vals = [];
        for (let y = 2; y < targetH - 2; y++) {
          for (let x = zx1; x < zx2; x++) {
            vals.push(lums[y * targetW + x]);
          }
        }
        vals.sort((a, b) => a - b);
        const p5 = vals.length ? vals[Math.floor(vals.length * 0.05)] : 0;
        const p50 = vals.length ? vals[Math.floor(vals.length * 0.50)] : 128;
        const p95 = vals.length ? vals[Math.floor(vals.length * 0.95)] : 255;
        const span = Math.max(26, p95 - p5);

        // Determine zone polarity (inside solid red, background is dark in cyan channel -> invert to dark text on white)
        let redCount = 0;
        let zonePx = 0;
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

      // Remove full-height vertical drum-divider lines so Tesseract doesn't read "|" as "1"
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

      // Segment individual digit columns left-to-right (preserving genuine leading zeros)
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

      // Build padded high-contrast OCR strip with clean inter-digit whitespace
      const pad = 20;
      const gap = 16;
      let ocrCanvas;
      if (cleanSegs.length >= 3 && cleanSegs.length <= 8) {
        const totalSegW = cleanSegs.reduce((acc, s) => acc + (s.x2 - s.x1 + 1), 0);
        ocrCanvas = document.createElement('canvas');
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
        ocrCanvas = document.createElement('canvas');
        ocrCanvas.width = targetW + pad * 2;
        ocrCanvas.height = targetH + pad * 2;
        const oCtx = ocrCanvas.getContext('2d');
        oCtx.fillStyle = '#FFFFFF';
        oCtx.fillRect(0, 0, ocrCanvas.width, ocrCanvas.height);
        oCtx.drawImage(normCanvas, pad, pad);
      }

      // Ephemeral in-memory strip cleanup of deskewCanvas
      deskewCanvas.width = 0;
      deskewCanvas.height = 0;

      return { normCanvas, ocrCanvas, imgData, segs: cleanSegs, targetW, targetH };
    }

    /**
     * Recognizes digits strictly inside the guided ROI canvas.
     * Supports configurable red-digit modes (`EXCLUDE_RED`, `INCLUDE_RED_WHOLE`, `BLACK_PLUS_RED_DECIMAL`, `ALL_MONO_WHOLE`).
     * Preserves exact digit order and real leading zeros — NEVER invents missing digits.
     */
    async recognizeGuidedRoi(roiCanvas, roiDet, opts = {}) {
      if (!roiCanvas || !roiDet || !roiDet.found) {
        return { status: 'UNCERTAIN', reading: '', digits: [], overallConfidence: 0, charBoxes: [] };
      }
      if (roiDet.mossObstructed || roiDet.type === 'MOSS_OBSTRUCTED') {
        return { status: 'UNREADABLE', reading: '', digits: [], overallConfidence: 0, charBoxes: [] };
      }

      const redMode = opts.redHandlingMode || 'EXCLUDE_RED';
      const hasRed = Boolean(roiDet.redLitersBox && roiDet.redLitersBox.w >= 6);
      const expectedCount = opts.expectedDigits ? Number(opts.expectedDigits) : null;

      let cropX = roiDet.x;
      let cropW = roiDet.w;
      let redSplitRatio = null;

      if (hasRed && redMode === 'EXCLUDE_RED') {
        // Strictly crop ONLY black/white m³ drums before the red liter section
        cropW = Math.max(16, roiDet.redLitersBox.x - 2 - roiDet.x);
      } else if (hasRed && redMode === 'BLACK_PLUS_RED_DECIMAL') {
        redSplitRatio = (roiDet.redLitersBox.x - roiDet.x) / Math.max(1, roiDet.w);
      }

      const subBox = {
        x: cropX,
        y: roiDet.y,
        w: cropW,
        h: roiDet.h,
        redStartX: (hasRed && (redMode === 'INCLUDE_RED_WHOLE' || redMode === 'BLACK_PLUS_RED_DECIMAL'))
          ? roiDet.redLitersBox.x
          : null
      };

      const imgProcessor = (typeof MeterImageProcessingService !== 'undefined')
        ? (this._imgProcessor || (this._imgProcessor = new MeterImageProcessingService()))
        : null;
      const { normCanvas, ocrCanvas, imgData, segs, targetW, targetH } = imgProcessor
        ? imgProcessor.prepareNormalizedDisplay(roiCanvas, subBox, {
            polarity: roiDet.polarity,
            tiltDeg: roiDet.tiltDeg || 0,
            antiMoss: Boolean(roiDet.hasPartialMoss || opts.antiMoss),
            colorAwareRed: redMode === 'INCLUDE_RED_WHOLE' || redMode === 'BLACK_PLUS_RED_DECIMAL'
          })
        : this.prepareRoiStrip(roiCanvas, subBox, {
            polarity: roiDet.polarity,
            tiltDeg: roiDet.tiltDeg || 0,
            antiMoss: Boolean(roiDet.hasPartialMoss || opts.antiMoss),
            colorAwareRed: redMode === 'INCLUDE_RED_WHOLE' || redMode === 'BLACK_PLUS_RED_DECIMAL'
          });

      const segCount = Math.max(1, segs.length || expectedCount || 5);
      const halfFlags = this.detectHalfRolledDrums(imgData, Math.min(8, Math.max(3, segCount)));
      const perCellStates = this.assessCellStates(imgData, segs, halfFlags, targetW, targetH);

      let predictions = [];
      let providerUsed = 'ON_DEVICE';

      // Optional Pluggable Cloud Provider (Roboflow water-meter-monitoring/1 or custom workspace model)
      if (
        opts.provider === 'ROBOFLOW_HOSTED' &&
        opts.roboflowApiKey &&
        opts.roboflowModelId &&
        typeof navigator !== 'undefined' &&
        navigator.onLine
      ) {
        const rfPreds = await this.recognizeWithRoboflowApi(roiCanvas, {
          apiKey: opts.roboflowApiKey,
          modelId: opts.roboflowModelId
        });
        if (rfPreds && rfPreds.length > 0) {
          providerUsed = 'ROBOFLOW_HOSTED';
          predictions = rfPreds.map((p) => ({
            ...p,
            isRed: subBox.redStartX != null && p.centerX >= subBox.redStartX,
            state: p.confidence >= 0.72 ? 'COMPLETE' : 'UNCERTAIN'
          }));
        }
      }

      // Default 100% Offline Provider (Tesseract LSTM WASM + topological fallback)
      if (predictions.length === 0) {
        let rawDigits = '';
        let conf = 0;

        if (this.tesseractWorker && this.tesseractReady && !this.tesseractBusy) {
          this.tesseractBusy = true;
          try {
            const { data: res } = await this.tesseractWorker.recognize(ocrCanvas);
            rawDigits = (res && res.text ? res.text : '').replace(/\D/g, '');
            conf = res && typeof res.confidence === 'number' ? Math.round(res.confidence) : 0;
          } catch (_) {
            rawDigits = '';
            conf = 0;
          } finally {
            this.tesseractBusy = false;
          }
        }
        if ((!rawDigits || rawDigits.length < 3 || conf < 45) && opts.allowSyncFallback !== false) {
          const normCtx = normCanvas.getContext('2d', { willReadFrequently: true });
          const normData = normCtx.getImageData(0, 0, normCanvas.width, normCanvas.height);
          const topo = this.classifyTopological(normData, {
            x: 0,
            y: 0,
            w: normCanvas.width,
            h: normCanvas.height,
            polarity: 'BLACK_ON_WHITE',
            type: segs.length === 5 ? 'MONO_ODOMETER_REGISTER' : (roiDet.type || 'LINFLOW_BLACK_ON_WHITE')
          });
          if (topo && topo.validCharCount >= 3 && topo.overallConfidence >= 88 && !/^0?8+$/.test(topo.reading)) {
            rawDigits = String(topo.reading);
            conf = topo.overallConfidence;
          }
        }

        const confNorm = Math.max(0, Math.min(0.99, (conf || 0) / 100));
        if (rawDigits) {
          if (segs.length === rawDigits.length && targetW > 0) {
            for (let i = 0; i < segs.length; i++) {
              const s = segs[i];
              const bx = Math.round(cropX + (s.x1 / targetW) * cropW);
              const bw = Math.max(6, Math.round(((s.x2 - s.x1 + 1) / targetW) * cropW));
              const state = (perCellStates[i] && perCellStates[i] !== 'COMPLETE')
                ? perCellStates[i]
                : (confNorm >= 0.74 ? 'COMPLETE' : 'UNCERTAIN');
              predictions.push({
                digit: rawDigits[i],
                classId: Number(rawDigits[i]),
                confidence: confNorm,
                x: bx,
                y: roiDet.y + 1,
                width: bw,
                height: Math.max(8, roiDet.h - 2),
                centerX: bx + bw / 2,
                centerY: roiDet.y + Math.max(8, roiDet.h - 2) / 2,
                isRed: subBox.redStartX != null && bx >= subBox.redStartX,
                state
              });
            }
          } else {
            const cellW = cropW / Math.max(1, rawDigits.length);
            for (let i = 0; i < rawDigits.length; i++) {
              const bx = Math.round(cropX + i * cellW + 1);
              const bw = Math.max(6, Math.round(cellW - 2));
              const state = (halfFlags[i] ? 'TRANSITIONING' : (confNorm >= 0.74 ? 'COMPLETE' : 'UNCERTAIN'));
              predictions.push({
                digit: rawDigits[i],
                classId: Number(rawDigits[i]),
                confidence: confNorm,
                x: bx,
                y: roiDet.y + 1,
                width: bw,
                height: Math.max(8, roiDet.h - 2),
                centerX: bx + bw / 2,
                centerY: roiDet.y + Math.max(8, roiDet.h - 2) / 2,
                isRed: subBox.redStartX != null && bx >= subBox.redStartX,
                state
              });
            }
          }
        }
      }

      ocrCanvas.width = 0;
      ocrCanvas.height = 0;

      // Roboflow-adapted post-processing: X-center sort, duplicate overlap NMS, spacing & state checks
      const post = this.postProcessDigitDetections(predictions, {
        expectedDigits: expectedCount,
        redHandlingMode: redMode,
        redStartX: subBox.redStartX,
        hasRed,
        redSplitRatio
      });

      const halfRolledDetected = halfFlags.some(Boolean) || post.hasTransitioning;
      if (halfRolledDetected) {
        return {
          status: 'HALF_ROLLED',
          reading: post.readingWithPlaceholders || post.reading || '',
          digits: post.digits,
          predictions: post.predictions,
          charBoxes: post.charBoxes,
          overallConfidence: post.meanConfidencePct,
          digitStates: post.predictions.map(p => p.state),
          hasTransitioning: true,
          providerUsed,
          profileId: roiDet.type || 'AUTO_GUIDE_REGISTER',
          normCanvas
        };
      }

      const isAllOnesLow = /^1+$/.test(post.rawDigits) && post.meanConfidencePct < 84;
      if (!post.isValidSequence || isAllOnesLow || post.meanConfidencePct < 74) {
        return {
          status: 'UNCERTAIN',
          reading: post.reading || '',
          digits: post.digits,
          predictions: post.predictions,
          charBoxes: post.charBoxes,
          overallConfidence: post.meanConfidencePct,
          hasMissingDigits: post.hasMissingDigits,
          hadDuplicates: post.hadDuplicates,
          irregularSpacing: post.irregularSpacing,
          providerUsed,
          profileId: roiDet.type || 'AUTO_GUIDE_REGISTER',
          normCanvas
        };
      }

      return {
        status: 'CONFIRMED',
        reading: post.reading,
        rawDigits: post.rawDigits,
        numericValue: post.numericValue,
        digits: post.digits,
        predictions: post.predictions,
        charBoxes: post.charBoxes,
        overallConfidence: Math.max(75, Math.min(99, post.meanConfidencePct)),
        minDigitConfidence: post.minConfidencePct,
        hasMissingDigits: false,
        hadDuplicates: post.hadDuplicates,
        providerUsed,
        profileId: roiDet.type || 'AUTO_GUIDE_REGISTER',
        redHandlingMode: redMode,
        normCanvas
      };
    }

    /**
     * Evaluates each segmented character cell for COMPLETE vs TRANSITIONING vs PARTIALLY_VISIBLE.
     */
    assessCellStates(normImgData, segs, halfFlags, targetW, targetH) {
      if (!normImgData || !segs || segs.length === 0) {
        return halfFlags.map(h => (h ? 'TRANSITIONING' : 'COMPLETE'));
      }
      const { data } = normImgData;
      return segs.map((s, idx) => {
        if (halfFlags[idx]) return 'TRANSITIONING';
        const cw = s.x2 - s.x1 + 1;
        let topSum = 0, botSum = 0, midSum = 0;
        for (let y = 0; y < targetH; y++) {
          for (let x = s.x1; x <= s.x2; x++) {
            const isInk = data[(y * targetW + x) * 4] < 110;
            if (!isInk) continue;
            if (y < targetH * 0.30) topSum++;
            else if (y > targetH * 0.70) botSum++;
            else midSum++;
          }
        }
        const total = topSum + midSum + botSum;
        if (total < Math.max(8, cw)) return 'PARTIALLY_VISIBLE';
        const topRatio = topSum / total;
        const botRatio = botSum / total;
        if (Math.abs(topRatio - botRatio) > 0.62 && midSum / total < 0.25) {
          return 'PARTIALLY_VISIBLE';
        }
        return 'COMPLETE';
      });
    }

    /**
     * Adapted & Improved Roboflow X-Center Coordinate Sorting, Duplicate Suppression,
     * Spacing Regularity, and Digit-State Validation Engine.
     */
    postProcessDigitDetections(rawPredictions, opts = {}) {
      const list = Array.isArray(rawPredictions) ? rawPredictions : [];
      const minConf = opts.minDigitConfidence != null ? Number(opts.minDigitConfidence) : 0.65;
      const expectedCount = opts.expectedDigits ? Number(opts.expectedDigits) : null;
      const redMode = opts.redHandlingMode || 'EXCLUDE_RED';

      // 1. Keep valid classes 0..9 and normalize centerX / centerY
      const valid = [];
      for (const p of list) {
        const clsStr = String(p.digit !== undefined ? p.digit : (p.class !== undefined ? p.class : '')).trim();
        if (!/^[0-9]$/.test(clsStr)) continue;
        const width = Math.max(1, Number(p.width ?? p.w ?? 0));
        const height = Math.max(1, Number(p.height ?? p.h ?? 0));
        // Support both top-left x/y and Roboflow center x/y (when explicitly marked centerOrigin)
        const topLeftX = p.centerOrigin ? (Number(p.x) - width / 2) : Number(p.x);
        const topLeftY = p.centerOrigin ? (Number(p.y) - height / 2) : Number(p.y);
        const centerX = p.centerX != null ? Number(p.centerX) : (topLeftX + width / 2);
        const centerY = p.centerY != null ? Number(p.centerY) : (topLeftY + height / 2);
        const confRaw = Number(p.confidence ?? 0);
        const confidence = confRaw > 1 ? confRaw / 100 : confRaw;

        valid.push({
          digit: clsStr,
          classId: Number(clsStr),
          confidence,
          x: topLeftX,
          y: topLeftY,
          width,
          height,
          centerX,
          centerY,
          isRed: Boolean(p.isRed),
          state: p.state || (confidence >= minConf ? 'COMPLETE' : 'UNCERTAIN')
        });
      }

      // 2. Duplicate & overlap suppression (keep highest confidence among overlapping boxes)
      const byConfDesc = [...valid].sort((a, b) => b.confidence - a.confidence);
      const kept = [];
      let hadDuplicates = false;
      for (const cand of byConfDesc) {
        const overlapsExisting = kept.some((k) => {
          const overlapW = Math.max(0, Math.min(k.x + k.width, cand.x + cand.width) - Math.max(k.x, cand.x));
          const minW = Math.max(1, Math.min(k.width, cand.width));
          const horizIoU = overlapW / minW;
          const centerClose = Math.abs(k.centerX - cand.centerX) < minW * 0.45;
          return horizIoU >= 0.45 || centerClose;
        });
        if (overlapsExisting) {
          hadDuplicates = true;
        } else {
          kept.push(cand);
        }
      }

      // 3. CORE ROBOFLOW RULE: Sort strictly left-to-right by horizontal centerX coordinate!
      kept.sort((a, b) => a.centerX - b.centerX);

      // Optional EXCLUDE_RED post-filter (e.g. when provider returned both black & red digits)
      const filtered = (redMode === 'EXCLUDE_RED' && kept.some(p => p.isRed))
        ? kept.filter(p => !p.isRed)
        : kept;

      // 4. Spacing regularity & missing-digit gap check
      let irregularSpacing = false;
      if (filtered.length >= 3) {
        const gaps = [];
        for (let i = 1; i < filtered.length; i++) {
          gaps.push(filtered[i].centerX - filtered[i - 1].centerX);
        }
        const sortedGaps = [...gaps].sort((a, b) => a - b);
        const medianGap = sortedGaps[Math.floor(sortedGaps.length * 0.5)] || 1;
        if (gaps.some(g => g > medianGap * 1.85 || g < medianGap * 0.35)) {
          irregularSpacing = true;
        }
      }

      const hasMissingDigits = Boolean(
        (expectedCount && filtered.length !== expectedCount) ||
        (!expectedCount && filtered.length < 3) ||
        irregularSpacing
      );
      const hasTransitioning = filtered.some(p => p.state === 'TRANSITIONING' || p.state === 'PARTIALLY_VISIBLE');
      const hasUncertain = filtered.some(p => p.state === 'UNCERTAIN' || p.confidence < minConf);

      const rawDigits = filtered.map(p => p.digit).join('');
      const readingWithPlaceholders = filtered
        .map(p => (p.state === 'TRANSITIONING' || p.state === 'UNCERTAIN' ? '?' : p.digit))
        .join('');

      let formattedReading = rawDigits;
      if (redMode === 'BLACK_PLUS_RED_DECIMAL' && filtered.length >= 4) {
        const redIdx = filtered.findIndex(p => p.isRed);
        const splitIdx = redIdx > 0
          ? redIdx
          : (opts.hasRed && opts.redSplitRatio ? Math.max(1, Math.min(rawDigits.length - 1, Math.round(rawDigits.length * opts.redSplitRatio))) : -1);
        if (splitIdx > 0 && splitIdx < rawDigits.length) {
          formattedReading = `${rawDigits.slice(0, splitIdx)}.${rawDigits.slice(splitIdx)}`;
        }
      }

      const confs = filtered.map(p => p.confidence);
      const meanConf = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0;
      const minConfVal = confs.length ? Math.min(...confs) : 0;
      const isValidSequence = Boolean(
        rawDigits.length >= (expectedCount || 3) &&
        (!expectedCount || rawDigits.length === expectedCount) &&
        !hasMissingDigits &&
        !hasTransitioning &&
        !hasUncertain
      );

      const charBoxes = filtered.map((p, idx) => ({
        x: p.x,
        y: p.y,
        w: p.width,
        h: p.height,
        digit: p.classId,
        isRed: p.isRed,
        confidence: Math.round(p.confidence * 100),
        state: p.state,
        boxIndex: idx + 1
      }));

      return {
        predictions: filtered,
        charBoxes,
        rawDigits,
        reading: formattedReading,
        readingWithPlaceholders,
        numericValue: formattedReading && /^\d+(\.\d+)?$/.test(formattedReading) ? Number(formattedReading) : null,
        digits: filtered.map(p => p.classId),
        meanConfidencePct: Math.round(meanConf * 100),
        minConfidencePct: Math.round(minConfVal * 100),
        hadDuplicates,
        irregularSpacing,
        hasMissingDigits,
        hasTransitioning,
        hasUncertain,
        isValidSequence
      };
    }

    /**
     * Optional Roboflow Hosted Inference Provider (online-only, user-supplied key).
     * Never hardcodes credentials; converts Roboflow predictions to standard top-left boxes.
     */
    async recognizeWithRoboflowApi(canvas, config = {}) {
      if (!canvas || !config.apiKey || !config.modelId) return null;
      if (typeof fetch !== 'function') return null;

      try {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
        if (!blob) return null;
        const base64 = await new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || '').split(',')[1] || '');
          r.onerror = () => resolve('');
          r.readAsDataURL(blob);
        });
        if (!base64) return null;
        // Encode each path segment separately so "water-meter-monitoring/1" keeps its slash!
        const safeModelPath = String(config.modelId).trim().replace(/^\/+|\/+$/g, '').split('/').map(encodeURIComponent).join('/');
        const endpoint = `https://detect.roboflow.com/${safeModelPath}?api_key=${encodeURIComponent(config.apiKey)}&confidence=40&overlap=45`;
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: base64,
          signal: ctrl ? ctrl.signal : undefined
        });
        if (timer) clearTimeout(timer);
        if (!resp.ok) return null;
        const data = await resp.json();
        if (!data || !Array.isArray(data.predictions)) return null;

        return data.predictions.map((p) => {
          const w = Number(p.width || 0);
          const h = Number(p.height || 0);
          const cx = Number(p.x || 0);
          const cy = Number(p.y || 0);
          return {
            digit: String(p.class ?? '').trim(),
            classId: Number(p.class),
            confidence: Number(p.confidence || 0),
            x: Math.round(cx - w / 2),
            y: Math.round(cy - h / 2),
            width: Math.round(w),
            height: Math.round(h),
            centerX: cx,
            centerY: cy
          };
        });
      } catch (_) {
        return null;
      }
    }
  }

  if (typeof window !== 'undefined') window.BlackKLRecognizer = BlackKLRecognizer;
  if (typeof module !== 'undefined' && module.exports) module.exports = BlackKLRecognizer;
})(typeof window !== 'undefined' ? window : globalThis);
