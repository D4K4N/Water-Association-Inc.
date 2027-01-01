package com.dicklum.waterbilling;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.GnssStatus;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {
    private static final int REQ_LOCATION_PERM = 4091;
    private LocationManager locationManager;
    private LocationListener gpsListener;
    private GnssStatus.Callback gnssCallback;
    private volatile int satellitesUsed = 0;
    private volatile int satellitesVisible = 0;
    private volatile long lastHardwareGpsTimeMs = 0L;
    private volatile float lastHardwareAccuracy = 999f;
    private volatile Location lastDispatchedLocation = null;
    private volatile String lastFixJson = "";
    private volatile boolean gpsActive = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        attachNativeBridges();
        // Pre-warm pure hardware GNSS satellites immediately on app open (if permission already granted)
        // so tapping "Live GPS" offline (Data OFF & Wi-Fi OFF) locks almost instantaneously!
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED) {
            startNativeGpsInternal();
        }
    }

    private void attachNativeBridges() {
        if (this.getBridge() != null && this.getBridge().getWebView() != null) {
            WebView webView = this.getBridge().getWebView();
            webView.addJavascriptInterface(new AndroidBackupBridge(), "AndroidBackupBridge");
            webView.addJavascriptInterface(new AndroidTileVault(), "AndroidTileVault");
            webView.addJavascriptInterface(new AndroidNativeGPS(), "AndroidNativeGPS");
        }
    }

    @Override
    public void onDestroy() {
        stopNativeGpsInternal();
        super.onDestroy();
    }

    private void dispatchGpsStatusToJs(String state, String detail) {
        final String safeDetail = (detail != null ? detail : "").replace("\"", "'");
        final String json = "{"
            + "\"state\":\"" + state + "\""
            + ",\"detail\":\"" + safeDetail + "\""
            + ",\"satellitesUsed\":" + satellitesUsed
            + ",\"satellitesVisible\":" + satellitesVisible
            + "}";
        mainHandler.post(() -> {
            try {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "window.__onNativeGpsStatus && window.__onNativeGpsStatus(" + json + ");",
                        null
                    );
                }
            } catch (Exception ignored) {}
        });
    }

    private void dispatchGpsFixToJs(Location loc) {
        if (loc == null) return;
        final String provider = loc.getProvider() != null ? loc.getProvider() : "gps";
        final long now = System.currentTimeMillis();
        final float acc = loc.hasAccuracy() ? loc.getAccuracy() : 50f;
        final long locTime = loc.getTime() > 0 ? loc.getTime() : now;
        final long ageMs = now - locTime;

        // 1. Reject stale fixes (>20s old once we already have a lock, or >2min old on initial cold start)
        if (lastDispatchedLocation != null && ageMs > 20000L) {
            return;
        }
        if (lastDispatchedLocation == null && ageMs > 120000L) {
            return;
        }

        // 2. Reject wildly inaccurate cell-tower fixes (>120m once locked, >200m ever)
        if (acc > 200f || (lastDispatchedLocation != null && acc > 120f)) {
            return;
        }

        // 3. Strict Single-Truth Provider Arbitration (eliminates providers fighting & pulling dot in random directions!)
        final boolean isHardwareGps = LocationManager.GPS_PROVIDER.equals(provider);
        final boolean hardwareGpsFresh = (now - lastHardwareGpsTimeMs) < 12000L;

        if (isHardwareGps) {
            // Hardware GNSS is pure satellite (100% offline). Reject sudden multipath spikes (>65m when we already have <25m lock)
            if (hardwareGpsFresh && lastHardwareAccuracy <= 25f && acc > 65f) {
                return;
            }
            lastHardwareGpsTimeMs = now;
            lastHardwareAccuracy = acc;
        } else {
            // Non-hardware provider (FUSED or NETWORK):
            // NEVER let NETWORK or FUSED override an active hardware GNSS lock unless FUSED is strictly more accurate!
            if (hardwareGpsFresh) {
                if (!LocationManager.FUSED_PROVIDER.equals(provider) || acc >= (lastHardwareAccuracy - 2f)) {
                    return;
                }
            } else if (lastDispatchedLocation != null) {
                // Before hardware GPS locks, ignore worse network/fused fixes within 8 seconds
                float prevAcc = lastDispatchedLocation.hasAccuracy() ? lastDispatchedLocation.getAccuracy() : 999f;
                long prevAge = now - lastDispatchedLocation.getTime();
                if (prevAge < 8000L && acc > (prevAcc + 15f)) {
                    return;
                }
            }
        }

        lastDispatchedLocation = loc;

        final double lat = loc.getLatitude();
        final double lng = loc.getLongitude();
        final float speed = loc.hasSpeed() ? loc.getSpeed() : 0f;
        // Only trust GPS course bearing when actually walking (>= 0.8 m/s); stationary GPS bearing is pure random noise!
        final float bearing = (loc.hasBearing() && speed >= 0.8f) ? loc.getBearing() : -1f;
        final double alt = loc.hasAltitude() ? loc.getAltitude() : 0d;

        final String json = "{"
            + "\"lat\":" + lat
            + ",\"lng\":" + lng
            + ",\"accuracy\":" + acc
            + ",\"heading\":" + (bearing >= 0 ? String.valueOf(bearing) : "null")
            + ",\"speed\":" + speed
            + ",\"altitude\":" + alt
            + ",\"satellitesUsed\":" + satellitesUsed
            + ",\"satellitesVisible\":" + satellitesVisible
            + ",\"provider\":\"" + provider + "\""
            + ",\"timestamp\":" + locTime
            + "}";
        lastFixJson = json;

        mainHandler.post(() -> {
            try {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    getBridge().getWebView().evaluateJavascript(
                        "window.__onNativeGpsFix && window.__onNativeGpsFix(" + json + ");",
                        null
                    );
                }
            } catch (Exception ignored) {}
        });
    }

    private void startNativeGpsInternal() {
        mainHandler.post(() -> {
            try {
                boolean hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                    == PackageManager.PERMISSION_GRANTED;
                boolean hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
                    == PackageManager.PERMISSION_GRANTED;

                if (!hasFine && !hasCoarse) {
                    dispatchGpsStatusToJs("requesting_permission", "Allow Precise Location permission");
                    ActivityCompat.requestPermissions(
                        this,
                        new String[] {
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                        },
                        REQ_LOCATION_PERM
                    );
                    return;
                }

                if (locationManager == null) {
                    locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
                }
                if (locationManager == null) {
                    dispatchGpsStatusToJs("unavailable", "LocationManager unavailable");
                    return;
                }

                if (gpsListener == null) {
                    gpsListener = new LocationListener() {
                        @Override
                        public void onLocationChanged(Location location) {
                            dispatchGpsFixToJs(location);
                        }
                        @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
                        @Override public void onProviderEnabled(String provider) {}
                        @Override public void onProviderDisabled(String provider) {}
                    };
                }

                // Clear any old listeners before re-registering cleanly
                try { locationManager.removeUpdates(gpsListener); } catch (Exception ignored) {}

                boolean anyProviderStarted = false;
                Location bestLastKnown = null;

                // 1. Pure Hardware GNSS (GPS + GLONASS + Galileo + BeiDou) — 100% OFFLINE (Data OFF & Wi-Fi OFF!)
                if (hasFine && locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                    try {
                        locationManager.requestLocationUpdates(
                            LocationManager.GPS_PROVIDER, 1000L, 0f, gpsListener, Looper.getMainLooper()
                        );
                        anyProviderStarted = true;
                        Location l = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER);
                        if (l != null) bestLastKnown = l;
                    } catch (Exception ignored) {}
                }

                // 2. Android 12-15 Native FUSED_PROVIDER (instant lock indoors/outdoors + seamlessly blends GNSS)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    try {
                        if (locationManager.isProviderEnabled(LocationManager.FUSED_PROVIDER)) {
                            locationManager.requestLocationUpdates(
                                LocationManager.FUSED_PROVIDER, 1000L, 0f, gpsListener, Looper.getMainLooper()
                            );
                            anyProviderStarted = true;
                            Location l = locationManager.getLastKnownLocation(LocationManager.FUSED_PROVIDER);
                            if (l != null && (bestLastKnown == null || l.getTime() > bestLastKnown.getTime())) {
                                bestLastKnown = l;
                            }
                        }
                    } catch (Exception ignored) {}
                }

                // 3. NETWORK_PROVIDER (fallback ONLY while hardware GNSS satellites warm up indoors)
                try {
                    if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                        locationManager.requestLocationUpdates(
                            LocationManager.NETWORK_PROVIDER, 4000L, 5f, gpsListener, Looper.getMainLooper()
                        );
                        anyProviderStarted = true;
                        Location l = locationManager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
                        if (l != null && l.getAccuracy() <= 80f) {
                            if (bestLastKnown == null || (l.getTime() > bestLastKnown.getTime() && l.getAccuracy() < bestLastKnown.getAccuracy())) {
                                bestLastKnown = l;
                            }
                        }
                    }
                } catch (Exception ignored) {}

                // Immediately show best known recent fix (<2 min old) so the blue circle snaps on screen right away
                if (bestLastKnown != null && (System.currentTimeMillis() - bestLastKnown.getTime()) < 120000L) {
                    dispatchGpsFixToJs(bestLastKnown);
                }

                // Actively kick-start immediate current fix on Android 11+ (API 30+)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    String kickProvider = (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && locationManager.isProviderEnabled(LocationManager.FUSED_PROVIDER))
                        ? LocationManager.FUSED_PROVIDER
                        : (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)
                            ? LocationManager.GPS_PROVIDER
                            : LocationManager.NETWORK_PROVIDER);
                    try {
                        locationManager.getCurrentLocation(
                            kickProvider,
                            null,
                            getMainExecutor(),
                            loc -> {
                                if (loc != null) dispatchGpsFixToJs(loc);
                            }
                        );
                    } catch (Exception ignored) {}
                }

                // Track live hardware satellite count (API 24+) and report search status to JS
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && hasFine && gnssCallback == null) {
                    gnssCallback = new GnssStatus.Callback() {
                        @Override
                        public void onSatelliteStatusChanged(GnssStatus status) {
                            int total = status.getSatelliteCount();
                            int used = 0;
                            for (int i = 0; i < total; i++) {
                                if (status.usedInFix(i)) used++;
                            }
                            satellitesVisible = total;
                            satellitesUsed = used;
                            if (lastFixJson == null || lastFixJson.isEmpty()) {
                                dispatchGpsStatusToJs("searching_satellites", "Locking satellites (" + used + "/" + total + ")");
                            }
                        }
                    };
                    try {
                        locationManager.registerGnssStatusCallback(gnssCallback, mainHandler);
                    } catch (Exception ignored) {}
                }

                gpsActive = anyProviderStarted;
                if (!anyProviderStarted) {
                    dispatchGpsStatusToJs("gps_disabled", "Turn ON Location in phone Quick Settings");
                } else {
                    dispatchGpsStatusToJs("started", "Hardware GNSS + Fused GPS active");
                }
            } catch (Exception e) {
                dispatchGpsStatusToJs("error", e.getMessage());
            }
        });
    }

    private void stopNativeGpsInternal() {
        mainHandler.post(() -> {
            try {
                if (locationManager != null && gpsListener != null) {
                    locationManager.removeUpdates(gpsListener);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && locationManager != null && gnssCallback != null) {
                    locationManager.unregisterGnssStatusCallback(gnssCallback);
                    gnssCallback = null;
                }
                gpsActive = false;
            } catch (Exception ignored) {}
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_LOCATION_PERM && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            startNativeGpsInternal();
        }
    }

    // ─── 1. NATIVE DOWNLOADS FOLDER SAVER (JSON, EXCEL .XLS, PDF) ───
    public class AndroidBackupBridge {
        @JavascriptInterface
        public String saveJsonToDownloads(String filename, String jsonContent) {
            return saveFileToDownloads(filename, jsonContent, "application/json", false);
        }

        @JavascriptInterface
        public String saveFileToDownloads(String filename, String content, String mimeType, boolean isBase64) {
            try {
                String safeName = (filename == null || filename.trim().isEmpty())
                    ? "dicklum-water-file.json"
                    : filename.replaceAll("[^a-zA-Z0-9._-]", "_");
                String safeMime = (mimeType == null || mimeType.trim().isEmpty())
                    ? "application/octet-stream"
                    : mimeType.trim();

                byte[] bytes;
                if (isBase64) {
                    String cleanB64 = content != null ? content : "";
                    int commaIdx = cleanB64.indexOf(',');
                    if (commaIdx >= 0) {
                        cleanB64 = cleanB64.substring(commaIdx + 1);
                    }
                    bytes = Base64.decode(cleanB64, Base64.DEFAULT);
                } else {
                    bytes = (content != null ? content : "").getBytes(StandardCharsets.UTF_8);
                }

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/DicklumWater");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        return "{\"ok\":false,\"error\":\"MediaStore insert failed\"}";
                    }
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            return "{\"ok\":false,\"error\":\"Could not open output stream\"}";
                        }
                        out.write(bytes);
                        out.flush();
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    return "{\"ok\":true,\"path\":\"Downloads/DicklumWater/" + safeName + "\",\"bytes\":" + bytes.length + "}";
                } else {
                    File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    File targetDir = new File(downloadsDir, "DicklumWater");
                    if (!targetDir.exists()) {
                        targetDir.mkdirs();
                    }
                    File outFile = new File(targetDir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    return "{\"ok\":true,\"path\":\"Downloads/DicklumWater/" + safeName + "\",\"bytes\":" + bytes.length + "}";
                }
            } catch (Exception e) {
                String msg = (e.getMessage() != null ? e.getMessage() : "Write error").replace("\"", "'");
                return "{\"ok\":false,\"error\":\"" + msg + "\"}";
            }
        }
    }

    // ─── 2. NATIVE PERMANENT OFFLINE MAP TILE VAULT (SURVIVES REBOOT & AIRPLANE MODE) ───
    public class AndroidTileVault {
        private final ExecutorService tileExecutor = Executors.newFixedThreadPool(8);

        private File getVaultRoot() {
            File dir = new File(getFilesDir(), "dicklum_tile_vault");
            if (!dir.exists()) dir.mkdirs();
            return dir;
        }

        private File getTileFile(String layer, int z, int x, int y) {
            String safeLayer = (layer == null ? "google_hybrid" : layer).replaceAll("[^a-zA-Z0-9_-]", "_");
            File zDir = new File(new File(getVaultRoot(), safeLayer), String.valueOf(z));
            return new File(zDir, x + "_" + y + ".bin");
        }

        @JavascriptInterface
        public boolean hasTile(String layer, int z, int x, int y) {
            try {
                File f = getTileFile(layer, z, x, y);
                return f.exists() && f.length() > 100;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean saveTileBase64(String layer, int z, int x, int y, String base64Data) {
            try {
                if (base64Data == null || base64Data.isEmpty()) return false;
                String clean = base64Data;
                int comma = clean.indexOf(',');
                if (comma >= 0) clean = clean.substring(comma + 1);
                byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
                if (bytes.length < 100) return false;

                File f = getTileFile(layer, z, x, y);
                File parent = f.getParentFile();
                if (parent != null && !parent.exists()) parent.mkdirs();

                File tmp = new File(parent, f.getName() + ".tmp");
                try (FileOutputStream fos = new FileOutputStream(tmp)) {
                    fos.write(bytes);
                    fos.flush();
                }
                return tmp.renameTo(f);
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String getTileDataUrl(String layer, int z, int x, int y) {
            try {
                File f = getTileFile(layer, z, x, y);
                if (!f.exists() || f.length() < 100) return "";
                byte[] buf = new byte[8192];
                ByteArrayOutputStream baos = new ByteArrayOutputStream((int) f.length());
                try (FileInputStream fis = new FileInputStream(f)) {
                    int n;
                    while ((n = fis.read(buf)) != -1) {
                        baos.write(buf, 0, n);
                    }
                }
                String mime = "streets".equals(layer) ? "image/png" : "image/jpeg";
                return "data:" + mime + ";base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
            } catch (Exception e) {
                return "";
            }
        }

        /**
         * Native Java Tile Downloader (ZERO CORS restrictions!)
         * Fetches real ultra-crisp Google Satellite Hybrid (mt0-mt3.google.com/vt/lyrs=y up to Zoom 20)
         * directly into permanent AndroidTileVault storage and returns the base64 data URL to WebGL MapLibre!
         */
        @JavascriptInterface
        public String fetchAndCacheTile(String layer, int z, int x, int y) {
            try {
                // 1. Return immediately if already stored in permanent phone vault
                String existing = getTileDataUrl(layer, z, x, y);
                if (existing != null && existing.length() > 100) return existing;

                String safeLayer = (layer == null ? "google_hybrid" : layer);
                String urlStr;
                if ("streets".equals(safeLayer)) {
                    String[] subs = new String[] { "a", "b", "c" };
                    String sub = subs[Math.abs(x + y) % 3];
                    urlStr = "https://" + sub + ".tile.openstreetmap.org/" + z + "/" + x + "/" + y + ".png";
                } else {
                    int mt = Math.abs(x + y) % 4;
                    urlStr = "https://mt" + mt + ".google.com/vt/lyrs=y&x=" + x + "&y=" + y + "&z=" + z + "&scale=2";
                }

                HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(7000);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36");
                int code = conn.getResponseCode();
                if (code != 200) {
                    conn.disconnect();
                    return "";
                }

                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                try (InputStream is = conn.getInputStream()) {
                    int n;
                    while ((n = is.read(buf)) != -1) {
                        baos.write(buf, 0, n);
                    }
                } finally {
                    conn.disconnect();
                }

                byte[] bytes = baos.toByteArray();
                if (bytes.length < 150) return "";

                // Save permanently to phone internal storage
                File f = getTileFile(safeLayer, z, x, y);
                File parent = f.getParentFile();
                if (parent != null && !parent.exists()) parent.mkdirs();
                File tmp = new File(parent, f.getName() + ".tmp");
                try (FileOutputStream fos = new FileOutputStream(tmp)) {
                    fos.write(bytes);
                    fos.flush();
                }
                tmp.renameTo(f);

                String mime = "streets".equals(safeLayer) ? "image/png" : "image/jpeg";
                return "data:" + mime + ";base64," + Base64.encodeToString(bytes, Base64.NO_WRAP);
            } catch (Exception e) {
                return "";
            }
        }

        /**
         * Non-blocking 8-thread async 4K tile downloader (0ms JS main-thread stall!).
         * Downloads Google Satellite Hybrid 4K (&scale=2, 512x512px) on a background Java thread,
         * saves permanently to phone internal storage, and invokes window.__onAndroidTileReady(reqId, ok).
         */
        @JavascriptInterface
        public void fetchTileAsync(final String layer, final int z, final int x, final int y, final String reqId) {
            final String safeReqId = (reqId == null ? "" : reqId).replaceAll("[^a-zA-Z0-9_-]", "");
            tileExecutor.execute(() -> {
                boolean ok = false;
                try {
                    String data = fetchAndCacheTile(layer, z, x, y);
                    ok = (data != null && data.length() > 100);
                } catch (Exception ignored) {
                    ok = false;
                }
                final boolean success = ok;
                mainHandler.post(() -> {
                    try {
                        WebView wv = (getBridge() != null) ? getBridge().getWebView() : null;
                        if (wv != null) {
                            wv.evaluateJavascript(
                                "window.__onAndroidTileReady && window.__onAndroidTileReady('" + safeReqId + "'," + (success ? "true" : "false") + ");",
                                null
                            );
                        }
                    } catch (Exception ignored) {}
                });
            });
        }

        @JavascriptInterface
        public String getVaultStats() {
            try {
                long[] stats = new long[] { 0L, 0L }; // [count, bytes]
                countRecursive(getVaultRoot(), stats);
                return "{\"count\":" + stats[0] + ",\"bytes\":" + stats[1] + "}";
            } catch (Exception e) {
                return "{\"count\":0,\"bytes\":0}";
            }
        }

        @JavascriptInterface
        public boolean clearVault() {
            try {
                deleteRecursive(getVaultRoot());
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        private void countRecursive(File dir, long[] stats) {
            if (dir == null || !dir.exists()) return;
            File[] files = dir.listFiles();
            if (files == null) return;
            for (File f : files) {
                if (f.isDirectory()) {
                    countRecursive(f, stats);
                } else if (f.getName().endsWith(".bin")) {
                    stats[0]++;
                    stats[1] += f.length();
                }
            }
        }

        private void deleteRecursive(File f) {
            if (f == null || !f.exists()) return;
            if (f.isDirectory()) {
                File[] children = f.listFiles();
                if (children != null) {
                    for (File c : children) deleteRecursive(c);
                }
            }
            f.delete();
        }
    }

    // ─── 3. NATIVE HARDWARE GNSS / PURE-SATELLITE ZERO-DELAY GPS BRIDGE ───
    public class AndroidNativeGPS {
        @JavascriptInterface
        public boolean startGps() {
            startNativeGpsInternal();
            return true;
        }

        @JavascriptInterface
        public boolean stopGps() {
            stopNativeGpsInternal();
            return true;
        }

        @JavascriptInterface
        public boolean isGpsEnabled() {
            try {
                LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
                return lm != null && lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String getLastFix() {
            return lastFixJson != null ? lastFixJson : "";
        }

        @JavascriptInterface
        public boolean isActive() {
            return gpsActive;
        }
    }
}
