# Demo Mode — KULO City Air Intelligence

## Purpose
Demo Mode enables realistic product demonstration, GIS inspection, and stakeholder walkthroughs prior to physical KULO sensor deployment.

## Guarantees
1. **No Fake Live Claims:** Every page in Demo Mode displays the persistent top banner **`DEMO DATA — NOT LIVE MEASUREMENTS`**.
2. **Illustrative Geography:** The seeded pilot city is explicitly named **Veridian Metro (Demo Pilot)** (`Illustrative Geography`) and is never presented as a real KULO municipal deployment.
3. **Dataset Separation:** Demo observations carry `status = 'SIMULATED'` and `quality_flag = 'SIMULATED'` (or intentional fault flags like `OUT_OF_RANGE` / `SENSOR_FAULT` to demonstrate the QA engine).
4. **Honest External Feeds:** Unconfigured external connectors remain `UNAVAILABLE` even while Demo Mode is active.
5. **Coverage Gap Transparency:** Ward `W-08 (Greenbelt Perimeter)` is intentionally seeded with zero outdoor sensors so evaluators can verify how KULO surfaces monitoring gaps rather than interpolating unmeasured areas.
