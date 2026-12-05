# Data pipeline

`pipeline/build_data.py` downloads public files, caches them in `pipeline/_raw/` (git-ignored) and writes:

| File | Content |
| --- | --- |
| `data/escolas.json` | one record per active municipal school (`TP_DEPENDENCIA = 3`, `CO_MUNICIPIO = 3548708`) |
| `data/setores.geojson` | IBGE 2022 census tracts of the city with `pop`, `alfab` (% literate aged 15+) and `renda` (mean income of the household head), simplified |
| `data/meta.json` | sources, reference years, counts and build date |

## School fields

| Field | Source |
| --- | --- |
| `id`, `nome`, `endereco`, `bairro`, `cep` | Censo Escolar 2024 (`CO_ENTIDADE`, `NO_ENTIDADE`, `DS_ENDERECO`...) |
| `salas` | `QT_SALAS_UTILIZADAS` |
| `docentes`, `turmas`, `matriculas` | `QT_DOC_BAS`, `QT_TUR_BAS`, `QT_MAT_BAS` |
| `pctIntegral`, `integral` | full-time enrolments over total; `integral` when at least 50% |
| `creche`, `pre`, `fundAI`, `fundAF`, `eja`, `soCreche` | stage flags |
| `idebAI`, `idebAF` | Ideb 2023 by school |
| `inse`, `inseNivel` | Inse (Saeb) by school |
| `lat`, `lon`, `geo` | Azure Maps geocoding (address, then postcode, then name), cached; Nominatim fallback marked `osm-*` |
| `regiao`, `posBalsa` | `overrides.csv` first; otherwise neighbourhood keywords for beyond-the-ferry and a geographic fallback (Centro within 2 km of City Hall, then N/E/S/W, Riacho Grande south of the reservoir crossing) |

## Rebuilding

```bash
pip install -r pipeline/requirements.txt
AZURE_MAPS_KEY=... python pipeline/build_data.py
python pipeline/build_data.py --help    # override any URL or column when INEP / IBGE move files
```

The 2022 Census is the latest population census in Brazil, so the socioeconomic layer uses 2022 tracts.
