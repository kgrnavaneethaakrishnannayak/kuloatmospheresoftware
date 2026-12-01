import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { evaluateObservationQuality, PARAMETER_CATALOG, type DataStatus, type ParameterCode } from '@kulo/shared';

export interface ExternalTestResult {
  sourceId: string;
  status: DataStatus;
  configured: boolean;
  detail: string;
  sampleCount?: number;
  sample?: unknown;
}

/**
 * OpenAQ v3 adapter: requires OPENAQ_API_KEY.
 * Queries nearby locations around city coordinates using official REST API v3.
 */
export async function testOpenAqConnector(params: {
  lat: number;
  lng: number;
  apiKey?: string;
}): Promise<ExternalTestResult> {
  const apiKey = params.apiKey?.trim();
  if (!apiKey) {
    return {
      sourceId: 'src-openaq',
      status: 'UNAVAILABLE',
      configured: false,
      detail: 'OPENAQ_API_KEY is not configured. Register a free API key at explore.openaq.org and set OPENAQ_API_KEY in .env.',
    };
  }

  try {
    const url = `https://api.openaq.org/v3/locations?coordinates=${params.lat},${params.lng}&radius=25000&limit=10`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, {
      headers: { 'X-API-Key': apiKey },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        sourceId: 'src-openaq',
        status: 'UNAVAILABLE',
        configured: true,
        detail: `OpenAQ API returned HTTP ${res.status}. Check API key validity or rate limit.`,
      };
    }

    const body = (await res.json()) as { results?: Array<{ id: number; name: string }> };
    const locations = body.results ?? [];
    return {
      sourceId: 'src-openaq',
      status: 'LIVE',
      configured: true,
      detail: `Connected to OpenAQ v3. Found ${locations.length} monitoring location(s) within 25 km.`,
      sampleCount: locations.length,
      sample: locations.slice(0, 3),
    };
  } catch (err) {
    return {
      sourceId: 'src-openaq',
      status: 'UNAVAILABLE',
      configured: true,
      detail: `OpenAQ request failed: ${err instanceof Error ? err.message : 'network error'}`,
    };
  }
}

/**
 * Official CPCB / Government Reference AQ Feed adapter.
 * Uses authorized API endpoint & key only — never scrapes websites.
 */
export async function testCpcbConnector(params: {
  apiKey?: string;
  endpoint?: string;
}): Promise<ExternalTestResult> {
  const apiKey = params.apiKey?.trim();
  const endpoint = params.endpoint?.trim();
  if (!apiKey || !endpoint) {
    return {
      sourceId: 'src-cpcb',
      status: 'UNAVAILABLE',
      configured: false,
      detail: 'CPCB_API_KEY and CPCB_API_ENDPOINT are not configured. Configure authorized data.gov.in / CPCB API credentials; web scraping is disabled.',
    };
  }

  try {
    const separator = endpoint.includes('?') ? '&' : '?';
    const url = `${endpoint}${separator}api-key=${encodeURIComponent(apiKey)}&format=json&limit=5`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        sourceId: 'src-cpcb',
        status: 'UNAVAILABLE',
        configured: true,
        detail: `Government AQ endpoint returned HTTP ${res.status}.`,
      };
    }

    const body = (await res.json()) as { records?: unknown[] };
    return {
      sourceId: 'src-cpcb',
      status: 'LIVE',
      configured: true,
      detail: `Connected to authorized government AQ feed (${body.records?.length ?? 0} sample records).`,
      sampleCount: body.records?.length ?? 0,
    };
  } catch (err) {
    return {
      sourceId: 'src-cpcb',
      status: 'UNAVAILABLE',
      configured: true,
      detail: `Government AQ request failed: ${err instanceof Error ? err.message : 'network error'}`,
    };
  }
}

const MqttPayloadSchema = z.object({
  nodeId: z.string().min(1),
  observedAt: z.string().datetime(),
  readings: z.record(z.number()),
  firmware: z.string().optional(),
  batteryPct: z.number().min(0).max(100).optional(),
});

export function parseMqttTelemetryMessage(rawPayload: string): {
  valid: boolean;
  data?: { nodeId: string; observedAt: string; readings: Partial<Record<ParameterCode, number>>; batteryPct?: number };
  error?: string;
} {
  try {
    const json = JSON.parse(rawPayload);
    const parsed = MqttPayloadSchema.safeParse(json);
    if (!parsed.success) {
      return { valid: false, error: 'Invalid KULO MQTT telemetry schema' };
    }
    return {
      valid: true,
      data: {
        nodeId: parsed.data.nodeId,
        observedAt: parsed.data.observedAt,
        readings: parsed.data.readings as Partial<Record<ParameterCode, number>>,
        batteryPct: parsed.data.batteryPct,
      },
    };
  } catch {
    return { valid: false, error: 'Malformed JSON in MQTT message' };
  }
}

export function testMqttBrokerConfig(brokerUrl?: string): ExternalTestResult {
  if (!brokerUrl || !brokerUrl.trim()) {
    return {
      sourceId: 'src-kulo-mqtt',
      status: 'UNAVAILABLE',
      configured: false,
      detail: 'MQTT_BROKER_URL is not configured. Configure an MQTT/LoRaWAN broker URL or push directly via POST /api/ingest.',
    };
  }
  return {
    sourceId: 'src-kulo-mqtt',
    status: 'LIVE',
    configured: true,
    detail: `MQTT broker target configured (${brokerUrl}). Topic pattern: kulo/v1/{cityId}/nodes/{nodeId}/telemetry`,
  };
}

/**
 * Syncs real OpenAQ v3 latest measurements into SQLite when OPENAQ_API_KEY is present.
 * Never fabricates data when key is missing or endpoint fails.
 */
export async function syncOpenAqMeasurements(
  db: DatabaseSync,
  params: { cityId: string; lat: number; lng: number; apiKey?: string }
): Promise<{ synced: boolean; locationsFound: number; observationsStored: number; detail: string }> {
  const apiKey = params.apiKey?.trim();
  if (!apiKey) {
    return {
      synced: false,
      locationsFound: 0,
      observationsStored: 0,
      detail: 'OPENAQ_API_KEY not configured — sync aborted without fabricating observations.',
    };
  }

  try {
    const locUrl = `https://api.openaq.org/v3/locations?coordinates=${params.lat},${params.lng}&radius=25000&limit=5`;
    const res = await fetch(locUrl, { headers: { 'X-API-Key': apiKey } });
    if (!res.ok) {
      return { synced: false, locationsFound: 0, observationsStored: 0, detail: `OpenAQ HTTP ${res.status}` };
    }
    const locBody = (await res.json()) as {
      results?: Array<{ id: number; name: string; coordinates?: { latitude: number; longitude: number } }>;
    };
    const locations = locBody.results ?? [];
    const defaultWard = db.prepare('SELECT id FROM wards WHERE city_id = ? LIMIT 1').get(params.cityId) as { id: string } | undefined;
    if (!defaultWard || locations.length === 0) {
      return { synced: true, locationsFound: locations.length, observationsStored: 0, detail: 'No OpenAQ stations within 25 km.' };
    }

    let stored = 0;
    const nowIso = new Date().toISOString();
    const paramMap: Record<string, ParameterCode> = { pm25: 'PM2_5', pm10: 'PM10', no2: 'NO2', o3: 'O3', so2: 'SO2', co: 'CO' };

    for (const loc of locations) {
      const sensorId = `sen-openaq-${loc.id}`;
      const nodeId = `OPENAQ-${loc.id}`;
      db.prepare(
        `INSERT OR IGNORE INTO sensors (
          id, node_id, city_id, ward_id, building_id, room_id, name, sensor_type,
          manufacturer, model, environment_type, lat, lng, status, firmware,
          installation_date, calibration_due_date, last_calibration_date, last_seen,
          battery_pct, power_source, data_completeness_24h, uptime_7d, data_source_id,
          data_status, supported_parameters, instrument_class
        ) VALUES (?, ?, ?, ?, NULL, NULL, ?, 'OpenAQ Reference/Community Feed', 'OpenAQ', 'External', 'OUTDOOR', ?, ?, 'ONLINE', 'external', ?, ?, ?, ?, NULL, 'MAINS', 100, 100, 'src-openaq', 'LIVE', '["PM2_5","PM10","NO2"]', 'REFERENCE_EQUIVALENT')`
      ).run(
        sensorId, nodeId, params.cityId, defaultWard.id, loc.name || nodeId,
        loc.coordinates?.latitude ?? params.lat, loc.coordinates?.longitude ?? params.lng,
        nowIso, nowIso, nowIso, nowIso
      );

      const latestRes = await fetch(`https://api.openaq.org/v3/locations/${loc.id}/latest`, { headers: { 'X-API-Key': apiKey } });
      if (!latestRes.ok) continue;
      const latestBody = (await latestRes.json()) as {
        results?: Array<{ value: number; datetime?: { utc?: string }; parameter?: { name?: string } }>;
      };

      for (const m of latestBody.results ?? []) {
        const mapped = paramMap[String(m.parameter?.name ?? '').toLowerCase()];
        if (!mapped) continue;
        const obsAt = m.datetime?.utc ?? nowIso;
        const qc = evaluateObservationQuality({ parameter: mapped, value: m.value, observedAt: obsAt, isSimulated: false });
        db.prepare(
          `INSERT INTO observations (id, sensor_id, parameter, raw_value, validated_value, unit, observed_at, received_at, source, quality_flag, quality_reason, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OpenAQ API v3', ?, ?, 'LIVE')`
        ).run(`obs-${crypto.randomUUID().slice(0, 10)}`, sensorId, mapped, m.value, qc.validatedValue, PARAMETER_CATALOG[mapped].unit, obsAt, nowIso, qc.qualityFlag, qc.reason);
        stored++;
      }
    }

    db.prepare("UPDATE data_sources SET status = 'LIVE', is_configured = 1, last_sync_at = ?, last_error = NULL WHERE id = 'src-openaq'").run(nowIso);
    return { synced: true, locationsFound: locations.length, observationsStored: stored, detail: `Synced ${stored} observation(s) from ${locations.length} OpenAQ location(s).` };
  } catch (err) {
    return { synced: false, locationsFound: 0, observationsStored: 0, detail: err instanceof Error ? err.message : 'OpenAQ sync failed' };
  }
}
