# Environment Variables

See `.env.example` for defaults.

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4000` | Backend API HTTP port |
| `HOST` | `0.0.0.0` | Backend bind address |
| `AUTH_SECRET` | dev fallback | HMAC secret for signing session tokens (set strong secret in production) |
| `DATABASE_PATH` | `./data/kulo.db` | SQLite file path for local/MVP persistence |
| `POSTGRES_URL` | — | PostgreSQL/PostGIS connection string for production target |
| `DEMO_MODE` | `true` | Seeds illustrative demo city and enables `DEMO` labeling |
| `ENABLE_LIVE_WEATHER` | `true` | Enables live Open-Meteo weather queries |
| `OPEN_METEO_BASE_URL` | `https://api.open-meteo.com/v1/forecast` | Open-Meteo endpoint |
| `OPENAQ_API_KEY` | empty | Optional OpenAQ v3 API key (`UNAVAILABLE` when empty) |
| `CPCB_API_KEY` | empty | Optional official regulatory feed key (`UNAVAILABLE` when empty) |
| `CPCB_API_ENDPOINT` | empty | Optional official regulatory endpoint |
| `MQTT_BROKER_URL` | empty | Optional MQTT broker URL for KULO hardware fleet |
| `KULO_INGEST_API_KEY` | empty | Optional shared key (`x-kulo-ingest-key`) for `POST /api/ingest` |
| `VITE_API_BASE_URL` | `/api` | Frontend API base URL |
| `VITE_WS_URL` | auto | Frontend WebSocket URL |
| `VITE_MAP_TILE_URL` | CartoDB Positron | Configurable OSM-compatible raster tile URL |
| `VITE_MAP_ATTRIBUTION` | OSM / CARTO | Map tile attribution text |
