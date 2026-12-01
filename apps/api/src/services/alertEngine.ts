import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { AlertSeverity, DataStatus, EnvironmentType, ParameterCode } from '@kulo/shared';

export interface ThresholdEvaluationResult {
  triggered: boolean;
  severity: AlertSeverity | null;
  alertId: string | null;
  ruleDescription: string | null;
}

/**
 * Evaluates a validated observation against configured parameter-specific,
 * environment-specific, averaging-period-aware threshold rules.
 */
export function evaluateObservationThresholds(
  db: DatabaseSync,
  input: {
    cityId: string;
    sensorId: string;
    sensorName: string;
    wardId: string;
    buildingId: string | null;
    environmentType: EnvironmentType;
    parameter: ParameterCode;
    validatedValue: number | null;
    unit: string;
    observedAt: string;
    dataStatus: DataStatus;
  }
): ThresholdEvaluationResult {
  if (input.validatedValue === null) {
    return { triggered: false, severity: null, alertId: null, ruleDescription: null };
  }

  const rule = db
    .prepare('SELECT * FROM threshold_rules WHERE parameter = ? AND environment_type = ? AND enabled = 1 LIMIT 1')
    .get(input.parameter, input.environmentType) as Record<string, unknown> | undefined;

  if (!rule) {
    return { triggered: false, severity: null, alertId: null, ruleDescription: null };
  }

  const avgMinutes = Number(rule.averaging_minutes);
  const sinceIso = new Date(Date.parse(input.observedAt) - avgMinutes * 60000).toISOString();
  const avgRow = db
    .prepare(
      `SELECT AVG(validated_value) as avgVal, COUNT(validated_value) as cnt
       FROM observations
       WHERE sensor_id = ? AND parameter = ? AND validated_value IS NOT NULL AND observed_at >= ? AND observed_at <= ?`
    )
    .get(input.sensorId, input.parameter, sinceIso, input.observedAt) as { avgVal: number | null; cnt: number };

  const metricVal = avgRow.cnt > 0 && avgRow.avgVal !== null ? Number(avgRow.avgVal.toFixed(1)) : input.validatedValue;

  const critical = Number(rule.critical_value);
  const high = Number(rule.high_value);
  const attention = Number(rule.attention_value);
  const advisory = Number(rule.advisory_value);

  let severity: AlertSeverity | null = null;
  let thresholdBreached: number | null = null;

  if (metricVal >= critical) {
    severity = 'CRITICAL';
    thresholdBreached = critical;
  } else if (metricVal >= high) {
    severity = 'HIGH';
    thresholdBreached = high;
  } else if (metricVal >= attention) {
    severity = 'ATTENTION';
    thresholdBreached = attention;
  } else if (metricVal >= advisory) {
    severity = 'ADVISORY';
    thresholdBreached = advisory;
  }

  if (!severity || thresholdBreached === null) {
    return { triggered: false, severity: null, alertId: null, ruleDescription: null };
  }

  const scope = input.buildingId ? 'BUILDING' : 'WARD';
  const entityId = input.buildingId ?? input.wardId;
  const ruleDesc = `${input.environmentType} ${input.parameter} (${avgMinutes}m avg) = ${metricVal} ${input.unit} >= ${thresholdBreached} ${input.unit} (${String(rule.guidance_source)})`;

  // Deduplicate open alert for same entity + parameter
  const existing = db
    .prepare("SELECT id FROM alerts WHERE entity_id = ? AND parameter = ? AND status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS') LIMIT 1")
    .get(entityId, input.parameter) as { id: string } | undefined;

  if (existing) {
    db.prepare('UPDATE alerts SET current_value = ?, severity = ?, trigger_rule = ? WHERE id = ?').run(
      metricVal,
      severity,
      ruleDesc,
      existing.id
    );
    return { triggered: true, severity, alertId: existing.id, ruleDescription: ruleDesc };
  }

  const alertId = `alt-${crypto.randomUUID().slice(0, 8)}`;
  db.prepare(
    `INSERT INTO alerts (
      id, city_id, scope, entity_id, entity_name, environment_type, parameter,
      severity, trigger_rule, current_value, unit, threshold_value, start_time,
      end_time, status, assigned_user, resolution_notes, data_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'OPEN', NULL, NULL, ?)`
  ).run(
    alertId,
    input.cityId,
    scope,
    entityId,
    input.sensorName,
    input.environmentType,
    input.parameter,
    severity,
    ruleDesc,
    metricVal,
    input.unit,
    thresholdBreached,
    input.observedAt,
    input.dataStatus
  );

  return { triggered: true, severity, alertId, ruleDescription: ruleDesc };
}

/**
 * Evaluates network connectivity and sustained parameter episodes across a city,
 * creating or updating alerts and rule-based EnvironmentalEvents.
 */
export function runCityAlertEvaluation(db: DatabaseSync, cityId: string): {
  evaluatedSensors: number;
  alertsCreatedOrUpdated: number;
  eventsCreatedOrUpdated: number;
} {
  const sensors = db.prepare('SELECT * FROM sensors WHERE city_id = ?').all(cityId) as Array<Record<string, unknown>>;
  const city = db.prepare('SELECT is_demo_city FROM cities WHERE id = ?').get(cityId) as { is_demo_city: number } | undefined;
  const dataStatus = city?.is_demo_city ? 'DEMO' : 'LIVE';
  let alertsTouched = 0;
  let eventsTouched = 0;

  for (const s of sensors) {
    if (s.status === 'OFFLINE') {
      const existing = db
        .prepare("SELECT id FROM alerts WHERE entity_id = ? AND parameter = 'CONNECTIVITY' AND status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS') LIMIT 1")
        .get(String(s.id)) as { id: string } | undefined;
      if (!existing) {
        db.prepare(
          `INSERT INTO alerts (
            id, city_id, scope, entity_id, entity_name, environment_type, parameter,
            severity, trigger_rule, current_value, unit, threshold_value, start_time,
            end_time, status, assigned_user, resolution_notes, data_status
          ) VALUES (?, ?, 'SENSOR', ?, ?, 'NETWORK', 'CONNECTIVITY', 'HIGH', ?, ?, '%', 15, ?, NULL, 'OPEN', NULL, NULL, 'STALE')`
        ).run(
          `alt-${crypto.randomUUID().slice(0, 8)}`,
          cityId,
          String(s.id),
          `${String(s.name)} (${String(s.node_id)})`,
          'Automated network check: sensor offline beyond grace period',
          s.battery_pct !== null ? Number(s.battery_pct) : null,
          new Date().toISOString()
        );
        alertsTouched++;
      }
    }
  }

  // Rule-based Event Detection: Sustained 3h Ward PM2.5 >= 45 µg/m³
  const since3h = new Date(Date.now() - 3 * 3600000).toISOString();
  const elevatedWards = db
    .prepare(
      `SELECT w.id as wardId, w.ward_number, w.name as wardName, AVG(o.validated_value) as avgPm25, COUNT(DISTINCT s.id) as sensorCount
       FROM observations o
       JOIN sensors s ON o.sensor_id = s.id
       JOIN wards w ON s.ward_id = w.id
       WHERE s.city_id = ? AND s.environment_type = 'OUTDOOR' AND o.parameter = 'PM2_5'
         AND o.validated_value IS NOT NULL AND o.observed_at >= ?
       GROUP BY w.id
       HAVING avgPm25 >= 45`
    )
    .all(cityId, since3h) as Array<{ wardId: string; ward_number: string; wardName: string; avgPm25: number; sensorCount: number }>;

  for (const ew of elevatedWards) {
    const existingEvt = db
      .prepare("SELECT id FROM environmental_events WHERE city_id = ? AND ward_id = ? AND event_type = 'SUSTAINED_ELEVATED_PM25' AND status IN ('ACTIVE','MONITORING') LIMIT 1")
      .get(cityId, ew.wardId) as { id: string } | undefined;

    if (!existingEvt) {
      db.prepare(
        `INSERT INTO environmental_events (
          id, city_id, event_type, title, spatial_scope, ward_id, building_id,
          started_at, ended_at, status, severity, summary, evidence, confidence,
          suggested_investigation, related_sensor_ids, operator_notes, resolution, data_status
        ) VALUES (?, ?, 'SUSTAINED_ELEVATED_PM25', ?, ?, ?, NULL, ?, NULL, 'ACTIVE', 'HIGH', ?, ?, 'HIGH', ?, '[]', '', NULL, ?)`
      ).run(
        `evt-${crypto.randomUUID().slice(0, 8)}`,
        cityId,
        `Sustained Elevated PM2.5 — ${ew.ward_number} ${ew.wardName}`,
        `${ew.ward_number} ${ew.wardName}`,
        ew.wardId,
        new Date().toISOString(),
        `3-hour ward outdoor mean PM2.5 reached ${ew.avgPm25.toFixed(1)} µg/m³ across ${ew.sensorCount} station(s).`,
        `Automated 3h rolling aggregation >= 45 µg/m³. No emission source assumed without field verification.`,
        'Inspect local traffic/dust corridors and confirm station calibration status.',
        dataStatus
      );
      eventsTouched++;
    }
  }

  return { evaluatedSensors: sensors.length, alertsCreatedOrUpdated: alertsTouched, eventsCreatedOrUpdated: eventsTouched };
}
