import type { DatabaseSync } from 'node:sqlite';
import {
  POLLUTANT_SCALES,
  colorForPollutantValue,
  computeDownwindCorridor,
  computeIndianNaqi,
  haversineKm,
  interpolateIdwGrid,
  type DataClassification,
  type DispersionLevel,
  type EarlyWarningCategory,
  type EarlyWarningLifecycle,
  type EarlyWarningSeverity,
  type HeatmapPollutant,
  type ParameterCode,
} from '@kulo/shared';
import type { ConnectorEnvConfig } from './dataConnectors.js';
import { fetchLiveDelhiExternalAq, fetchDelhiExternalAqTimeline } from './openMeteoAq.js';
import { fetchDelhiWindField } from './openMeteoWind.js';

export interface HeatmapPointRecord {
  id: string;
  label: string;
  wardId: string;
  wardNumber: string;
  wardName: string;
  lat: number;
  lng: number;
  pollutant: HeatmapPollutant;
  value: number | null;
  unit: string;
  color: string;
  observedAt: string;
  sourceName: string;
  classification: DataClassification;
  qualityStatus: string;
}

export interface WardHeatmapStat {
  wardId: string;
  wardNumber: string;
  wardName: string;
  jurisdiction: string;
  centroidLat: number;
  centroidLng: number;
  mean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  sensorCount: number;
  observationCount: number;
  coverageAdequate: boolean;
  classification: DataClassification | 'UNAVAILABLE';
  color: string;
}

function medianOf(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const val = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return Number(val.toFixed(1));
}

export async function buildHeatmapPayload(params: {
  db: DatabaseSync;
  env: ConnectorEnvConfig;
  cityId: string;
  pollutant: HeatmapPollutant;
  mode: 'POINT' | 'INTERPOLATED' | 'WARD' | 'SURFACE_3D';
  sourceMode: 'DEMO' | 'EXTERNAL_CAMS' | 'COMBINED';
  timestamp?: string;
}) {
  const { db, env, cityId, pollutant, mode, sourceMode, timestamp } = params;
  const scale = POLLUTANT_SCALES[pollutant];
  const targetMs = timestamp && !Number.isNaN(Date.parse(timestamp)) ? Date.parse(timestamp) : Date.now();
  const windowStart = new Date(targetMs - 2 * 3600000).toISOString();
  const windowEnd = new Date(targetMs + 15 * 60000).toISOString();

  const points: HeatmapPointRecord[] = [];

  // 1. Sensor / Demo points from DB
  if (sourceMode === 'DEMO' || sourceMode === 'COMBINED') {
    const sensors = db
      .prepare(
        `SELECT s.id, s.node_id, s.name, s.ward_id, s.lat, s.lng, s.data_status, w.ward_number, w.name as ward_name
         FROM sensors s JOIN wards w ON s.ward_id = w.id
         WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND s.status != 'MAINTENANCE'`
      )
      .all(cityId) as Array<Record<string, unknown>>;

    for (const s of sensors) {
      const sId = String(s.id);
      const classification: DataClassification = env.demoMode || s.data_status === 'DEMO' ? 'DEMONSTRATION' : 'MEASURED';

      let val: number | null = null;
      let obsAt = new Date(targetMs).toISOString();
      let qStatus = 'MISSING';

      if (pollutant === 'AQI') {
        const rows = db
          .prepare(
            `SELECT parameter, AVG(validated_value) as val, MAX(observed_at) as ts
             FROM observations
             WHERE sensor_id = ? AND validated_value IS NOT NULL AND observed_at >= ? AND observed_at <= ?
             GROUP BY parameter`
          )
          .all(sId, windowStart, windowEnd) as Array<{ parameter: ParameterCode; val: number; ts: string }>;
        const conc: Partial<Record<ParameterCode, number>> = {};
        for (const r of rows) {
          conc[r.parameter] = r.val;
          if (r.ts) obsAt = r.ts;
        }
        const naqi = computeIndianNaqi(conc, classification);
        val = naqi.aqiValue;
        qStatus = naqi.calculable ? (naqi.provisional ? 'PROVISIONAL_NAQI' : 'VALID') : 'MISSING';
      } else if (pollutant !== 'NH3' && pollutant !== 'SO2') {
        const row = db
          .prepare(
            `SELECT validated_value, observed_at, quality_flag
             FROM observations
             WHERE sensor_id = ? AND parameter = ? AND observed_at >= ? AND observed_at <= ?
             ORDER BY observed_at DESC LIMIT 1`
          )
          .get(sId, pollutant, windowStart, windowEnd) as
          | { validated_value: number | null; observed_at: string; quality_flag: string }
          | undefined;
        if (row) {
          val = row.validated_value !== null ? Number(row.validated_value) : null;
          obsAt = row.observed_at;
          qStatus = row.quality_flag;
        }
      }

      if (val !== null) {
        points.push({
          id: sId,
          label: `${s.node_id} — ${s.name}`,
          wardId: String(s.ward_id),
          wardNumber: String(s.ward_number),
          wardName: String(s.ward_name),
          lat: Number(s.lat),
          lng: Number(s.lng),
          pollutant,
          value: Number(val.toFixed(pollutant === 'CO' ? 2 : 1)),
          unit: scale.unit,
          color: colorForPollutantValue(pollutant, val),
          observedAt: obsAt,
          sourceName: env.demoMode ? 'KULO Demo Simulation Engine' : 'KULO Sensor Network',
          classification,
          qualityStatus: qStatus,
        });
      }
    }
  }

  // 2. External CAMS Live / Historical points
  if ((sourceMode === 'EXTERNAL_CAMS' || sourceMode === 'COMBINED') && cityId === 'city-delhi') {
    const ext = await fetchLiveDelhiExternalAq(env.enableLiveWeather);
    for (const pt of ext.points) {
      let val: number | null = null;
      if (pollutant === 'PM2_5') val = pt.pm25;
      else if (pollutant === 'PM10') val = pt.pm10;
      else if (pollutant === 'NO2') val = pt.no2;
      else if (pollutant === 'SO2') val = pt.so2;
      else if (pollutant === 'CO') val = pt.co;
      else if (pollutant === 'O3') val = pt.o3;
      else if (pollutant === 'AQI') val = pt.aqi;
      else if (pollutant === 'NH3') val = pt.nh3; // honestly null

      if (val !== null) {
        points.push({
          id: pt.id,
          label: pt.label,
          wardId: pt.wardId,
          wardNumber: pt.wardNumber,
          wardName: pt.wardName,
          lat: pt.lat,
          lng: pt.lng,
          pollutant,
          value: val,
          unit: scale.unit,
          color: colorForPollutantValue(pollutant, val),
          observedAt: pt.observedAt,
          sourceName: pt.source,
          classification: pt.classification,
          qualityStatus: 'MODELLED_CAMS',
        });
      }
    }
  }

  // 3. IDW Spatial Interpolation Grid (when requested or in INTERPOLATED/SURFACE_3D mode)
  const validSpatialPts = points
    .filter((p) => p.value !== null)
    .map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, value: p.value as number }));

  const interpolatedCells = interpolateIdwGrid({
    points: validSpatialPts,
    bounds: { minLat: 28.4, maxLat: 28.88, minLng: 76.84, maxLng: 77.35 },
    rows: 18,
    cols: 18,
    power: 2,
    maxRadiusKm: 9,
  }).map((c) => ({
    ...c,
    color: colorForPollutantValue(pollutant, c.value),
  }));

  // 4. Ward-level Aggregation
  const wards = db
    .prepare('SELECT id, ward_number, name, jurisdiction, centroid_lat, centroid_lng FROM wards WHERE city_id = ? ORDER BY ward_number ASC')
    .all(cityId) as Array<Record<string, unknown>>;

  const ptsByWard = new Map<string, HeatmapPointRecord[]>();
  for (const pt of points) {
    const arr = ptsByWard.get(pt.wardId) ?? [];
    arr.push(pt);
    ptsByWard.set(pt.wardId, arr);
  }

  const wardAggregates: WardHeatmapStat[] = wards.map((w) => {
    const wId = String(w.id);
    const wPts = ptsByWard.get(wId) ?? [];
    const vals = wPts.map((p) => p.value).filter((v): v is number => v !== null);
    if (vals.length === 0) {
      return {
        wardId: wId,
        wardNumber: String(w.ward_number),
        wardName: String(w.name),
        jurisdiction: String(w.jurisdiction ?? 'MCD'),
        centroidLat: Number(w.centroid_lat),
        centroidLng: Number(w.centroid_lng),
        mean: null,
        median: null,
        min: null,
        max: null,
        sensorCount: 0,
        observationCount: 0,
        coverageAdequate: false,
        classification: 'UNAVAILABLE',
        color: '#94A3B8',
      };
    }

    const mean = Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(pollutant === 'CO' ? 2 : 1));
    const hasDemo = wPts.some((p) => p.classification === 'DEMONSTRATION');
    const classification: DataClassification = hasDemo ? 'DEMONSTRATION' : wPts[0].classification;

    return {
      wardId: wId,
      wardNumber: String(w.ward_number),
      wardName: String(w.name),
      jurisdiction: String(w.jurisdiction ?? 'MCD'),
      centroidLat: Number(w.centroid_lat),
      centroidLng: Number(w.centroid_lng),
      mean,
      median: medianOf(vals),
      min: Math.min(...vals),
      max: Math.max(...vals),
      sensorCount: wPts.length,
      observationCount: wPts.length,
      coverageAdequate: wPts.length >= 1,
      classification,
      color: colorForPollutantValue(pollutant, mean),
    };
  });

  const isUnavailable = points.length === 0;
  return {
    cityId,
    pollutant,
    mode,
    sourceMode,
    timestamp: new Date(targetMs).toISOString(),
    scale,
    dataAvailable: !isUnavailable,
    unavailableReason: isUnavailable
      ? `No ${pollutant} measurements or model records are available from the selected source (${sourceMode}).`
      : null,
    interpolationMethod:
      mode === 'INTERPOLATED' || mode === 'SURFACE_3D'
        ? 'Inverse Distance Weighting (IDW, power=2, max radius=9 km; cells beyond radius omitted rather than extrapolated)'
        : null,
    points,
    interpolatedCells,
    wardAggregates,
  };
}

export async function buildDispersionPayload(params: {
  db: DatabaseSync;
  env: ConnectorEnvConfig;
  cityId: string;
  level: DispersionLevel;
  pollutant: HeatmapPollutant;
  sourceMode: 'DEMO' | 'EXTERNAL_CAMS' | 'COMBINED';
}) {
  const { db, env, cityId, level, pollutant, sourceMode } = params;
  const [heatmap, wind] = await Promise.all([
    buildHeatmapPayload({ db, env, cityId, pollutant, mode: 'POINT', sourceMode }),
    fetchDelhiWindField(env.enableLiveWeather),
  ]);

  const highThreshold = heatmap.scale.bands[2]?.min ?? 60;
  const hotspots = heatmap.points
    .filter((p) => p.value !== null && p.value >= highThreshold)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
    .slice(0, 6);

  const wards = db
    .prepare('SELECT id, ward_number, name, jurisdiction, centroid_lat, centroid_lng FROM wards WHERE city_id = ?')
    .all(cityId) as Array<{
    id: string;
    ward_number: string;
    name: string;
    jurisdiction: string;
    centroid_lat: number;
    centroid_lng: number;
  }>;

  const corridors =
    level === 'INDICATIVE' && wind.status === 'LIVE' && wind.current.vectors.length > 0
      ? hotspots.map((hs) => {
          // Nearest live wind vector
          let nearest = wind.current.vectors[0];
          let minDist = Infinity;
          for (const v of wind.current.vectors) {
            const d = haversineKm(hs.lat, hs.lng, v.lat, v.lng);
            if (d < minDist) {
              minDist = d;
              nearest = v;
            }
          }
          const corridor = computeDownwindCorridor({
            originId: hs.id,
            originName: hs.label,
            originLat: hs.lat,
            originLng: hs.lng,
            concentration: hs.value ?? 0,
            pollutant: heatmap.scale.label,
            unit: heatmap.scale.unit,
            windSpeedKmh: nearest.windSpeedKmh,
            windFromDeg: nearest.windDirectionDeg,
          });

          // Identify nearby wards inside downwind sector
          const exposedWards = wards
            .filter((w) => {
              if (w.id === hs.wardId) return false;
              const dist = haversineKm(hs.lat, hs.lng, w.centroid_lat, w.centroid_lng);
              if (dist > corridor.reachKm || dist < 0.4) return false;
              const y = Math.sin(((w.centroid_lng - hs.lng) * Math.PI) / 180) * Math.cos((w.centroid_lat * Math.PI) / 180);
              const x =
                Math.cos((hs.lat * Math.PI) / 180) * Math.sin((w.centroid_lat * Math.PI) / 180) -
                Math.sin((hs.lat * Math.PI) / 180) *
                  Math.cos((w.centroid_lat * Math.PI) / 180) *
                  Math.cos(((w.centroid_lng - hs.lng) * Math.PI) / 180);
              const brng = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
              const diff = Math.abs(((brng - corridor.downwindBearingDeg + 540) % 360) - 180);
              return diff <= corridor.halfAngleDeg;
            })
            .slice(0, 8)
            .map((w) => ({
              wardId: w.id,
              wardNumber: w.ward_number,
              wardName: w.name,
              jurisdiction: w.jurisdiction,
              distanceKm: Number(haversineKm(hs.lat, hs.lng, w.centroid_lat, w.centroid_lng).toFixed(1)),
            }));

          return { ...corridor, exposedWards };
        })
      : [];

  return {
    cityId,
    level,
    levelDescription:
      level === 'OBSERVATIONAL'
        ? 'Level 1 — Observational Overlay: displays concentration points alongside wind vectors for visual comparison without plume projection.'
        : level === 'INDICATIVE'
        ? 'Level 2 — Indicative Dispersion Analysis: directional downwind sector corridors derived from 10m wind vectors. Explicit assumptions apply; NOT a validated Gaussian/Eulerian plume forecast.'
        : 'Level 3 — Atmospheric Dispersion Modelling Architecture: ready for HYSPLIT / AERMOD meteorological + emissions integration (external solver not currently connected).',
    pollutant,
    unit: heatmap.scale.unit,
    thresholdUsed: highThreshold,
    windStatus: wind.status,
    windObservedAt: wind.observedAt,
    avgWindSpeedKmh: wind.current.avgSpeedKmh,
    avgWindDirectionDeg: wind.current.avgDirectionDeg,
    avgBoundaryLayerHeightM: wind.current.avgBoundaryLayerHeightM,
    hotspots,
    corridors,
    level3Architecture: {
      supportedEngines: ['NOAA HYSPLIT', 'US EPA AERMOD', 'WRF-Chem'],
      status: 'UNAVAILABLE',
      requiredInputs: [
        'Gridded 3D meteorological profile (U/V wind, boundary-layer height, stability class)',
        'Point/area/line emissions inventory (kg/hr)',
        'Receptor grid & terrain elevation (SRTM/DEM)',
      ],
      auditFields: ['modelVersion', 'runTimestamp', 'inputWeatherRunId', 'emissionsSnapshotId', 'assumptions'],
      note: 'No Level 3 dispersion model run is currently configured; KULO refuses to fabricate plume contours.',
    },
  };
}

export interface EarlyWarningAlertRecord {
  id: string;
  category: EarlyWarningCategory;
  severity: EarlyWarningSeverity;
  lifecycleStatus: EarlyWarningLifecycle;
  locationLabel: string;
  wardId: string | null;
  wardName: string | null;
  buildingId: string | null;
  buildingName: string | null;
  lat: number | null;
  lng: number | null;
  pollutant: string;
  measuredValue: number | null;
  unit: string | null;
  thresholdValue: number | null;
  thresholdRule: string;
  observedAt: string;
  sourceName: string;
  dataClassification: DataClassification;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  recommendedAction: string;
  assignedUser: string | null;
  resolutionNotes: string | null;
  traceableEvidence: string;
}

function mapLegacyStatus(s: string): EarlyWarningLifecycle {
  if (s === 'OPEN' || s === 'ACTIVE') return 'ACTIVE';
  if (s === 'ACKNOWLEDGED') return 'ACKNOWLEDGED';
  if (s === 'IN_PROGRESS' || s === 'UNDER_INVESTIGATION') return 'UNDER_INVESTIGATION';
  if (s === 'RESOLVED') return 'RESOLVED';
  return 'ARCHIVED';
}

function mapLegacySeverity(s: string): EarlyWarningSeverity {
  if (s === 'CRITICAL') return 'CRITICAL';
  if (s === 'HIGH' || s === 'WARNING') return 'WARNING';
  if (s === 'ATTENTION' || s === 'ADVISORY') return 'ADVISORY';
  return 'INFORMATIONAL';
}

export async function buildEarlyWarningAlerts(params: {
  db: DatabaseSync;
  env: ConnectorEnvConfig;
  cityId: string;
  includePrivateNotes: boolean;
}): Promise<{
  alerts: EarlyWarningAlertRecord[];
  notificationProviders: Array<{ channel: string; status: 'ACTIVE' | 'UNAVAILABLE'; detail: string }>;
}> {
  const { db, env, cityId, includePrivateNotes } = params;
  const rows = db
    .prepare('SELECT * FROM alerts WHERE city_id = ? ORDER BY start_time DESC')
    .all(cityId) as Array<Record<string, unknown>>;

  const wardsById = new Map(
    (
      db.prepare('SELECT id, ward_number, name, centroid_lat, centroid_lng FROM wards WHERE city_id = ?').all(cityId) as Array<{
        id: string;
        ward_number: string;
        name: string;
        centroid_lat: number;
        centroid_lng: number;
      }>
    ).map((w) => [w.id, w])
  );

  const sensorsById = new Map(
    (
      db.prepare('SELECT id, ward_id, lat, lng, name, node_id FROM sensors WHERE city_id = ?').all(cityId) as Array<{
        id: string;
        ward_id: string;
        lat: number;
        lng: number;
        name: string;
        node_id: string;
      }>
    ).map((s) => [s.id, s])
  );

  const buildingsById = new Map(
    (
      db.prepare('SELECT id, ward_id, lat, lng, name FROM buildings WHERE city_id = ?').all(cityId) as Array<{
        id: string;
        ward_id: string;
        lat: number;
        lng: number;
        name: string;
      }>
    ).map((b) => [b.id, b])
  );

  const alerts: EarlyWarningAlertRecord[] = rows.map((r) => {
    const scope = String(r.scope);
    const entityId = String(r.entity_id);
    const param = String(r.parameter);
    const envType = String(r.environment_type);

    let category: EarlyWarningCategory = 'PM_EXCEEDANCE';
    if (param === 'CONNECTIVITY') category = 'SENSOR_UNAVAILABLE';
    else if (param === 'QUALITY') category = 'SENSOR_MALFUNCTION';
    else if (envType === 'INDOOR') category = 'POOR_INDOOR_AQ';
    else if (param === 'NO2') category = 'NO2_EXCEEDANCE';
    else if (param === 'O3') category = 'HIGH_OZONE';
    else if (Number(r.current_value ?? 0) >= 120) category = 'CRITICAL_CONCENTRATION';

    let lat: number | null = null;
    let lng: number | null = null;
    let wardId: string | null = null;
    let wardName: string | null = null;
    let buildingId: string | null = null;
    let buildingName: string | null = null;

    if (scope === 'WARD' && wardsById.has(entityId)) {
      const w = wardsById.get(entityId)!;
      lat = w.centroid_lat;
      lng = w.centroid_lng;
      wardId = w.id;
      wardName = `${w.ward_number} — ${w.name}`;
    } else if (scope === 'SENSOR' && sensorsById.has(entityId)) {
      const s = sensorsById.get(entityId)!;
      lat = s.lat;
      lng = s.lng;
      wardId = s.ward_id;
      const w = wardsById.get(s.ward_id);
      wardName = w ? `${w.ward_number} — ${w.name}` : null;
    } else if ((scope === 'BUILDING' || scope === 'ROOM')) {
      const bId = entityId.includes('-r') ? entityId.split('-r')[0] : entityId;
      const b = buildingsById.get(bId);
      if (b) {
        lat = b.lat;
        lng = b.lng;
        buildingId = b.id;
        buildingName = b.name;
        wardId = b.ward_id;
        const w = wardsById.get(b.ward_id);
        wardName = w ? `${w.ward_number} — ${w.name}` : null;
      }
    }

    const isDemo = String(r.data_status) === 'DEMO' || env.demoMode;
    return {
      id: String(r.id),
      category,
      severity: mapLegacySeverity(String(r.severity)),
      lifecycleStatus: mapLegacyStatus(String(r.status)),
      locationLabel: String(r.entity_name),
      wardId,
      wardName,
      buildingId,
      buildingName,
      lat,
      lng,
      pollutant: param,
      measuredValue: r.current_value !== null ? Number(r.current_value) : null,
      unit: r.unit ? String(r.unit) : null,
      thresholdValue: r.threshold_value !== null ? Number(r.threshold_value) : null,
      thresholdRule: String(r.trigger_rule),
      observedAt: String(r.start_time),
      sourceName: isDemo ? 'KULO Demo Simulation Engine' : 'KULO Network',
      dataClassification: isDemo ? 'DEMONSTRATION' : 'MEASURED',
      confidence: param === 'QUALITY' ? 'MEDIUM' : 'HIGH',
      recommendedAction:
        category === 'SENSOR_UNAVAILABLE'
          ? 'Dispatch field crew to check battery, solar charger, and telemetry link.'
          : category === 'SENSOR_MALFUNCTION'
          ? 'Clean optical sensor chamber and verify zero/span calibration.'
          : category === 'POOR_INDOOR_AQ'
          ? 'Verify ventilation dampers, filtration/HEPA runtime, and outdoor PM2.5 before opening windows.'
          : 'Inspect local corridor conditions and cross-check nearby reference stations.',
      assignedUser: includePrivateNotes && r.assigned_user ? String(r.assigned_user) : null,
      resolutionNotes: includePrivateNotes && r.resolution_notes ? String(r.resolution_notes) : null,
      traceableEvidence: `Rule "${r.trigger_rule}" evaluated on ${r.entity_name} at ${r.start_time}.`,
    };
  });

  // Add derived live weather / CAMS external alerts if active (never fake!)
  if (cityId === 'city-delhi' && env.enableLiveWeather) {
    const [wind, extAq] = await Promise.all([
      fetchDelhiWindField(env.enableLiveWeather),
      fetchLiveDelhiExternalAq(env.enableLiveWeather),
    ]);

    if (wind.status === 'LIVE' && wind.current.avgSpeedKmh !== null && wind.current.avgSpeedKmh < 4) {
      alerts.unshift({
        id: 'alt-live-stagnation',
        category: 'WEATHER_RISK',
        severity: 'ADVISORY',
        lifecycleStatus: 'ACTIVE',
        locationLabel: 'Delhi NCT Atmospheric Boundary',
        wardId: null,
        wardName: 'City-wide Meteorological Context',
        buildingId: null,
        buildingName: null,
        lat: 28.6139,
        lng: 77.209,
        pollutant: 'WIND_SPEED',
        measuredValue: wind.current.avgSpeedKmh,
        unit: 'km/h',
        thresholdValue: 4.0,
        thresholdRule: 'Low 10m wind speed (< 4.0 km/h) reduces horizontal pollutant dispersion',
        observedAt: wind.observedAt,
        sourceName: wind.source,
        dataClassification: 'MODELLED',
        confidence: 'HIGH',
        recommendedAction: 'Monitor accumulation in high-traffic wards and check boundary-layer height trends.',
        assignedUser: null,
        resolutionNotes: null,
        traceableEvidence: `Live Open-Meteo 4×4 grid mean wind speed = ${wind.current.avgSpeedKmh} km/h (BLH: ${wind.current.avgBoundaryLayerHeightM ?? '—'} m).`,
      });
    }

    if (extAq.status === 'EXTERNAL') {
      const highExt = extAq.points.filter((p) => (p.pm25 ?? 0) >= 90).sort((a, b) => (b.pm25 ?? 0) - (a.pm25 ?? 0))[0];
      if (highExt) {
        alerts.unshift({
          id: `alt-ext-cams-${highExt.id}`,
          category: (highExt.pm25 ?? 0) >= 120 ? 'CRITICAL_CONCENTRATION' : 'PM_EXCEEDANCE',
          severity: (highExt.pm25 ?? 0) >= 120 ? 'CRITICAL' : 'WARNING',
          lifecycleStatus: 'ACTIVE',
          locationLabel: highExt.label,
          wardId: highExt.wardId,
          wardName: `${highExt.wardNumber} — ${highExt.wardName}`,
          buildingId: null,
          buildingName: null,
          lat: highExt.lat,
          lng: highExt.lng,
          pollutant: 'PM2_5',
          measuredValue: highExt.pm25,
          unit: 'µg/m³',
          thresholdValue: 90,
          thresholdRule: 'External CAMS regional PM2.5 ≥ 90 µg/m³ (CPCB Very Poor / Severe band)',
          observedAt: highExt.observedAt,
          sourceName: highExt.source,
          dataClassification: 'MODELLED',
          confidence: 'MEDIUM',
          recommendedAction: 'Cross-verify with ground reference monitors and advise sensitive groups in this corridor.',
          assignedUser: null,
          resolutionNotes: null,
          traceableEvidence: `Copernicus CAMS model grid point ${highExt.label} reported PM2.5 = ${highExt.pm25} µg/m³ at ${highExt.observedAt}.`,
        });
      }
    }
  }

  return {
    alerts,
    notificationProviders: [
      { channel: 'Dashboard In-App Feed', status: 'ACTIVE', detail: 'Active in operational shell and /app/alerts' },
      { channel: 'Webhook (ALERT_WEBHOOK_URL)', status: process.env.ALERT_WEBHOOK_URL ? 'ACTIVE' : 'UNAVAILABLE', detail: process.env.ALERT_WEBHOOK_URL ? 'Configured' : 'Set ALERT_WEBHOOK_URL to enable external webhooks' },
      { channel: 'Email (SMTP)', status: 'UNAVAILABLE', detail: 'SMTP provider credentials not configured' },
      { channel: 'SMS Gateway', status: 'UNAVAILABLE', detail: 'SMS provider credentials not configured' },
    ],
  };
}

export async function buildForecastPayload(params: {
  db: DatabaseSync;
  env: ConnectorEnvConfig;
  cityId: string;
  pollutant: HeatmapPollutant;
  windReductionPct?: number;
  emissionReductionPct?: number;
}) {
  const { db, env, cityId, pollutant, emissionReductionPct = 0 } = params;
  const [extTimeline, wind] = await Promise.all([
    fetchDelhiExternalAqTimeline(env.enableLiveWeather),
    fetchDelhiWindField(env.enableLiveWeather),
  ]);

  const windByTime = new Map(wind.frames.map((f) => [f.timestamp.slice(0, 13), f]));

  // Aggregate external CAMS past + forecast across the 12 Delhi points
  const camsSeries = extTimeline.frames.map((frame) => {
    const vals = frame.points
      .map((p) => {
        if (pollutant === 'PM2_5') return p.pm25;
        if (pollutant === 'PM10') return p.pm10;
        if (pollutant === 'NO2') return p.no2;
        if (pollutant === 'O3') return p.o3;
        if (pollutant === 'SO2') return p.so2;
        if (pollutant === 'CO') return p.co;
        if (pollutant === 'AQI') return p.aqi;
        return null;
      })
      .filter((v): v is number => v !== null);

    const mean = vals.length ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)) : null;
    const scenarioVal =
      mean !== null && frame.isForecast && emissionReductionPct > 0
        ? Number((mean * (1 - emissionReductionPct / 100)).toFixed(1))
        : null;
    const wFrame = windByTime.get(frame.timestamp.slice(0, 13));

    return {
      timestamp: frame.timestamp,
      isForecast: frame.isForecast,
      classification: frame.classification,
      value: mean,
      scenarioValue: scenarioVal,
      minValue: vals.length ? Math.min(...vals) : null,
      maxValue: vals.length ? Math.max(...vals) : null,
      windSpeedKmh: wFrame?.avgSpeedKmh ?? null,
      boundaryLayerHeightM: wFrame?.avgBoundaryLayerHeightM ?? null,
    };
  });

  // Demo historical city hourly series for comparison (strictly past observations!)
  const since48h = new Date(Date.now() - 48 * 3600000).toISOString();
  const demoSeries =
    pollutant === 'PM2_5' || pollutant === 'PM10' || pollutant === 'NO2'
      ? (db
          .prepare(
            `SELECT substr(o.observed_at, 1, 13) || ':00:00Z' as timestamp,
              AVG(o.validated_value) as value
             FROM observations o
             JOIN sensors s ON o.sensor_id = s.id
             WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.parameter = ?
               AND o.validated_value IS NOT NULL AND o.observed_at >= ?
             GROUP BY timestamp ORDER BY timestamp ASC`
          )
          .all(cityId, pollutant, since48h) as Array<{ timestamp: string; value: number }>).map((r) => ({
          timestamp: r.timestamp,
          value: Number(r.value.toFixed(1)),
          classification: env.demoMode ? ('DEMONSTRATION' as const) : ('MEASURED' as const),
        }))
      : [];

  return {
    cityId,
    pollutant,
    unit: POLLUTANT_SCALES[pollutant].unit,
    externalStatus: extTimeline.status,
    externalSource: extTimeline.source,
    externalAttribution: extTimeline.attribution,
    note: extTimeline.note,
    scenarioNote:
      emissionReductionPct > 0
        ? `Illustrative linear sensitivity (-${emissionReductionPct}% local load scaling applied to future CAMS forecast points only; not a photochemical WRF-Chem simulation).`
        : null,
    camsSeries,
    demoSeries,
  };
}
