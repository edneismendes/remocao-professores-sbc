const { app } = require('@azure/functions');

// Foundry ranking for the São Bernardo do Campo teacher-transfer map (/remocao/).
// The browser sends every school with the numbers it shows (distance, vacancy chance, Ideb...) plus the teacher's
// filters, weights and free-text criteria; the model returns the full order with a short note per school.
// Credentials come only from app settings: FOUNDRY_ENDPOINT, FOUNDRY_DEPLOYMENT, FOUNDRY_API_KEY.

const LANG = { en: 'English', pt: 'Brazilian Portuguese', es: 'Spanish' };

const SYSTEM = (lang) => `You help a municipal teacher in São Bernardo do Campo (Brazil) build the ranked list of schools for the annual internal transfer ("remoção"). The teacher must rank ALL schools, from 1 to the last.
You receive JSON with the teacher's criteria (free text, may be empty), weights from 0 to 5 (dist = closeness to home, prob = vacancy chance, ideb = school Ideb, size = more classrooms, gestao = well-rated school management), filters, and one entry per school: id, name, region, km and min (driving distance and time from home, null if unknown), chance (estimated vacancy chance in %, an estimate, not official), ideb, inse (school socioeconomic index), fullTime, dayCare, dayCareOnly, afterFerry (beyond the Billings ferry), classrooms, teachers, income (mean income of household heads in the school's census tract, R$), crimeLevel (1 very low to 5 very high: police reports in the school's neighbourhood, a count of reports, not a risk rate; null if unknown), management (teachers' unofficial reports, null for most schools: humane = bom/medio/ruim, changing = the team changes next year, refusesLeave = whether management refuses leave days 'abonada' nao/depende/sim, sidesWithFamilies = nao/depende/sim, htpcDays = weekday(s) of the weekly HTPC meeting seg/ter/qua/qui/sex, htpcMode, note), stages, match (meets the filters), ruleRank (order from the weights).
Reply with ONLY minified JSON, no markdown: {"summary": string, "order": [id, ...], "notes": {"id": string}}.
Rules: "order" must contain every id exactly once. Schools with match=true come before match=false unless the free-text criteria clearly say otherwise. Start from ruleRank and move schools only when the free-text criteria justify it. Write "summary" (at most 60 words) and notes in ${LANG[lang] || 'Brazilian Portuguese'}; give notes (at most 14 words, factual, from the numbers) only for the first 15 schools. Remind in the summary that the vacancy chance is an estimate and the official vacancy list prevails. Never invent data or rules of the official process.`;

const clean = (v, n) => String(v ?? '').slice(0, n);
const numOrNull = v => (Number.isFinite(+v) && v !== null && v !== '' ? +v : null);
const mgmt = m => (m && typeof m === 'object' ? {
  humane: clean(m.humane, 8) || null, changing: !!m.changing, refusesLeave: clean(m.refusesLeave, 8) || null, sidesWithFamilies: clean(m.sidesWithFamilies, 8) || null,
  htpcDays: clean(m.htpcDays, 24), htpcMode: clean(m.htpcMode, 12) || null, note: clean(m.note, 300),
} : null);

function input(b) {
  const schools = (Array.isArray(b.schools) ? b.schools : []).slice(0, 400).map(s => ({
    id: clean(s.id, 16), name: clean(s.name, 70), region: clean(s.region, 24), km: numOrNull(s.km), min: numOrNull(s.min), chance: numOrNull(s.chance),
    ideb: numOrNull(s.ideb), inse: numOrNull(s.inse), fullTime: !!s.fullTime, dayCare: !!s.dayCare, dayCareOnly: !!s.dayCareOnly, afterFerry: !!s.afterFerry,
    classrooms: numOrNull(s.classrooms), teachers: numOrNull(s.teachers), income: numOrNull(s.income), crimeLevel: numOrNull(s.crimeLevel), management: mgmt(s.management), stages: clean(s.stages, 40), match: !!s.match, ruleRank: numOrNull(s.ruleRank),
  }));
  const w = b.weights || {};
  return { schools, payload: JSON.stringify({
    criteria: clean(b.criteria, 400),
    weights: { dist: numOrNull(w.dist), prob: numOrNull(w.prob), ideb: numOrNull(w.ideb), size: numOrNull(w.size), gestao: numOrNull(w.gestao) },
    filters: JSON.parse(JSON.stringify(b.filters || {}, (k, v) => (typeof v === 'string' ? v.slice(0, 40) : v))),
    schools,
  }) };
}

const hits = new Map();
function limited(ip) {
  const now = Date.now(), w = (hits.get(ip) || []).filter(t => now - t < 60_000);
  w.push(now); hits.set(ip, w);
  return w.length > 4;
}

app.http('remocao-rank', {
  route: 'remocao-rank',
  methods: ['POST'],
  authLevel: 'anonymous',
  handler: async (req, c) => {
    const { FOUNDRY_ENDPOINT, FOUNDRY_DEPLOYMENT, FOUNDRY_API_KEY } = process.env;
    if (!FOUNDRY_ENDPOINT || !FOUNDRY_DEPLOYMENT || !FOUNDRY_API_KEY) return { status: 503, jsonBody: { error: 'assistant not configured' } };
    if (limited(req.headers.get('x-forwarded-for') || 'anon')) return { status: 429, jsonBody: { error: 'slow down' } };
    let body;
    try { body = await req.json(); } catch { return { status: 400, jsonBody: { error: 'bad json' } }; }
    const { schools, payload } = input(body);
    if (!schools.length) return { status: 400, jsonBody: { error: 'no schools' } };
    const lang = LANG[body.lang] ? body.lang : 'pt';

    const url = `${FOUNDRY_ENDPOINT.replace(/\/$/, '')}/openai/deployments/${encodeURIComponent(FOUNDRY_DEPLOYMENT)}/chat/completions?api-version=2025-04-01-preview`;
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'api-key': FOUNDRY_API_KEY },
        body: JSON.stringify({
          messages: [{ role: 'system', content: SYSTEM(lang) }, { role: 'user', content: payload }],
          max_completion_tokens: 6000,
          response_format: { type: 'json_object' },
        }),
      });
      if (!r.ok) { c.error('foundry', r.status); return { status: 502, jsonBody: { error: 'upstream' } }; }
      const j = await r.json();
      const txt = (j.choices?.[0]?.message?.content || '').replace(/^```(json)?|```$/g, '').trim();
      let out;
      try { out = JSON.parse(txt); } catch { return { status: 502, jsonBody: { error: 'bad model output' } }; }
      const ids = new Set(schools.map(s => s.id));
      const order = [...new Set((Array.isArray(out.order) ? out.order : []).map(String).filter(id => ids.has(id)))];
      const notes = {};
      for (const [k, v] of Object.entries(out.notes || {})) if (ids.has(String(k))) notes[k] = clean(v, 160);
      return { jsonBody: { order, notes, summary: clean(out.summary, 600) } };
    } catch (e) { c.error(e); return { status: 502, jsonBody: { error: 'upstream' } }; }
  },
});
