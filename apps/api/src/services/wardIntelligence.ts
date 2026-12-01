import type { DatabaseSync } from 'node:sqlite';
import {
  colorForPollutantValue,
  computeIndianNaqi,
  type DataClassification,
  type HeatmapPollutant,
} from '@kulo/shared';
import type { ConnectorEnvConfig } from './dataConnectors.js';
import { fetchLiveDelhiExternalAq } from './openMeteoAq.js';
import { fetchDelhiWindField } from './openMeteoWind.js';

export type WardCoverageState = 'VALID' | 'INSUFFICIENT' | 'STALE' | 'NO_DATA' | 'CRITICAL';
export type WardWindowKey = '1H' | '6H' | '24H' | '7D' | 'CUSTOM';

export interface WardIntelligenceRow {
  rank: number | null;
  wardId: string;
  wardNumber: string;
  wardName: string;
  zoneLabel: string;
  jurisdiction: string;
  gisSource: string | null;
  centroidLat: number;
  centroidLng: number;
  areaSqKm: number;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  o3: number | null;
  aqi: number | null;
  aqiCategory: string;
  prevPm25: number | null;
  deltaPm25: number | null;
  deltaPm25Pct: number | null;
  activeSensors: number;
  onlineSensors: number;
  totalOutdoorSensors: number;
  indoorBuildings: number;
  sampleCount: number;
  completenessPct: number;
  lastObservedAt: string | null;
  freshnessMinutes: number | null;
  alertCount: number;
  criticalAlertCount: number;
  persistentHotspotHours7d: number;
  coverageState: WardCoverageState;
  dataClassification: DataClassification | 'UNAVAILABLE';
  measurementSource: string;
  colorByMetric: Record<HeatmapPollutant, string>;
  evidenceSummary: string;
}

export interface RankingRuleResult {
  key: string;
  label: string;
  unit: string;
  ruleDescription: string;
  excludedWardsCount: number;
  entries: Array<{
    rank: number;
    wardId: string;
    wardNumber: string;
    wardName: string;
    zoneLabel: string;
    jurisdiction: string;
    metricValue: number;
    secondaryValue: number | null;
    unit: string;
    sampleCount: number;
    completenessPct: number;
    coverageState: WardCoverageState;
    dataClassification: DataClassification | 'UNAVAILABLE';
    detail: string;
  }>;
}

export interface ZoneComparisonRow {
  zoneLabel: string;
  jurisdiction: string;
  totalWards: number;
  contributingWards: number;
  unmonitoredWards: number;
  wardCoveragePct: number;
  sensorCount: number;
  onlineSensorCount: number;
  sensorDensityPer10SqKm: number;
  totalObservations: number;
  alertCount: number;
  avgPm25: number | null;
  medianPm25: number | null;
  maxPm25: number | null;
  avgPm10: number | null;
  medianPm10: number | null;
  maxPm10: number | null;
  avgNo2: number | null;
  avgAqi: number | null;
  delta24hPm25: number | null;
  trendDirection: 'IMPROVING' | 'DETERIORATING' | 'STABLE' | 'INSUFFICIENT_DATA';
  calculationNote: string;
}

export interface AttentionWardItem {
  wardId: string;
  wardNumber: string;
  wardName: string;
  zoneLabel: string;
  jurisdiction: string;
  indicatorType:
    | 'CRITICAL_POLLUTION'
    | 'RAPID_INCREASE'
    | 'PERSISTENT_HOTSPOT'
    | 'DATA_OUTAGE'
    | 'INADEQUATE_MONITORING'
    | 'IMPROVING_AIR_QUALITY';
  severity: 'CRITICAL' | 'WARNING' | 'ADVISORY' | 'INFORMATIONAL';
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  evidenceRank: number;
  metricLabel: string;
  metricValue: number | null;
  unit: string | null;
  thresholdRule: string;
  sampleCount: number;
  completenessPct: number;
  observedAt: string | null;
  sourceName: string;
  dataClassification: DataClassification | 'UNAVAILABLE';
  summary: string;
}

interface CacheEntry {
  expiresAt: number;
  payload: unknown;
}

const OVERVIEW_CACHE = new Map<string, CacheEntry>();

export function invalidateWardIntelligenceCache(): void {
  OVERVIEW_CACHE.clear();
}

function medianOf(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const val = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return Number(val.toFixed(1));
}

function round1(v: number | null): number | null {
  return v === null || !Number.isFinite(v) ? null : Number(v.toFixed(1));
}

function round2(v: number | null): number | null {
  return v === null || !Number.isFinite(v) ? null : Number(v.toFixed(2));
}

function resolveWindowBounds(windowKey: WardWindowKey, from?: string, to?: string): {
  currentStartIso: string;
  currentEndIso: string;
  prevStartIso: string;
  prevEndIso: string;
  windowHours: number;
  label: string;
} {
  const nowMs = Date.now();
  if (windowKey === 'CUSTOM' && from && to && !Number.isNaN(Date.parse(from)) && !Number.isNaN(Date.parse(to))) {
    const startMs = Math.min(Date.parse(from), Date.parse(to));
    const endMs = Math.max(Date.parse(from), Date.parse(to));
    const spanMs = Math.max(3600000, endMs - startMs);
    return {
      currentStartIso: new Date(startMs).toISOString(),
      currentEndIso: new Date(endMs).toISOString(),
      prevStartIso: new Date(startMs - spanMs).toISOString(),
      prevEndIso: new Date(startMs).toISOString(),
      windowHours: Number((spanMs / 3600000).toFixed(1)),
      label: `${new Date(startMs).toISOString().slice(0, 16)} → ${new Date(endMs).toISOString().slice(0, 16)}`,
    };
  }

  const hoursMap: Record<Exclude<WardWindowKey, 'CUSTOM'>, number> = {
    '1H': 1,
    '6H': 6,
    '24H': 24,
    '7D': 168,
  };
  const hours = hoursMap[windowKey === 'CUSTOM' ? '24H' : windowKey] ?? 24;
  // For instantaneous current ward state on short windows, floor observation lookup at 3h so 1H/3H stays responsive to cadence
  const effectiveHours = hours === 1 ? 3 : hours;
  const spanMs = effectiveHours * 3600000;
  return {
    currentStartIso: new Date(nowMs - spanMs).toISOString(),
    currentEndIso: new Date(nowMs).toISOString(),
    prevStartIso: new Date(nowMs - 2 * spanMs).toISOString(),
    prevEndIso: new Date(nowMs - spanMs).toISOString(),
    windowHours: hours,
    label: windowKey === '1H' ? 'Last 1 hour (3h cadence window)' : `Last ${hours} hours`,
  };
}

export async function buildWardIntelligenceOverview(params: {
  db: DatabaseSync;
  env: ConnectorEnvConfig;
  cityId: string;
  windowKey?: WardWindowKey;
  from?: string;
  to?: string;
  includeExternalCams?: boolean;
}) {
  const {
    db,
    env,
    cityId,
    windowKey = '24H',
    from,
    to,
    includeExternalCams = false,
  } = params;

  const cacheKey = `${cityId}|${windowKey}|${from ?? ''}|${to ?? ''}|${includeExternalCams}`;
  const cached = OVERVIEW_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload as ReturnType<typeof buildOverviewSyncWrapper>;
  }

  const bounds = resolveWindowBounds(windowKey, from, to);
  const nowMs = Date.now();
  const iso7d = new Date(nowMs - 168 * 3600000).toISOString();

  const wardsRaw = db
    .prepare(
      `SELECT id, ward_number, name, zone_label, jurisdiction, gis_source, centroid_lat, centroid_lng, area_sq_km
       FROM wards WHERE city_id = ? ORDER BY jurisdiction ASC, ward_number ASC`
    )
    .all(cityId) as Array<Record<string, unknown>>;

  const outdoorSensors = db
    .prepare(
      `SELECT id, ward_id, status, data_completeness_24h, last_seen
       FROM sensors WHERE city_id = ? AND environment_type = 'OUTDOOR'`
    )
    .all(cityId) as Array<{
    id: string;
    ward_id: string;
    status: string;
    data_completeness_24h: number;
    last_seen: string | null;
  }>;

  const sensorsByWard = new Map<string, typeof outdoorSensors>();
  for (const s of outdoorSensors) {
    const arr = sensorsByWard.get(s.ward_id) ?? [];
    arr.push(s);
    sensorsByWard.set(s.ward_id, arr);
  }

  const buildingCounts = new Map<string, number>();
  const bldgRows = db
    .prepare('SELECT ward_id, COUNT(*) as cnt FROM buildings WHERE city_id = ? GROUP BY ward_id')
    .all(cityId) as Array<{ ward_id: string; cnt: number }>;
  for (const r of bldgRows) buildingCounts.set(r.ward_id, Number(r.cnt));

  const alertMap = new Map<string, { total: number; critical: number }>();
  const alertRows = db
    .prepare(
      `SELECT entity_id,
        COUNT(*) as total,
        SUM(CASE WHEN severity = 'CRITICAL' THEN 1 ELSE 0 END) as critical
       FROM alerts
       WHERE city_id = ? AND scope = 'WARD' AND status IN ('OPEN','ACTIVE','ACKNOWLEDGED','IN_PROGRESS','UNDER_INVESTIGATION')
       GROUP BY entity_id`
    )
    .all(cityId) as Array<{ entity_id: string; total: number; critical: number }>;
  for (const a of alertRows) {
    alertMap.set(a.entity_id, { total: Number(a.total), critical: Number(a.critical ?? 0) });
  }

  // Current window outdoor observations aggregated by ward
  const curAgg = new Map<
    string,
    {
      pm25: number | null;
      pm10: number | null;
      no2: number | null;
      so2: number | null;
      co: number | null;
      o3: number | null;
      validCount: number;
      lastObservedAt: string | null;
    }
  >();

  const curRows = db
    .prepare(
      `SELECT s.ward_id as wardId,
        AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
        AVG(CASE WHEN o.parameter = 'PM10' THEN o.validated_value END) as pm10,
        AVG(CASE WHEN o.parameter = 'NO2' THEN o.validated_value END) as no2,
        AVG(CASE WHEN o.parameter = 'SO2' THEN o.validated_value END) as so2,
        AVG(CASE WHEN o.parameter = 'CO' THEN o.validated_value END) as co,
        AVG(CASE WHEN o.parameter = 'O3' THEN o.validated_value END) as o3,
        COUNT(o.validated_value) as validCount,
        MAX(o.observed_at) as lastObservedAt
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR'
         AND o.validated_value IS NOT NULL AND o.observed_at >= ? AND o.observed_at <= ?
       GROUP BY s.ward_id`
    )
    .all(cityId, bounds.currentStartIso, bounds.currentEndIso) as Array<Record<string, unknown>>;

  for (const r of curRows) {
    curAgg.set(String(r.wardId), {
      pm25: r.pm25 !== null ? Number(r.pm25) : null,
      pm10: r.pm10 !== null ? Number(r.pm10) : null,
      no2: r.no2 !== null ? Number(r.no2) : null,
      so2: r.so2 !== null ? Number(r.so2) : null,
      co: r.co !== null ? Number(r.co) : null,
      o3: r.o3 !== null ? Number(r.o3) : null,
      validCount: Number(r.validCount ?? 0),
      lastObservedAt: r.lastObservedAt ? String(r.lastObservedAt) : null,
    });
  }

  // Baseline comparison window (equivalent previous period)
  const prevAgg = new Map<string, { pm25: number | null; validHours: number }>();
  const prevRows = db
    .prepare(
      `SELECT s.ward_id as wardId,
        AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
        COUNT(DISTINCT CASE WHEN o.parameter = 'PM2_5' AND o.validated_value IS NOT NULL THEN substr(o.observed_at, 1, 13) END) as validHours
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR'
         AND o.validated_value IS NOT NULL AND o.observed_at >= ? AND o.observed_at < ?
       GROUP BY s.ward_id`
    )
    .all(cityId, bounds.prevStartIso, bounds.prevEndIso) as Array<Record<string, unknown>>;
  for (const r of prevRows) {
    prevAgg.set(String(r.wardId), {
      pm25: r.pm25 !== null ? Number(r.pm25) : null,
      validHours: Number(r.validHours ?? 0),
    });
  }

  // Persistent high-pollution hourly buckets over last 7 days per ward
  const persistentHoursMap = new Map<string, number>();
  const persistRows = db
    .prepare(
      `SELECT s.ward_id as wardId, COUNT(DISTINCT substr(o.observed_at, 1, 13)) as highHours
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.observed_at >= ?
         AND ((o.parameter = 'PM2_5' AND o.validated_value >= 90)
           OR (o.parameter = 'PM10' AND o.validated_value >= 250))
       GROUP BY s.ward_id`
    )
    .all(cityId, iso7d) as Array<{ wardId: string; highHours: number }>;
  for (const r of persistRows) persistentHoursMap.set(r.wardId, Number(r.highHours));

  // Current valid hours in current window per ward (for strict improvement/deterioration eligibility)
  const curValidHoursMap = new Map<string, number>();
  const curHourRows = db
    .prepare(
      `SELECT s.ward_id as wardId,
        COUNT(DISTINCT CASE WHEN o.parameter = 'PM2_5' AND o.validated_value IS NOT NULL THEN substr(o.observed_at, 1, 13) END) as validHours
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR'
         AND o.observed_at >= ? AND o.observed_at <= ?
       GROUP BY s.ward_id`
    )
    .all(cityId, bounds.currentStartIso, bounds.currentEndIso) as Array<{ wardId: string; validHours: number }>;
  for (const r of curHourRows) curValidHoursMap.set(r.wardId, Number(r.validHours));

  // Optional external CAMS context (only applied cleanly when requested, tagged MODELLED)
  const extByWard = new Map<
    string,
    {
      pm25: number | null;
      pm10: number | null;
      no2: number | null;
      so2: number | null;
      co: number | null;
      o3: number | null;
      aqi: number | null;
      aqiCategory: string;
      observedAt: string;
      source: string;
    }
  >();
  let extSourceStatus: string = 'NOT_APPLIED';
  let extSourceLabel = 'Ground Monitoring Network Only';
  if (includeExternalCams && cityId === 'city-delhi') {
    const ext = await fetchLiveDelhiExternalAq(env.enableLiveWeather);
    extSourceStatus = ext.status;
    extSourceLabel = ext.source;
    for (const pt of ext.points) {
      if (!extByWard.has(pt.wardId)) {
        extByWard.set(pt.wardId, {
          pm25: pt.pm25,
          pm10: pt.pm10,
          no2: pt.no2,
          so2: pt.so2,
          co: pt.co,
          o3: pt.o3,
          aqi: pt.aqi,
          aqiCategory: pt.aqiCategory,
          observedAt: pt.observedAt,
          source: pt.source,
        });
      }
    }
  }

  const baseClassification: DataClassification = env.demoMode ? 'DEMONSTRATION' : 'MEASURED';

  const rows: WardIntelligenceRow[] = wardsRaw.map((w) => {
    const wardId = String(w.id);
    const wardNumber = String(w.ward_number);
    const wardName = String(w.name);
    const zoneLabel = String(w.zone_label);
    const jurisdiction = String(w.jurisdiction ?? 'MCD');
    const gisSource = w.gis_source ? String(w.gis_source) : null;
    const centroidLat = Number(w.centroid_lat);
    const centroidLng = Number(w.centroid_lng);
    const areaSqKm = Number(w.area_sq_km ?? 0);

    const wSensors = sensorsByWard.get(wardId) ?? [];
    const totalOutdoorSensors = wSensors.length;
    const onlineSensors = wSensors.filter((s) => s.status === 'ONLINE').length;
    const activeSensors = wSensors.filter((s) => s.status === 'ONLINE' || s.status === 'DELAYED').length;
    const completenessPct =
      totalOutdoorSensors > 0
        ? Number((wSensors.reduce((acc, s) => acc + Number(s.data_completeness_24h ?? 0), 0) / totalOutdoorSensors).toFixed(1))
        : 0;
    const indoorBuildings = buildingCounts.get(wardId) ?? 0;

    const cur = curAgg.get(wardId);
    const prev = prevAgg.get(wardId);
    const al = alertMap.get(wardId) ?? { total: 0, critical: 0 };
    const persistHours = persistentHoursMap.get(wardId) ?? 0;

    // Determine whether this ward uses ground sensors or opt-in external CAMS grid
    const ext = includeExternalCams ? extByWard.get(wardId) : undefined;
    const usingExternal = totalOutdoorSensors === 0 && Boolean(ext);

    const pm25 = round1(cur?.pm25 ?? (usingExternal ? ext!.pm25 : null));
    const pm10 = round1(cur?.pm10 ?? (usingExternal ? ext!.pm10 : null));
    const no2 = round1(cur?.no2 ?? (usingExternal ? ext!.no2 : null));
    const so2 = round1(cur?.so2 ?? (usingExternal ? ext!.so2 : null));
    const co = round2(cur?.co ?? (usingExternal ? ext!.co : null));
    const o3 = round1(cur?.o3 ?? (usingExternal ? ext!.o3 : null));

    const prevPm25 = round1(prev?.pm25 ?? null);
    const deltaPm25 = pm25 !== null && prevPm25 !== null ? Number((pm25 - prevPm25).toFixed(1)) : null;
    const deltaPm25Pct =
      deltaPm25 !== null && prevPm25 !== null && prevPm25 > 0 ? Number(((deltaPm25 / prevPm25) * 100).toFixed(1)) : null;

    const lastObservedAt =
      cur?.lastObservedAt ??
      (usingExternal ? ext!.observedAt : null) ??
      wSensors
        .map((s) => s.last_seen)
        .filter((v): v is string => Boolean(v))
        .sort()
        .at(-1) ??
      null;

    const freshnessMinutes =
      lastObservedAt && !Number.isNaN(Date.parse(lastObservedAt))
        ? Math.max(0, Math.round((nowMs - Date.parse(lastObservedAt)) / 60000))
        : null;

    const sampleCount = cur?.validCount ?? (usingExternal ? 1 : 0);

    // Indian NAQI only computed when we have valid completeness (>=50% or external CAMS) and at least one pollutant
    const dataClass: DataClassification | 'UNAVAILABLE' = usingExternal
      ? 'MODELLED'
      : totalOutdoorSensors > 0 && sampleCount > 0
      ? baseClassification
      : 'UNAVAILABLE';

    const naqiEligible = (completenessPct >= 50 && sampleCount >= 2) || usingExternal;
    const naqiRes = naqiEligible
      ? computeIndianNaqi(
          {
            PM2_5: pm25,
            PM10: pm10,
            NO2: no2,
            SO2: so2,
            CO: co,
            O3: o3,
            NH3: null,
          },
          dataClass === 'UNAVAILABLE' ? 'DEMONSTRATION' : dataClass
        )
      : { aqiValue: null, category: 'Unavailable', dominantPollutant: null };

    const aqi = naqiRes.aqiValue;
    const aqiCategory = naqiRes.category;

    // Distinct coverage state rules
    let coverageState: WardCoverageState = 'NO_DATA';
    if (totalOutdoorSensors === 0) {
      coverageState = usingExternal ? 'VALID' : 'NO_DATA';
    } else if (sampleCount === 0 || (freshnessMinutes !== null && freshnessMinutes > 180)) {
      coverageState = 'STALE';
    } else if (completenessPct < 50 || sampleCount < 2) {
      coverageState = 'INSUFFICIENT';
    } else if ((pm25 !== null && pm25 >= 120) || (pm10 !== null && pm10 >= 350) || (aqi !== null && aqi >= 301) || al.critical > 0) {
      coverageState = 'CRITICAL';
    } else {
      coverageState = 'VALID';
    }

    // Visual colors per metric obeying missing-data honesty rule
    const unavailableColor = coverageState === 'INSUFFICIENT' ? '#FDE68A' : coverageState === 'STALE' ? '#CBD5E1' : '#E2E8F0';
    const colorFor = (pollutant: HeatmapPollutant, val: number | null): string => {
      if (val === null || coverageState === 'NO_DATA') return unavailableColor;
      if (coverageState === 'STALE') return '#94A3B8';
      return colorForPollutantValue(pollutant, val);
    };

    const colorByMetric: Record<HeatmapPollutant, string> = {
      PM2_5: colorFor('PM2_5', pm25),
      PM10: colorFor('PM10', pm10),
      NO2: colorFor('NO2', no2),
      SO2: colorFor('SO2', so2),
      CO: colorFor('CO', co),
      O3: colorFor('O3', o3),
      NH3: '#E2E8F0',
      AQI: colorFor('AQI', aqi),
    };

    let evidenceSummary = 'No ground outdoor station assigned to this ward.';
    if (usingExternal) {
      evidenceSummary = `External CAMS modelled grid anchor (${ext!.source}); no ground KULO station in ward.`;
    } else if (coverageState === 'STALE') {
      evidenceSummary = `${totalOutdoorSensors} sensor(s) deployed, but latest observation is stale or offline (${freshnessMinutes ?? '—'} min old).`;
    } else if (coverageState === 'INSUFFICIENT') {
      evidenceSummary = `${totalOutdoorSensors} sensor(s), completeness ${completenessPct}% (<50% threshold) or ${sampleCount} valid samples.`;
    } else if (totalOutdoorSensors > 0) {
      evidenceSummary = `${onlineSensors}/${totalOutdoorSensors} online · ${sampleCount} obs · ${completenessPct}% 24h completeness`;
    }

    return {
      rank: null,
      wardId,
      wardNumber,
      wardName,
      zoneLabel,
      jurisdiction,
      gisSource,
      centroidLat,
      centroidLng,
      areaSqKm,
      pm25,
      pm10,
      no2,
      so2,
      co,
      o3,
      aqi,
      aqiCategory,
      prevPm25,
      deltaPm25,
      deltaPm25Pct,
      activeSensors,
      onlineSensors,
      totalOutdoorSensors,
      indoorBuildings,
      sampleCount,
      completenessPct,
      lastObservedAt,
      freshnessMinutes,
      alertCount: al.total,
      criticalAlertCount: al.critical,
      persistentHotspotHours7d: persistHours,
      coverageState,
      dataClassification: dataClass,
      measurementSource: usingExternal
        ? ext!.source
        : totalOutdoorSensors > 0
        ? env.demoMode
          ? 'KULO Outdoor Network (Demo)'
          : 'KULO Outdoor Network (Live)'
        : 'Unmonitored',
      colorByMetric,
      evidenceSummary,
    };
  });

  // Assign evidence-ordered default rank for monitored valid/critical wards (unmonitored wards remain null rank)
  const rankable = rows
    .filter((r) => r.coverageState === 'VALID' || r.coverageState === 'CRITICAL')
    .sort((a, b) => (b.pm25 ?? -1) - (a.pm25 ?? -1) || b.alertCount - a.alertCount);
  rankable.forEach((r, idx) => {
    r.rank = idx + 1;
  });

  // 2. City-wide KPI Header (distinctly tracking official 250 MCD wards + city-wide totals)
  const mcdWards = rows.filter((r) => r.jurisdiction === 'MCD');
  const ndmcWards = rows.filter((r) => r.jurisdiction === 'NDMC');
  const cantWards = rows.filter((r) => r.jurisdiction === 'DELHI_CANTONMENT');

  const validMcd = mcdWards.filter((w) => w.coverageState === 'VALID' || w.coverageState === 'CRITICAL');
  const insufficientMcd = mcdWards.filter((w) => w.coverageState === 'INSUFFICIENT' || w.coverageState === 'STALE');
  const noDataMcd = mcdWards.filter((w) => w.coverageState === 'NO_DATA');
  const criticalMcd = mcdWards.filter((w) => w.coverageState === 'CRITICAL');
  const alertMcd = mcdWards.filter((w) => w.alertCount > 0);

  const validAll = rows.filter((w) => (w.coverageState === 'VALID' || w.coverageState === 'CRITICAL') && w.dataClassification !== 'MODELLED');
  const pm25Vals = validAll.map((w) => w.pm25).filter((v): v is number => v !== null);
  const pm10Vals = validAll.map((w) => w.pm10).filter((v): v is number => v !== null);

  const cityPm25 = pm25Vals.length > 0 ? Number((pm25Vals.reduce((a, b) => a + b, 0) / pm25Vals.length).toFixed(1)) : null;
  const cityPm10 = pm10Vals.length > 0 ? Number((pm10Vals.reduce((a, b) => a + b, 0) / pm10Vals.length).toFixed(1)) : null;
  const no2Vals = validAll.map((w) => w.no2).filter((v): v is number => v !== null);
  const o3Vals = validAll.map((w) => w.o3).filter((v): v is number => v !== null);
  const coVals = validAll.map((w) => w.co).filter((v): v is number => v !== null);
  const so2Vals = validAll.map((w) => w.so2).filter((v): v is number => v !== null);
  const avgOrNull = (arr: number[], prec = 1) =>
    arr.length > 0 ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(prec)) : null;

  const cityNaqi =
    validAll.length >= 3 && (cityPm25 !== null || cityPm10 !== null)
      ? computeIndianNaqi(
          {
            PM2_5: cityPm25,
            PM10: cityPm10,
            NO2: avgOrNull(no2Vals),
            O3: avgOrNull(o3Vals),
            CO: avgOrNull(coVals, 2),
            SO2: avgOrNull(so2Vals),
            NH3: null,
          },
          baseClassification
        )
      : { aqiValue: null, category: 'Unavailable', dominantPollutant: null };

  const latestObsTs =
    rows
      .map((r) => r.lastObservedAt)
      .filter((v): v is string => Boolean(v))
      .sort()
      .at(-1) ?? null;

  const totalOutdoorCount = outdoorSensors.length;
  const onlineOutdoorCount = outdoorSensors.filter((s) => s.status === 'ONLINE').length;

  const kpis = {
    mcdTotalWards: mcdWards.length,
    ndmcWards: ndmcWards.length,
    cantonmentWards: cantWards.length,
    totalSpatialUnits: rows.length,
    validObservationWards: validMcd.length,
    validAllJurisdictionsWards: rows.filter((w) => w.coverageState === 'VALID' || w.coverageState === 'CRITICAL').length,
    insufficientDataWards: insufficientMcd.length,
    noDataWards: noDataMcd.length,
    criticalWards: criticalMcd.length,
    wardsWithActiveAlerts: alertMcd.length,
    activeMonitoringStations: onlineOutdoorCount,
    totalMonitoringStations: totalOutdoorCount,
    dataCoveragePct: mcdWards.length > 0 ? Number(((validMcd.length / mcdWards.length) * 100).toFixed(1)) : 0,
    cityWidePm25: cityPm25,
    cityWidePm10: cityPm10,
    cityWideAqi: cityNaqi.aqiValue,
    cityWideAqiCategory: cityNaqi.category,
    cityWideAqiNote:
      cityNaqi.aqiValue !== null
        ? `Computed via CPCB Indian NAQI across ${validAll.length} valid monitored wards (unmonitored wards excluded). Dominant: ${cityNaqi.dominantPollutant ?? 'PM2_5'}.`
        : 'Insufficient comparable valid outdoor wards to compute city-wide NAQI.',
    observationTimestamp: latestObsTs,
    lastUpdatedAt: new Date().toISOString(),
    windowLabel: bounds.label,
    sourceInfo: includeExternalCams
      ? `${env.demoMode ? 'KULO Demo Network' : 'KULO Network'} + Opt-in ${extSourceLabel} (${extSourceStatus})`
      : env.demoMode
      ? 'KULO Synthetic Demonstration Outdoor Network (DEMO_MODE)'
      : 'KULO Live Outdoor Telemetry Network',
    dataClassification: baseClassification,
  };

  // 3. Automated Ward Ranking Engine (10 distinct rule sets respecting data quality!)
  const makeMetricRanking = (opts: {
    key: string;
    label: string;
    unit: string;
    ruleDescription: string;
    getVal: (r: WardIntelligenceRow) => number | null;
    getSecondary?: (r: WardIntelligenceRow) => number | null;
    filter: (r: WardIntelligenceRow) => boolean;
    sortDesc?: boolean;
    detailFn: (r: WardIntelligenceRow) => string;
  }): RankingRuleResult => {
    const eligible = rows.filter((r) => opts.filter(r) && opts.getVal(r) !== null);
    const excluded = rows.length - eligible.length;
    const sorted = [...eligible].sort((a, b) => {
      const av = opts.getVal(a)!;
      const bv = opts.getVal(b)!;
      return opts.sortDesc === false ? av - bv : bv - av;
    });
    return {
      key: opts.key,
      label: opts.label,
      unit: opts.unit,
      ruleDescription: opts.ruleDescription,
      excludedWardsCount: excluded,
      entries: sorted.slice(0, 12).map((r, i) => ({
        rank: i + 1,
        wardId: r.wardId,
        wardNumber: r.wardNumber,
        wardName: r.wardName,
        zoneLabel: r.zoneLabel,
        jurisdiction: r.jurisdiction,
        metricValue: opts.getVal(r)!,
        secondaryValue: opts.getSecondary ? opts.getSecondary(r) : null,
        unit: opts.unit,
        sampleCount: r.sampleCount,
        completenessPct: r.completenessPct,
        coverageState: r.coverageState,
        dataClassification: r.dataClassification,
        detail: opts.detailFn(r),
      })),
    };
  };

  const validPollutantEligibility = (r: WardIntelligenceRow) =>
    (r.coverageState === 'VALID' || r.coverageState === 'CRITICAL') && r.completenessPct >= 50 && r.sampleCount >= 2;

  const deltaEligibility = (r: WardIntelligenceRow) => {
    const curH = curValidHoursMap.get(r.wardId) ?? 0;
    const prevH = prevAgg.get(r.wardId)?.validHours ?? 0;
    return validPollutantEligibility(r) && r.deltaPm25 !== null && curH >= 2 && prevH >= 2;
  };

  const rankings: Record<string, RankingRuleResult> = {
    highestPm25: makeMetricRanking({
      key: 'highestPm25',
      label: 'Highest PM2.5',
      unit: 'µg/m³',
      ruleDescription: 'Requires VALID/CRITICAL coverage, >=50% 24h completeness, freshness <=180m, and >=2 valid samples.',
      getVal: (r) => r.pm25,
      getSecondary: (r) => r.deltaPm25,
      filter: validPollutantEligibility,
      detailFn: (r) => `${r.sampleCount} obs · ${r.completenessPct}% completeness · ${r.measurementSource}`,
    }),
    highestPm10: makeMetricRanking({
      key: 'highestPm10',
      label: 'Highest PM10',
      unit: 'µg/m³',
      ruleDescription: 'Coarse particulate ranking restricted to VALID/CRITICAL wards with >=50% completeness and valid PM10.',
      getVal: (r) => r.pm10,
      getSecondary: (r) => r.pm25,
      filter: validPollutantEligibility,
      detailFn: (r) => `PM2.5 ${r.pm25 ?? '—'} µg/m³ · ${r.sampleCount} obs`,
    }),
    highestAqi: makeMetricRanking({
      key: 'highestAqi',
      label: 'Highest Indian NAQI',
      unit: 'index',
      ruleDescription: 'Requires CPCB sub-index eligibility (>=50% completeness & >=2 samples); never extrapolates unmonitored wards.',
      getVal: (r) => r.aqi,
      getSecondary: (r) => r.pm25,
      filter: validPollutantEligibility,
      detailFn: (r) => `${r.aqiCategory} · PM2.5 ${r.pm25 ?? '—'} µg/m³`,
    }),
    highestNo2: makeMetricRanking({
      key: 'highestNo2',
      label: 'Highest NO2',
      unit: 'µg/m³',
      ruleDescription: 'Traffic-corridor NO2 ranking across VALID/CRITICAL wards with valid nitrogen dioxide sensors.',
      getVal: (r) => r.no2,
      getSecondary: (r) => r.pm25,
      filter: validPollutantEligibility,
      detailFn: (r) => `${r.zoneLabel} · ${r.sampleCount} obs`,
    }),
    highestO3: makeMetricRanking({
      key: 'highestO3',
      label: 'Highest O3 (Ozone)',
      unit: 'µg/m³',
      ruleDescription: 'Photochemical O3 ranking across VALID/CRITICAL wards with O3 measurements.',
      getVal: (r) => r.o3,
      getSecondary: (r) => r.no2,
      filter: validPollutantEligibility,
      detailFn: (r) => `${r.zoneLabel} · NO2 ${r.no2 ?? '—'} µg/m³`,
    }),
    mostImproved: makeMetricRanking({
      key: 'mostImproved',
      label: 'Most Improved Wards',
      unit: 'µg/m³ Δ',
      ruleDescription: 'Ranks strictly negative PM2.5 changes requiring >=2 valid hourly buckets in BOTH current and baseline periods.',
      getVal: (r) => r.deltaPm25,
      getSecondary: (r) => r.deltaPm25Pct,
      filter: (r) => deltaEligibility(r) && (r.deltaPm25 ?? 0) < 0,
      sortDesc: false,
      detailFn: (r) => `${r.prevPm25 ?? '—'} → ${r.pm25 ?? '—'} µg/m³ (${r.deltaPm25Pct ?? 0}%)`,
    }),
    mostDeteriorated: makeMetricRanking({
      key: 'mostDeteriorated',
      label: 'Most Deteriorated Wards',
      unit: 'µg/m³ Δ',
      ruleDescription: 'Ranks positive PM2.5 increases requiring >=2 valid hourly buckets in BOTH current and baseline periods.',
      getVal: (r) => r.deltaPm25,
      getSecondary: (r) => r.deltaPm25Pct,
      filter: (r) => deltaEligibility(r) && (r.deltaPm25 ?? 0) > 0,
      sortDesc: true,
      detailFn: (r) => `${r.prevPm25 ?? '—'} → ${r.pm25 ?? '—'} µg/m³ (+${r.deltaPm25Pct ?? 0}%)`,
    }),
    persistentHotspots: makeMetricRanking({
      key: 'persistentHotspots',
      label: 'Most Persistent Hotspots',
      unit: 'hrs ≥90µg/m³',
      ruleDescription: 'Ranked by total valid hourly buckets exceeding CPCB Very Poor/Severe bands (PM2.5 >=90 or PM10 >=250) over 7 days.',
      getVal: (r) => (r.persistentHotspotHours7d > 0 ? r.persistentHotspotHours7d : null),
      getSecondary: (r) => r.pm25,
      filter: (r) => r.totalOutdoorSensors > 0 && r.persistentHotspotHours7d > 0,
      detailFn: (r) => `7d persistence: ${r.persistentHotspotHours7d}h high · Current PM2.5 ${r.pm25 ?? '—'} µg/m³`,
    }),
    highestAlerts: makeMetricRanking({
      key: 'highestAlerts',
      label: 'Highest Active Alert Count',
      unit: 'alerts',
      ruleDescription: 'Ranks wards by active OPEN/ACTIVE/ACKNOWLEDGED/UNDER_INVESTIGATION alerts tied directly to ward or sensor records.',
      getVal: (r) => (r.alertCount > 0 ? r.alertCount : null),
      getSecondary: (r) => r.criticalAlertCount,
      filter: (r) => r.alertCount > 0,
      detailFn: (r) => `${r.criticalAlertCount} critical · PM2.5 ${r.pm25 ?? '—'} µg/m³`,
    }),
    lowestCoverage: {
      key: 'lowestCoverage',
      label: 'Lowest Sensor Coverage & Blind Spots',
      unit: '% coverage',
      ruleDescription: 'Prioritizes wards with offline/stale/under-50% completeness first, followed by largest unmonitored geographic wards (km²).',
      excludedWardsCount: 0,
      entries: [...rows]
        .filter((r) => r.coverageState === 'NO_DATA' || r.coverageState === 'STALE' || r.coverageState === 'INSUFFICIENT')
        .sort((a, b) => {
          const aHasStale = a.totalOutdoorSensors > 0 ? 1 : 0;
          const bHasStale = b.totalOutdoorSensors > 0 ? 1 : 0;
          if (aHasStale !== bHasStale) return bHasStale - aHasStale;
          if (a.completenessPct !== b.completenessPct) return a.completenessPct - b.completenessPct;
          return b.areaSqKm - a.areaSqKm;
        })
        .slice(0, 12)
        .map((r, i) => ({
          rank: i + 1,
          wardId: r.wardId,
          wardNumber: r.wardNumber,
          wardName: r.wardName,
          zoneLabel: r.zoneLabel,
          jurisdiction: r.jurisdiction,
          metricValue: r.completenessPct,
          secondaryValue: round1(r.areaSqKm),
          unit: '%',
          sampleCount: r.sampleCount,
          completenessPct: r.completenessPct,
          coverageState: r.coverageState,
          dataClassification: r.dataClassification,
          detail:
            r.totalOutdoorSensors > 0
              ? `${r.onlineSensors}/${r.totalOutdoorSensors} online · State: ${r.coverageState}`
              : `0 outdoor stations across ${r.areaSqKm.toFixed(1)} km²`,
        })),
    },
  };

  // 4. Municipal Zone Comparison (12 MCD zones + NDMC + Delhi Cantt)
  const zoneMap = new Map<string, WardIntelligenceRow[]>();
  for (const r of rows) {
    const key = `${r.jurisdiction}::${r.zoneLabel}`;
    const arr = zoneMap.get(key) ?? [];
    arr.push(r);
    zoneMap.set(key, arr);
  }

  const zones: ZoneComparisonRow[] = Array.from(zoneMap.values())
    .map((group) => {
      const zLabel = group[0].zoneLabel;
      const juris = group[0].jurisdiction;
      const totalArea = group.reduce((a, w) => a + w.areaSqKm, 0);
      const validGroup = group.filter((w) => w.coverageState === 'VALID' || w.coverageState === 'CRITICAL');
      const pm25s = validGroup.map((w) => w.pm25).filter((v): v is number => v !== null);
      const pm10s = validGroup.map((w) => w.pm10).filter((v): v is number => v !== null);
      const no2s = validGroup.map((w) => w.no2).filter((v): v is number => v !== null);
      const aqis = validGroup.map((w) => w.aqi).filter((v): v is number => v !== null);
      const deltas = validGroup.map((w) => w.deltaPm25).filter((v): v is number => v !== null);

      const sensorCount = group.reduce((a, w) => a + w.totalOutdoorSensors, 0);
      const onlineSensorCount = group.reduce((a, w) => a + w.onlineSensors, 0);
      const totalObservations = group.reduce((a, w) => a + w.sampleCount, 0);
      const alertCount = group.reduce((a, w) => a + w.alertCount, 0);
      const avgPm25 = pm25s.length ? Number((pm25s.reduce((a, b) => a + b, 0) / pm25s.length).toFixed(1)) : null;
      const delta24hPm25 = deltas.length ? Number((deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(1)) : null;

      let trendDirection: ZoneComparisonRow['trendDirection'] = 'INSUFFICIENT_DATA';
      if (delta24hPm25 !== null) {
        if (delta24hPm25 >= 5) trendDirection = 'DETERIORATING';
        else if (delta24hPm25 <= -5) trendDirection = 'IMPROVING';
        else trendDirection = 'STABLE';
      }

      return {
        zoneLabel: zLabel,
        jurisdiction: juris,
        totalWards: group.length,
        contributingWards: validGroup.length,
        unmonitoredWards: group.length - validGroup.length,
        wardCoveragePct: Number(((validGroup.length / group.length) * 100).toFixed(1)),
        sensorCount,
        onlineSensorCount,
        sensorDensityPer10SqKm: totalArea > 0 ? Number(((sensorCount / totalArea) * 10).toFixed(2)) : 0,
        totalObservations,
        alertCount,
        avgPm25,
        medianPm25: medianOf(pm25s),
        maxPm25: pm25s.length ? Math.max(...pm25s) : null,
        avgPm10: pm10s.length ? Number((pm10s.reduce((a, b) => a + b, 0) / pm10s.length).toFixed(1)) : null,
        medianPm10: medianOf(pm10s),
        maxPm10: pm10s.length ? Math.max(...pm10s) : null,
        avgNo2: no2s.length ? Number((no2s.reduce((a, b) => a + b, 0) / no2s.length).toFixed(1)) : null,
        avgAqi: aqis.length ? Math.round(aqis.reduce((a, b) => a + b, 0) / aqis.length) : null,
        delta24hPm25,
        trendDirection,
        calculationNote: `Equal-weight mean/median across ${validGroup.length} valid monitored wards out of ${group.length} total wards (${totalObservations} observations); unmonitored wards excluded.`,
      };
    })
    .sort((a, b) => (b.avgPm25 ?? -1) - (a.avgPm25 ?? -1) || b.totalWards - a.totalWards);

  // 5. Wards Requiring Attention (evidence-based indicators)
  const attentionWards: AttentionWardItem[] = [];
  for (const r of rows) {
    if (r.coverageState === 'CRITICAL' && r.pm25 !== null) {
      attentionWards.push({
        wardId: r.wardId,
        wardNumber: r.wardNumber,
        wardName: r.wardName,
        zoneLabel: r.zoneLabel,
        jurisdiction: r.jurisdiction,
        indicatorType: 'CRITICAL_POLLUTION',
        severity: 'CRITICAL',
        confidence: r.completenessPct >= 80 ? 'HIGH' : 'MEDIUM',
        evidenceRank: 1000 + r.pm25 + r.alertCount * 20,
        metricLabel: 'PM2.5',
        metricValue: r.pm25,
        unit: 'µg/m³',
        thresholdRule: 'Ward mean PM2.5 ≥ 120 µg/m³ (CPCB Severe) or Critical alert active',
        sampleCount: r.sampleCount,
        completenessPct: r.completenessPct,
        observedAt: r.lastObservedAt,
        sourceName: r.measurementSource,
        dataClassification: r.dataClassification,
        summary: `PM2.5 ${r.pm25} µg/m³ across ${r.sampleCount} samples (${r.completenessPct}% completeness).`,
      });
    }
    if (deltaEligibility(r) && r.deltaPm25 !== null && r.deltaPm25 >= 12) {
      attentionWards.push({
        wardId: r.wardId,
        wardNumber: r.wardNumber,
        wardName: r.wardName,
        zoneLabel: r.zoneLabel,
        jurisdiction: r.jurisdiction,
        indicatorType: 'RAPID_INCREASE',
        severity: r.deltaPm25 >= 25 ? 'CRITICAL' : 'WARNING',
        confidence: 'HIGH',
        evidenceRank: 700 + r.deltaPm25 * 4,
        metricLabel: 'PM2.5 Delta',
        metricValue: r.deltaPm25,
        unit: 'µg/m³',
        thresholdRule: 'Period-over-period ward PM2.5 increase ≥ +12 µg/m³ with paired valid hours',
        sampleCount: r.sampleCount,
        completenessPct: r.completenessPct,
        observedAt: r.lastObservedAt,
        sourceName: r.measurementSource,
        dataClassification: r.dataClassification,
        summary: `Rose +${r.deltaPm25} µg/m³ (${r.prevPm25 ?? '—'} → ${r.pm25 ?? '—'} µg/m³) vs prior period.`,
      });
    }
    if (r.persistentHotspotHours7d >= 6) {
      attentionWards.push({
        wardId: r.wardId,
        wardNumber: r.wardNumber,
        wardName: r.wardName,
        zoneLabel: r.zoneLabel,
        jurisdiction: r.jurisdiction,
        indicatorType: 'PERSISTENT_HOTSPOT',
        severity: r.persistentHotspotHours7d >= 24 ? 'WARNING' : 'ADVISORY',
        confidence: r.completenessPct >= 70 ? 'HIGH' : 'MEDIUM',
        evidenceRank: 550 + r.persistentHotspotHours7d * 3,
        metricLabel: '7d Exceedance Hours',
        metricValue: r.persistentHotspotHours7d,
        unit: 'hours',
        thresholdRule: '≥6 hours above PM2.5 ≥90 µg/m³ or PM10 ≥250 µg/m³ in last 7 days',
        sampleCount: r.sampleCount,
        completenessPct: r.completenessPct,
        observedAt: r.lastObservedAt,
        sourceName: r.measurementSource,
        dataClassification: r.dataClassification,
        summary: `${r.persistentHotspotHours7d}h in high/severe pollution bands over past 7 days.`,
      });
    }
    if (r.totalOutdoorSensors > 0 && (r.coverageState === 'STALE' || r.onlineSensors < r.totalOutdoorSensors)) {
      attentionWards.push({
        wardId: r.wardId,
        wardNumber: r.wardNumber,
        wardName: r.wardName,
        zoneLabel: r.zoneLabel,
        jurisdiction: r.jurisdiction,
        indicatorType: 'DATA_OUTAGE',
        severity: r.coverageState === 'STALE' ? 'WARNING' : 'ADVISORY',
        confidence: 'HIGH',
        evidenceRank: r.coverageState === 'STALE' ? 620 : 420,
        metricLabel: 'Online Stations',
        metricValue: r.onlineSensors,
        unit: `of ${r.totalOutdoorSensors}`,
        thresholdRule: 'Station telemetry offline/stale (>180m) or degraded station health',
        sampleCount: r.sampleCount,
        completenessPct: r.completenessPct,
        observedAt: r.lastObservedAt,
        sourceName: r.measurementSource,
        dataClassification: r.dataClassification,
        summary: `${r.onlineSensors}/${r.totalOutdoorSensors} station(s) online; last valid seen ${r.freshnessMinutes ?? '—'}m ago.`,
      });
    }
    if (r.coverageState === 'INSUFFICIENT' || (r.coverageState === 'NO_DATA' && r.areaSqKm >= 12)) {
      attentionWards.push({
        wardId: r.wardId,
        wardNumber: r.wardNumber,
        wardName: r.wardName,
        zoneLabel: r.zoneLabel,
        jurisdiction: r.jurisdiction,
        indicatorType: 'INADEQUATE_MONITORING',
        severity: r.coverageState === 'INSUFFICIENT' ? 'ADVISORY' : 'INFORMATIONAL',
        confidence: 'HIGH',
        evidenceRank: r.coverageState === 'INSUFFICIENT' ? 380 : 120 + r.areaSqKm,
        metricLabel: 'Coverage',
        metricValue: r.completenessPct,
        unit: '%',
        thresholdRule: 'Ward completeness < 50% or zero outdoor ground stations across large municipal area',
        sampleCount: r.sampleCount,
        completenessPct: r.completenessPct,
        observedAt: r.lastObservedAt,
        sourceName: r.measurementSource,
        dataClassification: r.dataClassification,
        summary: r.evidenceSummary,
      });
    }
    if (deltaEligibility(r) && r.deltaPm25 !== null && r.deltaPm25 <= -8) {
      attentionWards.push({
        wardId: r.wardId,
        wardNumber: r.wardNumber,
        wardName: r.wardName,
        zoneLabel: r.zoneLabel,
        jurisdiction: r.jurisdiction,
        indicatorType: 'IMPROVING_AIR_QUALITY',
        severity: 'INFORMATIONAL',
        confidence: 'HIGH',
        evidenceRank: 200 + Math.abs(r.deltaPm25),
        metricLabel: 'PM2.5 Reduction',
        metricValue: r.deltaPm25,
        unit: 'µg/m³',
        thresholdRule: 'Paired valid periods show PM2.5 improvement ≥ 8 µg/m³',
        sampleCount: r.sampleCount,
        completenessPct: r.completenessPct,
        observedAt: r.lastObservedAt,
        sourceName: r.measurementSource,
        dataClassification: r.dataClassification,
        summary: `Improved ${r.deltaPm25} µg/m³ (${r.prevPm25 ?? '—'} → ${r.pm25 ?? '—'} µg/m³).`,
      });
    }
  }

  attentionWards.sort((a, b) => b.evidenceRank - a.evidenceRank);

  const payload = {
    cityId,
    windowKey,
    windowBounds: bounds,
    includeExternalCams,
    kpis,
    wards: rows,
    rankings,
    zones,
    attentionWards,
  };

  OVERVIEW_CACHE.set(cacheKey, { expiresAt: Date.now() + 20_000, payload });
  return payload;
}

// Type inference helper
function buildOverviewSyncWrapper() {
  return null as unknown as Awaited<ReturnType<typeof buildWardIntelligenceOverviewUncachedType>>;
}
declare function buildWardIntelligenceOverviewUncachedType(): Promise<{
  cityId: string;
  windowKey: WardWindowKey;
  windowBounds: ReturnType<typeof resolveWindowBounds>;
  includeExternalCams: boolean;
  kpis: Record<string, unknown>;
  wards: WardIntelligenceRow[];
  rankings: Record<string, RankingRuleResult>;
  zones: ZoneComparisonRow[];
  attentionWards: AttentionWardItem[];
}>;

export async function buildMultiWardComparison(params: {
  db: DatabaseSync;
  env: ConnectorEnvConfig;
  cityId: string;
  wardIds: string[];
  windowKey?: WardWindowKey;
  from?: string;
  to?: string;
}) {
  const { db, env, cityId, windowKey = '24H', from, to } = params;
  const selectedIds = Array.from(new Set(params.wardIds.filter(Boolean))).slice(0, 10);
  const bounds = resolveWindowBounds(windowKey, from, to);

  if (selectedIds.length === 0) {
    return {
      cityId,
      windowKey,
      windowBounds: bounds,
      wards: [],
      hourlySeries: [],
      dailySeries: [],
      weeklySeries: [],
      pm25VsPm10: [],
      pollutantMatrix: [],
      indoorOutdoorPairs: [],
      windVsPollution: [],
      periodDeltas: [],
    };
  }

  const ph = selectedIds.map(() => '?').join(',');
  const wardMetaRows = db
    .prepare(`SELECT id, ward_number, name, zone_label, jurisdiction FROM wards WHERE city_id = ? AND id IN (${ph})`)
    .all(cityId, ...selectedIds) as Array<Record<string, unknown>>;

  const wardMetaMap = new Map(wardMetaRows.map((w) => [String(w.id), w]));
  const orderedIds = selectedIds.filter((id) => wardMetaMap.has(id));
  if (orderedIds.length === 0) {
    return {
      cityId,
      windowKey,
      windowBounds: bounds,
      wards: [],
      hourlySeries: [],
      dailySeries: [],
      weeklySeries: [],
      pm25VsPm10: [],
      pollutantMatrix: [],
      indoorOutdoorPairs: [],
      windVsPollution: [],
      periodDeltas: [],
    };
  }

  // Pull overview for summary stats & wind field concurrently
  const [overview, wind] = await Promise.all([
    buildWardIntelligenceOverview({ db, env, cityId, windowKey, from, to }),
    fetchDelhiWindField(env.enableLiveWeather),
  ]);

  const overviewById = new Map(overview.wards.map((w) => [w.wardId, w]));
  const wards = orderedIds.map((id) => overviewById.get(id)!).filter(Boolean);

  // Shared time-window hourly outdoor series per ward
  const hourlyRaw = db
    .prepare(
      `SELECT s.ward_id as wardId,
        substr(o.observed_at, 1, 13) || ':00:00Z' as bucket,
        AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
        AVG(CASE WHEN o.parameter = 'PM10' THEN o.validated_value END) as pm10,
        AVG(CASE WHEN o.parameter = 'NO2' THEN o.validated_value END) as no2,
        AVG(CASE WHEN o.parameter = 'O3' THEN o.validated_value END) as o3,
        COUNT(o.validated_value) as sampleCount
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND s.ward_id IN (${ph})
         AND o.validated_value IS NOT NULL AND o.observed_at >= ? AND o.observed_at <= ?
       GROUP BY s.ward_id, bucket
       ORDER BY bucket ASC`
    )
    .all(cityId, ...selectedIds, bounds.currentStartIso, bounds.currentEndIso) as Array<Record<string, unknown>>;

  const windSpeedByHour = new Map<string, number>();
  for (const wf of wind.frames) {
    windSpeedByHour.set(wf.timestamp.slice(0, 13), wf.avgSpeedKmh);
  }

  const bucketMap = new Map<string, Record<string, number | string | null>>();
  const windBuckets = new Map<string, Record<string, number | string | null>>();

  for (const r of hourlyRaw) {
    const bucket = String(r.bucket);
    const wId = String(r.wardId);
    const rowObj = bucketMap.get(bucket) ?? { timestamp: bucket, label: bucket.slice(5, 16).replace('T', ' ') };
    const wObj = windBuckets.get(bucket) ?? {
      timestamp: bucket,
      label: bucket.slice(5, 16).replace('T', ' '),
      windSpeedKmh: windSpeedByHour.get(bucket.slice(0, 13)) ?? null,
    };
    rowObj[`${wId}__pm25`] = round1(r.pm25 !== null ? Number(r.pm25) : null);
    rowObj[`${wId}__pm10`] = round1(r.pm10 !== null ? Number(r.pm10) : null);
    rowObj[`${wId}__no2`] = round1(r.no2 !== null ? Number(r.no2) : null);
    rowObj[`${wId}__o3`] = round1(r.o3 !== null ? Number(r.o3) : null);
    rowObj[`${wId}__samples`] = Number(r.sampleCount ?? 0);
    wObj[wId] = round1(r.pm25 !== null ? Number(r.pm25) : null);
    bucketMap.set(bucket, rowObj);
    windBuckets.set(bucket, wObj);
  }

  const hourlySeries = Array.from(bucketMap.values()).sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
  const windVsPollution = Array.from(windBuckets.values()).sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));

  // Daily averages across 7D window (so daily/weekly views stay meaningful even on 24H)
  const iso7d = new Date(Date.now() - 168 * 3600000).toISOString();
  const iso28d = new Date(Date.now() - 28 * 86400000).toISOString();

  const dailyRaw = db
    .prepare(
      `SELECT s.ward_id as wardId,
        substr(o.observed_at, 1, 10) as dayBucket,
        AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
        AVG(CASE WHEN o.parameter = 'PM10' THEN o.validated_value END) as pm10,
        COUNT(o.validated_value) as sampleCount
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND s.ward_id IN (${ph})
         AND o.validated_value IS NOT NULL AND o.observed_at >= ?
       GROUP BY s.ward_id, dayBucket
       ORDER BY dayBucket ASC`
    )
    .all(cityId, ...selectedIds, iso7d) as Array<Record<string, unknown>>;

  const dailyMap = new Map<string, Record<string, number | string | null>>();
  for (const r of dailyRaw) {
    const day = String(r.dayBucket);
    const wId = String(r.wardId);
    const obj = dailyMap.get(day) ?? { day, label: day.slice(5) };
    obj[wId] = round1(r.pm25 !== null ? Number(r.pm25) : null);
    obj[`${wId}__pm10`] = round1(r.pm10 !== null ? Number(r.pm10) : null);
    obj[`${wId}__samples`] = Number(r.sampleCount ?? 0);
    dailyMap.set(day, obj);
  }
  const dailySeries = Array.from(dailyMap.values()).sort((a, b) => String(a.day).localeCompare(String(b.day)));

  // Weekly averages across up to 28 days (SQLite strftime %Y-W%W)
  const weeklyRaw = db
    .prepare(
      `SELECT s.ward_id as wardId,
        strftime('%Y-W%W', o.observed_at) as weekBucket,
        AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
        COUNT(o.validated_value) as sampleCount
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND s.ward_id IN (${ph})
         AND o.validated_value IS NOT NULL AND o.observed_at >= ?
       GROUP BY s.ward_id, weekBucket
       ORDER BY weekBucket ASC`
    )
    .all(cityId, ...selectedIds, iso28d) as Array<Record<string, unknown>>;

  const weeklyMap = new Map<string, Record<string, number | string | null>>();
  for (const r of weeklyRaw) {
    const wk = String(r.weekBucket);
    const wId = String(r.wardId);
    const obj = weeklyMap.get(wk) ?? { week: wk };
    obj[wId] = round1(r.pm25 !== null ? Number(r.pm25) : null);
    obj[`${wId}__samples`] = Number(r.sampleCount ?? 0);
    weeklyMap.set(wk, obj);
  }
  const weeklySeries = Array.from(weeklyMap.values()).sort((a, b) => String(a.week).localeCompare(String(b.week)));

  // E. PM2.5 vs PM10
  const pm25VsPm10 = wards.map((w) => ({
    wardId: w.wardId,
    wardNumber: w.wardNumber,
    wardName: w.wardName,
    pm25: w.pm25,
    pm10: w.pm10,
    fineFractionRatio: w.pm25 !== null && w.pm10 !== null && w.pm10 > 0 ? Number((w.pm25 / w.pm10).toFixed(2)) : null,
    sampleCount: w.sampleCount,
    completenessPct: w.completenessPct,
  }));

  // F. Pollutant-wise bar matrix
  const pollutantKeys: Array<{ key: string; label: string; unit: string; extract: (w: WardIntelligenceRow) => number | null }> = [
    { key: 'PM2_5', label: 'PM2.5 (µg/m³)', unit: 'µg/m³', extract: (w) => w.pm25 },
    { key: 'PM10', label: 'PM10 (µg/m³)', unit: 'µg/m³', extract: (w) => w.pm10 },
    { key: 'NO2', label: 'NO2 (µg/m³)', unit: 'µg/m³', extract: (w) => w.no2 },
    { key: 'O3', label: 'O3 (µg/m³)', unit: 'µg/m³', extract: (w) => w.o3 },
    { key: 'CO', label: 'CO (mg/m³)', unit: 'mg/m³', extract: (w) => w.co },
    { key: 'SO2', label: 'SO2 (µg/m³)', unit: 'µg/m³', extract: (w) => w.so2 },
  ];
  const pollutantMatrix = pollutantKeys.map((pk) => {
    const row: Record<string, string | number | null> = { pollutant: pk.key, label: pk.label, unit: pk.unit };
    for (const w of wards) row[w.wardId] = pk.extract(w);
    return row;
  });

  // G. Paired Indoor vs Outdoor readings ONLY where both exist in the selected wards
  const indoorRows = db
    .prepare(
      `SELECT s.ward_id as wardId,
        AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as indoorPm25,
        AVG(CASE WHEN o.parameter = 'CO2' THEN o.validated_value END) as indoorCo2,
        COUNT(o.validated_value) as indoorSamples,
        COUNT(DISTINCT s.building_id) as buildingCount
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       WHERE s.city_id = ? AND s.environment_type = 'INDOOR' AND s.ward_id IN (${ph})
         AND o.validated_value IS NOT NULL AND o.observed_at >= ? AND o.observed_at <= ?
       GROUP BY s.ward_id`
    )
    .all(cityId, ...selectedIds, bounds.currentStartIso, bounds.currentEndIso) as Array<Record<string, unknown>>;
  const indoorByWard = new Map(indoorRows.map((r) => [String(r.wardId), r]));

  const indoorOutdoorPairs = wards.map((w) => {
    const ind = indoorByWard.get(w.wardId);
    const indoorPm25 = ind?.indoorPm25 !== null && ind?.indoorPm25 !== undefined ? Number(Number(ind.indoorPm25).toFixed(1)) : null;
    const outdoorPm25 = w.pm25;
    return {
      wardId: w.wardId,
      wardNumber: w.wardNumber,
      wardName: w.wardName,
      pairedAvailable: outdoorPm25 !== null && indoorPm25 !== null,
      outdoorPm25,
      indoorPm25,
      indoorCo2: ind?.indoorCo2 !== null && ind?.indoorCo2 !== undefined ? Math.round(Number(ind.indoorCo2)) : null,
      ioRatio: outdoorPm25 !== null && indoorPm25 !== null && outdoorPm25 > 0 ? Number((indoorPm25 / outdoorPm25).toFixed(2)) : null,
      buildingCount: Number(ind?.buildingCount ?? 0),
      indoorSamples: Number(ind?.indoorSamples ?? 0),
      outdoorSamples: w.sampleCount,
    };
  });

  // I. Consistent Historical Comparison Windows: Current vs Prev Hour, Prev 24h, Prev 7d
  const nowMs = Date.now();
  const queryWindowAvg = (startMs: number, endMs: number) => {
    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(endMs).toISOString();
    const rowsAvg = db
      .prepare(
        `SELECT s.ward_id as wardId, AVG(o.validated_value) as val, COUNT(o.validated_value) as cnt
         FROM observations o JOIN sensors s ON o.sensor_id = s.id
         WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.parameter = 'PM2_5'
           AND s.ward_id IN (${ph}) AND o.validated_value IS NOT NULL AND o.observed_at >= ? AND o.observed_at < ?
         GROUP BY s.ward_id`
      )
      .all(cityId, ...selectedIds, startIso, endIso) as Array<{ wardId: string; val: number | null; cnt: number }>;
    return new Map(rowsAvg.map((r) => [r.wardId, { val: round1(r.val), cnt: Number(r.cnt) }]));
  };

  const cur1h = queryWindowAvg(nowMs - 3600000, nowMs);
  const prev1h = queryWindowAvg(nowMs - 2 * 3600000, nowMs - 3600000);
  const cur24h = queryWindowAvg(nowMs - 24 * 3600000, nowMs);
  const prev24h = queryWindowAvg(nowMs - 48 * 3600000, nowMs - 24 * 3600000);
  const cur7d = queryWindowAvg(nowMs - 7 * 86400000, nowMs);
  const prev7d = queryWindowAvg(nowMs - 14 * 86400000, nowMs - 7 * 86400000);

  const deltaOf = (cur?: { val: number | null; cnt: number }, prev?: { val: number | null; cnt: number }) => ({
    current: cur?.val ?? null,
    previous: prev?.val ?? null,
    delta: cur?.val !== null && cur?.val !== undefined && prev?.val !== null && prev?.val !== undefined
      ? Number((cur.val - prev.val).toFixed(1))
      : null,
    samplesCur: cur?.cnt ?? 0,
    samplesPrev: prev?.cnt ?? 0,
  });

  const periodDeltas = wards.map((w) => ({
    wardId: w.wardId,
    wardNumber: w.wardNumber,
    wardName: w.wardName,
    hour1: deltaOf(cur1h.get(w.wardId), prev1h.get(w.wardId)),
    hour24: deltaOf(cur24h.get(w.wardId), prev24h.get(w.wardId)),
    day7: deltaOf(cur7d.get(w.wardId), prev7d.get(w.wardId)),
  }));

  return {
    cityId,
    windowKey,
    windowBounds: bounds,
    wards,
    hourlySeries,
    dailySeries,
    weeklySeries,
    pm25VsPm10,
    pollutantMatrix,
    indoorOutdoorPairs,
    windVsPollution,
    periodDeltas,
  };
}

export function buildWardIntelligenceCsv(wards: WardIntelligenceRow[]): string {
  const headers = [
    'Rank',
    'Ward_Number',
    'Ward_Name',
    'Jurisdiction',
    'Municipal_Zone',
    'PM2_5_ug_m3',
    'PM10_ug_m3',
    'NO2_ug_m3',
    'SO2_ug_m3',
    'CO_mg_m3',
    'O3_ug_m3',
    'Indian_NAQI',
    'NAQI_Category',
    'Active_Sensors',
    'Online_Sensors',
    'Total_Outdoor_Sensors',
    'Data_Completeness_Pct',
    'Sample_Count',
    'Last_Observation_UTC',
    'Active_Alerts',
    'Coverage_State',
    'Data_Classification',
    'Measurement_Source',
  ];

  const esc = (val: string | number | null | undefined) => {
    if (val === null || val === undefined) return '';
    const s = String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const lines = [headers.join(',')];
  for (const w of wards) {
    lines.push(
      [
        w.rank,
        w.wardNumber,
        w.wardName,
        w.jurisdiction,
        w.zoneLabel,
        w.pm25,
        w.pm10,
        w.no2,
        w.so2,
        w.co,
        w.o3,
        w.aqi,
        w.aqiCategory,
        w.activeSensors,
        w.onlineSensors,
        w.totalOutdoorSensors,
        w.completenessPct,
        w.sampleCount,
        w.lastObservedAt,
        w.alertCount,
        w.coverageState,
        w.dataClassification,
        w.measurementSource,
      ]
        .map(esc)
        .join(',')
    );
  }
  return lines.join('\r\n');
}
