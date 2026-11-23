#!/usr/bin/env python3
"""
Builds src/shared/area-table.ts from official government open datasets in .spike-out/geo/:
1. Statistics Canada 2021 Census Forward Sortation Area (FSA) Cartographic Boundary File
   (lfsa000b21a_e.shp / .shx / .dbf, EPSG:3347 NAD83 / Statistics Canada Lambert)
   Licence: Open Government Licence - Canada (http://open.canada.ca/en/open-government-licence-canada)
   Kept: Ontario FSAs starting with K, L, M, N, or P (area-weighted polygon centroid).
2. U.S. Census Bureau 2024 Gazetteer File for ZIP Code Tabulation Areas (ZCTAs)
   (2024_Gaz_zcta_national.txt)
   Licence: U.S. Federal Government Public Domain (17 U.S.C. 105)
   Kept: California 5-digit ZCTAs starting with 900 through 961 (INTPTLAT, INTPTLONG).
"""

from __future__ import annotations

import math
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GEO_DIR = ROOT / ".spike-out" / "geo"
OUT_FILE = ROOT / "src" / "shared" / "area-table.ts"

ONTARIO_PREFIXES = ("K", "L", "M", "N", "P")

# EPSG:3347 — NAD83 / Statistics Canada Lambert (GRS 1980 ellipsoid)
A_GRS80 = 6378137.0
F_GRS80 = 1.0 / 298.257222101
E_GRS80 = math.sqrt(2.0 * F_GRS80 - F_GRS80 * F_GRS80)
PHI_1 = math.radians(49.0)
PHI_2 = math.radians(77.0)
PHI_0 = math.radians(63.390675)
LAM_0 = math.radians(-91.86666666666666)
FALSE_E = 6200000.0
FALSE_N = 3000000.0


def _m(phi: float) -> float:
    return math.cos(phi) / math.sqrt(1.0 - (E_GRS80 * math.sin(phi)) ** 2)


def _t(phi: float) -> float:
    es = E_GRS80 * math.sin(phi)
    return math.tan(math.pi / 4.0 - phi / 2.0) / (((1.0 - es) / (1.0 + es)) ** (E_GRS80 / 2.0))


_M1, _M2 = _m(PHI_1), _m(PHI_2)
_T1, _T2, _T0 = _t(PHI_1), _t(PHI_2), _t(PHI_0)
_N_LCC = (math.log(_M1) - math.log(_M2)) / (math.log(_T1) - math.log(_T2))
_F_LCC = _M1 / (_N_LCC * (_T1**_N_LCC))
_RHO_0 = A_GRS80 * _F_LCC * (_T0**_N_LCC)


def lcc_to_latlon(x: float, y: float) -> tuple[float, float]:
    dx = x - FALSE_E
    dy = _RHO_0 - (y - FALSE_N)
    rho = math.copysign(math.hypot(dx, dy), _N_LCC)
    theta = math.atan2(dx, dy)
    t_val = (rho / (A_GRS80 * _F_LCC)) ** (1.0 / _N_LCC)
    phi = math.pi / 2.0 - 2.0 * math.atan(t_val)
    for _ in range(8):
        es = E_GRS80 * math.sin(phi)
        phi = math.pi / 2.0 - 2.0 * math.atan(
            t_val * (((1.0 - es) / (1.0 + es)) ** (E_GRS80 / 2.0))
        )
    lam = theta / _N_LCC + LAM_0
    return round(math.degrees(phi), 4), round(math.degrees(lam), 4)


def load_ontario_fsas() -> dict[str, tuple[float, float]]:
    shp_matches = sorted(GEO_DIR.rglob("lfsa*.shp"))
    if not shp_matches:
        raise FileNotFoundError(f"No lfsa*.shp found under {GEO_DIR}")
    shp_path = shp_matches[0]
    shx_path = shp_path.with_suffix(".shx")
    dbf_path = shp_path.with_suffix(".dbf")

    centres: dict[str, tuple[float, float]] = {}
    with (
        dbf_path.open("rb") as dbf,
        shx_path.open("rb") as shx,
        shp_path.open("rb") as shp,
    ):
        _, _, _, _, nrec, hlen, rlen = struct.unpack("<BBBBIHH", dbf.read(12))
        for idx in range(nrec):
            dbf.seek(hlen + idx * rlen + 1)
            fsa = dbf.read(3).decode("ascii").strip().upper()
            if len(fsa) != 3 or not fsa.startswith(ONTARIO_PREFIXES):
                continue

            shx.seek(100 + idx * 8)
            off_words, _ = struct.unpack(">ii", shx.read(8))
            shp.seek(off_words * 2 + 8)
            (shape_type,) = struct.unpack("<i", shp.read(4))
            if shape_type not in (5, 15, 25):
                continue
            box = struct.unpack("<4d", shp.read(32))
            nparts, npts = struct.unpack("<ii", shp.read(8))
            parts = struct.unpack(f"<{nparts}i", shp.read(4 * nparts))
            pts = struct.unpack(f"<{2 * npts}d", shp.read(16 * npts))

            area_acc = 0.0
            cx_acc = 0.0
            cy_acc = 0.0
            for part_idx in range(nparts):
                start = parts[part_idx]
                end = parts[part_idx + 1] if part_idx + 1 < nparts else npts
                for j in range(start, end - 1):
                    x0, y0 = pts[2 * j], pts[2 * j + 1]
                    x1, y1 = pts[2 * (j + 1)], pts[2 * (j + 1) + 1]
                    cross = x0 * y1 - x1 * y0
                    area_acc += 0.5 * cross
                    cx_acc += (x0 + x1) * cross
                    cy_acc += (y0 + y1) * cross

            if abs(area_acc) > 1e-6:
                cx = cx_acc / (6.0 * area_acc)
                cy = cy_acc / (6.0 * area_acc)
            else:
                cx = 0.5 * (box[0] + box[2])
                cy = 0.5 * (box[1] + box[3])

            centres[fsa] = lcc_to_latlon(cx, cy)

    return dict(sorted(centres.items()))


def load_california_zctas() -> dict[str, tuple[float, float]]:
    txt_matches = sorted(GEO_DIR.rglob("*Gaz_zcta_national.txt"))
    if not txt_matches:
        raise FileNotFoundError(f"No *Gaz_zcta_national.txt found under {GEO_DIR}")
    txt_path = txt_matches[0]

    centres: dict[str, tuple[float, float]] = {}
    with txt_path.open("r", encoding="utf-8") as f:
        header = [col.strip() for col in f.readline().split("\t")]
        geoid_idx = header.index("GEOID")
        lat_idx = header.index("INTPTLAT")
        lon_idx = header.index("INTPTLONG")

        for line in f:
            if not line.strip():
                continue
            cols = [c.strip() for c in line.split("\t")]
            geoid = cols[geoid_idx]
            if len(geoid) != 5 or not geoid.isdigit():
                continue
            prefix3 = int(geoid[:3])
            if not (900 <= prefix3 <= 961):
                continue
            lat = round(float(cols[lat_idx]), 4)
            lon = round(float(cols[lon_idx]), 4)
            centres[geoid] = (lat, lon)

    return dict(sorted(centres.items()))


def main() -> None:
    ontario = load_ontario_fsas()
    california = load_california_zctas()
    combined = {**ontario, **california}

    lines = [
        "// GENERATED BY scripts/geo/build-area-table.py — DO NOT EDIT BY HAND.",
        "// Generation date: 2026-11-21",
        "// Sources:",
        "// 1. Statistics Canada, 2021 Census Forward Sortation Area Cartographic Boundary File (lfsa000b21a_e.shp),",
        "//    Downloaded: 2026-11-21 | Licence: Open Government Licence - Canada (http://open.canada.ca/en/open-government-licence-canada).",
        "//    Contains Ontario FSAs (K, L, M, N, P) area-weighted polygon centres.",
        "// 2. U.S. Census Bureau, 2024 U.S. Gazetteer Files - ZIP Code Tabulation Areas (2024_Gaz_zcta_national.txt),",
        "//    Downloaded: 2026-11-21 | Licence: U.S. Federal Government Public Domain (17 U.S.C. 105).",
        "//    Contains California 5-digit ZCTAs (900-961) internal point coordinates (INTPTLAT, INTPTLONG).",
        "export const AREA_CENTRES: Readonly<Record<string, readonly [number, number]>> = {",
    ]
    for code, (lat, lon) in combined.items():
        lines.append(f'  "{code}": [{lat:.4f}, {lon:.4f}],')
    lines.append("};")
    lines.append("")

    OUT_FILE.write_text("\n".join(lines), encoding="utf-8")
    print(
        f"Wrote {OUT_FILE.relative_to(ROOT)}: "
        f"{len(ontario)} Ontario FSAs + {len(california)} California ZCTAs = {len(combined)} entries"
    )


if __name__ == "__main__":
    main()
