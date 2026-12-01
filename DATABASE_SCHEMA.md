# Database Schema — KULO City Air Intelligence

Two synchronized schema definitions are maintained:
- **Local Development / MVP:** SQLite (`node:sqlite`) defined in `apps/api/src/db/schema.ts`.
- **Production Spatial Database:** PostgreSQL + PostGIS defined in `apps/api/db/schema.postgres.sql`.

## Core Entities
1. `cities` — City metadata, timezone, map center, GeoJSON boundary, supported parameters, freshness thresholds, and `is_demo_city` flag.
2. `wards` — Ward ID, ward number, name, zone label, GeoJSON polygon (PostGIS `MultiPolygon`), centroid, area, and sourced population metadata.
3. `buildings` — Public facilities (`SCHOOL`, `HOSPITAL`, `MUNICIPAL_OFFICE`, `GOVERNMENT_BUILDING`, `LIBRARY`, `COMMUNITY_FACILITY`), coordinates, `is_public_access`, and operating hours.
4. `floors` & `rooms` — Indoor spatial hierarchy (`Building → Floor → Room / Zone`).
5. `sensors` & `sensor_parameters` — Hardware metadata, environment type (`OUTDOOR`/`INDOOR`), instrument class, calibration dates, battery/power, uptime, completeness, and data source reference.
6. `observations` — Time-series readings preserving **both** `raw_value` and `validated_value` (nullable if quarantined), `quality_flag` (`VALID`, `SUSPECT`, `OUT_OF_RANGE`, `SENSOR_FAULT`, `CALIBRATION_DUE`, `DUPLICATE`, `MISSING`, `STALE`, `ESTIMATED`, `SIMULATED`), `quality_reason`, `source`, and `status`.
7. `alerts` — Multi-tier alerts (`INFORMATION`, `ADVISORY`, `ATTENTION`, `HIGH`, `CRITICAL`) with assignment and resolution workflow.
8. `environmental_events` — Aggregated spatial/temporal episodes with evidence, confidence, suggested investigation, and operator notes.
9. `interventions` — Logged mitigation actions with before/after metric tracking.
10. `data_sources`, `threshold_rules`, `users`, `audit_logs`, and `maintenance_logs`.
