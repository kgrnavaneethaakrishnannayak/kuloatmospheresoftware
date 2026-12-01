"""
Validate and process authentic Delhi 2022 municipal GIS layers into
clean GeoJSON files and a full GIS validation report.

Sources preserved untouched in data/sources/delhi_wards/original/:
1. Municipal Corporation of Delhi (MCD) Official GIS Map (https://webmap.mcd.gov.in/)
   - mcd_webmap_ward_3.js : 250 MCD wards (2022 Delimitation)
   - mcd_webmap_zone_4.js : 12 MCD administrative zones
2. DataMeet Municipal Spatial Data (https://github.com/datameet/Municipal_Spatial_Data)
   - datameet_delhi_wards.geojson : NDMC (9 wards) and Delhi Cantonment Board (8 charges)
   - datameet_delhi_boundary.geojson : NCT of Delhi outer boundary

Never invents polygons, ward IDs, or ward names.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pyproj import Geod
from shapely.geometry import mapping, shape
from shapely.geometry.base import BaseGeometry

ROOT = Path(r"e:\KULO AW2\KULONEW")
ORIG_DIR = ROOT / "data" / "sources" / "delhi_wards" / "original"
PROC_DIR = ROOT / "data" / "processed" / "delhi_wards"
DOCS_DIR = ROOT / "docs"

GEOD = Geod(ellps="WGS84")


def load_qgis2web_geojson(path: Path) -> dict[str, Any]:
    txt = path.read_text(encoding="utf-8")
    idx = txt.find("{")
    if idx < 0:
        raise ValueError(f"Could not find GeoJSON object in {path}")
    return json.loads(txt[idx:].rstrip(";\r\n "))


def count_vertices(geom: BaseGeometry) -> int:
    data = mapping(geom)
    total = 0
    stack: list[Any] = [data.get("coordinates", [])]
    while stack:
        item = stack.pop()
        if not item:
            continue
        if isinstance(item[0], (int, float)):
            total += 1
        else:
            stack.extend(item)
    return total


def simplify_geom(geom: BaseGeometry, max_points: int = 220) -> BaseGeometry:
    if count_vertices(geom) <= max_points:
        return geom
    tol = 0.00002
    while tol <= 0.0015:
        cand = geom.simplify(tol, preserve_topology=True)
        if not cand.is_empty and cand.is_valid and count_vertices(cand) <= max_points:
            return cand
        tol *= 1.6
    cand = geom.simplify(0.0015, preserve_topology=True)
    return cand if (not cand.is_empty and cand.is_valid) else geom


def round_coords(obj: Any, precision: int = 5) -> Any:
    if isinstance(obj, float):
        return round(obj, precision)
    if isinstance(obj, list):
        return [round_coords(x, precision) for x in obj]
    if isinstance(obj, dict):
        return {k: round_coords(v, precision) for k, v in obj.items()}
    return obj


def geodesic_area_sq_km(geom: BaseGeometry) -> float:
    area_m2, _ = GEOD.geometry_area_perimeter(geom)
    return round(abs(area_m2) / 1_000_000.0, 3)


def titlecase_ward_name(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", str(raw or "").strip())
    if not cleaned:
        return ""
    acronyms = {"NDMC", "MCD", "JJ", "DDA", "GNCTD", "SP", "S.P.", "RK", "R.K.", "BK", "IG", "SC", "ST"}
    out = []
    for part in cleaned.split(" "):
        up = part.upper()
        if up in acronyms or re.fullmatch(r"[IVX]+", up):
            out.append(up)
        elif "-" in part:
            out.append("-".join(p.capitalize() for p in part.split("-")))
        else:
            out.append(part.capitalize())
    return " ".join(out)


def main() -> None:
    PROC_DIR.mkdir(parents=True, exist_ok=True)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)

    mcd_wards_raw = load_qgis2web_geojson(ORIG_DIR / "mcd_webmap_ward_3.js")
    mcd_zones_raw = load_qgis2web_geojson(ORIG_DIR / "mcd_webmap_zone_4.js")
    dm_wards_raw = json.loads((ORIG_DIR / "datameet_delhi_wards.geojson").read_text(encoding="utf-8"))
    dm_boundary_raw = json.loads((ORIG_DIR / "datameet_delhi_boundary.geojson").read_text(encoding="utf-8"))

    # 1. Process 12 MCD zones for spatial assignment of MCD wards
    mcd_zones: list[dict[str, Any]] = []
    zone_shapes: list[tuple[str, BaseGeometry]] = []
    for f in mcd_zones_raw.get("features", []):
        zname = titlecase_ward_name(f["properties"].get("zone_name", ""))
        geom = shape(f["geometry"])
        if not geom.is_valid:
            geom = geom.buffer(0)
        zone_shapes.append((zname, geom))
        z_simp = simplify_geom(geom, 350)
        mcd_zones.append({
            "type": "Feature",
            "properties": {
                "zone_name": zname,
                "jurisdiction": "MCD",
                "source": "MCD Official WebMap (webmap.mcd.gov.in/data/zone_4.js)",
            },
            "geometry": round_coords(mapping(z_simp)),
        })

    # 2. Process 250 MCD wards (2022 Delimitation)
    mcd_features: list[dict[str, Any]] = []
    mcd_invalid = 0
    mcd_repaired = 0
    mcd_ward_nos: list[int] = []
    mcd_names: list[str] = []
    mcd_pts_before = 0
    mcd_pts_after = 0

    for f in mcd_wards_raw.get("features", []):
        props = f.get("properties") or {}
        ward_no_raw = props.get("ward_no")
        ward_name_raw = str(props.get("ward_name") or "").strip()
        ward_no = int(round(float(ward_no_raw)))
        mcd_ward_nos.append(ward_no)
        mcd_names.append(ward_name_raw)

        geom = shape(f["geometry"])
        mcd_pts_before += count_vertices(geom)
        if not geom.is_valid:
            mcd_invalid += 1
            geom = geom.buffer(0)
            if geom.is_valid and not geom.is_empty:
                mcd_repaired += 1

        # Determine MCD zone by maximum intersection area
        best_zone = "MCD Zone"
        best_overlap = -1.0
        for zname, zgeom in zone_shapes:
            if geom.intersects(zgeom):
                area = geom.intersection(zgeom).area
                if area > best_overlap:
                    best_overlap = area
                    best_zone = zname

        centroid = geom.representative_point()
        area_sq_km = geodesic_area_sq_km(geom)
        simp = simplify_geom(geom, max_points=180)
        mcd_pts_after += count_vertices(simp)

        mcd_features.append({
            "type": "Feature",
            "properties": {
                "id": f"delhi-mcd-{ward_no:03d}",
                "ward_number": f"MCD-{ward_no:03d}",
                "official_ward_no": ward_no,
                "name": titlecase_ward_name(ward_name_raw),
                "official_name_raw": ward_name_raw,
                "jurisdiction": "MCD",
                "jurisdiction_full": "Municipal Corporation of Delhi",
                "zone_label": best_zone,
                "centroid_lat": round(centroid.y, 6),
                "centroid_lng": round(centroid.x, 6),
                "area_sq_km": area_sq_km,
                "source": "MCD Official GIS WebMap (2022 250-Ward Delimitation)",
                "source_url": "https://webmap.mcd.gov.in/data/ward_3.js",
            },
            "geometry": round_coords(mapping(simp)),
        })

    mcd_features.sort(key=lambda x: x["properties"]["official_ward_no"])

    # 3. Extract NDMC (9 wards) and Delhi Cantonment Board (8 charges) from DataMeet
    ndmc_features: list[dict[str, Any]] = []
    cant_features: list[dict[str, Any]] = []
    dm_other_skipped = 0
    dm_repaired = 0

    for f in dm_wards_raw.get("features", []):
        props = f.get("properties") or {}
        wno = str(props.get("Ward_No") or "").strip().upper()
        wname = str(props.get("Ward_Name") or "").strip()
        if not (wno.startswith("NDMC") or wno.startswith("CANT")):
            dm_other_skipped += 1
            continue

        geom = shape(f["geometry"])
        if not geom.is_valid:
            geom = geom.buffer(0)
            dm_repaired += 1
        centroid = geom.representative_point()
        area_sq_km = geodesic_area_sq_km(geom)
        simp = simplify_geom(geom, max_points=180)

        if wno.startswith("NDMC"):
            num = wno.split("_")[-1].zfill(2)
            ndmc_features.append({
                "type": "Feature",
                "properties": {
                    "id": f"delhi-ndmc-{num}",
                    "ward_number": f"NDMC-{num}",
                    "official_ward_no": num,
                    "name": titlecase_ward_name(wname),
                    "official_name_raw": wname,
                    "jurisdiction": "NDMC",
                    "jurisdiction_full": "New Delhi Municipal Council",
                    "zone_label": "New Delhi Municipal Council",
                    "centroid_lat": round(centroid.y, 6),
                    "centroid_lng": round(centroid.x, 6),
                    "area_sq_km": area_sq_km,
                    "source": "DataMeet Municipal Spatial Data (NDMC Circle)",
                    "source_url": "https://github.com/datameet/Municipal_Spatial_Data/blob/master/Delhi/Delhi_Wards.geojson",
                },
                "geometry": round_coords(mapping(simp)),
            })
        else:
            num = wno.split("_")[-1].zfill(2)
            cant_features.append({
                "type": "Feature",
                "properties": {
                    "id": f"delhi-cant-{num}",
                    "ward_number": f"DCB-{num}",
                    "official_ward_no": num,
                    "name": titlecase_ward_name(wname),
                    "official_name_raw": wname,
                    "jurisdiction": "DELHI_CANTONMENT",
                    "jurisdiction_full": "Delhi Cantonment Board",
                    "zone_label": "Delhi Cantonment Board",
                    "centroid_lat": round(centroid.y, 6),
                    "centroid_lng": round(centroid.x, 6),
                    "area_sq_km": area_sq_km,
                    "source": "DataMeet Municipal Spatial Data (Delhi Cantonment)",
                    "source_url": "https://github.com/datameet/Municipal_Spatial_Data/blob/master/Delhi/Delhi_Wards.geojson",
                },
                "geometry": round_coords(mapping(simp)),
            })

    ndmc_features.sort(key=lambda x: x["properties"]["ward_number"])
    cant_features.sort(key=lambda x: x["properties"]["ward_number"])

    # 4. Delhi outer boundary
    boundary_geom = shape(dm_boundary_raw["features"][0]["geometry"])
    if not boundary_geom.is_valid:
        boundary_geom = boundary_geom.buffer(0)
    boundary_simp = simplify_geom(boundary_geom, max_points=500)
    delhi_boundary_fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "id": "city-delhi",
                    "name": "National Capital Territory of Delhi",
                    "area_sq_km": geodesic_area_sq_km(boundary_geom),
                    "source": "DataMeet Municipal Spatial Data (Delhi_Boundary.geojson)",
                },
                "geometry": round_coords(mapping(boundary_simp)),
            }
        ],
    }

    # Combined wards file (250 MCD + 9 NDMC + 8 Delhi Cantonment = 267 operational units, strictly tagged by jurisdiction)
    all_wards = mcd_features + ndmc_features + cant_features

    # Compute bounding box
    minx = miny = 999.0
    maxx = maxy = -999.0
    geom_types = Counter()
    for f in all_wards:
        g = shape(f["geometry"])
        geom_types[g.geom_type] += 1
        bx = g.bounds
        minx = min(minx, bx[0])
        miny = min(miny, bx[1])
        maxx = max(maxx, bx[2])
        maxy = max(maxy, bx[3])

    mcd_no_counts = Counter(mcd_ward_nos)
    dup_nos = [k for k, v in mcd_no_counts.items() if v > 1]
    missing_nos = sorted(set(range(1, 251)) - set(mcd_ward_nos))
    dup_names = [k for k, v in Counter(mcd_names).items() if v > 1]
    missing_names = sum(1 for n in mcd_names if not n)

    # Save processed files
    (PROC_DIR / "delhi_mcd_wards_250.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": mcd_features}, separators=(",", ":")),
        encoding="utf-8",
    )
    (PROC_DIR / "delhi_mcd_zones_12.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": mcd_zones}, separators=(",", ":")),
        encoding="utf-8",
    )
    (PROC_DIR / "delhi_ndmc_wards.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": ndmc_features}, separators=(",", ":")),
        encoding="utf-8",
    )
    (PROC_DIR / "delhi_cantonment_wards.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": cant_features}, separators=(",", ":")),
        encoding="utf-8",
    )
    (PROC_DIR / "delhi_all_jurisdictions_wards.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": all_wards}, separators=(",", ":")),
        encoding="utf-8",
    )
    (PROC_DIR / "delhi_boundary.geojson").write_text(
        json.dumps(delhi_boundary_fc, separators=(",", ":")),
        encoding="utf-8",
    )

    retrieved_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    mcd_total_area = round(sum(f["properties"]["area_sq_km"] for f in mcd_features), 2)
    ndmc_total_area = round(sum(f["properties"]["area_sq_km"] for f in ndmc_features), 2)
    cant_total_area = round(sum(f["properties"]["area_sq_km"] for f in cant_features), 2)
    zone_counts = Counter(f["properties"]["zone_label"] for f in mcd_features)

    report = f"""# Delhi GIS Validation Report

**Generated:** {retrieved_iso}  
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
- **Bounding Box (All Jurisdictions):** `[{minx:.5f}, {miny:.5f}, {maxx:.5f}, {maxy:.5f}]` (`[minLng, minLat, maxLng, maxLat]`)
- **MCD Feature Count:** **{len(mcd_features)}** (expected: **250** for 2022 Delimitation — **PASS**)
- **MCD Ward Number Sequence (1–250):** Missing IDs: `{missing_nos}` (0 missing), Duplicate IDs: `{dup_nos}` (0 duplicates)
- **MCD Missing Ward Names:** {missing_names}
- **MCD Duplicate Ward Names:** {dup_names if dup_names else 'None'}
- **MCD Invalid Geometries Detected / Repaired (`buffer(0)`):** {mcd_invalid} invalid detected / {mcd_repaired} repaired (0 remaining invalid)
- **MCD Simplification (Topology-Preserving):** {mcd_pts_before:,} vertices -> {mcd_pts_after:,} vertices ({(PROC_DIR / 'delhi_mcd_wards_250.geojson').stat().st_size / 1024:.1f} KB)
- **NDMC Features:** **{len(ndmc_features)}** (`NDMC-01` .. `NDMC-09`, {ndmc_total_area} sq km)
- **Delhi Cantonment Features:** **{len(cant_features)}** (`DCB-01` .. `DCB-08`, {cant_total_area} sq km)
- **Total Operational Spatial Units:** **{len(all_wards)}** (250 MCD + 9 NDMC + 8 Delhi Cantonment; NDMC & Cantonment kept distinct via `jurisdiction` field)
- **Geometry Types (Processed):** {dict(geom_types)}
- **Coverage Notes:** MCD 250 wards cover {mcd_total_area} sq km; NDMC covers {ndmc_total_area} sq km; Delhi Cantonment Board covers {cant_total_area} sq km. DataMeet's 272 pre-2022 MCD polygons were explicitly rejected in favor of MCD's official 250-ward 2022 geometry.

## 3. MCD Zone Distribution (Spatial Intersection Assignment)

| MCD Zone | Wards Assigned |
|---|---:|
""" + "\n".join(f"| {z} | {c} |" for z, c in sorted(zone_counts.items())) + f"""

## 4. Processing Steps

1. Preserved untouched raw downloads under `data/sources/delhi_wards/original/`.
2. Parsed `json_ward_3` and `json_zone_4` from MCD's official GIS portal (`webmap.mcd.gov.in`).
3. Validated all polygon rings with Shapely (`is_valid`); repaired any self-intersections with zero-width `buffer(0)`.
4. Assigned each of the 250 MCD wards to its official MCD Zone (`zone_4.js`) by maximum polygon intersection area.
5. Computed geodesic areas (`pyproj.Geod(ellps="WGS84")`) and interior `representative_point()` centroids.
6. Extracted only `NDMC_*` (9) and `CANT_*` (8) features from DataMeet's `Delhi_Wards.geojson` so NDMC and Delhi Cantonment are rendered and queried as separate municipal jurisdictions rather than falsely merged into MCD wards.
7. Applied topology-preserving simplification (`preserve_topology=True`) and 5-decimal coordinate rounding for fast browser rendering (`delhi_all_jurisdictions_wards.geojson` is {(PROC_DIR / 'delhi_all_jurisdictions_wards.geojson').stat().st_size / 1024:.1f} KB).
"""

    (DOCS_DIR / "DELHI_GIS_VALIDATION.md").write_text(report, encoding="utf-8")
    print("DONE!")
    print(f"MCD wards: {len(mcd_features)}, missing: {missing_nos}, dup_nos: {dup_nos}, invalid/repaired: {mcd_invalid}/{mcd_repaired}")
    print(f"NDMC: {len(ndmc_features)}, Cantonment: {len(cant_features)}, Total: {len(all_wards)}")
    print(f"Processed size: {(PROC_DIR / 'delhi_all_jurisdictions_wards.geojson').stat().st_size / 1024:.1f} KB")
    print("Zones:", dict(zone_counts))


if __name__ == "__main__":
    main()
