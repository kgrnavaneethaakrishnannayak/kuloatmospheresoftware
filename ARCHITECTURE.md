# Architecture — KULO City Air Intelligence

## Overview
KULO City Air Intelligence is built as a **modular monolith** across three npm workspaces:

1. **`packages/shared` (`@kulo/shared`)**
   - Shared TypeScript domain types (`CityConfig`, `Ward`, `Building`, `Room`, `Sensor`, `Observation`, `Alert`, `EnvironmentalEvent`, `Intervention`, `DataSourceConfig`, `UserAccount`).
   - Central `PARAMETER_CATALOG` with physical bounds, units, averaging intervals, and instrument caveats.
   - Scientific & AQI engine (`computeOutdoorAqi`, `evaluateIndoorConditions`, `evaluateObservationQuality`, `computeFreshness`).
   - RBAC matrix (`hasPermission`, `ROLE_LABELS`) covering all 6 municipal roles.

2. **`apps/api` (`@kulo/api`)**
   - **Framework:** Fastify v5 + TypeScript + Zod input validation + `@fastify/rate-limit` + `@fastify/websocket`.
   - **Database:** Embedded SQLite (`node:sqlite` `DatabaseSync`) for zero-config local execution, paired with an equivalent production PostgreSQL + PostGIS schema (`apps/api/db/schema.postgres.sql`).
   - **Services:**
     - `weatherConnector.ts`: Real Open-Meteo current weather connector with 10-minute cache and `UNAVAILABLE` fallback.
     - `dataConnectors.ts`: Connector status registry driven by environment variables.
     - `analytics.ts`: Transparent ward ranking, Pearson correlation, and OLS trend classifier.
     - `auth.ts`: HMAC-SHA256 session tokens, demo role switching header (`x-kulo-demo-user`), RBAC guard, and audit logging.

3. **`apps/web` (`@kulo/web`)**
   - **Framework:** React 19 + TypeScript + Vite + Tailwind CSS.
   - **State & Data:** TanStack Query (server cache) + Zustand (active city, active role/user, drawer state, WebSocket state).
   - **GIS & Charts:** Leaflet (OpenStreetMap/CartoDB Positron tiles, GeoJSON ward polygons, accessible SVG markers) + Recharts.
