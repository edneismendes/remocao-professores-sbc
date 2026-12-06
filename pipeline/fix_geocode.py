"""Re-geocode the schools that build_regions.py reports as far from their SMED region, using the address of the
SMED list (regioes_smed.csv, with house number) instead of the Censo Escolar address, and write the accepted points to
overrides.csv. Then rebuild the regions with build_regions.py.

A new point is accepted only when it lands within 2 km of another school of the same SMED region (so a street-name
match in the wrong neighbourhood is rejected again). Azure Maps is used when AZURE_MAPS_KEY is set (or found in
api/local.settings.json); otherwise OpenStreetMap Nominatim (1 request per second).

    python pipeline/remocao/fix_geocode.py            # inside the portfolio site
    python pipeline/fix_geocode.py                    # in the standalone repository
"""
from __future__ import annotations

import csv
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_regions  # noqa: E402

UA = {"User-Agent": "remocao-sbc-pipeline/1.0 (open data build)"}


def azure_key():
    if os.environ.get("AZURE_MAPS_KEY"):
        return os.environ["AZURE_MAPS_KEY"]
    for p in (HERE.parents[1] / "api" / "local.settings.json", HERE.parent / "api" / "local.settings.json"):
        if p.exists():
            v = json.loads(p.read_text("utf-8")).get("Values", {})
            if v.get("AZURE_MAPS_KEY"):
                return v["AZURE_MAPS_KEY"]
    return None


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return json.load(r)


def candidates(addr, bairro, key):
    q = f"{addr}, {bairro}, São Bernardo do Campo, SP, Brasil"
    out = []
    if key:
        j = get("https://atlas.microsoft.com/search/address/json?" + urllib.parse.urlencode(
            {"api-version": "1.0", "subscription-key": key, "query": q, "countrySet": "BR", "limit": 5, "lat": -23.70, "lon": -46.56, "radius": 30000}))
        out += [(r["position"]["lat"], r["position"]["lon"], "azure-smed") for r in j.get("results", [])]
    for query in (q, f"{addr}, São Bernardo do Campo, SP, Brasil"):
        time.sleep(1.1)
        try:
            j = get("https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode({"q": query, "format": "json", "limit": 5, "countrycodes": "br"}))
        except Exception as ex:  # noqa: BLE001
            print("  nominatim error", ex)
            j = []
        out += [(float(r["lat"]), float(r["lon"]), "osm-smed") for r in j]
    return out


def dist_m(a, b):
    return math.hypot((a[0] - b[0]) * 111_320, (a[1] - b[1]) * 111_320 * math.cos(math.radians(a[0])))


def main():
    data = build_regions.OUT
    schools = json.loads((data / "escolas.json").read_text("utf-8"))
    located = [s for s in schools if s.get("lat") is not None and isinstance(s.get("regiao"), int)]
    bad = set(build_regions.suspect_locations(located))
    if not bad:
        print("no suspect locations")
        return
    smed = {r["id_inep"]: r for r in csv.DictReader(open(HERE / "regioes_smed.csv", encoding="utf-8")) if r["id_inep"]}
    key = azure_key()
    print("geocoder:", "Azure Maps + Nominatim" if key else "Nominatim only")
    fixes = {}
    for s in located:
        if s["id"] not in bad:
            continue
        row = smed[s["id"]]
        peers = [(o["lat"], o["lon"]) for o in located if o["regiao"] == s["regiao"] and o["id"] not in bad]
        best = None
        for lat, lon, how in candidates(row["endereco"].replace(",", " "), row["bairro"], key):
            d = min(dist_m((lat, lon), p) for p in peers) if peers else 0
            if d <= 2000 and (best is None or d < best[3]):
                best = (lat, lon, how, d)
        if best:
            fixes[s["id"]] = best
            print(f"OK   {s['id']} {s['nome']}: {best[0]:.6f},{best[1]:.6f} ({best[2]}, {best[3]:.0f} m from its region)")
        else:
            print(f"MISS {s['id']} {s['nome']} ({row['endereco']}, {row['bairro']}): no point near region {s['regiao']}")

    p = HERE / "overrides.csv"
    rows = list(csv.DictReader(open(p, encoding="utf-8"))) if p.exists() else []
    fields = ["id", "regiao", "pos_balsa", "lat", "lon", "obs"]
    by = {r["id"]: r for r in rows}
    for i, (lat, lon, how, _) in fixes.items():
        r = by.setdefault(i, {"id": i, "regiao": "", "pos_balsa": "", "obs": ""})
        r["lat"], r["lon"] = f"{lat:.6f}", f"{lon:.6f}"
        r["obs"] = f"{smed[i]['endereco']} ({smed[i]['bairro']}) - endereço da lista SMED, {how}"
        if r not in rows:
            rows.append(r)
    with open(p, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
    for s in schools:  # apply now, so the regions can be rebuilt without rerunning the whole pipeline
        if s["id"] in fixes:
            s["lat"], s["lon"], s["geo"] = round(fixes[s["id"]][0], 6), round(fixes[s["id"]][1], 6), "manual"
    (data / "escolas.json").write_text(json.dumps(schools, ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"{len(fixes)}/{len(bad)} fixed; now run build_regions.py")


if __name__ == "__main__":
    main()
