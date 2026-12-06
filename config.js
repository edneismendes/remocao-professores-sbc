/* Runtime settings. No keys live here: the Azure Maps key and the Foundry credentials stay in the
   server settings (AZURE_MAPS_KEY, FOUNDRY_ENDPOINT, FOUNDRY_DEPLOYMENT, FOUNDRY_API_KEY) and reach the page
   only through the two API routes below (see api/ and README). */
window.REMOCAO_CONFIG = {
  mapsConfigUrl: '/api/maps-config',   // GET  -> { key }
  rankUrl: '/api/remocao-rank',        // POST -> { order: [ids], notes: { id: text }, summary }
  dataUrl: 'data/',                   // escolas.json, meta.json, setores.geojson, regioes.geojson
  backUrl: 'https://edneimendes.com.br/',  // link of the back button
  // Municipal context shown on the right (INEP / QEdu panels supplied by the author; update when new results come out)
  city: {
    alfa: { pct: 65.0, meta: 64.0, participacao: 86.9, matriculas: 8119 },
    ideb: { n: 6.93, p: 0.98, ideb: 6.8 }
  }
};
