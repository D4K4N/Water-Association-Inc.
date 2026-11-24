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

  // Exact Zone 1 · Route 1 - Dapiton Sideblock field sheet data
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
    }
  ];

  const ROUTE_1_ACCOUNTS = [
    // Cluster 1 (Blue): 8° 22.2220' N, 124° 51.1180' E => 8.370367, 124.851967
    { no: 1, name: 'Emata, Randy',       clusterId: 'cluster-z1-r1-dapiton-1', lat: 8.370367, lng: 124.851967, ddm: "8° 22.2220' N, 124° 51.1180' E", houseLocation: '150 m Down Alley' },
    { no: 2, name: 'Balistoy, Clemente', clusterId: 'cluster-z1-r1-dapiton-1', lat: 8.370367, lng: 124.851967, ddm: "8° 22.2220' N, 124° 51.1180' E", houseLocation: 'Along Barangay Road' },
    { no: 3, name: 'Vistal, Pedro',      clusterId: 'cluster-z1-r1-dapiton-1', lat: 8.370367, lng: 124.851967, ddm: "8° 22.2220' N, 124° 51.1180' E", houseLocation: 'Along Barangay Road' },
    // Cluster 2 (Yellow): 8° 22.2390' N, 124° 51.1370' E => 8.370650, 124.852283
    { no: 4, name: 'Dapiton, Lucita',    clusterId: 'cluster-z1-r1-dapiton-2', lat: 8.370650, lng: 124.852283, ddm: "8° 22.2390' N, 124° 51.1370' E", houseLocation: 'Along Barangay Road' },
    { no: 5, name: 'Dapiton, Lucio',     clusterId: 'cluster-z1-r1-dapiton-2', lat: 8.370650, lng: 124.852283, ddm: "8° 22.2390' N, 124° 51.1370' E", houseLocation: 'Along Barangay Road' },
    { no: 6, name: 'Tagud, Hilario',     clusterId: 'cluster-z1-r1-dapiton-2', lat: 8.370650, lng: 124.852283, ddm: "8° 22.2390' N, 124° 51.1370' E", houseLocation: 'Along Barangay Road' },
    { no: 7, name: 'Nicor, Jose',        clusterId: 'cluster-z1-r1-dapiton-2', lat: 8.370650, lng: 124.852283, ddm: "8° 22.2390' N, 124° 51.1370' E", houseLocation: 'Along Barangay Road' },
    { no: 8, name: 'Lumintad, Leo',      clusterId: 'cluster-z1-r1-dapiton-2', lat: 8.370650, lng: 124.852283, ddm: "8° 22.2390' N, 124° 51.1370' E", houseLocation: 'Along Barangay Road' }
  ];

  async function seedRoute1DapitonIfMissing(force = false) {
    if (!window.db) return false;
    await window.db.ready();

    const FLAG_KEY = 'dicklum_route1_dapiton_pinned_v1';
    if (!force && localStorage.getItem(FLAG_KEY) === 'true') {
      return false;
    }

    await window.db.addZone('Zone 1');

    // Insert the 2 Clustered Water Meter Manifolds
    for (const cl of ROUTE_1_CLUSTERS) {
      const existingCl = await window.db.get('clusters', cl.id);
      if (!existingCl || force) {
        await window.db.put('clusters', cl);
      }
    }

    // Insert the 8 Consumers + 8 Clustered Water Meters
    for (const item of ROUTE_1_ACCOUNTS) {
      const pad = String(item.no).padStart(3, '0');
      const consumerId = `c-z1-r1-${pad}`;
      const meterId = `m-z1-r1-${pad}`;
      const accountNo = `DWA-Z1-R1-${pad}`;
      const meterNo = `WM-Z1-R1-${pad}`;

      const existingConsumer = await window.db.get('consumers', consumerId);
      if (!existingConsumer || force) {
        await window.db.put('consumers', {
          id: consumerId,
          accountNo,
          name: item.name,
          address: `Route 1 - Dapiton Sideblock (${item.houseLocation}), Zone 1, Diclum`,
          zone: 'Zone 1',
          contact: '',
          status: 'Active',
          householdLat: null,
          householdLng: null,
          notes: `House Location: ${item.houseLocation} | Compass Meter Coords: ${item.ddm}`,
          reminders: `Route 1 - Dapiton Sideblock • ${item.houseLocation}`,
          createdAt: '2026-11-24T11:15:00Z'
        });
      }

      const existingMeter = await window.db.get('meters', meterId);
      if (!existingMeter || force) {
        await window.db.put('meters', {
          id: meterId,
          meterNo,
          consumerId,
          ownerName: item.name,
          zone: 'Zone 1',
          isClustered: true,
          clusterId: item.clusterId,
          meterLat: item.lat,
          meterLng: item.lng,
          initialReading: 0,
          status: 'Active',
          notes: `Route 1 - Dapiton Sideblock • ${item.ddm} • House: ${item.houseLocation}`,
          createdAt: '2026-11-24T11:15:00Z'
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
