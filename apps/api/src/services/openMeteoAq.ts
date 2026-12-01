import { computeIndianNaqi } from '@kulo/shared';
import { findContainingDelhiWard, loadDelhiGisBundle } from '../db/delhiGisLoader.js';

export interface ExternalAqGridPoint {
  id: string;
  label: string;
  wardId: string;
  wardNumber: string;
  wardName: string;
  jurisdiction: string;
  lat: number;
  lng: number;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  o3: number | null;
  so2: number | null;
  co: number | null;
  nh3: number | null;
  aqi: number | null;
  aqiCategory: string;
  observedAt: string;
  source: string;
  attribution: string;
  status: 'EXTERNAL' | 'UNAVAILABLE';
  classification: 'MODELLED' | 'FORECAST';
}

export interface LiveExternalAqSnapshot {
  cityId: string;
  status: 'EXTERNAL' | 'UNAVAILABLE';
  observedAt: string;
  source: string;
  attribution: string;
  note: string;
  points: ExternalAqGridPoint[];
}

export interface ExternalAqTimelineFrame {
  timestamp: string;
  isForecast: boolean;
  classification: 'MODELLED' | 'FORECAST';
  points: ExternalAqGridPoint[];
}

export interface ExternalAqTimelineSnapshot {
  cityId: string;
  status: 'EXTERNAL' | 'UNAVAILABLE';
  source: string;
  attribution: string;
  note: string;
  nh3Available: boolean;
  frames: ExternalAqTimelineFrame[];
}

const DELHI_GRID_ANCHORS = [
  { id: 'ext-cams-cp', label: 'Connaught Place (NDMC)', lat: 28.6315, lng: 77.2167 },
  { id: 'ext-cams-anand', label: 'Anand Vihar (East Delhi)', lat: 28.6502, lng: 77.3145 },
  { id: 'ext-cams-ito', label: 'ITO / Central Delhi', lat: 28.6289, lng: 77.2435 },
  { id: 'ext-cams-rkpuram', label: 'R.K. Puram (South Delhi)', lat: 28.5655, lng: 77.1815 },
  { id: 'ext-cams-punjabi', label: 'Punjabi Bagh (West Delhi)', lat: 28.6692, lng: 77.1242 },
  { id: 'ext-cams-okhla', label: 'Okhla Phase-2 (South-East)', lat: 28.5315, lng: 77.2742 },
  { id: 'ext-cams-dwarka', label: 'Dwarka Sector 10 (South-West)', lat: 28.5812, lng: 77.0604 },
  { id: 'ext-cams-rohini', label: 'Rohini Sector 7 (North-West)', lat: 28.7145, lng: 77.1165 },
  { id: 'ext-cams-narela', label: 'Narela / Bawana (North)', lat: 28.7985, lng: 77.0435 },
  { id: 'ext-cams-civil', label: 'Civil Lines (North Central)', lat: 28.6815, lng: 77.2245 },
  { id: 'ext-cams-karol', label: 'Karol Bagh (Central West)', lat: 28.6518, lng: 77.1905 },
  { id: 'ext-cams-cantt', label: 'Delhi Cantonment', lat: 28.5955, lng: 77.1315 },
];

let cachedSnapshot: { expiresAt: number; data: LiveExternalAqSnapshot } | null = null;
let cachedTimeline: { expiresAt: number; data: ExternalAqTimelineSnapshot } | null = null;

export async function fetchLiveDelhiExternalAq(enableLive: boolean): Promise<LiveExternalAqSnapshot> {
  if (cachedSnapshot && cachedSnapshot.expiresAt > Date.now()) {
    return cachedSnapshot.data;
  }

  const nowIso = new Date().toISOString();
  if (!enableLive) {
    return {
      cityId: 'city-delhi',
      status: 'UNAVAILABLE',
      observedAt: nowIso,
      source: 'Open-Meteo / Copernicus CAMS Air Quality API',
      attribution: 'Air quality forecast/assimilation by Open-Meteo.com / CAMS (disabled in config)',
      note: 'ENABLE_LIVE_WEATHER is false; external live atmospheric model feed is disabled.',
      points: [],
    };
  }

  try {
    const gis = loadDelhiGisBundle();
    const lats = DELHI_GRID_ANCHORS.map((a) => a.lat).join(',');
    const lngs = DELHI_GRID_ANCHORS.map((a) => a.lng).join(',');
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lngs}&current=pm10,pm2_5,nitrogen_dioxide,ozone,carbon_monoxide,sulphur_dioxide`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) throw new Error(`Open-Meteo AQ HTTP ${res.status}`);

    const raw = (await res.json()) as Array<{
      current?: {
        time?: string;
        pm2_5?: number;
        pm10?: number;
        nitrogen_dioxide?: number;
        ozone?: number;
        sulphur_dioxide?: number;
        carbon_monoxide?: number;
      };
    }>;

    const list = Array.isArray(raw) ? raw : [raw];
    const points: ExternalAqGridPoint[] = DELHI_GRID_ANCHORS.map((anchor, idx) => {
      const ward = findContainingDelhiWard(anchor.lat, anchor.lng, gis.wards);
      const cur = list[idx]?.current ?? {};
      const obsIso = cur.time ? new Date(cur.time + ':00Z').toISOString() : nowIso;
      const pm25 = cur.pm2_5 !== undefined ? Number(cur.pm2_5.toFixed(1)) : null;
      const pm10 = cur.pm10 !== undefined ? Number(cur.pm10.toFixed(1)) : null;
      const no2 = cur.nitrogen_dioxide !== undefined ? Number(cur.nitrogen_dioxide.toFixed(1)) : null;
      const o3 = cur.ozone !== undefined ? Number(cur.ozone.toFixed(1)) : null;
      const so2 = cur.sulphur_dioxide !== undefined ? Number(cur.sulphur_dioxide.toFixed(1)) : null;
      const co = cur.carbon_monoxide !== undefined ? Number((cur.carbon_monoxide / 1000).toFixed(2)) : null;
      const naqi = computeIndianNaqi({ PM2_5: pm25, PM10: pm10, NO2: no2, O3: o3, SO2: so2, CO: co }, 'MODELLED');

      return {
        id: anchor.id,
        label: anchor.label,
        wardId: ward.properties.id,
        wardNumber: ward.properties.ward_number,
        wardName: ward.properties.name,
        jurisdiction: ward.properties.jurisdiction,
        lat: anchor.lat,
        lng: anchor.lng,
        pm25,
        pm10,
        no2,
        o3,
        so2,
        co,
        nh3: null,
        aqi: naqi.aqiValue,
        aqiCategory: naqi.category,
        observedAt: obsIso,
        source: 'Open-Meteo / CAMS Atmospheric Model',
        attribution: 'Open-Meteo Air Quality API (Copernicus CAMS, CC BY 4.0)',
        status: 'EXTERNAL',
        classification: 'MODELLED',
      };
    });

    const snapshot: LiveExternalAqSnapshot = {
      cityId: 'city-delhi',
      status: 'EXTERNAL',
      observedAt: points[0]?.observedAt ?? nowIso,
      source: 'Open-Meteo / Copernicus CAMS Air Quality API',
      attribution: 'Air quality data by Open-Meteo.com / Copernicus CAMS (CC BY 4.0)',
      note: 'External regional atmospheric model grid (~10 km resolution). NH3 is unavailable from this feed. Distinct from ground KULO hardware sensors.',
      points,
    };

    cachedSnapshot = { expiresAt: Date.now() + 10 * 60 * 1000, data: snapshot };
    return snapshot;
  } catch (err) {
    return {
      cityId: 'city-delhi',
      status: 'UNAVAILABLE',
      observedAt: nowIso,
      source: 'Open-Meteo / Copernicus CAMS Air Quality API',
      attribution: 'Open-Meteo Air Quality API (CC BY 4.0)',
      note: `Live external AQ model unavailable (${err instanceof Error ? err.message : 'network error'}).`,
      points: [],
    };
  }
}

export async function fetchDelhiExternalAqTimeline(enableLive: boolean): Promise<ExternalAqTimelineSnapshot> {
  if (cachedTimeline && cachedTimeline.expiresAt > Date.now()) {
    return cachedTimeline.data;
  }

  if (!enableLive) {
    return {
      cityId: 'city-delhi',
      status: 'UNAVAILABLE',
      source: 'Open-Meteo / Copernicus CAMS Air Quality API',
      attribution: 'Open-Meteo Air Quality API (disabled in config)',
      note: 'ENABLE_LIVE_WEATHER is false; external atmospheric timeline and forecast are disabled.',
      nh3Available: false,
      frames: [],
    };
  }

  try {
    const gis = loadDelhiGisBundle();
    const lats = DELHI_GRID_ANCHORS.map((a) => a.lat).join(',');
    const lngs = DELHI_GRID_ANCHORS.map((a) => a.lng).join(',');
    const url =
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lngs}` +
      `&hourly=pm10,pm2_5,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide&past_days=1&forecast_days=2`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) throw new Error(`Open-Meteo AQ timeline HTTP ${res.status}`);

    const raw = (await res.json()) as Array<{
      hourly?: {
        time: string[];
        pm2_5: Array<number | null>;
        pm10: Array<number | null>;
        nitrogen_dioxide: Array<number | null>;
        ozone: Array<number | null>;
        sulphur_dioxide: Array<number | null>;
        carbon_monoxide: Array<number | null>;
      };
    }>;

    const list = Array.isArray(raw) ? raw : [raw];
    const times = list[0]?.hourly?.time ?? [];
    const nowMs = Date.now();
    const anchorWards = DELHI_GRID_ANCHORS.map((a) => findContainingDelhiWard(a.lat, a.lng, gis.wards));

    const frames: ExternalAqTimelineFrame[] = times.map((t, tIdx) => {
      const tsIso = new Date(t + ':00Z').toISOString();
      const isForecast = Date.parse(tsIso) > nowMs;
      const classification: 'MODELLED' | 'FORECAST' = isForecast ? 'FORECAST' : 'MODELLED';

      const points: ExternalAqGridPoint[] = DELHI_GRID_ANCHORS.map((anchor, idx) => {
        const h = list[idx]?.hourly;
        const ward = anchorWards[idx];
        const pm25 = h?.pm2_5?.[tIdx] !== null && h?.pm2_5?.[tIdx] !== undefined ? Number(h.pm2_5[tIdx]!.toFixed(1)) : null;
        const pm10 = h?.pm10?.[tIdx] !== null && h?.pm10?.[tIdx] !== undefined ? Number(h.pm10[tIdx]!.toFixed(1)) : null;
        const no2 = h?.nitrogen_dioxide?.[tIdx] !== null && h?.nitrogen_dioxide?.[tIdx] !== undefined ? Number(h.nitrogen_dioxide[tIdx]!.toFixed(1)) : null;
        const o3 = h?.ozone?.[tIdx] !== null && h?.ozone?.[tIdx] !== undefined ? Number(h.ozone[tIdx]!.toFixed(1)) : null;
        const so2 = h?.sulphur_dioxide?.[tIdx] !== null && h?.sulphur_dioxide?.[tIdx] !== undefined ? Number(h.sulphur_dioxide[tIdx]!.toFixed(1)) : null;
        const co = h?.carbon_monoxide?.[tIdx] !== null && h?.carbon_monoxide?.[tIdx] !== undefined ? Number((h.carbon_monoxide[tIdx]! / 1000).toFixed(2)) : null;
        const naqi = computeIndianNaqi({ PM2_5: pm25, PM10: pm10, NO2: no2, O3: o3, SO2: so2, CO: co }, classification);

        return {
          id: anchor.id,
          label: anchor.label,
          wardId: ward.properties.id,
          wardNumber: ward.properties.ward_number,
          wardName: ward.properties.name,
          jurisdiction: ward.properties.jurisdiction,
          lat: anchor.lat,
          lng: anchor.lng,
          pm25,
          pm10,
          no2,
          o3,
          so2,
          co,
          nh3: null,
          aqi: naqi.aqiValue,
          aqiCategory: naqi.category,
          observedAt: tsIso,
          source: 'Open-Meteo / CAMS Atmospheric Model',
          attribution: 'Open-Meteo Air Quality API (Copernicus CAMS, CC BY 4.0)',
          status: 'EXTERNAL',
          classification,
        };
      });

      return { timestamp: tsIso, isForecast, classification, points };
    });

    const out: ExternalAqTimelineSnapshot = {
      cityId: 'city-delhi',
      status: 'EXTERNAL',
      source: 'Open-Meteo / Copernicus CAMS Air Quality API',
      attribution: 'Open-Meteo Air Quality API (Copernicus CAMS, CC BY 4.0)',
      note: '24h past modelled analysis and 48h forward forecast across 12 Delhi coordinates. NH3 is unavailable from this source.',
      nh3Available: false,
      frames,
    };

    cachedTimeline = { expiresAt: Date.now() + 15 * 60 * 1000, data: out };
    return out;
  } catch (err) {
    return {
      cityId: 'city-delhi',
      status: 'UNAVAILABLE',
      source: 'Open-Meteo / Copernicus CAMS Air Quality API',
      attribution: 'Open-Meteo Air Quality API (CC BY 4.0)',
      note: `External AQ timeline unavailable (${err instanceof Error ? err.message : 'network error'}).`,
      nh3Available: false,
      frames: [],
    };
  }
}
