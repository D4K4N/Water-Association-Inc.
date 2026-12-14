/**
 * Dicklum Water Association - IndexedDB Storage Engine (Version 3)
 * Provides persistent offline storage for Consumers, Meters, Clusters, Readings, Bills,
 * Routes, Settings, Original Meter Image Blobs (`meterImages`), and Inspection Queue (`inspections`).
 */

const DB_NAME = 'DicklumWaterDB_AI';
const DB_VERSION = 3;

class WaterDB {
  constructor() {
    this.db = null;
    this.readyPromise = this.init();
  }

  init() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        // Consumers Store
        if (!db.objectStoreNames.contains('consumers')) {
          const consumerStore = db.createObjectStore('consumers', { keyPath: 'id' });
          consumerStore.createIndex('accountNo', 'accountNo', { unique: true });
          consumerStore.createIndex('name', 'name', { unique: false });
          consumerStore.createIndex('zone', 'zone', { unique: false });
          consumerStore.createIndex('status', 'status', { unique: false });
        }

        // Meters Store
        if (!db.objectStoreNames.contains('meters')) {
          const meterStore = db.createObjectStore('meters', { keyPath: 'id' });
          meterStore.createIndex('meterNo', 'meterNo', { unique: true });
          meterStore.createIndex('consumerId', 'consumerId', { unique: false });
          meterStore.createIndex('clusterId', 'clusterId', { unique: false });
          meterStore.createIndex('isClustered', 'isClustered', { unique: false });
        }

        // Clusters Store
        if (!db.objectStoreNames.contains('clusters')) {
          const clusterStore = db.createObjectStore('clusters', { keyPath: 'id' });
          clusterStore.createIndex('zone', 'zone', { unique: false });
          clusterStore.createIndex('name', 'name', { unique: false });
        }

        // Readings Store
        if (!db.objectStoreNames.contains('readings')) {
          const readingStore = db.createObjectStore('readings', { keyPath: 'id' });
          readingStore.createIndex('consumerId', 'consumerId', { unique: false });
          readingStore.createIndex('meterId', 'meterId', { unique: false });
          readingStore.createIndex('billingPeriod', 'billingPeriod', { unique: false });
          readingStore.createIndex('readingDate', 'readingDate', { unique: false });
          readingStore.createIndex('consumer_period', ['consumerId', 'billingPeriod'], { unique: false });
        }

        // Bills Store
        if (!db.objectStoreNames.contains('bills')) {
          const billStore = db.createObjectStore('bills', { keyPath: 'id' });
          billStore.createIndex('consumerId', 'consumerId', { unique: false });
          billStore.createIndex('readingId', 'readingId', { unique: false });
          billStore.createIndex('billingPeriod', 'billingPeriod', { unique: false });
          billStore.createIndex('paymentStatus', 'paymentStatus', { unique: false });
        }

        // Walking Routes Store (Phase 2, Section 7)
        if (!db.objectStoreNames.contains('routes')) {
          const routeStore = db.createObjectStore('routes', { keyPath: 'id' });
          routeStore.createIndex('createdAt', 'createdAt', { unique: false });
          routeStore.createIndex('name', 'name', { unique: false });
        }

        // Settings Store
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }

        // Meter Images Store (Original captured Blob images linked to consumers & meters)
        if (!db.objectStoreNames.contains('meterImages')) {
          const imgStore = db.createObjectStore('meterImages', { keyPath: 'id' });
          imgStore.createIndex('consumerId', 'consumerId', { unique: false });
          imgStore.createIndex('meterId', 'meterId', { unique: false });
          imgStore.createIndex('readingId', 'readingId', { unique: false });
          imgStore.createIndex('classification', 'classification', { unique: false });
          imgStore.createIndex('createdAt', 'createdAt', { unique: false });
        }

        // Meter Inspection & Possible Replacement Queue Store
        if (!db.objectStoreNames.contains('inspections')) {
          const inspStore = db.createObjectStore('inspections', { keyPath: 'id' });
          inspStore.createIndex('consumerId', 'consumerId', { unique: false });
          inspStore.createIndex('meterId', 'meterId', { unique: false });
          inspStore.createIndex('status', 'status', { unique: false });
          inspStore.createIndex('classification', 'classification', { unique: false });
          inspStore.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };

      request.onsuccess = (event) => {
        this.db = event.target.result;
        resolve(this.db);
      };

      request.onerror = (event) => {
        console.error('IndexedDB error:', event.target.error);
        reject(event.target.error);
      };
    });
  }

  async ready() {
    return this.readyPromise;
  }

  // --- Generic Helpers ---

  async getAll(storeName) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async get(storeName, key) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async put(storeName, item) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(item);
      req.onsuccess = () => resolve(item);
      req.onerror = () => reject(req.error);
    });
  }

  async delete(storeName, key) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async clear(storeName) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async getByIndex(storeName, indexName, value) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const index = store.index(indexName);
      const req = index.getAll(value);
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  // --- Consumer Management Domain Methods ---

  async getConsumerWithMeter(consumerId) {
    const consumer = await this.get('consumers', consumerId);
    if (!consumer) return null;
    const meters = await this.getByIndex('meters', 'consumerId', consumerId);
    const meter = meters.length > 0 ? meters[0] : null;
    let cluster = null;
    if (meter && meter.clusterId) {
      cluster = await this.get('clusters', meter.clusterId);
    }
    const readings = await this.getByIndex('readings', 'consumerId', consumerId);
    readings.sort((a, b) => new Date(b.readingDate) - new Date(a.readingDate));
    const latestReading = readings[0] || null;

    return {
      consumer,
      meter,
      meters,
      cluster,
      readings,
      latestReading
    };
  }

  async findDuplicateConsumer(accountNo, excludeId = null) {
    const all = await this.getAll('consumers');
    return all.find(c => c.accountNo.trim().toUpperCase() === accountNo.trim().toUpperCase() && c.id !== excludeId);
  }

  async findDuplicateMeterNo(meterNo, excludeId = null) {
    const all = await this.getAll('meters');
    return all.find(m => m.meterNo.trim().toUpperCase() === meterNo.trim().toUpperCase() && m.id !== excludeId);
  }

  async deactivateConsumer(consumerId) {
    const consumer = await this.get('consumers', consumerId);
    if (!consumer) throw new Error('Consumer not found.');
    consumer.status = 'Inactive';
    consumer.deactivatedAt = new Date().toISOString();
    await this.put('consumers', consumer);
    return consumer;
  }

  async activateConsumer(consumerId) {
    const consumer = await this.get('consumers', consumerId);
    if (!consumer) throw new Error('Consumer not found.');
    consumer.status = 'Active';
    delete consumer.deactivatedAt;
    await this.put('consumers', consumer);
    return consumer;
  }

  // --- Reading & Duplicate Detection ---

  async findDuplicateReading(consumerId, billingPeriod) {
    await this.ready();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('readings', 'readonly');
      const store = tx.objectStore('readings');
      const index = store.index('consumer_period');
      const req = index.getAll([consumerId, billingPeriod]);
      req.onsuccess = () => resolve(req.result && req.result.length > 0 ? req.result[0] : null);
      req.onerror = () => reject(req.error);
    });
  }

  // --- Walking Route Methods (Phase 2, Section 7) ---

  async saveRoute(route) {
    if (!route.id) route.id = `route-${Date.now()}`;
    if (!route.createdAt) route.createdAt = new Date().toISOString();
    return this.put('routes', route);
  }

  async getRoutes() {
    const routes = await this.getAll('routes');
    routes.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return routes;
  }

  async deleteRoute(id) {
    return this.delete('routes', id);
  }

  async renameRoute(id, newName) {
    const route = await this.get('routes', id);
    if (!route) throw new Error('Route not found.');
    route.name = newName;
    route.updatedAt = new Date().toISOString();
    return this.put('routes', route);
  }

  // --- Settings ---

  async getSetting(key, defaultValue = null) {
    const item = await this.get('settings', key);
    return item ? item.value : defaultValue;
  }

  async setSetting(key, value) {
    return this.put('settings', { key, value, updatedAt: new Date().toISOString() });
  }

  // --- Zones & Purok Districts Management ---

  normalizeZoneName(zoneName) {
    if (!zoneName || typeof zoneName !== 'string') return 'Zone 1';
    const trimmed = zoneName.trim();
    const m = trimmed.match(/^(Zone\s*\d+)\s*[-–—]\s*(Dicklum Central|San Francisco|Sayre Highway\s*&\s*Riverside|Upper Dicklum)$/i);
    if (m) {
      return m[1].replace(/\s+/g, ' ');
    }
    return trimmed;
  }

  async getZones() {
    const defaultZones = [
      'Zone 1',
      'Zone 2',
      'Zone 3',
      'Zone 4'
    ];
    const saved = await this.getSetting('zones');
    if (Array.isArray(saved) && saved.length > 0) {
      let changed = false;
      const cleaned = [];
      for (const z of saved) {
        const norm = this.normalizeZoneName(z);
        if (norm !== z) changed = true;
        if (!cleaned.includes(norm)) cleaned.push(norm);
      }
      if (changed) {
        await this.setSetting('zones', cleaned);
      }
      return cleaned;
    }
    await this.setSetting('zones', defaultZones);
    return defaultZones;
  }

  async addZone(zoneName) {
    if (!zoneName || typeof zoneName !== 'string') return await this.getZones();
    const trimmed = zoneName.trim();
    if (!trimmed) return await this.getZones();
    const zones = await this.getZones();
    if (!zones.includes(trimmed)) {
      zones.push(trimmed);
      await this.setSetting('zones', zones);
    }
    return zones;
  }

  async deleteZone(zoneName) {
    const zones = await this.getZones();
    const updated = zones.filter(z => z !== zoneName);
    await this.setSetting('zones', updated);
    return updated;
  }

  // --- Clusters Management (Separated by Zone/Purok) ---

  async getClustersByZone(zone) {
    const clusters = await this.getAll('clusters');
    if (!zone) return clusters;
    return clusters.filter(c => c.zone === zone);
  }

  async saveCluster(cluster) {
    if (!cluster.id) cluster.id = `cluster-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 6)}`;
    return this.put('clusters', cluster);
  }

  // --- Backup Blob Serialization Helpers & Full Backup / Restore ---

  _blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      if (!blob || typeof FileReader === 'undefined') {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('Failed to encode image Blob'));
      reader.readAsDataURL(blob);
    });
  }

  _dataUrlToBlob(dataUrl, fallbackType = 'image/jpeg') {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.includes(',')) return null;
    try {
      const [header, b64] = dataUrl.split(',');
      const mimeMatch = header.match(/:(.*?);/);
      const mime = mimeMatch ? mimeMatch[1] : fallbackType;
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return new Blob([arr], { type: mime });
    } catch (_) {
      return null;
    }
  }

  async putQuotaSafe(storeName, item) {
    try {
      return await this.put(storeName, item);
    } catch (err) {
      if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
        const qErr = new Error('Device storage quota is full. Please export a backup and free space before capturing more meter images.');
        qErr.code = 'QUOTA_EXCEEDED';
        throw qErr;
      }
      throw err;
    }
  }

  async dumpAllData(opts = { includeImages: true }) {
    const baseStores = ['consumers', 'meters', 'clusters', 'readings', 'bills', 'routes', 'settings', 'inspections'];
    const backup = {
      version: 3,
      appName: 'Dicklum Water Association System',
      exportedAt: new Date().toISOString(),
      summary: {},
      data: {}
    };
    for (const store of baseStores) {
      try {
        backup.data[store] = await this.getAll(store);
      } catch (_) {
        backup.data[store] = [];
      }
      backup.summary[store] = backup.data[store].length;
    }

    if (opts && opts.includeImages !== false) {
      try {
        const rawImages = await this.getAll('meterImages');
        const exportedImages = [];
        for (const rec of rawImages) {
          const copy = Object.assign({}, rec);
          if (copy.originalBlob && typeof Blob !== 'undefined' && copy.originalBlob instanceof Blob) {
            copy.imageDataUrl = await this._blobToDataUrl(copy.originalBlob);
            delete copy.originalBlob;
          }
          exportedImages.push(copy);
        }
        backup.data.meterImages = exportedImages;
        backup.summary.meterImages = exportedImages.length;
      } catch (_) {
        backup.data.meterImages = [];
        backup.summary.meterImages = 0;
      }
    }
    return backup;
  }

  async restoreAllData(backupData) {
    const rawData = (backupData && backupData.data)
      ? backupData.data
      : (backupData && (Array.isArray(backupData.consumers) || Array.isArray(backupData.meters)) ? backupData : null);
    if (!rawData) {
      throw new Error('Invalid backup file format. Expected a valid Dicklum Water Association backup.');
    }
    const baseStores = ['consumers', 'meters', 'clusters', 'readings', 'bills', 'routes', 'settings', 'inspections'];
    for (const store of baseStores) {
      if (Array.isArray(rawData[store])) {
        await this.clear(store);
        for (const item of rawData[store]) {
          await this.put(store, item);
        }
      }
    }

    if (Array.isArray(rawData.meterImages)) {
      await this.clear('meterImages');
      for (const rec of rawData.meterImages) {
        const restored = Object.assign({}, rec);
        if (restored.imageDataUrl && !restored.originalBlob) {
          const blob = this._dataUrlToBlob(restored.imageDataUrl, restored.mimeType || 'image/jpeg');
          if (blob) restored.originalBlob = blob;
          delete restored.imageDataUrl;
        }
        await this.putQuotaSafe('meterImages', restored);
      }
    }

    // Automatically ensure all zone names from imported consumers and meters are registered in settings.zones
    const currentZones = await this.getZones();
    let zonesChanged = false;
    const checkZone = (z) => {
      if (z && typeof z === 'string' && z.trim() && !currentZones.includes(z.trim())) {
        currentZones.push(z.trim());
        zonesChanged = true;
      }
    };
    if (Array.isArray(rawData.consumers)) {
      rawData.consumers.forEach(c => checkZone(c && c.zone));
    }
    if (Array.isArray(rawData.meters)) {
      rawData.meters.forEach(m => checkZone(m && m.zone));
    }
    if (zonesChanged) {
      await this.setSetting('zones', currentZones);
    }

    return true;
  }

  /**
   * Clears all pinned GPS locations across households, meters, clusters, and routes.
   * Keeps consumer names, accounts, and billing history intact.
   */
  async clearAllPins() {
    await this.ready();
    const consumers = await this.getAll('consumers');
    for (const c of consumers) {
      c.householdLat = null;
      c.householdLng = null;
      await this.put('consumers', c);
    }

    const meters = await this.getAll('meters');
    for (const m of meters) {
      m.meterLat = null;
      m.meterLng = null;
      await this.put('meters', m);
    }

    const clusters = await this.getAll('clusters');
    for (const cl of clusters) {
      cl.lat = null;
      cl.lng = null;
      await this.put('clusters', cl);
    }

    await this.clear('routes');
    await this.put('settings', { key: 'freshStart', value: true });
    return true;
  }

  /**
   * Clears all billing statements and reading records.
   * Keeps consumers, meters, clusters, and map pins intact.
   */
  async clearAllBills() {
    await this.ready();
    await this.clear('bills');
    await this.clear('readings');
    return true;
  }

  /**
   * Completely wipes all sample data to start with an empty association utility.
   * Keeps tariff configuration and sets freshStart flag.
   */
  async wipeCleanSlate() {
    await this.ready();
    const storesToClear = ['consumers', 'meters', 'clusters', 'readings', 'bills', 'routes', 'meterImages', 'inspections'];
    for (const store of storesToClear) {
      try {
        if (!this.db || !this.db.objectStoreNames || this.db.objectStoreNames.contains(store)) {
          await this.clear(store);
        }
      } catch (_) {}
    }
    await this.put('settings', { key: 'freshStart', value: true });
    // Guarantee basic default tariff and association settings exist
    const tariff = await this.get('settings', 'tariff');
    const existingVal = (tariff && tariff.value) ? tariff.value : {};
    const normalizedTariff = {
      minimumCharge: Number(existingVal.minimumCharge ?? existingVal.minimumChargePesos) || 100.00,
      minimumAllowance: Number(existingVal.minimumAllowance ?? existingVal.minimumCoverageM3) || 10,
      excessRate: Number(existingVal.excessRate ?? existingVal.excessPerM3Pesos) || 15.00,
      maintenanceFee: Number(existingVal.maintenanceFee) || 0.00,
      penaltyPercent: Number(existingVal.penaltyPercent) || 10,
      dueDays: Number(existingVal.dueDays) || 15,
      currency: existingVal.currency || 'PHP',
      activeBillingPeriod: existingVal.activeBillingPeriod || 'October 2026',
      activeBillingCode: existingVal.activeBillingCode || '2026-10'
    };
    await this.put('settings', {
      key: 'tariff',
      value: normalizedTariff
    });
    const zones = await this.getSetting('zones');
    if (!zones) {
      await this.setSetting('zones', [
        'Zone 1',
        'Zone 2',
        'Zone 3',
        'Zone 4'
      ]);
    }
    return true;
  }
}

// Export singleton instance in browser; export class for automated tests
if (typeof window !== 'undefined' && typeof indexedDB !== 'undefined') {
  window.db = new WaterDB();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { WaterDB, DB_NAME, DB_VERSION };
}
