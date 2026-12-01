import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import type { DatabaseSync } from 'node:sqlite';
import { createDatabase } from './db/schema.js';
import { seedDemoDatabase } from './db/seed.js';
import { syncDataSourceStatuses, type ConnectorEnvConfig } from './services/dataConnectors.js';
import { registerCoreRoutes } from './routes/core.js';
import { registerEnvironmentRoutes } from './routes/environment.js';
import { registerOperationRoutes } from './routes/operations.js';
import { registerAtmosphericRoutes } from './routes/atmospheric.js';
import { registerWardIntelligenceRoutes } from './routes/wardIntelligence.js';
import { registerAuthAndUserRoutes } from './routes/authAndUsers.js';

export interface BuildAppOptions {
  dbPath?: string;
  env?: Partial<ConnectorEnvConfig>;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<{ app: FastifyInstance; db: DatabaseSync }> {
  const dbPath =
    options.dbPath ??
    process.env.DATABASE_PATH ??
    (process.env.VERCEL ? '/tmp/kulo.db' : './data/kulo.db');
  const env: ConnectorEnvConfig = {
    demoMode: options.env?.demoMode ?? process.env.DEMO_MODE !== 'false',
    enableLiveWeather: options.env?.enableLiveWeather ?? process.env.ENABLE_LIVE_WEATHER !== 'false',
    openAqApiKey: options.env?.openAqApiKey ?? process.env.OPENAQ_API_KEY,
    cpcbApiKey: options.env?.cpcbApiKey ?? process.env.CPCB_API_KEY,
    cpcbEndpoint: options.env?.cpcbEndpoint ?? process.env.CPCB_API_ENDPOINT,
    mqttBrokerUrl: options.env?.mqttBrokerUrl ?? process.env.MQTT_BROKER_URL,
    kuloIngestApiKey: options.env?.kuloIngestApiKey ?? process.env.KULO_INGEST_API_KEY,
  };

  const db = createDatabase(dbPath);
  if (env.demoMode) {
    seedDemoDatabase(db);
  }
  syncDataSourceStatuses(db, env);

  const app = Fastify({ logger: options.logger ?? false });

  await app.register(cors, { origin: true });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });
  await app.register(websocket);

  registerCoreRoutes(app, db, env);
  registerEnvironmentRoutes(app, db, env);
  registerOperationRoutes(app, db, env);
  registerAtmosphericRoutes(app, db, env);
  registerWardIntelligenceRoutes(app, db, env);
  registerAuthAndUserRoutes(app, db, env);

  // WebSocket live/simulated telemetry stream
  app.get('/ws', { websocket: true }, (socket) => {
    const sendHeartbeat = () => {
      if (socket.readyState !== 1) return;
      socket.send(
        JSON.stringify({
          type: 'TELEMETRY_HEARTBEAT',
          timestamp: new Date().toISOString(),
          dataStatus: env.demoMode ? 'SIMULATED' : 'LIVE',
          note: env.demoMode
            ? 'Simulated demo telemetry heartbeat — values are synthetic and not live hardware measurements.'
            : 'Live telemetry stream active.',
        })
      );
    };

    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 15000);
    socket.on('close', () => clearInterval(timer));
  });

  app.addHook('onClose', async () => {
    db.close();
  });

  return { app, db };
}
