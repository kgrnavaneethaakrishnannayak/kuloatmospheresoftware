# KULO City Air Intelligence — Production Deployment & Live Device Onboarding

## 1. Transitioning from Demo Mode to Live Production
1. Copy `.env.example` to `.env` and set a strong `AUTH_SECRET`.
2. Set `ENABLE_LIVE_WEATHER=true` to stream real Open-Meteo 10m wind vectors, boundary-layer height (`BLH`), and CAMS reference points.
3. Set `DEMO_MODE=false` once physical nodes are registered so `DEPLOYED_LIVE` observations replace simulated demo series.

## 2. Provisioning Real Sensors (HTTP & MQTT)
### A. Register a Physical Node
Use **Sensor Operations** (`/app/sensor-operations`) or `POST /api/devices/register`:
```json
{
  "cityId": "city-delhi",
  "wardId": "delhi-mcd-104",
  "nodeId": "KULO-LIVE-104",
  "name": "Patel Nagar Chowk Reference Node",
  "environmentType": "OUTDOOR",
  "deploymentType": "DEPLOYED_LIVE",
  "integrationProtocol": "HTTP_INGEST",
  "lat": 28.651,
  "lng": 77.168
}
```

### B. Stream Telemetry Observations
Send readings via `POST /api/ingest/observations` or test immediately with `POST /api/devices/:sensorId/test-ingest`:
```json
{
  "sensorId": "sen-...",
  "observedAt": "2026-12-01T07:00:00Z",
  "readings": [
    { "parameter": "PM2_5", "value": 84.2, "unit": "µg/m³" },
    { "parameter": "PM10", "value": 162.0, "unit": "µg/m³" },
    { "parameter": "TEMPERATURE", "value": 19.4, "unit": "°C" },
    { "parameter": "HUMIDITY", "value": 64, "unit": "%" }
  ]
}
```

## 3. Alert Dispatch & Webhooks
Configure HTTP/Slack/Email-Relay webhooks in **Configuration → Notifications** (`/app/settings`) or via `POST /api/notifications/channels`, and verify delivery with `POST /api/notifications/test`.

## 4. Docker Production Build & Run
```bash
docker build -t kulo-city-air:latest .
docker run -d --name kulo-api \
  -p 4000:4000 \
  --env-file .env \
  -v kulo_db_data:/app/apps/api/data \
  kulo-city-air:latest
```
Place Nginx or Caddy in front with TLS termination, proxying `/api` and `/ws` to `:4000` and serving `apps/web/dist` (or proxying the container).

## 5. Deploying to Vercel (Frontend + Serverless API)
The repository includes `vercel.json`, `api/index.ts`, and `"engines": { "node": "22.x" }` in `package.json`:
1. Push the repository to GitHub (or deploy directly via Vercel CLI: `npx vercel --prod`).
2. In Vercel Project Settings, set **Root Directory** to `./`, **Build Command** to `npm run build`, and **Output Directory** to `apps/web/dist` (already configured in `vercel.json`).
3. Set Environment Variables in Vercel:
   - `DEMO_MODE=true` (or `false` when using external persistent DB / live nodes)
   - `ENABLE_LIVE_WEATHER=true`
   - `AUTH_SECRET=<random-32-byte-secret>`
4. Note: Vercel serverless functions use `/tmp/kulo.db` automatically (`process.env.VERCEL`) for SQLite and automatically seed all 267 Delhi wards on cold start. For persistent multi-region production writes, point to an external PostgreSQL/Turso database.
