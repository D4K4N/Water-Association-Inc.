/**
 * Dicklum Water Association, Inc. - Offline-First Service Worker + Background GitHub Auto-Updater
 * - Instant 0ms offline boot after phone restart (Cache-First + Stale-While-Revalidate)
 * - Full pre-caching of HTML, CSS, JS, MapLibre GL WebGL, Leaflet, html2pdf, and Icons
 * - Multi-tier offline satellite & street tile resolution (CacheStorage -> IndexedDB -> Bundled Diclum Tiles)
 * - Automatic background silent updates when internet is available (zero data loss; IndexedDB is never touched)
 */

const CACHE_VERSION = '59';
const CACHE_NAME = `dicklum-water-ai-v${CACHE_VERSION}`;
const OTA_OVERRIDE_CACHE = 'dicklum-ota-override-v1';
const TILE_CACHE_NAME = 'dicklum-tiles-cache-v3';

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './version.json',
  './css/styles.css',
  './css/print-thermal.css',
  './css/print-a4.css',
  './vendor/leaflet/leaflet.css',
  './vendor/leaflet/leaflet.js',
  './vendor/leaflet.markercluster/MarkerCluster.css',
  './vendor/leaflet.markercluster/MarkerCluster.Default.css',
  './vendor/leaflet.markercluster/leaflet.markercluster.js',
  './vendor/maplibre/maplibre-gl.css',
  './vendor/maplibre/maplibre-gl.js',
  './vendor/html2pdf/html2pdf.bundle.min.js',
  './vendor/tesseract/tesseract.min.js',
  './vendor/tesseract/worker.min.js',
  './vendor/tesseract/tesseract-core-lstm.wasm.js',
  './vendor/tesseract/eng.traineddata.gz',
  './js/icons.js',
  './js/db.js',
  './js/sampleData.js',
  './js/billing.js',
  './js/reading.js',
  './js/thermalPrinter.js',
  './js/a4Statement.js',
  './js/reports.js',
  './js/backup.js',
  './js/offlineTileEngine.js',
  './js/mapEngine.js',
  './js/maplibreEngine.js',
  './js/route1DapitonData.js',
  './js/scanner/meterProfiles.js',
  './js/scanner/imageQualityService.js',
  './js/scanner/imageProcessingService.js',
  './js/scanner/cameraController.js',
  './js/scanner/meterDetector.js',
  './js/scanner/digitRecognizer.js',
  './js/scanner/readingValidator.js',
  './js/scanner/inspectionService.js',
  './js/scanner/inferenceWorker.js',
  './js/aiMeterScanner.js',
  './js/otaUpdater.js',
  './js/app.js',
  './assets/app-icon-ai.png',
  './assets/app-icon-ai-192.png',
  './assets/logo.png',
  './assets/logo.svg',
  './assets/dicklum-tiles/manifest.json'
];

/**
 * Normalize map tile URLs across subdomains (mt0..mt3, a..c) and query params (lyrs=y vs lyrs=s,h)
 * so any cached tile is matched 100% reliably by MapLibre and Leaflet when offline.
 */
function parseMapTileDescriptor(urlObj) {
  const host = urlObj.hostname.toLowerCase();
  const path = urlObj.pathname;

  // 1. Google Satellite / Hybrid: supports both /vt?lyrs=y&x=... and /vt/lyrs=y&x=...
  if (host.includes('google.com') && path.includes('/vt')) {
    let x = urlObj.searchParams.get('x');
    let y = urlObj.searchParams.get('y');
    let z = urlObj.searchParams.get('z');
    if (x === null || y === null || z === null) {
      const mx = path.match(/[&/]x=(\d+)/);
      const my = path.match(/[&/]y=(\d+)/);
      const mz = path.match(/[&/]z=(\d+)/);
      if (mx && my && mz) { x = mx[1]; y = my[1]; z = mz[1]; }
    }
    if (x !== null && y !== null && z !== null) {
      return {
        layer: 'google_hybrid',
        z: Number(z),
        x: Number(x),
        y: Number(y),
        ext: 'jpg',
        canonicalUrl: `https://tile-cache.dicklum.local/google_hybrid/${z}/${x}/${y}.jpg`,
        idbKey: `google_hybrid_${z}_${x}_${y}`
      };
    }
  }

  // 2. OpenStreetMap Standard Streets: https://a.tile.openstreetmap.org/{z}/{x}/{y}.png
  if (host.includes('openstreetmap.org')) {
    const m = path.match(/\/(\d+)\/(\d+)\/(\d+)\.png$/i);
    if (m) {
      const [, z, x, y] = m;
      return {
        layer: 'streets',
        z: Number(z),
        x: Number(x),
        y: Number(y),
        ext: 'png',
        canonicalUrl: `https://tile-cache.dicklum.local/streets/${z}/${x}/${y}.png`,
        idbKey: `streets_${z}_${x}_${y}`
      };
    }
  }

  // 3. ESRI World Imagery + Reference Hybrid Overlays
  if (host.includes('arcgisonline.com')) {
    const m = path.match(/\/tile\/(\d+)\/(\d+)\/(\d+)$/i);
    if (m) {
      const [, z, y, x] = m;
      const isLabels = path.includes('World_Boundaries_and_Places');
      const isRoads = path.includes('World_Transportation');
      const layer = isLabels ? 'esri_labels' : (isRoads ? 'esri_roads' : 'esri_satellite');
      const ext = (isLabels || isRoads) ? 'png' : 'jpg';
      return {
        layer,
        z: Number(z),
        x: Number(x),
        y: Number(y),
        ext,
        canonicalUrl: `https://tile-cache.dicklum.local/${layer}/${z}/${x}/${y}.${ext}`,
        idbKey: `${layer}_${z}_${x}_${y}`
      };
    }
  }

  return null;
}

let _tileDbPromise = null;

function _openTileDbOnce() {
  if (_tileDbPromise) return _tileDbPromise;
  _tileDbPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (db) => {
      if (settled) return;
      settled = true;
      resolve(db);
    };
    const timer = setTimeout(() => { _tileDbPromise = null; finish(null); }, 250);
    try {
      const req = indexedDB.open('dicklum_offline_maps', 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('tiles')) {
          db.createObjectStore('tiles', { keyPath: 'key' });
        }
      };
      req.onsuccess = (e) => {
        const db = e.target.result;
        clearTimeout(timer);
        db.onclose = () => { _tileDbPromise = null; };
        db.onversionchange = () => { try { db.close(); } catch (_) {} _tileDbPromise = null; };
        finish(db.objectStoreNames.contains('tiles') ? db : null);
      };
      req.onerror = () => { clearTimeout(timer); _tileDbPromise = null; finish(null); };
      req.onblocked = () => { clearTimeout(timer); _tileDbPromise = null; finish(null); };
    } catch (_) {
      clearTimeout(timer);
      _tileDbPromise = null;
      finish(null);
    }
  });
  return _tileDbPromise;
}

/**
 * Reads a tile blob from the `dicklum_offline_maps` IndexedDB store using a cached DB handle
 */
async function getTileBlobFromIndexedDB(idbKey) {
  if (!idbKey || typeof indexedDB === 'undefined') return null;
  const db = await _openTileDbOnce();
  if (!db) return null;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 180);
    try {
      const tx = db.transaction('tiles', 'readonly');
      const getReq = tx.objectStore('tiles').get(idbKey);
      getReq.onsuccess = () => {
        clearTimeout(timer);
        const rec = getReq.result;
        finish(rec && rec.blob ? rec.blob : null);
      };
      getReq.onerror = () => { clearTimeout(timer); finish(null); };
    } catch (_) {
      clearTimeout(timer);
      _tileDbPromise = null;
      finish(null);
    }
  });
}

/**
 * Pre-cache all app shell assets resiliently
 */
async function cacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    ASSETS_TO_CACHE.map(async (assetUrl) => {
      try {
        const req = new Request(assetUrl, { cache: 'reload' });
        const resp = await fetch(req);
        if (resp && resp.ok) {
          await cache.put(assetUrl, resp);
        }
      } catch (err) {
        // Fallback to standard cache.add if reload fails
        try {
          await cache.add(assetUrl);
        } catch (_) {}
      }
    })
  );
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    cacheAppShell().then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  const isLocalDev = (self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1') && self.location.port === '3000';
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => {
            if (isLocalDev && key === OTA_OVERRIDE_CACHE) return true;
            return key !== CACHE_NAME && key !== OTA_OVERRIDE_CACHE && key !== TILE_CACHE_NAME && key !== 'dicklum-tiles-cache-v1';
          })
          .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// Listen for OTA / Manual Update messages from the client app
self.addEventListener('message', (e) => {
  if (!e.data) return;
  if (e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (e.data.type === 'FORCE_UPDATE_CACHE') {
    e.waitUntil(
      cacheAppShell().then(async () => {
        const clients = await self.clients.matchAll({ type: 'window' });
        for (const client of clients) {
          client.postMessage({ type: 'CACHE_UPDATED', version: CACHE_VERSION });
        }
      })
    );
  }
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;

  let url;
  try {
    url = new URL(e.request.url);
  } catch (_) {
    return;
  }

  // Never intercept local Office PC /api/ sync endpoints
  if (url.pathname.includes('/api/')) return;

  // 1. Intercept and cache Map Tiles (Google Satellite, OpenStreetMap, ESRI, and bundled Diclum tiles)
  const tileDesc = parseMapTileDescriptor(url);
  const isBundledTilePath = url.pathname.includes('/dicklum-tiles/');

  if (tileDesc || isBundledTilePath) {
    e.respondWith(
      (async () => {
        const tileCache = await caches.open(TILE_CACHE_NAME);

        // 1A. Check canonical tile cache key first (normalizes mt0..mt3 and lyrs=y vs lyrs=s,h)
        if (tileDesc) {
          const canonicalMatch = await tileCache.match(tileDesc.canonicalUrl);
          if (canonicalMatch && (e.request.mode !== 'cors' || canonicalMatch.type !== 'opaque')) {
            return canonicalMatch;
          }
        }

        // 1B. Check exact request URL in tile cache
        const directMatch = await tileCache.match(e.request, { ignoreSearch: isBundledTilePath });
        if (directMatch && (e.request.mode !== 'cors' || directMatch.type !== 'opaque')) {
          return directMatch;
        }

        // 1C. Check legacy v1 tile cache if present
        const legacyCache = await caches.open('dicklum-tiles-cache-v1');
        const legacyMatch = await legacyCache.match(e.request);
        if (legacyMatch && (e.request.mode !== 'cors' || legacyMatch.type !== 'opaque')) {
          return legacyMatch;
        }

        // 1D. Check IndexedDB (`dicklum_offline_maps`) for user-downloaded offline map packs
        if (tileDesc) {
          const idbBlob = await getTileBlobFromIndexedDB(tileDesc.idbKey);
          if (idbBlob) {
            const contentType = tileDesc.ext === 'png' ? 'image/png' : 'image/jpeg';
            const resp = new Response(idbBlob, {
              status: 200,
              headers: { 'Content-Type': contentType, 'X-Offline-Source': 'indexeddb' }
            });
            try {
              tileCache.put(tileDesc.canonicalUrl, resp.clone());
            } catch (_) {}
            return resp;
          }
        }

        // 1E. Try live network fetch if online (skip immediately when offline for 0ms fallback)
        if (typeof self.navigator === 'undefined' || self.navigator.onLine !== false) {
          try {
            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
            const networkResponse = await fetch(e.request, {
              signal: controller ? controller.signal : undefined
            });
            if (timer) clearTimeout(timer);
            if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
              if (tileDesc && networkResponse.ok) {
                tileCache.put(tileDesc.canonicalUrl, networkResponse.clone());
              }
              tileCache.put(e.request, networkResponse.clone());
              return networkResponse;
            }
          } catch (_) {
            // Network offline or unreachable — proceed to bundled Diclum tile fallback
          }
        }

        // 1F. Bundled Barangay Diclum tile fallback (zoom 14–17 for google_hybrid, 14–16 for streets)
        if (tileDesc && (tileDesc.layer === 'google_hybrid' || tileDesc.layer === 'streets')) {
          const bundledRelUrl = `./assets/dicklum-tiles/${tileDesc.layer}/${tileDesc.z}/${tileDesc.x}/${tileDesc.y}.${tileDesc.ext}`;
          const cachedBundled = await caches.match(bundledRelUrl, { ignoreSearch: true }) ||
                                await tileCache.match(bundledRelUrl, { ignoreSearch: true });
          if (cachedBundled) return cachedBundled;

          try {
            const bundledResp = await fetch(bundledRelUrl);
            if (bundledResp && bundledResp.ok) {
              tileCache.put(tileDesc.canonicalUrl, bundledResp.clone());
              return bundledResp;
            }
          } catch (_) {}
        }

        return new Response('', { status: 408, statusText: 'Offline Tile Unavailable' });
      })()
    );
    return;
  }

  // 2. Same-Origin App Shell Assets (HTML, CSS, JS, Vendor Libraries, Icons, Manifest)
  // Strategy: CACHE-FIRST + BACKGROUND REVALIDATE (Stale-While-Revalidate)
  // Guarantees 0ms instant boot when phone restarts 100% offline, while still updating from GitHub in the background!
  if (url.origin === self.location.origin) {
    // Always fetch version.json fresh when checking for updates (fallback to cache offline)
    if (url.pathname.endsWith('/version.json')) {
      e.respondWith(
        fetch(e.request, { cache: 'no-store' })
          .then((resp) => {
            if (resp && resp.ok) {
              const copy = resp.clone();
              caches.open(CACHE_NAME).then((c) => c.put('./version.json', copy));
            }
            return resp;
          })
          .catch(() => caches.match('./version.json', { ignoreSearch: true }))
      );
      return;
    }

    const isNavigation = e.request.mode === 'navigate' ||
                         e.request.destination === 'document' ||
                         url.pathname.endsWith('/') ||
                         url.pathname.endsWith('/index.html');

    const isAppCode = (isNavigation || url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) &&
                      !url.pathname.includes('/vendor/');

    e.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);

        const getCached = async () => {
          let c = await cache.match(e.request, { ignoreSearch: true });
          if (!c && isNavigation) {
            c = await cache.match('./index.html', { ignoreSearch: true }) ||
                await cache.match('./', { ignoreSearch: true }) ||
                await caches.match('./index.html', { ignoreSearch: true });
          }
          if (!c) c = await caches.match(e.request, { ignoreSearch: true });
          return c;
        };

        // 0. Prefer live OTA-updated files from GitHub ONLY inside Capacitor APK / production (NEVER override local dev server!)
        // Checked for all same-origin assets so OTA updates also cover /vendor/leaflet.markercluster/*, manifest, and icons.
        const isLocalDev = (url.hostname === 'localhost' || url.hostname === '127.0.0.1') && url.port === '3000';
        if (!isLocalDev) {
          try {
            const otaCache = await caches.open(OTA_OVERRIDE_CACHE);
            let otaMatch = await otaCache.match(e.request, { ignoreSearch: true });
            if (!otaMatch && isNavigation) {
              otaMatch = await otaCache.match('./index.html', { ignoreSearch: true }) ||
                         await otaCache.match('./', { ignoreSearch: true });
            }
            if (otaMatch) return otaMatch;
          } catch (_) {}
        }

        if (isAppCode) {

          // 0ms instant offline boot: skip network fetch immediately when browser reports offline
          if (typeof self.navigator === 'undefined' || self.navigator.onLine !== false) {
            try {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 1800);
              const netResp = await fetch(e.request, { cache: 'no-cache', signal: controller.signal });
              clearTimeout(timer);
              if (netResp && netResp.ok) {
                const copy = netResp.clone();
                cache.put(e.request, copy).catch(() => {});
                return netResp;
              }
            } catch (_) {}
          }
          const fallback = await getCached();
          if (fallback) return fallback;
        }

        // Cache-First + background revalidate for heavy vendor/WASM/asset files
        const cachedResponse = await getCached();

        // Background network update (non-blocking when cachedResponse exists)
        const networkUpdatePromise = fetch(e.request, { cache: 'no-cache' })
          .then((networkResp) => {
            if (networkResp && networkResp.status === 200) {
              cache.put(e.request, networkResp.clone());
              if (isNavigation) {
                cache.put('./index.html', networkResp.clone());
              }
            }
            return networkResp;
          })
          .catch(() => null);

        // Return cached response immediately (0ms offline boot!)
        if (cachedResponse) {
          e.waitUntil(networkUpdatePromise);
          return cachedResponse;
        }

        // If not in cache yet (very first visit ever), await network
        const netResp = await networkUpdatePromise;
        if (netResp) return netResp;

        // Ultimate offline fallback for document navigation
        if (isNavigation) {
          const fallbackDoc = await caches.match('./index.html', { ignoreSearch: true });
          if (fallbackDoc) return fallbackDoc;
        }

        return new Response('Offline — asset not cached yet.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })()
    );
  }
});
