"""Context layers of the teacher-transfer map: household income at each school and crime by neighbourhood.

1. Income: every school takes the mean income of the household head (IBGE Censo 2022, `renda` of setores.geojson) of
   the census tract it lies in (nearest tract within 300 m when the point falls on a border or a road).

2. Crime: police reports (boletins de ocorrência) published by the São Paulo State Public Security Department
   (SSP-SP, "Consultas / dados estatísticos", monthly spreadsheets of criminal data with neighbourhood and
   coordinates). Put the downloaded files (.xlsx or .csv, any number, any years) in pipeline/_raw/ssp/ (or pass
   --ssp). Only São Bernardo do Campo rows of the 12 most recent complete months are used; a report with several
   offences counts once.
   Neighbourhoods: the IBGE 2022 neighbourhood of each tract (NM_BAIRRO) when IBGE has it for the city; otherwise
   they are derived from the police data itself (each tract takes the neighbourhood most written in the reports
   located inside it, tracts without reports take the nearest one) and dissolved.
   Each report is counted in the neighbourhood polygon that holds its coordinates; reports without coordinates are
   matched by neighbourhood name. Output per neighbourhood: reports, residents (Censo 2022) and reports per 1,000
   residents (left empty under 1,000 residents: central and industrial areas would get meaningless rates), plus a
   1-5 level (quintiles) of each. It is a count of registered reports, not a risk index.

Writes data/bairros.geojson, adds renda / bairro / crime fields to data/escolas.json and a "crime" block to meta.json.
    python pipeline/build_layers.py [--data data] [--ssp file-or-folder ...]
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_regions  # noqa: E402

OUT = build_regions.OUT
RAW_SSP = HERE / "_raw" / "ssp"
METRIC_CRS = build_regions.METRIC_CRS
SSP_SOURCE = "https://www.ssp.sp.gov.br/assets/estatistica/transparencia/spDados/"  # Transparência > SP Dados Criminais (SPDadosCriminais_<ano>.xlsx)
MIN_POP_RATE = 1000


def norm(s) -> str:
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().upper()
    s = re.sub(r"[^A-Z0-9 ]", " ", s)
    s = re.sub(r"\b(JD|JDIM)\b", "JARDIM", s)
    s = re.sub(r"\b(VL)\b", "VILA", s)
    s = re.sub(r"\b(PQ|PQUE)\b", "PARQUE", s)
    s = re.sub(r"\b(CH|CHAC)\b", "CHACARA", s)
    s = re.sub(r"\b(CONJ|CJ)\b", "CONJUNTO", s)
    return " ".join(s.split())


def pick(cols, *names):
    up = {c.upper().strip(): c for c in cols}
    return next((up[n] for n in names if n in up), None)


# ------------------------------------------------------------------------------------------------- income
def school_income(schools, tracts):
    import geopandas as gpd
    from shapely.geometry import Point
    t = tracts[["renda", "geometry"]].to_crs(METRIC_CRS)
    pts = gpd.GeoDataFrame({"i": range(len(schools))}, geometry=[Point(s["lon"], s["lat"]) if s.get("lat") is not None else Point() for s in schools], crs=4326).to_crs(METRIC_CRS)
    pts = pts[~pts.geometry.is_empty]
    j = gpd.sjoin_nearest(pts, t[t.renda.notna()], how="left", max_distance=300).drop_duplicates("i")
    n = 0
    for i, r in zip(j.i, j.renda):
        if r == r and r is not None:
            schools[i]["renda"] = round(float(r), 1)
            n += 1
    print(f"income: {n}/{len(schools)} schools")


# ------------------------------------------------------------------------------------------------- crime
def read_ssp(paths):
    """São Bernardo do Campo rows of every SSP-SP spreadsheet given (xlsx with one or more sheets, or csv)."""
    import pandas as pd
    frames = []
    for p in paths:
        sheets = pd.read_excel(p, sheet_name=None, dtype=str) if p.suffix.lower() in (".xlsx", ".xls") else {
            "csv": pd.read_csv(p, dtype=str, sep=None, engine="python", encoding="latin-1")}
        for name, df in sheets.items():
            df.columns = [str(c).strip() for c in df.columns]
            mun = pick(df.columns, "NOME_MUNICIPIO", "MUNICIPIO", "CIDADE", "NOME_MUNICIPIO_CIRC")
            if not mun:
                print(f"  {p.name}/{name}: no municipality column, skipped ({list(df.columns)[:12]})")
                continue
            keep = df[df[mun].map(norm).str.replace(" ", "").str.contains("BERNARDODOCAMPO", na=False)].copy()
            print(f"  {p.name}/{name}: {len(keep)} rows of São Bernardo do Campo")
            if len(keep):
                frames.append(keep)
    if not frames:
        return None
    df = pd.concat(frames, ignore_index=True)
    c = df.columns
    # SSP's statistical month (ANO/MES_ESTATISTICA) is filled in on every row and is how SSP itself counts a month;
    # DATA_OCORRENCIA_BO mixes formats (ISO and dd/mm/yyyy), so it is only a fallback for files without it.
    y, m = pick(c, "ANO_ESTATISTICA", "ANO"), pick(c, "MES_ESTATISTICA", "MES")
    date = pick(c, "DATA_OCORRENCIA_BO", "DATA_OCORRENCIA", "DATAOCORRENCIA", "DATA_FATO")
    if y and m:
        d = pd.to_datetime(df[y].astype(str).str.strip() + "-" + df[m].astype(str).str.strip().str.zfill(2) + "-01", errors="coerce", format="%Y-%m-%d")
    else:
        d = pd.to_datetime(df[date], errors="coerce", format="mixed", dayfirst=True)
    df["_month"] = d.dt.to_period("M")
    ids = [x for x in (pick(c, "ANO_BO"), pick(c, "NUM_BO"), pick(c, "NOME_DELEGACIA", "DELEGACIA_NOME", "NOME_DELEGACIA_CIRC")) if x]
    df["_id"] = df[ids].astype(str).agg("|".join, axis=1) if len(ids) >= 2 else df.index.astype(str)
    df["_bairro"] = df[pick(c, "BAIRRO")] if pick(c, "BAIRRO") else ""
    to_f = lambda v: pd.to_numeric(v.astype(str).str.replace(",", ".", regex=False), errors="coerce")
    df["_lat"] = to_f(df[pick(c, "LATITUDE")]) if pick(c, "LATITUDE") else float("nan")
    df["_lon"] = to_f(df[pick(c, "LONGITUDE")]) if pick(c, "LONGITUDE") else float("nan")
    ok = df._lat.between(-24.1, -23.5) & df._lon.between(-46.8, -46.3)
    df.loc[~ok, ["_lat", "_lon"]] = float("nan")
    df["_rubrica"] = df[pick(c, "NATUREZA_APURADA", "RUBRICA", "DESCR_CONDUTA")] if pick(c, "NATUREZA_APURADA", "RUBRICA", "DESCR_CONDUTA") else ""
    return df


def last_12_months(df):
    months = df["_month"].dropna()
    if months.empty:
        return df, None, None
    last = months.max()
    # the newest month may still be filling in: drop it when it has under 60% of the median month
    counts = df.groupby("_month")["_id"].nunique()
    if len(counts) > 3 and counts[last] < 0.6 * counts.median():
        last -= 1
    first = last - 11
    return df[(df._month >= first) & (df._month <= last)], first, last


def neighbourhoods(tracts, pts):
    """Neighbourhood polygons: IBGE NM_BAIRRO, or derived from where the police reports put each neighbourhood."""
    import geopandas as gpd
    t = tracts.to_crs(METRIC_CRS).copy()
    t["geometry"] = t.geometry.buffer(0)
    source = "IBGE 2022 (NM_BAIRRO)"
    if "bairro" not in t or t["bairro"].notna().mean() < 0.8:
        source = "derived from the SSP-SP reports"
        located = pts[pts._lat.notna() & (pts._bairro.map(norm) != "")]
        g = gpd.GeoDataFrame({"b": located._bairro.map(norm).values},
                             geometry=gpd.points_from_xy(located._lon, located._lat), crs=4326).to_crs(METRIC_CRS)
        hit = gpd.sjoin(g, t[["CD_SETOR", "geometry"]], predicate="within")
        mode = hit.groupby("CD_SETOR")["b"].agg(lambda x: x.value_counts().index[0] if x.value_counts().iloc[0] >= 3 else None)
        t["bairro"] = t.CD_SETOR.map(mode)
        known = t[t.bairro.notna()]
        if known.empty:
            raise SystemExit("no neighbourhood can be derived: the SSP files have no coordinates")
        rest = t[t.bairro.isna()]
        if len(rest):
            nn = gpd.sjoin_nearest(gpd.GeoDataFrame(rest[["CD_SETOR"]], geometry=rest.representative_point(), crs=METRIC_CRS),
                                   gpd.GeoDataFrame(known[["bairro"]], geometry=known.representative_point(), crs=METRIC_CRS)).drop_duplicates("CD_SETOR")
            t.loc[t.CD_SETOR.isin(nn.CD_SETOR), "bairro"] = t.CD_SETOR.map(dict(zip(nn.CD_SETOR, nn.bairro)))
        spell = located.assign(k=located._bairro.map(norm)).groupby("k")["_bairro"].agg(lambda x: x.str.strip().value_counts().index[0])
        t["bairro"] = t.bairro.map(lambda k: str(spell.get(k, k)).title())
    t["pop"] = t["pop"].fillna(0) if "pop" in t else 0
    b = t.dissolve("bairro", aggfunc={"pop": "sum"}).reset_index()
    b["geometry"] = b.geometry.buffer(0.5).buffer(-0.5).simplify(10)
    return b, source


def build_crime(schools, tracts, paths, meta):
    import geopandas as gpd
    import pandas as pd
    df = read_ssp(paths)
    if df is None:
        print("crime: no São Bernardo do Campo rows in the SSP files")
        return None
    df, first, last = last_12_months(df)
    reports = df.drop_duplicates("_id")
    print(f"crime: {len(reports)} reports from {first} to {last} ({reports._lat.notna().mean():.0%} with coordinates)")
    b, source = neighbourhoods(tracts, reports)
    b["k"] = b.bairro.map(norm)

    located = reports[reports._lat.notna()]
    g = gpd.GeoDataFrame({"id": located._id.values}, geometry=gpd.points_from_xy(located._lon, located._lat), crs=4326).to_crs(METRIC_CRS)
    inside = gpd.sjoin(g, b[["k", "geometry"]], predicate="within").drop_duplicates("id")
    counts = inside.groupby("k").size()
    rest = reports[~reports._id.isin(inside.id)]
    by_name = rest._bairro.map(norm)
    matched = by_name[by_name.isin(set(b.k))]
    counts = counts.add(matched.value_counts(), fill_value=0)
    b["ocorrencias"] = b.k.map(counts).fillna(0).astype(int)
    b["taxa"] = [round(1000 * n / p, 1) if p >= MIN_POP_RATE else None for n, p in zip(b.ocorrencias, b["pop"])]
    lv = lambda s: pd.qcut(s.rank(method="first"), 5, labels=[1, 2, 3, 4, 5]).astype("Int64") if s.notna().sum() >= 5 else pd.Series([None] * len(s))
    b["nivel_n"] = lv(b.ocorrencias.astype(float))
    t = b.taxa.astype(float)
    b["nivel_t"] = pd.Series([None] * len(b), dtype="Int64")
    b.loc[t.notna(), "nivel_t"] = lv(t[t.notna()]).values
    b["pop"] = b["pop"].round().astype(int)
    unplaced = len(reports) - int(b.ocorrencias.sum())
    print(f"crime: {len(b)} neighbourhoods ({source}); {unplaced} reports without coordinates or a known neighbourhood")

    pts = gpd.GeoDataFrame({"i": range(len(schools))}, geometry=[Point_(s) for s in schools], crs=4326).to_crs(METRIC_CRS)
    pts = pts[~pts.geometry.is_empty]
    j = gpd.sjoin_nearest(pts, b, how="left", max_distance=300).drop_duplicates("i")
    for row in j.itertuples():
        if isinstance(row.bairro, str):
            s = schools[row.i]
            s["bairroSsp"] = row.bairro
            s["crimeN"], s["crimeLvN"] = int(row.ocorrencias), int(row.nivel_n)
            s["crimeT"] = None if row.taxa != row.taxa else row.taxa
            s["crimeLvT"] = None if pd.isna(row.nivel_t) else int(row.nivel_t)
    out = b.drop(columns="k").rename(columns={"bairro": "nome"}).to_crs(4326)
    out["geometry"] = out.geometry.set_precision(1e-5)
    meta["crime"] = {"source": SSP_SOURCE, "from": str(first), "to": str(last), "reports": int(len(reports)),
                     "unplaced": unplaced, "neighbourhoods": int(len(out)), "polygons": source, "minPopRate": MIN_POP_RATE}
    return out


def Point_(s):
    from shapely.geometry import Point
    return Point(s["lon"], s["lat"]) if s.get("lat") is not None else Point()


def add_ibge_bairro(tracts):
    """setores.geojson built before the neighbourhood column existed: take NM_BAIRRO from the cached IBGE mesh."""
    import geopandas as gpd
    zips = sorted((HERE / "_raw").glob("*setores*.zip")) if (HERE / "_raw").exists() else []
    for z in zips:
        try:
            g = gpd.read_file(f"zip://{z}", ignore_geometry=True)
        except Exception as ex:  # noqa: BLE001
            print("  ", z.name, ex)
            continue
        cd, nb = pick(g.columns, "CD_SETOR", "CD_GEOCODI"), pick(g.columns, "NM_BAIRRO")
        if not (cd and nb):
            continue
        m = dict(zip(g[cd].astype(str).str.replace(r"\D", "", regex=True), g[nb]))
        tracts["bairro"] = tracts.CD_SETOR.astype(str).map(m)
        print(f"neighbourhoods: NM_BAIRRO from {z.name} for {tracts.bairro.notna().mean():.0%} of the tracts")
        return tracts
    return tracts


def ssp_files(args_ssp):
    out = []
    for a in args_ssp or [str(RAW_SSP)]:
        p = Path(a)
        out += sorted(x for x in p.iterdir() if x.suffix.lower() in (".xlsx", ".xls", ".csv")) if p.is_dir() else ([p] if p.exists() else [])
    return out


def run(data: Path, ssp=None):
    import geopandas as gpd
    schools = json.loads((data / "escolas.json").read_text("utf-8"))
    tracts = gpd.read_file(data / "setores.geojson")
    if "bairro" not in tracts:
        tracts = add_ibge_bairro(tracts)
    meta_p = data / "meta.json"
    meta = json.loads(meta_p.read_text("utf-8")) if meta_p.exists() else {}
    school_income(schools, tracts)
    files = ssp_files(ssp)
    if files:
        b = build_crime(schools, tracts, files, meta)
        if b is not None:
            (data / "bairros.geojson").write_text(b.to_json(drop_id=True, ensure_ascii=False), "utf-8")
            print("wrote", data / "bairros.geojson")
    else:
        print(f"crime: no SSP-SP files in {RAW_SSP} (download them from {SSP_SOURCE})")
    meta.setdefault("sources", {})["ssp"] = SSP_SOURCE
    meta["built"] = dt.date.today().isoformat()
    (data / "escolas.json").write_text(json.dumps(schools, ensure_ascii=False, separators=(",", ":")), "utf-8")
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, indent=1), "utf-8")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default=str(OUT), help=f"folder with escolas.json and setores.geojson (default: {OUT})")
    ap.add_argument("--ssp", nargs="*", help=f"SSP-SP spreadsheets or folders (default: {RAW_SSP})")
    a = ap.parse_args()
    run(Path(a.data), a.ssp)


if __name__ == "__main__":
    main()
