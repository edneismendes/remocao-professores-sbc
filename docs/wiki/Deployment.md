# Deployment

The app is a static site plus two Azure Functions, made for **Azure Static Web Apps**.

| Setting | Used by |
| --- | --- |
| `AZURE_MAPS_KEY` | `GET /api/maps-config`, returns the key to the browser (Azure Maps keys are client keys; set a budget alert, or move to SAS tokens / Entra ID) |
| `FOUNDRY_ENDPOINT`, `FOUNDRY_DEPLOYMENT`, `FOUNDRY_API_KEY` | `POST /api/remocao-rank`, Azure AI Foundry chat completions (JSON output) |

Set them under *Environment variables* in the Static Web App. Never commit them.

The AI function caps the input (400 schools, 400-character criteria), keeps a small per-instance rate limit, validates that every returned id exists, and the page appends any school the model left out.

Inside the author's portfolio the same files are served at `/remocao/`.
