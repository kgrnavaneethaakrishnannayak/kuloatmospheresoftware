import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildApp } from '../apps/api/dist/app.js';

let appPromise: ReturnType<typeof buildApp> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!appPromise) {
    appPromise = buildApp({ logger: false });
  }
  const { app } = await appPromise;
  await app.ready();
  app.server.emit('request', req, res);
}
