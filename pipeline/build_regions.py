"""Official school regions of the São Bernardo do Campo Education Department (SMED).

Source: "Lista das Unidades Escolares por Região e modalidade de atendimento" (PDF from SMED, 28 regions), transcribed
into regioes_smed.csv. Each row is one school unit with its region; `id_inep` links it to the Censo Escolar code
(matched by name and address, then checked by hand). Units of the list that are not in the Censo Escolar keep an empty
id_inep; Censo schools that are not in the list fall back to the region polygon they lie in.

The PDF only brings a picture of the region map ("Mapa das Regiões"), so the polygons are rebuilt from data, in order:
  1. a census tract (IBGE 2022) that contains schools goes to their region;
  2. otherwise, inside the large outer regions traced from the PDF picture (TRACED, georeferenced with the four
     extreme points of the municipality, about 0.5 km accuracy) it goes to that region; tracts over 1 km2 are cut
     along the traced borders first;
  3. otherwise it goes to the region of its nearest school.
Tract islands without a school of their region then join the neighbour with the longest shared border, and the tracts
are dissolved per region. The result follows real tract borders and puts every school inside its own region; the
southern area that the PDF leaves outside every region (south of region 28 and of region 26) goes to the nearest one.

Standalone use (after build_data.py has written escolas.json and setores.geojson):
    python pipeline/build_regions.py [--data data]   (pipeline/remocao/ and public/remocao/data inside the portfolio site)
"""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
CSV = HERE / "regioes_smed.csv"
METRIC_CRS = 31983  # SIRGAS 2000 / UTM 23S
OUT = HERE.parents[1] / "public" / "remocao" / "data" if (HERE.parents[1] / "public" / "remocao").exists() else HERE.parent / "data"

NAMES = {1: "Taboão", 2: "Rudge Ramos", 3: "Paulicéia", 4: "Jordanópolis", 5: "Planalto", 6: "Santo Inácio", 7: "Centro",
         8: "VEuclides/VMarlene", 9: "Farina/PqSBern/AltoInd", 10: "Baeta Neves", 11: "Ferrazópolis", 12: "SPedro/Esper/Iraj",
         13: "Demarchi", 14: "TNova/NSFátima", 15: "Alves Dias", 16: "Cooperativa", 17: "Assunção/Lavínia/VEuro",
         18: "Ipê/Detroit/Divin", 19: "Thelma/Claudia", 20: "Alvarenga/Esmeralda", 21: "Jd. Orquídeas", 22: "Repre/LosAng/Imig",
         23: "Batistini", 24: "Jd. Silvina", 25: "Pq. Selecta", 26: "Estoril/Riacho/Finco", 27: "Areião", 28: "Pós Balsa"}
POS_BALSA = 28

# Outer regions traced on the PDF picture (pixel x, y of the 1232x1000 map image) and the affine transform that turns
# those pixels into lon/lat (least squares on the south, east, west and north tips of the municipality).
TRACED = {
    20: [(365, 365), (575, 370), (580, 398), (535, 405), (500, 412), (460, 445), (420, 420), (390, 400)],
    21: [(500, 412), (535, 405), (585, 398), (592, 418), (565, 430), (500, 445), (460, 445)],
    22: [(390, 400), (420, 420), (460, 445), (500, 445), (565, 430), (592, 418), (620, 430), (630, 498), (465, 528),
         (440, 540), (400, 430)],
    26: [(630, 500), (720, 485), (800, 465), (890, 450), (960, 440), (1050, 500), (1030, 520), (930, 540), (810, 555),
         (770, 555), (695, 545)],
    28: [(465, 528), (630, 500), (695, 545), (770, 555), (775, 635), (750, 680), (490, 692), (430, 675), (425, 610),
         (440, 540)],
}
PIXEL_TO_LONLAT = ((0.0002870811590168942, -6.519270496844883e-07), (1.1134885343547503e-05, -0.0004094464750007362),
                   (-46.765059194896125, -23.577985389037558))


def traced_polygons():
    from shapely.geometry import Polygon
    (a, b), (c, d), (e, f) = PIXEL_TO_LONLAT
    return {r: Polygon([(a * x + c * y + e, b * x + d * y + f) for x, y in pts]) for r, pts in TRACED.items()}


def official_regions() -> dict[str, int]:
    """INEP code -> SMED region number, from regioes_smed.csv."""
    out = {}
    with open(CSV, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["id_inep"].strip():
                out[row["id_inep"].strip()] = int(row["regiao"])
    return out


def suspect_locations(schools: list[dict], far_m: float = 2000, near_m: float = 500) -> list[str]:
    """Schools whose nearest school of the same SMED region is more than `far_m` away (ignoring schools geocoded to
    the very same point) while a school of another region is within `near_m`: almost always a street-name match in
    the wrong neighbourhood (e.g. Rua Primeiro de Maio exists in several of them)."""
    import math

    def m(a, b):
        return math.hypot((a["lat"] - b["lat"]) * 111_320, (a["lon"] - b["lon"]) * 111_320 * math.cos(math.radians(a["lat"])))

    out = []
    for s in schools:
        same = [m(s, o) for o in schools if o is not s and o["regiao"] == s["regiao"]]
        same = [d for d in same if d > 20]
        other = [m(s, o) for o in schools if o["regiao"] != s["regiao"]]
        if same and other and min(same) > far_m and min(other) < near_m:
            out.append(s["id"])
    return out


def build(schools: list[dict], tracts_path: Path):
    """Region polygons (GeoDataFrame in EPSG:4326) from the schools (with `regiao` set) and the census tracts."""
    import geopandas as gpd
    import pandas as pd
    from shapely.geometry import Point
    from shapely.ops import unary_union

    located = [s for s in schools if s.get("lat") is not None and isinstance(s.get("regiao"), int)]
    bad = set(suspect_locations(located))
    if bad:
        print("WARNING: schools far from their SMED region, probably geocoded to the wrong street (fix them in overrides.csv);"
              " they keep their region but do not shape the polygons:", ", ".join(sorted(bad)))
    located = [s for s in located if s["id"] not in bad]
    pts = gpd.GeoDataFrame({"r": [s["regiao"] for s in located]},
                           geometry=[Point(s["lon"], s["lat"]) for s in located], crs=4326).to_crs(METRIC_CRS)
    st = gpd.read_file(tracts_path)[["CD_SETOR", "geometry"]].to_crs(METRIC_CRS)
    st["geometry"] = st.geometry.buffer(0)

    tp = traced_polygons()
    traced = gpd.GeoDataFrame({"tr": list(tp)}, geometry=list(tp.values()), crs=4326).to_crs(METRIC_CRS)
    hit = gpd.sjoin(pts, st, predicate="within")
    school_r = {cd: g.r.mode().iloc[0] for cd, g in hit.groupby("CD_SETOR")}
    st["r"] = st.CD_SETOR.map(school_r)
    # large tracts without schools (rural land, parks) are cut along the traced borders; small ones go whole
    big = st.r.isna() & (st.area > 1e6)
    cut = gpd.overlay(st[big][["CD_SETOR", "geometry"]], traced, how="identity", keep_geom_type=True).explode(index_parts=False)
    cut = cut[cut.area > 1e3].rename(columns={"tr": "r"})[["CD_SETOR", "r", "geometry"]]
    st = gpd.GeoDataFrame(pd.concat([st[~big], cut], ignore_index=True), crs=METRIC_CRS)
    rp = gpd.GeoDataFrame(st[["CD_SETOR"]], geometry=st.representative_point(), crs=METRIC_CRS)
    small = st.r.isna()
    inside = gpd.sjoin(rp[small], traced, predicate="within")
    inside = inside[~inside.index.duplicated()]
    st.loc[inside.index, "r"] = inside.tr
    rest = st.r.isna()
    near = gpd.sjoin_nearest(rp[rest], pts, how="left")
    near = near[~near.index.duplicated()]
    st.loc[near.index, "r"] = near.r

    for _ in range(6):  # islands without a school of their own region join the neighbour sharing the longest border
        changed = 0
        st = st.reset_index(drop=True)
        sidx = st.sindex
        for r in sorted(st.r.unique()):
            geom = unary_union(st[st.r == r].geometry)
            comps = list(getattr(geom, "geoms", [geom]))
            if len(comps) < 2:
                continue
            own = pts[pts.r == r]
            for c in comps:
                if own.within(c.buffer(1)).any():
                    continue
                members = st[(st.r == r) & st.geometry.representative_point().within(c.buffer(1))].index
                best, best_len = None, 0.0
                for k in sidx.query(c.buffer(5)):
                    if st.at[k, "r"] == r:
                        continue
                    shared = st.at[k, "geometry"].buffer(2).intersection(c.boundary).length
                    if shared > best_len:
                        best, best_len = st.at[k, "r"], shared
                if best is not None:
                    st.loc[members, "r"] = best
                    changed += 1
        if not changed:
            break

    d = st.dissolve("r").reset_index()
    d["geometry"] = d.geometry.buffer(0.5).buffer(-0.5).simplify(12)
    label = d.geometry.representative_point().to_crs(4326)
    d["regiao"] = d.r.astype(int)
    d["nome"] = d.regiao.map(NAMES)
    d["escolas"] = d.regiao.map(pts.r.value_counts()).fillna(0).astype(int)
    d["area_km2"] = (d.geometry.area / 1e6).round(1)
    d["lx"], d["ly"] = label.x.round(5), label.y.round(5)
    d = d[["regiao", "nome", "escolas", "area_km2", "lx", "ly", "geometry"]].to_crs(4326)
    d["geometry"] = d.geometry.set_precision(1e-5)
    return d.sort_values("regiao")


def region_by_polygon(schools: list[dict], regions) -> None:
    """Schools missing from the SMED list get the region polygon that contains them."""
    from shapely.geometry import Point
    for s in schools:
        if isinstance(s.get("regiao"), int) or s.get("lat") is None:
            continue
        p = Point(s["lon"], s["lat"])
        for row in regions.itertuples():
            if row.geometry.contains(p):
                s["regiao"] = int(row.regiao)
                break


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default=str(OUT), help=f"folder with escolas.json and setores.geojson (default: {OUT})")
    a = ap.parse_args()
    data = Path(a.data)
    schools = json.loads((data / "escolas.json").read_text("utf-8"))
    off = official_regions()
    for s in schools:
        s["regiao"] = off.get(str(s["id"]), s.get("regiao") if isinstance(s.get("regiao"), int) else None)
    regions = build(schools, data / "setores.geojson")
    region_by_polygon(schools, regions)
    for s in schools:
        if s.get("regiao") == POS_BALSA:
            s["posBalsa"] = True
    (data / "regioes.geojson").write_text(regions.to_json(drop_id=True, ensure_ascii=False), "utf-8")
    (data / "escolas.json").write_text(json.dumps(schools, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"regions: {len(regions)} polygons; schools with a region: {sum(isinstance(s.get('regiao'), int) for s in schools)}/{len(schools)}")


if __name__ == "__main__":
    main()
