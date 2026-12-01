import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  computeOutdoorAqi,
  hasPermission,
  isBuildingScopedRole,
  isWardScopedRole,
  PARAMETER_CATALOG,
  type ParameterCode,
} from '@kulo/shared';
import {
  canAccessCity,
  canAccessWard,
  getAuthorizedWardIds,
  resolveAuth,
  resolveRequestUser,
} from '../services/auth.js';
import { fetchCityWeather } from '../services/weatherConnector.js';
import { computeWardRankings, classifyTrend } from '../services/analytics.js';
import type { ConnectorEnvConfig } from '../services/dataConnectors.js';
import { loadDelhiGisBundle } from '../db/delhiGisLoader.js';
import { fetchLiveDelhiExternalAq } from '../services/openMeteoAq.js';

export function registerCoreRoutes(app: FastifyInstance, db: DatabaseSync, env: ConnectorEnvConfig): void {
  app.get('/api/health', async () => {
    const cityCount = (db.prepare('SELECT COUNT(*) as c FROM cities').get() as { c: number }).c;
    const sensorCount = (db.prepare('SELECT COUNT(*) as c FROM sensors').get() as { c: number }).c;
    return {
      status: 'ok',
      service: 'kulo-city-air-intelligence-api',
      timestamp: new Date().toISOString(),
      demoMode: env.demoMode,
      database: 'sqlite',
      cities: cityCount,
      sensors: sensorCount,
    };
  });

  app.get('/api/docs/openapi.json', async () => ({
    openapi: '3.0.3',
    info: {
      title: 'KULO City Air Intelligence API',
      version: '0.1.0',
      description: 'Municipal indoor and outdoor environmental monitoring, analytics, and operations API.',
    },
    paths: {
      '/api/health': { get: { summary: 'System health check' } },
      '/api/cities': { get: { summary: 'List configured cities' } },
      '/api/cities/{cityId}/overview': { get: { summary: 'City command center overview' } },
      '/api/wards': { get: { summary: 'List wards with current conditions' } },
      '/api/wards/{wardId}': { get: { summary: 'Ward profile and trends' } },
      '/api/buildings': { get: { summary: 'Public building directory' } },
      '/api/buildings/{buildingId}': { get: { summary: 'Building detail with floor/room/sensor hierarchy' } },
      '/api/sensors': { get: { summary: 'Sensor inventory with filters' } },
      '/api/sensors/{sensorId}': { get: { summary: 'Sensor detail, specs, quality & telemetry' } },
      '/api/observations': { get: { summary: 'Query observations with raw/validated distinction' } },
      '/api/ingest': { post: { summary: 'Ingest sensor payload via KULO HTTP adapter' } },
      '/api/alerts': { get: { summary: 'List alerts' } },
      '/api/events': { get: { summary: 'List environmental events' } },
      '/api/interventions': { get: { summary: 'List or create interventions' } },
      '/api/analytics/timeseries': { get: { summary: 'Multi-entity time-series comparison' } },
      '/api/analytics/correlation': { get: { summary: 'Pairwise parameter correlation' } },
      '/api/analytics/heatmap': { get: { summary: 'Hour-of-day vs day/ward heatmap' } },
      '/api/reports/{type}': { get: { summary: 'Generate City, Ward, Building, or Sensor report' } },
      '/api/data-sources': { get: { summary: 'List data sources and configuration status' } },
      '/api/onboarding/import-wards': { post: { summary: 'Import GeoJSON ward boundaries' } },
    },
  }));

  app.get('/api/cities', async (req) => {
    const user = resolveRequestUser(db, req);
    const rows = (
      user.role === 'PLATFORM_SUPER_ADMIN'
        ? db.prepare('SELECT * FROM cities').all()
        : db.prepare('SELECT * FROM cities WHERE id = ?').all(user.assignedCityId)
    ) as Array<Record<string, unknown>>;
    const cities = rows.map((c) => ({
      id: String(c.id),
      name: String(c.name),
      state: String(c.state),
      country: String(c.country),
      timezone: String(c.timezone),
      centerLat: Number(c.center_lat),
      centerLng: Number(c.center_lng),
      defaultZoom: Number(c.default_zoom),
      isDemoCity: Boolean(c.is_demo_city),
      demoDisclaimer: String(c.demo_disclaimer),
      boundaryGeoJson: c.boundary_geojson ? JSON.parse(String(c.boundary_geojson)) : null,
      supportedParameters: JSON.parse(String(c.supported_parameters)),
      freshnessRules: JSON.parse(String(c.freshness_rules)),
      population: c.population ? Number(c.population) : null,
      populationSource: c.population_source ? String(c.population_source) : null,
      municipalAuthority: c.municipal_authority ? String(c.municipal_authority) : null,
    }));
    return { cities };
  });

  app.get('/api/cities/:cityId/overview', async (req, reply) => {
    const { cityId } = req.params as { cityId: string };
    const { hours = '24', from, to } = req.query as { hours?: string; from?: string; to?: string };
    const windowHours = Math.min(720, Math.max(1, Number(hours) || 24));
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({ error: auth.errorCode ?? 'UNAUTHORIZED' });
    const user = auth.user;
    if (!canAccessCity(user, cityId) || isBuildingScopedRole(user.role) || isWardScopedRole(user.role) || user.role === 'SENSOR_OPERATOR') {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'City-wide overview is restricted for your assigned scope.' });
    }

    const city = db.prepare('SELECT * FROM cities WHERE id = ?').get(cityId) as Record<string, unknown> | undefined;
    if (!city) return reply.code(404).send({ error: 'NOT_FOUND', message: 'City not found' });

    const centerLat = Number(city.center_lat);
    const centerLng = Number(city.center_lng);
    const weather = await fetchCityWeather({
      cityId,
      lat: centerLat,
      lng: centerLng,
      enableLiveWeather: env.enableLiveWeather,
      baseUrl: process.env.OPEN_METEO_BASE_URL,
    });

    const sensors = db.prepare('SELECT * FROM sensors WHERE city_id = ?').all(cityId) as Array<Record<string, unknown>>;
    const outdoorSensors = sensors.filter((s) => s.environment_type === 'OUTDOOR');
    const indoorSensors = sensors.filter((s) => s.environment_type === 'INDOOR');

    const statusCounts = {
      online: sensors.filter((s) => s.status === 'ONLINE').length,
      offline: sensors.filter((s) => s.status === 'OFFLINE').length,
      delayed: sensors.filter((s) => s.status === 'DELAYED').length,
      maintenance: sensors.filter((s) => s.status === 'MAINTENANCE').length,
      unknown: sensors.filter((s) => s.status === 'UNKNOWN').length,
      total: sensors.length,
    };

    const avgCompleteness =
      sensors.length > 0
        ? Number((sensors.reduce((acc, s) => acc + Number(s.data_completeness_24h), 0) / sensors.length).toFixed(1))
        : 0;

    // Outdoor 24h averages for AQI (strictly outdoor sensors only!)
    const since24h = new Date(Date.now() - 24 * 3600000).toISOString();
    const outAvgRow = db
      .prepare(
        `SELECT
          AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25_24h,
          AVG(CASE WHEN o.parameter = 'PM10' THEN o.validated_value END) as pm10_24h
         FROM observations o
         JOIN sensors s ON o.sensor_id = s.id
         WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.validated_value IS NOT NULL AND o.observed_at >= ?`
      )
      .get(cityId, since24h) as { pm25_24h: number | null; pm10_24h: number | null };

    const since3h = new Date(Date.now() - 3 * 3600000).toISOString();
    const outCurrentRow = db
      .prepare(
        `SELECT
          AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
          AVG(CASE WHEN o.parameter = 'PM10' THEN o.validated_value END) as pm10,
          AVG(CASE WHEN o.parameter = 'NO2' THEN o.validated_value END) as no2
         FROM observations o
         JOIN sensors s ON o.sensor_id = s.id
         WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.validated_value IS NOT NULL AND o.observed_at >= ?`
      )
      .get(cityId, since3h) as { pm25: number | null; pm10: number | null; no2: number | null };

    const inCurrentRow = db
      .prepare(
        `SELECT
          AVG(CASE WHEN o.parameter = 'CO2' THEN o.validated_value END) as co2,
          AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25
         FROM observations o
         JOIN sensors s ON o.sensor_id = s.id
         WHERE s.city_id = ? AND s.environment_type = 'INDOOR' AND o.validated_value IS NOT NULL AND o.observed_at >= ?`
      )
      .get(cityId, since3h) as { co2: number | null; pm25: number | null };

    const outCompleteness =
      outdoorSensors.length > 0
        ? outdoorSensors.reduce((a, s) => a + Number(s.data_completeness_24h), 0) / outdoorSensors.length
        : 0;

    const aqi = computeOutdoorAqi({
      pm25Avg24h: outAvgRow.pm25_24h,
      pm10Avg24h: outAvgRow.pm10_24h,
      completenessPct: outCompleteness,
      isSimulated: Boolean(city.is_demo_city),
    });

    const wardsRanking = computeWardRankings(db, cityId);
    const monitoredWardsCount = wardsRanking.wards.filter((w) => w.outdoorSensorCount > 0).length;

    const buildings = db.prepare('SELECT * FROM buildings WHERE city_id = ?').all(cityId) as Array<Record<string, unknown>>;
    const indoorWatchlist: Array<Record<string, unknown>> = [];

    for (const b of buildings) {
      if (user.role === 'PUBLIC_USER' && !b.is_public_access) continue;
      const bId = String(b.id);
      const bSensors = indoorSensors.filter((s) => s.building_id === bId);
      const bIds = bSensors.map((s) => String(s.id));
      let maxCo2: number | null = null;
      let maxPm25: number | null = null;
      if (bIds.length > 0) {
        const ph = bIds.map(() => '?').join(',');
        const m = db
          .prepare(
            `SELECT
              MAX(CASE WHEN parameter = 'CO2' THEN validated_value END) as maxCo2,
              MAX(CASE WHEN parameter = 'PM2_5' THEN validated_value END) as maxPm25
             FROM observations WHERE sensor_id IN (${ph}) AND observed_at >= ?`
          )
          .get(...bIds, since3h) as { maxCo2: number | null; maxPm25: number | null };
        maxCo2 = m.maxCo2 !== null ? Number(m.maxCo2.toFixed(0)) : null;
        maxPm25 = m.maxPm25 !== null ? Number(m.maxPm25.toFixed(1)) : null;
      }
      const offlineCnt = bSensors.filter((s) => s.status === 'OFFLINE').length;
      const delayedCnt = bSensors.filter((s) => s.status === 'DELAYED').length;
      const bAlerts = (
        db.prepare("SELECT COUNT(*) as c FROM alerts WHERE (entity_id = ? OR entity_id LIKE ?) AND status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS')").get(bId, `${bId}-%`) as { c: number }
      ).c;

      const reasons: string[] = [];
      if (maxCo2 !== null && maxCo2 >= 1000) reasons.push(`Peak CO2 ${maxCo2} ppm`);
      if (maxPm25 !== null && maxPm25 >= 25) reasons.push(`Peak PM2.5 ${maxPm25} µg/m³`);
      if (offlineCnt > 0) reasons.push(`${offlineCnt} offline sensor(s)`);
      if (delayedCnt > 0) reasons.push(`${delayedCnt} delayed sensor(s)`);

      indoorWatchlist.push({
        buildingId: bId,
        name: String(b.name),
        facilityType: String(b.facility_type),
        wardId: String(b.ward_id),
        maxCo2,
        maxPm25,
        offlineSensors: offlineCnt,
        delayedSensors: delayedCnt,
        activeAlerts: bAlerts,
        requiresAttention: reasons.length > 0 || bAlerts > 0,
        reasonSummary: reasons.length > 0 ? reasons.join(' · ') : 'Within configured indoor reference bands',
      });
    }

    indoorWatchlist.sort((a, b) => Number(b.requiresAttention) - Number(a.requiresAttention) || Number(b.maxCo2 ?? 0) - Number(a.maxCo2 ?? 0));

    // City 24h/window/custom outdoor timeline (grouped by hour)
    const sinceWindow = from && !Number.isNaN(Date.parse(from))
      ? new Date(from).toISOString()
      : new Date(Date.now() - windowHours * 3600000).toISOString();
    const untilWindow = to && !Number.isNaN(Date.parse(to))
      ? new Date(to).toISOString()
      : new Date().toISOString();
    const timelineRows = db
      .prepare(
        `SELECT
          substr(o.observed_at, 1, 13) || ':00:00Z' as bucket,
          AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
          AVG(CASE WHEN o.parameter = 'PM10' THEN o.validated_value END) as pm10,
          AVG(CASE WHEN o.parameter = 'NO2' THEN o.validated_value END) as no2,
          AVG(CASE WHEN o.parameter = 'TEMPERATURE' THEN o.validated_value END) as temp,
          AVG(CASE WHEN o.parameter = 'HUMIDITY' THEN o.validated_value END) as humidity
         FROM observations o
         JOIN sensors s ON o.sensor_id = s.id
         WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.validated_value IS NOT NULL AND o.observed_at >= ? AND o.observed_at <= ?
         GROUP BY bucket
         ORDER BY bucket ASC`
      )
      .all(cityId, sinceWindow, untilWindow) as Array<Record<string, unknown>>;

    const timeline = timelineRows.map((r) => ({
      timestamp: String(r.bucket),
      pm25: r.pm25 !== null ? Number(Number(r.pm25).toFixed(1)) : null,
      pm10: r.pm10 !== null ? Number(Number(r.pm10).toFixed(1)) : null,
      no2: r.no2 !== null ? Number(Number(r.no2).toFixed(1)) : null,
      temperature: r.temp !== null ? Number(Number(r.temp).toFixed(1)) : null,
      humidity: r.humidity !== null ? Number(Number(r.humidity).toFixed(1)) : null,
    }));

    const activeAlertsCount = (
      db.prepare("SELECT COUNT(*) as c FROM alerts WHERE city_id = ? AND status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS')").get(cityId) as { c: number }
    ).c;

    const recentEvents = db
      .prepare('SELECT * FROM environmental_events WHERE city_id = ? ORDER BY started_at DESC LIMIT 6')
      .all(cityId) as Array<Record<string, unknown>>;

    const hidePrivateNotes = !hasPermission(user.role, 'VIEW_PRIVATE_OPERATOR_NOTES');

    return {
      city: {
        id: String(city.id),
        name: String(city.name),
        state: String(city.state),
        country: String(city.country),
        timezone: String(city.timezone),
        centerLat,
        centerLng,
        defaultZoom: Number(city.default_zoom),
        isDemoCity: Boolean(city.is_demo_city),
        demoDisclaimer: String(city.demo_disclaimer),
      },
      dataStatus: city.is_demo_city ? 'DEMO' : 'LIVE',
      summary: {
        outdoorPm25: outCurrentRow.pm25 !== null ? Number(outCurrentRow.pm25.toFixed(1)) : null,
        outdoorPm10: outCurrentRow.pm10 !== null ? Number(outCurrentRow.pm10.toFixed(1)) : null,
        outdoorNo2: outCurrentRow.no2 !== null ? Number(outCurrentRow.no2.toFixed(1)) : null,
        indoorAvgCo2: inCurrentRow.co2 !== null ? Number(inCurrentRow.co2.toFixed(0)) : null,
        indoorAvgPm25: inCurrentRow.pm25 !== null ? Number(inCurrentRow.pm25.toFixed(1)) : null,
        aqi,
        activeAlertsCount,
        sensors: statusCounts,
        dataCoveragePct: avgCompleteness,
        monitoredWards: monitoredWardsCount,
        totalWards: wardsRanking.wards.length,
        monitoredBuildings: buildings.filter((b) => user.role !== 'PUBLIC_USER' || b.is_public_access).length,
        indoorAttentionCount: indoorWatchlist.filter((b) => b.requiresAttention).length,
      },
      weather,
      timeline,
      wardRanking: wardsRanking,
      indoorWatchlist,
      recentEvents: recentEvents.map((e) => ({
        id: String(e.id),
        eventType: String(e.event_type),
        title: String(e.title),
        spatialScope: String(e.spatial_scope),
        startedAt: String(e.started_at),
        status: String(e.status),
        severity: String(e.severity),
        summary: String(e.summary),
        dataStatus: String(e.data_status),
        operatorNotes: hidePrivateNotes ? undefined : String(e.operator_notes),
      })),
    };
  });

  app.get('/api/cities/:cityId/layers', async (req, reply) => {
    const { cityId } = req.params as { cityId: string };
    const city = db.prepare('SELECT id, name, boundary_geojson FROM cities WHERE id = ?').get(cityId) as
      | { id: string; name: string; boundary_geojson: string | null }
      | undefined;
    if (!city) return reply.code(404).send({ error: 'NOT_FOUND', message: 'City not found' });

    const counts = db
      .prepare('SELECT jurisdiction, COUNT(*) as count FROM wards WHERE city_id = ? GROUP BY jurisdiction')
      .all(cityId) as Array<{ jurisdiction: string; count: number }>;

    const bundle = cityId === 'city-delhi' ? loadDelhiGisBundle() : null;
    return {
      cityId: city.id,
      cityName: city.name,
      jurisdictions: counts,
      cityBoundary: city.boundary_geojson ? JSON.parse(city.boundary_geojson) : null,
      mcdZonesGeoJson: bundle?.zonesGeoJson ?? null,
    };
  });

  app.get('/api/cities/:cityId/live-external-aq', async (req) => {
    const { cityId } = req.params as { cityId: string };
    if (cityId !== 'city-delhi') {
      return {
        cityId,
        status: 'UNAVAILABLE',
        observedAt: new Date().toISOString(),
        source: 'Open-Meteo / Copernicus CAMS Air Quality API',
        attribution: 'Open-Meteo.com (CC BY 4.0)',
        note: 'External Delhi CAMS grid is configured for city-delhi.',
        points: [],
      };
    }
    return fetchLiveDelhiExternalAq(env.enableLiveWeather);
  });

  app.get('/api/wards', async (req, reply) => {
    const { cityId = 'city-delhi', includeGeometry = 'true', jurisdiction } = req.query as {
      cityId?: string;
      includeGeometry?: string;
      jurisdiction?: string;
    };
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({ error: auth.errorCode ?? 'UNAUTHORIZED' });
    if (!canAccessCity(auth.user, cityId)) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Unauthorized city scope.' });
    }
    const allowedWards = getAuthorizedWardIds(db, auth.user);
    if (allowedWards !== null && allowedWards.length === 0) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Your role does not have ward-level directory access.' });
    }
    const ranking = computeWardRankings(db, cityId);
    const withGeom = includeGeometry !== 'false';
    const wardRows = db
      .prepare(
        withGeom
          ? 'SELECT id, centroid_lat, centroid_lng, area_sq_km, population, population_source, boundary_geojson FROM wards WHERE city_id = ?'
          : 'SELECT id, centroid_lat, centroid_lng, area_sq_km, population, population_source FROM wards WHERE city_id = ?'
      )
      .all(cityId) as Array<Record<string, unknown>>;
    const wardGeoMap = new Map(wardRows.map((w) => [String(w.id), w]));

    const allowedSet = allowedWards ? new Set(allowedWards) : null;
    const filtered = ranking.wards.filter((rw) => {
      if (allowedSet && !allowedSet.has(rw.wardId)) return false;
      if (jurisdiction && jurisdiction !== 'ALL' && rw.jurisdiction !== jurisdiction) return false;
      return true;
    });

    const wards = filtered.map((rw) => {
      const g = wardGeoMap.get(rw.wardId)!;
      return {
        ...rw,
        centroidLat: Number(g.centroid_lat),
        centroidLng: Number(g.centroid_lng),
        areaSqKm: Number(g.area_sq_km),
        population: g.population ? Number(g.population) : null,
        populationSource: g.population_source ? String(g.population_source) : null,
        boundaryGeoJson: withGeom && g.boundary_geojson ? JSON.parse(String(g.boundary_geojson)) : undefined,
      };
    });

    return {
      methodology: ranking.methodology,
      wards,
    };
  });

  app.get('/api/wards/:wardId', async (req, reply) => {
    const { wardId } = req.params as { wardId: string };
    const { hours = '24', from, to } = req.query as { hours?: string; from?: string; to?: string };
    const windowHours = Math.min(720, Math.max(1, Number(hours) || 24));
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({ error: auth.errorCode ?? 'UNAUTHORIZED' });
    if (!canAccessWard(db, auth.user, wardId)) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'You are not authorized to access this ward.' });
    }

    const ward = db.prepare('SELECT * FROM wards WHERE id = ?').get(wardId) as Record<string, unknown> | undefined;
    if (!ward) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Ward not found' });

    const cityId = String(ward.city_id);
    const city = db.prepare('SELECT is_demo_city FROM cities WHERE id = ?').get(cityId) as { is_demo_city: number };
    const sensors = db.prepare('SELECT * FROM sensors WHERE ward_id = ?').all(wardId) as Array<Record<string, unknown>>;
    const outdoorSensors = sensors.filter((s) => s.environment_type === 'OUTDOOR');
    const buildings = db.prepare('SELECT * FROM buildings WHERE ward_id = ?').all(wardId) as Array<Record<string, unknown>>;
    const alerts = db.prepare('SELECT * FROM alerts WHERE entity_id = ? ORDER BY start_time DESC LIMIT 25').all(wardId);
    const invRow = db.prepare('SELECT * FROM ward_inventory WHERE ward_id = ?').get(wardId) as Record<string, unknown> | undefined;
    const parkRows = db.prepare('SELECT * FROM ward_parks WHERE ward_id = ? ORDER BY area_hectares DESC').all(wardId) as Array<Record<string, unknown>>;

    const sinceWindow = from && !Number.isNaN(Date.parse(from)) ? new Date(from).toISOString() : new Date(Date.now() - windowHours * 3600000).toISOString();
    const untilWindow = to && !Number.isNaN(Date.parse(to)) ? new Date(to).toISOString() : new Date().toISOString();
    const outIds = outdoorSensors.map((s) => String(s.id));

    const parameterSummaries: Array<Record<string, unknown>> = [];
    let trendSeries: Array<Record<string, unknown>> = [];

    if (outIds.length > 0) {
      const ph = outIds.map(() => '?').join(',');
      const tracked: ParameterCode[] = ['PM2_5', 'PM10', 'PM1_0', 'NO2', 'CO', 'O3', 'TEMPERATURE', 'HUMIDITY'];

      for (const p of tracked) {
        const latest = db
          .prepare(
            `SELECT AVG(o.validated_value) as val, MAX(o.observed_at) as ts,
              COUNT(o.validated_value) as validCnt, COUNT(*) as totalCnt
             FROM observations o
             WHERE o.sensor_id IN (${ph}) AND o.parameter = ? AND o.observed_at >= ?`
          )
          .get(...outIds, p, sinceWindow) as { val: number | null; ts: string | null; validCnt: number; totalCnt: number };

        const cityAvg = db
          .prepare(
            `SELECT AVG(o.validated_value) as val FROM observations o
             JOIN sensors s ON o.sensor_id = s.id
             WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.parameter = ? AND o.observed_at >= ?`
          )
          .get(cityId, p, sinceWindow) as { val: number | null };

        const seriesRows = db
          .prepare(
            `SELECT AVG(validated_value) as v FROM observations
             WHERE sensor_id IN (${ph}) AND parameter = ? AND validated_value IS NOT NULL AND observed_at >= ?
             GROUP BY substr(observed_at, 1, 13) ORDER BY substr(observed_at, 1, 13) ASC`
          )
          .all(...outIds, p, sinceWindow) as Array<{ v: number }>;

        const trend = classifyTrend(seriesRows.map((r) => r.v));
        const meta = PARAMETER_CATALOG[p];
        parameterSummaries.push({
          parameter: p,
          label: meta.shortLabel,
          unit: meta.unit,
          currentValue: latest.val !== null ? Number(latest.val.toFixed(meta.precision)) : null,
          cityAverage: cityAvg.val !== null ? Number(cityAvg.val.toFixed(meta.precision)) : null,
          timestamp: latest.ts,
          source: city.is_demo_city ? 'KULO Demo Simulation Engine' : 'KULO Network',
          dataStatus: city.is_demo_city ? 'DEMO' : 'LIVE',
          qualityFlag: latest.validCnt > 0 ? (city.is_demo_city ? 'SIMULATED' : 'VALID') : 'MISSING',
          trend: trend.direction,
          trendExplanation: trend.explanation,
        });
      }

      const rawSeries = db
        .prepare(
          `SELECT substr(observed_at, 1, 13) || ':00:00Z' as bucket,
            AVG(CASE WHEN parameter = 'PM2_5' THEN validated_value END) as pm25,
            AVG(CASE WHEN parameter = 'PM10' THEN validated_value END) as pm10,
            AVG(CASE WHEN parameter = 'NO2' THEN validated_value END) as no2
           FROM observations
           WHERE sensor_id IN (${ph}) AND validated_value IS NOT NULL AND observed_at >= ? AND observed_at <= ?
           GROUP BY bucket ORDER BY bucket ASC`
        )
        .all(...outIds, sinceWindow, untilWindow) as Array<Record<string, unknown>>;

      trendSeries = rawSeries.map((r) => ({
        timestamp: String(r.bucket),
        pm25: r.pm25 !== null ? Number(Number(r.pm25).toFixed(1)) : null,
        pm10: r.pm10 !== null ? Number(Number(r.pm10).toFixed(1)) : null,
        no2: r.no2 !== null ? Number(Number(r.no2).toFixed(1)) : null,
      }));
    }

    return {
      ward: {
        id: String(ward.id),
        cityId,
        wardNumber: String(ward.ward_number),
        name: String(ward.name),
        zoneLabel: String(ward.zone_label),
        jurisdiction: String(ward.jurisdiction ?? 'MCD'),
        gisSource: ward.gis_source ? String(ward.gis_source) : null,
        centroidLat: Number(ward.centroid_lat),
        centroidLng: Number(ward.centroid_lng),
        areaSqKm: Number(ward.area_sq_km),
        population: ward.population ? Number(ward.population) : null,
        populationSource: ward.population_source ? String(ward.population_source) : null,
        boundaryGeoJson: JSON.parse(String(ward.boundary_geojson)),
      },
      coverage: {
        outdoorSensorCount: outdoorSensors.length,
        onlineCount: outdoorSensors.filter((s) => s.status === 'ONLINE').length,
        indoorBuildingCount: buildings.length,
        status: outdoorSensors.length === 0 ? 'NO_OUTDOOR_MONITORING' : 'MONITORED',
      },
      parameterSummaries,
      trendSeries,
      sensors: sensors.map((s) => ({
        id: String(s.id),
        nodeId: String(s.node_id),
        name: String(s.name),
        environmentType: String(s.environment_type),
        status: String(s.status),
        lastSeen: s.last_seen ? String(s.last_seen) : null,
        dataCompleteness24h: Number(s.data_completeness_24h),
      })),
      buildings: buildings.map((b) => ({
        id: String(b.id),
        name: String(b.name),
        facilityType: String(b.facility_type),
        address: String(b.address),
      })),
      inventory: invRow
        ? {
            totalHouses: Number(invRow.total_houses),
            plannedHouses: Number(invRow.planned_houses),
            apartmentsFlats: Number(invRow.apartments_flats),
            informalSettlements: Number(invRow.informal_settlements),
            commercialUnits: Number(invRow.commercial_units),
            totalParks: Number(invRow.total_parks),
            greenCoverPct: Number(invRow.green_cover_pct),
            greenAreaSqKm: Number(invRow.green_area_sq_km),
            schoolsCount: Number(invRow.schools_count),
            hospitalsCount: Number(invRow.hospitals_count),
            marketsCount: Number(invRow.markets_count),
            waterbodiesCount: Number(invRow.waterbodies_count),
            dataClassification: String(invRow.data_classification),
          }
        : null,
      parks: parkRows.map((pk) => ({
        id: String(pk.id),
        name: String(pk.name),
        parkType: String(pk.park_type),
        areaHectares: Number(pk.area_hectares),
        treeCanopyPct: Number(pk.tree_canopy_pct),
        lat: pk.lat !== null ? Number(pk.lat) : null,
        lng: pk.lng !== null ? Number(pk.lng) : null,
      })),
      alerts,
    };
  });

  app.get('/api/search', async (req) => {
    const { q = '', cityId = 'city-delhi' } = req.query as { q?: string; cityId?: string };
    const term = `%${q.trim()}%`;
    if (!q.trim()) return { results: [] };

    const user = resolveRequestUser(db, req);
    const wards = db
      .prepare('SELECT id, name, ward_number, zone_label, jurisdiction, centroid_lat, centroid_lng FROM wards WHERE city_id = ? AND (name LIKE ? OR ward_number LIKE ? OR zone_label LIKE ? OR jurisdiction LIKE ?) LIMIT 8')
      .all(cityId, term, term, term, term) as Array<Record<string, unknown>>;

    const buildings = db
      .prepare('SELECT id, name, facility_type, address, is_public_access, lat, lng FROM buildings WHERE city_id = ? AND (name LIKE ? OR facility_type LIKE ? OR address LIKE ?) LIMIT 6')
      .all(cityId, term, term, term) as Array<Record<string, unknown>>;

    const sensors = db
      .prepare('SELECT id, node_id, name, environment_type, status, lat, lng FROM sensors WHERE city_id = ? AND (name LIKE ? OR node_id LIKE ?) LIMIT 6')
      .all(cityId, term, term) as Array<Record<string, unknown>>;

    const events = db
      .prepare('SELECT id, title, severity, spatial_scope FROM environmental_events WHERE city_id = ? AND (title LIKE ? OR spatial_scope LIKE ?) LIMIT 5')
      .all(cityId, term, term) as Array<Record<string, unknown>>;

    const results = [
      ...wards.map((w) => ({
        type: 'WARD',
        id: String(w.id),
        title: `${w.ward_number} — ${w.name}`,
        subtitle: `${w.jurisdiction ?? 'MCD'} · ${w.zone_label}`,
        lat: Number(w.centroid_lat),
        lng: Number(w.centroid_lng),
        route: `/app/wards/${w.id}`,
      })),
      ...buildings
        .filter((b) => user.role !== 'PUBLIC_USER' || Boolean(b.is_public_access))
        .map((b) => ({
          type: 'BUILDING',
          id: String(b.id),
          title: String(b.name),
          subtitle: `${b.facility_type} · ${b.address}`,
          lat: Number(b.lat),
          lng: Number(b.lng),
          route: `/app/buildings/${b.id}`,
        })),
      ...sensors.map((s) => ({
        type: 'SENSOR',
        id: String(s.id),
        title: `${s.node_id} — ${s.name}`,
        subtitle: `${s.environment_type} · ${s.status}`,
        lat: Number(s.lat),
        lng: Number(s.lng),
        route: `/app/sensors/${s.id}`,
      })),
      ...events.map((e) => ({
        type: 'EVENT',
        id: String(e.id),
        title: String(e.title),
        subtitle: `${e.severity} · ${e.spatial_scope}`,
        route: `/app/events?id=${e.id}`,
      })),
    ];

    return { results };
  });
}
