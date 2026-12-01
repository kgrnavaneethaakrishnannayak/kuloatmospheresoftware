import { computeWindRose, type WindRoseSector } from '@kulo/shared';

export interface WindGridVector {
  id: string;
  row: number;
  col: number;
  lat: number;
  lng: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
  windGustsKmh: number | null;
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  surfacePressureHpa: number | null;
  precipitationMm: number | null;
  boundaryLayerHeightM: number | null;
}

export interface WindHourlyFrame {
  timestamp: string;
  isForecast: boolean;
  classification: 'MODELLED' | 'FORECAST';
  avgSpeedKmh: number;
  avgDirectionDeg: number;
  maxGustsKmh: number | null;
  avgBoundaryLayerHeightM: number | null;
  vectors: WindGridVector[];
}

export interface DelhiWindFieldSnapshot {
  cityId: string;
  status: 'LIVE' | 'UNAVAILABLE';
  classification: 'MODELLED' | 'FORECAST' | 'UNAVAILABLE';
  observedAt: string;
  source: string;
  attribution: string;
  resolutionNote: string;
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  current: {
    avgSpeedKmh: number | null;
    avgDirectionDeg: number | null;
    maxGustsKmh: number | null;
    avgTemperatureC: number | null;
    avgHumidityPct: number | null;
    avgPressureHpa: number | null;
    avgBoundaryLayerHeightM: number | null;
    precipitationMm: number | null;
    vectors: WindGridVector[];
  };
  windRose24h: WindRoseSector[];
  frames: WindHourlyFrame[];
}

const GRID_LATS = [28.45, 28.58, 28.71, 28.84];
const GRID_LNGS = [76.9, 77.04, 77.18, 77.32];

const GRID_COORDS: Array<{ id: string; row: number; col: number; lat: number; lng: number }> = [];
GRID_LATS.forEach((lat, row) => {
  GRID_LNGS.forEach((lng, col) => {
    GRID_COORDS.push({ id: `wind-${row}-${col}`, row, col, lat, lng });
  });
});

let cachedWind: { expiresAt: number; data: DelhiWindFieldSnapshot } | null = null;

function circularMeanDeg(degrees: number[]): number {
  if (degrees.length === 0) return 0;
  let sinSum = 0;
  let cosSum = 0;
  for (const d of degrees) {
    const r = (d * Math.PI) / 180;
    sinSum += Math.sin(r);
    cosSum += Math.cos(r);
  }
  const avg = (Math.atan2(sinSum, cosSum) * 180) / Math.PI;
  return Math.round((avg + 360) % 360);
}

export async function fetchDelhiWindField(enableLive: boolean): Promise<DelhiWindFieldSnapshot> {
  if (cachedWind && cachedWind.expiresAt > Date.now()) {
    return cachedWind.data;
  }

  const nowIso = new Date().toISOString();
  const bounds = { minLat: 28.4, maxLat: 28.88, minLng: 76.84, maxLng: 77.35 };

  if (!enableLive) {
    return {
      cityId: 'city-delhi',
      status: 'UNAVAILABLE',
      classification: 'UNAVAILABLE',
      observedAt: nowIso,
      source: 'Open-Meteo Meteorological Forecast API',
      attribution: 'Weather data by Open-Meteo.com (disabled in config)',
      resolutionNote: 'ENABLE_LIVE_WEATHER is false; wind vector grid unavailable.',
      bounds,
      current: {
        avgSpeedKmh: null,
        avgDirectionDeg: null,
        maxGustsKmh: null,
        avgTemperatureC: null,
        avgHumidityPct: null,
        avgPressureHpa: null,
        avgBoundaryLayerHeightM: null,
        precipitationMm: null,
        vectors: [],
      },
      windRose24h: [],
      frames: [],
    };
  }

  try {
    const lats = GRID_COORDS.map((c) => c.lat).join(',');
    const lngs = GRID_COORDS.map((c) => c.lng).join(',');
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m` +
      `&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,boundary_layer_height,temperature_2m,relative_humidity_2m,surface_pressure,precipitation` +
      `&past_days=1&forecast_days=2&timezone=GMT`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) throw new Error(`Open-Meteo Wind HTTP ${res.status}`);

    const raw = (await res.json()) as Array<{
      current?: {
        time?: string;
        temperature_2m?: number;
        relative_humidity_2m?: number;
        precipitation?: number;
        surface_pressure?: number;
        wind_speed_10m?: number;
        wind_direction_10m?: number;
        wind_gusts_10m?: number;
      };
      hourly?: {
        time: string[];
        wind_speed_10m: Array<number | null>;
        wind_direction_10m: Array<number | null>;
        wind_gusts_10m: Array<number | null>;
        boundary_layer_height: Array<number | null>;
        temperature_2m: Array<number | null>;
        relative_humidity_2m: Array<number | null>;
        surface_pressure: Array<number | null>;
        precipitation: Array<number | null>;
      };
    }>;

    const list = Array.isArray(raw) ? raw : [raw];
    const nowMs = Date.now();
    const times = list[0]?.hourly?.time ?? [];

    // Find closest hourly index to current time for current BLH
    let currentHourIdx = 0;
    let bestDiff = Infinity;
    times.forEach((t, i) => {
      const diff = Math.abs(Date.parse(t + ':00Z') - nowMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        currentHourIdx = i;
      }
    });

    const currentVectors: WindGridVector[] = GRID_COORDS.map((coord, idx) => {
      const item = list[idx];
      const c = item?.current ?? {};
      const h = item?.hourly;
      const blh = h?.boundary_layer_height?.[currentHourIdx] ?? null;
      return {
        id: coord.id,
        row: coord.row,
        col: coord.col,
        lat: coord.lat,
        lng: coord.lng,
        windSpeedKmh: Number((c.wind_speed_10m ?? 0).toFixed(1)),
        windDirectionDeg: Math.round(c.wind_direction_10m ?? 0),
        windGustsKmh: c.wind_gusts_10m !== undefined && c.wind_gusts_10m !== null ? Number(c.wind_gusts_10m.toFixed(1)) : null,
        temperatureC: c.temperature_2m !== undefined && c.temperature_2m !== null ? Number(c.temperature_2m.toFixed(1)) : null,
        relativeHumidityPct: c.relative_humidity_2m ?? null,
        surfacePressureHpa: c.surface_pressure ?? null,
        precipitationMm: c.precipitation ?? null,
        boundaryLayerHeightM: blh !== null ? Math.round(blh) : null,
      };
    });

    const frames: WindHourlyFrame[] = times.map((t, tIdx) => {
      const tsIso = new Date(t + ':00Z').toISOString();
      const isForecast = Date.parse(tsIso) > nowMs;
      const vectors: WindGridVector[] = GRID_COORDS.map((coord, gIdx) => {
        const h = list[gIdx]?.hourly;
        return {
          id: coord.id,
          row: coord.row,
          col: coord.col,
          lat: coord.lat,
          lng: coord.lng,
          windSpeedKmh: Number((h?.wind_speed_10m?.[tIdx] ?? 0).toFixed(1)),
          windDirectionDeg: Math.round(h?.wind_direction_10m?.[tIdx] ?? 0),
          windGustsKmh: h?.wind_gusts_10m?.[tIdx] !== null && h?.wind_gusts_10m?.[tIdx] !== undefined ? Number(h.wind_gusts_10m[tIdx]!.toFixed(1)) : null,
          temperatureC: h?.temperature_2m?.[tIdx] ?? null,
          relativeHumidityPct: h?.relative_humidity_2m?.[tIdx] ?? null,
          surfacePressureHpa: h?.surface_pressure?.[tIdx] ?? null,
          precipitationMm: h?.precipitation?.[tIdx] ?? null,
          boundaryLayerHeightM: h?.boundary_layer_height?.[tIdx] !== null && h?.boundary_layer_height?.[tIdx] !== undefined ? Math.round(h.boundary_layer_height[tIdx]!) : null,
        };
      });

      const avgSpeedKmh = Number(
        (vectors.reduce((a, v) => a + v.windSpeedKmh, 0) / Math.max(1, vectors.length)).toFixed(1)
      );
      const avgDirectionDeg = circularMeanDeg(vectors.map((v) => v.windDirectionDeg));
      const gusts = vectors.map((v) => v.windGustsKmh).filter((x): x is number => x !== null);
      const blhs = vectors.map((v) => v.boundaryLayerHeightM).filter((x): x is number => x !== null);

      return {
        timestamp: tsIso,
        isForecast,
        classification: isForecast ? 'FORECAST' : 'MODELLED',
        avgSpeedKmh,
        avgDirectionDeg,
        maxGustsKmh: gusts.length ? Math.max(...gusts) : null,
        avgBoundaryLayerHeightM: blhs.length ? Math.round(blhs.reduce((a, b) => a + b, 0) / blhs.length) : null,
        vectors,
      };
    });

    const past24Samples = frames
      .filter((f) => !f.isForecast)
      .slice(-24)
      .flatMap((f) => f.vectors.map((v) => ({ speedKmh: v.windSpeedKmh, directionDeg: v.windDirectionDeg })));

    const avg = (nums: Array<number | null>): number | null => {
      const valid = nums.filter((x): x is number => x !== null);
      return valid.length ? Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1)) : null;
    };

    const obsIso = list[0]?.current?.time ? new Date(list[0].current.time + ':00Z').toISOString() : nowIso;
    const gustsNow = currentVectors.map((v) => v.windGustsKmh).filter((x): x is number => x !== null);

    const snapshot: DelhiWindFieldSnapshot = {
      cityId: 'city-delhi',
      status: 'LIVE',
      classification: 'MODELLED',
      observedAt: obsIso,
      source: 'Open-Meteo Meteorological NWP Grid (4×4 Delhi)',
      attribution: 'Weather & wind model data by Open-Meteo.com (CC BY 4.0)',
      resolutionNote:
        'Gridded numerical weather prediction (~11 km regional resolution) across 16 Delhi coordinates. Local urban street-canyon turbulence is not resolved.',
      bounds,
      current: {
        avgSpeedKmh: avg(currentVectors.map((v) => v.windSpeedKmh)),
        avgDirectionDeg: circularMeanDeg(currentVectors.map((v) => v.windDirectionDeg)),
        maxGustsKmh: gustsNow.length ? Math.max(...gustsNow) : null,
        avgTemperatureC: avg(currentVectors.map((v) => v.temperatureC)),
        avgHumidityPct: avg(currentVectors.map((v) => v.relativeHumidityPct)),
        avgPressureHpa: avg(currentVectors.map((v) => v.surfacePressureHpa)),
        avgBoundaryLayerHeightM: avg(currentVectors.map((v) => v.boundaryLayerHeightM)),
        precipitationMm: avg(currentVectors.map((v) => v.precipitationMm)),
        vectors: currentVectors,
      },
      windRose24h: computeWindRose(past24Samples),
      frames,
    };

    cachedWind = { expiresAt: Date.now() + 10 * 60 * 1000, data: snapshot };
    return snapshot;
  } catch (err) {
    return {
      cityId: 'city-delhi',
      status: 'UNAVAILABLE',
      classification: 'UNAVAILABLE',
      observedAt: nowIso,
      source: 'Open-Meteo Meteorological Forecast API',
      attribution: 'Weather data by Open-Meteo.com',
      resolutionNote: `Live wind vector field unavailable (${err instanceof Error ? err.message : 'network error'}).`,
      bounds,
      current: {
        avgSpeedKmh: null,
        avgDirectionDeg: null,
        maxGustsKmh: null,
        avgTemperatureC: null,
        avgHumidityPct: null,
        avgPressureHpa: null,
        avgBoundaryLayerHeightM: null,
        precipitationMm: null,
        vectors: [],
      },
      windRose24h: [],
      frames: [],
    };
  }
}
