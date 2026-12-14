/**
 * Phase 4 & Phase 6: Live AI Reading Stability State Machine & Billing Validator
 * - Implements the 9 explicit scanner states.
 * - Requires consecutive matching full-string readings (never averages different strings).
 * - Flags half-rolled/uncertain digits, negative/rollover readings, and high consumption spikes.
 */
(function (global) {
  'use strict';

  const SCANNER_STATES = {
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

  const ACCEPTANCE_STATUSES = {
    ACCEPTED: 'ACCEPTED',
    NEEDS_RECAPTURE: 'NEEDS_RECAPTURE',
    NEEDS_MANUAL_VERIFICATION: 'NEEDS_MANUAL_VERIFICATION',
    UNREADABLE: 'UNREADABLE',
    INSPECTION_REQUIRED: 'INSPECTION_REQUIRED'
  };

  class ReadingValidator {
    constructor(requiredMatches = 3, policy = {}) {
      this.requiredMatches = Math.max(3, Number(requiredMatches) || 3);
      this.policy = {
        minDigitConfidence: Number(policy.minDigitConfidence) || 65,
        minMeanConfidence: Number(policy.minMeanConfidence) || 74,
        maxConsumptionJump: Number(policy.maxConsumptionJump) || 100,
        allowRolloverOverride: Boolean(policy.allowRolloverOverride)
      };
      this.state = SCANNER_STATES.SEARCHING;
      this.acceptanceStatus = ACCEPTANCE_STATUSES.NEEDS_RECAPTURE;
      this.frameHistory = [];
      this.lastConfirmed = null;
      this.rejectionLog = [];
    }

    reset() {
      this.state = SCANNER_STATES.SEARCHING;
      this.acceptanceStatus = ACCEPTANCE_STATUSES.NEEDS_RECAPTURE;
      this.frameHistory = [];
      this.lastConfirmed = null;
    }

    logRejection(code, detail, meta = {}) {
      this.rejectionLog.push({
        timestamp: new Date().toISOString(),
        code,
        detail,
        ...meta
      });
      if (this.rejectionLog.length > 50) this.rejectionLog.shift();
    }

    setState(nextState) {
      this.state = nextState;
      return this.state;
    }

    /**
     * Multi-factor reading acceptance engine.
     * Considers: image quality, display localization, per-digit confidence, digit count,
     * spacing/missing digits, transitioning roller states, multi-frame stability, and previous reading.
     */
    evaluateFrame(recognitionResult, previousReading = 0, allowSingleStill = false, context = {}) {
      const quality = context.qualityAssessment || null;
      const expectedDigits = context.expectedDigits ? Number(context.expectedDigits) : null;
      const rolloverOverride = Boolean(context.rolloverOverride || this.policy.allowRolloverOverride);

      if (quality && !quality.isReadable) {
        this.frameHistory = [];
        this.lastConfirmed = null;
        if (quality.isPhysicalDeterioration) {
          this.state = SCANNER_STATES.UNREADABLE;
          this.acceptanceStatus = ACCEPTANCE_STATUSES.INSPECTION_REQUIRED;
          this.logRejection(quality.classification, quality.reason);
          return {
            stable: false,
            state: this.state,
            acceptanceStatus: this.acceptanceStatus,
            classification: quality.classification,
            requiresInspection: true,
            reason: quality.reason
          };
        }
        this.state = SCANNER_STATES.ALIGNING;
        this.acceptanceStatus = ACCEPTANCE_STATUSES.NEEDS_RECAPTURE;
        this.logRejection(quality.recommendedAction || 'POOR_CAPTURE_QUALITY', quality.reason);
        return {
          stable: false,
          state: this.state,
          acceptanceStatus: this.acceptanceStatus,
          classification: quality.classification,
          reason: quality.reason
        };
      }

      if (!recognitionResult) {
        this.state = SCANNER_STATES.READING;
        this.acceptanceStatus = ACCEPTANCE_STATUSES.NEEDS_RECAPTURE;
        this.lastConfirmed = null;
        return { stable: false, state: this.state, acceptanceStatus: this.acceptanceStatus };
      }

      if (recognitionResult.status === 'UNREADABLE') {
        this.state = SCANNER_STATES.UNREADABLE;
        this.acceptanceStatus = ACCEPTANCE_STATUSES.INSPECTION_REQUIRED;
        this.frameHistory = [];
        this.lastConfirmed = null;
        this.logRejection('UNREADABLE', 'Meter display obstructed or unreadable');
        return {
          stable: false,
          state: this.state,
          acceptanceStatus: this.acceptanceStatus,
          requiresInspection: true,
          reason: 'Meter glass obstructed or unreadable'
        };
      }

      if (recognitionResult.status === 'HALF_ROLLED' || recognitionResult.hasTransitioning) {
        this.state = SCANNER_STATES.VERIFYING;
        this.acceptanceStatus = ACCEPTANCE_STATUSES.NEEDS_MANUAL_VERIFICATION;
        this.frameHistory = [];
        this.lastConfirmed = null;
        this.logRejection('TRANSITIONING_DIGIT', 'Roller digit transitioning between values', {
          candidate: recognitionResult.reading || ''
        });
        return {
          stable: false,
          state: this.state,
          acceptanceStatus: this.acceptanceStatus,
          uncertain: true,
          halfRolled: true,
          reading: recognitionResult.reading || '',
          confidence: recognitionResult.overallConfidence || 0,
          reason: 'Transitioning digit wheel detected — verify reading manually before saving'
        };
      }

      if (recognitionResult.status === 'UNCERTAIN' || !recognitionResult.reading || recognitionResult.hasMissingDigits) {
        this.state = SCANNER_STATES.VERIFYING;
        this.acceptanceStatus = recognitionResult.hasMissingDigits
          ? ACCEPTANCE_STATUSES.NEEDS_MANUAL_VERIFICATION
          : ACCEPTANCE_STATUSES.NEEDS_RECAPTURE;
        this.frameHistory = [];
        this.lastConfirmed = null;
        this.logRejection(recognitionResult.hasMissingDigits ? 'MISSING_DIGIT' : 'LOW_CONFIDENCE', 'Incomplete or low-confidence recognition', {
          confidence: recognitionResult.overallConfidence || 0,
          reading: recognitionResult.reading || ''
        });
        return {
          stable: false,
          state: this.state,
          acceptanceStatus: this.acceptanceStatus,
          uncertain: true,
          reading: recognitionResult.reading || '',
          confidence: recognitionResult.overallConfidence || 0
        };
      }

      const str = String(recognitionResult.reading).trim();
      const rawDigitsLen = str.replace(/\./g, '').length;
      if (!/^\d+(\.\d+)?$/.test(str) || (expectedDigits && rawDigitsLen !== expectedDigits)) {
        this.state = SCANNER_STATES.VERIFYING;
        this.acceptanceStatus = ACCEPTANCE_STATUSES.NEEDS_MANUAL_VERIFICATION;
        this.frameHistory = [];
        this.lastConfirmed = null;
        this.logRejection('DIGIT_COUNT_MISMATCH', `Expected ${expectedDigits || 'valid'} digits, got "${str}"`);
        return { stable: false, state: this.state, acceptanceStatus: this.acceptanceStatus, uncertain: true, reading: '', confidence: 0 };
      }

      const minDigitConf = recognitionResult.minDigitConfidence != null
        ? Number(recognitionResult.minDigitConfidence)
        : Number(recognitionResult.overallConfidence || 0);
      const meanConf = Number(recognitionResult.overallConfidence || 0);
      if (minDigitConf < this.policy.minDigitConfidence || meanConf < this.policy.minMeanConfidence) {
        this.state = SCANNER_STATES.VERIFYING;
        this.acceptanceStatus = ACCEPTANCE_STATUSES.NEEDS_RECAPTURE;
        this.frameHistory = [];
        this.lastConfirmed = null;
        this.logRejection('LOW_DIGIT_CONFIDENCE', `Confidence below policy (min=${minDigitConf}%, mean=${meanConf}%)`, { reading: str });
        return {
          stable: false,
          state: this.state,
          acceptanceStatus: this.acceptanceStatus,
          uncertain: true,
          reading: str,
          confidence: meanConf
        };
      }

      // Multi-frame consistency check (NEVER blindly majority-vote differing readings)
      if (allowSingleStill) {
        this.frameHistory = Array(this.requiredMatches).fill(str);
      } else {
        this.frameHistory.push(str);
        if (this.frameHistory.length > Math.max(6, this.requiredMatches + 2)) {
          this.frameHistory.shift();
        }
      }

      let matchStreak = 0;
      for (let i = this.frameHistory.length - 1; i >= 0; i--) {
        if (this.frameHistory[i] === str) matchStreak++;
        else break;
      }

      if (matchStreak < this.requiredMatches) {
        this.state = SCANNER_STATES.VERIFYING;
        this.acceptanceStatus = ACCEPTANCE_STATUSES.NEEDS_RECAPTURE;
        this.lastConfirmed = null;
        if (this.frameHistory.length >= 2 && this.frameHistory[this.frameHistory.length - 2] !== str) {
          this.logRejection('FRAME_MISMATCH', `Frame reading changed (${this.frameHistory[this.frameHistory.length - 2]} -> ${str})`);
        }
        return {
          stable: false,
          state: this.state,
          acceptanceStatus: this.acceptanceStatus,
          matchStreak,
          requiredMatches: this.requiredMatches,
          reading: str,
          confidence: meanConf
        };
      }

      const numericValue = Number(str);
      const prev = Number(previousReading) || 0;
      const diff = Math.round((numericValue - prev) * 1000) / 1000;
      const warnings = [];
      let acceptanceStatus = ACCEPTANCE_STATUSES.ACCEPTED;

      if (diff < 0 && !rolloverOverride) {
        warnings.push('LOWER_THAN_PREVIOUS_OR_ROLLOVER');
        acceptanceStatus = ACCEPTANCE_STATUSES.NEEDS_MANUAL_VERIFICATION;
        this.logRejection('LOWER_THAN_PREVIOUS', `Reading ${numericValue} < previous ${prev}`);
      } else if (diff > this.policy.maxConsumptionJump) {
        warnings.push('UNUSUALLY_HIGH_CONSUMPTION');
        acceptanceStatus = ACCEPTANCE_STATUSES.NEEDS_MANUAL_VERIFICATION;
        this.logRejection('HIGH_CONSUMPTION_JUMP', `Consumption +${diff} m³ exceeds ${this.policy.maxConsumptionJump} m³`);
      }

      this.state = SCANNER_STATES.STABLE;
      this.acceptanceStatus = acceptanceStatus;
      this.lastConfirmed = {
        reading: str,
        numericValue,
        digits: recognitionResult.digits,
        confidence: meanConf,
        minDigitConfidence: minDigitConf,
        acceptanceStatus,
        classification: quality ? quality.classification : 'READABLE',
        profileId: recognitionResult.profileId,
        redHandlingMode: recognitionResult.redHandlingMode || 'EXCLUDE_RED',
        meterConfig: recognitionResult.meterConfig || null,
        previousReading: prev,
        consumption: diff < 0 && rolloverOverride ? 0 : Math.max(0, diff),
        warnings,
        status: 'CONFIRMED',
        confirmedAt: new Date().toISOString()
      };

      return {
        stable: true,
        state: this.state,
        bannerText: acceptanceStatus === ACCEPTANCE_STATUSES.ACCEPTED
          ? 'ACCEPTED — CONFIRM TO SAVE READING & IMAGE'
          : 'NEEDS VERIFICATION — CHECK PREVIOUS READING',
        ...this.lastConfirmed
      };
    }
  }

  const exported = { SCANNER_STATES, ACCEPTANCE_STATUSES, ReadingValidator };
  if (typeof window !== 'undefined') window.DicklumReadingValidator = exported;
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
