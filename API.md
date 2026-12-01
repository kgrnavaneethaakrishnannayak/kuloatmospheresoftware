# API Reference — KULO City Air Intelligence

Base URL: `http://localhost:4000/api`  
OpenAPI JSON specification: `GET /api/docs/openapi.json`

## Authentication & Role Context
- `POST /api/auth/login` — Body `{ "userId": "usr-admin" }` returns signed session token + permissions.
- `GET /api/auth/me` — Current resolved user and permission list.
- `GET /api/auth/users` — Demo role accounts for evaluation.
- Requests may pass `Authorization: Bearer <token>` or `x-kulo-demo-user: <userId>`.

## Core Endpoints
- `GET /api/health` — Service health, database status, and counts.
- `GET /api/cities` — Configured cities.
- `GET /api/cities/:cityId/overview?hours=24` — Command center payload (outdoor AQI, indoor summary, weather, timeline, ward rankings, indoor watchlist, recent events).
- `GET /api/wards?cityId=...` — Ward polygons and attention rankings.
- `GET /api/wards/:wardId?hours=24` — Ward detail, parameter comparisons vs city average, sensors, buildings, alerts.
- `GET /api/buildings?cityId=...&facilityType=...&wardId=...&search=...` — Public building directory (filtered by RBAC for `PUBLIC_USER` / `BUILDING_ADMIN`).
- `GET /api/buildings/:buildingId` — Floor, room, sensor, and 24h indoor trend detail.
- `GET /api/sensors?cityId=...&status=...&environmentType=...&parameter=...` — Sensor inventory.
- `GET /api/sensors/:sensorId?hours=48` — Device metadata, calibration, maintenance history, QA flag breakdown, raw vs validated observations.
- `POST /api/sensors/:sensorId/maintenance` — Log calibration, cleaning, battery replacement, firmware update, or inspection events.
- `GET /api/observations?sensorId=...&parameter=...&limit=200` — Observation query.
- `POST /api/ingest` — KULO HTTP sensor ingestion endpoint; validates incoming readings with `evaluateObservationQuality` and retains raw + validated values.
- `GET /api/alerts` / `PATCH /api/alerts/:alertId` / `POST /api/alerts/evaluate` — Alert queue, automated threshold/network evaluation, and resolution workflow.
- `GET /api/notifications` — In-app notification queue and external notification channel status (`IN_APP`, `EMAIL`, `SMS`, `WHATSAPP`, `WEBHOOK`).
- `GET /api/events` / `PATCH /api/events/:eventId` — Environmental event investigation and operator notes.
- `GET /api/interventions` / `POST /api/interventions` / `PATCH /api/interventions/:interventionId` — Intervention logging, status transitions, and post-intervention tracking.
- `GET /api/analytics/timeseries` — Multi-entity time-series comparison (supports `hours` or custom `from`/`to` ISO timestamps) + OLS trend classification.
- `GET /api/analytics/correlation` — Pairwise Pearson correlation with non-causation disclaimer.
- `GET /api/analytics/heatmap` — Hour-of-day × Ward matrix.
- `GET /api/analytics/export` — CSV or JSON export (`format=csv|json`, custom `from`/`to`) with timestamps, raw/validated values, units, source, and quality flags.
- `GET /api/reports/:reportType?entityId=...&format=json|csv` — City, Ward, Building, or Sensor operational report.
- `GET /api/data-sources` / `POST /api/data-sources/:sourceId/test` / `POST /api/data-sources/src-openaq/sync` — Connector status, live connectivity check, and OpenAQ station/measurement sync.
- `GET /api/thresholds` / `PATCH /api/thresholds/:id` — Parameter alert thresholds.
- `POST /api/onboarding/city` / `POST /api/onboarding/import-wards` / `POST /api/onboarding/wards` / `POST /api/onboarding/buildings` / `POST /api/onboarding/sensors` — 10-step City onboarding and GeoJSON ward import.
- `GET /api/search?q=...` — Global search across wards, buildings, sensors, and events.
- `WS /ws` — WebSocket telemetry heartbeat explicitly labeled `SIMULATED` in demo mode or `LIVE` in production.
