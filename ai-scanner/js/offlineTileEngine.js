/**
 * Dicklum Water Association - Offline Map & Tile Engine
 * Provides 100% offline satellite & street map rendering for Barangay Diclum:
 * 1. Checks in-memory tile cache (0ms)
 * 2. Checks persistent IndexedDB tile database (1-2ms) — even when online, saving mobile data!
 * 3. Checks verified bundled local assets (`assets/dicklum-tiles/`)
 * 4. If online, fetches live tile with a fast timeout and fallback to bundled offline streets or synthetic blueprint grid
 * 5. Includes an in-app Offline Map Downloader with live progress bar and persistent IndexedDB blob storage.
 */

const BUNDLED_GOOGLE_HYBRID_TILES = new Set([
  '16_55498_31239',
  '16_55498_31240'
]);

class OfflineTileEngine {
  constructor() {
    this.dbName = 'dicklum_offline_maps';
    this.dbVersion = 1;
    this.db = null;
    this.memoryCache = new Map(); // key -> objectUrl / dataUrl
    this.memoryCacheLimit = 400;
    this.isDownloading = false;
    this.cancelDownloadFlag = false;
    this._syntheticGridCache = new Map(); // z -> dataUrl
    this._overzoomCache = new Map(); // layer_z_x_y -> dataUrl
    this._nativeMisses = new Set(); // avoids repeated synchronous IPC for uncached tiles
    this._hasAnyIdbTiles = null; // null = unknown, false = empty (0ms skip), true = has tiles
    this._bgSaveQueue = [];
    this._bgSaveActive = 0;
    this._bgSaveSeen = new Set();

    // Barangay Diclum bounding box (official geographic extent + generous buffer for Zones 1-4 & Sayre Hwy)
    this.diclumBounds = {
      minLat: 8.3460,
      maxLat: 8.4010,
      minLng: 124.8380,
      maxLng: 124.8660
    };

    this.bundledManifest = null;
    this._initPromise = this._initDb();
  }

  async _initDb() {
    if (typeof indexedDB === 'undefined') return null;
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(this.dbName, this.dbVersion);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains('tiles')) {
            const store = db.createObjectStore('tiles', { keyPath: 'key' });
            store.createIndex('layer', 'layer', { unique: false });
            store.createIndex('z', 'z', { unique: false });
          }
        };
        req.onsuccess = (e) => {
          this.db = e.target.result;
          this._loadBundledManifest();
          try {
            const tx = this.db.transaction('tiles', 'readonly');
            const cReq = tx.objectStore('tiles').count();
            cReq.onsuccess = () => { this._hasAnyIdbTiles = (cReq.result || 0) > 0; };
          } catch (_) {
            this._hasAnyIdbTiles = true;
          }
          resolve(this.db);
        };
        req.onerror = () => {
          console.warn('Offline tile IndexedDB not accessible; using bundled and memory cache.');
          resolve(null);
        };
      } catch (_) {
        resolve(null);
      }
    });
  }

  async ready() {
    return this._initPromise;
  }

  async _loadBundledManifest() {
    try {
      const resp = await fetch('assets/dicklum-tiles/manifest.json');
      if (resp.ok) {
        this.bundledManifest = await resp.json();
      }
    } catch (_) {
      // Manifest optional; local tiles will still fall back gracefully
    }
  }

  latLngToTileXY(lat, lng, z) {
    const n = Math.pow(2, z);
    const x = Math.floor(((lng + 180) / 360) * n);
    const latRad = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
    return { x, y };
  }

  makeKey(layer, z, x, y) {
    return `${layer}_${z}_${x}_${y}`;
  }

  hasBundledTile(layer, z, x, y) {
    const numZ = Number(z);
    const numX = Number(x);
    const numY = Number(y);

    if (layer === 'google_hybrid' || layer === 'hybrid') {
      return BUNDLED_GOOGLE_HYBRID_TILES.has(`${numZ}_${numX}_${numY}`);
    }

    if (layer === 'streets') {
      if (numZ === 14) {
        return numX >= 13873 && numX <= 13874 && numY >= 7808 && numY <= 7810;
      }
      if (numZ === 15) {
        return numX >= 27747 && numX <= 27749 && numY >= 15616 && numY <= 15621;
      }
      if (numZ === 16) {
        return numX >= 55494 && numX <= 55499 && numY >= 31233 && numY <= 31243;
      }
    }

    return false;
  }

  getBundledTilePath(layer, z, x, y) {
    const normLayer = (layer === 'hybrid') ? 'google_hybrid' : layer;
    if (this.hasBundledTile(normLayer, z, x, y)) {
      const ext = normLayer === 'streets' ? 'png' : 'jpg';
      return `assets/dicklum-tiles/${normLayer}/${z}/${x}/${y}.${ext}`;
    }
    return null;
  }

  /**
   * Generates a crisp offline tactical blueprint grid tile so the map is NEVER pitch-black
   * even at deep zoom levels (17-22) when offline without satellite cache.
   */
  getSyntheticOfflineTileDataUrl(z, x, y) {
    const cacheKey = `z${z}`;
    if (this._syntheticGridCache.has(cacheKey)) {
      return this._syntheticGridCache.get(cacheKey);
    }

    if (typeof document === 'undefined') return '';
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      // Readable dark slate-blue terrain grid (never pitch-black like a crashed screen)
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, 0, 256, 256);

      // Subtle minor 32px grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      for (let i = 32; i < 256; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }

      // Major tile boundary frame
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, 255, 255);

      // Center survey crosshair tick
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.16)';
      ctx.beginPath();
      ctx.moveTo(122, 128);
      ctx.lineTo(134, 128);
      ctx.moveTo(128, 122);
      ctx.lineTo(128, 134);
      ctx.stroke();

      // Subtle coordinate watermark
      ctx.fillStyle = 'rgba(148, 163, 184, 0.24)';
      ctx.font = '600 10px monospace';
      ctx.fillText(`DICLUM OFFLINE Z${z}`, 12, 20);

      const dataUrl = canvas.toDataURL('image/png');
      if (this._syntheticGridCache.size > 60) {
        const first = this._syntheticGridCache.keys().next().value;
        this._syntheticGridCache.delete(first);
      }
      this._syntheticGridCache.set(cacheKey, dataUrl);
      return dataUrl;
    } catch (_) {
      return '';
    }
  }

  _hasNativeVault() {
    return typeof window !== 'undefined' &&
      window.AndroidTileVault &&
      typeof window.AndroidTileVault.getTileDataUrl === 'function';
  }

  async _blobToBase64(blob) {
    return new Promise((resolve) => {
      try {
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(blob);
      } catch (_) {
        resolve('');
      }
    });
  }

  async hasTileStored(layer, z, x, y) {
    const normLayer = (layer === 'hybrid') ? 'google_hybrid' : layer;
    const key = this.makeKey(normLayer, z, x, y);
    if (this.memoryCache.has(key)) return true;
    if (this._hasNativeVault()) {
      try {
        if (window.AndroidTileVault.hasTile(normLayer, Number(z), Number(x), Number(y))) {
          return true;
        }
      } catch (_) {}
    }
    const blobUrl = await this.getTileBlob(normLayer, z, x, y);
    return Boolean(blobUrl);
  }

  _enqueueBackgroundSave(layerKey, z, x, y, url) {
    const normLayer = (layerKey === 'hybrid') ? 'google_hybrid' : layerKey;
    const key = this.makeKey(normLayer, z, x, y);
    if (this.memoryCache.has(key) || this._bgSaveSeen.has(key)) return;
    if (this._bgSaveSeen.size > 1500) this._bgSaveSeen.clear();
    this._bgSaveSeen.add(key);

    // Non-blocking native Java background prefetch (0ms JS thread block!)
    if (typeof window !== 'undefined' && window.AndroidTileVault && typeof window.AndroidTileVault.prefetchTileAsync === 'function') {
      try {
        window.AndroidTileVault.prefetchTileAsync(normLayer, Number(z), Number(x), Number(y));
        this._nativeMisses.delete(key);
      } catch (_) {}
      return;
    }

    // Never call synchronous fetchAndCacheTile during live panning/zooming on older APKs
    if (this._hasNativeVault()) return;

    // Browser/PWA: Service Worker already caches fetched tiles asynchronously; throttle IDB saves to max 2
    if (this._bgSaveQueue.length >= 24) return;
    this._bgSaveQueue.push({ normLayer, z, x, y, url });
    this._drainBackgroundSaveQueue();
  }

  _drainBackgroundSaveQueue() {
    while (this._bgSaveActive < 2 && this._bgSaveQueue.length > 0) {
      const job = this._bgSaveQueue.shift();
      this._bgSaveActive++;
      setTimeout(() => {
        this.captureAndSaveTileFromImageOrNetwork(job.normLayer, job.z, job.x, job.y, job.url, null, { skipNativeSync: true })
          .catch(() => {})
          .finally(() => {
            this._bgSaveActive--;
            if (this._bgSaveQueue.length > 0) this._drainBackgroundSaveQueue();
          });
      }, 350);
    }
  }

  async getTileBlob(layer, z, x, y) {
    const normLayer = (layer === 'hybrid') ? 'google_hybrid' : layer;
    const key = this.makeKey(normLayer, z, x, y);

    // 1. In-memory object/data URL cache (0ms)
    if (this.memoryCache.has(key)) {
      return this.memoryCache.get(key);
    }

    // 2. Native Android Permanent File Vault (skip synchronous IPC if already known miss)
    if (this._hasNativeVault() && !this._nativeMisses.has(key)) {
      try {
        const dataUrl = window.AndroidTileVault.getTileDataUrl(normLayer, Number(z), Number(x), Number(y));
        if (dataUrl && dataUrl.length > 100) {
          this._rememberInMemoryCache(key, dataUrl);
          return dataUrl;
        }
        if (this._nativeMisses.size > 4000) this._nativeMisses.clear();
        this._nativeMisses.add(key);
      } catch (_) {}
    }

    await this.ready();

    // 3. Persistent IndexedDB tile cache (skip transaction completely if store is empty)
    if (this.db && this._hasAnyIdbTiles !== false) {
      try {
        const blob = await new Promise((resolve) => {
          let settled = false;
          const finish = (val) => {
            if (!settled) {
              settled = true;
              resolve(val);
            }
          };
          const timer = setTimeout(() => finish(null), 60);
          try {
            const tx = this.db.transaction('tiles', 'readonly');
            const store = tx.objectStore('tiles');
            const req = store.get(key);
            req.onsuccess = () => {
              clearTimeout(timer);
              finish(req.result ? req.result.blob : null);
            };
            req.onerror = () => {
              clearTimeout(timer);
              finish(null);
            };
          } catch (_) {
            clearTimeout(timer);
            finish(null);
          }
        });

        if (blob) {
          const url = URL.createObjectURL(blob);
          this._rememberInMemoryCache(key, url);
          return url;
        }
      } catch (err) {
        console.warn('Tile DB read error:', err);
      }
    }

    // 4. Verified Bundled local pack in assets/dicklum-tiles/
    const bundledExact = this.getBundledTilePath(normLayer, z, x, y);
    if (bundledExact) {
      return bundledExact;
    }

    return null;
  }

  /**
   * Zero-Blur Parent-Tile Overzoom:
   * When zoomed into deep levels (e.g. Z19-Z22) offline, climbs parent zoom levels (z-1..z-4),
   * finds the highest-resolution saved satellite tile in the Native Vault / IndexedDB,
   * and crops/upscales the exact quadrant smoothly onto a 256x256 canvas so the map is NEVER blank or grid!
   */
  async getParentOverzoomTile(layer, z, x, y, allowCrossLayerStreets = true) {
    if (typeof document === 'undefined' || z <= 14) return null;
    const normLayer = (layer === 'hybrid') ? 'google_hybrid' : layer;
    const cacheKey = `${normLayer}_${z}_${x}_${y}_${allowCrossLayerStreets ? 1 : 0}`;
    if (this._overzoomCache.has(cacheKey)) {
      return this._overzoomCache.get(cacheKey);
    }

    // Search primary layer first; optionally fall back to the 90 bundled street tiles (Z14-Z16)
    const candidateLayers = (normLayer === 'streets' || !allowCrossLayerStreets) ? [normLayer] : [normLayer, 'streets'];

    for (const targetLayer of candidateLayers) {
      for (let dz = 1; dz <= 6; dz++) {
        const pz = z - dz;
        if (pz < 14) break;
        const scale = Math.pow(2, dz);
        const px = Math.floor(x / scale);
        const py = Math.floor(y / scale);
        const parentSrc = (targetLayer === 'streets' && normLayer !== 'streets')
          ? (this.getBundledTilePath('streets', pz, px, py) || await this.getTileBlob('streets', pz, px, py))
          : await this.getTileBlob(targetLayer, pz, px, py);
        if (!parentSrc) continue;

        const subX = x - px * scale;
        const subY = y - py * scale;
        const cropped = await new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            try {
              const canvas = document.createElement('canvas');
              canvas.width = 256;
              canvas.height = 256;
              const ctx = canvas.getContext('2d');
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'medium';
              const srcW = (img.naturalWidth || 256) / scale;
              const srcH = (img.naturalHeight || 256) / scale;
              ctx.drawImage(img, subX * srcW, subY * srcH, srcW, srcH, 0, 0, 256, 256);
              resolve(canvas.toDataURL('image/jpeg', 0.85));
            } catch (_) {
              resolve(null);
            }
          };
          img.onerror = () => resolve(null);
          img.src = parentSrc;
        });

        if (cropped) {
          if (this._overzoomCache.size > 180) {
            const oldest = this._overzoomCache.keys().next().value;
            this._overzoomCache.delete(oldest);
          }
          this._overzoomCache.set(cacheKey, cropped);
          return cropped;
        }
      }
    }
    return null;
  }

  _rememberInMemoryCache(key, url) {
    if (this.memoryCache.size >= this.memoryCacheLimit) {
      const firstKey = this.memoryCache.keys().next().value;
      const oldUrl = this.memoryCache.get(firstKey);
      if (oldUrl && oldUrl.startsWith('blob:')) {
        try { URL.revokeObjectURL(oldUrl); } catch (_) {}
      }
      this.memoryCache.delete(firstKey);
    }
    this.memoryCache.set(key, url);
  }

  async saveTileBlob(layer, z, x, y, blob) {
    if (!blob || !(blob instanceof Blob) || blob.size === 0) return false;
    const normLayer = (layer === 'hybrid') ? 'google_hybrid' : layer;
    let savedAny = false;

    // 1. Write permanently to Native Android Tile Vault (survives phone reboot & Airplane Mode forever!)
    if (this._hasNativeVault() && typeof window.AndroidTileVault.saveTileBase64 === 'function') {
      try {
        const b64 = await this._blobToBase64(blob);
        if (b64 && window.AndroidTileVault.saveTileBase64(normLayer, Number(z), Number(x), Number(y), b64)) {
          savedAny = true;
        }
      } catch (_) {}
    }

    // 2. Also persist in IndexedDB for browser / PWA / instant fallback
    await this.ready();
    if (this.db) {
      const key = this.makeKey(normLayer, z, x, y);
      const idbOk = await new Promise((resolve) => {
        try {
          const record = {
            key,
            layer: normLayer,
            z: Number(z),
            x: Number(x),
            y: Number(y),
            size: blob.size,
            blob: blob,
            timestamp: Date.now()
          };
          const tx = this.db.transaction('tiles', 'readwrite');
          const req = tx.objectStore('tiles').put(record);
          req.onsuccess = () => {
            this._hasAnyIdbTiles = true;
            this._nativeMisses.delete(key);
            resolve(true);
          };
          req.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
      if (idbOk) savedAny = true;
    }

    return savedAny;
  }

  /**
   * Attempts to extract image pixels from a loaded <img> tile or CORS fetch
   * and store the compressed JPEG/PNG blob into IndexedDB for 100% offline use.
   */
  async captureAndSaveTileFromImageOrNetwork(layerKey, z, x, y, url, imgElement = null, opts = {}) {
    const normLayer = (layerKey === 'hybrid') ? 'google_hybrid' : layerKey;
    const key = this.makeKey(normLayer, z, x, y);
    if (this.memoryCache.has(key)) return true;

    // Strategy 0 (Android APK Native Google Satellite Downloader — only used when caller allows synchronous IPC, e.g. explicit pack download)
    if (!opts.skipNativeSync && typeof window !== 'undefined' && window.AndroidTileVault && typeof window.AndroidTileVault.fetchAndCacheTile === 'function') {
      try {
        const dUrl = window.AndroidTileVault.fetchAndCacheTile(normLayer, Number(z), Number(x), Number(y));
        if (dUrl && dUrl.length > 100) {
          this._nativeMisses.delete(key);
          return true;
        }
      } catch (_) {}
    }

    // Strategy A: Try CORS fetch (works for ESRI, OSM, and local assets)
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
      const resp = await fetch(url, {
        mode: 'cors',
        credentials: 'omit',
        signal: controller ? controller.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (resp && resp.ok) {
        const blob = await resp.blob();
        if (blob && blob.size > 0) {
          await this.saveTileBlob(normLayer, z, x, y, blob);
          return true;
        }
      }
    } catch (_) {
      // Proceed to Strategy B
    }

    // Strategy B: If imgElement is already loaded and untainted, draw to canvas -> toBlob
    if (imgElement && imgElement.complete && imgElement.naturalWidth > 0 && typeof document !== 'undefined') {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = imgElement.naturalWidth || 256;
        canvas.height = imgElement.naturalHeight || 256;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(imgElement, 0, 0);
        const blob = await new Promise((res) => canvas.toBlob(res, normLayer === 'streets' ? 'image/png' : 'image/jpeg', 0.86));
        if (blob && blob.size > 0) {
          await this.saveTileBlob(normLayer, z, x, y, blob);
          return true;
        }
      } catch (_) {
        // Tainted canvas (e.g., Google mt0 without CORS headers) -> fallback to ESRI satellite blob for offline IndexedDB
      }
    }

    // Strategy C: For Google Hybrid tiles when CORS is blocked, fetch the matching CORS-enabled ESRI World Imagery tile
    // so IndexedDB ALWAYS has a real satellite photo blob for this exact (z, x, y) coordinate when offline!
    if ((normLayer === 'google_hybrid' || normLayer === 'esri_satellite') && z <= 19) {
      try {
        const esriUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 7000) : null;
        const esriResp = await fetch(esriUrl, {
          mode: 'cors',
          credentials: 'omit',
          signal: controller ? controller.signal : undefined
        });
        if (timer) clearTimeout(timer);
        if (esriResp && esriResp.ok) {
          const blob = await esriResp.blob();
          if (blob && blob.size > 0) {
            await this.saveTileBlob(normLayer, z, x, y, blob);
            return true;
          }
        }
      } catch (_) {}
    }

    return false;
  }

  async getCacheStats() {
    await this.ready();
    const bundled = this.bundledManifest ? (this.bundledManifest.totalBundledTiles || 92) : 92;

    // 1. Check Native Android Permanent Tile Vault first
    let nativeCount = 0;
    let nativeBytes = 0;
    if (this._hasNativeVault() && typeof window.AndroidTileVault.getVaultStats === 'function') {
      try {
        const raw = window.AndroidTileVault.getVaultStats();
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        nativeCount = Number(parsed?.count || 0);
        nativeBytes = Number(parsed?.bytes || 0);
      } catch (_) {}
    }

    if (!this.db) {
      const combinedBytes = nativeBytes + (bundled * 26000);
      const mb = (combinedBytes / (1024 * 1024)).toFixed(1);
      return {
        count: nativeCount + bundled,
        totalTiles: nativeCount,
        totalBytes: combinedBytes,
        sizeFormatted: `${mb} MB`,
        bundledTiles: bundled,
        nativeVaultTiles: nativeCount
      };
    }

    return new Promise((resolve) => {
      try {
        const tx = this.db.transaction('tiles', 'readonly');
        const store = tx.objectStore('tiles');
        let idbTiles = 0;
        let idbBytes = 0;

        const req = store.openCursor();
        req.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            idbTiles++;
            idbBytes += cursor.value.size || 0;
            cursor.continue();
          } else {
            const bestCount = Math.max(nativeCount, idbTiles);
            const bestBytes = Math.max(nativeBytes, idbBytes);
            const combinedBytes = bestBytes + (bundled * 26000);
            const mb = (combinedBytes / (1024 * 1024)).toFixed(1);
            resolve({
              count: bestCount + bundled,
              totalTiles: bestCount,
              totalBytes: combinedBytes,
              sizeFormatted: `${mb} MB`,
              bundledTiles: bundled,
              nativeVaultTiles: nativeCount
            });
          }
        };
        req.onerror = () => {
          const combinedBytes = nativeBytes + (bundled * 26000);
          resolve({ count: nativeCount + bundled, totalTiles: nativeCount, totalBytes: combinedBytes, sizeFormatted: `${(combinedBytes / (1024 * 1024)).toFixed(1)} MB`, bundledTiles: bundled });
        };
      } catch (_) {
        const combinedBytes = nativeBytes + (bundled * 26000);
        resolve({ count: nativeCount + bundled, totalTiles: nativeCount, totalBytes: combinedBytes, sizeFormatted: `${(combinedBytes / (1024 * 1024)).toFixed(1)} MB`, bundledTiles: bundled });
      }
    });
  }

  async clearCache() {
    await this.ready();
    for (const url of this.memoryCache.values()) {
      if (url && url.startsWith('blob:')) {
        try { URL.revokeObjectURL(url); } catch (_) {}
      }
    }
    this.memoryCache.clear();
    if (this._overzoomCache) this._overzoomCache.clear();
    if (this._nativeMisses) this._nativeMisses.clear();
    if (this._bgSaveSeen) this._bgSaveSeen.clear();
    this._hasAnyIdbTiles = false;

    if (this._hasNativeVault() && typeof window.AndroidTileVault.clearVault === 'function') {
      try { window.AndroidTileVault.clearVault(); } catch (_) {}
    }
    try { localStorage.removeItem('dicklum_offline_map_ready'); } catch (_) {}

    if (!this.db) return true;
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('tiles', 'readwrite');
      const req = tx.objectStore('tiles').clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  computeDiclumTileList(layerKey, minZoom = 14, maxZoom = 18) {
    const list = [];
    const b = this.diclumBounds;
    const normLayer = (layerKey === 'hybrid') ? 'google_hybrid' : layerKey;

    for (let z = minZoom; z <= maxZoom; z++) {
      const nw = this.latLngToTileXY(b.maxLat, b.minLng, z);
      const se = this.latLngToTileXY(b.minLat, b.maxLng, z);

      for (let x = nw.x; x <= se.x; x++) {
        for (let y = nw.y; y <= se.y; y++) {
          const sub = (normLayer === 'streets')
            ? ['a', 'b', 'c'][(x + y) % 3]
            : ['mt0', 'mt1', 'mt2', 'mt3'][(x + y) % 4];

          const liveUrl = (normLayer === 'streets')
            ? `https://${sub}.tile.openstreetmap.org/${z}/${x}/${y}.png`
            : (normLayer === 'esri_satellite'
                ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
                : `https://${sub}.google.com/vt/lyrs=y&x=${x}&y=${y}&z=${z}`);

          list.push({ layer: normLayer, z, x, y, url: liveUrl });
        }
      }
    }
    return list;
  }

  downloadDiclumMapPack(opts = {}) {
    const onProgress = opts.onProgress || null;
    return this.downloadDiclumOfflinePack(opts, onProgress);
  }

  async downloadDiclumOfflinePack(opts = {}, onProgress = null) {
    if (this.isDownloading) throw new Error('Download is already in progress.');
    this.isDownloading = true;
    this.cancelDownloadFlag = false;

    const layerKey = opts.layer || 'google_hybrid';
    const minZoom = opts.minZoom || 14;
    const maxZoom = opts.maxZoom || 19; // Level 19 gives crisp individual rooftops, driveways & meter standpipes

    const tiles = this.computeDiclumTileList(layerKey, minZoom, maxZoom);
    const total = tiles.length;
    let completed = 0;
    let saved = 0;
    let errors = 0;

    // High-throughput resumable parallel downloader (6 concurrent workers + automatic retry)
    const concurrency = 6;
    let idx = 0;

    const worker = async () => {
      while (idx < tiles.length && !this.cancelDownloadFlag) {
        const item = tiles[idx++];
        let ok = false;
        try {
          // 1. Instant resume: skip tiles already permanently stored in Native Vault or IndexedDB
          const alreadyStored = await this.hasTileStored(item.layer, item.z, item.x, item.y);
          if (alreadyStored) {
            ok = true;
            saved++;
          } else {
            // 2. Download real HD satellite blob with 2x automatic retry on flaky Wi-Fi
            for (let attempt = 0; attempt < 2 && !ok && !this.cancelDownloadFlag; attempt++) {
              ok = await this.captureAndSaveTileFromImageOrNetwork(
                item.layer,
                item.z,
                item.x,
                item.y,
                item.url
              );
              if (!ok && attempt === 0) {
                await new Promise(r => setTimeout(r, 350));
              }
            }
            if (ok) saved++;
          }
        } catch (_) {
          ok = false;
        }

        completed++;
        if (!ok) errors++;

        if (onProgress) {
          const percent = Math.min(100, Math.round((completed / total) * 100));
          const mb = (saved * 0.022).toFixed(1);
          onProgress({
            completed,
            current: completed,
            total,
            saved,
            zoom: item.z,
            percent,
            errors,
            bytesFormatted: `${mb} MB`,
            isCancelled: this.cancelDownloadFlag
          });
        }
      }
    };

    const runners = Array.from({ length: concurrency }, () => worker());
    await Promise.all(runners);

    this.isDownloading = false;
    const wasCancelled = this.cancelDownloadFlag;
    this.cancelDownloadFlag = false;

    return {
      completed,
      current: completed,
      saved,
      total,
      errors,
      cancelled: wasCancelled,
      sizeFormatted: `${(saved * 0.022).toFixed(1)} MB`
    };
  }

  cancelDownload() {
    if (this.isDownloading) {
      this.cancelDownloadFlag = true;
    }
  }

  /**
   * Builds a Mobile-Data-Friendly, Offline-First Leaflet TileLayer that loads in strict order:
   * 1. In-memory cache (0ms)
   * 2. Persistent IndexedDB cache (1ms) — EVEN WHEN ONLINE, so cached tiles cost 0 bytes of mobile data!
   * 3. Verified bundled local tile in `assets/dicklum-tiles/` (1ms)
   * 4. Live network tile with a fast 4.5s timeout (and background-saves to IndexedDB for future offline use)
   * 5. Offline Fallback Chain: Bundled Diclum Streets (90 tiles covering Z14-Z16) -> Tactical Blueprint Grid Tile
   *    (Guarantees the map NEVER shows a blank/black screen!)
   */
  createOfflineAwareLayer(layerKey, primaryUrl, options = {}, fallbackUrl = null) {
    const self = this;
    const normLayer = (layerKey === 'hybrid') ? 'google_hybrid' : layerKey;

    const OfflineTileLayer = L.TileLayer.extend({
      createTile(coords, done) {
        const tile = document.createElement('img');
        tile.alt = '';
        tile.setAttribute('role', 'presentation');
        tile.referrerPolicy = 'no-referrer';

        const z = coords.z;
        const x = coords.x;
        const y = coords.y;
        const key = self.makeKey(normLayer, z, x, y);

        let finished = false;
        const allowGridFallback = this.options.allowGridFallback !== false;
        const markReady = () => {
          if (!allowGridFallback) tile.classList.add('hd-ready');
        };
        const finishTile = (err) => {
          if (finished) return;
          finished = true;
          done(err, tile);
        };

        // 1. Instant 0ms synchronous memory cache hit
        if (self.memoryCache && self.memoryCache.has(key)) {
          markReady();
          tile.onload = () => finishTile(null);
          tile.onerror = () => this._loadLiveOrFallback(tile, coords, finishTile, markReady);
          tile.src = self.memoryCache.get(key);
          return tile;
        }

        // 1B. Instant synchronous Native Android Tile Vault hit (skip IPC if already known miss)
        if (self._hasNativeVault() && !self._nativeMisses.has(key)) {
          try {
            const nativeDataUrl = window.AndroidTileVault.getTileDataUrl(normLayer, Number(z), Number(x), Number(y));
            if (nativeDataUrl && nativeDataUrl.length > 100) {
              self._rememberInMemoryCache(key, nativeDataUrl);
              markReady();
              tile.onload = () => finishTile(null);
              tile.onerror = () => this._loadLiveOrFallback(tile, coords, finishTile, markReady);
              tile.src = nativeDataUrl;
              return tile;
            }
            if (self._nativeMisses.size > 4000) self._nativeMisses.clear();
            self._nativeMisses.add(key);
          } catch (_) {}
        }

        // 1C. 0ms synchronous fast-path for locked overview/base tiers when online (or when IDB is known empty)
        // Starts fetching the 4-6 base tiles at t=0ms without waiting for IndexedDB.open()!
        const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine !== false;
        if (self._hasAnyIdbTiles === false || (this.options.preferNetworkFast && isOnlineNow)) {
          const bundledFast = self.getBundledTilePath(normLayer, z, x, y);
          if (bundledFast) {
            markReady();
            tile.onload = () => finishTile(null);
            tile.onerror = () => this._loadLiveOrFallback(tile, coords, finishTile, markReady);
            tile.src = bundledFast;
            return tile;
          }
          this._loadLiveOrFallback(tile, coords, finishTile, markReady);
          return tile;
        }

        // 2. Check IndexedDB & verified bundled tiles FIRST (saves mobile data when offline pack is downloaded)
        self.getTileBlob(normLayer, z, x, y).then((cachedSrc) => {
          if (cachedSrc && typeof cachedSrc === 'string') {
            markReady();
            tile.onload = () => finishTile(null);
            tile.onerror = () => this._loadLiveOrFallback(tile, coords, finishTile, markReady);
            tile.src = cachedSrc;
            return;
          }

          // 3. Not in local cache yet -> try live network if online, otherwise instant offline fallback
          this._loadLiveOrFallback(tile, coords, finishTile, markReady);
        }).catch(() => {
          this._loadLiveOrFallback(tile, coords, finishTile, markReady);
        });

        return tile;
      },

      _loadLiveOrFallback(tile, coords, finishTile, markReady) {
        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
        if (!isOnline) {
          this._handleOfflineFallback(tile, coords, finishTile, markReady);
          return;
        }

        const liveSrc = this.getTileUrl(coords);
        let timedOut = false;

        // Fast 3.0-second timeout so weak 3G/4G/5G mobile data never leaves the map black
        const networkTimeout = setTimeout(() => {
          timedOut = true;
          this._handleOfflineFallback(tile, coords, finishTile, markReady);
        }, 3000);

        tile.onload = () => {
          if (timedOut) return;
          clearTimeout(networkTimeout);
          if (markReady) markReady();
          finishTile(null);
          // Non-blocking background persistence (never blocks Android WebView JS thread!)
          self._enqueueBackgroundSave(normLayer, coords.z, coords.x, coords.y, liveSrc);
        };

        tile.onerror = () => {
          if (timedOut) return;
          clearTimeout(networkTimeout);
          this._handleOfflineFallback(tile, coords, finishTile, markReady);
        };

        tile.src = liveSrc;
      },

      _handleOfflineFallback(tile, coords, finishTile, markReady) {
        const z = coords.z;
        const x = coords.x;
        const y = coords.y;

        // Fallback Step 1: If online and primary server failed, try secondary satellite server (ESRI)
        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
        if (isOnline && fallbackUrl && !tile._hasTriedSecondary && z <= 19) {
          tile._hasTriedSecondary = true;
          let timedOut2 = false;
          const timer2 = setTimeout(() => {
            timedOut2 = true;
            this._applyLocalBundledOrGridFallback(tile, coords, finishTile, markReady);
          }, 2500);

          const secondarySrc = fallbackUrl
            .replace('{s}', ['0', '1', '2', '3'][(x + y) % 4])
            .replace('{z}', z)
            .replace('{y}', y)
            .replace('{x}', x);

          tile.onload = () => {
            if (timedOut2) return;
            clearTimeout(timer2);
            if (markReady) markReady();
            finishTile(null);
            self._enqueueBackgroundSave(normLayer, z, x, y, secondarySrc);
          };
          tile.onerror = () => {
            if (timedOut2) return;
            clearTimeout(timer2);
            this._applyLocalBundledOrGridFallback(tile, coords, finishTile, markReady);
          };
          tile.src = secondarySrc;
          return;
        }

        this._applyLocalBundledOrGridFallback(tile, coords, finishTile, markReady);
      },

      _applyLocalBundledOrGridFallback(tile, coords, finishTile, markReady) {
        const z = coords.z;
        const x = coords.x;
        const y = coords.y;
        const allowGridFallback = this.options.allowGridFallback !== false;

        // On HD detail overlay (Layer 2), ONLY show same-layer satellite overzoom if cached;
        // otherwise keep transparent so the seamless base underlay (Layer 1) stays visible with zero black/grid square boxes!
        if (!allowGridFallback) {
          const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
          if (!isOnline && !tile._hasTriedParentOverzoom && z >= 16) {
            tile._hasTriedParentOverzoom = true;
            self.getParentOverzoomTile(normLayer, z, x, y, false).then((overzoomDataUrl) => {
              if (overzoomDataUrl) {
                tile.onload = () => { if (markReady) markReady(); finishTile(null); };
                tile.onerror = () => { tile.style.display = 'none'; finishTile(null); };
                tile.src = overzoomDataUrl;
                return;
              }
              tile.style.display = 'none';
              finishTile(null);
            }).catch(() => {
              tile.style.display = 'none';
              finishTile(null);
            });
            return;
          }
          tile.style.display = 'none';
          finishTile(null);
          return;
        }

        // Base underlay (Layer 1): check exact bundled tile first (1ms), then bundled streets (90 tiles), then overzoom, then slate grid
        const exactBundled = self.getBundledTilePath(normLayer, z, x, y);
        if (exactBundled && !tile._hasTriedExactBundled) {
          tile._hasTriedExactBundled = true;
          tile.onload = () => finishTile(null);
          tile.onerror = () => this._applyLocalBundledOrGridFallback(tile, coords, finishTile, markReady);
          tile.src = exactBundled;
          return;
        }

        const bundledStreet = self.getBundledTilePath('streets', z, x, y);
        if (bundledStreet && !tile._hasTriedBundledStreet) {
          tile._hasTriedBundledStreet = true;
          tile.onload = () => finishTile(null);
          tile.onerror = () => this._applyLocalBundledOrGridFallback(tile, coords, finishTile, markReady);
          tile.src = bundledStreet;
          return;
        }

        if (!tile._hasTriedParentOverzoom && z >= 15) {
          tile._hasTriedParentOverzoom = true;
          self.getParentOverzoomTile(normLayer, z, x, y, true).then((overzoomDataUrl) => {
            if (overzoomDataUrl) {
              tile.onload = () => finishTile(null);
              tile.onerror = () => this._applyLocalBundledOrGridFallback(tile, coords, finishTile, markReady);
              tile.src = overzoomDataUrl;
              return;
            }
            this._applyLocalBundledOrGridFallback(tile, coords, finishTile, markReady);
          }).catch(() => {
            this._applyLocalBundledOrGridFallback(tile, coords, finishTile, markReady);
          });
          return;
        }

        const gridUrl = self.getSyntheticOfflineTileDataUrl(z, x, y);
        if (gridUrl && !tile._hasTriedGrid) {
          tile._hasTriedGrid = true;
          tile.onload = () => finishTile(null);
          tile.onerror = () => finishTile(null);
          tile.src = gridUrl;
          return;
        }

        finishTile(null);
      }
    });

    const mergedOpts = Object.assign({
      referrerPolicy: 'no-referrer',
      updateWhenIdle: true,       // Avoid queuing hundreds of tiles mid-drag on Android WebView
      updateWhenZooming: false,
      updateInterval: 150,
      keepBuffer: 2               // Lean buffer (~4-5x fewer tiles & GPU textures than 6-12)
    }, options);

    return new OfflineTileLayer(primaryUrl, mergedOpts);
  }
}

if (typeof window !== 'undefined') {
  window.offlineTileEngine = new OfflineTileEngine();
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { OfflineTileEngine };
}
