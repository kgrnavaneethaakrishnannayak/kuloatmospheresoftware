import type { DatabaseSync } from 'node:sqlite';
import type { ParameterCode } from '@kulo/shared';

export interface WardRankingRow {
  wardId: string;
  wardNumber: string;
  wardName: string;
  zoneLabel: string;
  jurisdiction: string;
  gisSource: string | null;
  outdoorSensorCount: number;
  onlineSensorCount: number;
  indoorBuildingCount: number;
  dataAvailabilityPct: number;
  currentPm25: number | null;
  prevPm25: number | null;
  deltaPm25: number | null;
  currentPm10: number | null;
  currentNo2: number | null;
  activeAlertsCount: number;
  attentionRankReason: string;
  priorityTier: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' | 'UNMONITORED';
  sortScore: number;
}

/**
 * Transparent ward ranking (never an opaque score).
 * Explains exact contributors: current PM2.5, 24h deterioration delta, active alerts, and data availability.
 */
export function computeWardRankings(db: DatabaseSync, cityId: string): {
  methodology: string;
  wards: WardRankingRow[];
} {
  const wards = db
    .prepare('SELECT id, ward_number, name, zone_label, jurisdiction, gis_source FROM wards WHERE city_id = ? ORDER BY ward_number ASC')
    .all(cityId) as Array<Record<string, unknown>>;

  const allOutdoorSensors = db
    .prepare("SELECT id, ward_id, status, data_completeness_24h FROM sensors WHERE city_id = ? AND environment_type = 'OUTDOOR'")
    .all(cityId) as Array<{ id: string; ward_id: string; status: string; data_completeness_24h: number }>;

  const sensorsByWard = new Map<string, Array<{ id: string; status: string; data_completeness_24h: number }>>();
  for (const s of allOutdoorSensors) {
    const arr = sensorsByWard.get(s.ward_id) ?? [];
    arr.push(s);
    sensorsByWard.set(s.ward_id, arr);
  }

  const buildingCounts = new Map<string, number>();
  const bldgRows = db
    .prepare('SELECT ward_id, COUNT(*) as cnt FROM buildings WHERE city_id = ? GROUP BY ward_id')
    .all(cityId) as Array<{ ward_id: string; cnt: number }>;
  for (const r of bldgRows) buildingCounts.set(r.ward_id, Number(r.cnt));

  const alertCounts = new Map<string, number>();
  const alertRows = db
    .prepare("SELECT entity_id, COUNT(*) as cnt FROM alerts WHERE city_id = ? AND scope = 'WARD' AND status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS') GROUP BY entity_id")
    .all(cityId) as Array<{ entity_id: string; cnt: number }>;
  for (const r of alertRows) alertCounts.set(r.entity_id, Number(r.cnt));

  const nowMs = Date.now();
  const iso3h = new Date(nowMs - 3 * 3600000).toISOString();
  const iso27h = new Date(nowMs - 27 * 3600000).toISOString();
  const iso21h = new Date(nowMs - 21 * 3600000).toISOString();

  // Bulk ward averages for monitored wards
  const currentWardMetrics = new Map<string, { pm25: number | null; pm10: number | null; no2: number | null }>();
  const curRows = db
    .prepare(
      `SELECT s.ward_id as wardId,
        AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
        AVG(CASE WHEN o.parameter = 'PM10' THEN o.validated_value END) as pm10,
        AVG(CASE WHEN o.parameter = 'NO2' THEN o.validated_value END) as no2
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.validated_value IS NOT NULL AND o.observed_at >= ?
       GROUP BY s.ward_id`
    )
    .all(cityId, iso3h) as Array<{ wardId: string; pm25: number | null; pm10: number | null; no2: number | null }>;
  for (const r of curRows) {
    currentWardMetrics.set(r.wardId, {
      pm25: r.pm25 !== null ? Number(r.pm25.toFixed(1)) : null,
      pm10: r.pm10 !== null ? Number(r.pm10.toFixed(1)) : null,
      no2: r.no2 !== null ? Number(r.no2.toFixed(1)) : null,
    });
  }

  const prevWardPm25 = new Map<string, number>();
  const prevRows = db
    .prepare(
      `SELECT s.ward_id as wardId, AVG(o.validated_value) as pm25
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.parameter = 'PM2_5'
         AND o.validated_value IS NOT NULL AND o.observed_at >= ? AND o.observed_at <= ?
       GROUP BY s.ward_id`
    )
    .all(cityId, iso27h, iso21h) as Array<{ wardId: string; pm25: number | null }>;
  for (const r of prevRows) {
    if (r.pm25 !== null) prevWardPm25.set(r.wardId, Number(r.pm25.toFixed(1)));
  }

  const rows: WardRankingRow[] = [];

  for (const w of wards) {
    const wardId = String(w.id);
    const jurisdiction = String(w.jurisdiction ?? 'MCD');
    const gisSource = w.gis_source ? String(w.gis_source) : null;
    const sensors = sensorsByWard.get(wardId) ?? [];
    const outdoorCount = sensors.length;
    const onlineCount = sensors.filter((s) => s.status === 'ONLINE').length;
    const indoorBuildingCount = buildingCounts.get(wardId) ?? 0;
    const avgCompleteness =
      outdoorCount > 0 ? sensors.reduce((acc, s) => acc + Number(s.data_completeness_24h), 0) / outdoorCount : 0;

    const activeAlerts = alertCounts.get(wardId) ?? 0;

    if (outdoorCount === 0) {
      rows.push({
        wardId,
        wardNumber: String(w.ward_number),
        wardName: String(w.name),
        zoneLabel: String(w.zone_label),
        jurisdiction,
        gisSource,
        outdoorSensorCount: 0,
        onlineSensorCount: 0,
        indoorBuildingCount,
        dataAvailabilityPct: 0,
        currentPm25: null,
        prevPm25: null,
        deltaPm25: null,
        currentPm10: null,
        currentNo2: null,
        activeAlertsCount: activeAlerts,
        attentionRankReason: 'No outdoor stations deployed in this ward (coverage gap).',
        priorityTier: 'UNMONITORED',
        sortScore: -1,
      });
      continue;
    }

    const cur = currentWardMetrics.get(wardId) ?? { pm25: null, pm10: null, no2: null };
    const currentPm25 = cur.pm25;
    const prevPm25 = prevWardPm25.get(wardId) ?? null;
    const deltaPm25 = currentPm25 !== null && prevPm25 !== null ? Number((currentPm25 - prevPm25).toFixed(1)) : null;
    const currentPm10 = cur.pm10;
    const currentNo2 = cur.no2;

    const pmPart = currentPm25 ?? 0;
    const deltaPart = deltaPm25 !== null && deltaPm25 > 0 ? deltaPm25 * 0.5 : 0;
    const alertPart = activeAlerts * 15;
    const sortScore = Number((pmPart + deltaPart + alertPart).toFixed(1));

    let priorityTier: WardRankingRow['priorityTier'] = 'LOW';
    if (pmPart >= 55 || activeAlerts >= 2) priorityTier = 'HIGH';
    else if (pmPart >= 35 || activeAlerts >= 1) priorityTier = 'MODERATE';

    const reasons: string[] = [];
    if (currentPm25 !== null) reasons.push(`3h PM2.5 ${currentPm25} µg/m³`);
    if (deltaPm25 !== null) reasons.push(`24h change ${deltaPm25 >= 0 ? '+' : ''}${deltaPm25} µg/m³`);
    if (activeAlerts > 0) reasons.push(`${activeAlerts} active alert(s)`);
    reasons.push(`${avgCompleteness.toFixed(0)}% data availability`);

    rows.push({
      wardId,
      wardNumber: String(w.ward_number),
      wardName: String(w.name),
      zoneLabel: String(w.zone_label),
      jurisdiction,
      gisSource,
      outdoorSensorCount: outdoorCount,
      onlineSensorCount: onlineCount,
      indoorBuildingCount,
      dataAvailabilityPct: Number(avgCompleteness.toFixed(1)),
      currentPm25,
      prevPm25,
      deltaPm25,
      currentPm10,
      currentNo2,
      activeAlertsCount: activeAlerts,
      attentionRankReason: reasons.join(' · '),
      priorityTier,
      sortScore,
    });
  }

  rows.sort((a, b) => b.sortScore - a.sortScore);

  return {
    methodology:
      'Transparent Attention Ordering = Current 3-hour mean PM2.5 (µg/m³) + 0.5 × positive 24h deterioration (µg/m³) + 15 × active ward alerts. Data availability (%) is shown alongside and unmonitored wards are explicitly flagged.',
    wards: rows,
  };
}

export function computePearsonCorrelation(xs: number[], ys: number[]): {
  r: number | null;
  n: number;
  interpretation: string;
  disclaimer: string;
} {
  const n = Math.min(xs.length, ys.length);
  if (n < 5) {
    return {
      r: null,
      n,
      interpretation: 'Insufficient paired valid observations (minimum 5 required).',
      disclaimer: 'Correlation does not establish causation.',
    };
  }
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (den === 0) {
    return {
      r: 0,
      n,
      interpretation: 'Zero variance in one series.',
      disclaimer: 'Correlation does not establish causation.',
    };
  }
  const r = Number((num / den).toFixed(3));
  const absR = Math.abs(r);
  const strength = absR >= 0.7 ? 'Strong' : absR >= 0.4 ? 'Moderate' : absR >= 0.2 ? 'Weak' : 'Negligible';
  const dir = r >= 0 ? 'positive' : 'negative';

  return {
    r,
    n,
    interpretation: `${strength} ${dir} linear association (Pearson r = ${r}, n = ${n} paired observations).`,
    disclaimer: 'Statistical co-variation only — does not establish physical causation without controlled study.',
  };
}

export function classifyTrend(values: number[]): {
  direction: 'INCREASING' | 'DECREASING' | 'STABLE' | 'VOLATILE' | 'INSUFFICIENT_DATA';
  slopePerHour: number | null;
  stdDev: number | null;
  explanation: string;
} {
  if (values.length < 4) {
    return {
      direction: 'INSUFFICIENT_DATA',
      slopePerHour: null,
      stdDev: null,
      explanation: 'Fewer than 4 valid observations in window.',
    };
  }

  const n = values.length;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  let sqErr = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (values[i] - meanY);
    den += (i - meanX) * (i - meanX);
    sqErr += (values[i] - meanY) * (values[i] - meanY);
  }
  const slope = den > 0 ? num / den : 0;
  const stdDev = Math.sqrt(sqErr / n);
  const cv = meanY !== 0 ? stdDev / Math.abs(meanY) : 0;

  let direction: 'INCREASING' | 'DECREASING' | 'STABLE' | 'VOLATILE' = 'STABLE';
  if (cv > 0.35 && Math.abs(slope) < stdDev * 0.15) {
    direction = 'VOLATILE';
  } else if (slope > Math.max(0.25, meanY * 0.01)) {
    direction = 'INCREASING';
  } else if (slope < -Math.max(0.25, meanY * 0.01)) {
    direction = 'DECREASING';
  }

  return {
    direction,
    slopePerHour: Number(slope.toFixed(3)),
    stdDev: Number(stdDev.toFixed(2)),
    explanation: `Ordinary Least Squares linear slope across ${n} intervals: ${slope >= 0 ? '+' : ''}${slope.toFixed(2)} units/step, std dev ${stdDev.toFixed(2)} (CV ${(cv * 100).toFixed(0)}%).`,
  };
}
