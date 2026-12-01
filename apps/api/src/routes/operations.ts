import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { hasPermission, isBuildingScopedRole, isWardScopedRole, isZoneScopedRole, PARAMETER_CATALOG, type ParameterCode } from '@kulo/shared';
import {
  getAuthorizedBuildingIds,
  getAuthorizedSensorIds,
  getAuthorizedWardIds,
  recordAudit,
  requirePermission,
  resolveAuth,
  resolveRequestUser,
} from '../services/auth.js';
import { classifyTrend, computePearsonCorrelation, computeWardRankings } from '../services/analytics.js';
import { listDataSources, type ConnectorEnvConfig } from '../services/dataConnectors.js';
import { fetchCityWeather } from '../services/weatherConnector.js';
import { runCityAlertEvaluation } from '../services/alertEngine.js';
import { getNotificationChannels, listInAppNotifications } from '../services/notifications.js';
import { syncOpenAqMeasurements, testCpcbConnector, testMqttBrokerConfig, testOpenAqConnector } from '../services/externalAdapters.js';

export function registerOperationRoutes(app: FastifyInstance, db: DatabaseSync, env: ConnectorEnvConfig): void {
  // ALERTS
  app.get('/api/alerts', async (req, reply) => {
    const { cityId = 'city-delhi', status, severity, environmentType } = req.query as Record<string, string | undefined>;
    const auth = resolveAuth(db, req);
    if (!auth.user) return reply.code(auth.errorCode === 'ACCOUNT_SUSPENDED' ? 403 : 401).send({ error: auth.errorCode ?? 'UNAUTHORIZED' });
    const user = auth.user;
    let sql = 'SELECT * FROM alerts WHERE city_id = ?';
    const params: unknown[] = [cityId];

    if (status && status !== 'ALL') {
      sql += ' AND status = ?';
      params.push(status);
    }
    if (severity && severity !== 'ALL') {
      sql += ' AND severity = ?';
      params.push(severity);
    }
    if (environmentType && environmentType !== 'ALL') {
      sql += ' AND environment_type = ?';
      params.push(environmentType);
    }

    const allowedBuildings = getAuthorizedBuildingIds(db, user);
    const allowedWards = getAuthorizedWardIds(db, user);
    const allowedSensors = getAuthorizedSensorIds(db, user);

    if (isBuildingScopedRole(user.role)) {
      const bIds = allowedBuildings ?? [];
      if (bIds.length === 0) return { alerts: [] };
      const ph = bIds.map(() => '?').join(',');
      const roomConds = bIds.map(() => 'entity_id LIKE ?').join(' OR ');
      sql += ` AND (entity_id IN (${ph}) OR ${roomConds})`;
      params.push(...bIds, ...bIds.map((b) => `${b}-%`));
    } else if (isWardScopedRole(user.role) || isZoneScopedRole(user.role)) {
      const wIds = allowedWards ?? [];
      const bIds = allowedBuildings ?? [];
      const sIds = allowedSensors ?? [];
      const allIds = [...wIds, ...bIds, ...sIds];
      if (allIds.length === 0) return { alerts: [] };
      const ph = allIds.map(() => '?').join(',');
      sql += ` AND entity_id IN (${ph})`;
      params.push(...allIds);
    } else if (user.role === 'SENSOR_OPERATOR') {
      const sIds = allowedSensors ?? [];
      if (sIds.length === 0) return { alerts: [] };
      const ph = sIds.map(() => '?').join(',');
      sql += ` AND entity_id IN (${ph})`;
      params.push(...sIds);
    }

    sql += ' ORDER BY start_time DESC';
    const rows = db.prepare(sql).all(...(params as string[])) as Array<Record<string, unknown>>;
    const hidePrivate = !hasPermission(user.role, 'VIEW_PRIVATE_OPERATOR_NOTES');

    return {
      alerts: rows.map((r) => ({
        id: String(r.id),
        cityId: String(r.city_id),
        scope: String(r.scope),
        entityId: String(r.entity_id),
        entityName: String(r.entity_name),
        environmentType: String(r.environment_type),
        parameter: String(r.parameter),
        severity: String(r.severity),
        triggerRule: String(r.trigger_rule),
        currentValue: r.current_value !== null ? Number(r.current_value) : null,
        unit: r.unit ? String(r.unit) : null,
        thresholdValue: r.threshold_value !== null ? Number(r.threshold_value) : null,
        startTime: String(r.start_time),
        endTime: r.end_time ? String(r.end_time) : null,
        status: String(r.status),
        assignedUser: hidePrivate ? null : r.assigned_user ? String(r.assigned_user) : null,
        resolutionNotes: hidePrivate ? null : r.resolution_notes ? String(r.resolution_notes) : null,
        dataStatus: String(r.data_status),
      })),
    };
  });

  app.patch('/api/alerts/:alertId', { preHandler: requirePermission(db, 'MANAGE_ALERTS') }, async (req, reply) => {
    const { alertId } = req.params as { alertId: string };
    const body = z
      .object({
        status: z.enum([
          'OPEN',
          'ACTIVE',
          'ACKNOWLEDGED',
          'IN_PROGRESS',
          'UNDER_INVESTIGATION',
          'RESOLVED',
          'DISMISSED',
          'ARCHIVED',
        ]).optional(),
        assignedUser: z.string().nullable().optional(),
        resolutionNotes: z.string().nullable().optional(),
      })
      .safeParse(req.body);

    if (!body.success) return reply.code(400).send({ error: 'INVALID_BODY', details: body.error.flatten() });

    const existing = db.prepare('SELECT * FROM alerts WHERE id = ?').get(alertId) as Record<string, unknown> | undefined;
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Alert not found' });

    const nextStatus = body.data.status ?? String(existing.status);
    const nextAssigned = body.data.assignedUser !== undefined ? body.data.assignedUser : (existing.assigned_user as string | null);
    const nextNotes = body.data.resolutionNotes !== undefined ? body.data.resolutionNotes : (existing.resolution_notes as string | null);
    const endTime = ['RESOLVED', 'DISMISSED', 'ARCHIVED'].includes(nextStatus) ? new Date().toISOString() : null;

    db.prepare('UPDATE alerts SET status = ?, assigned_user = ?, resolution_notes = ?, end_time = COALESCE(?, end_time) WHERE id = ?').run(
      nextStatus,
      nextAssigned,
      nextNotes,
      endTime,
      alertId
    );

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'UPDATE_ALERT', 'ALERT', alertId, `Status=${nextStatus}`);
    return { updated: true, id: alertId, status: nextStatus };
  });

  app.post('/api/alerts/evaluate', { preHandler: requirePermission(db, 'MANAGE_ALERTS') }, async (req) => {
    const { cityId = 'city-delhi' } = (req.body as { cityId?: string } | undefined) ?? {};
    const summary = runCityAlertEvaluation(db, cityId);
    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'EVALUATE_ALERTS', 'CITY', cityId, JSON.stringify(summary));
    return summary;
  });

  app.get('/api/notifications', async (req) => {
    const { cityId = 'city-delhi' } = req.query as { cityId?: string };
    return {
      notifications: listInAppNotifications(db, cityId),
      channels: getNotificationChannels(),
    };
  });

  // ENVIRONMENTAL EVENTS
  app.get('/api/events', async (req) => {
    const { cityId = 'city-delhi', status } = req.query as Record<string, string | undefined>;
    const user = resolveRequestUser(db, req);
    let sql = 'SELECT * FROM environmental_events WHERE city_id = ?';
    const params: string[] = [cityId];
    if (status && status !== 'ALL') {
      sql += ' AND status = ?';
      params.push(status);
    }
    sql += ' ORDER BY started_at DESC';
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const hidePrivate = !hasPermission(user.role, 'VIEW_PRIVATE_OPERATOR_NOTES');

    return {
      events: rows.map((e) => ({
        id: String(e.id),
        cityId: String(e.city_id),
        eventType: String(e.event_type),
        title: String(e.title),
        spatialScope: String(e.spatial_scope),
        wardId: e.ward_id ? String(e.ward_id) : null,
        buildingId: e.building_id ? String(e.building_id) : null,
        startedAt: String(e.started_at),
        endedAt: e.ended_at ? String(e.ended_at) : null,
        status: String(e.status),
        severity: String(e.severity),
        summary: String(e.summary),
        evidence: String(e.evidence),
        confidence: String(e.confidence),
        suggestedInvestigation: String(e.suggested_investigation),
        relatedSensorIds: JSON.parse(String(e.related_sensor_ids)),
        operatorNotes: hidePrivate ? 'Restricted — requires operator role' : String(e.operator_notes),
        resolution: e.resolution ? String(e.resolution) : null,
        dataStatus: String(e.data_status),
      })),
    };
  });

  app.patch('/api/events/:eventId', { preHandler: requirePermission(db, 'MANAGE_EVENTS') }, async (req, reply) => {
    const { eventId } = req.params as { eventId: string };
    const body = z
      .object({
        status: z.enum(['ACTIVE', 'MONITORING', 'RESOLVED']).optional(),
        operatorNotes: z.string().optional(),
        resolution: z.string().nullable().optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'INVALID_BODY', details: body.error.flatten() });

    const existing = db.prepare('SELECT * FROM environmental_events WHERE id = ?').get(eventId) as Record<string, unknown> | undefined;
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Event not found' });

    const nextStatus = body.data.status ?? String(existing.status);
    const nextNotes = body.data.operatorNotes ?? String(existing.operator_notes);
    const nextRes = body.data.resolution !== undefined ? body.data.resolution : (existing.resolution as string | null);
    const endedAt = nextStatus === 'RESOLVED' ? new Date().toISOString() : null;

    db.prepare('UPDATE environmental_events SET status = ?, operator_notes = ?, resolution = ?, ended_at = COALESCE(?, ended_at) WHERE id = ?').run(
      nextStatus,
      nextNotes,
      nextRes,
      endedAt,
      eventId
    );

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'UPDATE_EVENT', 'EVENT', eventId, `Status=${nextStatus}`);
    return { updated: true, id: eventId, status: nextStatus };
  });

  // INTERVENTIONS
  app.get('/api/interventions', async (req) => {
    const { cityId = 'city-delhi' } = req.query as { cityId?: string };
    const user = resolveRequestUser(db, req);
    if (user.role === 'PUBLIC_USER') {
      return { interventions: [], restricted: true };
    }
    const rows = db.prepare('SELECT * FROM interventions WHERE city_id = ? ORDER BY created_at DESC').all(cityId) as Array<Record<string, unknown>>;
    return {
      interventions: rows.map((r) => ({
        id: String(r.id),
        cityId: String(r.city_id),
        locationType: String(r.location_type),
        entityId: String(r.entity_id),
        entityName: String(r.entity_name),
        interventionType: String(r.intervention_type),
        title: String(r.title),
        status: String(r.status),
        owner: String(r.owner),
        scheduledDate: String(r.scheduled_date),
        completedDate: r.completed_date ? String(r.completed_date) : null,
        beforeMetricLabel: r.before_metric_label ? String(r.before_metric_label) : null,
        beforeMetricValue: r.before_metric_value !== null ? Number(r.before_metric_value) : null,
        afterMetricLabel: r.after_metric_label ? String(r.after_metric_label) : null,
        afterMetricValue: r.after_metric_value !== null ? Number(r.after_metric_value) : null,
        metricUnit: r.metric_unit ? String(r.metric_unit) : null,
        notes: String(r.notes),
        outcome: String(r.outcome),
        createdAt: String(r.created_at),
      })),
    };
  });

  app.post('/api/interventions', { preHandler: requirePermission(db, 'MANAGE_INTERVENTIONS') }, async (req, reply) => {
    const schema = z.object({
      cityId: z.string().default('city-delhi'),
      locationType: z.enum(['WARD', 'BUILDING', 'SENSOR']),
      entityId: z.string().min(1),
      entityName: z.string().min(1),
      interventionType: z.enum([
        'VENTILATION_INSPECTION',
        'AIR_PURIFIER_INSTALLED',
        'MAINTENANCE_COMPLETED',
        'SENSOR_REPLACED',
        'CONSTRUCTION_DUST_MITIGATION',
        'TRAFFIC_MANAGEMENT',
        'CLEANING_ACTIVITY',
      ]),
      title: z.string().min(3),
      owner: z.string().min(2),
      scheduledDate: z.string(),
      beforeMetricLabel: z.string().nullable().optional(),
      beforeMetricValue: z.number().nullable().optional(),
      metricUnit: z.string().nullable().optional(),
      notes: z.string().default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const id = `int-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    const d = parsed.data;
    db.prepare(
      `INSERT INTO interventions (
        id, city_id, location_type, entity_id, entity_name, intervention_type, title,
        status, owner, scheduled_date, completed_date, before_metric_label, before_metric_value,
        after_metric_label, after_metric_value, metric_unit, notes, outcome, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PLANNED', ?, ?, NULL, ?, ?, NULL, NULL, ?, ?, 'Planned — awaiting execution and post-intervention observation.', ?)`
    ).run(
      id, d.cityId, d.locationType, d.entityId, d.entityName, d.interventionType, d.title,
      d.owner, d.scheduledDate, d.beforeMetricLabel ?? null, d.beforeMetricValue ?? null,
      d.metricUnit ?? null, d.notes, nowIso
    );

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'CREATE_INTERVENTION', 'INTERVENTION', id, d.title);
    return reply.code(201).send({ id, status: 'PLANNED' });
  });

  app.patch('/api/interventions/:interventionId', { preHandler: requirePermission(db, 'MANAGE_INTERVENTIONS') }, async (req, reply) => {
    const { interventionId } = req.params as { interventionId: string };
    const schema = z.object({
      status: z.enum(['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'VERIFIED', 'CANCELLED']).optional(),
      afterMetricLabel: z.string().nullable().optional(),
      afterMetricValue: z.number().nullable().optional(),
      outcome: z.string().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const existing = db.prepare('SELECT * FROM interventions WHERE id = ?').get(interventionId) as Record<string, unknown> | undefined;
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Intervention not found' });

    const d = parsed.data;
    const nextStatus = d.status ?? String(existing.status);
    const completedDate = nextStatus === 'COMPLETED' || nextStatus === 'VERIFIED' ? new Date().toISOString() : null;

    db.prepare(
      `UPDATE interventions
       SET status = ?,
           completed_date = COALESCE(?, completed_date),
           after_metric_label = COALESCE(?, after_metric_label),
           after_metric_value = COALESCE(?, after_metric_value),
           outcome = COALESCE(?, outcome),
           notes = COALESCE(?, notes)
       WHERE id = ?`
    ).run(
      nextStatus,
      completedDate,
      d.afterMetricLabel ?? null,
      d.afterMetricValue ?? null,
      d.outcome ?? null,
      d.notes ?? null,
      interventionId
    );

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'UPDATE_INTERVENTION', 'INTERVENTION', interventionId, `Status=${nextStatus}`);
    return { updated: true, id: interventionId, status: nextStatus };
  });

  // ANALYTICS: Multi-entity Time-Series
  app.get('/api/analytics/timeseries', async (req) => {
    const {
      cityId = 'city-delhi',
      entityType = 'WARD',
      entityIds = 'ward-01,ward-02',
      parameter = 'PM2_5',
      hours = '72',
      from,
      to,
    } = req.query as Record<string, string | undefined>;

    const windowHours = Math.min(720, Math.max(1, Number(hours) || 72));
    const since = from && !Number.isNaN(Date.parse(from)) ? new Date(from).toISOString() : new Date(Date.now() - windowHours * 3600000).toISOString();
    const until = to && !Number.isNaN(Date.parse(to)) ? new Date(to).toISOString() : new Date().toISOString();
    const ids = entityIds.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 6);
    const param = (parameter in PARAMETER_CATALOG ? parameter : 'PM2_5') as ParameterCode;

    const series: Array<{ entityId: string; label: string; points: Array<{ timestamp: string; value: number }>; trend: ReturnType<typeof classifyTrend> }> = [];

    for (const eid of ids) {
      let label = eid;
      let sensorIds: string[] = [];

      if (entityType === 'WARD') {
        const w = db.prepare('SELECT ward_number, name FROM wards WHERE id = ?').get(eid) as { ward_number: string; name: string } | undefined;
        if (w) label = `${w.ward_number} ${w.name}`;
        sensorIds = (db.prepare("SELECT id FROM sensors WHERE ward_id = ? AND environment_type = 'OUTDOOR'").all(eid) as Array<{ id: string }>).map((r) => r.id);
      } else if (entityType === 'BUILDING') {
        const b = db.prepare('SELECT name FROM buildings WHERE id = ?').get(eid) as { name: string } | undefined;
        if (b) label = b.name;
        sensorIds = (db.prepare('SELECT id FROM sensors WHERE building_id = ?').all(eid) as Array<{ id: string }>).map((r) => r.id);
      } else if (entityType === 'SENSOR') {
        const s = db.prepare('SELECT node_id, name FROM sensors WHERE id = ?').get(eid) as { node_id: string; name: string } | undefined;
        if (s) label = `${s.node_id} (${s.name})`;
        sensorIds = [eid];
      }

      if (sensorIds.length === 0) {
        series.push({ entityId: eid, label, points: [], trend: classifyTrend([]) });
        continue;
      }

      const ph = sensorIds.map(() => '?').join(',');
      const rows = db
        .prepare(
          `SELECT substr(observed_at, 1, 13) || ':00:00Z' as bucket, AVG(validated_value) as val
           FROM observations
           WHERE sensor_id IN (${ph}) AND parameter = ? AND validated_value IS NOT NULL AND observed_at >= ? AND observed_at <= ?
           GROUP BY bucket ORDER BY bucket ASC`
        )
        .all(...sensorIds, param, since, until) as Array<{ bucket: string; val: number }>;

      const points = rows.map((r) => ({ timestamp: r.bucket, value: Number(r.val.toFixed(PARAMETER_CATALOG[param].precision)) }));
      series.push({
        entityId: eid,
        label,
        points,
        trend: classifyTrend(points.map((p) => p.value)),
      });
    }

    // City average baseline for outdoor parameters
    let cityBaseline: Array<{ timestamp: string; value: number }> = [];
    if (entityType === 'WARD') {
      const baseRows = db
        .prepare(
          `SELECT substr(o.observed_at, 1, 13) || ':00:00Z' as bucket, AVG(o.validated_value) as val
           FROM observations o JOIN sensors s ON o.sensor_id = s.id
           WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.parameter = ? AND o.validated_value IS NOT NULL AND o.observed_at >= ?
           GROUP BY bucket ORDER BY bucket ASC`
        )
        .all(cityId, param, since) as Array<{ bucket: string; val: number }>;
      cityBaseline = baseRows.map((r) => ({ timestamp: r.bucket, value: Number(r.val.toFixed(1)) }));
    }

    return {
      parameter: param,
      unit: PARAMETER_CATALOG[param].unit,
      dataStatus: env.demoMode ? 'DEMO' : 'LIVE',
      series,
      cityBaseline,
    };
  });

  // ANALYTICS: Correlation
  app.get('/api/analytics/correlation', async (req) => {
    const {
      cityId = 'city-delhi',
      pair = 'PM_VS_HUMIDITY',
      hours = '168',
    } = req.query as Record<string, string | undefined>;
    const windowHours = Math.min(720, Math.max(12, Number(hours) || 168));
    const since = new Date(Date.now() - windowHours * 3600000).toISOString();

    let xLabel = 'Relative Humidity (%)';
    let yLabel = 'PM2.5 (µg/m³)';
    let pairs: Array<{ x: number; y: number; timestamp: string }> = [];

    if (pair === 'OUTDOOR_VS_INDOOR_PM') {
      xLabel = 'Outdoor City Mean PM2.5 (µg/m³)';
      yLabel = 'Indoor Mean PM2.5 (µg/m³)';
      const rows = db
        .prepare(
          `SELECT substr(o.observed_at, 1, 13) || ':00:00Z' as bucket,
            AVG(CASE WHEN s.environment_type = 'OUTDOOR' THEN o.validated_value END) as x,
            AVG(CASE WHEN s.environment_type = 'INDOOR' THEN o.validated_value END) as y
           FROM observations o JOIN sensors s ON o.sensor_id = s.id
           WHERE s.city_id = ? AND o.parameter = 'PM2_5' AND o.validated_value IS NOT NULL AND o.observed_at >= ?
           GROUP BY bucket HAVING x IS NOT NULL AND y IS NOT NULL ORDER BY bucket ASC`
        )
        .all(cityId, since) as Array<{ bucket: string; x: number; y: number }>;
      pairs = rows.map((r) => ({ timestamp: r.bucket, x: Number(r.x.toFixed(1)), y: Number(r.y.toFixed(1)) }));
    } else if (pair === 'PM_VS_TEMP') {
      xLabel = 'Outdoor Temperature (°C)';
      yLabel = 'Outdoor PM2.5 (µg/m³)';
      const rows = db
        .prepare(
          `SELECT substr(o.observed_at, 1, 13) || ':00:00Z' as bucket,
            AVG(CASE WHEN o.parameter = 'TEMPERATURE' THEN o.validated_value END) as x,
            AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as y
           FROM observations o JOIN sensors s ON o.sensor_id = s.id
           WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.validated_value IS NOT NULL AND o.observed_at >= ?
           GROUP BY bucket HAVING x IS NOT NULL AND y IS NOT NULL ORDER BY bucket ASC`
        )
        .all(cityId, since) as Array<{ bucket: string; x: number; y: number }>;
      pairs = rows.map((r) => ({ timestamp: r.bucket, x: Number(r.x.toFixed(1)), y: Number(r.y.toFixed(1)) }));
    } else {
      const rows = db
        .prepare(
          `SELECT substr(o.observed_at, 1, 13) || ':00:00Z' as bucket,
            AVG(CASE WHEN o.parameter = 'HUMIDITY' THEN o.validated_value END) as x,
            AVG(CASE WHEN o.parameter = 'PM2_5' THEN o.validated_value END) as y
           FROM observations o JOIN sensors s ON o.sensor_id = s.id
           WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.validated_value IS NOT NULL AND o.observed_at >= ?
           GROUP BY bucket HAVING x IS NOT NULL AND y IS NOT NULL ORDER BY bucket ASC`
        )
        .all(cityId, since) as Array<{ bucket: string; x: number; y: number }>;
      pairs = rows.map((r) => ({ timestamp: r.bucket, x: Number(r.x.toFixed(1)), y: Number(r.y.toFixed(1)) }));
    }

    const stats = computePearsonCorrelation(
      pairs.map((p) => p.x),
      pairs.map((p) => p.y)
    );

    return {
      pair,
      xLabel,
      yLabel,
      stats,
      points: pairs,
      dataStatus: env.demoMode ? 'DEMO' : 'LIVE',
    };
  });

  // ANALYTICS: Heatmap (Hour-of-day x Ward)
  app.get('/api/analytics/heatmap', async (req) => {
    const { cityId = 'city-delhi', parameter = 'PM2_5', hours = '168' } = req.query as Record<string, string | undefined>;
    const windowHours = Math.min(720, Math.max(24, Number(hours) || 168));
    const since = new Date(Date.now() - windowHours * 3600000).toISOString();
    const param = (parameter in PARAMETER_CATALOG ? parameter : 'PM2_5') as ParameterCode;

    const wards = db.prepare('SELECT id, ward_number, name FROM wards WHERE city_id = ? ORDER BY ward_number ASC').all(cityId) as Array<{ id: string; ward_number: string; name: string }>;

    const rows = db
      .prepare(
        `SELECT s.ward_id as wardId, CAST(strftime('%H', o.observed_at) AS INTEGER) as hr, AVG(o.validated_value) as avgVal
         FROM observations o
         JOIN sensors s ON o.sensor_id = s.id
         WHERE s.city_id = ? AND o.parameter = ? AND o.validated_value IS NOT NULL AND o.observed_at >= ?
         GROUP BY s.ward_id, hr`
      )
      .all(cityId, param, since) as Array<{ wardId: string; hr: number; avgVal: number }>;

    const lookup = new Map<string, number>();
    for (const r of rows) {
      lookup.set(`${r.wardId}:${r.hr}`, Number(r.avgVal.toFixed(1)));
    }

    const matrix = wards.map((w) => ({
      wardId: w.id,
      wardLabel: `${w.ward_number} ${w.name}`,
      hours: Array.from({ length: 24 }, (_, hr) => ({
        hour: hr,
        value: lookup.get(`${w.id}:${hr}`) ?? null,
      })),
    }));

    return {
      parameter: param,
      unit: PARAMETER_CATALOG[param].unit,
      matrix,
      dataStatus: env.demoMode ? 'DEMO' : 'LIVE',
    };
  });

  // ANALYTICS CSV / JSON EXPORT
  app.get('/api/analytics/export', { preHandler: requirePermission(db, 'EXPORT_DATA') }, async (req, reply) => {
    const { sensorId, parameter = 'PM2_5', hours = '24', from, to, format = 'csv' } = req.query as Record<string, string | undefined>;
    const windowHours = Math.min(720, Math.max(1, Number(hours) || 24));
    const since = from && !Number.isNaN(Date.parse(from)) ? new Date(from).toISOString() : new Date(Date.now() - windowHours * 3600000).toISOString();
    const until = to && !Number.isNaN(Date.parse(to)) ? new Date(to).toISOString() : new Date().toISOString();

    let sql = `
      SELECT s.node_id, s.name as sensor_name, s.environment_type, o.parameter, o.raw_value, o.validated_value,
             o.unit, o.observed_at, o.received_at, o.source, o.quality_flag, o.status
      FROM observations o
      JOIN sensors s ON o.sensor_id = s.id
      WHERE o.observed_at >= ? AND o.observed_at <= ?
    `;
    const params: unknown[] = [since, until];
    if (sensorId && sensorId !== 'ALL') {
      sql += ' AND o.sensor_id = ?';
      params.push(sensorId);
    }
    if (parameter && parameter !== 'ALL') {
      sql += ' AND o.parameter = ?';
      params.push(parameter);
    }
    sql += ' ORDER BY o.observed_at DESC LIMIT 5000';

    const rows = db.prepare(sql).all(...(params as string[])) as Array<Record<string, unknown>>;
    if (format === 'json') {
      reply.header('Content-Disposition', `attachment; filename="kulo-export-${parameter}-${windowHours}h.json"`);
      return { exportedAt: new Date().toISOString(), filters: { sensorId: sensorId ?? 'ALL', parameter, since, until }, count: rows.length, rows };
    }
    const header = 'node_id,sensor_name,environment,parameter,raw_value,validated_value,unit,observed_at,received_at,source,quality_flag,data_status';
    const csvLines = rows.map((r) =>
      [
        r.node_id,
        `"${String(r.sensor_name).replace(/"/g, '""')}"`,
        r.environment_type,
        r.parameter,
        r.raw_value,
        r.validated_value ?? '',
        r.unit,
        r.observed_at,
        r.received_at,
        `"${String(r.source).replace(/"/g, '""')}"`,
        r.quality_flag,
        r.status,
      ].join(',')
    );

    const csv = [header, ...csvLines].join('\n');
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="kulo-export-${parameter}-${windowHours}h.csv"`);
    return csv;
  });

  // OPERATIONAL REPORTS (City / Ward / Building / Sensor)
  app.get('/api/reports/:reportType', { preHandler: requirePermission(db, 'VIEW_REPORTS') }, async (req, reply) => {
    const { reportType } = req.params as { reportType: string };
    const { entityId = 'city-delhi', format = 'json' } = req.query as { entityId?: string; format?: string };

    let payload: Record<string, unknown> = {};
    const generatedAt = new Date().toISOString();

    if (reportType === 'city') {
      const city = db.prepare('SELECT * FROM cities WHERE id = ?').get(entityId) as Record<string, unknown> | undefined;
      if (!city) return reply.code(404).send({ error: 'NOT_FOUND', message: 'City not found' });
      const ranking = computeWardRankings(db, entityId);
      const alerts = db.prepare('SELECT * FROM alerts WHERE city_id = ?').all(entityId);
      const sensors = db.prepare('SELECT status, environment_type, data_completeness_24h FROM sensors WHERE city_id = ?').all(entityId) as Array<Record<string, unknown>>;
      const weather = await fetchCityWeather({
        cityId: entityId,
        lat: Number(city.center_lat),
        lng: Number(city.center_lng),
        enableLiveWeather: env.enableLiveWeather,
      });
      payload = {
        reportType: 'CITY_ENVIRONMENTAL_REPORT',
        generatedAt,
        city: { name: city.name, isDemoCity: Boolean(city.is_demo_city), disclaimer: city.demo_disclaimer },
        monitoringCoverage: {
          totalWards: ranking.wards.length,
          monitoredWards: ranking.wards.filter((w) => w.outdoorSensorCount > 0).length,
          unmonitoredWards: ranking.wards.filter((w) => w.outdoorSensorCount === 0).map((w) => `${w.wardNumber} ${w.wardName}`),
          totalSensors: sensors.length,
          onlineSensors: sensors.filter((s) => s.status === 'ONLINE').length,
        },
        weather,
        wardComparison: ranking.wards,
        activeAlertsCount: alerts.length,
        dataLimitations: [
          city.is_demo_city ? 'DEMO DATA — NOT LIVE MEASUREMENTS. Generated for evaluation before hardware rollout.' : 'Includes indicative low-cost sensors.',
          'Indoor and outdoor measurements are evaluated under separate guidance and never merged into a single city AQI.',
          'Ward W-08 currently has zero outdoor monitoring stations (coverage gap).',
        ],
      };
    } else if (reportType === 'ward') {
      const ward = db.prepare('SELECT * FROM wards WHERE id = ?').get(entityId) as Record<string, unknown> | undefined;
      if (!ward) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Ward not found' });
      const ranking = computeWardRankings(db, String(ward.city_id));
      const wardStat = ranking.wards.find((w) => w.wardId === entityId);
      const sensors = db.prepare('SELECT node_id, name, environment_type, status, data_completeness_24h, last_seen FROM sensors WHERE ward_id = ?').all(entityId);
      const buildings = db.prepare('SELECT id, name, facility_type, address FROM buildings WHERE ward_id = ?').all(entityId);
      payload = {
        reportType: 'WARD_ENVIRONMENTAL_REPORT',
        generatedAt,
        ward: wardStat ?? ward,
        sensors,
        buildings,
        dataLimitations: ['Low-cost sensors require periodic co-location calibration.', env.demoMode ? 'DEMO DATA — NOT LIVE MEASUREMENTS.' : 'Live operational feed.'],
      };
    } else if (reportType === 'building') {
      const b = db.prepare('SELECT * FROM buildings WHERE id = ?').get(entityId) as Record<string, unknown> | undefined;
      if (!b) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Building not found' });
      const rooms = db.prepare('SELECT * FROM rooms WHERE building_id = ?').all(entityId);
      const sensors = db.prepare('SELECT node_id, name, status, data_completeness_24h, last_seen FROM sensors WHERE building_id = ?').all(entityId);
      const alerts = db.prepare('SELECT id, severity, trigger_rule, current_value, unit, status, start_time FROM alerts WHERE entity_id = ? OR entity_id LIKE ?').all(entityId, `${entityId}-%`);
      payload = {
        reportType: 'BUILDING_INDOOR_REPORT',
        generatedAt,
        building: b,
        rooms,
        sensors,
        alerts,
        dataLimitations: [
          'CO2 is reported as a ventilation adequacy proxy and does not measure all indoor chemical or biological contaminants.',
          env.demoMode ? 'DEMO DATA — NOT LIVE MEASUREMENTS.' : 'Live building telemetry.',
        ],
      };
    } else if (reportType === 'sensor') {
      const s = db.prepare('SELECT * FROM sensors WHERE id = ?').get(entityId) as Record<string, unknown> | undefined;
      if (!s) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Sensor not found' });
      const qc = db.prepare('SELECT quality_flag, COUNT(*) as count FROM observations WHERE sensor_id = ? GROUP BY quality_flag').all(entityId);
      payload = {
        reportType: 'SENSOR_HEALTH_AND_CALIBRATION_REPORT',
        generatedAt,
        sensor: s,
        qualityBreakdown: qc,
        dataLimitations: ['Raw observations are retained alongside quality flags.'],
      };
    } else {
      return reply.code(400).send({ error: 'INVALID_REPORT_TYPE', message: 'Use city, ward, building, or sensor.' });
    }

    if (format === 'csv') {
      const jsonText = JSON.stringify(payload, null, 2);
      const rows: string[] = ['section,key,value'];
      const flatten = (prefix: string, obj: unknown) => {
        if (Array.isArray(obj)) {
          obj.forEach((item, i) => flatten(`${prefix}[${i}]`, item));
        } else if (obj && typeof obj === 'object') {
          for (const [k, v] of Object.entries(obj)) flatten(prefix ? `${prefix}.${k}` : k, v);
        } else {
          rows.push(`"${prefix}","value","${String(obj ?? '').replace(/"/g, '""')}"`);
        }
      };
      flatten(reportType, payload);
      void jsonText;
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename="kulo-${reportType}-report.csv"`);
      return rows.join('\n');
    }

    return payload;
  });

  // DATA SOURCES & THRESHOLDS
  app.get('/api/data-sources', async () => {
    return {
      dataSources: listDataSources(db),
      demoMode: env.demoMode,
    };
  });

  app.post('/api/data-sources/:sourceId/test', { preHandler: requirePermission(db, 'CONFIGURE_DATA_SOURCES') }, async (req, reply) => {
    const { sourceId } = req.params as { sourceId: string };
    const src = db.prepare('SELECT * FROM data_sources WHERE id = ?').get(sourceId) as Record<string, unknown> | undefined;
    if (!src) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Data source not found' });

    const city = db.prepare('SELECT id, center_lat, center_lng FROM cities LIMIT 1').get() as { id: string; center_lat: number; center_lng: number };

    if (sourceId === 'src-open-meteo') {
      const w = await fetchCityWeather({ cityId: city.id, lat: city.center_lat, lng: city.center_lng, enableLiveWeather: true });
      db.prepare('UPDATE data_sources SET status = ?, last_sync_at = ?, last_error = ? WHERE id = ?').run(
        w.status,
        new Date().toISOString(),
        w.status === 'UNAVAILABLE' ? w.note : null,
        sourceId
      );
      return { sourceId, status: w.status, detail: w.note, sample: w };
    }

    if (sourceId === 'src-openaq') {
      const res = await testOpenAqConnector({ lat: city.center_lat, lng: city.center_lng, apiKey: env.openAqApiKey });
      db.prepare('UPDATE data_sources SET status = ?, is_configured = ?, last_sync_at = ?, last_error = ? WHERE id = ?').run(
        res.status, res.configured ? 1 : 0, new Date().toISOString(), res.status === 'UNAVAILABLE' ? res.detail : null, sourceId
      );
      return res;
    }

    if (sourceId === 'src-cpcb') {
      const res = await testCpcbConnector({ apiKey: env.cpcbApiKey, endpoint: env.cpcbEndpoint });
      db.prepare('UPDATE data_sources SET status = ?, is_configured = ?, last_sync_at = ?, last_error = ? WHERE id = ?').run(
        res.status, res.configured ? 1 : 0, new Date().toISOString(), res.status === 'UNAVAILABLE' ? res.detail : null, sourceId
      );
      return res;
    }

    if (sourceId === 'src-kulo-mqtt') {
      const res = testMqttBrokerConfig(env.mqttBrokerUrl);
      db.prepare('UPDATE data_sources SET status = ?, is_configured = ?, last_sync_at = ?, last_error = ? WHERE id = ?').run(
        res.status, res.configured ? 1 : 0, new Date().toISOString(), res.status === 'UNAVAILABLE' ? res.detail : null, sourceId
      );
      return res;
    }

    return {
      sourceId,
      status: String(src.status),
      configured: Boolean(src.is_configured),
      detail: 'Demo simulation engine active.',
    };
  });

  app.post('/api/data-sources/src-openaq/sync', { preHandler: requirePermission(db, 'CONFIGURE_DATA_SOURCES') }, async (req) => {
    const { cityId = 'city-delhi' } = (req.body as { cityId?: string } | undefined) ?? {};
    const city = db.prepare('SELECT center_lat, center_lng FROM cities WHERE id = ?').get(cityId) as { center_lat: number; center_lng: number } | undefined;
    if (!city) return { synced: false, locationsFound: 0, observationsStored: 0, detail: 'City not found' };
    return syncOpenAqMeasurements(db, {
      cityId,
      lat: city.center_lat,
      lng: city.center_lng,
      apiKey: env.openAqApiKey,
    });
  });

  app.get('/api/thresholds', async () => {
    const rows = db.prepare('SELECT * FROM threshold_rules ORDER BY environment_type, parameter').all() as Array<Record<string, unknown>>;
    return {
      thresholds: rows.map((r) => ({
        id: String(r.id),
        parameter: String(r.parameter),
        environmentType: String(r.environment_type),
        averagingMinutes: Number(r.averaging_minutes),
        advisoryValue: Number(r.advisory_value),
        attentionValue: Number(r.attention_value),
        highValue: Number(r.high_value),
        criticalValue: Number(r.critical_value),
        unit: String(r.unit),
        guidanceSource: String(r.guidance_source),
        enabled: Boolean(r.enabled),
      })),
    };
  });

  app.patch('/api/thresholds/:id', { preHandler: requirePermission(db, 'CONFIGURE_DATA_SOURCES') }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z
      .object({
        advisoryValue: z.number().positive(),
        attentionValue: z.number().positive(),
        highValue: z.number().positive(),
        criticalValue: z.number().positive(),
        enabled: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'INVALID_BODY', details: body.error.flatten() });

    const d = body.data;
    db.prepare('UPDATE threshold_rules SET advisory_value = ?, attention_value = ?, high_value = ?, critical_value = ?, enabled = COALESCE(?, enabled) WHERE id = ?').run(
      d.advisoryValue,
      d.attentionValue,
      d.highValue,
      d.criticalValue,
      d.enabled === undefined ? null : d.enabled ? 1 : 0,
      id
    );
    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'UPDATE_THRESHOLD', 'THRESHOLD', id, JSON.stringify(d));
    return { updated: true, id };
  });

  // CITY ONBOARDING (City configuration + GeoJSON Ward Import + Building/Sensor Registration)
  app.post('/api/onboarding/city', { preHandler: requirePermission(db, 'CONFIGURE_CITY_ONBOARDING') }, async (req, reply) => {
    const schema = z.object({
      id: z.string().min(3).optional(),
      name: z.string().min(2),
      state: z.string().min(2),
      country: z.string().min(2),
      timezone: z.string().min(2),
      centerLat: z.number().min(-90).max(90),
      centerLng: z.number().min(-180).max(180),
      isDemoCity: z.boolean().default(false),
      municipalAuthority: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const d = parsed.data;
    const id = d.id ?? `city-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT OR REPLACE INTO cities (
        id, name, state, country, timezone, center_lat, center_lng, default_zoom,
        is_demo_city, demo_disclaimer, boundary_geojson, supported_parameters, freshness_rules,
        population, population_source, municipal_authority
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 12, ?, ?, NULL, ?, ?, NULL, NULL, ?)`
    ).run(
      id, d.name, d.state, d.country, d.timezone, d.centerLat, d.centerLng,
      d.isDemoCity ? 1 : 0,
      d.isDemoCity ? 'DEMO DATA — NOT LIVE MEASUREMENTS' : 'Configured pilot city — connect live sensors or APIs to stream measurements.',
      JSON.stringify(['PM2_5', 'PM10', 'CO2', 'NO2', 'TEMPERATURE', 'HUMIDITY']),
      JSON.stringify({ freshMinutes: 15, delayedMinutes: 35, staleMinutes: 90, offlineMinutes: 180 }),
      d.municipalAuthority ?? null
    );

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'CONFIGURE_CITY', 'CITY', id, d.name);
    return reply.code(201).send({ id, name: d.name });
  });

  app.post('/api/onboarding/import-wards', { preHandler: requirePermission(db, 'CONFIGURE_CITY_ONBOARDING') }, async (req, reply) => {
    const schema = z.object({
      cityId: z.string().min(1),
      featureCollection: z.object({
        type: z.literal('FeatureCollection'),
        features: z.array(
          z.object({
            type: z.literal('Feature'),
            properties: z.record(z.unknown()).optional(),
            geometry: z.object({
              type: z.enum(['Polygon', 'MultiPolygon']),
              coordinates: z.any(),
            }),
          })
        ).min(1),
      }),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'INVALID_GEOJSON', details: parsed.error.flatten() });
    }

    const { cityId, featureCollection } = parsed.data;
    const insertWard = db.prepare(`
      INSERT OR REPLACE INTO wards (
        id, city_id, ward_number, name, zone_label, boundary_geojson,
        centroid_lat, centroid_lng, area_sq_km, population, population_source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)
    `);

    const importedIds: string[] = [];
    featureCollection.features.forEach((f, idx) => {
      const props = f.properties ?? {};
      const wardId = String(props.id ?? `ward-imp-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`);
      const wardNum = String(props.wardNumber ?? props.ward_number ?? `W-${String(idx + 1).padStart(2, '0')}`);
      const name = String(props.name ?? `Imported Ward ${idx + 1}`);
      const zone = String(props.zoneLabel ?? props.zone ?? 'Imported GIS Boundary');

      // Compute centroid from outer ring
      const ring = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0];
      let sumLng = 0;
      let sumLat = 0;
      for (const pt of ring as number[][]) {
        sumLng += pt[0];
        sumLat += pt[1];
      }
      const cLng = ring.length ? sumLng / ring.length : 0;
      const cLat = ring.length ? sumLat / ring.length : 0;

      insertWard.run(wardId, cityId, wardNum, name, zone, JSON.stringify(f.geometry), cLat, cLng, 3.5);
      importedIds.push(wardId);
    });

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'IMPORT_WARDS_GEOJSON', 'CITY', cityId, `Imported ${importedIds.length} ward polygon(s)`);
    return reply.code(201).send({ importedCount: importedIds.length, wardIds: importedIds });
  });

  app.post('/api/onboarding/sensors', { preHandler: requirePermission(db, 'CONFIGURE_CITY_ONBOARDING') }, async (req, reply) => {
    const schema = z.object({
      cityId: z.string().min(1),
      wardId: z.string().min(1),
      buildingId: z.string().nullable().optional(),
      nodeId: z.string().min(2),
      name: z.string().min(2),
      environmentType: z.enum(['OUTDOOR', 'INDOOR']),
      lat: z.number(),
      lng: z.number(),
      supportedParameters: z.array(z.string()).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const d = parsed.data;
    const id = `sen-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    const dueIso = new Date(Date.now() + 180 * 86400000).toISOString();

    db.prepare(
      `INSERT INTO sensors (
        id, node_id, city_id, ward_id, building_id, room_id, name, sensor_type,
        manufacturer, model, environment_type, lat, lng, status, firmware,
        installation_date, calibration_due_date, last_calibration_date, last_seen,
        battery_pct, power_source, data_completeness_24h, uptime_7d, data_source_id,
        data_status, supported_parameters, instrument_class
      ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 'KULO', 'KULO-Node-v2', ?, ?, ?, 'UNKNOWN', 'v2.4.1', ?, ?, ?, NULL, NULL, 'MAINS', 0, 0, 'src-kulo-mqtt', 'UNAVAILABLE', ?, 'LOW_COST_OPTICAL')`
    ).run(
      id, d.nodeId, d.cityId, d.wardId, d.buildingId ?? null, d.name,
      d.environmentType === 'INDOOR' ? 'Indoor Air & Ventilation Node' : 'Multi-Pollutant Outdoor Node',
      d.environmentType, d.lat, d.lng, nowIso, dueIso, nowIso,
      JSON.stringify(d.supportedParameters)
    );

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'REGISTER_SENSOR', 'SENSOR', id, `${d.nodeId} (${d.environmentType})`);
    return reply.code(201).send({ id, nodeId: d.nodeId, status: 'UNKNOWN', dataStatus: 'UNAVAILABLE' });
  });

  app.post('/api/onboarding/wards', { preHandler: requirePermission(db, 'CONFIGURE_CITY_ONBOARDING') }, async (req, reply) => {
    const schema = z.object({
      cityId: z.string().min(1),
      wardNumber: z.string().min(1),
      name: z.string().min(2),
      zoneLabel: z.string().default('Municipal Ward'),
      centroidLat: z.number(),
      centroidLng: z.number(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const d = parsed.data;
    const id = `ward-${crypto.randomUUID().slice(0, 8)}`;
    const delta = 0.015;
    const poly = {
      type: 'Polygon',
      coordinates: [[
        [d.centroidLng - delta, d.centroidLat - delta],
        [d.centroidLng + delta, d.centroidLat - delta],
        [d.centroidLng + delta, d.centroidLat + delta],
        [d.centroidLng - delta, d.centroidLat + delta],
        [d.centroidLng - delta, d.centroidLat - delta],
      ]],
    };
    db.prepare(
      `INSERT INTO wards (id, city_id, ward_number, name, zone_label, boundary_geojson, centroid_lat, centroid_lng, area_sq_km)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 4.0)`
    ).run(id, d.cityId, d.wardNumber, d.name, d.zoneLabel, JSON.stringify(poly), d.centroidLat, d.centroidLng);

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'CREATE_WARD', 'WARD', id, `${d.wardNumber} ${d.name}`);
    return reply.code(201).send({ id, wardNumber: d.wardNumber, name: d.name });
  });

  app.post('/api/onboarding/buildings', { preHandler: requirePermission(db, 'CONFIGURE_CITY_ONBOARDING') }, async (req, reply) => {
    const schema = z.object({
      cityId: z.string().min(1),
      wardId: z.string().min(1),
      name: z.string().min(2),
      facilityType: z.enum(['SCHOOL', 'HOSPITAL', 'MUNICIPAL_OFFICE', 'GOVERNMENT_BUILDING', 'LIBRARY', 'COMMUNITY_FACILITY', 'OTHER_PUBLIC_BUILDING']),
      address: z.string().min(3),
      lat: z.number(),
      lng: z.number(),
      isPublicAccess: z.boolean().default(true),
      floorsCount: z.number().int().min(1).default(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const d = parsed.data;
    const id = `bldg-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO buildings (id, city_id, ward_id, name, facility_type, address, lat, lng, is_public_access, floors_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, d.cityId, d.wardId, d.name, d.facilityType, d.address, d.lat, d.lng, d.isPublicAccess ? 1 : 0, d.floorsCount);

    const floorId = `${id}-f1`;
    db.prepare('INSERT INTO floors (id, building_id, name, level) VALUES (?, ?, ?, 0)').run(floorId, id, 'Ground Floor');
    db.prepare('INSERT INTO rooms (id, building_id, floor_id, name, zone_type) VALUES (?, ?, ?, ?, ?)').run(
      `${id}-r1`, id, floorId, 'Main Zone', 'Primary Area'
    );

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'REGISTER_BUILDING', 'BUILDING', id, d.name);
    return reply.code(201).send({ id, name: d.name });
  });

  app.get('/api/audit-logs', { preHandler: requirePermission(db, 'VIEW_PRIVATE_OPERATOR_NOTES') }, async () => {
    const logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100').all();
    return { logs };
  });

  // NOTIFICATION WEBHOOK CHANNELS
  app.get('/api/notifications/channels', { preHandler: requirePermission(db, 'CONFIGURE_DATA_SOURCES') }, async (req) => {
    const { cityId = 'city-delhi' } = req.query as { cityId?: string };
    const rows = db
      .prepare('SELECT * FROM notification_channels WHERE city_id = ? ORDER BY created_at DESC')
      .all(cityId) as Array<Record<string, unknown>>;
    return {
      channels: rows.map((r) => ({
        id: String(r.id),
        cityId: String(r.city_id),
        name: String(r.name),
        channelType: String(r.channel_type),
        endpointUrl: String(r.endpoint_url),
        minSeverity: String(r.min_severity),
        enabled: Boolean(r.enabled),
        lastDispatchedAt: r.last_dispatched_at ? String(r.last_dispatched_at) : null,
        lastStatus: r.last_status ? String(r.last_status) : null,
        createdAt: String(r.created_at),
      })),
    };
  });

  app.post('/api/notifications/channels', { preHandler: requirePermission(db, 'CONFIGURE_DATA_SOURCES') }, async (req, reply) => {
    const parsed = z
      .object({
        cityId: z.string().min(1).default('city-delhi'),
        name: z.string().min(2),
        channelType: z.enum(['WEBHOOK', 'SLACK', 'EMAIL_RELAY']).default('WEBHOOK'),
        endpointUrl: z.string().min(5),
        minSeverity: z.enum(['INFO', 'ATTENTION', 'CRITICAL', 'EMERGENCY']).default('ATTENTION'),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const d = parsed.data;
    const id = `nch-${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO notification_channels (id, city_id, name, channel_type, endpoint_url, min_severity, enabled, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(id, d.cityId, d.name, d.channelType, d.endpointUrl, d.minSeverity, nowIso);

    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'CREATE_NOTIFICATION_CHANNEL', 'NOTIFICATION_CHANNEL', id, `${d.channelType}:${d.name}`);
    return reply.code(201).send({ id, name: d.name, channelType: d.channelType, minSeverity: d.minSeverity });
  });

  app.post('/api/notifications/test', { preHandler: requirePermission(db, 'CONFIGURE_DATA_SOURCES') }, async (req, reply) => {
    const parsed = z
      .object({
        channelId: z.string().min(1),
        message: z.string().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'INVALID_BODY', details: parsed.error.flatten() });

    const ch = db.prepare('SELECT * FROM notification_channels WHERE id = ?').get(parsed.data.channelId) as Record<string, unknown> | undefined;
    if (!ch) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Notification channel not found' });

    const endpoint = String(ch.endpoint_url);
    const nowIso = new Date().toISOString();
    const payload = {
      source: 'KULO_CITY_AIR_INTELLIGENCE',
      event: 'ALERT_DISPATCH_TEST',
      cityId: String(ch.city_id),
      severity: String(ch.min_severity),
      message: parsed.data.message || 'Test alert dispatch from KULO Environmental Command Centre.',
      timestamp: nowIso,
    };

    let statusText = 'DELIVERED_SIMULATED';
    let delivered = true;

    if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(4000),
        });
        statusText = `HTTP_${res.status}`;
        delivered = res.ok;
      } catch (err) {
        statusText = `FAILED: ${(err as Error).message.slice(0, 80)}`;
        delivered = false;
      }
    }

    db.prepare('UPDATE notification_channels SET last_dispatched_at = ?, last_status = ? WHERE id = ?').run(
      nowIso,
      statusText,
      parsed.data.channelId
    );
    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'TEST_NOTIFICATION_CHANNEL', 'NOTIFICATION_CHANNEL', parsed.data.channelId, statusText);
    return { delivered, status: statusText, dispatchedAt: nowIso, payload };
  });

  app.delete('/api/notifications/channels/:channelId', { preHandler: requirePermission(db, 'CONFIGURE_DATA_SOURCES') }, async (req, reply) => {
    const { channelId } = req.params as { channelId: string };
    const existing = db.prepare('SELECT id FROM notification_channels WHERE id = ?').get(channelId);
    if (!existing) return reply.code(404).send({ error: 'NOT_FOUND', message: 'Channel not found' });
    db.prepare('DELETE FROM notification_channels WHERE id = ?').run(channelId);
    const user = resolveRequestUser(db, req);
    recordAudit(db, user, 'DELETE_NOTIFICATION_CHANNEL', 'NOTIFICATION_CHANNEL', channelId, 'Deleted');
    return { deleted: true, id: channelId };
  });
}
