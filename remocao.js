/* São Bernardo do Campo teacher-transfer map: municipal schools on Azure Maps, filters, driving distance from the
   teacher's postcode, an estimated vacancy chance, municipal indicators, a full ranked list (rule-based or Foundry AI)
   and an Excel export. Data contract: data/escolas.json from pipeline/build_data.py. */
(function () {
  'use strict';
  var CFG = window.REMOCAO_CONFIG, RI = window.RI, t = RI.t;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nf = function (v, d) { return v == null || isNaN(v) ? '–' : Number(v).toLocaleString(RI.locale, { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); };
  var SBC_BOUNDS = [-46.80, -23.99, -46.43, -23.62];
  var PAL = ['#011C40', '#035AA6', '#05AFF2', '#05C7F2', '#05DBF2'];
  // The 28 official school regions of the Education Department (SMED), keyed by number; names live in i18n.js.
  var REGION_ORDER = [], REGION_COLOR = {};
  for (var rn = 1; rn <= 28; rn++) { REGION_ORDER.push(String(rn)); REGION_COLOR[rn] = 'hsl(' + Math.round((rn * 137.508) % 360) + ',78%,' + (rn % 2 ? 60 : 70) + '%)'; }
  var REGION_CENTRO = '7', REGION_RIACHO = '26', REGION_POS_BALSA = '28';
  var PROB_COLOR = { low: '#035AA6', mid: '#05AFF2', high: '#05DBF2' };
  var RENDA_COLOR = ['#1E4FA8', '#2E86DE', '#05AFF2', '#05DBF2', '#C8F7FF'];   // school dots by income quintile
  var CRIME_COLOR = ['#FFE08A', '#FDB863', '#F4845F', '#E3513D', '#B5172E'];  // neighbourhoods by crime level 1-5
  var STORE = 'remocao-sbc.v1';
  var DAYS = ['seg', 'ter', 'qua', 'qui', 'sex'];
  var G_SCORE = { h: { bom: 1, medio: 0.5, ruim: 0 }, a: { nao: 1, depende: 0.5, sim: 0 }, f: { nao: 1, depende: 0.5, sim: 0 } };
  function defFilters() {
    return { regions: [], integral: 'all', creche: 'all', balsa: 'all', rooms: 0, dist: 40, prob: 0, renda: 0, crime: 'all', hum: 'all', abon: 'all', fam: 'all', htpc: [] };
  }

  var S = {
    schools: [], byId: {}, meta: {}, home: null, homeLabel: '', dist: {}, distMode: null,
    f: defFilters(),
    w: { dist: 3, prob: 3, ideb: 2, size: 0, gestao: 2 }, crit: '', order: [], notes: {}, summary: '', vagas: {}, sel: null, key: null,
    colorBy: 'prob', choro: 'off', names: true, regionsOn: true, crime: 'off',
    tr: { schools: 0, choro: 40, regions: 50, crime: 40 }   // transparency (%) of each map layer
  };

  // ------------------------------------------------------------------------------------------- persistence
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ f: S.f, w: S.w, crit: S.crit, order: S.order, notes: S.notes, summary: S.summary, vagas: S.vagas,
        home: S.home, homeLabel: S.homeLabel, colorBy: S.colorBy, choro: S.choro, regionsOn: S.regionsOn, crime: S.crime, tr: S.tr }));
    } catch (e) { /* storage full or blocked */ }
  }
  function restore() {
    var f0 = S.f, w0 = S.w;
    try { var o = JSON.parse(localStorage.getItem(STORE) || 'null'); if (o) Object.keys(o).forEach(function (k) { if (o[k] != null) S[k] = o[k]; }); } catch (e) { /* ignore */ }
    // lists saved before a filter or weight existed keep their choices and get the new ones at default
    S.f = Object.assign({}, f0, S.f); S.w = Object.assign({}, w0, S.w);
  }

  // ------------------------------------------------------------------------------------------- indicators
  var inseStats = { m: 0, sd: 1 }, idebRange = [0, 10], roomsMax = 1, rendaMax = 0, rendaStops = [1500, 2500, 4000, 6500], hasCrime = false, hasGestao = false, nGestao = 0;
  function rendaLevel(v) { var i = 0; while (i < 4 && v >= rendaStops[i]) i++; return i; }
  function crimeLevel(s) { return S.crime === 't' ? s.crimeLvT : s.crimeLvN; }
  function stats() {
    var v = S.schools.map(function (s) { return s.inse; }).filter(function (x) { return x != null; });
    if (v.length > 1) {
      var m = v.reduce(function (a, b) { return a + b; }, 0) / v.length;
      var sd = Math.sqrt(v.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / v.length) || 1;
      inseStats = { m: m, sd: sd };
    }
    var id = S.schools.map(ideb).filter(function (x) { return x != null; });
    if (id.length) idebRange = [Math.min.apply(null, id), Math.max.apply(null, id)];
    roomsMax = Math.max.apply(null, S.schools.map(function (s) { return s.salas || 0; }).concat([1]));
    var r = S.schools.map(function (s) { return s.renda; }).filter(function (x) { return x != null; }).sort(function (a, b) { return a - b; });
    rendaMax = r.length ? r[r.length - 1] : 0;
    if (r.length > 10) rendaStops = [0.2, 0.4, 0.6, 0.8].map(function (q) { return r[Math.floor(q * (r.length - 1))]; });
    hasCrime = S.schools.some(function (s) { return s.crimeLvN != null; });
    nGestao = S.schools.filter(function (s) { return s.g; }).length; hasGestao = nGestao > 0;
  }
  function ideb(s) { return s.idebAI != null ? s.idebAI : s.idebAF != null ? s.idebAF : null; }

  // Own indicator (see README): expected openings from the current teaching staff and turnover, against local demand.
  function chance(s) {
    var z = s.inse != null ? (s.inse - inseStats.m) / inseStats.sd : 0;
    var demand = Math.min(2.5, Math.max(0.4, 1 + 0.35 * z + (s.regiao === REGION_CENTRO ? 0.3 : 0) - (s.posBalsa ? 0.4 : 0)));
    if (S.vagas[s.id] != null) {
      var v = S.vagas[s.id];
      return { p: v <= 0 ? 0.02 : 1 - Math.exp(-1.2 * v / demand), expected: v, demand: demand, official: true };
    }
    var rate = 0.08 * (s.posBalsa ? 1.6 : s.regiao === REGION_RIACHO ? 1.3 : 1) * (s.integral ? 1.1 : 1);
    var exp = (s.docentes || 0) * rate;
    return { p: 1 - Math.exp(-exp / (2.5 * demand)), expected: exp, demand: demand, official: false };
  }
  function level(p) { return p >= 0.66 ? 'high' : p >= 0.4 ? 'mid' : 'low'; }

  function matches(s) {
    var f = S.f;
    if (f.regions.length && f.regions.indexOf(s.regiao) < 0) return false;
    if (f.integral !== 'all' && (f.integral === 'yes') !== !!s.integral) return false;
    if (f.creche === 'only' && !s.soCreche) return false;
    if (f.creche === 'has' && !s.creche) return false;
    if (f.creche === 'none' && s.creche) return false;
    if (f.balsa !== 'all' && (f.balsa === 'yes') !== !!s.posBalsa) return false;
    if (f.rooms && (s.salas || 0) < f.rooms) return false;
    if (S.home && f.dist < 40) { var d = S.dist[s.id]; if (!d || d.km > f.dist) return false; }
    if (f.prob && chance(s).p * 100 < f.prob) return false;
    if (f.renda && (s.renda == null || s.renda < f.renda)) return false;
    if (f.crime !== 'all' && hasCrime) { var cl = crimeLevel(s); if (cl != null && cl > +f.crime) return false; }
    if (hasGestao) {
      // teachers' reports: "avoid bad" drops only schools reported bad; "good only" keeps only schools reported good
      var g = s.g || {};
      if (!gOk(f.hum, g.h, 'ruim', 'bom') || !gOk(f.abon, g.a, 'sim', 'nao') || !gOk(f.fam, g.f, 'sim', 'nao')) return false;
      if (f.htpc.length && g.d && g.d.length && !g.d.some(function (d) { return f.htpc.indexOf(d) >= 0; })) return false;
    }
    return true;
  }

  function gOk(mode, v, bad, good) { return mode === 'notbad' ? v !== bad : mode === 'good' ? v === good : true; }
  // 0-1 from the three management answers; unknown answers count as neutral (0.5), and a team about to change
  // pulls the humane-management rating halfway back to neutral
  function gestaoScore(s) {
    var g = s.g; if (!g) return 0.5;
    var h = g.h ? G_SCORE.h[g.h] : 0.5; if (g.muda) h = (h + 0.5) / 2;
    return (h + (g.a ? G_SCORE.a[g.a] : 0.5) + (g.f ? G_SCORE.f[g.f] : 0.5)) / 3;
  }

  function score(s) {
    var w = S.w, tot = 0, sum = 0, d = S.dist[s.id];
    if (S.home && d && w.dist) {
      var maxKm = Math.max.apply(null, Object.keys(S.dist).map(function (k) { return S.dist[k].km; }).concat([1]));
      sum += w.dist * (1 - d.km / maxKm); tot += w.dist;
    }
    if (w.prob) { sum += w.prob * chance(s).p; tot += w.prob; }
    if (w.ideb) { var i = ideb(s); sum += w.ideb * (i == null ? 0.5 : (i - idebRange[0]) / ((idebRange[1] - idebRange[0]) || 1)); tot += w.ideb; }
    if (w.size) { sum += w.size * (s.salas || 0) / roomsMax; tot += w.size; }
    if (w.gestao && hasGestao) { sum += w.gestao * gestaoScore(s); tot += w.gestao; }
    return tot ? sum / tot : 0;
  }

  function ruleOrder() {
    var a = S.schools.slice().sort(function (x, y) {
      var mx = matches(x) ? 1 : 0, my = matches(y) ? 1 : 0;
      return my - mx || score(y) - score(x) || x.nome.localeCompare(y.nome);
    });
    return a.map(function (s) { return s.id; });
  }

  // ------------------------------------------------------------------------------------------- data
  function demoData() {
    // Visible only when data/escolas.json is missing: synthetic points so the interface can be tried out.
    var out = [], rnd = (function (x) { return function () { x = (x * 9301 + 49297) % 233280; return x / 233280; }; })(7);
    for (var i = 0; i < 60; i++) {
      var lat = -23.66 - rnd() * 0.14, lon = -46.62 + rnd() * 0.13, cre = rnd() < 0.3;
      out.push({ id: 'demo' + i, nome: (cre ? 'Creche Demo ' : 'EMEB Demo ') + (i + 1), endereco: 'Rua Exemplo ' + (i + 1), bairro: 'Bairro ' + (i % 9 + 1), cep: '09700000',
        lat: lat, lon: lon, salas: Math.round(4 + rnd() * 14), docentes: Math.round(8 + rnd() * 40), turmas: Math.round(6 + rnd() * 20), matriculas: Math.round(150 + rnd() * 700),
        pctIntegral: Math.round(rnd() * 100), creche: cre, soCreche: cre, pre: !cre, fundAI: !cre && rnd() < 0.8, integral: rnd() < 0.35, posBalsa: lat < -23.78 && lon < -46.56,
        idebAI: cre ? null : Math.round((5.5 + rnd() * 2) * 10) / 10, inse: Math.round((4.5 + rnd() * 1.6) * 100) / 100 });
    }
    out.forEach(function (s) { s.regiao = regionFallback(s); });
    return out;
  }
  function regionFallback(s) {
    // demo only: a rough north-to-south band per region number
    if (s.posBalsa) return REGION_POS_BALSA;
    return String(Math.min(27, Math.max(1, Math.round(1 + (-23.66 - s.lat) / 0.14 * 26))));
  }

  function load() {
    return Promise.all([
      fetch(CFG.dataUrl + 'escolas.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch(CFG.dataUrl + 'meta.json').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }),
      fetch(CFG.dataUrl + 'gestao.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (res) {
      S.schools = res[0]; S.meta = res[1] || {};
      var g = res[2] && res[2].schools || {};   // teachers' reports on management and HTPC (build_gestao.py), optional
      S.schools.forEach(function (s) { if (g[s.id]) s.g = g[s.id]; });
      S.meta.gestao = res[2] ? { source: res[2].source, updated: res[2].updated } : null;
    })
      .catch(function () { S.schools = demoData(); S.meta = { demo: true }; });
  }

  // ------------------------------------------------------------------------------------------- map
  var map, dsSchools, dsHome, dsRoute, dsTracts, tractLayer, tractLine, bubbles, labels, popup, tractsLoaded = false;
  var dsRegions, dsRegionLabels, regionFill, regionLine, regionLabel, dsCrime, crimeFill, crimeLine, crimeGeo = null, popupOnSchool = false;

  function getKey() {
    return fetch(CFG.mapsConfigUrl).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) { S.key = j.key; return j.key; });
  }

  function initMap(key) {
    map = new atlas.Map('map', {
      bounds: SBC_BOUNDS, padding: mapPad(), style: 'night', language: RI.locale, view: 'Auto',
      authOptions: { authType: 'subscriptionKey', subscriptionKey: key }
    });
    map.events.add('ready', function () {
      map.controls.add([new atlas.control.ZoomControl(), new atlas.control.StyleControl({ mapStyles: ['night', 'grayscale_dark', 'road', 'satellite_road_labels'] })], { position: 'bottom-right' });
      dsTracts = new atlas.source.DataSource();
      dsSchools = new atlas.source.DataSource();
      dsHome = new atlas.source.DataSource();
      dsRoute = new atlas.source.DataSource();
      map.sources.add([dsTracts, dsSchools, dsHome, dsRoute]);
      tractLayer = new atlas.layer.PolygonLayer(dsTracts, null, { fillOpacity: 1 - S.tr.choro / 100, fillColor: 'transparent', visible: false });
      tractLine = new atlas.layer.LineLayer(dsTracts, null, { strokeColor: 'rgba(5,219,242,0.25)', strokeWidth: 0.5, visible: false });
      map.layers.add([tractLayer, tractLine], 'labels');
      dsCrime = new atlas.source.DataSource(); map.sources.add(dsCrime);
      crimeFill = new atlas.layer.PolygonLayer(dsCrime, null, { fillColor: 'transparent', fillOpacity: 1 - S.tr.crime / 100, visible: false });
      crimeLine = new atlas.layer.LineLayer(dsCrime, null, { strokeColor: 'rgba(255,224,138,0.55)', strokeWidth: 0.8, visible: false });
      map.layers.add([crimeFill, crimeLine], 'labels');
      map.events.add('mousemove', crimeFill, function (e) {
        if (!e.shapes || !e.shapes.length || popupOnSchool) return;
        var p = e.shapes[0].getProperties ? e.shapes[0].getProperties() : e.shapes[0].properties;
        popup.setOptions({ position: e.position, content: '<div class="popup"><b>' + esc(p.nome || t('cr.noname')) + '</b>' + nf(p.ocorrencias) + ' ' + esc(t('cr.reports')) + '<br>' +
          (p.taxa != null ? nf(p.taxa, 1) + ' ' + esc(t('cr.rate')) : esc(t('cr.norate'))) + '</div>' });
        popup.open(map);
      });
      map.events.add('mouseleave', crimeFill, function () { if (!popupOnSchool) popup.close(); });
      dsRegions = new atlas.source.DataSource(); dsRegionLabels = new atlas.source.DataSource();
      map.sources.add([dsRegions, dsRegionLabels]);
      regionFill = new atlas.layer.PolygonLayer(dsRegions, null, { fillColor: ['get', 'c'], fillOpacity: 0.5, visible: false });
      regionLine = new atlas.layer.LineLayer(dsRegions, null, { strokeColor: '#FFFFFF', strokeWidth: ['interpolate', ['linear'], ['zoom'], 9, 2, 12, 3, 15, 5], visible: false });
      regionLabel = new atlas.layer.SymbolLayer(dsRegionLabels, null, { iconOptions: { image: 'none' }, minZoom: 10.5, visible: false,
        textOptions: { textField: ['step', ['zoom'], ['get', 'n'], 12.5, ['get', 'l']], size: 12, font: ['SegoeUi-Bold'], color: '#EAF6FF', haloColor: '#011C40', haloWidth: 1.6, allowOverlap: false } });
      map.layers.add([regionFill, regionLine, regionLabel], 'labels');
      loadRegions();
      map.layers.add(new atlas.layer.LineLayer(dsRoute, null, { strokeColor: '#05DBF2', strokeWidth: 5, lineJoin: 'round', lineCap: 'round' }));
      bubbles = new atlas.layer.BubbleLayer(dsSchools, null, {
        radius: ['interpolate', ['linear'], ['zoom'], 10, ['case', ['get', 'm'], 5, 3], 15, ['case', ['get', 'm'], 11, 6]],
        color: ['get', 'c'], strokeColor: ['case', ['get', 'sel'], '#ffffff', 'rgba(1,28,64,0.9)'], strokeWidth: ['case', ['get', 'sel'], 3, 1.2],
        opacity: ['case', ['get', 'm'], 0.95, 0.28], strokeOpacity: ['case', ['get', 'm'], 1, 0.3]  // scaled by the school transparency in drawSchools
      });
      labels = new atlas.layer.SymbolLayer(dsSchools, null, {
        iconOptions: { image: 'none' }, filter: ['get', 'm'], minZoom: 13,
        textOptions: { textField: ['get', 'n'], size: 11, color: '#EAF6FF', haloColor: '#011C40', haloWidth: 1.4, offset: [0, 1.3], allowOverlap: false }
      });
      map.layers.add([bubbles, labels]);
      map.layers.add(new atlas.layer.SymbolLayer(dsHome, null, { iconOptions: { image: 'marker-yellow', allowOverlap: true }, textOptions: { textField: t('home'), offset: [0, -2.6], color: '#fff', haloColor: '#011C40', haloWidth: 1.5 } }));
      popup = new atlas.Popup({ closeButton: false, pixelOffset: [0, -10] });
      map.events.add('mousemove', bubbles, function (e) {
        var p = e.shapes[0].getProperties(); map.getCanvasContainer().style.cursor = 'pointer'; popupOnSchool = true;
        popup.setOptions({ position: e.shapes[0].getCoordinates(), content: '<div class="popup"><b>' + esc(p.n) + '</b>' + esc(RI.region(p.r)) + ' · ' + nf(p.p * 100) + '% ' + esc(t('sc.prob').toLowerCase()) + '</div>' });
        popup.open(map);
      });
      map.events.add('mouseleave', bubbles, function () { map.getCanvasContainer().style.cursor = ''; popupOnSchool = false; popup.close(); });
      map.events.add('click', bubbles, function (e) { select(e.shapes[0].getProperties().id, false); });
      map.events.add('click', function (e) {
        if (e.shapes && e.shapes.length) return;
        if (!S.home || confirmMove()) setHome(e.position, coordLabel(e.position));
      });
      drawSchools(); drawHome(); setChoro(S.choro); setCrime(S.crime);
    });
  }
  function confirmMove() { return true; }

  // official SMED regions: white outline + number label, filled with the colour of the region bars (own transparency)
  var regionsGeo = null;
  function loadRegions() {
    (regionsGeo ? Promise.resolve(regionsGeo) : fetch(CFG.dataUrl + 'regioes.geojson').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }))
      .then(function (g) {
        regionsGeo = g;
        g.features.forEach(function (f) { f.properties.c = REGION_COLOR[f.properties.regiao] || '#7a8ca3'; });
        dsRegions.setShapes(g);
        dsRegionLabels.setShapes(g.features.filter(function (f) { return f.properties.lx != null; }).map(function (f) {
          return new atlas.data.Feature(new atlas.data.Point([f.properties.lx, f.properties.ly]), { n: String(f.properties.regiao), l: RI.region(String(f.properties.regiao)) });
        }));
        drawRegions();
      }).catch(function () { /* regions file missing: schools still carry their region */ });
  }
  function drawRegions() {
    if (!regionLine) return;
    var on = !!S.regionsOn, o = 1 - S.tr.regions / 100;
    regionLine.setOptions({ visible: on, strokeOpacity: Math.max(0.35, o) }); regionLabel.setOptions({ visible: on });
    regionFill.setOptions({ visible: on && o > 0, fillOpacity: o });
  }
  function coordLabel(p) { return p[1].toFixed(4) + ', ' + p[0].toFixed(4); }
  function mapPad() {
    if (innerWidth <= 860) return { top: 70, bottom: 80, left: 20, right: 20 };
    return { top: 90, bottom: 30, left: parseInt(getComputedStyle(document.documentElement).getPropertyValue('--w-left')) + 30, right: parseInt(getComputedStyle(document.documentElement).getPropertyValue('--w-right')) + 260 };
  }

  function schoolColor(s, p) {
    if (S.colorBy === 'region') return REGION_COLOR[s.regiao] || '#7a8ca3';
    if (S.colorBy === 'renda') return s.renda == null ? '#7a8ca3' : RENDA_COLOR[rendaLevel(s.renda)];
    return PROB_COLOR[level(p)];
  }
  function drawSchools() {
    if (!dsSchools) return;
    dsSchools.setShapes(S.schools.filter(function (s) { return s.lat != null; }).map(function (s) {
      var p = chance(s).p;
      return new atlas.data.Feature(new atlas.data.Point([s.lon, s.lat]), { id: s.id, n: s.nome, r: s.regiao, p: p, c: schoolColor(s, p), m: matches(s), sel: s.id === S.sel });
    }));
    labels.setOptions({ visible: S.names });
    var o = 1 - S.tr.schools / 100;
    bubbles.setOptions({ opacity: ['case', ['get', 'm'], 0.95 * o, 0.28 * o], strokeOpacity: ['case', ['get', 'm'], o, 0.3 * o] });
  }
  function drawHome() {
    if (!dsHome) return;
    dsHome.clear();
    if (S.home) dsHome.add(new atlas.data.Point(S.home));
  }

  // choropleth (same approach as the Azure Maps "Create a Choropleth Map" sample: a step expression on a polygon layer)
  var CHORO_STEPS = {
    renda: { stops: [1500, 2500, 4000, 6500], fmt: function (v) { return 'R$ ' + nf(v / 1000, 1) + 'k'; } },
    alfab: { stops: [94, 96, 97.5, 98.5], fmt: function (v) { return nf(v, 1) + '%'; } },
    pop: { stops: [300, 500, 750, 1000], fmt: function (v) { return nf(v); } }
  };
  function setChoro(kind) {
    S.choro = kind; save();
    if (tractLayer) tractLayer.setOptions({ fillOpacity: 1 - S.tr.choro / 100 });
    if (!map || !tractLayer) return legend();
    if (kind === 'off') { tractLayer.setOptions({ visible: false }); tractLine.setOptions({ visible: false }); return legend(); }
    var go = function () {
      var st = CHORO_STEPS[kind];
      if (!tractsLoaded) return legend();
      tractLayer.setOptions({ visible: true, fillColor: ['case', ['has', kind], ['step', ['get', kind], PAL[0], st.stops[0], PAL[1], st.stops[1], PAL[2], st.stops[2], PAL[3], st.stops[3], PAL[4]], 'rgba(120,140,160,0.25)'] });
      tractLine.setOptions({ visible: true });
      legend();
    };
    if (tractsLoaded) return go();
    fetch(CFG.dataUrl + 'setores.geojson').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (g) { dsTracts.add(g); tractsLoaded = true; adaptStops(g); go(); })
      .catch(function () { tractsLoaded = false; legend(true); });
  }
  function adaptStops(g) {
    // use quintiles of the real data so the five palette colours split the tracts evenly
    ['renda', 'alfab', 'pop'].forEach(function (k) {
      var v = g.features.map(function (f) { return f.properties[k]; }).filter(function (x) { return x != null && !isNaN(x); }).sort(function (a, b) { return a - b; });
      if (v.length > 20) CHORO_STEPS[k].stops = [0.2, 0.4, 0.6, 0.8].map(function (q) { return v[Math.floor(q * (v.length - 1))]; });
      var opt = document.querySelector('#choro option[value="' + k + '"]'); if (opt) opt.disabled = v.length === 0;
    });
  }
  // crime by neighbourhood (SSP-SP police reports, see build_layers.py): count or rate, coloured by level 1-5
  function setCrime(kind) {
    S.crime = kind; save();
    if (!map || !crimeFill) return renderAll();
    if (kind === 'off') { crimeFill.setOptions({ visible: false }); crimeLine.setOptions({ visible: false }); return renderAll(); }
    var go = function () {
      var k = kind === 't' ? 'nivel_t' : 'nivel_n';
      crimeFill.setOptions({ visible: true, fillOpacity: 1 - S.tr.crime / 100,
        fillColor: ['case', ['has', k], ['match', ['get', k], 1, CRIME_COLOR[0], 2, CRIME_COLOR[1], 3, CRIME_COLOR[2], 4, CRIME_COLOR[3], 5, CRIME_COLOR[4], 'rgba(120,140,160,0.25)'], 'rgba(120,140,160,0.25)'] });
      crimeLine.setOptions({ visible: true });
      renderAll();
    };
    if (crimeGeo) return go();
    fetch(CFG.dataUrl + 'bairros.geojson').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (g) { crimeGeo = g; dsCrime.add(g); go(); })
      .catch(function () { crimeGeo = null; renderAll(); });
  }

  function legend(missing) {
    var h = '';
    if (S.colorBy === 'prob') {
      h += '<div><span class="lbl">' + esc(t('leg.prob')) + '</span><div class="cats">' + ['low', 'mid', 'high'].map(function (l) {
        return '<span><i class="dot" style="background:' + PROB_COLOR[l] + '"></i>' + esc(t('lv.' + l)) + '</span>'; }).join('') + '</div></div>';
    } else if (S.colorBy === 'renda') {
      h += '<div><span class="lbl">' + esc(t('leg.renda')) + '</span><div class="ramp">' + RENDA_COLOR.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') +
        '</div><div class="ticks">' + rendaStops.map(function (v) { return '<span>R$ ' + nf(v / 1000, 1) + 'k</span>'; }).join('') + '</div></div>';
    } else {
      h += '<div><span class="lbl">' + esc(t('leg.regions')) + '</span><div class="cats regs">' + REGION_ORDER.map(function (r) { return '<span title="' + esc(RI.region(r)) + '"><i class="dot" style="background:' + REGION_COLOR[r] + '"></i>' + esc(RI.region(r)) + '</span>'; }).join('') + '</div></div>';
    }
    if (S.choro !== 'off') {
      if (missing) h += '<span class="hint">' + esc(t('m.ch.none')) + '</span>';
      else if (tractsLoaded) {
        var st = CHORO_STEPS[S.choro];
        h += '<div><span class="lbl">' + esc(t('m.ch.' + S.choro)) + '</span><div class="ramp">' + PAL.map(function (c) { return '<i style="background:' + c + '"></i>'; }).join('') +
          '</div><div class="ticks">' + st.stops.map(function (v) { return '<span>' + esc(st.fmt(v)) + '</span>'; }).join('') + '</div></div>';
      }
    }
    if (S.crime !== 'off' && crimeGeo) {
      var cm = S.meta.crime || {};
      h += '<div><span class="lbl">' + esc(t('leg.crime', { m: t('m.cr.' + S.crime), a: cm.from || '', b: cm.to || '' })) + '</span><div class="cats">' +
        CRIME_COLOR.map(function (c, i) { return '<span><i class="dot" style="background:' + c + '"></i>' + esc(t('cl.' + (i + 1))) + '</span>'; }).join('') +
        '</div><span class="hint">' + esc(t('leg.crime.note')) + '</span></div>';
    }
    $('legend').innerHTML = h;
  }

  // ------------------------------------------------------------------------------------------- home + routes
  function atlasGet(path, params) {
    var q = new URLSearchParams(Object.assign({ 'api-version': '1.0', 'subscription-key': S.key }, params));
    return fetch('https://atlas.microsoft.com/' + path + '?' + q).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function lookupCep(e) {
    e.preventDefault();
    var cep = $('cep').value.replace(/\D/g, '');
    if (cep.length !== 8) return msg(t('cep.bad'));
    if (!S.key) return msg(t('map.err'));
    msg(t('cep.busy'));
    fetch('https://viacep.com.br/ws/' + cep + '/json/').then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
      .then(function (v) {
        var cepF = cep.slice(0, 5) + '-' + cep.slice(5);
        var q = v && !v.erro && v.logradouro ? [v.logradouro, v.bairro, v.localidade, v.uf, cepF].filter(Boolean).join(', ') : cepF + ', Brasil';
        var label = v && !v.erro ? [v.logradouro, v.bairro, v.localidade].filter(Boolean).join(', ') + ' · ' + cepF : cepF;
        return atlasGet('search/address/json', { query: q, countrySet: 'BR', limit: 1, language: 'pt-BR', lat: -23.70, lon: -46.56 })
          .then(function (j) {
            var r = j.results && j.results[0];
            if (!r) return msg(t('cep.nf'));
            setHome([r.position.lon, r.position.lat], label);
          });
      }).catch(function () { msg(t('cep.nf')); });
  }
  function msg(s) { $('cepMsg').textContent = s; }

  function setHome(pos, label) {
    S.home = pos; S.homeLabel = label; S.dist = {}; save();
    $('homeLine').hidden = false; $('homeTxt').textContent = label;
    drawHome();
    if (map) map.setCamera({ center: pos, zoom: Math.max(map.getCamera().zoom, 11.5), type: 'ease', duration: 600 });
    straightLine();
    renderAll();
    routeMatrix();
  }
  function clearHome() {
    S.home = null; S.homeLabel = ''; S.dist = {}; S.distMode = null; save();
    $('homeLine').hidden = true; msg(t('cep.hint'));
    drawHome(); if (dsRoute) dsRoute.clear(); renderAll();
  }
  function hav(a, b) {
    var R = 6371, dLat = (b[1] - a[1]) * Math.PI / 180, dLon = (b[0] - a[0]) * Math.PI / 180;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[1] * Math.PI / 180) * Math.cos(b[1] * Math.PI / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function straightLine() {
    S.schools.forEach(function (s) { if (s.lat != null) S.dist[s.id] = { km: hav(S.home, [s.lon, s.lat]), min: null, line: true }; });
    S.distMode = 'line';
  }
  // Route Matrix (sync): one origin (home) against the schools, in batches of 100 destinations.
  function routeMatrix() {
    var pts = S.schools.filter(function (s) { return s.lat != null; });
    if (!S.key || !pts.length) return;
    msg(t('cep.routing', { n: pts.length }));
    var home = S.home, batches = [];
    for (var i = 0; i < pts.length; i += 100) batches.push(pts.slice(i, i + 100));
    var url = 'https://atlas.microsoft.com/route/matrix/sync/json?' + new URLSearchParams({ 'api-version': '1.0', 'subscription-key': S.key, travelMode: 'car', routeType: 'fastest' });
    Promise.all(batches.map(function (b) {
      return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        origins: { type: 'MultiPoint', coordinates: [home] }, destinations: { type: 'MultiPoint', coordinates: b.map(function (s) { return [s.lon, s.lat]; }) } }) })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (j) {
          (j.matrix[0] || []).forEach(function (c, k) {
            var sum = c.statusCode === 200 && c.response && c.response.routeSummary;
            if (sum) S.dist[b[k].id] = { km: sum.lengthInMeters / 1000, min: sum.travelTimeInSeconds / 60, line: false };
          });
        });
    })).then(function () {
      if (S.home !== home) return;
      S.distMode = 'route'; msg(t('cep.ok')); renderAll();
    }).catch(function () { if (S.home === home) msg(t('cep.line')); });
  }
  // Route Directions for the selected school, drawn on the map (the "Calculate a simple route" sample).
  function showRoute(s) {
    if (!S.home || !S.key || !dsRoute) return;
    atlasGet('route/directions/json', { query: S.home[1] + ',' + S.home[0] + ':' + s.lat + ',' + s.lon, travelMode: 'car', routeRepresentation: 'polyline' })
      .then(function (j) {
        var r = j.routes && j.routes[0]; if (!r) return;
        var coords = [];
        r.legs.forEach(function (l) { l.points.forEach(function (p) { coords.push([p.longitude, p.latitude]); }); });
        dsRoute.clear(); dsRoute.add(new atlas.data.LineString(coords));
        S.dist[s.id] = { km: r.summary.lengthInMeters / 1000, min: r.summary.travelTimeInSeconds / 60, line: false };
        map.setCamera({ bounds: atlas.data.BoundingBox.fromPositions(coords), padding: mapPad(), type: 'ease', duration: 700 });
        renderSchool();
      }).catch(function () { /* keep the matrix distance */ });
  }

  // ------------------------------------------------------------------------------------------- selection
  function select(id, fly) {
    S.sel = id; var s = S.byId[id]; if (!s) return;
    if (dsRoute) dsRoute.clear();
    drawSchools(); renderSchool(); renderList();
    if (fly && map && s.lat != null) map.setCamera({ center: [s.lon, s.lat], zoom: Math.max(map.getCamera().zoom, 13.5), type: 'ease', duration: 600 });
    if (innerWidth <= 860 && !fly) setTab('ind');
  }

  // ------------------------------------------------------------------------------------------- rendering
  function renderAll() { drawSchools(); renderFilters(); renderKpis(); renderList(); renderSchool(); legend(); }

  function renderFilters() {
    var n = S.schools.length, a = S.schools.filter(matches).length;
    $('fCount').textContent = t('f.count', { a: a, n: n });
    $('fRoomsV').textContent = S.f.rooms ? '≥ ' + S.f.rooms : t('f.any');
    $('fDistV').textContent = !S.home ? '(' + t('f.dist.need') + ')' : S.f.dist >= 40 ? t('f.any') : '≤ ' + S.f.dist + ' km';
    $('fDist').disabled = !S.home;
    $('fProbV').textContent = S.f.prob ? '≥ ' + S.f.prob + '%' : t('f.any');
    $('fRendaV').textContent = S.f.renda ? 'R$ ' + nf(S.f.renda) : t('f.any');
    $('fCrimeF').hidden = !hasCrime;
    $('fGestao').hidden = !hasGestao;
    $('fGestaoN').textContent = t('f.g.n', { n: nGestao });
    document.querySelectorAll('#fHtpc button').forEach(function (b) { b.setAttribute('aria-pressed', String(S.f.htpc.indexOf(b.dataset.d) >= 0)); });
    document.querySelectorAll('.seg[data-f] button').forEach(function (b) { b.setAttribute('aria-pressed', String(S.f[b.parentNode.dataset.f] === b.dataset.v)); });
    document.querySelectorAll('#fRegion button').forEach(function (b) { b.setAttribute('aria-pressed', String(S.f.regions.indexOf(b.dataset.r) >= 0)); });
  }

  function renderKpis() {
    var f = S.schools.filter(matches);
    var sum = function (k) { return f.reduce(function (a, s) { return a + (s[k] || 0); }, 0); };
    var ids = f.map(ideb).filter(function (x) { return x != null; });
    var pm = f.length ? f.reduce(function (a, s) { return a + chance(s).p; }, 0) / f.length : 0;
    var K = [['k.schools', nf(f.length)], ['k.teachers', nf(sum('docentes'))], ['k.rooms', nf(sum('salas'))], ['k.integral', nf(f.filter(function (s) { return s.integral; }).length)],
      ['k.creche', nf(f.filter(function (s) { return s.creche; }).length)], ['k.balsa', nf(f.filter(function (s) { return s.posBalsa; }).length)],
      ['k.ideb', ids.length ? nf(ids.reduce(function (a, b) { return a + b; }, 0) / ids.length, 1) : '–'], ['k.prob', nf(pm * 100) + '%']];
    $('kpis').innerHTML = K.map(function (k) { return '<div><b>' + k[1] + '</b><span>' + esc(t(k[0])) + '</span></div>'; }).join('');
    var by = {}; f.forEach(function (s) { by[s.regiao] = (by[s.regiao] || 0) + 1; });
    var regs = REGION_ORDER.filter(function (r) { return by[r]; }).concat(Object.keys(by).filter(function (r) { return REGION_ORDER.indexOf(r) < 0; }));
    var max = Math.max.apply(null, regs.map(function (r) { return by[r]; }).concat([1]));
    $('regionBars').innerHTML = regs.map(function (r) {
      return '<div class="b" data-r="' + esc(r) + '" title="' + esc(RI.region(r)) + '"><span>' + esc(RI.region(r)) + '</span><span><i style="width:' + (100 * by[r] / max) + '%;background:' + (REGION_COLOR[r] || '#7a8ca3') + '"></i></span><b>' + by[r] + '</b></div>';
    }).join('');
  }

  function distText(s) {
    var d = S.dist[s.id]; if (!d) return '–';
    return nf(d.km, 1) + ' km' + (d.min != null ? ' · ' + nf(d.min) + ' ' + t('min') : ' (' + t('line') + ')');
  }
  function stages(s) {
    return [s.creche && 'st.creche', s.pre && 'st.pre', s.fundAI && 'st.ai', s.fundAF && 'st.af', s.eja && 'st.eja'].filter(Boolean).map(function (k) { return '<span class="tag">' + esc(t(k)) + '</span>'; }).join('');
  }
  function renderSchool() {
    var s = S.byId[S.sel];
    if (!s) { $('school').innerHTML = '<p class="hint">' + esc(t('ind.pick')) + '</p>'; return; }
    var c = chance(s), pos = S.order.indexOf(s.id) + 1, inse = s.inse != null ? nf(s.inse, 2) + (s.inseNivel ? ' (' + ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][s.inseNivel] + ')' : '') : '–';
    $('school').innerHTML =
      '<h4>' + esc(s.nome) + '</h4><p class="addr">' + esc([s.endereco, s.bairro].filter(Boolean).join(' · ')) + '<br><span class="dot" style="background:' + (REGION_COLOR[s.regiao] || '#7a8ca3') + '"></span>' + esc(RI.region(s.regiao)) + (s.posBalsa ? ' · ' + esc(t('f.balsa')) : '') + '</p>' +
      '<div>' + stages(s) + '</div>' +
      '<div class="prob"><div class="row between"><span>' + esc(t('sc.prob')) + ' (' + esc(c.official ? t('x.off') : t('x.est')) + ')</span><b>' + nf(c.p * 100) + '% · ' + esc(t('lv.' + level(c.p))) + '</b></div><div class="bar"><i style="width:' + (c.p * 100) + '%"></i></div></div>' +
      '<dl><dt>' + esc(t('sc.teachers')) + '</dt><dd>' + nf(s.docentes) + '</dd><dt>' + esc(t('sc.rooms')) + '</dt><dd>' + nf(s.salas) + '</dd><dt>' + esc(t('sc.classes')) + '</dt><dd>' + nf(s.turmas) + '</dd>' +
      '<dt>' + esc(t('sc.students')) + '</dt><dd>' + nf(s.matriculas) + '</dd><dt>' + esc(t('sc.integral')) + '</dt><dd>' + nf(s.pctIntegral) + '%</dd>' +
      '<dt>' + esc(t('sc.ideb')) + '</dt><dd>' + (ideb(s) != null ? nf(ideb(s), 1) : '–') + '</dd><dt>' + esc(t('sc.inse')) + '</dt><dd>' + inse + '</dd>' +
      '<dt>' + esc(t('sc.renda')) + '</dt><dd>' + (s.renda != null ? 'R$ ' + nf(s.renda) : '–') + '</dd>' +
      (s.crimeN != null ? '<dt>' + esc(t('sc.crime')) + '</dt><dd>' + esc(s.bairroSsp || '') + ': ' + nf(s.crimeN) + ' ' + esc(t('cr.reports')) +
        (s.crimeT != null ? ' · ' + nf(s.crimeT, 1) + ' ' + esc(t('cr.rate')) : '') + ' (' + esc(t('cl.' + (crimeLevel(s) || s.crimeLvN))) + ')</dd>' : '') +
      '<dt>' + esc(t('sc.dist')) + '</dt><dd>' + esc(distText(s)) + '</dd></dl>' + gestaoCard(s) +
      (S.notes[s.id] ? '<p class="aiout">' + esc(S.notes[s.id]) + '</p>' : '') +
      '<div class="acts">' + (pos ? '<span class="tag">' + esc(t('sc.pos', { p: pos })) + '</span>' : '') +
      (S.home ? '<button class="btn" data-act="route">' + esc(t('sc.route')) + '</button>' : '') +
      (pos ? '<button class="btn" data-act="first">' + esc(t('sc.first')) + '</button><button class="btn" data-act="last">' + esc(t('sc.last')) + '</button>' : '') + '</div>';
  }

  function htpcText(g) {
    if (!g || !g.d || !g.d.length) return t('nodata');
    return g.d.map(function (d) { return t('d.' + d); }).join(', ') + (g.mo ? ' · ' + t('htpc.' + g.mo) : '');
  }
  function gestaoCard(s) {
    if (!hasGestao) return '';
    var g = s.g;
    if (!g) return '<div class="gest"><h5>' + esc(t('g.title')) + '</h5><p class="hint">' + esc(t('g.none')) + '</p></div>';
    var v = function (k, x) { return x ? '<span class="gv ' + esc(k + '-' + x) + '">' + esc(t('g.' + k + '.' + x)) + '</span>' : esc(t('nodata')); };
    var note = g.n && (g.n[RI.lang] || g.n.pt);
    return '<div class="gest"><h5>' + esc(t('g.title')) + '</h5><dl>' +
      '<dt>' + esc(t('f.hum')) + '</dt><dd>' + v('h', g.h) + (g.muda ? ' <span class="tag">' + esc(t('g.muda')) + '</span>' : '') + '</dd>' +
      '<dt>' + esc(t('f.abon')) + '</dt><dd>' + v('a', g.a) + '</dd>' +
      '<dt>' + esc(t('f.fam')) + '</dt><dd>' + v('f', g.f) + '</dd>' +
      '<dt>' + esc(t('f.htpc')) + '</dt><dd>' + esc(htpcText(g)) + '</dd></dl>' +
      (note ? '<p class="gnote">' + esc(note) + '</p>' : '') + '<p class="hint">' + esc(t('g.src')) + '</p></div>';
  }

  var dragFrom = null;
  function renderList() {
    $('listTitle').textContent = t('s4', { n: S.order.length || S.schools.length });
    $('listEmpty').hidden = S.order.length > 0;
    $('xlsx').disabled = !S.order.length;
    var q = $('listSearch').value.trim().toLowerCase();
    $('list').innerHTML = S.order.map(function (id, i) {
      var s = S.byId[id]; if (!s) return '';
      if (q && (s.nome + ' ' + s.bairro).toLowerCase().indexOf(q) < 0) return '';
      var m = matches(s), p = chance(s).p;
      return '<li draggable="true" data-id="' + esc(id) + '" class="' + (m ? '' : 'out ') + (id === S.sel ? 'sel' : '') + '">' +
        '<input class="pos" value="' + (i + 1) + '" inputmode="numeric" aria-label="' + esc(t('list.pos')) + '">' +
        '<span class="nm"><b>' + esc(s.nome) + '</b><small><i class="dot" style="background:' + PROB_COLOR[level(p)] + '"></i>' + nf(p * 100) + '% · ' + esc(RI.region(s.regiao)) +
        (S.dist[id] ? ' · ' + nf(S.dist[id].km, 1) + ' km' : '') + (m ? '' : ' · ' + esc(t('list.out'))) + '</small></span>' +
        '<span class="mv"><button data-mv="-1" title="' + esc(t('list.up')) + '" aria-label="' + esc(t('list.up')) + '">▲</button><button data-mv="1" title="' + esc(t('list.down')) + '" aria-label="' + esc(t('list.down')) + '">▼</button></span></li>';
    }).join('');
  }
  function move(id, to) {
    var i = S.order.indexOf(id); if (i < 0) return;
    to = Math.max(0, Math.min(S.order.length - 1, to));
    S.order.splice(i, 1); S.order.splice(to, 0, id); save(); renderList(); renderSchool();
  }

  // ------------------------------------------------------------------------------------------- ranking
  function rank() {
    S.order = ruleOrder(); S.notes = {}; S.summary = ''; $('aiOut').hidden = true; save(); renderList(); renderSchool();
    if (innerWidth <= 860) setTab('list');
  }
  function rankAi() {
    var btn = $('rankAi'); btn.disabled = true;
    var base = ruleOrder();
    $('aiOut').hidden = false; $('aiOut').textContent = t('rank.ai.busy', { n: base.length });
    var payload = {
      lang: RI.lang, criteria: S.crit, weights: S.w,
      filters: { regions: S.f.regions, integral: S.f.integral, creche: S.f.creche, afterFerry: S.f.balsa, minClassrooms: S.f.rooms, maxKm: S.home ? S.f.dist : null, minChance: S.f.prob, minIncome: S.f.renda || null, maxCrimeLevel: S.f.crime === 'all' ? null : +S.f.crime,
        humaneManagement: S.f.hum, refusesLeave: S.f.abon, sidesWithFamilies: S.f.fam, htpcDays: S.f.htpc },
      schools: base.map(function (id) {
        var s = S.byId[id], d = S.dist[id];
        return { id: id, name: s.nome, region: RI.region(s.regiao), km: d ? Math.round(d.km * 10) / 10 : null, min: d && d.min != null ? Math.round(d.min) : null, chance: Math.round(chance(s).p * 100),
          ideb: ideb(s), inse: s.inse, fullTime: !!s.integral, dayCare: !!s.creche, dayCareOnly: !!s.soCreche, afterFerry: !!s.posBalsa, classrooms: s.salas, teachers: s.docentes, income: s.renda, crimeLevel: crimeLevel(s),
          management: s.g ? { humane: s.g.h, changing: !!s.g.muda, refusesLeave: s.g.a, sidesWithFamilies: s.g.f, htpcDays: s.g.d.join(','), htpcMode: s.g.mo, note: s.g.n && s.g.n.en } : null,
          stages: [s.creche && 'creche', s.pre && 'pre', s.fundAI && 'early', s.fundAF && 'final', s.eja && 'eja'].filter(Boolean).join(','), match: matches(s), ruleRank: base.indexOf(id) + 1 };
      })
    };
    fetch(CFG.rankUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        var seen = {}, order = [];
        (j.order || []).forEach(function (id) { id = String(id); if (S.byId[id] && !seen[id]) { seen[id] = 1; order.push(id); } });
        base.forEach(function (id) { if (!seen[id]) order.push(id); });   // the AI never drops a school
        S.order = order; S.notes = j.notes || {}; S.summary = j.summary || '';
        $('aiOut').textContent = S.summary || '✓';
      })
      .catch(function () { S.order = base; S.notes = {}; S.summary = ''; $('aiOut').textContent = t('rank.ai.off'); })
      .then(function () { btn.disabled = false; save(); renderList(); renderSchool(); if (innerWidth <= 860) setTab('list'); });
  }

  // ------------------------------------------------------------------------------------------- official vacancies
  function applyVagas() {
    var byName = {}; S.schools.forEach(function (s) { byName[norm(s.nome)] = s.id; });
    var v = {};
    $('vagasTxt').value.split(/\n/).forEach(function (line) {
      var m = line.split(/[;\t,]/); if (m.length < 2) return;
      var key = m[0].trim(), n = parseInt(m[m.length - 1], 10); if (isNaN(n)) return;
      var id = S.byId[key.replace(/\D/g, '')] ? key.replace(/\D/g, '') : byName[norm(key)];
      if (id) v[id] = n;
    });
    S.vagas = v; save();
    $('vagasMsg').textContent = t('vagas.ok', { n: Object.keys(v).length });
    renderAll();
  }
  function norm(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim(); }

  // ------------------------------------------------------------------------------------------- Excel
  function loadExcel() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    return new Promise(function (ok, fail) {
      var sc = document.createElement('script'); sc.src = 'lib/exceljs.min.js'; sc.onload = function () { ok(window.ExcelJS); }; sc.onerror = fail; document.head.appendChild(sc);
    });
  }
  function exportXlsx() {
    var btn = $('xlsx'), lbl = btn.querySelector('span'); btn.disabled = true; lbl.textContent = t('xlsx.busy');
    loadExcel().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook(); wb.creator = 'Remoção SBC'; wb.created = new Date();
      var ws = wb.addWorksheet(t('x.sheet'), { views: [{ state: 'frozen', ySplit: 3 }] });
      var cols = [['x.order', 8], ['x.code', 12], ['x.school', 44], ['x.region', 16], ['x.bairro', 22], ['x.addr', 36], ['x.km', 13], ['x.minutes', 14], ['x.prob', 14], ['x.probsrc', 16],
        ['sc.teachers', 14], ['sc.rooms', 12], ['k.integral', 12], ['f.creche', 10], ['f.balsa', 10], ['sc.ideb', 9], ['x.inse', 9], ['x.renda', 14], ['x.crime', 16], ['f.hum', 14], ['f.abon', 14], ['f.fam', 14], ['f.htpc', 18], ['x.match', 12], ['x.note', 50]];
      ws.columns = cols.map(function (c) { return { width: c[1] }; });
      ws.mergeCells(1, 1, 1, cols.length); ws.getCell('A1').value = t('title');
      ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } }; ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF011C40' } };
      ws.mergeCells(2, 1, 2, cols.length); ws.getCell('A2').value = t('x.made', { d: new Date().toLocaleString(RI.locale) }) + ' ' + t('x.check');
      ws.getCell('A2').font = { italic: true, color: { argb: 'FF035AA6' } };
      var hdr = ws.getRow(3); hdr.values = cols.map(function (c) { return t(c[0]); });
      hdr.eachCell(function (c) { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF035AA6' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
      hdr.height = 32;
      S.order.forEach(function (id, i) {
        var s = S.byId[id], d = S.dist[id], c = chance(s), yn = function (b) { return t(b ? 'yes' : 'no'); };
        var gx = function (x, k) { return x.g && x.g[k] ? t('g.' + k + '.' + x.g[k]) + (k === 'h' && x.g.muda ? ' (' + t('g.muda') + ')' : '') : ''; };
        var row = ws.addRow([i + 1, s.id, s.nome, RI.region(s.regiao), s.bairro, s.endereco, d ? Math.round(d.km * 10) / 10 : null, d && d.min != null ? Math.round(d.min) : null,
          Math.round(c.p * 100), t(c.official ? 'x.off' : 'x.est'), s.docentes, s.salas, yn(s.integral), yn(s.creche), yn(s.posBalsa), ideb(s), s.inse, s.renda != null ? s.renda : null, s.crimeN != null ? s.crimeN : null,
          gx(s, 'h'), gx(s, 'a'), gx(s, 'f'), s.g ? htpcText(s.g) : '', yn(matches(s)), S.notes[id] || '']);
        if (i % 2) row.eachCell(function (cell) { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F7FD' } }; });
      });
      ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: cols.length } };

      var wc = wb.addWorksheet(t('x.crit')); wc.columns = [{ width: 30 }, { width: 90 }];
      var f = S.f, yn3 = function (v) { return { all: t('f.all'), yes: t('f.yes'), no: t('f.no'), only: t('f.only'), has: t('f.has'), none: t('f.none') }[v]; };
      [[t('x.home'), S.homeLabel || '–'], [t('x.filters'), ''], [t('f.region'), f.regions.length ? f.regions.map(RI.region).join(', ') : t('f.all')], [t('f.integral'), yn3(f.integral)],
        [t('f.creche'), yn3(f.creche)], [t('f.balsa'), yn3(f.balsa)], [t('f.rooms'), f.rooms ? '≥ ' + f.rooms : t('f.any')], [t('f.dist'), S.home && f.dist < 40 ? '≤ ' + f.dist + ' km' : t('f.any')],
        [t('f.prob'), f.prob ? '≥ ' + f.prob + '%' : t('f.any')], [t('f.hum'), t('f.g.' + f.hum)], [t('f.abon'), t('f.g.' + f.abon)], [t('f.fam'), t('f.g.' + f.fam)],
        [t('f.htpc'), f.htpc.length ? f.htpc.map(function (d) { return t('d.' + d); }).join(', ') : t('f.any')], [t('x.weights'), ''], [t('w.dist'), S.w.dist], [t('w.prob'), S.w.prob], [t('w.ideb'), S.w.ideb], [t('w.size'), S.w.size], [t('w.gestao'), S.w.gestao],
        [t('crit'), S.crit || '–'], [t('x.ai'), S.summary || '–']].forEach(function (r) {
        var row = wc.addRow(r); if (r[1] === '') row.font = { bold: true, color: { argb: 'FF035AA6' } };
        row.getCell(2).alignment = { wrapText: true, vertical: 'top' };
      });
      var wm = wb.addWorksheet(t('x.meth')); wm.columns = [{ width: 120 }];
      [t('how'), t('how.t'), '', t('src'), '', JSON.stringify(S.meta.years || {})].forEach(function (l, i) { var r = wm.addRow([l]); r.getCell(1).alignment = { wrapText: true }; if (!i) r.font = { bold: true }; });
      return wb.xlsx.writeBuffer();
    }).then(function (buf) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      a.download = 'remocao-sbc-' + new Date().toISOString().slice(0, 10) + '.xlsx';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }).catch(function (e) { console.error(e); }).then(function () { btn.disabled = false; lbl.textContent = t('xlsx'); });
  }

  // ------------------------------------------------------------------------------------------- UI wiring
  function setTab(tab) {
    document.body.dataset.tab = tab;
    document.querySelectorAll('#tabs button').forEach(function (b) { b.setAttribute('aria-current', String(b.dataset.tab === tab)); });
    if (tab === 'list') $('listStep').scrollIntoView({ block: 'start' });
    if (tab === 'map' && map) map.resize();
  }
  function city() {
    var a = CFG.city.alfa, i = CFG.city.ideb;
    $('alfaV').textContent = nf(a.pct, 1) + '%';
    $('alfaFill').style.width = a.pct + '%'; $('alfaMeta').style.left = a.meta + '%';
    $('alfaBar').setAttribute('aria-label', t('ind.alfa') + ' ' + nf(a.pct, 1) + '%, ' + t('ind.meta') + ' ' + nf(a.meta, 1) + '%');
    $('alfaD').textContent = t('ind.alfa.d', { m: nf(a.matriculas), p: nf(a.participacao, 1) + '%' });
    $('alfaMetaV').textContent = nf(a.meta, 1) + '%';
    $('idebN').textContent = nf(i.n, 2); $('idebP').textContent = nf(i.p, 2); $('idebV').textContent = nf(i.ideb, 1);
  }
  function wire() {
    RI.apply();
    document.documentElement.lang = RI.locale;
    document.title = t('title') + ' · Ednei Mendes';
    $('langs').innerHTML = RI.LANGS.map(function (l) { return '<button data-l="' + l + '" aria-pressed="' + (l === RI.lang) + '">' + l.toUpperCase() + '</button>'; }).join('');
    $('langs').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) RI.set(b.dataset.l); });
    $('back').href = CFG.backUrl || '/';
    var embedded = window.self !== window.top; if (embedded) $('back').target = '_top';

    var regs = REGION_ORDER.filter(function (r) { return S.schools.some(function (s) { return s.regiao === r; }); })
      .concat(Array.from(new Set(S.schools.map(function (s) { return s.regiao; }))).filter(function (r) { return REGION_ORDER.indexOf(r) < 0; }));
    $('fRegion').innerHTML = regs.map(function (r) { return '<button data-r="' + esc(r) + '"><i style="background:' + (REGION_COLOR[r] || '#7a8ca3') + '"></i>' + esc(RI.region(r)) + '</button>'; }).join('');
    $('fRegion').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var i = S.f.regions.indexOf(b.dataset.r); if (i < 0) S.f.regions.push(b.dataset.r); else S.f.regions.splice(i, 1);
      save(); renderAll();
    });
    $('regionBars').addEventListener('click', function (e) { var b = e.target.closest('.b'); if (b) { S.f.regions = [b.dataset.r]; save(); renderAll(); } });
    document.querySelectorAll('.seg[data-f]').forEach(function (g) {
      g.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { S.f[g.dataset.f] = b.dataset.v; save(); renderAll(); } });
    });
    $('fRooms').max = roomsMax;
    $('fRenda').max = Math.max(1000, Math.ceil(rendaMax / 250) * 250);
    [['fRooms', 'rooms'], ['fDist', 'dist'], ['fProb', 'prob'], ['fRenda', 'renda']].forEach(function (p) {
      $(p[0]).value = S.f[p[1]];
      $(p[0]).addEventListener('input', function () { S.f[p[1]] = +this.value; save(); renderAll(); });
    });
    $('fReset').addEventListener('click', function () {
      S.f = defFilters();
      $('fRooms').value = 0; $('fDist').value = 40; $('fProb').value = 0; $('fRenda').value = 0; save(); renderAll();
    });

    $('fHtpc').innerHTML = DAYS.map(function (d) { return '<button data-d="' + d + '">' + esc(t('d.' + d)) + '</button>'; }).join('');
    $('fHtpc').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var i = S.f.htpc.indexOf(b.dataset.d); if (i < 0) S.f.htpc.push(b.dataset.d); else S.f.htpc.splice(i, 1);
      save(); renderAll();
    });

    $('weights').innerHTML = ['dist', 'prob', 'ideb', 'size'].concat(hasGestao ? ['gestao'] : []).map(function (k) {
      return '<label class="wt"><span>' + esc(t('w.' + k)) + '</span><input type="range" min="0" max="5" step="1" value="' + S.w[k] + '" data-w="' + k + '" aria-label="' + esc(t('w.' + k)) + '"><output>' + S.w[k] + '</output></label>';
    }).join('');
    $('weights').addEventListener('input', function (e) { var k = e.target.dataset.w; if (!k) return; S.w[k] = +e.target.value; e.target.nextElementSibling.textContent = S.w[k]; save(); });
    $('crit').value = S.crit; $('crit').addEventListener('input', function () { S.crit = this.value; save(); });
    $('rankGo').addEventListener('click', rank);
    $('rankAi').addEventListener('click', rankAi);
    if (S.summary) { $('aiOut').hidden = false; $('aiOut').textContent = S.summary; }

    $('cepForm').addEventListener('submit', lookupCep);
    $('cep').addEventListener('input', function () { var d = this.value.replace(/\D/g, '').slice(0, 8); this.value = d.length > 5 ? d.slice(0, 5) + '-' + d.slice(5) : d; });
    $('homeClear').addEventListener('click', clearHome);

    $('listSearch').addEventListener('input', renderList);
    var list = $('list');
    list.addEventListener('click', function (e) {
      var li = e.target.closest('li'); if (!li) return;
      var mv = e.target.closest('[data-mv]');
      if (mv) { move(li.dataset.id, S.order.indexOf(li.dataset.id) + Number(mv.dataset.mv)); return; }
      if (e.target.classList.contains('pos')) return;
      select(li.dataset.id, true);
    });
    list.addEventListener('change', function (e) {
      if (!e.target.classList.contains('pos')) return;
      var n = parseInt(e.target.value, 10); if (!isNaN(n)) move(e.target.closest('li').dataset.id, n - 1); else renderList();
    });
    list.addEventListener('dragstart', function (e) { var li = e.target.closest('li'); dragFrom = li && li.dataset.id; e.dataTransfer.effectAllowed = 'move'; });
    list.addEventListener('dragover', function (e) { e.preventDefault(); var li = e.target.closest('li'); list.querySelectorAll('.drag').forEach(function (x) { x.classList.remove('drag'); }); if (li) li.classList.add('drag'); });
    list.addEventListener('drop', function (e) { e.preventDefault(); var li = e.target.closest('li'); if (li && dragFrom) move(dragFrom, S.order.indexOf(li.dataset.id)); dragFrom = null; });
    $('xlsx').addEventListener('click', exportXlsx);
    $('vagasGo').addEventListener('click', applyVagas);
    $('vagasClear').addEventListener('click', function () { S.vagas = {}; $('vagasTxt').value = ''; $('vagasMsg').textContent = ''; save(); renderAll(); });
    if (Object.keys(S.vagas).length) $('vagasMsg').textContent = t('vagas.ok', { n: Object.keys(S.vagas).length });

    $('school').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return; var s = S.byId[S.sel];
      if (b.dataset.act === 'route') { showRoute(s); if (innerWidth <= 860) setTab('map'); }
      if (b.dataset.act === 'first') move(s.id, 0);
      if (b.dataset.act === 'last') move(s.id, S.order.length - 1);
    });

    $('colorBy').value = S.colorBy;
    $('colorBy').addEventListener('change', function () { S.colorBy = this.value; save(); drawSchools(); legend(); });
    $('crimeL').value = S.crime;
    if (!hasCrime) Array.prototype.forEach.call($('crimeL').options, function (o) { if (o.value !== 'off') o.disabled = true; });
    $('crimeL').addEventListener('change', function () { setCrime(this.value); });
    [['opSchools', 'schools', function () { drawSchools(); }], ['opChoro', 'choro', function () { if (tractLayer) tractLayer.setOptions({ fillOpacity: 1 - S.tr.choro / 100 }); }],
     ['opRegions', 'regions', function () { drawRegions(); }], ['opCrime', 'crime', function () { if (crimeFill) crimeFill.setOptions({ fillOpacity: 1 - S.tr.crime / 100 }); }]].forEach(function (x) {
      var el = $(x[0]), out = el.nextElementSibling;
      el.value = S.tr[x[1]]; out.textContent = S.tr[x[1]] + '%';
      el.setAttribute('aria-label', t('m.op'));
      el.addEventListener('input', function () { S.tr[x[1]] = +this.value; out.textContent = this.value + '%'; save(); x[2](); });
    });
    $('regionsOn').checked = !!S.regionsOn;
    $('regionsOn').addEventListener('change', function () { S.regionsOn = this.checked; save(); drawRegions(); });
    $('choro').value = S.choro;
    $('choro').addEventListener('change', function () { setChoro(this.value); });
    $('names').addEventListener('change', function () { S.names = this.checked; if (labels) labels.setOptions({ visible: S.names }); });
    document.querySelectorAll('#tabs button').forEach(function (b) { b.addEventListener('click', function () { setTab(b.dataset.tab); }); });
    setTab(innerWidth <= 860 ? 'map' : 'map');

    if (S.home) { $('homeLine').hidden = false; $('homeTxt').textContent = S.homeLabel; }
    if (S.meta.demo) { $('banner').hidden = false; $('banner').textContent = t('demo'); }
    $('banner').addEventListener('click', function () { this.hidden = true; });
    city();
  }

  // ------------------------------------------------------------------------------------------- start
  restore();
  load().then(function () {
    S.schools.forEach(function (s) { s.id = String(s.id); s.regiao = s.regiao == null ? '' : String(s.regiao); S.byId[s.id] = s; });
    // filters saved before the official regions (Norte, Sul...) no longer match anything
    S.f.regions = S.f.regions.filter(function (r) { return S.schools.some(function (s) { return s.regiao === r; }); });
    S.order = S.order.filter(function (id) { return S.byId[id]; });
    if (S.order.length && S.order.length !== S.schools.length) S.order = S.order.concat(S.schools.map(function (s) { return s.id; }).filter(function (id) { return S.order.indexOf(id) < 0; }));
    if (S.sel && !S.byId[S.sel]) S.sel = null;
    stats(); wire();
    if (S.home) straightLine();
    renderAll();
    getKey().then(function (k) { initMap(k); if (S.home) routeMatrix(); })
      .catch(function () { $('banner').hidden = false; $('banner').textContent = (S.meta.demo ? t('demo') + ' ' : '') + t('map.err'); });
  });
})();
