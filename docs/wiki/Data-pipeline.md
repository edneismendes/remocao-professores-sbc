# Data pipeline

`pipeline/build_data.py` downloads public files, caches them in `pipeline/_raw/` (git-ignored) and writes:

| File | Content |
| --- | --- |
| `data/escolas.json` | one record per active municipal school (`TP_DEPENDENCIA = 3`, `CO_MUNICIPIO = 3548708`) |
| `data/setores.geojson` | IBGE 2022 census tracts of the city with `pop`, `alfab` (% literate aged 15+) and `renda` (mean income of the household head), simplified |
| `data/regioes.geojson` | the 28 official school regions of the Education Department (SMED): `regiao` (number), `nome`, `escolas`, `area_km2`, label point `lx`/`ly` |
| `data/bairros.geojson` | neighbourhoods with `ocorrencias` (SSP-SP reports, last 12 months), `pop` (Censo 2022), `taxa` (reports per 1,000 residents, empty under 1,000 residents) and levels `nivel_n` / `nivel_t` (quintiles 1-5) |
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
| `regiao` | SMED region number (1 to 28) from `regioes_smed.csv`; `overrides.csv` wins; schools missing from the list take the region polygon they lie in |
| `renda` | mean household-head income of the census tract holding the school (nearest tract within 300 m) |
| `bairroSsp`, `crimeN`, `crimeT`, `crimeLvN`, `crimeLvT` | neighbourhood of the school and its reports, rate and levels (see below) |
| `posBalsa` | neighbourhood keywords, plus every school of region 28 (Pós Balsa); `overrides.csv` wins |

## Official regions

The source is the SMED PDF *Lista das Unidades Escolares por Região e modalidade de atendimento* (178 school units in 28 regions). It is transcribed in `pipeline/regioes_smed.csv` (region, unit, address, neighbourhood, stages) with the matching INEP code in `id_inep`, found by name and address and checked by hand: all 175 schools of the Censo Escolar 2024 are on the list; three units of the list (Eliane Gomes Quinonero, Regina Dulce Donadelli Pinto, Três Marias) have no Censo record of their own and keep `id_inep` empty.

The PDF only has a picture of the region map, so `pipeline/build_regions.py` rebuilds the polygons from the IBGE 2022 census tracts:

1. a tract that contains schools takes their region;
2. inside the large outer regions (20, 21, 22, 26, 28) traced on the PDF picture and georeferenced with the four extreme points of the city (about 0.5 km accuracy), tracts take the traced region; tracts over 1 km² are cut along the traced borders;
3. any other tract takes the region of its nearest school;
4. islands without a school of their own region join the neighbour with the longest shared border, then tracts are dissolved per region.

The southern land that the PDF leaves outside every region goes to the nearest one (28 or 26). Schools that sit far from the rest of their region while touching another one are reported as probable geocoding errors (a street name matched in the wrong neighbourhood): they keep their SMED region but do not shape the polygons; fix their coordinates in `overrides.csv`.

`build_data.py` runs this step; to redo only the regions from the current `data/` files: `python pipeline/build_regions.py`.

## Crime by neighbourhood

`pipeline/build_layers.py` reads the SSP-SP criminal-data spreadsheets (police reports with neighbourhood and coordinates) saved in `pipeline/_raw/ssp/` and keeps the São Bernardo do Campo reports of the 12 most recent complete months; a report with several offences counts once. Neighbourhood polygons are the IBGE 2022 `NM_BAIRRO` of each tract when IBGE has it; otherwise they are derived from the reports (each tract takes the neighbourhood most written in the reports located inside it). Reports are counted by coordinates, or by neighbourhood name when they have none. It is a count of registered reports: busy central and commercial areas naturally concentrate more of them, so the map also offers reports per 1,000 residents.

`build_data.py` runs this step at the end; to redo only it: `python pipeline/build_layers.py`.

## Management and HTPC (teachers' reports)

`pipeline/gestao.csv` holds, per school (INEP code), what teachers reported in the *Remoção 2026* survey: humane management (`bom` / `medio` / `ruim`), whether the team changes next year, whether management refuses leave days (*abonada*; `nao` / `depende` / `sim`), whether it sides with families in disputes (`nao` / `depende` / `sim`), the HTPC day(s) (`seg|ter|qua|qui|sex`) and format (`online` / `misto` / `presencial`), plus a short neutral note in Portuguese, English and Spanish. Free-text answers are turned into these levels by hand, and personal names are never copied. Add or edit rows and run `python pipeline/build_gestao.py`: it checks every code and value and writes `data/gestao.json`. The page works without the file.

In the app, "Avoid bad" drops only schools reported bad, "Good only" keeps only schools reported good, and the HTPC day filter drops a school only when its reported days are all outside the ticked ones. The ranking weight "well-rated management" averages the three answers (yes/no = 1, it depends = 0.5, bad = 0; unknown = 0.5; a team about to change pulls the humane-management score halfway to 0.5).

## Rebuilding

```bash
pip install -r pipeline/requirements.txt
AZURE_MAPS_KEY=... python pipeline/build_data.py
python pipeline/build_data.py --help    # override any URL or column when INEP / IBGE move files
```

The 2022 Census is the latest population census in Brazil, so the socioeconomic layer uses 2022 tracts.
