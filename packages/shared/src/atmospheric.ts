import type { DataClassification, ParameterCode } from './types.js';

export type HeatmapPollutant = 'PM2_5' | 'PM10' | 'NO2' | 'SO2' | 'CO' | 'O3' | 'NH3' | 'AQI';

export interface PollutantScaleBand {
  label: 'Low' | 'Moderate' | 'High' | 'Very High' | 'Extreme';
  min: number;
  max: number | null;
  color: string;
}

export interface PollutantScaleDefinition {
  code: HeatmapPollutant;
  label: string;
  unit: string;
  referenceStandard: string;
  bands: PollutantScaleBand[];
}

export const POLLUTANT_SCALES: Record<HeatmapPollutant, PollutantScaleDefinition> = {
  PM2_5: {
    code: 'PM2_5',
    label: 'PM2.5',
    unit: 'µg/m³',
    referenceStandard: 'CPCB Indian NAQI 24h breakpoints',
    bands: [
      { label: 'Low', min: 0, max: 30, color: '#0D9488' },
      { label: 'Moderate', min: 30, max: 60, color: '#EAB308' },
      { label: 'High', min: 60, max: 90, color: '#F97316' },
      { label: 'Very High', min: 90, max: 120, color: '#DC2626' },
      { label: 'Extreme', min: 120, max: null, color: '#7E22CE' },
    ],
  },
  PM10: {
    code: 'PM10',
    label: 'PM10',
    unit: 'µg/m³',
    referenceStandard: 'CPCB Indian NAQI 24h breakpoints',
    bands: [
      { label: 'Low', min: 0, max: 50, color: '#0D9488' },
      { label: 'Moderate', min: 50, max: 100, color: '#EAB308' },
      { label: 'High', min: 100, max: 250, color: '#F97316' },
      { label: 'Very High', min: 250, max: 350, color: '#DC2626' },
      { label: 'Extreme', min: 350, max: null, color: '#7E22CE' },
    ],
  },
  NO2: {
    code: 'NO2',
    label: 'NO2',
    unit: 'µg/m³',
    referenceStandard: 'CPCB Indian NAQI 24h breakpoints',
    bands: [
      { label: 'Low', min: 0, max: 40, color: '#0D9488' },
      { label: 'Moderate', min: 40, max: 80, color: '#EAB308' },
      { label: 'High', min: 80, max: 180, color: '#F97316' },
      { label: 'Very High', min: 180, max: 280, color: '#DC2626' },
      { label: 'Extreme', min: 280, max: null, color: '#7E22CE' },
    ],
  },
  SO2: {
    code: 'SO2',
    label: 'SO2',
    unit: 'µg/m³',
    referenceStandard: 'CPCB Indian NAQI 24h breakpoints',
    bands: [
      { label: 'Low', min: 0, max: 40, color: '#0D9488' },
      { label: 'Moderate', min: 40, max: 80, color: '#EAB308' },
      { label: 'High', min: 80, max: 380, color: '#F97316' },
      { label: 'Very High', min: 380, max: 800, color: '#DC2626' },
      { label: 'Extreme', min: 800, max: null, color: '#7E22CE' },
    ],
  },
  CO: {
    code: 'CO',
    label: 'CO',
    unit: 'mg/m³',
    referenceStandard: 'CPCB Indian NAQI 8h breakpoints',
    bands: [
      { label: 'Low', min: 0, max: 1.0, color: '#0D9488' },
      { label: 'Moderate', min: 1.0, max: 2.0, color: '#EAB308' },
      { label: 'High', min: 2.0, max: 10.0, color: '#F97316' },
      { label: 'Very High', min: 10.0, max: 17.0, color: '#DC2626' },
      { label: 'Extreme', min: 17.0, max: null, color: '#7E22CE' },
    ],
  },
  O3: {
    code: 'O3',
    label: 'O3',
    unit: 'µg/m³',
    referenceStandard: 'CPCB Indian NAQI 8h breakpoints',
    bands: [
      { label: 'Low', min: 0, max: 50, color: '#0D9488' },
      { label: 'Moderate', min: 50, max: 100, color: '#EAB308' },
      { label: 'High', min: 100, max: 168, color: '#F97316' },
      { label: 'Very High', min: 168, max: 208, color: '#DC2626' },
      { label: 'Extreme', min: 208, max: null, color: '#7E22CE' },
    ],
  },
  NH3: {
    code: 'NH3',
    label: 'NH3',
    unit: 'µg/m³',
    referenceStandard: 'CPCB Indian NAQI 24h breakpoints',
    bands: [
      { label: 'Low', min: 0, max: 200, color: '#0D9488' },
      { label: 'Moderate', min: 200, max: 400, color: '#EAB308' },
      { label: 'High', min: 400, max: 800, color: '#F97316' },
      { label: 'Very High', min: 800, max: 1200, color: '#DC2626' },
      { label: 'Extreme', min: 1200, max: null, color: '#7E22CE' },
    ],
  },
  AQI: {
    code: 'AQI',
    label: 'Indian NAQI',
    unit: 'index',
    referenceStandard: 'CPCB National Air Quality Index (0–500)',
    bands: [
      { label: 'Low', min: 0, max: 50, color: '#0D9488' },
      { label: 'Moderate', min: 51, max: 100, color: '#EAB308' },
      { label: 'High', min: 101, max: 200, color: '#F97316' },
      { label: 'Very High', min: 201, max: 300, color: '#DC2626' },
      { label: 'Extreme', min: 301, max: null, color: '#7E22CE' },
    ],
  },
};

export function colorForPollutantValue(pollutant: HeatmapPollutant, value: number | null): string {
  if (value === null || Number.isNaN(value)) return '#94A3B8';
  const bands = POLLUTANT_SCALES[pollutant].bands;
  for (const b of bands) {
    if (b.max === null || value <= b.max) return b.color;
  }
  return bands[bands.length - 1].color;
}

export interface IndianNaqiResult {
  calculable: boolean;
  aqiValue: number | null;
  category: 'Good' | 'Satisfactory' | 'Moderately Polluted' | 'Poor' | 'Very Poor' | 'Severe' | 'Unavailable';
  dominantPollutant: ParameterCode | null;
  subIndices: Partial<Record<ParameterCode, number>>;
  provisional: boolean;
  standard: string;
  caveat: string;
}

interface NaqiBp {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
}

const CPCB_NAQI_BPS: Partial<Record<ParameterCode, NaqiBp[]>> = {
  PM2_5: [
    { cLow: 0, cHigh: 30, iLow: 0, iHigh: 50 },
    { cLow: 30, cHigh: 60, iLow: 51, iHigh: 100 },
    { cLow: 60, cHigh: 90, iLow: 101, iHigh: 200 },
    { cLow: 90, cHigh: 120, iLow: 201, iHigh: 300 },
    { cLow: 120, cHigh: 250, iLow: 301, iHigh: 400 },
    { cLow: 250, cHigh: 500, iLow: 401, iHigh: 500 },
  ],
  PM10: [
    { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
    { cLow: 50, cHigh: 100, iLow: 51, iHigh: 100 },
    { cLow: 100, cHigh: 250, iLow: 101, iHigh: 200 },
    { cLow: 250, cHigh: 350, iLow: 201, iHigh: 300 },
    { cLow: 350, cHigh: 430, iLow: 301, iHigh: 400 },
    { cLow: 430, cHigh: 700, iLow: 401, iHigh: 500 },
  ],
  NO2: [
    { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
    { cLow: 40, cHigh: 80, iLow: 51, iHigh: 100 },
    { cLow: 80, cHigh: 180, iLow: 101, iHigh: 200 },
    { cLow: 180, cHigh: 280, iLow: 201, iHigh: 300 },
    { cLow: 280, cHigh: 400, iLow: 301, iHigh: 400 },
    { cLow: 400, cHigh: 800, iLow: 401, iHigh: 500 },
  ],
  O3: [
    { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
    { cLow: 50, cHigh: 100, iLow: 51, iHigh: 100 },
    { cLow: 100, cHigh: 168, iLow: 101, iHigh: 200 },
    { cLow: 168, cHigh: 208, iLow: 201, iHigh: 300 },
    { cLow: 208, cHigh: 748, iLow: 301, iHigh: 400 },
    { cLow: 748, cHigh: 1200, iLow: 401, iHigh: 500 },
  ],
  CO: [
    { cLow: 0, cHigh: 1.0, iLow: 0, iHigh: 50 },
    { cLow: 1.0, cHigh: 2.0, iLow: 51, iHigh: 100 },
    { cLow: 2.0, cHigh: 10.0, iLow: 101, iHigh: 200 },
    { cLow: 10.0, cHigh: 17.0, iLow: 201, iHigh: 300 },
    { cLow: 17.0, cHigh: 34.0, iLow: 301, iHigh: 400 },
    { cLow: 34.0, cHigh: 60.0, iLow: 401, iHigh: 500 },
  ],
  SO2: [
    { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
    { cLow: 40, cHigh: 80, iLow: 51, iHigh: 100 },
    { cLow: 80, cHigh: 380, iLow: 101, iHigh: 200 },
    { cLow: 380, cHigh: 800, iLow: 201, iHigh: 300 },
    { cLow: 800, cHigh: 1600, iLow: 301, iHigh: 400 },
    { cLow: 1600, cHigh: 2600, iLow: 401, iHigh: 500 },
  ],
  NH3: [
    { cLow: 0, cHigh: 200, iLow: 0, iHigh: 50 },
    { cLow: 200, cHigh: 400, iLow: 51, iHigh: 100 },
    { cLow: 400, cHigh: 800, iLow: 101, iHigh: 200 },
    { cLow: 800, cHigh: 1200, iLow: 201, iHigh: 300 },
    { cLow: 1200, cHigh: 1800, iLow: 301, iHigh: 400 },
    { cLow: 1800, cHigh: 2500, iLow: 401, iHigh: 500 },
  ],
};

function computeSubIndex(val: number, bps: NaqiBp[]): number {
  const clamped = Math.max(0, val);
  for (const bp of bps) {
    if (clamped <= bp.cHigh) {
      return Math.round(((bp.iHigh - bp.iLow) / (bp.cHigh - bp.cLow)) * (clamped - bp.cLow) + bp.iLow);
    }
  }
  return 500;
}

export function naqiCategory(aqi: number): IndianNaqiResult['category'] {
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Satisfactory';
  if (aqi <= 200) return 'Moderately Polluted';
  if (aqi <= 300) return 'Poor';
  if (aqi <= 400) return 'Very Poor';
  return 'Severe';
}

export function computeIndianNaqi(
  concentrations: Partial<Record<ParameterCode, number | null>>,
  classification: DataClassification
): IndianNaqiResult {
  const subIndices: Partial<Record<ParameterCode, number>> = {};
  let maxAqi = -1;
  let dominant: ParameterCode | null = null;

  (Object.keys(CPCB_NAQI_BPS) as ParameterCode[]).forEach((p) => {
    const val = concentrations[p];
    const bps = CPCB_NAQI_BPS[p];
    if (val !== null && val !== undefined && !Number.isNaN(val) && bps) {
      const si = computeSubIndex(val, bps);
      subIndices[p] = si;
      if (si > maxAqi) {
        maxAqi = si;
        dominant = p;
      }
    }
  });

  const count = Object.keys(subIndices).length;
  const hasPm = subIndices.PM2_5 !== undefined || subIndices.PM10 !== undefined;

  if (count === 0 || maxAqi < 0) {
    return {
      calculable: false,
      aqiValue: null,
      category: 'Unavailable',
      dominantPollutant: null,
      subIndices: {},
      provisional: true,
      standard: 'CPCB Indian National Air Quality Index (NAQI)',
      caveat: 'No valid outdoor pollutant readings available for NAQI sub-index calculation.',
    };
  }

  const provisional = !(count >= 3 && hasPm);
  return {
    calculable: true,
    aqiValue: maxAqi,
    category: naqiCategory(maxAqi),
    dominantPollutant: dominant,
    subIndices,
    provisional,
    standard: 'CPCB Indian National Air Quality Index (NAQI)',
    caveat: `${classification} input · ${
      provisional
        ? `Provisional (${count} pollutant(s); official CPCB NAQI requires ≥3 pollutants including PM2.5 or PM10).`
        : `Meets ≥3 pollutant rule (${count} sub-indices).`
    }`,
  };
}

export interface SpatialPointInput {
  id: string;
  lat: number;
  lng: number;
  value: number;
}

export interface IdwGridCell {
  id: string;
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
  centerLat: number;
  centerLng: number;
  value: number;
  nearestDistanceKm: number;
  contributingStations: number;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  classification: 'INTERPOLATED';
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Inverse Distance Weighting (IDW, power=2) spatial interpolation over a geographic grid.
 * Cells beyond `maxRadiusKm` from any input point are omitted rather than extrapolated.
 */
export function interpolateIdwGrid(params: {
  points: SpatialPointInput[];
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  rows?: number;
  cols?: number;
  power?: number;
  maxRadiusKm?: number;
}): IdwGridCell[] {
  const { points, bounds, rows = 16, cols = 16, power = 2, maxRadiusKm = 10 } = params;
  if (points.length === 0) return [];

  const latStep = (bounds.maxLat - bounds.minLat) / rows;
  const lngStep = (bounds.maxLng - bounds.minLng) / cols;
  const cells: IdwGridCell[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const minLat = bounds.minLat + r * latStep;
      const maxLat = minLat + latStep;
      const minLng = bounds.minLng + c * lngStep;
      const maxLng = minLng + lngStep;
      const centerLat = (minLat + maxLat) / 2;
      const centerLng = (minLng + maxLng) / 2;

      let weightSum = 0;
      let weightedVal = 0;
      let minDist = Infinity;
      let withinRadius = 0;

      for (const pt of points) {
        const d = haversineKm(centerLat, centerLng, pt.lat, pt.lng);
        if (d < minDist) minDist = d;
        if (d <= maxRadiusKm) {
          withinRadius++;
          const w = 1 / Math.pow(Math.max(d, 0.25), power);
          weightSum += w;
          weightedVal += w * pt.value;
        }
      }

      if (withinRadius === 0 || weightSum === 0) continue;

      const value = Number((weightedVal / weightSum).toFixed(1));
      const confidence: IdwGridCell['confidence'] =
        minDist <= 2.5 && withinRadius >= 2 ? 'HIGH' : minDist <= 5.5 ? 'MEDIUM' : 'LOW';

      cells.push({
        id: `idw-${r}-${c}`,
        minLat,
        minLng,
        maxLat,
        maxLng,
        centerLat: Number(centerLat.toFixed(5)),
        centerLng: Number(centerLng.toFixed(5)),
        value,
        nearestDistanceKm: Number(minDist.toFixed(2)),
        contributingStations: withinRadius,
        confidence,
        classification: 'INTERPOLATED',
      });
    }
  }

  return cells;
}

export interface DownwindCorridor {
  originId: string;
  originName: string;
  originLat: number;
  originLng: number;
  concentration: number;
  pollutant: string;
  unit: string;
  windSpeedKmh: number;
  windFromDeg: number;
  downwindBearingDeg: number;
  reachKm: number;
  halfAngleDeg: number;
  polygonCoordinates: number[][][];
  assumptions: string;
}

function projectPoint(lat: number, lng: number, bearingDeg: number, distKm: number): [number, number] {
  const rad = (bearingDeg * Math.PI) / 180;
  const dLat = (distKm * Math.cos(rad)) / 111.32;
  const dLng = (distKm * Math.sin(rad)) / (111.32 * Math.cos((lat * Math.PI) / 180));
  return [Number((lng + dLng).toFixed(5)), Number((lat + dLat).toFixed(5))];
}

/**
 * Level 2 Indicative Dispersion Corridor: geometric downwind sector wedge from an elevated location.
 * Explicitly NOT a validated Gaussian/Eulerian dispersion plume forecast.
 */
export function computeDownwindCorridor(params: {
  originId: string;
  originName: string;
  originLat: number;
  originLng: number;
  concentration: number;
  pollutant: string;
  unit: string;
  windSpeedKmh: number;
  windFromDeg: number;
}): DownwindCorridor {
  const downwindBearingDeg = (params.windFromDeg + 180) % 360;
  const reachKm = Number(Math.min(12, Math.max(2.5, params.windSpeedKmh * 0.75 + 2)).toFixed(1));
  const halfAngleDeg = params.windSpeedKmh < 5 ? 32 : 22;

  const arcPts: [number, number][] = [[params.originLng, params.originLat]];
  for (let a = -halfAngleDeg; a <= halfAngleDeg; a += 7) {
    arcPts.push(projectPoint(params.originLat, params.originLng, downwindBearingDeg + a, reachKm));
  }
  arcPts.push([params.originLng, params.originLat]);

  return {
    ...params,
    downwindBearingDeg,
    reachKm,
    halfAngleDeg,
    polygonCoordinates: [arcPts],
    assumptions: `Indicative downwind sector (${downwindBearingDeg.toFixed(0)}°, ±${halfAngleDeg}°, ${reachKm} km) derived from 10m wind vector (${params.windSpeedKmh} km/h from ${params.windFromDeg}°). Does not account for terrain, building canyons, or chemical decay.`,
  };
}

export interface WindRoseSector {
  sector: string;
  bearingDeg: number;
  count: number;
  pct: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
}

const COMPASS_16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function computeWindRose(samples: Array<{ speedKmh: number; directionDeg: number }>): WindRoseSector[] {
  const buckets = COMPASS_16.map((sector, idx) => ({
    sector,
    bearingDeg: idx * 22.5,
    speeds: [] as number[],
  }));

  for (const s of samples) {
    const norm = ((s.directionDeg % 360) + 360) % 360;
    const idx = Math.round(norm / 22.5) % 16;
    buckets[idx].speeds.push(s.speedKmh);
  }

  const total = Math.max(1, samples.length);
  return buckets.map((b) => ({
    sector: b.sector,
    bearingDeg: b.bearingDeg,
    count: b.speeds.length,
    pct: Number(((b.speeds.length / total) * 100).toFixed(1)),
    avgSpeedKmh: b.speeds.length
      ? Number((b.speeds.reduce((a, v) => a + v, 0) / b.speeds.length).toFixed(1))
      : 0,
    maxSpeedKmh: b.speeds.length ? Number(Math.max(...b.speeds).toFixed(1)) : 0,
  }));
}

export type FogCategory =
  | 'CLEAR'
  | 'MIST_HAZE'
  | 'MODERATE_FOG'
  | 'DENSE_FOG'
  | 'VERY_DENSE_SMOG_FOG';

export interface FogVisibilityInput {
  tempC: number | null;
  humidityPct: number | null;
  pm25UgM3: number | null;
  pm10UgM3?: number | null;
  windSpeedKmh?: number | null;
}

export interface FogVisibilityResult {
  calculable: boolean;
  dewPointC: number | null;
  dewPointSpreadC: number | null;
  estimatedVisibilityM: number | null;
  estimatedVisibilityKm: number | null;
  fogProbabilityPct: number | null;
  smogFogCouplingIndex: number | null;
  category: FogCategory;
  categoryLabel: string;
  imdBand: string;
  colorHex: string;
  advisory: string;
  methodologyNote: string;
}

/**
 * Computes Magnus-Tetens dew point, dew-point spread, IMD-aligned fog visibility
 * category, and smog-fog coupling risk from temperature, relative humidity,
 * PM2.5/PM10 aerosol loading, and 10m wind speed.
 */
export function computeFogVisibilityMetrics(input: FogVisibilityInput): FogVisibilityResult {
  const { tempC, humidityPct, pm25UgM3, pm10UgM3 = null, windSpeedKmh = null } = input;
  if (tempC === null || humidityPct === null || Number.isNaN(tempC) || Number.isNaN(humidityPct)) {
    return {
      calculable: false,
      dewPointC: null,
      dewPointSpreadC: null,
      estimatedVisibilityM: null,
      estimatedVisibilityKm: null,
      fogProbabilityPct: null,
      smogFogCouplingIndex: null,
      category: 'CLEAR',
      categoryLabel: 'Unavailable',
      imdBand: 'Insufficient meteorological telemetry',
      colorHex: '#64748b',
      advisory: 'Temperature and relative humidity sensors required for fog/visibility estimation.',
      methodologyNote: 'Requires valid Temperature (°C) and Relative Humidity (%) observations.',
    };
  }

  const rh = Math.min(100, Math.max(5, humidityPct));
  const a = 17.625;
  const b = 243.04;
  const gamma = Math.log(rh / 100) + (a * tempC) / (b + tempC);
  const dewPointC = Number(((b * gamma) / (a - gamma)).toFixed(1));
  const dewPointSpreadC = Number(Math.max(0, tempC - dewPointC).toFixed(1));

  // Hygroscopic growth factor f(RH) increases particulate light scattering sharply above 70% RH
  const pm25 = pm25UgM3 !== null && !Number.isNaN(pm25UgM3) ? Math.max(1, pm25UgM3) : 35;
  const pm10 = pm10UgM3 !== null && !Number.isNaN(pm10UgM3) ? Math.max(pm25, pm10UgM3) : pm25 * 1.7;
  const rhFactor = rh >= 95 ? 5.2 : rh >= 85 ? 2.6 + ((rh - 85) / 10) * 2.6 : rh >= 70 ? 1.25 + ((rh - 70) / 15) * 1.35 : 1.0;
  const windFactor = windSpeedKmh !== null && windSpeedKmh < 6 ? 1.35 : windSpeedKmh !== null && windSpeedKmh > 15 ? 0.72 : 1.0;

  // Koschmieder-inspired extinction coefficient b_ext (km^-1): aerosol scattering + water droplet condensation
  const dropletTerm = dewPointSpreadC <= 1.2 && rh >= 90 ? 5.5 : dewPointSpreadC <= 2.5 && rh >= 82 ? 2.4 : dewPointSpreadC <= 4.0 && rh >= 75 ? 0.8 : 0.05;
  const aerosolExt = (0.0038 * pm25 * rhFactor + 0.0011 * Math.max(0, pm10 - pm25)) * windFactor;
  const bExtKm = Math.max(0.18, aerosolExt + dropletTerm);
  const visibilityKmRaw = Math.min(12, Math.max(0.08, 3.912 / bExtKm));
  const estimatedVisibilityM = Math.round(visibilityKmRaw * 1000);
  const estimatedVisibilityKm = Number(visibilityKmRaw.toFixed(2));

  // Fog probability % based on dew-point spread, RH, and stagnation
  const spreadScore = Math.max(0, Math.min(1, (5.5 - dewPointSpreadC) / 5.0));
  const rhScore = Math.max(0, Math.min(1, (rh - 55) / 42));
  const calmBonus = windSpeedKmh !== null && windSpeedKmh < 7 ? 0.14 : 0;
  const fogProbabilityPct = Math.round(Math.min(99, (spreadScore * 0.55 + rhScore * 0.45 + calmBonus) * 100));

  // Smog-Fog coupling index (0-100): high when BOTH fog moisture AND high PM2.5 trap pollutants near surface
  const pmNorm = Math.min(1, pm25 / 150);
  const smogFogCouplingIndex = Math.round(Math.min(100, (fogProbabilityPct / 100) * 0.48 * 100 + pmNorm * 0.52 * 100));

  let category: FogCategory = 'CLEAR';
  let categoryLabel = 'Clear / Good Visibility';
  let imdBand = '> 2000 m';
  let colorHex = '#0D9488';
  let advisory = 'Normal surface visibility; standard dispersion monitoring.';

  if (estimatedVisibilityM < 200) {
    category = 'VERY_DENSE_SMOG_FOG';
    categoryLabel = 'Very Dense Smog-Fog';
    imdBand = '< 200 m (IMD Very Dense)';
    colorHex = '#7F1D1D';
    advisory = 'Severe visibility & aerosol-trapping hazard. Issue highway/aviation fog advisory and restrict outdoor school activity.';
  } else if (estimatedVisibilityM < 500) {
    category = 'DENSE_FOG';
    categoryLabel = 'Dense Fog';
    imdBand = '200–500 m (IMD Dense)';
    colorHex = '#DC2626';
    advisory = 'Dense fog / high hygroscopic haze. Traffic speed advisories and morning inversion alerts recommended.';
  } else if (estimatedVisibilityM < 1000) {
    category = 'MODERATE_FOG';
    categoryLabel = 'Moderate Fog';
    imdBand = '500–1000 m (IMD Moderate)';
    colorHex = '#D97706';
    advisory = 'Moderate fog / shallow radiation fog formation. Monitor dew-point convergence and morning rush-hour PM2.5.';
  } else if (estimatedVisibilityM < 2000) {
    category = 'MIST_HAZE';
    categoryLabel = 'Mist / Urban Haze';
    imdBand = '1000–2000 m (Mist / Haze)';
    colorHex = '#CA8A04';
    advisory = 'Elevated aerosol haze & moisture uptake reducing daytime visibility.';
  }

  return {
    calculable: true,
    dewPointC,
    dewPointSpreadC,
    estimatedVisibilityM,
    estimatedVisibilityKm,
    fogProbabilityPct,
    smogFogCouplingIndex,
    category,
    categoryLabel,
    imdBand,
    colorHex,
    advisory,
    methodologyNote:
      'Estimated via Magnus-Tetens dew point and Koschmieder hygroscopic extinction (PM2.5/PM10 + RH + 10m wind).',
  };
}
