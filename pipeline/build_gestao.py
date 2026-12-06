"""School management and HTPC layer of the teacher-transfer map, from teachers' own reports.

Input: pipeline/gestao.csv, one row per school (INEP code), filled by hand from the "Remoção 2026" survey that
teachers shared (a Word table: humane management, refusal of leave days, siding with families, HTPC day).
Columns:
  id                 INEP code (must exist in data/escolas.json)
  escola             school name (only to help whoever edits the file)
  humanizada         bom | medio | ruim | empty (unknown)       humane management
  gestao_muda        1 when the management team changes next year (the rating may not hold)
  indefere_abonada   nao | depende | sim | empty                refuses leave days (abonada/TRE)
  prefere_familia    nao | depende | sim | empty                sides with families in disputes
  htpc_dias          seg|ter|qua|qui|sex (several split by |)   day of the weekly HTPC meeting
  htpc_modo          online | misto | presencial | empty
  nota_pt/en/es      short neutral summary of the reports, in the three site languages (no personal names)

Writes data/gestao.json, loaded by remocao.js when present (the map works without it).
    python pipeline/build_gestao.py [--data data]
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_OUT = HERE.parents[1] / "public" / "remocao" / "data" if (HERE.parents[1] / "public" / "remocao").exists() else HERE.parent / "data"
LEVELS = {"humanizada": {"bom", "medio", "ruim"}, "indefere_abonada": {"nao", "depende", "sim"}, "prefere_familia": {"nao", "depende", "sim"}}
DAYS = {"seg", "ter", "qua", "qui", "sex"}
MODES = {"online", "misto", "presencial"}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--csv", type=Path, default=HERE / "gestao.csv")
    a = ap.parse_args()
    ids = {str(s["id"]) for s in json.loads((a.data / "escolas.json").read_text(encoding="utf-8"))}
    out, errors = {}, []
    with a.csv.open(encoding="utf-8-sig", newline="") as f:
        for n, r in enumerate(csv.DictReader(f), start=2):
            sid = (r.get("id") or "").strip()
            if sid not in ids:
                errors.append(f"line {n}: INEP code {sid!r} not in escolas.json")
                continue
            for col, ok in LEVELS.items():
                v = (r.get(col) or "").strip().lower()
                if v and v not in ok:
                    errors.append(f"line {n}: {col}={v!r}, expected one of {sorted(ok)}")
            days = [d for d in (r.get("htpc_dias") or "").lower().replace(" ", "").split("|") if d]
            if any(d not in DAYS for d in days):
                errors.append(f"line {n}: htpc_dias={r.get('htpc_dias')!r}")
            mode = (r.get("htpc_modo") or "").strip().lower()
            if mode and mode not in MODES:
                errors.append(f"line {n}: htpc_modo={mode!r}")
            rec = {
                "h": (r.get("humanizada") or "").strip().lower() or None,
                "muda": (r.get("gestao_muda") or "").strip() == "1",
                "a": (r.get("indefere_abonada") or "").strip().lower() or None,
                "f": (r.get("prefere_familia") or "").strip().lower() or None,
                "d": days,
                "mo": mode or None,
                "n": {k: (r.get("nota_" + k) or "").strip() for k in ("pt", "en", "es")},
            }
            out[sid] = rec
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    doc = {"source": "Remoção 2026 (teachers' reports)", "updated": dt.date.today().isoformat(), "schools": out}
    (a.data / "gestao.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"gestao.json: {len(out)} schools")
    return 0


if __name__ == "__main__":
    sys.exit(main())
