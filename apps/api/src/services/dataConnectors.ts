import type { DatabaseSync } from 'node:sqlite';
import type { DataSourceConfig, DataStatus } from '@kulo/shared';

export interface ConnectorEnvConfig {
  demoMode: boolean;
  enableLiveWeather: boolean;
  openAqApiKey?: string;
  cpcbApiKey?: string;
  cpcbEndpoint?: string;
  mqttBrokerUrl?: string;
  kuloIngestApiKey?: string;
}

export function syncDataSourceStatuses(db: DatabaseSync, env: ConnectorEnvConfig): void {
  const update = db.prepare(`
    UPDATE data_sources SET status = ?, is_configured = ?, last_error = ? WHERE id = ?
  `);

  update.run(
    env.demoMode ? 'DEMO' : 'UNAVAILABLE',
    env.demoMode ? 1 : 0,
    env.demoMode ? null : 'DEMO_MODE disabled',
    'src-demo-sim'
  );

  update.run(
    env.enableLiveWeather ? 'LIVE' : 'UNAVAILABLE',
    env.enableLiveWeather ? 1 : 0,
    env.enableLiveWeather ? null : 'ENABLE_LIVE_WEATHER=false',
    'src-open-meteo'
  );

  const hasOpenAq = Boolean(env.openAqApiKey && env.openAqApiKey.trim().length > 0);
  update.run(
    hasOpenAq ? 'LIVE' : 'UNAVAILABLE',
    hasOpenAq ? 1 : 0,
    hasOpenAq ? null : 'OPENAQ_API_KEY not configured in environment.',
    'src-openaq'
  );

  const hasCpcb = Boolean(env.cpcbApiKey && env.cpcbEndpoint);
  update.run(
    hasCpcb ? 'LIVE' : 'UNAVAILABLE',
    hasCpcb ? 1 : 0,
    hasCpcb ? null : 'CPCB_API_KEY / CPCB_API_ENDPOINT not configured.',
    'src-cpcb'
  );

  const hasMqtt = Boolean(env.mqttBrokerUrl && env.mqttBrokerUrl.trim().length > 0);
  update.run(
    hasMqtt ? 'LIVE' : 'UNAVAILABLE',
    hasMqtt ? 1 : 0,
    hasMqtt ? null : 'MQTT_BROKER_URL not configured — awaiting KULO hardware deployment.',
    'src-kulo-mqtt'
  );
}

export function listDataSources(db: DatabaseSync): DataSourceConfig[] {
  const rows = db.prepare('SELECT * FROM data_sources ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    provider: String(r.provider),
    sourceType: r.source_type as DataSourceConfig['sourceType'],
    status: r.status as DataStatus,
    isConfigured: Boolean(r.is_configured),
    requiresKey: Boolean(r.requires_key),
    envVarName: r.env_var_name ? String(r.env_var_name) : null,
    updateFrequencyMinutes: Number(r.update_frequency_minutes),
    rateLimitNote: String(r.rate_limit_note),
    licensingNote: String(r.licensing_note),
    lastSyncAt: r.last_sync_at ? String(r.last_sync_at) : null,
    lastError: r.last_error ? String(r.last_error) : null,
    attribution: String(r.attribution),
  }));
}
