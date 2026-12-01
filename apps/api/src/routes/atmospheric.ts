import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import {
  POLLUTANT_SCALES,
  computeFogVisibilityMetrics,
  computeIndianNaqi,
  hasPermission,
  type DispersionLevel,
  type HeatmapPollutant,
} from '@kulo/shared';
import type { ConnectorEnvConfig } from '../services/dataConnectors.js';
import { resolveRequestUser } from '../services/auth.js';
import {
  buildDispersionPayload,
  buildEarlyWarningAlerts,
  buildForecastPayload,
  buildHeatmapPayload,
} from '../services/atmospheric.js';
import { fetchDelhiWindField } from '../services/openMeteoWind.js';
import { fetchLiveDelhiExternalAq } from '../services/openMeteoAq.js';

const VALID_POLLUTANTS = new Set<HeatmapPollutant>(['PM2_5', 'PM10', 'NO2', 'SO2', 'CO', 'O3', 'NH3', 'AQI']);

function parsePollutant(raw?: string): HeatmapPollutant {
  const up = String(raw || 'PM2_5').toUpperCase() as HeatmapPollutant;
  return VALID_POLLUTANTS.has(up) ? up : 'PM2_5';
}

export function registerAtmosphericRoutes(app: FastifyInstance, db: DatabaseSync, env: ConnectorEnvConfig): void {
  app.get('/api/atmospheric/air-quality-overview', async (req) => {
    const { cityId = 'city-delhi', sourceMode = 'COMBINED' } = req.query as {
      cityId?: string;
      sourceMode?: 'DEMO' | 'EXTERNAL_CAMS' | 'COMBINED';
    };

    const [extAq, wind, pm25Map] = await Promise.all([
      fetchLiveDelhiExternalAq(env.enableLiveWeather),
      fetchDelhiWindField(env.enableLiveWeather),
      buildHeatmapPayload({
        db,
        env,
        cityId,
        pollutant: 'PM2_5',
        mode: 'WARD',
        sourceMode,
      }),
    ]);

    const avgExt = (getter: (p: any) => number | null): number | null => {
      const vals = extAq.points.map(getter).filter((v): v is number => v !== null);
      return vals.length ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)) : null;
    };

    const extSummary = {
      PM2_5: avgExt((p) => p.pm25),
      PM10: avgExt((p) => p.pm10),
      NO2: avgExt((p) => p.no2),
      SO2: avgExt((p) => p.so2),
      CO: avgExt((p) => p.co),
      O3: avgExt((p) => p.o3),
      NH3: null,
    };

    const naqi = computeIndianNaqi(extSummary, 'MODELLED');

    return {
      cityId,
      scales: POLLUTANT_SCALES,
      externalCams: {
        status: extAq.status,
        observedAt: extAq.observedAt,
        source: extAq.source,
        attribution: extAq.attribution,
        summary: extSummary,
        naqi,
        points: extAq.points,
      },
      windSummary: {
        status: wind.status,
        observedAt: wind.observedAt,
        avgSpeedKmh: wind.current.avgSpeedKmh,
        avgDirectionDeg: wind.current.avgDirectionDeg,
        avgBoundaryLayerHeightM: wind.current.avgBoundaryLayerHeightM,
      },
      wardCoverage: {
        totalWards: pm25Map.wardAggregates.length,
        monitoredWards: pm25Map.wardAggregates.filter((w) => w.coverageAdequate).length,
      },
    };
  });

  app.get('/api/atmospheric/heatmap', async (req) => {
    const {
      cityId = 'city-delhi',
      pollutant = 'PM2_5',
      mode = 'POINT',
      sourceMode = 'COMBINED',
      timestamp,
    } = req.query as {
      cityId?: string;
      pollutant?: string;
      mode?: 'POINT' | 'INTERPOLATED' | 'WARD' | 'SURFACE_3D';
      sourceMode?: 'DEMO' | 'EXTERNAL_CAMS' | 'COMBINED';
      timestamp?: string;
    };

    return buildHeatmapPayload({
      db,
      env,
      cityId,
      pollutant: parsePollutant(pollutant),
      mode,
      sourceMode,
      timestamp,
    });
  });

  app.get('/api/atmospheric/wind', async (req) => {
    const { cityId = 'city-delhi' } = req.query as { cityId?: string };
    if (cityId !== 'city-delhi') {
      return {
        cityId,
        status: 'UNAVAILABLE',
        classification: 'UNAVAILABLE',
        observedAt: new Date().toISOString(),
        source: 'Open-Meteo Meteorological NWP Grid',
        attribution: 'Weather data by Open-Meteo.com',
        resolutionNote: '4x4 Delhi wind grid is configured for city-delhi.',
        bounds: { minLat: 0, maxLat: 0, minLng: 0, maxLng: 0 },
        current: { vectors: [] },
        windRose24h: [],
        frames: [],
      };
    }
    return fetchDelhiWindField(env.enableLiveWeather);
  });

  app.get('/api/atmospheric/dispersion', async (req) => {
    const {
      cityId = 'city-delhi',
      level = 'INDICATIVE',
      pollutant = 'PM2_5',
      sourceMode = 'COMBINED',
    } = req.query as {
      cityId?: string;
      level?: DispersionLevel;
      pollutant?: string;
      sourceMode?: 'DEMO' | 'EXTERNAL_CAMS' | 'COMBINED';
    };

    return buildDispersionPayload({
      db,
      env,
      cityId,
      level,
      pollutant: parsePollutant(pollutant),
      sourceMode,
    });
  });

  app.get('/api/atmospheric/forecast', async (req) => {
    const {
      cityId = 'city-delhi',
      pollutant = 'PM2_5',
      emissionReductionPct = '0',
    } = req.query as {
      cityId?: string;
      pollutant?: string;
      emissionReductionPct?: string;
    };

    return buildForecastPayload({
      db,
      env,
      cityId,
      pollutant: parsePollutant(pollutant),
      emissionReductionPct: Math.min(80, Math.max(0, Number(emissionReductionPct) || 0)),
    });
  });

  app.get('/api/atmospheric/early-warnings', async (req) => {
    const { cityId = 'city-delhi' } = req.query as { cityId?: string };
    const user = resolveRequestUser(db, req);
    return buildEarlyWarningAlerts({
      db,
      env,
      cityId,
      includePrivateNotes: hasPermission(user.role, 'VIEW_PRIVATE_OPERATOR_NOTES'),
    });
  });

  app.get('/api/atmospheric/fog-monitor', async (req) => {
    const { cityId = 'city-delhi' } = req.query as { cityId?: string };
    const since3h = new Date(Date.now() - 3 * 3600000).toISOString();
    const since24h = new Date(Date.now() - 24 * 3600000).toISOString();

    const wind = await fetchDelhiWindField(env.enableLiveWeather);
    const windSpeedKmh = wind.current.avgSpeedKmh ?? 6.5;

    const wardRows = db
      .prepare(
        `SELECT
          w.id as ward_id,
          w.ward_number,
          w.name as ward_name,
          w.zone_label,
          w.jurisdiction,
          w.centroid_lat,
          w.centroid_lng,
          AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
          AVG(CASE WHEN o.parameter = 'PM10' THEN o.validated_value END) as pm10,
          AVG(CASE WHEN o.parameter = 'TEMPERATURE' THEN o.validated_value END) as temp,
          AVG(CASE WHEN o.parameter = 'HUMIDITY' THEN o.validated_value END) as rh,
          MAX(o.observed_at) as last_observed
        FROM wards w
        LEFT JOIN sensors s ON s.ward_id = w.id AND s.environment_type = 'OUTDOOR' AND s.status IN ('ONLINE', 'DELAYED')
        LEFT JOIN observations o ON o.sensor_id = s.id AND o.observed_at >= ? AND o.validated_value IS NOT NULL
        WHERE w.city_id = ?
        GROUP BY w.id`
      )
      .all(since3h, cityId) as Array<Record<string, unknown>>;

    const wards = wardRows
      .map((r) => {
        const pm25 = r.pm25 !== null ? Number(Number(r.pm25).toFixed(1)) : null;
        const pm10 = r.pm10 !== null ? Number(Number(r.pm10).toFixed(1)) : null;
        const tempC = r.temp !== null ? Number(Number(r.temp).toFixed(1)) : null;
        const humidityPct = r.rh !== null ? Number(Number(r.rh).toFixed(0)) : null;
        const fog = computeFogVisibilityMetrics({
          tempC,
          humidityPct,
          pm25UgM3: pm25,
          pm10UgM3: pm10,
          windSpeedKmh,
        });
        return {
          wardId: String(r.ward_id),
          wardNumber: String(r.ward_number),
          wardName: String(r.ward_name),
          zoneLabel: String(r.zone_label ?? 'Delhi'),
          jurisdiction: String(r.jurisdiction ?? 'MCD'),
          lat: Number(r.centroid_lat),
          lng: Number(r.centroid_lng),
          pm25,
          pm10,
          tempC,
          humidityPct,
          lastObserved: r.last_observed ? String(r.last_observed) : null,
          ...fog,
        };
      })
      .sort((a, b) => (a.estimatedVisibilityM ?? 99999) - (b.estimatedVisibilityM ?? 99999));

    const validWards = wards.filter((w) => w.calculable && w.estimatedVisibilityM !== null);
    const avgOf = (getter: (w: (typeof validWards)[number]) => number | null, digits = 1) => {
      const vals = validWards.map(getter).filter((v): v is number => v !== null);
      return vals.length ? Number((vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(digits)) : null;
    };

    const kpis = {
      totalWards: wards.length,
      monitoredWards: validWards.length,
      avgVisibilityM: validWards.length
        ? Math.round(validWards.reduce((s, w) => s + (w.estimatedVisibilityM ?? 0), 0) / validWards.length)
        : null,
      minVisibilityM: validWards.length
        ? Math.min(...validWards.map((w) => w.estimatedVisibilityM ?? 99999))
        : null,
      avgDewPointC: avgOf((w) => w.dewPointC),
      avgDewPointSpreadC: avgOf((w) => w.dewPointSpreadC),
      avgHumidityPct: avgOf((w) => w.humidityPct, 0),
      avgTempC: avgOf((w) => w.tempC),
      avgPm25: avgOf((w) => w.pm25),
      avgSmogFogCouplingIndex: avgOf((w) => w.smogFogCouplingIndex, 0),
      windSpeedKmh: Number(windSpeedKmh.toFixed(1)),
      windDirectionDeg: wind.current.avgDirectionDeg,
      boundaryLayerHeightM: wind.current.avgBoundaryLayerHeightM,
      veryDenseCount: validWards.filter((w) => w.category === 'VERY_DENSE_SMOG_FOG').length,
      denseCount: validWards.filter((w) => w.category === 'DENSE_FOG').length,
      moderateCount: validWards.filter((w) => w.category === 'MODERATE_FOG').length,
      mistHazeCount: validWards.filter((w) => w.category === 'MIST_HAZE').length,
      clearCount: validWards.filter((w) => w.category === 'CLEAR').length,
      fogImpactedWards: validWards.filter((w) => (w.estimatedVisibilityM ?? 9999) < 1000).length,
    };

    // 24h diurnal fog & dew-point trend across outdoor network
    const hourlyRows = db
      .prepare(
        `SELECT substr(o.observed_at, 1, 13) || ':00:00Z' as bucket,
          AVG(CASE WHEN o.parameter = 'TEMPERATURE' THEN o.validated_value END) as temp,
          AVG(CASE WHEN o.parameter = 'HUMIDITY' THEN o.validated_value END) as rh,
          AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
          AVG(CASE WHEN o.parameter = 'PM10' THEN o.validated_value END) as pm10
        FROM observations o
        JOIN sensors s ON s.id = o.sensor_id
        WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.observed_at >= ? AND o.validated_value IS NOT NULL
        GROUP BY bucket
        ORDER BY bucket ASC`
      )
      .all(cityId, since24h) as Array<Record<string, unknown>>;

    const trend24h = hourlyRows.map((hr) => {
      const t = hr.temp !== null ? Number(Number(hr.temp).toFixed(1)) : null;
      const rh = hr.rh !== null ? Number(Number(hr.rh).toFixed(0)) : null;
      const pm25 = hr.pm25 !== null ? Number(Number(hr.pm25).toFixed(1)) : null;
      const pm10 = hr.pm10 !== null ? Number(Number(hr.pm10).toFixed(1)) : null;
      const fog = computeFogVisibilityMetrics({ tempC: t, humidityPct: rh, pm25UgM3: pm25, pm10UgM3: pm10, windSpeedKmh });
      return {
        timestamp: String(hr.bucket),
        tempC: t,
        dewPointC: fog.dewPointC,
        dewPointSpreadC: fog.dewPointSpreadC,
        humidityPct: rh,
        pm25,
        estimatedVisibilityM: fog.estimatedVisibilityM,
        fogProbabilityPct: fog.fogProbabilityPct,
        smogFogCouplingIndex: fog.smogFogCouplingIndex,
      };
    });

    const buildCorridor = (id: string, name: string, subtitle: string, zoneMatcher: (z: string) => boolean) => {
      const match = validWards.filter((w) => zoneMatcher(w.zoneLabel));
      const pool = match.length ? match : validWards;
      const vis = pool.length ? Math.round(pool.reduce((s, w) => s + (w.estimatedVisibilityM ?? 0), 0) / pool.length) : null;
      const pm = pool.length ? Number((pool.reduce((s, w) => s + (w.pm25 ?? 0), 0) / pool.length).toFixed(1)) : null;
      const rh = pool.length ? Math.round(pool.reduce((s, w) => s + (w.humidityPct ?? 0), 0) / pool.length) : null;
      const spread = pool.length ? Number((pool.reduce((s, w) => s + (w.dewPointSpreadC ?? 0), 0) / pool.length).toFixed(1)) : null;
      const worst = pool[0];
      return {
        id,
        name,
        subtitle,
        wardsCount: match.length,
        avgVisibilityM: vis,
        avgPm25: pm,
        avgHumidityPct: rh,
        avgDewPointSpreadC: spread,
        worstWardName: worst?.wardName ?? null,
        worstVisibilityM: worst?.estimatedVisibilityM ?? null,
        category: worst?.category ?? 'CLEAR',
      };
    };

    const corridors = [
      buildCorridor('cor-igi', 'IGI Airport & Dwarka Expressway Corridor', 'Aviation low-visibility & southwest approach', (z) => z.includes('Najafgarh') || z.includes('West') || z.includes('Cantonment')),
      buildCorridor('cor-yamuna', 'Yamuna Floodplain & East Delhi Ring Road', 'River-moisture radiation fog & heavy traffic', (z) => z.includes('Shahdara') || z.includes('Central')),
      buildCorridor('cor-north', 'Outer Ring Road & Narela–Rohini Belt', 'Industrial aerosol + nocturnal inversion trapping', (z) => z.includes('Narela') || z.includes('Rohini') || z.includes('Civil Lines')),
      buildCorridor('cor-central', 'Lutyens NDMC & South Delhi Arterials', 'Urban heat-island moderated visibility corridor', (z) => z.includes('NDMC') || z.includes('South') || z.includes('Karol Bagh')),
    ];

    return {
      cityId,
      dataStatus: env.demoMode ? 'DEMO' : 'LIVE',
      observedAt: validWards[0]?.lastObserved ?? new Date().toISOString(),
      methodology:
        'IMD-aligned visibility bands estimated from ward Temperature (°C), Relative Humidity (%), PM2.5/PM10 hygroscopic extinction, and 10m wind speed.',
      kpis,
      corridors,
      trend24h,
      wards,
    };
  });
}
