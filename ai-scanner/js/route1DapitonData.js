/**
 * Dicklum Water Association, Inc. — Exact Compass Coordinate (DDM) Parser & Route 1 (Dapiton Sideblock) Field Pin Dataset
 *
 * Converts Degrees & Decimal Minutes (DDM) compass coordinates from field sheets:
 *   8° 22.2220' N, 124° 51.1180' E  =>  8.370367, 124.851967
 *   8° 22.2390' N, 124° 51.1370' E  =>  8.370650, 124.852283
 */

(function (window) {
  'use strict';

  /**
   * Parses compass coordinates in DDM (8° 22.2220' N, 124° 51.1180' E),
   * DMS (8° 22' 13.3" N, 124° 51' 7.1" E), or Decimal Degrees (8.370367, 124.851967).
   */
  function parseCompassCoordinates(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;
    const cleaned = rawText
      .replace(/[’′`]/g, "'")
      .replace(/[”″]/g, '"')
      .replace(/º/g, '°')
      .trim();

    // 1. Degrees & Decimal Minutes (DDM): 8° 22.2220' N, 124° 51.1180' E
    const ddmRegex = /(\d{1,3})\s*°\s*(\d{1,2}(?:\.\d+)?)\s*'?\s*([NS])[\s,;]+(\d{1,3})\s*°\s*(\d{1,2}(?:\.\d+)?)\s*'?\s*([EW])/i;
    const ddmMatch = cleaned.match(ddmRegex);
    if (ddmMatch) {
      let lat = Number(ddmMatch[1]) + Number(ddmMatch[2]) / 60;
      let lng = Number(ddmMatch[4]) + Number(ddmMatch[5]) / 60;
      if (ddmMatch[3].toUpperCase() === 'S') lat = -lat;
      if (ddmMatch[6].toUpperCase() === 'W') lng = -lng;
      return {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        format: 'DDM',
        ddmText: formatDecimalToDDM(lat, lng)
      };
    }

    // 2. Degrees, Minutes, Seconds (DMS): 8° 22' 13.3" N, 124° 51' 7.1" E
    const dmsRegex = /(\d{1,3})\s*°\s*(\d{1,2})\s*'\s*(\d{1,2}(?:\.\d+)?)\s*"?\s*([NS])[\s,;]+(\d{1,3})\s*°\s*(\d{1,2})\s*'\s*(\d{1,2}(?:\.\d+)?)\s*"?\s*([EW])/i;
    const dmsMatch = cleaned.match(dmsRegex);
    if (dmsMatch) {
      let lat = Number(dmsMatch[1]) + Number(dmsMatch[2]) / 60 + Number(dmsMatch[3]) / 3600;
      let lng = Number(dmsMatch[5]) + Number(dmsMatch[6]) / 60 + Number(dmsMatch[7]) / 3600;
      if (dmsMatch[4].toUpperCase() === 'S') lat = -lat;
      if (dmsMatch[8].toUpperCase() === 'W') lng = -lng;
      return {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        format: 'DMS',
        ddmText: formatDecimalToDDM(lat, lng)
      };
    }

    // 3. Decimal Degrees: 8.370367, 124.851967
    const decRegex = /(-?\d{1,3}\.\d+)[\s,;]+(-?\d{1,3}\.\d+)/;
    const decMatch = cleaned.match(decRegex);
    if (decMatch) {
      const lat = Number(decMatch[1]);
      const lng = Number(decMatch[2]);
      if (!isNaN(lat) && !isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          format: 'DECIMAL',
          ddmText: formatDecimalToDDM(lat, lng)
        };
      }
    }

    return null;
  }

  function formatDecimalToDDM(lat, lng) {
    const absLat = Math.abs(Number(lat));
    const absLng = Math.abs(Number(lng));
    const latDeg = Math.floor(absLat);
    const latMin = ((absLat - latDeg) * 60).toFixed(4);
    const lngDeg = Math.floor(absLng);
    const lngMin = ((absLng - lngDeg) * 60).toFixed(4);
    const latHemi = Number(lat) >= 0 ? 'N' : 'S';
    const lngHemi = Number(lng) >= 0 ? 'E' : 'W';
    return `${latDeg}° ${latMin}' ${latHemi}, ${lngDeg}° ${lngMin}' ${lngHemi}`;
  }

  // Exact Field Sheet Compass Meter Clusters (Zone 1 & Zone 2)
  const ROUTE_1_CLUSTERS = [
    {
      id: 'cluster-z1-r1-dapiton-1',
      name: 'Zone 1 Clustered Meters (Emata, Balistoy, Vistal)',
      zone: 'Zone 1',
      route: 'Route 1 - Dapiton Sideblock',
      ddmCoords: "8° 22.2220' N, 124° 51.1180' E",
      lat: 8.370367, // 8 + 22.2220 / 60
      lng: 124.851967, // 124 + 51.1180 / 60
      description: "Route 1 - Dapiton Sideblock (Manifold #1 • 8° 22.2220' N, 124° 51.1180' E) — 3 grouped water meters: Emata, Randy; Balistoy, Clemente; Vistal, Pedro",
      meterCount: 3,
      createdAt: '2026-11-24T11:15:00Z'
    },
    {
      id: 'cluster-z1-r1-dapiton-2',
      name: 'Zone 1 Clustered Meters (Dapiton, Tagud, Nicor +2)',
      zone: 'Zone 1',
      route: 'Route 1 - Dapiton Sideblock',
      ddmCoords: "8° 22.2390' N, 124° 51.1370' E",
      lat: 8.370650, // 8 + 22.2390 / 60
      lng: 124.852283, // 124 + 51.1370 / 60
      description: "Route 1 - Dapiton Sideblock (Manifold #2 • 8° 22.2390' N, 124° 51.1370' E) — 5 grouped water meters: Dapiton, Lucita; Dapiton, Lucio; Tagud, Hilario; Nicor, Jose; Lumintad, Leo",
      meterCount: 5,
      createdAt: '2026-11-24T11:15:00Z'
    },
    {
      id: 'cluster-z2-r1-tinga-1',
      name: 'Zone 2 Clustered Meters (Tinga, Gonida, Escol)',
      zone: 'Zone 2',
      route: 'Route 1 - Tinga Area',
      ddmCoords: "8° 22.0530' N, 124° 50.7450' E",
      lat: 8.367550, // 8 + 22.0530 / 60
      lng: 124.845750, // 124 + 50.7450 / 60
      description: "Route 1 - Tinga Area (Along NIA canal, Outside BRCI • 8° 22.0530' N, 124° 50.7450' E) — 3 grouped water meters: Tinga, Jeany; Gonida, Analyn; Escol, Rolando",
      meterCount: 3,
      createdAt: '2026-11-24T12:35:00Z'
    },
    {
      id: 'cluster-z2-r3-purokcenter-1',
      name: 'Zone 2 Clustered Meters (Balcos, Emata, Lomoljo)',
      zone: 'Zone 2',
      route: 'Route 3 - Purok Center Area',
      ddmCoords: "8° 22.4090' N, 124° 50.8310' E",
      lat: 8.373483, // 8 + 22.4090 / 60
      lng: 124.847183, // 124 + 50.8310 / 60
      description: "Route 3 - Purok Center Area (Along Barangay Road • 8° 22.4090' N, 124° 50.8310' E) — 3 grouped water meters: Balcos, Vicente; Emata, Agustin; Lomoljo, Charlito",
      meterCount: 3,
      createdAt: '2026-11-24T13:00:00Z'
    }
  ];

  const ROUTE_1_ACCOUNTS = [
    // Zone 1 · Route 1 - Dapiton Sideblock — Cluster 1 (Blue): 8° 22.2220' N, 124° 51.1180' E => 8.370367, 124.851967
    { zone: 'Zone 1', prefix: 'Z1-R1', route: 'Route 1 - Dapiton Sideblock', no: 1, name: 'Emata, Randy',       clusterId: 'cluster-z1-r1-dapiton-1', lat: 8.370367, lng: 124.851967, ddm: "8° 22.2220' N, 124° 51.1180' E", houseLocation: '150 m Down Alley' },
    { zone: 'Zone 1', prefix: 'Z1-R1', route: 'Route 1 - Dapiton Sideblock', no: 2, name: 'Balistoy, Clemente', clusterId: 'cluster-z1-r1-dapiton-1', lat: 8.370367, lng: 124.851967, ddm: "8° 22.2220' N, 124° 51.1180' E", houseLocation: 'Along Barangay Road' },
    { zone: 'Zone 1', prefix: 'Z1-R1', route: 'Route 1 - Dapiton Sideblock', no: 3, name: 'Vistal, Pedro',      clusterId: 'cluster-z1-r1-dapiton-1', lat: 8.370367, lng: 124.851967, ddm: "8° 22.2220' N, 124° 51.1180' E", houseLocation: 'Along Barangay Road' },
    // Zone 1 · Route 1 - Dapiton Sideblock — Cluster 2 (Yellow): 8° 22.2390' N, 124° 51.1370' E => 8.370650, 124.852283
    { zone: 'Zone 1', prefix: 'Z1-R1', route: 'Route 1 - Dapiton Sideblock', no: 4, name: 'Dapiton, Lucita',    clusterId: 'cluster-z1-r1-dapiton-2', lat: 8.370650, lng: 124.852283, ddm: "8° 22.2390' N, 124° 51.1370' E", houseLocation: 'Along Barangay Road' },
    { zone: 'Zone 1', prefix: 'Z1-R1', route: 'Route 1 - Dapiton Sideblock', no: 5, name: 'Dapiton, Lucio',     clusterId: 'cluster-z1-r1-dapiton-2', lat: 8.370650, lng: 124.852283, ddm: "8° 22.2390' N, 124° 51.1370' E", houseLocation: 'Along Barangay Road' },
    { zone: 'Zone 1', prefix: 'Z1-R1', route: 'Route 1 - Dapiton Sideblock', no: 6, name: 'Tagud, Hilario',     clusterId: 'cluster-z1-r1-dapiton-2', lat: 8.370650, lng: 124.852283, ddm: "8° 22.2390' N, 124° 51.1370' E", houseLocation: 'Along Barangay Road' },
    { zone: 'Zone 1', prefix: 'Z1-R1', route: 'Route 1 - Dapiton Sideblock', no: 7, name: 'Nicor, Jose',        clusterId: 'cluster-z1-r1-dapiton-2', lat: 8.370650, lng: 124.852283, ddm: "8° 22.2390' N, 124° 51.1370' E", houseLocation: 'Along Barangay Road' },
    { zone: 'Zone 1', prefix: 'Z1-R1', route: 'Route 1 - Dapiton Sideblock', no: 8, name: 'Lumintad, Leo',      clusterId: 'cluster-z1-r1-dapiton-2', lat: 8.370650, lng: 124.852283, ddm: "8° 22.2390' N, 124° 51.1370' E", houseLocation: 'Along Barangay Road' },
    // Zone 2 · Route 1 - Tinga Area — Cluster 1 (Blue): 8° 22.0530' N, 124° 50.7450' E => 8.367550, 124.845750
    { zone: 'Zone 2', prefix: 'Z2-R1', route: 'Route 1 - Tinga Area',        no: 1, name: 'Tinga, Jeany',       clusterId: 'cluster-z2-r1-tinga-1',   lat: 8.367550, lng: 124.845750, ddm: "8° 22.0530' N, 124° 50.7450' E", houseLocation: 'Along NIA canal, Outside BRCI' },
    { zone: 'Zone 2', prefix: 'Z2-R1', route: 'Route 1 - Tinga Area',        no: 2, name: 'Gonida, Analyn',     clusterId: 'cluster-z2-r1-tinga-1',   lat: 8.367550, lng: 124.845750, ddm: "8° 22.0530' N, 124° 50.7450' E", houseLocation: 'Along NIA canal, Outside BRCI' },
    { zone: 'Zone 2', prefix: 'Z2-R1', route: 'Route 1 - Tinga Area',        no: 3, name: 'Escol, Rolando',     clusterId: 'cluster-z2-r1-tinga-1',   lat: 8.367550, lng: 124.845750, ddm: "8° 22.0530' N, 124° 50.7450' E", houseLocation: 'Along NIA canal, Outside BRCI' },
    // Zone 2 · Route 2 - National Highway going Traffic Light (5 Individual Standalone Water Meters)
    { zone: 'Zone 2', prefix: 'Z2-R2', route: 'Route 2 - National Highway going Traffic Light', no: 4, name: 'Martinez, Zaldy (Eatery)', clusterId: null, lat: 8.373317, lng: 124.848733, ddm: "8° 22.3990' N, 124° 50.9240' E", houseLocation: 'Along National Highway' },
    { zone: 'Zone 2', prefix: 'Z2-R2', route: 'Route 2 - National Highway going Traffic Light', no: 5, name: 'Magabang, Adelaida',       clusterId: null, lat: 8.373883, lng: 124.847833, ddm: "8° 22.4330' N, 124° 50.8700' E", houseLocation: 'Along National Highway' },
    { zone: 'Zone 2', prefix: 'Z2-R2', route: 'Route 2 - National Highway going Traffic Light', no: 6, name: 'Abasolo, Lilian',          clusterId: null, lat: 8.374067, lng: 124.847533, ddm: "8° 22.4440' N, 124° 50.8520' E", houseLocation: 'Along National Highway' },
    { zone: 'Zone 2', prefix: 'Z2-R2', route: 'Route 2 - National Highway going Traffic Light', no: 7, name: 'Santos, Robert',           clusterId: null, lat: 8.374117, lng: 124.847417, ddm: "8° 22.4470' N, 124° 50.8450' E", houseLocation: 'Along National Highway' },
    { zone: 'Zone 2', prefix: 'Z2-R2', route: 'Route 2 - National Highway going Traffic Light', no: 8, name: 'Quiño, Rogelio',           clusterId: null, lat: 8.374250, lng: 124.847300, ddm: "8° 22.4550' N, 124° 50.8380' E", houseLocation: 'Along National Highway' },
    // Zone 2 · Route 3 - Purok Center Area — Cluster (Yellow): 8° 22.4090' N, 124° 50.8310' E => 8.373483, 124.847183
    { zone: 'Zone 2', prefix: 'Z2-R3', route: 'Route 3 - Purok Center Area', no: 9,  name: 'Balcos, Vicente',   clusterId: 'cluster-z2-r3-purokcenter-1', lat: 8.373483, lng: 124.847183, ddm: "8° 22.4090' N, 124° 50.8310' E", houseLocation: 'Along Barangay Road' },
    { zone: 'Zone 2', prefix: 'Z2-R3', route: 'Route 3 - Purok Center Area', no: 10, name: 'Emata, Agustin',    clusterId: 'cluster-z2-r3-purokcenter-1', lat: 8.373483, lng: 124.847183, ddm: "8° 22.4090' N, 124° 50.8310' E", houseLocation: 'Along Barangay Road' },
    { zone: 'Zone 2', prefix: 'Z2-R3', route: 'Route 3 - Purok Center Area', no: 11, name: 'Lomoljo, Charlito', clusterId: 'cluster-z2-r3-purokcenter-1', lat: 8.373483, lng: 124.847183, ddm: "8° 22.4090' N, 124° 50.8310' E", houseLocation: 'Along Barangay Road' }
  ];

  async function seedRoute1DapitonIfMissing(force = false) {
    if (!window.db) return false;
    await window.db.ready();

    const FLAG_KEY = 'dicklum_compass_routes_pinned_v3';
    if (!force && localStorage.getItem(FLAG_KEY) === 'true') {
      return false;
    }

    await window.db.addZone('Zone 1');
    await window.db.addZone('Zone 2');

    // Insert all Clustered Water Meter Manifolds (never overwrites user-moved pins)
    for (const cl of ROUTE_1_CLUSTERS) {
      const existingCl = await window.db.get('clusters', cl.id);
      if (!existingCl || force) {
        await window.db.put('clusters', cl);
      }
    }

    // Insert Consumers + Water Meters (Clustered or Individual Standalone)
    for (const item of ROUTE_1_ACCOUNTS) {
      const pad = String(item.no).padStart(3, '0');
      const slug = item.prefix.toLowerCase();
      const consumerId = `c-${slug}-${pad}`;
      const meterId = `m-${slug}-${pad}`;
      const accountNo = `DWA-${item.prefix}-${pad}`;
      const meterNo = `WM-${item.prefix}-${pad}`;
      const isClustered = Boolean(item.clusterId);

      const existingConsumer = await window.db.get('consumers', consumerId);
      if (!existingConsumer || force) {
        await window.db.put('consumers', {
          id: consumerId,
          accountNo,
          name: item.name,
          address: `${item.route} (${item.houseLocation}), ${item.zone}, Diclum`,
          zone: item.zone,
          contact: '',
          status: 'Active',
          householdLat: null,
          householdLng: null,
          notes: `House Location: ${item.houseLocation} | Compass Meter Coords: ${item.ddm}`,
          reminders: `${item.route} • ${item.houseLocation}`,
          createdAt: '2026-11-24T13:00:00Z'
        });
      }

      const existingMeter = await window.db.get('meters', meterId);
      if (!existingMeter || force) {
        await window.db.put('meters', {
          id: meterId,
          meterNo,
          consumerId,
          ownerName: item.name,
          zone: item.zone,
          isClustered,
          clusterId: isClustered ? item.clusterId : null,
          meterLat: item.lat,
          meterLng: item.lng,
          initialReading: 0,
          status: 'Active',
          notes: `${item.route} • ${item.ddm} • House: ${item.houseLocation}`,
          createdAt: '2026-11-24T13:00:00Z'
        });
      }
    }

    localStorage.setItem(FLAG_KEY, 'true');
    return true;
  }

  window.CompassCoords = {
    parse: parseCompassCoordinates,
    formatDDM: formatDecimalToDDM,
    ROUTE_1_CLUSTERS,
    ROUTE_1_ACCOUNTS,
    seedRoute1DapitonIfMissing
  };
})(window);
