/**
 * Dicklum Water Association, Inc. — Original Meter Image Blob Storage & Inspection Service
 * - Saves unmodified original captured meter images as Blobs in IndexedDB (`meterImages`).
 * - Manages unreadable / deteriorated meter inspection & replacement cases (`inspections`).
 * - Never auto-approves meter replacement (AI provides recommendations; personnel confirm).
 */
(function (global) {
  'use strict';

  const INSPECTION_STATUSES = [
    'PENDING_INSPECTION',
    'CLEANING_REQUIRED',
    'RESCAN_REQUIRED',
    'DAMAGE_CONFIRMED',
    'REPLACEMENT_RECOMMENDED',
    'REPLACEMENT_APPROVED',
    'REPLACED',
    'RESOLVED'
  ];

  class MeterImageStorageService {
    constructor(dbInstance = null) {
      this._db = dbInstance;
    }

    get db() {
      return this._db || (typeof window !== 'undefined' ? window.db : null);
    }

    /**
     * Stores an unmodified original captured Blob image in `meterImages` IndexedDB store.
     */
    async saveCapturedImage(payload) {
      const db = this.db;
      if (!db) throw new Error('IndexedDB storage is not initialized.');
      if (!payload || !payload.originalBlob) {
        throw new Error('Original captured image Blob is required.');
      }

      // Avoid storing duplicate image within 10s for same consumer + classification + reading
      try {
        if (payload.consumerId) {
          const existing = await db.getByIndex('meterImages', 'consumerId', payload.consumerId);
          const nowMs = Date.now();
          const recentDup = existing.find((rec) =>
            rec.meterId === (payload.meterId || null) &&
            rec.classification === (payload.classification || 'READABLE') &&
            rec.recognitionResult === (payload.recognitionResult || null) &&
            Math.abs(nowMs - new Date(rec.createdAt || 0).getTime()) < 10000
          );
          if (recentDup) return recentDup;
        }
      } catch (_) {}

      const id = payload.id || `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const record = {
        id,
        consumerId: payload.consumerId || null,
        householdId: payload.householdId || payload.consumerId || null,
        meterId: payload.meterId || null,
        accountNo: payload.accountNo || '',
        readingId: payload.readingId || null,
        createdAt: payload.createdAt || new Date().toISOString(),
        originalBlob: payload.originalBlob,
        mimeType: payload.mimeType || payload.originalBlob.type || 'image/jpeg',
        byteSize: payload.byteSize || payload.originalBlob.size || 0,
        width: payload.width || null,
        height: payload.height || null,
        qualityAssessment: payload.qualityAssessment || null,
        classification: payload.classification || 'READABLE',
        recognitionResult: payload.recognitionResult || null,
        confidence: payload.confidence != null ? Number(payload.confidence) : null,
        inspectionStatus: payload.inspectionStatus || null
      };

      if (typeof db.putQuotaSafe === 'function') {
        await db.putQuotaSafe('meterImages', record);
      } else {
        await db.put('meterImages', record);
      }
      return record;
    }

    async linkImageToReading(imageId, readingId) {
      const db = this.db;
      if (!db || !imageId || !readingId) return null;
      const rec = await db.get('meterImages', imageId);
      if (!rec) return null;
      rec.readingId = readingId;
      await db.put('meterImages', rec);
      return rec;
    }

    async getImage(imageId) {
      const db = this.db;
      if (!db || !imageId) return null;
      return db.get('meterImages', imageId);
    }

    async getImagesForConsumer(consumerId) {
      const db = this.db;
      if (!db || !consumerId) return [];
      const rows = await db.getByIndex('meterImages', 'consumerId', consumerId);
      rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      return rows;
    }
  }

  class MeterInspectionService {
    constructor(dbInstance = null) {
      this._db = dbInstance;
    }

    get db() {
      return this._db || (typeof window !== 'undefined' ? window.db : null);
    }

    mapClassificationToInitialStatus(classification) {
      switch (classification) {
        case 'MOSS_ALGAE_DIRT':
          return 'CLEANING_REQUIRED';
        case 'DAMAGED_GLASS':
          return 'PENDING_INSPECTION';
        case 'FOGGY_CONDENSATION':
          return 'PENDING_INSPECTION';
        case 'INCOMPLETE_TRANSITIONING':
          return 'RESCAN_REQUIRED';
        default:
          return 'PENDING_INSPECTION';
      }
    }

    /**
     * Creates an inspection case from an unreadable/uncertain captured meter image.
     * Note: AI NEVER sets REPLACEMENT_APPROVED automatically.
     */
    async createInspectionCase(payload) {
      const db = this.db;
      if (!db) throw new Error('IndexedDB storage is not initialized.');

      const classification = payload.classification || 'FOGGY_CONDENSATION';
      const initialStatus = this.mapClassificationToInitialStatus(classification);
      const id = payload.id || `insp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();

      const record = {
        id,
        consumerId: payload.consumerId || null,
        householdId: payload.householdId || payload.consumerId || null,
        meterId: payload.meterId || null,
        consumerName: payload.consumerName || '',
        accountNo: payload.accountNo || '',
        meterNo: payload.meterNo || '',
        zone: payload.zone || '',
        previousReading: Number(payload.previousReading || 0),
        imageId: payload.imageId || null,
        classification,
        qualityAssessment: payload.qualityAssessment || null,
        aiCandidateReading: payload.aiCandidateReading || null,
        confidence: payload.confidence != null ? Number(payload.confidence) : null,
        aiReason: payload.aiReason || 'Meter unreadable — manual inspection required.',
        status: initialStatus,
        findings: payload.findings || '',
        cleaningPerformed: false,
        cleaningAt: null,
        replacedMeterNo: null,
        replacementDate: null,
        newBaselineReading: null,
        createdAt: nowIso,
        updatedAt: nowIso
      };

      await db.put('inspections', record);
      return record;
    }

    async listInspections(statusFilter = 'ALL') {
      const db = this.db;
      if (!db) return [];
      const all = await db.getAll('inspections');
      all.sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
      if (!statusFilter || statusFilter === 'ALL') return all;
      if (statusFilter === 'OPEN') {
        return all.filter(r => r.status !== 'RESOLVED' && r.status !== 'REPLACED');
      }
      return all.filter(r => r.status === statusFilter);
    }

    async updateInspectionStatus(inspectionId, updates = {}) {
      const db = this.db;
      if (!db || !inspectionId) throw new Error('Inspection ID required.');
      const rec = await db.get('inspections', inspectionId);
      if (!rec) throw new Error('Inspection record not found.');

      if (updates.status) {
        if (!INSPECTION_STATUSES.includes(updates.status)) {
          throw new Error(`Invalid inspection status: ${updates.status}`);
        }
        rec.status = updates.status;
      }
      if (updates.findings !== undefined) rec.findings = String(updates.findings);
      if (updates.cleaningPerformed) {
        rec.cleaningPerformed = true;
        rec.cleaningAt = updates.cleaningAt || new Date().toISOString();
        if (!updates.status) rec.status = 'RESCAN_REQUIRED';
      }
      rec.updatedAt = new Date().toISOString();
      await db.put('inspections', rec);

      if (rec.imageId) {
        const imgRec = await db.get('meterImages', rec.imageId);
        if (imgRec) {
          imgRec.inspectionStatus = rec.status;
          await db.put('meterImages', imgRec);
        }
      }
      return rec;
    }

    /**
     * Completes physical meter replacement, updates meter record serial & baseline reading,
     * and transitions inspection status to REPLACED.
     */
    async recordMeterReplacement(inspectionId, opts = {}) {
      const db = this.db;
      if (!db || !inspectionId) throw new Error('Inspection ID required.');
      const rec = await db.get('inspections', inspectionId);
      if (!rec) throw new Error('Inspection record not found.');

      const newMeterNo = String(opts.newMeterNo || '').trim();
      if (!newMeterNo) throw new Error('New Water Meter serial number is required.');

      const replacementDate = opts.replacementDate || new Date().toISOString().split('T')[0];
      const baseline = Math.max(0, Number(opts.newBaselineReading) || 0);

      if (rec.meterId) {
        const meter = await db.get('meters', rec.meterId);
        if (meter) {
          meter.previousMeterNo = meter.meterNo;
          meter.meterNo = newMeterNo;
          meter.initialReading = baseline;
          meter.condition = 'Replaced Meter';
          meter.replacedAt = replacementDate;
          meter.conditionAt = new Date().toISOString();
          await db.put('meters', meter);
        }
      }

      rec.replacedMeterNo = newMeterNo;
      rec.replacementDate = replacementDate;
      rec.newBaselineReading = baseline;
      if (opts.findings !== undefined) rec.findings = String(opts.findings);
      rec.status = 'REPLACED';
      rec.updatedAt = new Date().toISOString();
      await db.put('inspections', rec);
      return rec;
    }
  }

  const exported = {
    INSPECTION_STATUSES,
    MeterImageStorageService,
    MeterInspectionService
  };
  if (typeof window !== 'undefined') window.DicklumInspectionServices = exported;
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
