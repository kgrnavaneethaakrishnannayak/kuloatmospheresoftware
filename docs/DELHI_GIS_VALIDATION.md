# Delhi GIS Validation Report

**Generated:** 2026-11-30T05:18:10Z  
**Target Geography:** National Capital Territory (NCT) of Delhi — 2022 MCD 250-Ward Delimitation + Distinct NDMC & Delhi Cantonment Jurisdictions

## 1. Sources & Licensing

| Layer | Source | URL | Retrieval Date | License / Usage Note |
|---|---|---|---|---|
| **MCD 250 Wards (2022 Delimitation)** | Municipal Corporation of Delhi Official GIS WebMap (`ward_3.js`) | `https://webmap.mcd.gov.in/data/ward_3.js` | 2026-11-30 | Official public municipal GIS portal of MCD (`info.mcd.gov.in` / `webmap.mcd.gov.in`). |
| **MCD 12 Administrative Zones** | Municipal Corporation of Delhi Official GIS WebMap (`zone_4.js`) | `https://webmap.mcd.gov.in/data/zone_4.js` | 2026-11-30 | Official public municipal GIS portal of MCD. |
| **SEC 2022 Delimitation Reference** | State Election Commission, NCT of Delhi (`wardwise_population_summary.pdf` & `delimitation-order-2022`) | `https://sec.delhi.gov.in/sec/delimitation-order-2022` | 2026-11-30 | Official Government of NCT of Delhi delimitation reference order (October 2022). |
| **NDMC Wards (9) & Delhi Cantonment Charges (8)** | DataMeet Community Municipal Spatial Data (`Delhi_Wards.geojson`) | `https://github.com/datameet/Municipal_Spatial_Data/blob/master/Delhi/Delhi_Wards.geojson` | 2026-11-30 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (DataMeet India community). Extracted strictly for NDMC & Delhi Cantonment because MCD's layer covers only MCD wards; DataMeet's legacy MCD features (272 pre-2022 wards) were **excluded**. |
| **NCT Delhi Outer Boundary** | DataMeet Community Municipal Spatial Data (`Delhi_Boundary.geojson`) | `https://github.com/datameet/Municipal_Spatial_Data/blob/master/Delhi/Delhi_Boundary.geojson` | 2026-11-30 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (DataMeet India community). |

## 2. Validation Summary

- **CRS:** WGS 84 (`EPSG:4326` / `urn:ogc:def:crs:OGC:1.3:CRS84`)
- **Bounding Box (All Jurisdictions):** `[76.83881, 28.40428, 77.34745, 28.88335]` (`[minLng, minLat, maxLng, maxLat]`)
- **MCD Feature Count:** **250** (expected: **250** for 2022 Delimitation — **PASS**)
- **MCD Ward Number Sequence (1–250):** Missing IDs: `[]` (0 missing), Duplicate IDs: `[]` (0 duplicates)
- **MCD Missing Ward Names:** 0
- **MCD Duplicate Ward Names:** None
- **MCD Invalid Geometries Detected / Repaired (`buffer(0)`):** 0 invalid detected / 0 repaired (0 remaining invalid)
- **MCD Simplification (Topology-Preserving):** 160,142 vertices -> 34,284 vertices (1408.8 KB)
- **NDMC Features:** **9** (`NDMC-01` .. `NDMC-09`, 43.57 sq km)
- **Delhi Cantonment Features:** **8** (`DCB-01` .. `DCB-08`, 47.87 sq km)
- **Total Operational Spatial Units:** **267** (250 MCD + 9 NDMC + 8 Delhi Cantonment; NDMC & Cantonment kept distinct via `jurisdiction` field)
- **Geometry Types (Processed):** {'Polygon': 247, 'MultiPolygon': 20}
- **Coverage Notes:** MCD 250 wards cover 1393.11 sq km; NDMC covers 43.57 sq km; Delhi Cantonment Board covers 47.87 sq km. DataMeet's 272 pre-2022 MCD polygons were explicitly rejected in favor of MCD's official 250-ward 2022 geometry.

## 3. MCD Zone Distribution (Spatial Intersection Assignment)

| MCD Zone | Wards Assigned |
|---|---:|
| Central Zone | 25 |
| City S.P. Zone | 12 |
| Civil Line Zone | 15 |
| Karol Bagh Zone | 13 |
| Keshavpuram Zone | 15 |
| Najafgarh Zone | 22 |
| Narela Zone | 16 |
| Rohini Zone | 23 |
| Shahdara North Zone | 35 |
| Shahdara South Zone | 26 |
| South Zone | 23 |
| West Zone | 25 |

## 4. Processing Steps

1. Preserved untouched raw downloads under `data/sources/delhi_wards/original/`.
2. Parsed `json_ward_3` and `json_zone_4` from MCD's official GIS portal (`webmap.mcd.gov.in`).
3. Validated all polygon rings with Shapely (`is_valid`); repaired any self-intersections with zero-width `buffer(0)`.
4. Assigned each of the 250 MCD wards to its official MCD Zone (`zone_4.js`) by maximum polygon intersection area.
5. Computed geodesic areas (`pyproj.Geod(ellps="WGS84")`) and interior `representative_point()` centroids.
6. Extracted only `NDMC_*` (9) and `CANT_*` (8) features from DataMeet's `Delhi_Wards.geojson` so NDMC and Delhi Cantonment are rendered and queried as separate municipal jurisdictions rather than falsely merged into MCD wards.
7. Applied topology-preserving simplification (`preserve_topology=True`) and 5-decimal coordinate rounding for fast browser rendering (`delhi_all_jurisdictions_wards.geojson` is 1443.8 KB).
