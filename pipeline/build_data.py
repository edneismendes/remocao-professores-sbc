"""Build the open data files used by the São Bernardo do Campo teacher-transfer map.

Outputs (written to data/, or public/remocao/data/ inside the portfolio site):
  escolas.json   one record per active municipal school of São Bernardo do Campo (INEP School Census 2024)
  setores.geojson IBGE 2022 census tracts of the municipality with socioeconomic indicators (choropleth layer)
  bairros.geojson neighbourhoods with SSP-SP police reports of the last 12 months, see build_layers.py
  regioes.geojson the 28 official school regions of the Education Department (SMED), see build_regions.py
  meta.json      sources, reference years and build date

Sources (all public, no personal data):
  * INEP - Microdados do Censo Escolar da Educação Básica 2024 (school level table)
  * INEP - Ideb 2023 por escola (anos iniciais e anos finais)
  * INEP - Indicador de Nível Socioeconômico (Inse) por escola, Saeb 2021 or later
  * IBGE - Censo Demográfico 2022, malha de setores censitários + agregados por setores
  * Azure Maps Search (geocoding of the school addresses; the key comes from the AZURE_MAPS_KEY environment variable)

Every download is cached in pipeline/_raw/ and every geocoding answer in pipeline/geocode_cache.json, so reruns are cheap.
Any URL can be replaced from the command line when INEP or IBGE move a file (python build_data.py --help).
Official regions come from regioes_smed.csv (SMED list, see build_regions.py).
Manual corrections (region number, after-ferry flag, coordinates) go to pipeline/overrides.csv and always win.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import io
import json
import math
import os
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_layers  # noqa: E402
import build_regions  # noqa: E402

HERE = Path(__file__).resolve().parent
RAW = HERE / "_raw"
# public/remocao/data inside the portfolio site, data/ in the standalone repository
OUT = HERE.parents[1] / "public" / "remocao" / "data" if (HERE.parents[1] / "public" / "remocao").exists() else HERE.parent / "data"
IBGE_SBC = "3548708"
SBC_CENTER = (-23.6939, -46.5650)        # Praça Lauro Gomes / Paço Municipal
SBC_BBOX = (-46.80, -23.99, -46.43, -23.62)  # west, south, east, north (whole municipality, Billings included)

DEFAULTS = {
    "censo_escolar": "https://download.inep.gov.br/dados_abertos/microdados_censo_escolar_2024.zip",
    "ideb_ai": "https://download.inep.gov.br/ideb/resultados/divulgacao_anos_iniciais_escolas_2023.zip",
    "ideb_af": "https://download.inep.gov.br/ideb/resultados/divulgacao_anos_finais_escolas_2023.zip",
    "inse": "https://download.inep.gov.br/informacoes_estatisticas/indicadores_educacionais/2023/nivel_socioeconomico/INSE_2023_escolas.xlsx",
    "setores_malha": "https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_de_setores_censitarios__divisoes_intramunicipais/censo_2022/setores/shp/UF/SP_setores_CD2022.zip",
    "setores_basico": "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Setor_csv/Agregados_por_setores_basico_BR_20260520.zip",
    "setores_alfab": "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios/Agregados_por_Setor_csv/Agregados_por_setores_alfabetizacao_BR.zip",
    "setores_renda": "https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios_Rendimento_do_Responsavel/Agregados_por_setores_renda_responsavel_BR_20260508_csv.zip",
}

# Municipal reference indicators shown on the indicator panel (official INEP / MEC panels, copied by hand).
MUNICIPIO = {
    "nome": "São Bernardo do Campo",
    "criancasAlfabetizadas": {"ano": 2024, "pct": 65.0, "meta": 64.0, "matriculas2ano": 8119, "participacao": 86.9,
                              "fonte": "MEC/INEP - Indicador Criança Alfabetizada (rede municipal, 2º ano do EF)"},
    "idebAI": {"ano": 2023, "nota": 6.93, "rendimento": 0.98, "ideb": 6.8,
               "fonte": "INEP - Ideb 2023, anos iniciais, rede municipal (nota padronizada x indicador de rendimento)"},
    "inse": {"nota": "Inse por escola: INEP, Nota técnica dos Indicadores de Nível Socioeconômico (níveis I a VIII)"},
}

# Neighbourhoods on the far side of the Billings reservoir, reached by the João Basso ferry ("pós-balsa").
# Keep this list short and reviewable; pipeline/overrides.csv can flag or unflag any school.
POS_BALSA_BAIRROS = ["TAQUACETUBA", "SANTA CRUZ", "TATETOS", "CAPIVARI", "CURUCUTU", "JUSSARA", "VARGINHA", "SITIO DOS ARCOS"]


# ----------------------------------------------------------------------------------------------- helpers
def log(*a):
    print("[remocao]", *a, flush=True)


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s).strip().upper()


def fetch(url: str) -> Path:
    """Download once into _raw/ (local paths are used as they are)."""
    if not re.match(r"https?://", url):
        p = Path(url)
        if not p.exists():
            sys.exit(f"file not found: {url}")
        return p
    RAW.mkdir(exist_ok=True)
    dest = RAW / Path(urllib.parse.urlparse(url).path).name
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    log("download", url)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; remocao-sbc-pipeline/1.0)"})
    try:
        with urllib.request.urlopen(req, timeout=600) as r, open(dest, "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
    except Exception as e:  # noqa: BLE001  (download.inep.gov.br resets some TLS clients; curl gets through)
        dest.unlink(missing_ok=True)
        log("urllib failed, trying curl:", e)
        import subprocess
        subprocess.run(["curl", "-sSfL", "-A", "Mozilla/5.0", "--retry", "4", "-o", str(dest), url], check=True)
    return dest


def open_table(path: Path, pattern: str):
    """Return (name, bytes) of the first member matching pattern inside a zip, or the file itself."""
    if path.suffix.lower() == ".zip":
        z = zipfile.ZipFile(path)
        names = [n for n in z.namelist() if re.search(pattern, n, re.I)]
        if not names:
            sys.exit(f"{path.name}: no member matches {pattern}; members: {z.namelist()[:30]}")
        names.sort(key=len)
        return names[0], z.read(names[0])
    return path.name, path.read_bytes()


def read_any(name: str, data: bytes, **kw):
    import pandas as pd
    if name.lower().endswith((".xlsx", ".xls")):
        return pd.read_excel(io.BytesIO(data), **kw)
    for enc in ("utf-8", "latin-1"):
        try:
            return pd.read_csv(io.BytesIO(data), sep=None, engine="python", encoding=enc, dtype=str, **kw)
        except UnicodeDecodeError:
            continue
    raise RuntimeError(f"cannot read {name}")


def num(v, default=None):
    try:
        if v is None or (isinstance(v, float) and math.isnan(v)):
            return default
        s = str(v).strip().replace(",", ".")
        if s in ("", "-", "nan", "None", "ND", "X"):
            return default
        return float(s)
    except ValueError:
        return default


# ----------------------------------------------------------------------------------------------- School Census
def load_schools(url: str):
    import pandas as pd
    name, data = open_table(fetch(url), r"microdados_ed_basica_\d{4}\.csv$")
    log("reading", name)
    df = pd.read_csv(io.BytesIO(data), sep=";", encoding="latin-1", dtype=str, low_memory=False)
    df = df[(df["CO_MUNICIPIO"] == IBGE_SBC) & (df["TP_DEPENDENCIA"] == "3") & (df["TP_SITUACAO_FUNCIONAMENTO"] == "1")]
    log(len(df), "active municipal schools in São Bernardo do Campo")
    int_cols = [c for c in df.columns if re.fullmatch(r"QT_MAT_(INF|FUND)(_[A-Z]+)?_INT", c)]
    if not int_cols:
        int_cols = [c for c in df.columns if c.startswith("QT_MAT_") and c.endswith("_INT")]
    log("full-time enrolment columns:", ", ".join(int_cols) or "none found")

    out = []
    for _, r in df.iterrows():
        g = lambda c, d=0: num(r.get(c), d)
        mat = g("QT_MAT_BAS")
        # totals (QT_MAT_INF_INT, QT_MAT_FUND_INT) when present, otherwise their parts (QT_MAT_INF_CRE_INT ...)
        totals = [c for c in int_cols if re.fullmatch(r"QT_MAT_(INF|FUND)_INT", c)]
        mat_int = sum(g(c) for c in (totals or int_cols))
        addr = " ".join(x for x in [str(r.get("DS_ENDERECO") or "").title(), str(r.get("NU_ENDERECO") or "")] if x and x != "nan")
        out.append({
            "id": r["CO_ENTIDADE"],
            "nome": str(r["NO_ENTIDADE"]).strip(),
            "endereco": addr.strip(),
            "bairro": str(r.get("NO_BAIRRO") or "").title().strip(),
            "cep": re.sub(r"\D", "", str(r.get("CO_CEP") or "")).zfill(8),
            "zona": "rural" if r.get("TP_LOCALIZACAO") == "2" else "urbana",
            "salas": int(g("QT_SALAS_UTILIZADAS", g("QT_SALAS_EXISTENTES"))),
            "docentes": int(g("QT_DOC_BAS")),
            "turmas": int(g("QT_TUR_BAS")),
            "matriculas": int(mat),
            "pctIntegral": round(100 * mat_int / mat, 1) if mat else 0,
            "creche": r.get("IN_INF_CRE") == "1",
            "pre": r.get("IN_INF_PRE") == "1",
            "fundAI": r.get("IN_FUND_AI") == "1",
            "fundAF": r.get("IN_FUND_AF") == "1",
            "eja": r.get("IN_EJA") == "1",
            "especial": r.get("IN_ESP_EXCLUSIVA") == "1",
        })
    for s in out:
        s["integral"] = s["pctIntegral"] >= 50
        s["soCreche"] = s["creche"] and not (s["pre"] or s["fundAI"] or s["fundAF"])
    return out


# ----------------------------------------------------------------------------------------------- Ideb / Inse
def find_header_row(name, data, key="ID_ESCOLA"):
    import pandas as pd
    raw = pd.read_excel(io.BytesIO(data), header=None, nrows=20) if name.lower().endswith(("xlsx", "xls")) else None
    if raw is None:
        return 0
    for i, row in raw.iterrows():
        if any(str(v).strip().upper() in (key, "CO_ENTIDADE", "ID_ESCOLA") for v in row.values):
            return i
    return 9


def load_ideb(url: str, label: str):
    try:
        name, data = open_table(fetch(url), r"\.(xlsx|csv)$")
    except Exception as e:  # noqa: BLE001
        log(f"Ideb {label} skipped:", e)
        return {}
    hdr = find_header_row(name, data)
    df = read_any(name, data, header=hdr) if name.lower().endswith(("xlsx", "xls")) else read_any(name, data)
    df.columns = [str(c).strip().upper() for c in df.columns]
    idc = next(c for c in df.columns if c in ("ID_ESCOLA", "CO_ENTIDADE"))
    col = next((c for c in df.columns if re.fullmatch(r"VL_OBSERVADO_2023", c)), None)
    if not col:
        log(f"Ideb {label}: column VL_OBSERVADO_2023 not found; columns: {list(df.columns)[:40]}")
        return {}
    res = {}
    for _, r in df.iterrows():
        v = num(r[col])
        if v is not None:
            res[str(r[idc]).split(".")[0]] = v
    log(f"Ideb {label}: {len(res)} schools with a 2023 result")
    return res


def load_inse(url: str):
    try:
        name, data = open_table(fetch(url), r"\.(xlsx|csv)$")
    except Exception as e:  # noqa: BLE001
        log("Inse skipped:", e)
        return {}
    df = read_any(name, data, header=find_header_row(name, data)) if name.lower().endswith(("xlsx", "xls")) else read_any(name, data)
    df.columns = [str(c).strip().upper() for c in df.columns]
    idc = next((c for c in df.columns if c in ("ID_ESCOLA", "CO_ENTIDADE", "CO_ESCOLA")), None)
    vc = next((c for c in df.columns if c in ("MEDIA_INSE", "INSE_VALOR_ABSOLUTO", "VL_INSE")), None)
    nc = next((c for c in df.columns if c in ("INSE_CLASSIFICACAO", "NIVEL_SOCIO_ECONOMICO", "NU_NIVEL_INSE")), None)
    if not idc or not vc:
        log("Inse: id/value columns not found; columns:", list(df.columns)[:40])
        return {}
    res = {}
    for _, r in df.iterrows():
        v = num(r[vc])
        if v is not None:
            lv = str(r[nc]).strip() if nc else ""
            m = re.search(r"\d", lv)
            res[str(r[idc]).split(".")[0]] = {"inse": round(v, 2), "inseNivel": int(m.group()) if m else None}
    log(f"Inse: {len(res)} schools")
    return res


# ----------------------------------------------------------------------------------------------- geocoding
def geocode(schools, key: str | None):
    cache_path = HERE / "geocode_cache.json"
    cache = json.loads(cache_path.read_text("utf-8")) if cache_path.exists() else {}
    w, s_, e, n = SBC_BBOX
    inside = lambda la, lo: s_ <= la <= n and w <= lo <= e
    for s in schools:
        if s["id"] in cache and not (key and str(cache[s["id"]][2]).startswith("osm")):
            s["lat"], s["lon"], s["geo"] = cache[s["id"]]
            continue
        if not key:
            if osm_geocode(s, inside):
                cache[s["id"]] = [s["lat"], s["lon"], s["geo"]]
            continue
        cep = f"{s['cep'][:5]}-{s['cep'][5:]}"
        tries = [f"{s['endereco']}, {s['bairro']}, São Bernardo do Campo, SP, {cep}", f"{cep}, São Bernardo do Campo, SP", f"{s['nome']}, São Bernardo do Campo"]
        for q, how in zip(tries, ("address", "cep", "name")):
            u = "https://atlas.microsoft.com/search/address/json?" + urllib.parse.urlencode(
                {"api-version": "1.0", "query": q, "countrySet": "BR", "limit": 1, "language": "pt-BR",
                 "lat": SBC_CENTER[0], "lon": SBC_CENTER[1], "radius": 30000, "subscription-key": key})
            try:
                with urllib.request.urlopen(u, timeout=30) as r:
                    res = json.load(r).get("results") or []
            except Exception as ex:  # noqa: BLE001
                log("geocode error", s["id"], ex)
                res = []
            if res and inside(res[0]["position"]["lat"], res[0]["position"]["lon"]):
                p = res[0]["position"]
                cache[s["id"]] = [round(p["lat"], 6), round(p["lon"], 6), how]
                s["lat"], s["lon"], s["geo"] = cache[s["id"]]
                break
            time.sleep(0.15)
    cache_path.write_text(json.dumps(cache, ensure_ascii=False, indent=0), "utf-8")
    missing = [s["nome"] for s in schools if "lat" not in s]
    if missing:
        log(f"{len(missing)} schools not geocoded (overrides.csv may still place them):", "; ".join(missing[:15]))


def osm_geocode(s, inside) -> bool:
    """Fallback without AZURE_MAPS_KEY: OpenStreetMap Nominatim (public addresses only, 1 request per second).
    Results are cached with geo "osm-*" and replaced by Azure Maps on the next run that has a key."""
    cep = f"{s['cep'][:5]}-{s['cep'][5:]}"
    w, so, e, n = SBC_BBOX
    tries = [
        ({"street": s["endereco"], "city": "São Bernardo do Campo", "state": "SP", "country": "Brasil"}, "osm-address"),
        ({"q": f"{s['nome']}, São Bernardo do Campo"}, "osm-name"),
        ({"postalcode": cep, "country": "Brasil"}, "osm-cep"),
    ]
    for params, how in tries:
        u = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode(
            {**params, "format": "jsonv2", "limit": 1, "viewbox": f"{w},{n},{e},{so}", "bounded": 1})
        try:
            req = urllib.request.Request(u, headers={"User-Agent": "remocao-sbc-pipeline/1.0 (open data build)"})
            with urllib.request.urlopen(req, timeout=30) as r:
                res = json.load(r)
        except Exception as ex:  # noqa: BLE001
            log("osm geocode error", s["id"], ex)
            res = []
        time.sleep(1.1)
        if res and inside(float(res[0]["lat"]), float(res[0]["lon"])):
            s["lat"], s["lon"], s["geo"] = round(float(res[0]["lat"]), 6), round(float(res[0]["lon"]), 6), how
            return True
    return False


def apply_overrides(schools):
    p = HERE / "overrides.csv"
    if not p.exists():
        return
    by = {s["id"]: s for s in schools}
    with open(p, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            s = by.get((row.get("id") or "").strip())
            if not s:
                continue
            if (row.get("regiao") or "").strip().isdigit():
                s["regiao"] = int(row["regiao"])
            if row.get("pos_balsa") in ("0", "1"):
                s["posBalsa"] = row["pos_balsa"] == "1"
            if row.get("lat") and row.get("lon"):
                s["lat"], s["lon"], s["geo"] = float(row["lat"]), float(row["lon"]), "manual"


# ----------------------------------------------------------------------------------------------- IBGE census tracts
def build_tracts(args):
    """Census tracts of São Bernardo do Campo with income and literacy (Censo 2022)."""
    try:
        import geopandas as gpd
        import pandas as pd
    except ImportError:
        log("geopandas not installed: setores.geojson skipped (pip install geopandas)")
        return None
    malha = fetch(args.setores_malha)
    gdf = gpd.read_file(f"zip://{malha}" if malha.suffix == ".zip" else malha)
    cd_mun = next(c for c in gdf.columns if c.upper() in ("CD_MUN", "CD_GEOCODM"))
    gdf = gdf[gdf[cd_mun].astype(str) == IBGE_SBC].copy()
    cd = next(c for c in gdf.columns if c.upper() in ("CD_SETOR", "CD_GEOCODI"))
    gdf["CD_SETOR"] = gdf[cd].astype(str).str.replace(r"\D", "", regex=True)
    log(len(gdf), "census tracts in São Bernardo do Campo")

    def agg(url, label):
        """Rows of São Bernardo do Campo only; the national tables are read in chunks (they are hundreds of MB)."""
        try:
            path = fetch(url)
        except Exception as e:  # noqa: BLE001
            log(f"tracts {label} skipped:", e)
            return None
        if path.suffix.lower() == ".zip":
            z = zipfile.ZipFile(path)
            names = sorted((n for n in z.namelist() if n.lower().endswith(".csv")), key=len)
            if not names:
                log(f"tracts {label} skipped: no csv in {path.name}")
                return None
            opener = lambda: z.open(names[0])
        else:
            opener = lambda: open(path, "rb")
        with opener() as f:
            head = f.readline().decode("latin-1")
        sep = max([";", ",", "	"], key=head.count)
        parts = []
        with opener() as f:
            for ch in pd.read_csv(f, sep=sep, encoding="latin-1", dtype=str, chunksize=200_000):
                ch.columns = [c.strip().strip('"') for c in ch.columns]
                k = next(c for c in ch.columns if c.upper() == "CD_SETOR")
                ch["CD_SETOR"] = ch[k].astype(str).str.replace(r"\D", "", regex=True)
                parts.append(ch[ch["CD_SETOR"].str.startswith(IBGE_SBC)])
        df = pd.concat(parts)
        log(f"tracts {label}: {len(df)} rows of São Bernardo do Campo in {path.name}")
        return df

    def col(df, expr):
        """A column, or the sum of columns written as V00900+V00901 (case ignored); None when one is missing."""
        cols = [next((c for c in df.columns if c.lower() == x.strip().lower()), None) for x in expr.split("+")]
        if not all(cols):
            log(f"column(s) {expr} not found; columns: {list(df.columns)[:30]}")
            return None
        return sum(df[c].map(lambda v: num(v, float("nan"))) for c in cols)

    props = pd.DataFrame({"CD_SETOR": gdf["CD_SETOR"]})
    bas = agg(args.setores_basico, "basic")
    if bas is not None and (v := col(bas, args.col_pop)) is not None:
        props = props.merge(bas.assign(pop=v)[["CD_SETOR", "pop"]], how="left")
    alf = agg(args.setores_alfab, "literacy")
    if alf is not None:
        a, t = col(alf, args.col_alfab), col(alf, args.col_pop15)
        if a is not None and t is not None:
            alf["alfab"] = a / t.where(t > 0) * 100
            props = props.merge(alf[["CD_SETOR", "alfab"]], how="left")
    ren = agg(args.setores_renda, "income")
    if ren is not None and (v := col(ren, args.col_renda)) is not None:
        props = props.merge(ren.assign(renda=v)[["CD_SETOR", "renda"]], how="left")
    nb = next((c for c in gdf.columns if c.upper() == "NM_BAIRRO"), None)  # IBGE 2022 neighbourhood, used for the crime layer
    gdf["bairro"] = gdf[nb].astype(str).str.strip().replace({"": None, "None": None, "nan": None}) if nb else None
    gdf = gdf[["CD_SETOR", "bairro", "geometry"]].merge(props, how="left").to_crs(4326)
    gdf["geometry"] = gdf.geometry.simplify(0.00008, preserve_topology=True)
    for c in ("pop", "alfab", "renda"):
        if c in gdf:
            gdf[c] = gdf[c].map(lambda v: None if num(v) is None else round(num(v), 1))
    return gdf


# ----------------------------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for k, v in DEFAULTS.items():
        ap.add_argument("--" + k.replace("_", "-"), default=v, help=f"URL or local file (default: {v})")
    ap.add_argument("--col-pop", default="V0001", help="column with residents in the basic tract table (V0001 Total de pessoas)")
    ap.add_argument("--col-pop15", default="V00900+V00901", help="residents aged 15+ in the literacy table; a+b sums columns (V00900 sabe ler e escrever + V00901 não sabe)")
    ap.add_argument("--col-alfab", default="V00900", help="literate residents aged 15+ in the literacy table (V00900 15 anos ou mais, sabe ler e escrever)")
    ap.add_argument("--col-renda", default="V06004", help="column with the mean income of the household head in the income table")
    ap.add_argument("--inse-year", type=int, default=2023, help="reference year of the Inse file")
    ap.add_argument("--skip-tracts", action="store_true")
    ap.add_argument("--ssp", nargs="*", help="SSP-SP crime spreadsheets or folders (default: pipeline/_raw/ssp/)")
    ap.add_argument("--out", default=str(OUT), help=f"output folder (default: {OUT})")
    args = ap.parse_args()
    out = Path(args.out)

    schools = load_schools(args.censo_escolar)
    ideb_ai, ideb_af, inse = load_ideb(args.ideb_ai, "early years"), load_ideb(args.ideb_af, "final years"), load_inse(args.inse)
    for s in schools:
        if s["id"] in ideb_ai:
            s["idebAI"] = ideb_ai[s["id"]]
        if s["id"] in ideb_af:
            s["idebAF"] = ideb_af[s["id"]]
        s.update(inse.get(s["id"], {}))
        b = norm(s["bairro"]) + " " + norm(s["endereco"])
        s["posBalsa"] = any(k in b for k in POS_BALSA_BAIRROS)
    geocode(schools, os.environ.get("AZURE_MAPS_KEY"))
    apply_overrides(schools)  # coordinates first
    official = build_regions.official_regions()
    for s in schools:
        s["regiao"] = official.get(s["id"])
    apply_overrides(schools)  # explicit regions win over the SMED list

    out.mkdir(parents=True, exist_ok=True)
    tracts = None if args.skip_tracts else build_tracts(args)
    if tracts is not None:
        (out / "setores.geojson").write_text(tracts.to_json(drop_id=True, na="null"), "utf-8")
        log("wrote", out / "setores.geojson")
    if (out / "setores.geojson").exists():
        regions = build_regions.build(schools, out / "setores.geojson")
        build_regions.region_by_polygon(schools, regions)  # schools missing from the SMED list
        (out / "regioes.geojson").write_text(regions.to_json(drop_id=True, ensure_ascii=False), "utf-8")
        log("wrote", out / "regioes.geojson", len(regions), "regions")
    for s in schools:
        if s.get("regiao") == build_regions.POS_BALSA:
            s["posBalsa"] = True
    missing = [s["id"] for s in schools if s.get("regiao") is None]
    if missing:
        log("WARNING: schools without region (add them to overrides.csv):", missing)

    schools.sort(key=lambda s: s["nome"])
    (out / "escolas.json").write_text(json.dumps(schools, ensure_ascii=False, separators=(",", ":")), "utf-8")
    log("wrote", out / "escolas.json", len(schools), "schools")

    meta = {
        "built": dt.date.today().isoformat(), "demo": False,
        "sources": {k: getattr(args, k) for k in DEFAULTS},
        "years": {"censoEscolar": 2024, "ideb": 2023, "inse": args.inse_year, "censoDemografico": 2022},
        "municipio": MUNICIPIO,
        "counts": {"schools": len(schools), "geocoded": sum("lat" in s for s in schools), "tracts": 0 if tracts is None else len(tracts)},
    }
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), "utf-8")
    if (out / "setores.geojson").exists():
        build_layers.run(out, args.ssp)  # income at each school + crime by neighbourhood (SSP-SP files in _raw/ssp/)
    log("done", meta["counts"])


if __name__ == "__main__":
    main()
