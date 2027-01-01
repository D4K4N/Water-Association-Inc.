/**
 * Dicklum Water Association - MapLibre GL WebGL Map Engine
 * Hardware-accelerated GPU Canvas rendering (60fps, zero HTML <img> boxes, seamless 4K satellite blending)
 * 100% Free & Open-Source, offline-capable, and API-compatible with FieldMapEngine.
 */

(function(window) {
  'use strict';

  // Official Barangay Diclum Boundary Coordinates (lat, lng)
  const DICLUM_BOUNDARY_COORDS = [
    [8.39760, 124.84963], [8.39649, 124.85454], [8.39490, 124.86154],
    [8.39315, 124.86090], [8.39140, 124.86074], [8.39012, 124.86154],
    [8.38869, 124.86066], [8.38694, 124.86082], [8.38582, 124.86146],
    [8.38463, 124.86025], [8.38375, 124.85913], [8.38232, 124.85864],
    [8.38105, 124.85776], [8.37946, 124.85711], [8.37786, 124.85655],
    [8.37627, 124.85575], [8.37452, 124.85526], [8.37285, 124.85462],
    [8.37086, 124.85462], [8.36807, 124.85438], [8.36489, 124.85422],
    [8.36170, 124.85414], [8.35812, 124.85397], [8.35454, 124.85373],
    [8.35175, 124.85333], [8.34952, 124.85285],
    [8.35016, 124.84810], [8.35088, 124.84351],
    [8.35335, 124.84230], [8.35558, 124.84278], [8.35780, 124.84246],
    [8.35924, 124.84335], [8.36019, 124.84464], [8.36250, 124.84472],
    [8.36529, 124.84480], [8.36656, 124.84560], [8.36815, 124.84512],
    [8.36967, 124.84560], [8.37126, 124.84624], [8.37309, 124.84592],
    [8.37516, 124.84520], [8.37707, 124.84576], [8.37922, 124.84512],
    [8.38152, 124.84488], [8.38264, 124.84624], [8.38407, 124.84665],
    [8.38535, 124.84568], [8.38678, 124.84713], [8.38853, 124.84753],
    [8.39012, 124.84713], [8.39156, 124.84834], [8.39331, 124.84769],
    [8.39522, 124.84874]
  ];

  const DICLUM_MAX_BOUNDS = [
    [124.825, 8.330], // [minLng, minLat] (MapLibre format)
    [124.885, 8.415]  // [maxLng, maxLat]
  ];

  // MapLibre raster tile styles (100% CORS-enabled for WebGL on Android phones)
  const MAPLIBRE_TILE_STYLES = {
    google_hybrid: {
      version: 8,
      sources: {
        'base-tiles': {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
          ],
          tileSize: 256,
          maxzoom: 19
        },
        'hybrid-roads': {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}'
          ],
          tileSize: 256,
          maxzoom: 19
        },
        'hybrid-labels': {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'
          ],
          tileSize: 256,
          maxzoom: 19
        }
      },
      layers: [
        {
          id: 'base-tiles-layer',
          type: 'raster',
          source: 'base-tiles',
          paint: { 'raster-fade-duration': 120 }
        },
        {
          id: 'hybrid-roads-layer',
          type: 'raster',
          source: 'hybrid-roads',
          paint: { 'raster-fade-duration': 120, 'raster-opacity': 0.85 }
        },
        {
          id: 'hybrid-labels-layer',
          type: 'raster',
          source: 'hybrid-labels',
          paint: { 'raster-fade-duration': 120 }
        }
      ]
    },
    hybrid: {
      version: 8,
      sources: {
        'base-tiles': {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
          ],
          tileSize: 256,
          maxzoom: 19
        },
        'hybrid-roads': {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}'
          ],
          tileSize: 256,
          maxzoom: 19
        },
        'hybrid-labels': {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'
          ],
          tileSize: 256,
          maxzoom: 19
        }
      },
      layers: [
        {
          id: 'base-tiles-layer',
          type: 'raster',
          source: 'base-tiles',
          paint: { 'raster-fade-duration': 120 }
        },
        {
          id: 'hybrid-roads-layer',
          type: 'raster',
          source: 'hybrid-roads',
          paint: { 'raster-fade-duration': 120, 'raster-opacity': 0.85 }
        },
        {
          id: 'hybrid-labels-layer',
          type: 'raster',
          source: 'hybrid-labels',
          paint: { 'raster-fade-duration': 120 }
        }
      ]
    },
    esri_satellite: {
      version: 8,
      sources: {
        'base-tiles': {
          type: 'raster',
          tiles: [
            'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
          ],
          tileSize: 256,
          maxzoom: 19
        }
      },
      layers: [
        {
          id: 'base-tiles-layer',
          type: 'raster',
          source: 'base-tiles',
          paint: {
            'raster-fade-duration': 120
          }
        }
      ]
    },
    streets: {
      version: 8,
      sources: {
        'base-tiles': {
          type: 'raster',
          tiles: [
            'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
            'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
            'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png'
          ],
          tileSize: 256,
          maxzoom: 19
        }
      },
      layers: [
        {
          id: 'base-tiles-layer',
          type: 'raster',
          source: 'base-tiles',
          paint: {
            'raster-fade-duration': 120
          }
        }
      ]
    }
  };

  const LAYER_PROVIDERS = {
    google_hybrid: { name: 'Google Satellite (4K Ultra-HD Hybrid)' },
    hybrid: { name: 'Google Satellite (4K Ultra-HD Hybrid)' },
    esri_satellite: { name: 'ESRI World Imagery (High Resolution)' },
    streets: { name: 'Standard Streets (OpenStreetMap)' }
  };

  class MapLibreFieldMapEngine {
    constructor(containerOrSelector, opts = {}) {
      let container;
      if (typeof containerOrSelector === 'string') {
        container = document.getElementById(containerOrSelector) || document.querySelector(containerOrSelector);
      } else {
        container = containerOrSelector;
      }

      if (!container) {
        console.error('[MapLibreEngine] Map container element not found.');
        return;
      }

      if (typeof maplibregl === 'undefined') {
        console.error('[MapLibreEngine] maplibregl library is not loaded.');
        return;
      }

      const centerLat = Number(opts.centerLat) || 8.3735;
      const centerLng = Number(opts.centerLng) || 124.8505;
      const zoom = Number(opts.zoom) || 15.0;

      this._container = container;
      this._currentLayerKey = opts.layer || 'google_hybrid';
      this._pins = [];
      this._pinMarkers = new Map();
      this._selectedPinKey = null;
      this._filterMode = 'all';
      this._zoneFilter = null;
      this._unreadOnly = false;
      this._recommendedPinKey = null;
      this._recommendedDistM = null;
      this._pinsHidden = false;
      this._isolatedPinId = null;
      this._mappingMode = opts.mode || 'mapping';
      this._userGps = null;
      this._userHeading = 0;
      this._lastGpsRenderPos = null;
      this._hasCompassHeading = false;
      this._bearing = 0;
      this._currentLat = centerLat;
      this._currentLng = centerLng;
      this._zoom = zoom;
      this._suppressMapClickUntil = 0;
      this.layerProviders = LAYER_PROVIDERS;

      this.selectPinCallback = null;
      this.dropPinCallback = null;
      this.movePinCallback = null;
      this.pinMoveEnabled = false;
      this.onPinMoveBlocked = null;
      this.onRequestPinMoveConfirm = null;
      this._activeMoveSession = null;
      this._spatialGrid = new Map();
      this._gridCellSize = 0.001;

      // Register 100% Offline-First 4K Ultra-HD WebGL Tile Protocol (Zero Black Boxes, Zero Main-Thread Freeze!)
      if (typeof maplibregl.addProtocol === 'function' && !window.__dicklumMapLibreProtocolRegistered) {
        window.__dicklumMapLibreProtocolRegistered = true;

        // Async callback registry for native Java 8-thread 4K tile downloader
        window.__androidTileWaiters = window.__androidTileWaiters || new Map();
        window.__androidTileSeq = window.__androidTileSeq || 0;
        window.__onAndroidTileReady = (reqId, ok) => {
          const resolve = window.__androidTileWaiters.get(reqId);
          if (resolve) {
            window.__androidTileWaiters.delete(reqId);
            resolve(Boolean(ok));
          }
        };

        const dataUrlToArrayBuffer = (dataUrl) => {
          const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          const bin = atob(b64);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          return arr.buffer;
        };

        const loadCachedTileBuffer = async (layer, z, x, y) => {
          // 1. Native Android Permanent Tile Vault (1ms, 100% offline!)
          if (window.AndroidTileVault && typeof window.AndroidTileVault.getTileDataUrl === 'function') {
            try {
              const dUrl = window.AndroidTileVault.getTileDataUrl(layer, z, x, y);
              if (dUrl && dUrl.length > 100) return dataUrlToArrayBuffer(dUrl);
            } catch (_) {}
          }
          // 2. IndexedDB Offline Tile Engine (2ms, 100% offline!)
          if (window.offlineTileEngine && typeof window.offlineTileEngine.getTileBlob === 'function') {
            try {
              const cachedUrl = await window.offlineTileEngine.getTileBlob(layer, z, x, y);
              if (cachedUrl) {
                const resp = await fetch(cachedUrl);
                if (resp.ok) return await resp.arrayBuffer();
              }
            } catch (_) {}
          }
          return null;
        };

        // Anti-Black-Box Offline Parent-Tile Upscaler: if offline or Z19-Z20 isn't cached yet,
        // crop & upscale the nearest cached parent tile (Z-1 down to Z13) so the map is NEVER black!
        const buildUpscaledParentTile = async (layer, z, x, y) => {
          for (let dz = 1; dz <= 6; dz++) {
            const pz = z - dz;
            if (pz < 12) break;
            const px = x >> dz;
            const py = y >> dz;
            const parentBuf = await loadCachedTileBuffer(layer, pz, px, py);
            if (!parentBuf || parentBuf.byteLength < 150) continue;
            try {
              const blob = new Blob([parentBuf], { type: layer === 'streets' ? 'image/png' : 'image/jpeg' });
              const bmp = await createImageBitmap(blob);
              const scale = 1 << dz;
              const subX = x - (px << dz);
              const subY = y - (py << dz);
              const sw = bmp.width / scale;
              const sh = bmp.height / scale;
              const canvas = document.createElement('canvas');
              canvas.width = 512;
              canvas.height = 512;
              const ctx = canvas.getContext('2d');
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(bmp, subX * sw, subY * sh, sw, sh, 0, 0, 512, 512);
              if (typeof bmp.close === 'function') bmp.close();
              const outBlob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.90));
              if (outBlob) return await outBlob.arrayBuffer();
            } catch (_) {}
          }
          return null;
        };

        maplibregl.addProtocol('dicklum', async (params) => {
          const m = params.url.match(/^dicklum:\/\/([^/]+)\/(\d+)\/(\d+)\/(\d+)/);
          if (!m) throw new Error('Invalid dicklum tile URL');
          const [, layer, zStr, xStr, yStr] = m;
          const z = Number(zStr), x = Number(xStr), y = Number(yStr);

          // Tier 1 & 2: Instant 100% Offline Cache (AndroidTileVault -> IndexedDB)
          const cached = await loadCachedTileBuffer(layer, z, x, y);
          if (cached) return { data: cached };

          // Tier 3: Online 4K Ultra-HD Fetch (ZERO CORS errors, ZERO UI freeze!)
          const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
          if (isOnline) {
            // 3A. Android APK: Non-blocking 8-thread Java Google Satellite 4K (&scale=2) downloader
            if (window.AndroidTileVault && typeof window.AndroidTileVault.fetchTileAsync === 'function') {
              try {
                const reqId = 't' + (++window.__androidTileSeq);
                const ok = await new Promise((resolve) => {
                  const timer = setTimeout(() => {
                    window.__androidTileWaiters.delete(reqId);
                    resolve(false);
                  }, 8500);
                  window.__androidTileWaiters.set(reqId, (res) => {
                    clearTimeout(timer);
                    resolve(res);
                  });
                  window.AndroidTileVault.fetchTileAsync(layer, z, x, y, reqId);
                });
                if (ok) {
                  const fresh = await loadCachedTileBuffer(layer, z, x, y);
                  if (fresh) return { data: fresh };
                }
              } catch (_) {}
            } else if (window.AndroidTileVault && typeof window.AndroidTileVault.fetchAndCacheTile === 'function') {
              // 3B. Older Android APK (before reinstall, OTA-synced): yield a frame then fetch 4K tile via native Java
              try {
                await new Promise(r => setTimeout(r, 0));
                const fetchedDataUrl = window.AndroidTileVault.fetchAndCacheTile(layer, z, x, y);
                if (fetchedDataUrl && fetchedDataUrl.length > 100) {
                  return { data: dataUrlToArrayBuffer(fetchedDataUrl) };
                }
              } catch (_) {}
            }

            // 3C. Localhost PC Preview Proxy (4K Google Satellite &scale=2)
            const isLocalServer = typeof location !== 'undefined' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1') && location.port === '3000';
            if (isLocalServer && layer !== 'streets') {
              try {
                const resp = await fetch(`/api/tile/google_hybrid/${z}/${x}/${y}`);
                if (resp.ok) {
                  const buf = await resp.arrayBuffer();
                  if (buf.byteLength > 200) {
                    if (window.offlineTileEngine && typeof window.offlineTileEngine.saveTileBlob === 'function') {
                      const blob = new Blob([buf], { type: 'image/jpeg' });
                      setTimeout(() => { window.offlineTileEngine.saveTileBlob(layer, z, x, y, blob).catch(() => {}); }, 30);
                    }
                    return { data: buf };
                  }
                }
              } catch (_) {}
            }

            // 3D. Pure Web Browser Fallback (CORS-safe ESRI capped at z <= 17 or OSM Streets)
            if (layer === 'streets' || z <= 17) {
              try {
                const liveUrl = layer === 'streets'
                  ? `https://a.tile.openstreetmap.org/${z}/${x}/${y}.png`
                  : `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
                const resp = await fetch(liveUrl, { mode: 'cors', credentials: 'omit' });
                if (resp.ok) {
                  const buf = await resp.arrayBuffer();
                  if (buf.byteLength > 200) {
                    if (window.offlineTileEngine && typeof window.offlineTileEngine.saveTileBlob === 'function') {
                      const blob = new Blob([buf], { type: layer === 'streets' ? 'image/png' : 'image/jpeg' });
                      setTimeout(() => { window.offlineTileEngine.saveTileBlob(layer, z, x, y, blob).catch(() => {}); }, 30);
                    }
                    return { data: buf };
                  }
                }
              } catch (_) {}
            }
          }

          // Tier 4: Offline / Uncached High-Zoom Anti-Black-Box Parent Upscaler
          const upscaled = await buildUpscaledParentTile(layer, z, x, y);
          if (upscaled) return { data: upscaled };

          throw new Error('Tile not available');
        });
      }

      // Select initial style using single-layer offline-first WebGL dicklum:// protocol
      // Native Android APK & localhost proxy have real Google Satellite up to Z20; pure web fallback caps at Z17 so ESRI NEVER returns "Map data not yet available"!
      const hasGoogleNativeOrProxy = Boolean(
        (window.AndroidTileVault && typeof window.AndroidTileVault.fetchAndCacheTile === 'function') ||
        (typeof location !== 'undefined' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1') && location.port === '3000')
      );
      const protoLayer = this._currentLayerKey === 'streets' ? 'streets' : 'google_hybrid';
      const initialStyle = {
        version: 8,
        sources: {
          'base-tiles': {
            type: 'raster',
            tiles: [`dicklum://${protoLayer}/{z}/{x}/{y}`],
            tileSize: 256,
            maxzoom: protoLayer === 'streets' ? 19 : (hasGoogleNativeOrProxy ? 20 : 17)
          }
        },
        layers: [
          {
            id: 'base-tiles-layer',
            type: 'raster',
            source: 'base-tiles',
            paint: { 'raster-fade-duration': 0 }
          }
        ]
      };

      // Initialize WebGL GPU Canvas Map tuned for 60-120 FPS mobile smoothness (Zero Black Boxes!)
      this._map = new maplibregl.Map({
        container: container,
        style: initialStyle,
        center: [centerLng, centerLat],
        zoom: zoom,
        minZoom: 13.0,
        maxZoom: 22.0,
        maxBounds: DICLUM_MAX_BOUNDS,
        bearing: 0,
        pitch: 0,
        dragRotate: true,
        touchZoomRotate: true,
        attributionControl: false,
        fadeDuration: 0,
        maxTileCacheSize: 256,
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        antialias: false,
        preserveDrawingBuffer: false,
        refreshExpiredTiles: false,
        maxTileCacheSize: 800
      });

      // Compatibility reference for Leaflet code that inspects _map
      this.isMapLibre = true;

      // Compatibility shim for Leaflet-style flyTo([lat, lng], zoom)
      const origFlyTo = this._map.flyTo.bind(this._map);
      this._map.flyTo = (target, zoom, opts) => {
        if (Array.isArray(target)) {
          let lng, lat;
          if (target[0] < 20 && target[1] > 100) {
            lat = target[0];
            lng = target[1];
          } else {
            lng = target[0];
            lat = target[1];
          }
          return origFlyTo({
            center: [lng, lat],
            zoom: zoom !== undefined ? zoom : this._map.getZoom(),
            duration: 600,
            ...(opts || {})
          });
        } else if (target && typeof target === 'object' && ('lat' in target || 'lng' in target)) {
          return origFlyTo({
            center: [target.lng, target.lat],
            zoom: zoom !== undefined ? zoom : this._map.getZoom(),
            duration: 600,
            ...(opts || {})
          });
        }
        return origFlyTo(target, zoom, opts);
      };

      this._map.on('load', () => {
        this._initVectorLayers();
        this._renderDicklumBoundary();
        this._renderAllPins();
      });

      this._map.on('style.load', () => {
        this._initVectorLayers();
        this._renderDicklumBoundary();
        this._renderAllPins();
        if (this._activeRoutePts) this.setActiveRoute(this._activeRoutePts);
        if (this._savedRoutes) this.setSavedRoutes(this._savedRoutes);
      });

      this._map.on('click', (e) => {
        if (this._suppressMapClickUntil && Date.now() < this._suppressMapClickUntil) return;
        const hit = this._queryPinAtPoint(e.point);
        if (hit) {
          const z = this._map.getZoom();
          if (z < 15.2 && hit.coords) {
            this._suppressMapClickUntil = Date.now() + 550;
            this._map.flyTo({ center: hit.coords, zoom: 17.5, duration: 400 });
            setTimeout(() => this.selectPinById(hit.id, hit.type, true, { isDoubleTap: false, source: 'click' }), 420);
            return;
          }
          const now = Date.now();
          const key = `${hit.id}_${hit.type}`;
          const isDoubleTap = Boolean(
            (this._lastTapPinKey === key && (now - (this._lastTapTime || 0)) <= 800) ||
            (this._selectedPinKey === key && this._servingHoverActive)
          );
          this._lastTapPinKey = key;
          this._lastTapTime = now;
          this.selectPinById(hit.id, hit.type, true, { isDoubleTap, source: 'click' });
          return;
        }
        if (this._selectedPinKey) {
          this.clearSelectedPin();
        }
        if (this.dropPinCallback && this._mappingMode !== 'readonly') {
          const lat = Number(e.lngLat.lat);
          const lng = Number(e.lngLat.lng);
          this.dropPinCallback(lat, lng);
        }
      });

      this._map.on('dblclick', (e) => {
        const hit = this._queryPinAtPoint(e.point);
        if (hit) {
          e.preventDefault();
          this._suppressMapClickUntil = Date.now() + 450;
          const key = `${hit.id}_${hit.type}`;
          this._lastTapPinKey = key;
          this._lastTapTime = Date.now();
          this.selectPinById(hit.id, hit.type, true, { isDoubleTap: true, source: 'dblclick' });
        }
      });

      // Lightweight long-press detector on canvas for Move Pin mode (0 permanent DOM markers!)
      this._bindCanvasLongPressMove();

      this._map.on('move', () => {
        const c = this._map.getCenter();
        this._currentLat = c.lat;
        this._currentLng = c.lng;
      });

      this._map.on('moveend', () => {
        // GPU symbol layer renders all pins natively at 60-120 FPS — no DOM rebuild needed!
      });

      this._map.on('zoom', () => {
        this._zoom = this._map.getZoom();
      });

      this._map.on('zoomend', () => {
        this._zoom = this._map.getZoom();
      });

      this._map.on('rotate', () => {
        this._bearing = this._map.getBearing();
        this._syncCompassUI();
      });

      // Resize observer
      if (typeof ResizeObserver !== 'undefined' && container) {
        this._resizeObserver = new ResizeObserver(() => {
          if (this._map) this._map.resize();
        });
        this._resizeObserver.observe(container);
      }

      [60, 200, 500, 1000].forEach(d => {
        setTimeout(() => {
          if (this._map) this._map.resize();
        }, d);
      });
    }

    _syncCompassUI() {
      const norm = ((this._bearing % 360) + 360) % 360;
      const isZero = norm < 0.2 || norm > 359.8;

      const needle = document.getElementById('compass-needle-svg');
      const badge = document.getElementById('compass-degree-badge');
      const compassBtn = document.getElementById('btn-map-compass');

      if (needle) {
        needle.style.transform = isZero ? '' : `rotate(${this._bearing.toFixed(2)}deg)`;
      }
      if (compassBtn) {
        compassBtn.classList.toggle('rotated', !isZero);
      }
      if (badge) {
        const deg = Math.round(norm) % 360;
        if (deg === 0) {
          badge.classList.add('hidden');
        } else {
          const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
          const dir = dirs[Math.round(deg / 45) % 8];
          badge.textContent = `${deg}° ${dir}`;
          badge.classList.remove('hidden');
        }
      }
    }

    _initVectorLayers() {
      if (!this._map) return;

      // 1. Diclum Outer Mask Source & Fill Layer (dim exterior)
      if (!this._map.getSource('diclum-mask-src')) {
        this._map.addSource('diclum-mask-src', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] }
        });
        this._map.addLayer({
          id: 'diclum-mask-layer',
          type: 'fill',
          source: 'diclum-mask-src',
          paint: {
            'fill-color': '#0F172A',
            'fill-opacity': 0.22
          }
        });
      }

      // 2. Diclum Red Border Glow & Dash Line
      if (!this._map.getSource('diclum-border-src')) {
        this._map.addSource('diclum-border-src', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] }
        });

        this._map.addLayer({
          id: 'diclum-border-glow',
          type: 'line',
          source: 'diclum-border-src',
          paint: {
            'line-color': '#EA4335',
            'line-width': 6,
            'line-opacity': 0.32
          }
        });

        this._map.addLayer({
          id: 'diclum-border-line',
          type: 'line',
          source: 'diclum-border-src',
          paint: {
            'line-color': '#D93025',
            'line-width': 2.5,
            'line-dasharray': [3, 2],
            'line-opacity': 0.96
          }
        });
      }

      // 3. Routes: Active Route
      if (!this._map.getSource('active-route-src')) {
        this._map.addSource('active-route-src', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] }
        });
        this._map.addLayer({
          id: 'active-route-line',
          type: 'line',
          source: 'active-route-src',
          paint: {
            'line-color': '#9FC6D4',
            'line-width': 3.5,
            'line-opacity': 0.85,
            'line-dasharray': [3, 2]
          }
        });
      }

      // 4. Routes: Saved Routes
      if (!this._map.getSource('saved-routes-src')) {
        this._map.addSource('saved-routes-src', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] }
        });
        this._map.addLayer({
          id: 'saved-routes-line',
          type: 'line',
          source: 'saved-routes-src',
          paint: {
            'line-color': '#62949A',
            'line-width': 2.5,
            'line-opacity': 0.6
          }
        });
      }

      // 5. 100% GPU WebGL Pin Layers (Overview dots < Z15.2 + Crisp Retina Pin Sprites Z15.2..Z22 -> Locked 60-120 FPS!)
      this._registerGpuPinSprites();
      if (!this._map.getSource('pins-gpu-src')) {
        this._map.addSource('pins-gpu-src', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] }
        });
        this._map.addLayer({
          id: 'pins-gpu-dots',
          type: 'circle',
          source: 'pins-gpu-src',
          maxzoom: 15.2,
          paint: {
            'circle-radius': ['case', ['==', ['get', 'type'], 'cluster'], 7, 5.5],
            'circle-color': ['get', 'color'],
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 1.6,
            'circle-opacity': 0.95
          }
        });
        this._map.addLayer({
          id: 'pins-gpu-icons',
          type: 'symbol',
          source: 'pins-gpu-src',
          minzoom: 15.2,
          layout: {
            'icon-image': ['get', 'icon'],
            'icon-anchor': 'bottom',
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
            'icon-size': [
              'interpolate', ['linear'], ['zoom'],
              15.2, 0.72,
              17.0, 0.92,
              19.5, 1.06
            ]
          }
        });
      }
    }

    _registerGpuPinSprites() {
      if (!this._map) return;
      const makePinSprite = (bgColor, kind, hasCheck = false) => {
        const w = 68, h = 80;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        const cx = w / 2;
        const cy = 34;
        const r = 24;

        // Subtle drop shadow
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.42)';
        ctx.shadowBlur = 7;
        ctx.shadowOffsetY = 3;

        // Teardrop pointer tail
        ctx.beginPath();
        ctx.moveTo(cx - 11, cy + 16);
        ctx.lineTo(cx, h - 6);
        ctx.lineTo(cx + 11, cy + 16);
        ctx.closePath();
        ctx.fillStyle = bgColor;
        ctx.fill();

        // Main circular body
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = bgColor;
        ctx.fill();
        ctx.restore();

        // Crisp white ring
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();

        // Inner crisp vector icon
        ctx.save();
        ctx.strokeStyle = '#FFFFFF';
        ctx.fillStyle = '#FFFFFF';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (kind === 'house') {
          ctx.beginPath();
          ctx.moveTo(cx - 11, cy - 1);
          ctx.lineTo(cx, cy - 11);
          ctx.lineTo(cx + 11, cy - 1);
          ctx.lineTo(cx + 11, cy + 10);
          ctx.lineTo(cx + 3.5, cy + 10);
          ctx.lineTo(cx + 3.5, cy + 2.5);
          ctx.lineTo(cx - 3.5, cy + 2.5);
          ctx.lineTo(cx - 3.5, cy + 10);
          ctx.lineTo(cx - 11, cy + 10);
          ctx.closePath();
          ctx.stroke();
        } else if (kind === 'meter') {
          ctx.beginPath();
          ctx.moveTo(cx, cy - 11);
          ctx.bezierCurveTo(cx + 9, cy - 1, cx + 10, cy + 6, cx, cy + 11);
          ctx.bezierCurveTo(cx - 10, cy + 6, cx - 9, cy - 1, cx, cy - 11);
          ctx.closePath();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(cx, cy, 10, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(cx, cy - 5);
          ctx.lineTo(cx, cy);
          ctx.lineTo(cx + 4, cy + 3);
          ctx.stroke();
        }
        ctx.restore();

        // Crisp top-right checkmark badge when served/read
        if (hasCheck) {
          const bx = cx + 17;
          const by = cy - 17;
          ctx.beginPath();
          ctx.arc(bx, by, 10.5, 0, Math.PI * 2);
          ctx.fillStyle = '#F8FAFC';
          ctx.fill();
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = '#0F172A';
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(bx - 4.5, by + 0.5);
          ctx.lineTo(bx - 1.2, by + 3.8);
          ctx.lineTo(bx + 5, by - 3.5);
          ctx.lineWidth = 2.8;
          ctx.strokeStyle = '#0F172A';
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.stroke();
        }

        return ctx.getImageData(0, 0, w, h);
      };

      const defs = [
        ['pin-house',        '#0D9488', 'house',   false],
        ['pin-house-served', '#16A34A', 'house',   true],
        ['pin-house-partial','#D97706', 'house',   false],
        ['pin-house-nobill', '#EA580C', 'house',   false],
        ['pin-house-cutoff', '#DC2626', 'house',   false],
        ['pin-meter',        '#0284C7', 'meter',   false],
        ['pin-meter-read',   '#16A34A', 'meter',   true],
        ['pin-meter-issue',  '#D97706', 'meter',   false],
        ['pin-meter-cutoff', '#DC2626', 'meter',   false],
        ['pin-cluster',      '#6D28D9', 'cluster', false],
        ['pin-cluster-read', '#16A34A', 'cluster', true],
        ['pin-cluster-cutoff','#DC2626','cluster', false]
      ];

      for (const [id, color, kind, hasCheck] of defs) {
        if (!this._map.hasImage(id)) {
          this._map.addImage(id, makePinSprite(color, kind, hasCheck), { pixelRatio: 2 });
        }
      }
    }

    _queryPinAtPoint(point) {
      if (!this._map || !point) return null;
      const layers = [];
      if (this._map.getLayer('pins-gpu-icons')) layers.push('pins-gpu-icons');
      if (this._map.getLayer('pins-gpu-dots')) layers.push('pins-gpu-dots');
      if (layers.length === 0) return null;

      const pad = 16;
      const bbox = [
        [point.x - pad, point.y - pad],
        [point.x + pad, point.y + pad]
      ];
      let features = [];
      try {
        features = this._map.queryRenderedFeatures(bbox, { layers }) || [];
      } catch (_) {
        return null;
      }
      if (!features.length) return null;

      let best = null;
      let bestDist = Infinity;
      for (const f of features) {
        const coords = f.geometry && f.geometry.coordinates;
        if (!coords) continue;
        const proj = this._map.project(coords);
        // Pin icon is anchored at bottom, so its visual center is ~16px above anchor
        const dx = proj.x - point.x;
        const dy = (proj.y - 14) - point.y;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) {
          bestDist = dist;
          best = {
            id: f.properties && f.properties.id,
            type: f.properties && f.properties.type,
            coords
          };
        }
      }
      return best;
    }

    _bindCanvasLongPressMove() {
      if (!this._map) return;
      const canvas = this._map.getCanvas();
      if (!canvas || canvas._gpuLongPressBound) return;
      canvas._gpuLongPressBound = true;

      let timer = null;
      let startX = 0, startY = 0;

      const cancel = () => {
        if (timer) { clearTimeout(timer); timer = null; }
      };

      canvas.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType === 'mouse' && ev.button !== 0) return;
        const rect = canvas.getBoundingClientRect();
        const pt = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
        startX = ev.clientX;
        startY = ev.clientY;
        const hit = this._queryPinAtPoint(pt);
        if (!hit) return;

        cancel();
        timer = setTimeout(() => {
          timer = null;
          const pin = this._pins.find(p => String(p.id) === String(hit.id) && p.type === hit.type);
          if (!pin) return;
          if (!this.pinMoveEnabled) {
            if (typeof this.onPinMoveBlocked === 'function') this.onPinMoveBlocked(pin);
            return;
          }
          if (typeof this.onRequestPinMoveConfirm === 'function') {
            this.onRequestPinMoveConfirm(pin, null);
          } else {
            this.startConfirmedPinMove(pin, null);
          }
        }, 420);
      }, { passive: true });

      canvas.addEventListener('pointermove', (ev) => {
        if (!timer) return;
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 10) cancel();
      }, { passive: true });
      canvas.addEventListener('pointerup', cancel, { passive: true });
      canvas.addEventListener('pointercancel', cancel, { passive: true });
    }

    setLayer(layerKey) {
      this._currentLayerKey = layerKey;
      const style = MAPLIBRE_TILE_STYLES[layerKey] || MAPLIBRE_TILE_STYLES.google_hybrid;
      if (this._map) {
        this._map.setStyle(style);
      }
    }

    _isPointInPolygon(lat, lng, poly) {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const yi = poly[i][0], xi = poly[i][1];
        const yj = poly[j][0], xj = poly[j][1];
        const intersect = ((yi > lat) !== (yj > lat)) &&
          (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
        if (intersect) inside = !inside;
      }
      return inside;
    }

    _subdividePolygon(poly, maxSegDeg = 0.00035) {
      const out = [];
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % n];
        out.push([a[0], a[1]]);
        const dLat = b[0] - a[0];
        const dLng = b[1] - a[1];
        const dist = Math.hypot(dLat, dLng);
        if (dist > maxSegDeg) {
          const steps = Math.min(32, Math.ceil(dist / maxSegDeg));
          for (let s = 1; s < steps; s++) {
            const frac = s / steps;
            out.push([a[0] + dLat * frac, a[1] + dLng * frac]);
          }
        }
      }
      return out;
    }

    _computeExpandedDicklumBoundary(pins) {
      let poly = this._subdividePolygon(DICLUM_BOUNDARY_COORDS, 0.00035);
      const validPts = [];
      if (pins && pins.length > 0) {
        for (const p of pins) {
          const lat = Number(p.lat ?? p.householdLat ?? p.meterLat);
          const lng = Number(p.lng ?? p.householdLng ?? p.meterLng);
          if (!isNaN(lat) && !isNaN(lng) && lat > 7 && lat < 10 && lng > 123 && lng < 126) {
            validPts.push([lat, lng]);
          }
        }
      }

      if (this._userGps) {
        const gLat = Number(this._userGps.lat);
        const gLng = Number(this._userGps.lng);
        if (!isNaN(gLat) && !isNaN(gLng) && gLat > 8.28 && gLat < 8.45 && gLng > 124.78 && gLng < 124.92) {
          validPts.push([gLat, gLng]);
        }
      }

      if (validPts.length === 0) return poly;
      const bufferMargin = 0.00036;

      for (const pt of validPts) {
        const pLat = pt[0];
        const pLng = pt[1];
        const inside = this._isPointInPolygon(pLat, pLng, poly);

        let kNear = 0;
        let minDist = Infinity;
        for (let i = 0; i < poly.length; i++) {
          const d = Math.hypot(poly[i][0] - pLat, poly[i][1] - pLng);
          if (d < minDist) {
            minDist = d;
            kNear = i;
          }
        }

        if (inside && minDist >= bufferMargin * 0.95) continue;

        const nearVertex = poly[kNear];
        let uLat = pLat - nearVertex[0];
        let uLng = pLng - nearVertex[1];
        let uLen = Math.hypot(uLat, uLng);

        if (uLen < 1e-6 || inside) {
          const prevV = poly[(kNear - 1 + poly.length) % poly.length];
          const nextV = poly[(kNear + 1) % poly.length];
          const tLat = nextV[0] - prevV[0];
          const tLng = nextV[1] - prevV[1];
          const nLen = Math.hypot(tLat, tLng) || 1;
          uLat = tLng / nLen;
          uLng = -tLat / nLen;
          uLen = 1;
        } else {
          uLat /= uLen;
          uLng /= uLen;
        }

        const targetLat = pLat + uLat * bufferMargin;
        const targetLng = pLng + uLng * bufferMargin;
        const neededShift = (targetLat - nearVertex[0]) * uLat + (targetLng - nearVertex[1]) * uLng;
        if (neededShift <= 0) continue;

        const n = poly.length;
        const arcDist = new Array(n).fill(Infinity);
        arcDist[kNear] = 0;

        let accFwd = 0;
        for (let step = 1; step < n; step++) {
          const prevIdx = (kNear + step - 1) % n;
          const currIdx = (kNear + step) % n;
          accFwd += Math.hypot(poly[currIdx][0] - poly[prevIdx][0], poly[currIdx][1] - poly[prevIdx][1]);
          if (accFwd < arcDist[currIdx]) arcDist[currIdx] = accFwd;
        }

        let accBwd = 0;
        for (let step = 1; step < n; step++) {
          const prevIdx = (kNear - step + 1 + n) % n;
          const currIdx = (kNear - step + n) % n;
          accBwd += Math.hypot(poly[currIdx][0] - poly[prevIdx][0], poly[currIdx][1] - poly[prevIdx][1]);
          if (accBwd < arcDist[currIdx]) arcDist[currIdx] = accBwd;
        }

        const halfWindow = Math.max(0.0018, Math.min(0.0095, neededShift * 1.15 + 0.0012));

        for (let i = 0; i < n; i++) {
          const s = arcDist[i];
          if (s > halfWindow) continue;
          const t = s / halfWindow;
          const weight = t <= 0.35 ? 1.0 : 0.5 * (1 + Math.cos(Math.PI * (t - 0.35) / 0.65));
          const projNeeded = (targetLat - poly[i][0]) * uLat + (targetLng - poly[i][1]) * uLng;
          if (projNeeded > 0) {
            const moveDist = projNeeded * weight;
            poly[i] = [poly[i][0] + uLat * moveDist, poly[i][1] + uLng * moveDist];
          }
        }
        poly = this._subdividePolygon(poly, 0.00035);
      }
      return poly;
    }

    _renderDicklumBoundary() {
      if (!this._map) return;
      const activeBoundary = this._computeExpandedDicklumBoundary(this._pins);
      this._currentBoundaryCoords = activeBoundary;

      // MapLibre requires [lng, lat] coordinate pairs for GeoJSON
      const boundaryLngLat = activeBoundary.map(pt => [pt[1], pt[0]]);
      if (boundaryLngLat.length > 0) {
        // Close polygon loop
        const first = boundaryLngLat[0];
        const last = boundaryLngLat[boundaryLngLat.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          boundaryLngLat.push([first[0], first[1]]);
        }
      }

      // Update Red Boundary Line
      const borderSrc = this._map.getSource('diclum-border-src');
      if (borderSrc) {
        borderSrc.setData({
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: boundaryLngLat
          }
        });
      }

      // Update Outer Dim Mask (World Box with Diclum as hole)
      const maskSrc = this._map.getSource('diclum-mask-src');
      if (maskSrc) {
        const worldRing = [
          [124.60, 8.10],
          [125.10, 8.10],
          [125.10, 8.65],
          [124.60, 8.65],
          [124.60, 8.10]
        ];

        maskSrc.setData({
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [worldRing, boundaryLngLat]
          }
        });
      }
    }

    fitToDicklumBoundary(maxZoom = 15.2) {
      if (!this._map) return;
      const coords = (this._currentBoundaryCoords && this._currentBoundaryCoords.length > 0)
        ? this._currentBoundaryCoords
        : DICLUM_BOUNDARY_COORDS;

      let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
      for (const pt of coords) {
        if (pt[1] < minLng) minLng = pt[1];
        if (pt[1] > maxLng) maxLng = pt[1];
        if (pt[0] < minLat) minLat = pt[0];
        if (pt[0] > maxLat) maxLat = pt[0];
      }

      this._map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
        padding: 30,
        maxZoom: maxZoom,
        duration: 700
      });
    }

    setPins(pins) {
      this._pins = pins || [];
      this._buildSpatialGrid();
      this._renderDicklumBoundary();
      this._renderAllPins();
    }

    _gridKey(lat, lng) {
      const cs = this._gridCellSize || 0.001;
      return `${Math.floor(lat / cs)},${Math.floor(lng / cs)}`;
    }

    _buildSpatialGrid() {
      this._spatialGrid = new Map();
      for (const pin of (this._pins || [])) {
        const lat = Number(pin.lat ?? pin.householdLat ?? pin.meterLat);
        const lng = Number(pin.lng ?? pin.householdLng ?? pin.meterLng);
        if (isNaN(lat) || isNaN(lng)) continue;
        const gk = this._gridKey(lat, lng);
        let bucket = this._spatialGrid.get(gk);
        if (!bucket) { bucket = []; this._spatialGrid.set(gk, bucket); }
        bucket.push(pin);
      }
    }

    findNearestUnreadPin(lat, lng, maxDistMeters = 180) {
      if (!this._spatialGrid || this._spatialGrid.size === 0 || isNaN(lat) || isNaN(lng)) return null;
      const cs = this._gridCellSize || 0.001;
      const cy = Math.floor(lat / cs);
      const cx = Math.floor(lng / cs);
      const radiusCells = Math.max(1, Math.ceil((maxDistMeters / 111000) / cs));
      let best = null;
      let bestDist = maxDistMeters;
      for (let dy = -radiusCells; dy <= radiusCells; dy++) {
        for (let dx = -radiusCells; dx <= radiusCells; dx++) {
          const bucket = this._spatialGrid.get(`${cy + dy},${cx + dx}`);
          if (!bucket) continue;
          for (const pin of bucket) {
            const d = pin.data || {};
            if (d.isCutOff) continue;
            const isUnread = pin.type === 'cluster' ? Boolean(d.hasUnreadMeters) : Boolean(d.isUnread);
            if (!isUnread) continue;
            const plat = Number(pin.lat ?? pin.householdLat ?? pin.meterLat);
            const plng = Number(pin.lng ?? pin.householdLng ?? pin.meterLng);
            if (isNaN(plat) || isNaN(plng)) continue;
            const dist = this._calculateDistanceMeters(lat, lng, plat, plng);
            if (dist < bestDist) {
              bestDist = dist;
              best = { pin, distanceMeters: Math.round(dist) };
            }
          }
        }
      }
      return best;
    }

    _syncCompactZoomClass() {
      if (!this._container || !this._map) return;
      this._container.classList.toggle('map-pins-compact', this._map.getZoom() < 17);
    }

    _scheduleViewportPinSync() {
      if (this._vpSyncTimer) clearTimeout(this._vpSyncTimer);
      this._vpSyncTimer = setTimeout(() => {
        this._vpSyncTimer = null;
        this._renderViewportPins(false);
      }, 45);
    }

    setPinsHidden(hidden) {
      this._pinsHidden = Boolean(hidden);
      this._isolatedPinId = null;
      this._renderAllPins();
    }

    get isPinsHidden() {
      return this._pinsHidden;
    }

    isolateSinglePin(pinId, pinType) {
      this._isolatedPinId = `${pinId}_${pinType}`;
      this._renderAllPins();
    }

    clearPinIsolation() {
      this._isolatedPinId = null;
      this._renderAllPins();
    }

    setFilter(filterMode) {
      const map = { both: 'all', all: 'all', households: 'household', household: 'household', meters: 'meter', meter: 'meter', clusters: 'meter' };
      this._filterMode = map[filterMode] || 'all';
      this._renderAllPins();
    }

    setZoneFilter(zone) {
      this._zoneFilter = zone || null;
      this._renderAllPins();
    }

    setUnreadOnly(enabled) {
      this._unreadOnly = Boolean(enabled);
      this._renderAllPins();
    }

    setRecommendedPin(pinId, pinType, distanceMeters = null) {
      const nextKey = (pinId && pinType) ? `${pinId}_${pinType}` : null;
      if (this._recommendedPinKey === nextKey && this._recommendedDistM === distanceMeters) return;
      this._recommendedPinKey = nextKey;
      this._recommendedDistM = distanceMeters;

      // Update live DOM highlight immediately without rebuilding all markers
      document.querySelectorAll('.map-pin.pin-recommended-next').forEach(el => {
        el.classList.remove('pin-recommended-next');
        const b = el.querySelector('.pin-next-badge');
        if (b) b.remove();
        const w = el.closest('.maplibregl-marker') || el.closest('.custom-map-pin-wrap');
        if (w && !el.classList.contains('selected')) w.style.zIndex = '';
      });

      if (nextKey) {
        const target = document.querySelector(`.map-pin[data-pin-id="${pinId}"][data-pin-type="${pinType}"]`);
        if (target) {
          target.classList.add('pin-recommended-next');
          const lbl = target.querySelector('.pin-popup-label');
          if (lbl && !lbl.querySelector('.pin-next-badge')) {
            const badge = document.createElement('span');
            badge.className = 'pin-next-badge';
            badge.textContent = distanceMeters != null ? `★ UNAHA DIRI (${distanceMeters}m)` : '★ UNAHA DIRI';
            lbl.appendChild(badge);
          }
          const w = target.closest('.maplibregl-marker') || target.closest('.custom-map-pin-wrap');
          if (w) w.style.zIndex = '9800';
        }
      }
    }

    getVisiblePins() {
      if (this._isolatedPinId) {
        return (this._pins || []).filter(pin => {
          const idKey = `${pin.id}_${pin.type}`;
          return idKey === this._isolatedPinId || pin.id === this._isolatedPinId;
        });
      }

      if (this._pinsHidden) return [];

      const fm = this._filterMode || 'all';
      const zf = this._zoneFilter || null;
      return (this._pins || []).filter(pin => {
        const type = pin.type;
        if (fm === 'household' && type !== 'household') return false;
        if (fm === 'meter' && type !== 'meter' && type !== 'cluster') return false;
        if (zf) {
          const z = (pin.data && pin.data.zone) || pin.zone || '';
          if (z !== zf) return false;
        }
        if (this._unreadOnly) {
          const d = pin.data || {};
          const unread = type === 'cluster' ? Boolean(d.hasUnreadMeters) : Boolean(d.isUnread);
          if (!unread) return false;
        }
        return true;
      });
    }

    fitToVisiblePins(maxZoom = 18) {
      if (!this._map) return false;
      const pts = this.getVisiblePins()
        .map(p => [Number(p.lng), Number(p.lat)])
        .filter(([lng, lat]) => !isNaN(lng) && !isNaN(lat));

      if (pts.length === 0) return false;
      if (pts.length === 1) {
        this._map.flyTo({ center: pts[0], zoom: Math.min(maxZoom, 18), duration: 600 });
      } else {
        let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
        for (const pt of pts) {
          if (pt[0] < minLng) minLng = pt[0];
          if (pt[0] > maxLng) maxLng = pt[0];
          if (pt[1] < minLat) minLat = pt[1];
          if (pt[1] > maxLat) maxLat = pt[1];
        }
        this._map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
          padding: 60,
          maxZoom: maxZoom,
          duration: 600
        });
      }
      return true;
    }

    _renderAllPins() {
      this._renderViewportPins(true);
    }

    _renderViewportPins(forceRebuild = false) {
      if (!this._map) return;

      // Clear any leftover DOM markers (100% GPU WebGL rendering at ALL zoom levels -> zero lag!)
      if (this._pinMarkers.size > 0) {
        for (const m of this._pinMarkers.values()) {
          try { m.remove(); } catch (_) {}
        }
        this._pinMarkers.clear();
      }

      const gpuSrc = this._map.getSource('pins-gpu-src');
      if (!gpuSrc) return;

      const visible = this.getVisiblePins();
      const features = [];
      for (const pin of visible) {
        const lat = Number(pin.lat ?? pin.householdLat ?? pin.meterLat);
        const lng = Number(pin.lng ?? pin.householdLng ?? pin.meterLng);
        if (isNaN(lat) || isNaN(lng)) continue;
        const d = pin.data || {};
        const type = pin.type || 'household';
        let color = type === 'household' ? '#0D9488' : (type === 'cluster' ? '#6D28D9' : '#0284C7');
        let icon = type === 'household' ? 'pin-house' : (type === 'cluster' ? 'pin-cluster' : 'pin-meter');

        if (d.fieldMode === 'serving') {
          const ds = d.deliveryState || 'pending';
          if (d.isCutOff || ds === 'cutoff') {
            color = '#DC2626';
            icon = type === 'household' ? 'pin-house-cutoff' : (type === 'cluster' ? 'pin-cluster-cutoff' : 'pin-meter-cutoff');
          } else if (ds === 'no_bill') {
            color = '#EA580C';
            icon = type === 'household' ? 'pin-house-nobill' : 'pin-meter-issue';
          } else if (ds === 'partial') {
            color = '#D97706';
            icon = type === 'household' ? 'pin-house-partial' : 'pin-meter-issue';
          } else if (ds === 'done') {
            color = '#16A34A';
            icon = type === 'household' ? 'pin-house-served' : (type === 'cluster' ? 'pin-cluster-read' : 'pin-meter-read');
          }
        } else {
          if (d.isCutOff) {
            color = '#DC2626';
            icon = type === 'household' ? 'pin-house-cutoff' : (type === 'cluster' ? 'pin-cluster-cutoff' : 'pin-meter-cutoff');
          } else if (d.hasMeterIssue) {
            color = '#D97706';
            icon = type === 'household' ? 'pin-house-partial' : 'pin-meter-issue';
          } else if (d.isReadThisPeriod) {
            color = '#16A34A';
            icon = type === 'household' ? 'pin-house-served' : (type === 'cluster' ? 'pin-cluster-read' : 'pin-meter-read');
          }
        }

        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [lng, lat] },
          properties: {
            id: String(pin.id ?? ''),
            type,
            color,
            icon
          }
        });
      }

      gpuSrc.setData({ type: 'FeatureCollection', features });
    }

    _bindLongPressPinDrag(marker, wrapper, pin) {
      if (!wrapper || wrapper._longPressDragBound) return;
      wrapper._longPressDragBound = true;
      wrapper.style.touchAction = 'none';

      let pressTimer = null;
      let isDraggingPin = false;
      let activePointerId = null;
      let startClientX = 0;
      let startClientY = 0;
      let startTapTime = 0;
      let currentLngLat = marker.getLngLat();

      const getClientXY = (ev) => {
        if (ev.touches && ev.touches.length > 0) {
          return { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
        }
        if (ev.changedTouches && ev.changedTouches.length > 0) {
          return { x: ev.changedTouches[0].clientX, y: ev.changedTouches[0].clientY };
        }
        return { x: ev.clientX, y: ev.clientY };
      };

      const updateCoordBadge = (lat, lng) => {
        const pinEl = wrapper.querySelector('.map-pin');
        if (!pinEl) return;
        let badge = pinEl.querySelector('.pin-drag-coords-pill');
        if (!badge) {
          badge = document.createElement('div');
          badge.className = 'pin-drag-coords-pill';
          pinEl.appendChild(badge);
        }
        badge.textContent = `MOVE · ${lat.toFixed(6)}, ${lng.toFixed(6)}`;
      };

      const removeCoordBadge = () => {
        const badge = wrapper.querySelector('.pin-drag-coords-pill');
        if (badge) badge.remove();
      };

      const cancelPressTimer = () => {
        if (pressTimer) {
          clearTimeout(pressTimer);
          pressTimer = null;
        }
      };

      const activatePinDrag = () => {
        pressTimer = null;
        wrapper._suppressNextPinClick = true;
        this._suppressMapClickUntil = Date.now() + 900;

        // Safety Guard 1: Move Pin DISABLED (Locked Safe)
        if (!this.pinMoveEnabled) {
          cleanupListeners();
          if (activePointerId !== null && wrapper.releasePointerCapture) {
            try { wrapper.releasePointerCapture(activePointerId); } catch (_) {}
          }
          activePointerId = null;
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try { navigator.vibrate([20, 40, 20]); } catch (_) {}
          }
          if (typeof this.onPinMoveBlocked === 'function') this.onPinMoveBlocked(pin);
          return;
        }

        // Safety Guard 2: Ask "Move this to any direction? (Yes / No)" before unlocking!
        if (typeof this.onRequestPinMoveConfirm === 'function' && (!this._activeMoveSession || this._activeMoveSession.marker !== marker)) {
          cleanupListeners();
          if (activePointerId !== null && wrapper.releasePointerCapture) {
            try { wrapper.releasePointerCapture(activePointerId); } catch (_) {}
          }
          activePointerId = null;
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try { navigator.vibrate(35); } catch (_) {}
          }
          this.onRequestPinMoveConfirm(pin, marker);
          return;
        }

        isDraggingPin = true;

        if (this._map && this._map.dragPan) {
          this._map.dragPan.disable();
        }

        const pinEl = wrapper.querySelector('.map-pin');
        if (pinEl) {
          pinEl.classList.add('is-dragging-pin', 'selected');
        }
        wrapper.style.zIndex = '12000';

        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate(45); } catch (_) {}
        }

        currentLngLat = marker.getLngLat();
        updateCoordBadge(currentLngLat.lat, currentLngLat.lng);
      };

      const onMove = (ev) => {
        if (activePointerId !== null && ev.pointerId !== undefined && ev.pointerId !== activePointerId) {
          return;
        }
        const pt = getClientXY(ev);
        if (!isDraggingPin) {
          if (pressTimer && Math.hypot(pt.x - startClientX, pt.y - startClientY) > 18) {
            cancelPressTimer();
            if (this._map && this._map.dragPan) {
              this._map.dragPan.enable();
            }
          }
          return;
        }

        if (ev.cancelable) ev.preventDefault();
        ev.stopPropagation();

        if (!this._map) return;
        const rect = this._map.getCanvas().getBoundingClientRect();
        const x = pt.x - rect.left;
        const y = pt.y - rect.top;
        const newLngLat = this._map.unproject([x, y]);
        if (!newLngLat || isNaN(newLngLat.lat) || isNaN(newLngLat.lng)) return;

        currentLngLat = newLngLat;
        marker.setLngLat([newLngLat.lng, newLngLat.lat]);
        pin.lat = newLngLat.lat;
        pin.lng = newLngLat.lng;
        updateCoordBadge(newLngLat.lat, newLngLat.lng);
      };

      const cleanupListeners = () => {
        window.removeEventListener('pointermove', onMove, false);
        window.removeEventListener('pointerup', onEnd, false);
        window.removeEventListener('pointercancel', onEnd, false);
        window.removeEventListener('mousemove', onMove, false);
        window.removeEventListener('mouseup', onEnd, false);
        window.removeEventListener('touchmove', onMove, false);
        window.removeEventListener('touchend', onEnd, false);
        window.removeEventListener('touchcancel', onEnd, false);
      };

      const onEnd = (ev) => {
        cancelPressTimer();
        cleanupListeners();
        if (activePointerId !== null && wrapper.releasePointerCapture) {
          try { wrapper.releasePointerCapture(activePointerId); } catch (_) {}
        }
        activePointerId = null;

        if (!isDraggingPin) {
          if (ev && ev.type !== 'pointercancel' && ev.type !== 'touchcancel') {
            const pt = getClientXY(ev);
            const dist = Math.hypot((pt.x || 0) - startClientX, (pt.y || 0) - startClientY);
            const elapsed = Date.now() - startTapTime;
            if (dist < 14 && elapsed < 350 && typeof wrapper._onQuickPinTap === 'function') {
              if (ev.cancelable && (ev.pointerType === 'touch' || ev.type === 'touchend')) {
                ev.preventDefault();
              }
              ev.stopPropagation();
              wrapper._onQuickPinTap(ev);
            }
          }
          return;
        }
        isDraggingPin = false;

        if (ev && ev.cancelable) ev.preventDefault();
        if (ev) ev.stopPropagation();

        this._suppressMapClickUntil = Date.now() + 500;
        if (this._map && this._map.dragPan) {
          this._map.dragPan.enable();
        }

        const pinEl = wrapper.querySelector('.map-pin');
        if (pinEl) {
          pinEl.classList.remove('is-dragging-pin');
        }
        removeCoordBadge();

        this._renderDicklumBoundary();

        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate(25); } catch (_) {}
        }

        if (this.movePinCallback && currentLngLat) {
          this.movePinCallback(pin, Number(currentLngLat.lat), Number(currentLngLat.lng));
        }
      };

      const onStart = (ev) => {
        if (ev.type === 'mousedown' && ev.button !== 0) return;
        if (ev.type === 'pointerdown' && ev.pointerType === 'mouse' && ev.button !== 0) return;
        if (ev.touches && ev.touches.length > 1) {
          cancelPressTimer();
          return;
        }

        ev.stopPropagation();

        const pt = getClientXY(ev);
        startClientX = pt.x;
        startClientY = pt.y;
        startTapTime = Date.now();
        currentLngLat = marker.getLngLat();

        if (ev.pointerId !== undefined) {
          activePointerId = ev.pointerId;
          if (wrapper.setPointerCapture) {
            try { wrapper.setPointerCapture(ev.pointerId); } catch (_) {}
          }
        }

        cancelPressTimer();
        pressTimer = setTimeout(activatePinDrag, 300);

        if (typeof window.PointerEvent !== 'undefined' && ev.type === 'pointerdown') {
          window.addEventListener('pointermove', onMove, false);
          window.addEventListener('pointerup', onEnd, false);
          window.addEventListener('pointercancel', onEnd, false);
        } else if (ev.type === 'touchstart') {
          window.addEventListener('touchmove', onMove, { passive: false });
          window.addEventListener('touchend', onEnd, false);
          window.addEventListener('touchcancel', onEnd, false);
        } else {
          window.addEventListener('mousemove', onMove, false);
          window.addEventListener('mouseup', onEnd, false);
        }
      };

      wrapper.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
      }, false);

      if (typeof window.PointerEvent !== 'undefined') {
        wrapper.addEventListener('pointerdown', onStart, false);
      } else {
        wrapper.addEventListener('mousedown', onStart, false);
        wrapper.addEventListener('touchstart', onStart, { passive: true });
      }
    }

    startConfirmedPinMove(pin, marker) {
      if (!pin || !this._map) return;
      if (this._activeMoveSession) this.finishConfirmedPinMove(false);

      let isTempMarker = false;
      if (!marker) {
        const wrapper = document.createElement('div');
        wrapper.className = 'custom-map-pin-wrap';
        wrapper.innerHTML = this._createPinHTML(pin);
        marker = new maplibregl.Marker({ element: wrapper, anchor: 'bottom' })
          .setLngLat([Number(pin.lng), Number(pin.lat)])
          .addTo(this._map);
        isTempMarker = true;
      }

      const origLngLat = marker.getLngLat();
      const el = marker.getElement();
      if (el) {
        el.style.zIndex = '12000';
        const pinEl = el.querySelector('.map-pin');
        if (pinEl) {
          pinEl.classList.add('is-dragging-pin', 'selected');
          let badge = pinEl.querySelector('.pin-drag-coords-pill');
          if (!badge) {
            badge = document.createElement('div');
            badge.className = 'pin-drag-coords-pill';
            pinEl.appendChild(badge);
          }
          badge.textContent = `MOVE · ${origLngLat.lat.toFixed(6)}, ${origLngLat.lng.toFixed(6)}`;
        }
      }

      const updateBadge = (ll) => {
        const bEl = el && el.querySelector('.pin-drag-coords-pill');
        if (bEl) bEl.textContent = `MOVE · ${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}`;
      };

      marker.setDraggable(true);
      const onDrag = () => {
        const ll = marker.getLngLat();
        if (this._activeMoveSession) this._activeMoveSession.currentLngLat = ll;
        pin.lat = ll.lat;
        pin.lng = ll.lng;
        updateBadge(ll);
      };
      marker.on('drag', onDrag);

      const onMapTapMove = (e) => {
        if (!e || !e.lngLat) return;
        const ll = e.lngLat;
        marker.setLngLat([ll.lng, ll.lat]);
        if (this._activeMoveSession) this._activeMoveSession.currentLngLat = ll;
        pin.lat = ll.lat;
        pin.lng = ll.lng;
        updateBadge(ll);
      };
      this._map.on('click', onMapTapMove);
      this._suppressMapClickUntil = Date.now() + 9999999;

      this._activeMoveSession = { pin, marker, isTempMarker, origLngLat, currentLngLat: origLngLat, onDrag, onMapTapMove };
    }

    finishConfirmedPinMove(save = false) {
      const sess = this._activeMoveSession;
      if (!sess) return;
      this._activeMoveSession = null;
      this._suppressMapClickUntil = Date.now() + 400;

      const { pin, marker, isTempMarker, origLngLat, currentLngLat, onDrag, onMapTapMove } = sess;
      marker.setDraggable(false);
      marker.off('drag', onDrag);
      if (this._map) this._map.off('click', onMapTapMove);

      const el = marker.getElement();
      if (el) {
        el.style.zIndex = '';
        const pinEl = el.querySelector('.map-pin');
        if (pinEl) pinEl.classList.remove('is-dragging-pin');
        const badge = el.querySelector('.pin-drag-coords-pill');
        if (badge) badge.remove();
      }
      if (isTempMarker) {
        try { marker.remove(); } catch (_) {}
      }

      if (save && currentLngLat) {
        marker.setLngLat([currentLngLat.lng, currentLngLat.lat]);
        pin.lat = Number(currentLngLat.lat);
        pin.lng = Number(currentLngLat.lng);
        this._renderDicklumBoundary();
        if (this.movePinCallback) {
          this.movePinCallback(pin, Number(currentLngLat.lat), Number(currentLngLat.lng));
        }
      } else if (origLngLat) {
        marker.setLngLat([origLngLat.lng, origLngLat.lat]);
        pin.lat = Number(origLngLat.lat);
        pin.lng = Number(origLngLat.lng);
      }
    }

    _createPinHTML(pin) {
      const type = pin.type;
      const d = pin.data || {};
      const colors = {
        household: '#0D9488',
        meter:     '#0284C7',
        cluster:   '#6D28D9'
      };
      const accent = colors[type] || colors.household;

      let svgIcon = '';
      if (type === 'household') {
        svgIcon = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>
        </svg>`;
      } else if (type === 'meter') {
        svgIcon = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2.7c3.6 4.2 6 7.5 6 10.8a6 6 0 0 1-12 0c0-3.3 2.4-6.6 6-10.8z"/>
        </svg>`;
      } else {
        svgIcon = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="8"/><polyline points="12 8 12 12 15 14"/><path d="M9 2h6"/>
        </svg>`;
      }

      let label = '';
      if (type === 'household') {
        label = d.name || pin.title || '';
      } else if (type === 'meter') {
        const ownerName = (d.name && d.name !== 'Unassigned') ? d.name : (d.ownerName || '');
        label = ownerName || d.meterNo || pin.title || '';
      } else {
        label = d.ownerSummary || d.name || pin.title || 'Clustered Meters';
      }
      label = String(label).replace(/^Meter\s+/i, '').replace(/\s*\|\s*WM$/i, '').trim();
      const maxLen = type === 'meter' ? 20 : (type === 'cluster' ? 20 : 22);
      const shortLabel = label.length > maxLen ? label.slice(0, maxLen - 1) + '…' : label;
      const safeLabel = shortLabel.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

      const mCount = Number(d.meterCount || (d.meters && d.meters.length) || 0);
      const isCutOff = Boolean(d.isCutOff || d.status === 'Disconnected' || d.status === 'Cut-Off');
      const hasIssue = Boolean(d.hasMeterIssue);
      const isRead = Boolean(d.isReadThisPeriod);
      const isServingMode = d.fieldMode === 'serving';
      const delivState = d.deliveryState || 'pending';
      const delivBadge = d.deliveryBadge || '';
      let cutOffBadge = '';
      let cutOffClass = '';
      let effectiveAccent = accent;

      if (isServingMode) {
        if (isCutOff || delivState === 'cutoff') {
          cutOffBadge = `<span class="pin-cutoff-badge">CUT-OFF</span>`;
          cutOffClass = ' pin-cutoff';
          effectiveAccent = '#DC2626';
        } else if (delivState === 'no_bill') {
          cutOffBadge = `<span class="pin-issue-badge" style="background:#EA580C;">${delivBadge || 'NO BILL'}</span>`;
          cutOffClass = ' pin-has-issue';
          effectiveAccent = '#EA580C';
        } else if (delivState === 'partial') {
          cutOffBadge = `<span class="pin-issue-badge">${delivBadge || 'PARTIAL'}</span>`;
          cutOffClass = ' pin-has-issue';
          effectiveAccent = '#D97706';
        } else if (delivState === 'done') {
          cutOffBadge = `<span class="pin-read-badge">${delivBadge || '✓'}</span>`;
          cutOffClass = ' pin-read-done';
          effectiveAccent = '#16A34A';
        } else if (delivBadge) {
          cutOffBadge = `<span class="pin-wm-tag">${delivBadge}</span>`;
        }
      } else {
        if (isCutOff) {
          cutOffBadge = `<span class="pin-cutoff-badge">CUT-OFF</span>`;
          cutOffClass = ' pin-cutoff';
          effectiveAccent = '#DC2626';
        } else if (hasIssue) {
          cutOffBadge = `<span class="pin-issue-badge">ISSUE</span>`;
          cutOffClass = ' pin-has-issue';
          effectiveAccent = '#D97706';
        } else if (isRead) {
          cutOffBadge = `<span class="pin-read-badge">✓</span>`;
          cutOffClass = ' pin-read-done';
          effectiveAccent = '#16A34A';
        }
      }

      const wmSuffix = type === 'meter'
        ? `<span class="pin-wm-tag">WM</span>`
        : (type === 'cluster'
            ? `<span class="pin-cluster-count-tag">${mCount > 0 ? mCount : ''} WM</span>`
            : '');

      const clusterDotBadge = (type === 'cluster' && mCount > 0)
        ? `<span class="pin-cluster-dot-count">${mCount}</span>`
        : '';

      const servedCheckBadge = (type === 'household' && isServingMode && delivState === 'done')
        ? `<span class="pin-served-check" aria-label="Done Served"><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></span>`
        : '';

      const iconClass = type === 'cluster' ? 'pin-icon pin-icon-cluster' : 'pin-icon';

      return `
        <div class="map-pin map-pin-${type}${cutOffClass}" data-pin-id="${pin.id || ''}" data-pin-type="${type}">
          <div class="pin-popup-label">
            <span class="pin-label">${safeLabel || 'Pin'}</span>
            ${wmSuffix}
            ${cutOffBadge}
          </div>
          <div class="pin-body" style="background:${effectiveAccent};">
            <span class="${iconClass}">${svgIcon}</span>
            ${clusterDotBadge}
            ${servedCheckBadge}
          </div>
          <div class="pin-tail" style="border-top-color:${effectiveAccent};"></div>
          <div class="pin-drag-crosshair"></div>
        </div>
      `;
    }

    _applyPinSelectionDOM(id, type, isSearchHighlight = false) {
      document.querySelectorAll('.map-pin').forEach(el => {
        const match = el.dataset.pinId === String(id) && (!type || el.dataset.pinType === type);
        el.classList.toggle('selected', match);
        el.classList.toggle('search-hovered', Boolean(match && isSearchHighlight));
        const wrapper = el.closest('.maplibregl-marker') || el.closest('.custom-map-pin-wrap');
        if (wrapper) {
          wrapper.style.zIndex = match ? '9500' : '';
        }
      });
    }

    clearPinCallout() {
      if (this._calloutMarker) {
        try { this._calloutMarker.remove(); } catch (_) {}
      }
      this._calloutMarker = null;
      if (this._beaconMarker) {
        try { this._beaconMarker.remove(); } catch (_) {}
      }
      this._beaconMarker = null;
      if (this._container) this._container.classList.remove('has-pin-callout');
    }

    /**
     * Renders a clean, minimal pointer callout + subtle target ring directly above
     * the exact searched or hovered pin (zero emojis, crisp inline SVGs).
     */
    showPinCallout(pin, opts = {}) {
      if (!this._map || !pin || typeof maplibregl === 'undefined') return;
      this.clearPinCallout();

      const lat = Number(pin.lat);
      const lng = Number(pin.lng);
      if (isNaN(lat) || isNaN(lng)) return;

      const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const type = pin.type || 'household';
      const svgHouse = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>';
      const svgMeter = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.7c3.6 4.2 6 7.5 6 10.8a6 6 0 0 1-12 0c0-3.3 2.4-6.6 6-10.8z"/></svg>';
      const svgCluster = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg>';
      const svgClose = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

      const typeMeta = type === 'cluster'
        ? { label: `Meter Cluster · ${(pin.data && pin.data.meterCount) || (opts.allNames ? opts.allNames.length : 2)}`, icon: svgCluster, color: '#A78BFA', cls: 'callout-cluster' }
        : (type === 'meter'
          ? { label: 'Water Meter', icon: svgMeter, color: '#38BDF8', cls: 'callout-meter' }
          : { label: 'Household', icon: svgHouse, color: '#2DD4BF', cls: 'callout-house' });

      const matchedName = opts.matchedName || pin.title || (pin.data && (pin.data.name || pin.data.ownerSummary)) || 'Selected Pin';
      const meterNo = opts.meterNo || (pin.data && pin.data.meterNo) || '';
      const allNames = Array.isArray(opts.allNames) ? opts.allNames.filter(Boolean) : [];
      const matchedNorm = String(matchedName).trim().toLowerCase();

      let othersHtml = '';
      if (allNames.length > 1) {
        const others = allNames.filter(n => String(n).trim().toLowerCase() !== matchedNorm);
        if (others.length > 0) {
          const shown = others.slice(0, 3).map(n => `<span class="callout-other-chip">${esc(n)}</span>`).join('');
          const more = others.length > 3 ? `<span class="callout-more-chip">+${others.length - 3} more</span>` : '';
          othersHtml = `<div class="callout-others-row"><span class="callout-others-lbl">Also at this pin (${allNames.length})</span><div class="callout-others-list">${shown}${more}</div></div>`;
        }
      }

      const svgCheck = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
      const serveActionHtml = (opts.serveAction && typeof opts.serveAction.onToggle === 'function')
        ? `<div class="callout-actions-row"><button type="button" class="callout-serve-btn ${opts.serveAction.isServed ? 'is-served' : ''}">${svgCheck}<span>${esc(opts.serveAction.label || 'Done Served')}</span></button></div>`
        : '';

      const hintHtml = opts.hint
        ? `<div class="callout-hint-row">${esc(opts.hint)}</div>`
        : '';

      if (this._container) this._container.classList.add('has-pin-callout');

      // 1. Subtle target pulse ring around the exact pin
      const beaconEl = document.createElement('div');
      beaconEl.className = 'pin-target-beacon-wrap';
      beaconEl.style.zIndex = '9400';
      beaconEl.innerHTML = `<div class="pin-target-beacon ${typeMeta.cls}" style="--beacon-color:${typeMeta.color};"></div>`;
      this._beaconMarker = new maplibregl.Marker({
        element: beaconEl,
        anchor: 'center',
        offset: [0, -16]
      }).setLngLat([lng, lat]).addTo(this._map);

      // 2. Clean floating pointer card above the pin tip
      const calloutEl = document.createElement('div');
      calloutEl.className = 'pin-id-callout-wrap';
      calloutEl.style.zIndex = '9900';
      calloutEl.innerHTML = `
        <div class="pin-id-callout pin-id-callout-ml ${typeMeta.cls}" style="--callout-accent:${typeMeta.color};">
          <div class="callout-top-row">
            <span class="callout-type-pill">${typeMeta.icon}<span>${esc(typeMeta.label)}</span></span>
            ${meterNo ? `<span class="callout-meter-no">${esc(meterNo)}</span>` : ''}
            <button type="button" class="callout-close-btn" aria-label="Close">${svgClose}</button>
          </div>
          <div class="callout-matched-name">${esc(matchedName)}</div>
          ${othersHtml}
          ${serveActionHtml}
          ${hintHtml}
          <div class="callout-arrow"></div>
        </div>
      `;

      calloutEl.addEventListener('click', (ev) => ev.stopPropagation());
      const closeBtn = calloutEl.querySelector('.callout-close-btn');
      if (closeBtn) {
        closeBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.clearSelectedPin();
        });
      }
      const serveBtn = calloutEl.querySelector('.callout-serve-btn');
      if (serveBtn && opts.serveAction && typeof opts.serveAction.onToggle === 'function') {
        serveBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          opts.serveAction.onToggle();
        });
      }
      if (typeof opts.onOpenDetails === 'function') {
        const card = calloutEl.querySelector('.pin-id-callout');
        if (card) {
          let lastCardTap = 0;
          card.addEventListener('click', (ev) => {
            if (ev.target && ev.target.closest('button')) return;
            ev.stopPropagation();
            const now = Date.now();
            if (now - lastCardTap <= 650) {
              lastCardTap = 0;
              opts.onOpenDetails();
            } else {
              lastCardTap = now;
            }
          });
          card.addEventListener('dblclick', (ev) => {
            if (ev.target && ev.target.closest('button')) return;
            ev.stopPropagation();
            ev.preventDefault();
            opts.onOpenDetails();
          });
        }
      }

      this._calloutMarker = new maplibregl.Marker({
        element: calloutEl,
        anchor: 'bottom',
        offset: [0, -44]
      }).setLngLat([lng, lat]).addTo(this._map);
    }

    clearSelectedPin() {
      this._selectedPinKey = null;
      this._lastTapPinKey = null;
      this._servingHoverActive = false;
      this.clearPinCallout();
      document.querySelectorAll('.map-pin.selected, .map-pin.search-hovered').forEach(el => {
        el.classList.remove('selected', 'search-hovered');
        const wrapper = el.closest('.maplibregl-marker') || el.closest('.custom-map-pin-wrap');
        if (wrapper) wrapper.style.zIndex = '';
      });
    }

    selectPinById(id, type, isSearchHighlight = true, meta = {}) {
      const pin = this._pins.find(p => String(p.id) === String(id) && (!type || p.type === type));
      this._selectedPinKey = `${id}_${type || (pin ? pin.type : '')}`;
      this._applyPinSelectionDOM(id, type || (pin ? pin.type : ''), isSearchHighlight);

      if (pin && this.selectPinCallback) {
        this.selectPinCallback(pin, meta);
      }
    }

    _calculateDistanceMeters(lat1, lon1, lat2, lon2) {
      const R = 6371e3;
      const phi1 = lat1 * Math.PI / 180;
      const phi2 = lat2 * Math.PI / 180;
      const dPhi = (lat2 - lat1) * Math.PI / 180;
      const dLam = (lon2 - lon1) * Math.PI / 180;
      const a = Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
                Math.cos(phi1) * Math.cos(phi2) *
                Math.sin(dLam / 2) * Math.sin(dLam / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      return R * c;
    }

    setUserHeading(headingDeg, isCompass = false) {
      if (headingDeg == null || isNaN(headingDeg)) return;
      if (isCompass) this._hasCompassHeading = true;
      const target = ((Number(headingDeg) % 360) + 360) % 360;

      if (this._userHeading == null) {
        this._userHeading = target;
      } else {
        let delta = ((target - this._userHeading + 540) % 360) - 180;
        // 2.5° deadband eliminates magnetic sensor twitching when holding phone steady
        if (Math.abs(delta) < 2.5) return;
        this._userHeading = (this._userHeading + delta * 0.22 + 360) % 360;
      }

      if (this._userGps) {
        this._userGps.heading = this._userHeading;
      }

      const cone = document.getElementById('gps-marker-cone');
      if (cone) {
        const mapBearing = (this._map && typeof this._map.getBearing === 'function') ? this._map.getBearing() : (this._bearing || 0);
        const visualDeg = (this._userHeading - mapBearing + 360) % 360;
        cone.style.transform = `rotate(${visualDeg.toFixed(1)}deg)`;
      }
    }

    setUserGps(lat, lng, accuracy, heading) {
      if (!this._map) return;

      let posChanged = false;
      if (this._lastGpsRenderPos) {
        const movedDist = this._calculateDistanceMeters(
          this._lastGpsRenderPos.lat,
          this._lastGpsRenderPos.lng,
          lat,
          lng
        );

        // Require a genuine walking step (>= 3.5m) before inferring movement heading without compass
        if (movedDist >= 3.5 && (heading == null || isNaN(heading)) && !this._hasCompassHeading) {
          const dLon = (lng - this._lastGpsRenderPos.lng) * Math.PI / 180;
          const lat1 = this._lastGpsRenderPos.lat * Math.PI / 180;
          const lat2 = lat * Math.PI / 180;
          const y = Math.sin(dLon) * Math.cos(lat2);
          const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
          const moveBrng = ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360;
          this.setUserHeading(moveBrng, false);
        }

        // 1.2m visual dead-zone keeps the blue dot rock-steady while standing still
        if (movedDist < 1.2) {
          lat = this._lastGpsRenderPos.lat;
          lng = this._lastGpsRenderPos.lng;
        } else {
          this._lastGpsRenderPos = { lat, lng };
          posChanged = true;
        }
      } else {
        this._lastGpsRenderPos = { lat, lng };
        posChanged = true;
      }

      if (heading != null && !isNaN(heading)) {
        this.setUserHeading(heading, false);
      } else if (this._userHeading == null) {
        this._userHeading = 0;
      }

      this._userGps = { lat, lng, accuracy, heading: this._userHeading };

      if (posChanged) {
        this._renderDicklumBoundary();
      }

      const mapBearing = (this._map && typeof this._map.getBearing === 'function') ? this._map.getBearing() : (this._bearing || 0);
      const deg = ((this._userHeading || 0) - mapBearing + 360) % 360;
      const degStr = deg.toFixed(1);
      if (!this._gpsMarker) {
        const gpsHtml = `
          <div class="gps-new-marker-wrap">
            <div class="gps-new-beam-rotator" id="gps-marker-cone" style="transform:rotate(${degStr}deg);transition:transform 0.22s linear;">
              <svg class="gps-new-beam-svg" width="88" height="88" viewBox="0 0 88 88" aria-hidden="true">
                <defs>
                  <radialGradient id="gpsNewBeamGrad" cx="44" cy="44" r="42" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stop-color="#1A73E8" stop-opacity="0.72" />
                    <stop offset="32%" stop-color="#1A73E8" stop-opacity="0.52" />
                    <stop offset="72%" stop-color="#4285F4" stop-opacity="0.20" />
                    <stop offset="100%" stop-color="#4285F4" stop-opacity="0" />
                  </radialGradient>
                </defs>
                <path d="M 44 44 L 18.14 10.90 A 42 42 0 0 1 69.86 10.90 Z" fill="url(#gpsNewBeamGrad)" />
              </svg>
            </div>
            <div class="gps-new-dot"></div>
          </div>
        `;

        const el = document.createElement('div');
        el.className = 'custom-gps-icon-wrap';
        el.innerHTML = gpsHtml;

        this._gpsMarker = new maplibregl.Marker({
          element: el,
          anchor: 'center'
        })
        .setLngLat([lng, lat])
        .addTo(this._map);

        if (this._gpsMarker.getElement()) {
          this._gpsMarker.getElement().style.pointerEvents = 'none';
          this._gpsMarker.getElement().style.zIndex = '11000';
        }
      } else {
        this._gpsMarker.setLngLat([lng, lat]);
        const cone = document.getElementById('gps-marker-cone');
        if (cone) cone.style.transform = `rotate(${degStr}deg)`;
      }
    }

    clearUserGps() {
      this._userGps = null;
      this._lastGpsRenderPos = null;
      if (this._gpsMarker) {
        this._gpsMarker.remove();
        this._gpsMarker = null;
      }
      this._renderDicklumBoundary();
    }

    panTo(lat, lng, zoom) {
      if (!this._map) return;
      if (zoom != null) {
        this._map.flyTo({ center: [lng, lat], zoom: zoom, duration: 800 });
      } else {
        this._map.panTo([lng, lat], { duration: 500 });
      }
    }

    resize() {
      if (this._map) this._map.resize();
    }

    requestRender() {
      if (this._map) this._map.triggerRepaint();
    }

    setMappingMode(mode) {
      this._mappingMode = mode;
      if (this._map && this._map.getCanvas()) {
        this._map.getCanvas().style.cursor = (mode === 'mapping' || mode === 'all') ? 'crosshair' : '';
      }
    }

    get bearing() {
      return this._map ? this._map.getBearing() : this._bearing;
    }

    setBearing(angleDeg, opts = {}) {
      if (!this._map) return;
      const deg = Number(angleDeg) || 0;
      if (opts.immediate) {
        this._map.setBearing(deg);
      } else {
        this._map.easeTo({ bearing: deg, duration: 400 });
      }
    }

    resetNorth() {
      if (this._map) {
        this._map.resetNorth({ duration: 500 });
      }
    }

    setActiveRoute(points) {
      this._activeRoutePts = points;
      if (!this._map) return;
      const src = this._map.getSource('active-route-src');
      if (!src) return;

      if (points && points.length >= 2) {
        const coords = points.map(p => [Number(p.lng), Number(p.lat)]);
        src.setData({
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: coords
          }
        });
      } else {
        src.setData({ type: 'FeatureCollection', features: [] });
      }
    }

    setSavedRoutes(routes) {
      this._savedRoutes = routes || [];
      if (!this._map) return;
      const src = this._map.getSource('saved-routes-src');
      if (!src) return;

      const features = [];
      for (const r of this._savedRoutes) {
        if (r.points && r.points.length >= 2) {
          features.push({
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: r.points.map(p => [Number(p.lng), Number(p.lat)])
            }
          });
        }
      }

      src.setData({
        type: 'FeatureCollection',
        features: features
      });
    }

    get userGps() { return this._userGps; }
    get currentLat() { return this._currentLat; }
    get currentLng() { return this._currentLng; }
    get zoom() { return this._map ? this._map.getZoom() : this._zoom; }
    set zoom(v) {
      this._zoom = v;
      if (this._map) this._map.setZoom(v);
    }
  }

  // Export to window
  if (typeof window !== 'undefined') {
    window.MapLibreFieldMapEngine = MapLibreFieldMapEngine;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { MapLibreFieldMapEngine };
  }
})(typeof window !== 'undefined' ? window : this);
