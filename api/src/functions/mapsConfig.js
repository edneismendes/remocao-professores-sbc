const { app } = require('@azure/functions');

// Returns the Azure Maps key to the browser. Azure Maps keys are meant for client use,
// but restrict spend with a budget alert. Upgrade path: issue a short-lived SAS token instead.
app.http('maps-config', {
  route: 'maps-config',
  methods: ['GET'],
  authLevel: 'anonymous',
  handler: async () => {
    const key = process.env.AZURE_MAPS_KEY;
    if (!key) return { status: 503, jsonBody: { error: 'maps not configured' } };
    return { jsonBody: { key }, headers: { 'cache-control': 'no-store' } };
  },
});
