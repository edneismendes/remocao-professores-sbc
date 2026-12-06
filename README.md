# Teacher transfer map · São Bernardo do Campo

Every year, tenured teachers of the São Bernardo do Campo municipal school network (Brazil) can ask to move to another school in the internal transfer process (*remoção*). Each teacher hands the Education Department (Smed) a ranked list of **all** schools, from the first choice to the last. This app helps build that list.

- **Azure Maps** with every active municipal school (INEP School Census 2024), grouped by the 28 official school regions of the Education Department (SMED), with the region borders drawn on the map.
- **Filters:** region, full-time school, day care (*creche*), beyond the Billings ferry (*pós-balsa*), number of classrooms, maximum distance, minimum vacancy chance, minimum household-head income of the school's census tract, crime level of the school's neighbourhood and, from teachers' own reports, **humane management**, whether management **refuses leave days** (*abonada*), whether it **sides with families** in disputes and the **HTPC day** (weekly staff meeting).
- **Distance from home:** type your postcode (CEP); Azure Maps geocodes it and computes driving distance and time to every school (Route Matrix), and draws the route to the selected one (Route Directions, as in the [Calculate a simple route](https://github.com/Azure-Samples/AzureMapsCodeSamples/blob/main/Samples/REST%20Services/Calculate%20a%20simple%20route/Calculate%20a%20simple%20route.html) sample).
- **Vacancy chance:** an estimate built from the current number of teachers in each school (see below). Paste the official vacancy list and it switches to the real numbers.
- **Socioeconomic choropleth:** IBGE 2022 Census tracts (mean income of the household head, literacy 15+, residents), drawn like the [Create a Choropleth Map](https://github.com/Azure-Samples/AzureMapsCodeSamples/blob/main/Samples/Demos/Create%20a%20Choropleth%20Map/Create%20a%20Choropleth%20Map.html) sample.
- **Stackable layers, each with its own transparency slider:** school dots (coloured by vacancy chance, region or household-head income), the socioeconomic choropleth, the 28 official regions and **crime by neighbourhood** (SSP-SP police reports of the last 12 months, as a count or per 1,000 residents, in five levels). The crime layer is a count of registered reports, not a risk rate.
- **Indicators panel** on the right: city literacy and Ideb, totals for the filtered schools, schools by region and the selected school's details (teachers, classrooms, classes, enrolments, Ideb 2023, Inse).
- **Ranked list:** all schools ordered by your weights (close to home, vacancy chance, Ideb, size, well-rated management), or by **Azure AI Foundry** reading your criteria in plain words. Reorder by hand (drag, arrows or typing the position).
- **Excel download** with the full list, your criteria and the methodology.
- Portuguese, English and Spanish.

**Live demo:** [https://edneimendes.com.br/remocao/](https://edneimendes.com.br/remocao/)

**Stack:** plain HTML, CSS and JavaScript, no build step. Azure Maps Web SDK v3, Azure Functions (Node 20) for the key and the AI call, [ExcelJS](https://github.com/exceljs/exceljs) (MIT, vendored in `lib/`, loaded only on download), Python + pandas/geopandas for the data pipeline.

> Personal project, not affiliated with the São Bernardo do Campo City Hall. Always check your list against the official ordinance before sending it.

## Quick start

```bash
python3 -m http.server 8000   # list, filters and Excel work without the map
```

For the map and the AI, run it with the API through the [Static Web Apps CLI](https://learn.microsoft.com/azure/static-web-apps/static-web-apps-cli-overview) and an `api/local.settings.json`:

```json
{
  "IsEncrypted": false,
  "Values": {
    "FUNCTIONS_WORKER_RUNTIME": "node",
    "AzureWebJobsStorage": "",
    "AZURE_MAPS_KEY": "<Azure Maps key>",
    "FOUNDRY_ENDPOINT": "https://<resource>.openai.azure.com",
    "FOUNDRY_DEPLOYMENT": "<chat model deployment>",
    "FOUNDRY_API_KEY": "<Foundry key>"
  }
}
```

```bash
cd api && npm install && cd ..
npx @azure/static-web-apps-cli start . --api-location api
```

Keys never live in the code: the API reads environment variables. Locally, use `api/local.settings.json` (already in `.gitignore`); on Azure Static Web Apps, set them under *Environment variables*. Without Foundry settings the AI button falls back to the weight-based order.

## Data

```bash
pip install -r pipeline/requirements.txt
AZURE_MAPS_KEY=... python pipeline/build_data.py      # writes data/escolas.json, data/setores.geojson, data/regioes.geojson, data/meta.json
```

| Source | Used for |
| --- | --- |
| INEP, Censo Escolar 2024 (school microdata) | schools, address, classrooms, teachers, classes, enrolments, full-time share, stages |
| INEP, Ideb 2023 by school | school quality indicator |
| INEP, Inse 2023 by school | school socioeconomic level (method in the Inse Saeb 2021 technical note) |
| SSP-SP, police reports (*boletins de ocorrência*, Transparência > SP Dados Criminais, [SPDadosCriminais_<year>.xlsx](https://www.ssp.sp.gov.br/assets/estatistica/transparencia/spDados/)) | crime by neighbourhood, last 12 complete months (`pipeline/build_layers.py`, files in `pipeline/_raw/ssp/`) |
| Teachers' reports, survey *Remoção 2026* (Word table shared by teachers) | management and HTPC of the schools they know, transcribed by hand into `pipeline/gestao.csv` as levels plus a short neutral note in pt/en/es (`pipeline/build_gestao.py` → `data/gestao.json`). Unofficial opinions; schools without reports are left out of the "good only" filters and count as neutral in the ranking |
| IBGE, Censo Demográfico 2022 by census tract | choropleth (the 2022 Census is the latest population census; there is no 2024 census) |
| Azure Maps Search (OpenStreetMap Nominatim as fallback when no key is set) | school coordinates (cached in `pipeline/geocode_cache.json`; `osm-*` entries are redone with Azure when the key is present) |

Regions come from the SMED list *Lista das Unidades Escolares por Região* (28 regions), transcribed in `pipeline/regioes_smed.csv`; `pipeline/build_regions.py` turns it into `data/regioes.geojson` (see the [data pipeline](docs/wiki/Data-pipeline.md) page). Manual fixes (region number, beyond-the-ferry flag, coordinates) go to `pipeline/overrides.csv` and always win. Without `data/escolas.json` the page shows synthetic demo points and says so.

## Vacancy chance (own indicator)

The official vacancy list only comes out with each year's ordinance, so the app estimates it:

- expected openings = current teachers × turnover (8% a year; ×1.6 beyond the ferry, ×1.3 in region 26 Estoril/Riacho/Finco, ×1.1 in full-time schools);
- demand = 1 + 0.35 × Inse z-score + 0.3 for region 7 Centro − 0.4 beyond the ferry (clamped to 0.4–2.5);
- chance = 1 − e^(−expected openings ÷ (2.5 × demand)).

With the official list pasted in (`INEP code; vacancies` or `school name; vacancies`), chance = 1 − e^(−1.2 × vacancies ÷ demand). The parameters live in `chance()` in `remocao.js`.

## Project layout

| Path | What it does |
| --- | --- |
| `index.html`, `remocao.css` | Page and liquid-glass layout (palette `#011C40 #035AA6 #05AFF2 #05C7F2 #05DBF2`) |
| `remocao.js` | Map, filters, routes, vacancy chance, ranking, Excel |
| `i18n.js` | Texts in pt / en / es |
| `config.js` | API routes and city indicators (no keys) |
| `api/src/functions/` | `maps-config` (Azure Maps key) and `remocao-rank` (Foundry) |
| `pipeline/build_data.py` | Builds `data/` from INEP and IBGE open data |
| `pipeline/build_layers.py` | Income at each school and crime by neighbourhood (`data/bairros.geojson`) |
| `pipeline/build_gestao.py`, `pipeline/gestao.csv` | Management and HTPC from teachers' reports (`data/gestao.json`) |
| `pipeline/build_regions.py`, `pipeline/regioes_smed.csv` | Official SMED school regions and their polygons (`data/regioes.geojson`) |

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; every change reaches `main` through a pull request reviewed by the maintainer. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md) and report vulnerabilities as described in [SECURITY.md](SECURITY.md).

More detail lives in the [wiki](https://github.com/edneismendes/remocao-professores-sbc/wiki).

## License

[MIT](LICENSE) © Ednei Mendes · [edneimendes.com.br](https://edneimendes.com.br)
