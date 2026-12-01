import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  evaluateIndoorConditions,
  evaluateObservationQuality,
  hasPermission,
  PARAMETER_CATALOG,
  type ParameterCode,
} from '@kulo/shared';
import {
  canAccessBuilding,
  canAccessCity,
  canAccessSensor,
  getAuthorizedBuildingIds,
  getAuthorizedSensorIds,
  recordAudit,
  requirePermission,
  resolveAuth,
  resolveRequestUser,
} from '../services/auth.js';
import type { ConnectorEnvConfig } from '../services/dataConnectors.js';
import { evaluateObservationThresholds } from '../services/alertEngine.js';
import { dispatchWebhookIfConfigured } from '../services/notifications.js';
import { invalidateWardIntelligenceCache } from '../services/wardIntelligence.js';

export function registerEnvironmentRoutes(app: FastifyInstance, db: DatabaseSync, env: ConnectorEnvConfig): void {
  // Public Buildings & Indoor Environments
  app.get('/api/buildings', async (req, reply) => {
    const { cityId = 'city-delhi', facilityType, wardId, search } = req.query as Record<string, string | undefined>;
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({ error: auth.errorCode ?? 'UNAUTHORIZED' });
    const user = auth.user;
    if (!canAccessCity(user, cityId)) return reply.code(403).send({ error: 'FORBIDDEN', message: 'Unauthorized city scope.' });

    const allowedBuildings = getAuthorizedBuildingIds(db, user);
    if (allowedBuildings !== null && allowedBuildings.length === 0) {
      return { buildings: [] };
    }

    let sql = 'SELECT b.*, w.name as ward_name, w.ward_number, w.jurisdiction as ward_jurisdiction FROM buildings b JOIN wards w ON b.ward_id = w.id WHERE b.city_id = ?';
    const params: unknown[] = [cityId];

    if (allowedBuildings !== null) {
      const ph = allowedBuildings.map(() => '?').join(',');
      sql += ` AND b.id IN (${ph})`;
      params.push(...allowedBuildings);
    }

    if (facilityType && facilityType !== 'ALL') {
      sql += ' AND b.facility_type = ?';
      params.push(facilityType);
    }
    if (wardId && wardId !== 'ALL') {
      sql += ' AND b.ward_id = ?';
      params.push(wardId);
    }
    if (search && search.trim()) {
      sql += ' AND (b.name LIKE ? OR b.address LIKE ?)';
      params.push(`%${search.trim()}%`, `%${search.trim()}%`);
    }

    sql += ' ORDER BY b.name ASC';
    const buildings = db.prepare(sql).all(...(params as string[])) as Array<Record<string, unknown>>;
    const since3h = new Date(Date.now() - 3 * 3600000).toISOString();

    const items = buildings.map((b) => {
      const bId = String(b.id);
      const roomsCount = (db.prepare('SELECT COUNT(*) as c FROM rooms WHERE building_id = ?').get(bId) as { c: number }).c;
      const sensors = db.prepare('SELECT id, status, last_seen FROM sensors WHERE building_id = ?').all(bId) as Array<{ id: string; status: string; last_seen: string | null }>;
      const sIds = sensors.map((s) => s.id);

      let latestMetrics: Record<string, number | null> = { co2: null, pm25: null, pm10: null, temperature: null, humidity: null, voc: null };
      if (sIds.length > 0) {
        const ph = sIds.map(() => '?').join(',');
        const m = db
          .prepare(
            `SELECT
              AVG(CASE WHEN parameter = 'CO2' THEN validated_value END) as co2,
              AVG(CASE WHEN parameter = 'PM2_5' THEN validated_value END) as pm25,
              AVG(CASE WHEN parameter = 'PM10' THEN validated_value END) as pm10,
              AVG(CASE WHEN parameter = 'TEMPERATURE' THEN validated_value END) as temp,
              AVG(CASE WHEN parameter = 'HUMIDITY' THEN validated_value END) as rh,
              AVG(CASE WHEN parameter = 'VOC' THEN validated_value END) as voc
             FROM observations WHERE sensor_id IN (${ph}) AND observed_at >= ?`
          )
          .get(...sIds, since3h) as Record<string, number | null>;

        latestMetrics = {
          co2: m.co2 !== null ? Math.round(m.co2) : null,
          pm25: m.pm25 !== null ? Number(m.pm25.toFixed(1)) : null,
          pm10: m.pm10 !== null ? Number(m.pm10.toFixed(1)) : null,
          temperature: m.temp !== null ? Number(m.temp.toFixed(1)) : null,
          humidity: m.rh !== null ? Number(m.rh.toFixed(0)) : null,
          voc: m.voc !== null ? Math.round(m.voc) : null,
        };
      }

      const evaluation = evaluateIndoorConditions({
        co2Ppm: latestMetrics.co2,
        co2SustainedMinutes: latestMetrics.co2 && latestMetrics.co2 >= 1000 ? 45 : 0,
        pm25UgM3: latestMetrics.pm25,
        pm10UgM3: latestMetrics.pm10,
        tempC: latestMetrics.temperature,
        humidityPct: latestMetrics.humidity,
      });

      const activeAlerts = (
        db.prepare("SELECT COUNT(*) as c FROM alerts WHERE (entity_id = ? OR entity_id LIKE ?) AND status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS')").get(bId, `${bId}-%`) as { c: number }
      ).c;

      return {
        id: bId,
        cityId: String(b.city_id),
        wardId: String(b.ward_id),
        wardNumber: String(b.ward_number),
        wardName: String(b.ward_name),
        jurisdiction: String(b.ward_jurisdiction ?? 'MCD'),
        name: String(b.name),
        facilityType: String(b.facility_type),
        address: String(b.address),
        lat: Number(b.lat),
        lng: Number(b.lng),
        isPublicAccess: Boolean(b.is_public_access),
        operatingHours: b.operating_hours ? String(b.operating_hours) : null,
        floorsCount: Number(b.floors_count),
        roomsCount,
        sensorsTotal: sensors.length,
        sensorsOnline: sensors.filter((s) => s.status === 'ONLINE').length,
        latestMetrics,
        evaluation,
        activeAlerts,
        dataStatus: env.demoMode ? 'DEMO' : 'LIVE',
      };
    });

    return { buildings: items };
  });

  app.get('/api/buildings/:buildingId', async (req, reply) => {
    const { buildingId } = req.params as { buildingId: string };
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({ error: auth.errorCode ?? 'UNAUTHORIZED' });
    const user = auth.user;

    if (!canAccessBuilding(db, user, buildingId)) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'You are not authorized to access this building.' });
    }

    const b = db
      .prepare('SELECT b.*, w.name as ward_name, w.ward_number, w.jurisdiction as ward_jurisdiction FROM buildings b JOIN wards w ON b.ward_id = w.id WHERE b.id = ?')
      .get(buildingId) as Record<string, unknown> | undefined;

    if (!b) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Building not found' });

    const floors = db.prepare('SELECT * FROM floors WHERE building_id = ? ORDER BY level ASC').all(buildingId) as Array<Record<string, unknown>>;
    const rooms = db.prepare('SELECT * FROM rooms WHERE building_id = ? ORDER BY name ASC').all(buildingId) as Array<Record<string, unknown>>;
    const sensors = db.prepare('SELECT * FROM sensors WHERE building_id = ?').all(buildingId) as Array<Record<string, unknown>>;
    const since3h = new Date(Date.now() - 3 * 3600000).toISOString();
    const since24h = new Date(Date.now() - 24 * 3600000).toISOString();

    const roomDetails = rooms.map((rm) => {
      const rmId = String(rm.id);
      const rmSensors = sensors.filter((s) => s.room_id === rmId);
      const sIds = rmSensors.map((s) => String(s.id));

      let metrics: Record<string, number | null> = { co2: null, pm25: null, pm10: null, temperature: null, humidity: null, voc: null };
      let lastObserved: string | null = null;

      if (sIds.length > 0) {
        const ph = sIds.map(() => '?').join(',');
        const m = db
          .prepare(
            `SELECT
              AVG(CASE WHEN parameter = 'CO2' THEN validated_value END) as co2,
              AVG(CASE WHEN parameter = 'PM2_5' THEN validated_value END) as pm25,
              AVG(CASE WHEN parameter = 'PM10' THEN validated_value END) as pm10,
              AVG(CASE WHEN parameter = 'TEMPERATURE' THEN validated_value END) as temp,
              AVG(CASE WHEN parameter = 'HUMIDITY' THEN validated_value END) as rh,
              AVG(CASE WHEN parameter = 'VOC' THEN validated_value END) as voc,
              MAX(observed_at) as lastTs
             FROM observations WHERE sensor_id IN (${ph}) AND observed_at >= ?`
          )
          .get(...sIds, since3h) as Record<string, unknown>;

        metrics = {
          co2: m.co2 !== null ? Math.round(Number(m.co2)) : null,
          pm25: m.pm25 !== null ? Number(Number(m.pm25).toFixed(1)) : null,
          pm10: m.pm10 !== null ? Number(Number(m.pm10).toFixed(1)) : null,
          temperature: m.temp !== null ? Number(Number(m.temp).toFixed(1)) : null,
          humidity: m.rh !== null ? Number(Number(m.rh).toFixed(0)) : null,
          voc: m.voc !== null ? Math.round(Number(m.voc)) : null,
        };
        lastObserved = m.lastTs ? String(m.lastTs) : null;
      }

      const evaluation = evaluateIndoorConditions({
        co2Ppm: metrics.co2,
        co2SustainedMinutes: metrics.co2 && metrics.co2 >= 1000 ? 45 : 0,
        pm25UgM3: metrics.pm25,
        pm10UgM3: metrics.pm10,
        tempC: metrics.temperature,
        humidityPct: metrics.humidity,
      });

      return {
        id: rmId,
        floorId: rm.floor_id ? String(rm.floor_id) : null,
        name: String(rm.name),
        zoneType: String(rm.zone_type),
        capacity: rm.capacity ? Number(rm.capacity) : null,
        ventilationType: rm.ventilation_type ? String(rm.ventilation_type) : null,
        sensor: rmSensors[0]
          ? {
              id: String(rmSensors[0].id),
              nodeId: String(rmSensors[0].node_id),
              status: String(rmSensors[0].status),
              lastSeen: rmSensors[0].last_seen ? String(rmSensors[0].last_seen) : null,
              dataCompleteness24h: Number(rmSensors[0].data_completeness_24h),
            }
          : null,
        metrics,
        lastObserved,
        evaluation,
      };
    });

    // 24h trend for the building
    const sIds = sensors.map((s) => String(s.id));
    let trend24h: Array<Record<string, unknown>> = [];
    if (sIds.length > 0) {
      const ph = sIds.map(() => '?').join(',');
      const rows = db
        .prepare(
          `SELECT substr(observed_at, 1, 13) || ':00:00Z' as bucket,
            AVG(CASE WHEN parameter = 'CO2' THEN validated_value END) as co2,
            AVG(CASE WHEN parameter = 'PM2_5' THEN validated_value END) as pm25,
            AVG(CASE WHEN parameter = 'TEMPERATURE' THEN validated_value END) as temp
           FROM observations
           WHERE sensor_id IN (${ph}) AND validated_value IS NOT NULL AND observed_at >= ?
           GROUP BY bucket ORDER BY bucket ASC`
        )
        .all(...sIds, since24h) as Array<Record<string, unknown>>;

      trend24h = rows.map((r) => ({
        timestamp: String(r.bucket),
        co2: r.co2 !== null ? Math.round(Number(r.co2)) : null,
        pm25: r.pm25 !== null ? Number(Number(r.pm25).toFixed(1)) : null,
        temperature: r.temp !== null ? Number(Number(r.temp).toFixed(1)) : null,
      }));
    }

    const alerts = db
      .prepare('SELECT * FROM alerts WHERE entity_id = ? OR entity_id LIKE ? ORDER BY start_time DESC')
      .all(buildingId, `${buildingId}-%`);

    const hidePrivate = !hasPermission(user.role, 'VIEW_PRIVATE_OPERATOR_NOTES');

    // Host ward outdoor air quality context for indoor/outdoor infiltration ratio
    const wardOutdoor = db
      .prepare(
        `SELECT
          AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as pm25,
          AVG(CASE WHEN o.parameter = 'PM10' THEN o.validated_value END) as pm10,
          AVG(CASE WHEN o.parameter = 'TEMPERATURE' THEN o.validated_value END) as temp,
          AVG(CASE WHEN o.parameter = 'HUMIDITY' THEN o.validated_value END) as rh
        FROM sensors s
        JOIN observations o ON o.sensor_id = s.id
        WHERE s.ward_id = ? AND s.environment_type = 'OUTDOOR' AND o.observed_at >= ? AND o.validated_value IS NOT NULL`
      )
      .get(String(b.ward_id), since3h) as Record<string, unknown> | undefined;

    const outdoorContext = wardOutdoor
      ? {
          pm25: wardOutdoor.pm25 !== null ? Number(Number(wardOutdoor.pm25).toFixed(1)) : null,
          pm10: wardOutdoor.pm10 !== null ? Number(Number(wardOutdoor.pm10).toFixed(1)) : null,
          temperature: wardOutdoor.temp !== null ? Number(Number(wardOutdoor.temp).toFixed(1)) : null,
          humidity: wardOutdoor.rh !== null ? Number(Number(wardOutdoor.rh).toFixed(0)) : null,
        }
      : null;

    return {
      building: {
        id: String(b.id),
        cityId: String(b.city_id),
        wardId: String(b.ward_id),
        wardNumber: String(b.ward_number),
        wardName: String(b.ward_name),
        jurisdiction: String(b.ward_jurisdiction ?? 'MCD'),
        name: String(b.name),
        facilityType: String(b.facility_type),
        address: String(b.address),
        lat: Number(b.lat),
        lng: Number(b.lng),
        isPublicAccess: Boolean(b.is_public_access),
        sensitivityNote: hidePrivate ? undefined : b.sensitivity_note,
        operatingHours: b.operating_hours ? String(b.operating_hours) : null,
        floorsCount: Number(b.floors_count),
      },
      floors: floors.map((f) => ({ id: String(f.id), name: String(f.name), level: Number(f.level) })),
      rooms: roomDetails,
      trend24h,
      alerts,
      outdoorContext,
      dataStatus: env.demoMode ? 'DEMO' : 'LIVE',
    };
  });

  // Sensors Inventory
  app.get('/api/sensors', async (req, reply) => {
    const {
      cityId = 'city-delhi',
      status,
      environmentType,
      wardId,
      buildingId,
      parameter,
      search,
    } = req.query as Record<string, string | undefined>;
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({ error: auth.errorCode ?? 'UNAUTHORIZED' });
    if (!canAccessCity(auth.user, cityId)) return reply.code(403).send({ error: 'FORBIDDEN' });

    const allowedSensors = getAuthorizedSensorIds(db, auth.user);
    if (allowedSensors !== null && allowedSensors.length === 0) {
      return { sensors: [] };
    }

    let sql = `
      SELECT s.*, w.name as ward_name, w.ward_number, w.jurisdiction as ward_jurisdiction, b.name as building_name, ds.name as data_source_name
      FROM sensors s
      JOIN wards w ON s.ward_id = w.id
      LEFT JOIN buildings b ON s.building_id = b.id
      LEFT JOIN data_sources ds ON s.data_source_id = ds.id
      WHERE s.city_id = ?
    `;
    const params: unknown[] = [cityId];

    if (allowedSensors !== null) {
      const ph = allowedSensors.map(() => '?').join(',');
      sql += ` AND s.id IN (${ph})`;
      params.push(...allowedSensors);
    }

    if (status && status !== 'ALL') {
      sql += ' AND s.status = ?';
      params.push(status);
    }
    if (environmentType && environmentType !== 'ALL') {
      sql += ' AND s.environment_type = ?';
      params.push(environmentType);
    }
    if (wardId && wardId !== 'ALL') {
      sql += ' AND s.ward_id = ?';
      params.push(wardId);
    }
    if (buildingId && buildingId !== 'ALL') {
      sql += ' AND s.building_id = ?';
      params.push(buildingId);
    }
    if (search && search.trim()) {
      sql += ' AND (s.name LIKE ? OR s.node_id LIKE ? OR s.model LIKE ?)';
      params.push(`%${search.trim()}%`, `%${search.trim()}%`, `%${search.trim()}%`);
    }
    sql += ' ORDER BY s.environment_type DESC, s.node_id ASC';

    const rows = db.prepare(sql).all(...(params as string[])) as Array<Record<string, unknown>>;
    const since2h = new Date(Date.now() - 2 * 3600000).toISOString();

    const sensors = rows
      .filter((r) => {
        if (!parameter || parameter === 'ALL') return true;
        const supported = JSON.parse(String(r.supported_parameters)) as string[];
        return supported.includes(parameter);
      })
      .map((r) => {
        const sId = String(r.id);
        const latestObs = db
          .prepare(
            `SELECT parameter, raw_value, validated_value, unit, observed_at, quality_flag
             FROM observations WHERE sensor_id = ? AND observed_at >= ?
             GROUP BY parameter HAVING observed_at = MAX(observed_at)`
          )
          .all(sId, since2h) as Array<Record<string, unknown>>;

        return {
          id: sId,
          nodeId: String(r.node_id),
          cityId: String(r.city_id),
          wardId: String(r.ward_id),
          wardNumber: String(r.ward_number),
          wardName: String(r.ward_name),
          jurisdiction: String(r.ward_jurisdiction ?? 'MCD'),
          buildingId: r.building_id ? String(r.building_id) : null,
          buildingName: r.building_name ? String(r.building_name) : null,
          roomId: r.room_id ? String(r.room_id) : null,
          name: String(r.name),
          sensorType: String(r.sensor_type),
          manufacturer: String(r.manufacturer),
          model: String(r.model),
          environmentType: String(r.environment_type),
          lat: Number(r.lat),
          lng: Number(r.lng),
          status: String(r.status),
          firmware: String(r.firmware),
          installationDate: String(r.installation_date),
          calibrationDueDate: String(r.calibration_due_date),
          lastCalibrationDate: String(r.last_calibration_date),
          lastSeen: r.last_seen ? String(r.last_seen) : null,
          batteryPct: r.battery_pct !== null ? Number(r.battery_pct) : null,
          powerSource: String(r.power_source),
          dataCompleteness24h: Number(r.data_completeness_24h),
          uptime7d: Number(r.uptime_7d),
          dataSourceName: r.data_source_name ? String(r.data_source_name) : 'Unknown',
          dataStatus: String(r.data_status),
          deploymentType: String(r.deployment_type ?? 'DEPLOYED_DEMO'),
          integrationProtocol: String(r.integration_protocol ?? 'DEMO_SIMULATOR'),
          supportedParameters: JSON.parse(String(r.supported_parameters)),
          instrumentClass: String(r.instrument_class),
          latestReadings: latestObs.map((o) => ({
            parameter: String(o.parameter),
            rawValue: Number(o.raw_value),
            validatedValue: o.validated_value !== null ? Number(o.validated_value) : null,
            unit: String(o.unit),
            observedAt: String(o.observed_at),
            qualityFlag: String(o.quality_flag),
          })),
        };
      });

    return { sensors };
  });

  app.get('/api/sensors/:sensorId', async (req, reply) => {
    const { sensorId } = req.params as { sensorId: string };
    const { hours = '24' } = req.query as { hours?: string };
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({ error: auth.errorCode ?? 'UNAUTHORIZED' });
    if (!canAccessSensor(db, auth.user, sensorId)) {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'You are not authorized to access this sensor.' });
    }
    const windowHours = Math.min(168, Math.max(1, Number(hours) || 24));

    const r = db
      .prepare(
        `SELECT s.*, w.name as ward_name, w.ward_number, b.name as building_name, rm.name as room_name
         FROM sensors s
         JOIN wards w ON s.ward_id = w.id
         LEFT JOIN buildings b ON s.building_id = b.id
         LEFT JOIN rooms rm ON s.room_id = rm.id
         WHERE s.id = ?`
      )
      .get(sensorId) as Record<string, unknown> | undefined;

    if (!r) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Sensor not found' });

    const specs = db.prepare('SELECT * FROM sensor_parameters WHERE sensor_id = ?').all(sensorId);
    const since = new Date(Date.now() - windowHours * 3600000).toISOString();

    const obs = db
      .prepare(
        `SELECT id, parameter, raw_value, validated_value, unit, observed_at, received_at, source, quality_flag, quality_reason, status
         FROM observations WHERE sensor_id = ? AND observed_at >= ?
         ORDER BY observed_at DESC LIMIT 600`
      )
      .all(sensorId, since) as Array<Record<string, unknown>>;

    const qualitySummary = db
      .prepare(
        `SELECT quality_flag as flag, COUNT(*) as count FROM observations
         WHERE sensor_id = ? AND observed_at >= ? GROUP BY quality_flag`
      )
      .all(sensorId, since);

    const maintenanceLogs = db
      .prepare('SELECT * FROM maintenance_logs WHERE sensor_id = ? ORDER BY performed_at DESC LIMIT 30')
      .all(sensorId);

    return {
      sensor: {
        id: String(r.id),
        nodeId: String(r.node_id),
        name: String(r.name),
        wardId: String(r.ward_id),
        wardNumber: String(r.ward_number),
        wardName: String(r.ward_name),
        buildingId: r.building_id ? String(r.building_id) : null,
        buildingName: r.building_name ? String(r.building_name) : null,
        roomId: r.room_id ? String(r.room_id) : null,
        roomName: r.room_name ? String(r.room_name) : null,
        sensorType: String(r.sensor_type),
        manufacturer: String(r.manufacturer),
        model: String(r.model),
        environmentType: String(r.environment_type),
        lat: Number(r.lat),
        lng: Number(r.lng),
        status: String(r.status),
        firmware: String(r.firmware),
        installationDate: String(r.installation_date),
        calibrationDueDate: String(r.calibration_due_date),
        lastCalibrationDate: String(r.last_calibration_date),
        lastSeen: r.last_seen ? String(r.last_seen) : null,
        batteryPct: r.battery_pct !== null ? Number(r.battery_pct) : null,
        powerSource: String(r.power_source),
        dataCompleteness24h: Number(r.data_completeness_24h),
        uptime7d: Number(r.uptime_7d),
        dataStatus: String(r.data_status),
        supportedParameters: JSON.parse(String(r.supported_parameters)),
        instrumentClass: String(r.instrument_class),
      },
      parameterSpecs: specs,
      qualitySummary,
      maintenanceLogs,
      observations: obs.map((o) => ({
        id: String(o.id),
        parameter: String(o.parameter),
        rawValue: Number(o.raw_value),
        validatedValue: o.validated_value !== null ? Number(o.validated_value) : null,
        unit: String(o.unit),
        observedAt: String(o.observed_at),
        receivedAt: String(o.received_at),
        source: String(o.source),
        qualityFlag: String(o.quality_flag),
        qualityReason: o.quality_reason ? String(o.quality_reason) : null,
        status: String(o.status),
      })),
    };
  });

  app.get('/api/observations', async (req) => {
    const { sensorId, parameter, limit = '200', offset = '0' } = req.query as Record<string, string | undefined>;
    let sql = 'SELECT * FROM observations WHERE 1=1';
    const params: unknown[] = [];
    if (sensorId) {
      sql += ' AND sensor_id = ?';
      params.push(sensorId);
    }
    if (parameter) {
      sql += ' AND parameter = ?';
      params.push(parameter);
    }
    sql += ' ORDER BY observed_at DESC LIMIT ? OFFSET ?';
    params.push(Math.min(1000, Math.max(1, Number(limit) || 200)), Math.max(0, Number(offset) || 0));

    const rows = db.prepare(sql).all(...(params as (string | number)[])) as Array<Record<string, unknown>>;
    return {
      observations: rows.map((o) => ({
        id: String(o.id),
        sensorId: String(o.sensor_id),
        parameter: String(o.parameter),
        rawValue: Number(o.raw_value),
        validatedValue: o.validated_value !== null ? Number(o.validated_value) : null,
        unit: String(o.unit),
        observedAt: String(o.observed_at),
        receivedAt: String(o.received_at),
        source: String(o.source),
        qualityFlag: String(o.quality_flag),
        qualityReason: o.quality_reason ? String(o.quality_reason) : null,
        status: String(o.status),
      })),
    };
  });

  // KULO HTTP Hardware Ingestion Endpoint (validates via Data Quality Engine without discarding raw data)
  app.post('/api/ingest', async (req, reply) => {
    const ingestSchema = z.object({
      nodeId: z.string().min(1),
      observedAt: z.string().datetime(),
      readings: z.record(z.number()),
    });

    const parsed = ingestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() });
    }

    const user = resolveRequestUser(db, req);
    const configuredKey = process.env.KULO_INGEST_API_KEY;
    const providedKey = req.headers['x-kulo-ingest-key'];
    if (configuredKey && providedKey !== configuredKey && !hasPermission(user.role, 'CONFIGURE_DATA_SOURCES')) {
      return reply.code(401).send({ error: 'UNAUTHORIZED', message: 'Invalid KULO ingestion key.' });
    }

    const sensor = db.prepare('SELECT * FROM sensors WHERE node_id = ?').get(parsed.data.nodeId) as Record<string, unknown> | undefined;
    if (!sensor) {
      return reply.code(404).send({ error: 'UNKNOWN_NODE', message: `Node ${parsed.data.nodeId} is not registered.` });
    }

    const sensorId = String(sensor.id);
    const receivedAt = new Date().toISOString();
    const results: Array<{
      parameter: string;
      qualityFlag: string;
      validatedValue: number | null;
      alertTriggered?: { alertId: string | null; severity: string | null };
    }> = [];

    const insertObs = db.prepare(`
      INSERT INTO observations (
        id, sensor_id, parameter, raw_value, validated_value, unit,
        observed_at, received_at, source, quality_flag, quality_reason, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const [paramKey, rawVal] of Object.entries(parsed.data.readings)) {
      if (!(paramKey in PARAMETER_CATALOG)) continue;
      const param = paramKey as ParameterCode;
      const meta = PARAMETER_CATALOG[param];
      const prevRows = db
        .prepare('SELECT raw_value as value, observed_at as observedAt FROM observations WHERE sensor_id = ? AND parameter = ? ORDER BY observed_at DESC LIMIT 5')
        .all(sensorId, param) as Array<{ value: number; observedAt: string }>;

      const qc = evaluateObservationQuality({
        parameter: param,
        value: rawVal,
        observedAt: parsed.data.observedAt,
        previousValues: prevRows,
        calibrationDueDate: String(sensor.calibration_due_date),
        isSimulated: false,
      });

      insertObs.run(
        `obs-${crypto.randomUUID().slice(0, 12)}`,
        sensorId,
        param,
        rawVal,
        qc.validatedValue,
        meta.unit,
        parsed.data.observedAt,
        receivedAt,
        'KULO HTTP Ingest Adapter',
        qc.qualityFlag,
        qc.reason,
        'LIVE'
      );

      const alertEval = evaluateObservationThresholds(db, {
        cityId: String(sensor.city_id),
        sensorId,
        sensorName: String(sensor.name),
        wardId: String(sensor.ward_id),
        buildingId: sensor.building_id ? String(sensor.building_id) : null,
        environmentType: String(sensor.environment_type) as 'OUTDOOR' | 'INDOOR',
        parameter: param,
        validatedValue: qc.validatedValue,
        unit: meta.unit,
        observedAt: parsed.data.observedAt,
        dataStatus: 'LIVE',
      });

      if (alertEval.triggered && (alertEval.severity === 'HIGH' || alertEval.severity === 'CRITICAL')) {
        void dispatchWebhookIfConfigured({
          alertId: alertEval.alertId,
          severity: alertEval.severity,
          sensorId,
          parameter: param,
          rule: alertEval.ruleDescription,
        });
      }

      results.push({
        parameter: param,
        qualityFlag: qc.qualityFlag,
        validatedValue: qc.validatedValue,
        ...(alertEval.triggered ? { alertTriggered: { alertId: alertEval.alertId, severity: alertEval.severity } } : {}),
      });
    }

    db.prepare("UPDATE sensors SET last_seen = ?, status = 'ONLINE', data_status = 'LIVE', deployment_type = 'DEPLOYED_LIVE' WHERE id = ?").run(
      parsed.data.observedAt,
      sensorId
    );
    invalidateWardIntelligenceCache();
    recordAudit(db, user, 'INGEST_OBSERVATION', 'SENSOR', sensorId, `Ingested ${results.length} parameter(s)`);

    return reply.code(201).send({ accepted: results.length, results });
  });

  app.post('/api/sensors/:sensorId/maintenance', { preHandler: requirePermission(db, 'MANAGE_INTERVENTIONS') }, async (req, reply) => {
    const { sensorId } = req.params as { sensorId: string };
    const schema = z.object({
      actionType: z.enum(['CALIBRATION', 'CLEANING', 'BATTERY_REPLACEMENT', 'FIRMWARE_UPDATE', 'INSPECTION']),
      performedBy: z.string().min(2),
      notes: z.string().min(3),
      nextDueDays: z.number().int().min(1).max(730).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const sensor = db.prepare('SELECT id FROM sensors WHERE id = ?').get(sensorId) as { id: string } | undefined;
    if (!sensor) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Sensor not found' });

    const nowIso = new Date().toISOString();
    const nextDue = parsed.data.nextDueDays ? new Date(Date.now() + parsed.data.nextDueDays * 86400000).toISOString() : null;
    const id = `mnt-${crypto.randomUUID().slice(0, 8)}`;

    db.prepare(
      'INSERT INTO maintenance_logs (id, sensor_id, action_type, performed_by, notes, next_due_date, performed_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, sensorId, parsed.data.actionType, parsed.data.performedBy, parsed.data.notes, nextDue, nowIso);

    if (parsed.data.actionType === 'CALIBRATION') {
      db.prepare('UPDATE sensors SET last_calibration_date = ?, calibration_due_date = COALESCE(?, calibration_due_date) WHERE id = ?').run(
        nowIso, nextDue, sensorId
      );
    }

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'LOG_SENSOR_MAINTENANCE', 'SENSOR', sensorId, `${parsed.data.actionType}: ${parsed.data.notes}`);
    return reply.code(201).send({ id, sensorId, actionType: parsed.data.actionType, performedAt: nowIso });
  });

  // Device Integration & Provisioning Endpoints
  app.post('/api/devices/register', { preHandler: requirePermission(db, 'CONFIGURE_DATA_SOURCES') }, async (req, reply) => {
    const schema = z.object({
      nodeId: z.string().min(3),
      name: z.string().min(3),
      cityId: z.string().default('city-delhi'),
      wardId: z.string().min(1),
      buildingId: z.string().nullable().optional(),
      environmentType: z.enum(['OUTDOOR', 'INDOOR']).default('OUTDOOR'),
      manufacturer: z.string().default('KULO Hardware'),
      model: z.string().default('KULO-AQM-v3'),
      protocol: z.enum(['HTTP_WEBHOOK', 'MQTT', 'CPCB_API']).default('HTTP_WEBHOOK'),
      supportedParameters: z.array(z.string()).min(1).default(['PM2_5', 'PM10', 'NO2', 'TEMPERATURE', 'HUMIDITY']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const d = parsed.data;
    const nodeNorm = d.nodeId.trim().toUpperCase();
    if (db.prepare('SELECT id FROM sensors WHERE node_id = ?').get(nodeNorm)) {
      return reply.code(409).send({ error: 'NODE_EXISTS', message: `Device nodeId ${nodeNorm} is already registered.` });
    }

    const ward = db.prepare('SELECT centroid_lat, centroid_lng FROM wards WHERE id = ?').get(d.wardId) as
      | { centroid_lat: number; centroid_lng: number }
      | undefined;
    if (!ward) return reply.code(404).send({ error: 'WARD_NOT_FOUND', message: 'Target ward not found.' });

    const sensorId = `sen-dev-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    const calDue = new Date(Date.now() + 180 * 86400000).toISOString();
    const dataSourceId = d.protocol === 'MQTT' ? 'src-kulo-mqtt' : d.protocol === 'CPCB_API' ? 'src-cpcb' : 'src-kulo-http';

    db.prepare(
      `INSERT INTO sensors (
        id, node_id, city_id, ward_id, building_id, room_id, name, sensor_type,
        manufacturer, model, environment_type, lat, lng, status, firmware,
        installation_date, calibration_due_date, last_calibration_date, last_seen,
        battery_pct, power_source, data_completeness_24h, uptime_7d, data_source_id,
        data_status, deployment_type, integration_protocol, supported_parameters, instrument_class
      ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'UNKNOWN', 'v3.0.0',
        ?, ?, ?, NULL, 100, 'MAINS', 0, 0, ?,
        'UNAVAILABLE', 'PROVISIONED_PENDING', ?, ?, 'LOW_COST_OPTICAL')`
    ).run(
      sensorId,
      nodeNorm,
      d.cityId,
      d.wardId,
      d.buildingId ?? null,
      d.name.trim(),
      d.environmentType === 'OUTDOOR' ? 'MULTI_POLLUTANT_OUTDOOR' : 'INDOOR_IAQ_NODE',
      d.manufacturer,
      d.model,
      d.environmentType,
      ward.centroid_lat,
      ward.centroid_lng,
      nowIso,
      calDue,
      nowIso,
      dataSourceId,
      d.protocol,
      JSON.stringify(d.supportedParameters)
    );

    const user = resolveRequestUser(db, req);
    invalidateWardIntelligenceCache();
    recordAudit(db, user, 'REGISTER_DEVICE', 'SENSOR', sensorId, `Node=${nodeNorm}, Protocol=${d.protocol}, Ward=${d.wardId}`);

    return reply.code(201).send({
      sensorId,
      nodeId: nodeNorm,
      deploymentType: 'PROVISIONED_PENDING',
      integrationProtocol: d.protocol,
      ingestEndpoint: '/api/ingest',
      mqttTopic: `kulo/${d.cityId}/${d.wardId}/${nodeNorm}/telemetry`,
      samplePayload: {
        nodeId: nodeNorm,
        observedAt: nowIso,
        readings: { PM2_5: 42.5, PM10: 88.0, NO2: 31.2, TEMPERATURE: 24.5, HUMIDITY: 55.0 },
      },
    });
  });

  app.post('/api/devices/:sensorId/test-ingest', { preHandler: requirePermission(db, 'CONFIGURE_DATA_SOURCES') }, async (req, reply) => {
    const { sensorId } = req.params as { sensorId: string };
    const sensor = db.prepare('SELECT * FROM sensors WHERE id = ?').get(sensorId) as Record<string, unknown> | undefined;
    if (!sensor) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Device not found' });

    const observedAt = new Date().toISOString();
    const receivedAt = observedAt;
    const supported = JSON.parse(String(sensor.supported_parameters)) as string[];
    const sampleMap: Record<string, number> = {
      PM2_5: 44.2,
      PM10: 91.5,
      NO2: 32.0,
      CO2: 680,
      TEMPERATURE: 24.0,
      HUMIDITY: 56.0,
    };

    const insertObs = db.prepare(`
      INSERT INTO observations (
        id, sensor_id, parameter, raw_value, validated_value, unit,
        observed_at, received_at, source, quality_flag, quality_reason, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'LIVE')
    `);

    let accepted = 0;
    for (const pKey of supported) {
      if (!(pKey in PARAMETER_CATALOG) || !(pKey in sampleMap)) continue;
      const param = pKey as ParameterCode;
      const meta = PARAMETER_CATALOG[param];
      const rawVal = sampleMap[pKey];
      const qc = evaluateObservationQuality({
        parameter: param,
        value: rawVal,
        observedAt,
        previousValues: [],
        calibrationDueDate: String(sensor.calibration_due_date),
        isSimulated: false,
      });
      insertObs.run(
        `obs-${crypto.randomUUID().slice(0, 10)}`,
        sensorId,
        param,
        rawVal,
        qc.validatedValue,
        meta.unit,
        observedAt,
        receivedAt,
        'KULO Device Integration Verification',
        qc.qualityFlag,
        qc.reason ?? null
      );
      accepted++;
    }

    db.prepare(
      "UPDATE sensors SET last_seen = ?, status = 'ONLINE', data_status = 'LIVE', deployment_type = 'DEPLOYED_LIVE', data_completeness_24h = 100, uptime_7d = 100 WHERE id = ?"
    ).run(observedAt, sensorId);
    invalidateWardIntelligenceCache();

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'TEST_DEVICE_INGEST', 'SENSOR', sensorId, `Accepted ${accepted} parameters; promoted to DEPLOYED_LIVE`);

    return {
      verified: true,
      sensorId,
      nodeId: String(sensor.node_id),
      deploymentType: 'DEPLOYED_LIVE',
      acceptedParameters: accepted,
      observedAt,
    };
  });
}
