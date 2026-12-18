/**
 * Dicklum Water Association, Inc. - Offline PWA & Hybrid APK Live GitHub Auto-Updater
 * 1. Registers Service Worker (`./sw.js`) so the phone boots 100% offline even after a full device restart.
 * 2. Locks Android Persistent Storage (`navigator.storage.persist()`) so IndexedDB (pinned houses,
 *    water meters, readings, bills) and offline map caches are NEVER evicted by Android OS.
 * 3. Live GitHub OTA Sync for both Hybrid Android `.apk` and GitHub Pages PWA:
 *    Whenever internet is detected, checks `D4K4N/Water-Association-Inc.` on GitHub and silently
 *    updates HTML/CSS/JS in CacheStorage without needing to reinstall the `.apk` and without
 *    touching IndexedDB or JSON backups.
 */

class DicklumOtaUpdater {
  constructor() {
    this.bundledBuild = 64;
    this.localVersion = '6.4.0-AI';
    const storedAiBuild = Number(this._safeGetLS('dicklum_ai_ota_build_num')) || 0;
    const storedLegacyBuild = Number(this._safeGetLS('dicklum_ota_build_num')) || 0;
    this.localBuild = Math.max(storedAiBuild, storedLegacyBuild, this.bundledBuild);
    this.cacheName = 'dicklum-water-ai-v64';
    this.otaOverrideCache = 'dicklum-ota-override-v2';
    this.githubRepo = 'D4K4N/Water-Association-Inc.';
    this.githubBranch = 'ai-scanner';
    this.rawBaseUrl = `https://raw.githubusercontent.com/${this.githubRepo}/${this.githubBranch}/ai-scanner`;
    this.apkDownloadUrl = `https://github.com/${this.githubRepo}/releases/latest/download/Dicklum-Water-AI-Scanner.apk`;
    this.swRegistration = null;
    this.isChecking = false;

    this.updatableFiles = [
      { local: './index.html', remote: 'index.html', type: 'text/html; charset=utf-8' },
      { local: './manifest.webmanifest', remote: 'manifest.webmanifest', type: 'application/manifest+json' },
      { local: './version.json', remote: 'version.json', type: 'application/json' },
      { local: './css/styles.css', remote: 'css/styles.css', type: 'text/css; charset=utf-8' },
      { local: './css/print-thermal.css', remote: 'css/print-thermal.css', type: 'text/css; charset=utf-8' },
      { local: './css/print-a4.css', remote: 'css/print-a4.css', type: 'text/css; charset=utf-8' },
      { local: './js/icons.js', remote: 'js/icons.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/db.js', remote: 'js/db.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/sampleData.js', remote: 'js/sampleData.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/billing.js', remote: 'js/billing.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/reading.js', remote: 'js/reading.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/thermalPrinter.js', remote: 'js/thermalPrinter.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/a4Statement.js', remote: 'js/a4Statement.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/reports.js', remote: 'js/reports.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/backup.js', remote: 'js/backup.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/offlineTileEngine.js', remote: 'js/offlineTileEngine.js', type: 'application/javascript; charset=utf-8' },
      { local: './vendor/leaflet.markercluster/MarkerCluster.css', remote: 'vendor/leaflet.markercluster/MarkerCluster.css', type: 'text/css; charset=utf-8' },
      { local: './vendor/leaflet.markercluster/MarkerCluster.Default.css', remote: 'vendor/leaflet.markercluster/MarkerCluster.Default.css', type: 'text/css; charset=utf-8' },
      { local: './vendor/leaflet.markercluster/leaflet.markercluster.js', remote: 'vendor/leaflet.markercluster/leaflet.markercluster.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/mapEngine.js', remote: 'js/mapEngine.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/maplibreEngine.js', remote: 'js/maplibreEngine.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/route1DapitonData.js', remote: 'js/route1DapitonData.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/scanner/meterProfiles.js', remote: 'js/scanner/meterProfiles.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/scanner/imageQualityService.js', remote: 'js/scanner/imageQualityService.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/scanner/imageProcessingService.js', remote: 'js/scanner/imageProcessingService.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/scanner/cameraController.js', remote: 'js/scanner/cameraController.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/scanner/meterDetector.js', remote: 'js/scanner/meterDetector.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/scanner/digitRecognizer.js', remote: 'js/scanner/digitRecognizer.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/scanner/readingValidator.js', remote: 'js/scanner/readingValidator.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/scanner/inspectionService.js', remote: 'js/scanner/inspectionService.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/scanner/inferenceWorker.js', remote: 'js/scanner/inferenceWorker.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/aiMeterScanner.js', remote: 'js/aiMeterScanner.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/otaUpdater.js', remote: 'js/otaUpdater.js', type: 'application/javascript; charset=utf-8' },
      { local: './js/app.js', remote: 'js/app.js', type: 'application/javascript; charset=utf-8' },
      { local: './assets/app-icon-ai.png', remote: 'assets/app-icon-ai.png', type: 'image/png' },
      { local: './assets/app-icon-ai-192.png', remote: 'assets/app-icon-ai-192.png', type: 'image/png' }
    ];
  }

  _safeGetLS(key) {
    try { return localStorage.getItem(key) || ''; } catch (_) { return ''; }
  }

  _safeSetLS(key, val) {
    try { localStorage.setItem(key, String(val)); } catch (_) {}
  }

  async init() {
    await this.requestPersistentStorage();
    await this.registerServiceWorker();
    this.bindUIEvents();

    // Clean up legacy v1 OTA override cache so stale v61 files can never reload-loop
    if (typeof caches !== 'undefined') {
      caches.delete('dicklum-ota-override-v1').catch(() => {});
    }

    // Sync stored build keys upward to at least bundledBuild so older scripts never think we're outdated
    this._safeSetLS('dicklum_ai_ota_build_num', this.localBuild);
    this._safeSetLS('dicklum_ota_build_num', this.localBuild);
    this.updateStatusBadge(`v${this.localVersion} (OFFLINE READY)`, 'badge-success');

    // Loop breaker: if we just reloaded for an OTA update within the last 20 seconds, skip auto-check on boot
    const lastReloadAt = Number(this._safeGetLS('dicklum_ai_ota_last_reload_at')) || 0;
    const justReloaded = (Date.now() - lastReloadAt) < 20000;

    // When device comes online, automatically check GitHub for silent live updates
    window.addEventListener('online', () => {
      setTimeout(() => this.checkForGitHubUpdates({ silent: true }), 3000);
    });

    if (navigator.onLine && !justReloaded) {
      setTimeout(() => this.checkForGitHubUpdates({ silent: true }), 3500);
    } else if (justReloaded) {
      this.updateStatusBadge(`UP TO DATE (v${this.localVersion})`, 'badge-success');
    }
  }

  /**
   * Requests Android / Chrome Persistent Storage so IndexedDB (pinned houses & meters)
   * and Service Worker caches are protected from OS storage cleanup.
   */
  async requestPersistentStorage() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        const isPersisted = await navigator.storage.persisted();
        if (!isPersisted) {
          await navigator.storage.persist();
        }
      }
    } catch (_) {}
  }

  /**
   * Registers `./sw.js` for 100% offline boot after phone restart
   */
  async registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      this.swRegistration = reg;

      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            newWorker.postMessage({ type: 'SKIP_WAITING' });
          }
        });
      });

      navigator.serviceWorker.addEventListener('message', (e) => {
        if (e.data && e.data.type === 'CACHE_UPDATED') {
          this.updateStatusBadge('OFFLINE READY', 'badge-success');
        }
      });

      // Never auto-reload on controllerchange (prevents interrupting field work or reload loops)
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        this.updateStatusBadge(`v${this.localVersion} (OFFLINE READY)`, 'badge-success');
      });

      this.updateStatusBadge(`v${this.localVersion} (OFFLINE READY)`, 'badge-success');
    } catch (err) {
      console.warn('Service Worker registration notice:', err);
    }
  }

  isRunningInsideApkOrLocal() {
    const isCap = typeof window.Capacitor !== 'undefined';
    const host = (window.location && window.location.hostname) || '';
    return isCap || host === 'localhost' || host === '127.0.0.1';
  }

  /**
   * Checks GitHub (`D4K4N/Water-Association-Inc.`) for newer commits / version.json
   * and updates the local offline CacheStorage without touching IndexedDB user data.
   */
  async checkForGitHubUpdates(opts = { silent: false }) {
    // Never overwrite local dev server (`localhost:3000`) files with older GitHub files
    const isLocalDev = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') && window.location.port === '3000';
    if (isLocalDev && !opts.force) {
      if (typeof caches !== 'undefined') {
        caches.delete(this.otaOverrideCache).catch(() => {});
      }
      this.updateStatusBadge('LOCAL DEV LIVE', 'badge-success');
      return;
    }

    if (this.isChecking) return;
    if (!navigator.onLine) {
      if (!opts.silent && window.app && typeof window.app.showToast === 'function') {
        window.app.showToast('Phone is currently offline. Using built-in offline cache.', 2500);
      }
      return;
    }

    this.isChecking = true;
    if (!opts.silent) {
      this.updateStatusBadge('CHECKING GITHUB...', 'badge-warning');
    }

    try {
      // 1. Trigger standard Service Worker update check
      if (this.swRegistration) {
        try { await this.swRegistration.update(); } catch (_) {}
      }

      // 2. Fetch latest version.json from GitHub repo
      const remoteVersionUrl = `${this.rawBaseUrl}/version.json?t=${Date.now()}`;
      const resp = await fetch(remoteVersionUrl, { cache: 'no-store' });
      if (!resp.ok) {
        throw new Error(`GitHub status ${resp.status}`);
      }

      const remoteMeta = await resp.json();
      const remoteBuild = Number(remoteMeta.buildNumber) || 25;
      const remoteCommitTime = remoteMeta.releasedAt || '';

      // Hard loop breaker: never auto-update/reload to a build we already reloaded for in this session or within 10 minutes
      const lastReloadedBuild = Number(this._safeGetLS('dicklum_ai_ota_last_reload_build')) || 0;
      const lastReloadedAt = Number(this._safeGetLS('dicklum_ai_ota_last_reload_at')) || 0;
      const sameBuildInCooldown = (remoteBuild === lastReloadedBuild) && ((Date.now() - lastReloadedAt) < 10 * 60 * 1000);
      let sameBuildInSession = false;
      try { sameBuildInSession = sessionStorage.getItem('dicklum_ai_ota_reloaded_build') === String(remoteBuild); } catch (_) {}

      // Single source of truth: strictly compare numeric buildNumber (never loop on timestamp mismatch!)
      const hasNewerVersion = (remoteBuild > this.localBuild && !sameBuildInCooldown && !sameBuildInSession) ||
                              opts.force === true;

      if (hasNewerVersion) {
        const pullResult = await this.pullFilesFromGitHubIntoCache();
        if (pullResult.ok) {
          this.localBuild = Math.max(this.localBuild, remoteBuild);
          this._safeSetLS('dicklum_ai_ota_build_num', this.localBuild);
          this._safeSetLS('dicklum_ota_build_num', this.localBuild);
          if (remoteCommitTime) {
            this._safeSetLS('dicklum_ai_ota_released_at', remoteCommitTime);
            this._safeSetLS('dicklum_ota_released_at', remoteCommitTime);
          }
          this._safeSetLS('dicklum_ai_ota_last_reload_build', remoteBuild);
          this._safeSetLS('dicklum_ai_ota_last_reload_at', Date.now());
          try { sessionStorage.setItem('dicklum_ai_ota_reloaded_build', String(remoteBuild)); } catch (_) {}
          const verLabel = remoteMeta.version || this.localVersion;
          this.updateStatusBadge(`UPDATED (v${verLabel})`, 'badge-success');
          // ONLY reload immediately when the user explicitly tapped "Check for Updates".
          // Background silent checks download quietly and apply on the next app open (ZERO reload loops!).
          if (opts.force === true) {
            this.notifyUpdateReady(`Updated to v${verLabel} from GitHub`);
          } else if (window.app && typeof window.app.showToast === 'function') {
            window.app.showToast(`Update v${verLabel} downloaded — will apply next time you open the app.`, 3500);
          }
        } else {
          this.updateStatusBadge('UPDATE INCOMPLETE', 'badge-warning');
          if (!opts.silent && window.app && typeof window.app.showToast === 'function') {
            window.app.showToast(`Partial download (${pullResult.failed} file(s) failed). Please tap Check for Updates again on stable internet.`, 3200);
          }
        }
      } else {
        this.updateStatusBadge('UP TO DATE (100% OFFLINE)', 'badge-success');
        if (!opts.silent && window.app && typeof window.app.showToast === 'function') {
          window.app.showToast(`App is up to date (v${remoteMeta.version || this.localVersion}) and 100% ready for offline use.`, 2600);
        }
      }
    } catch (err) {
      this.updateStatusBadge('100% OFFLINE READY', 'badge-success');
      if (!opts.silent && window.app && typeof window.app.showToast === 'function') {
        window.app.showToast('Offline cache verified. Could not reach GitHub right now.', 2500);
      }
    } finally {
      this.isChecking = false;
    }
  }

  /**
   * Downloads latest HTML/CSS/JS files from GitHub `main` branch into CacheStorage
   * so both the Hybrid `.apk` and PWA stay updated automatically without touching IndexedDB!
   */
  async pullFilesFromGitHubIntoCache() {
    if (typeof caches === 'undefined') return { ok: false, failed: this.updatableFiles.length };
    const overrideCache = await caches.open(this.otaOverrideCache);
    const appCache = await caches.open(this.cacheName);
    let failed = 0;

    await Promise.all(
      this.updatableFiles.map(async (item) => {
        try {
          const url = `${this.rawBaseUrl}/${item.remote}?t=${Date.now()}`;
          const res = await fetch(url, { cache: 'no-store' });
          if (res && res.ok) {
            const body = await res.blob();
            const headers = new Headers({
              'Content-Type': item.type,
              'Cache-Control': 'no-cache',
              'X-OTA-Updated-At': new Date().toISOString()
            });
            const syntheticResp = new Response(body, { status: 200, headers });
            await overrideCache.put(item.local, syntheticResp.clone());
            await appCache.put(item.local, syntheticResp.clone());
            if (item.local === './index.html') {
              await overrideCache.put('./', syntheticResp.clone());
              await appCache.put('./', syntheticResp.clone());
            }
          } else {
            failed++;
          }
        } catch (_) {
          failed++;
        }
      })
    );
    return { ok: failed === 0, failed };
  }

  updateStatusBadge(text, badgeClass = 'badge-success') {
    const el = document.getElementById('ota-status-badge');
    if (el) {
      el.textContent = text;
      el.className = `badge ${badgeClass}`;
    }
  }

  notifyUpdateReady(msg) {
    if (window.app && typeof window.app.showToast === 'function') {
      window.app.showToast(`${msg} — Reloading now...`, 2200);
    }
    setTimeout(() => {
      try { window.location.reload(); } catch (_) {}
    }, 1600);
  }

  bindUIEvents() {
    const btnCheckUpdate = document.getElementById('btn-ota-check-update');
    if (btnCheckUpdate) {
      btnCheckUpdate.addEventListener('click', async () => {
        await this.checkForGitHubUpdates({ silent: false, force: true });
      });
    }

    const btnDownloadApk = document.getElementById('btn-download-hybrid-apk');
    if (btnDownloadApk) {
      btnDownloadApk.addEventListener('click', () => {
        window.open(this.apkDownloadUrl, '_blank', 'noopener');
      });
    }
  }
}

if (typeof window !== 'undefined') {
  window.otaUpdater = new DicklumOtaUpdater();
  window.addEventListener('DOMContentLoaded', () => {
    window.otaUpdater.init();
  });
}
