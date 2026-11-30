'use strict';
// Zustand, Hilfsfunktionen, Verkehrsfluss (Zellmodell) und Wetter

let G = null;
const MIN = 60000, HOUR = 3600000;
const STEP_S = 5; // Simulationsschritt in Spielsekunden

function rnd(a, b) { return a + Math.random() * (b - a); }
function rndInt(a, b) { return Math.floor(rnd(a, b + 1)); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
function chance(ratePerHour, dtH) { return Math.random() < 1 - Math.exp(-ratePerHour * dtH); }

// ---------- Geometrie ----------
function cellOf(d, km) {
  km = clamp(km, 0, 39.999);
  return d === 0 ? Math.floor(km) : 39 - Math.floor(km);
}
function cellMid(d, j) { return d === 0 ? j + 0.5 : 39.5 - j; }
function ahead(d, fromKm, toKm) { return d === 0 ? toKm - fromKm : fromKm - toKm; }
function baseLanes(kmMid) {
  if (kmMid > NET.tunnel.from && kmMid < NET.tunnel.to) return 2;
  if (kmMid > NET.works.from && kmMid < NET.works.to) return 2;
  return 3;
}
function inTunnel(km) { return km >= NET.tunnel.from && km <= NET.tunnel.to; }
function inWorks(km) { return km >= NET.works.from && km <= NET.works.to; }
function laneName(lanes, i) { return (lanes === 2 ? LANE_NAMES2 : LANE_NAMES3)[i] || 'rechter'; }
// Aufhebung (Ende sämtlicher Streckenverbote) wird nur gezeigt, solange sonst nichts geschaltet ist
function gEnde(g) { return !!g.ende && !g.limit && !g.warn && !g.closed.some(Boolean); }
// erste Schilderbrücke in Fahrtrichtung hinter einer Stelle
function downstreamGantry(d, km) {
  let best = null;
  for (const g of G.gantries) { if (g.d !== d) continue; const a = ahead(d, km, g.km); if (a > 0 && (!best || a < ahead(d, km, best.km))) best = g; }
  return best;
}
function fmtKm(km) { return 'km ' + km.toFixed(1).replace('.', ','); }

// statische Strukturen (werden nicht gespeichert)
const STATIC = { zoneOf: [[], []], gantryOrder: [[], []], junctionAt: [{}, {}], pendingJams: [[], []] };

function buildStatic() {
  for (let d = 0; d < 2; d++) {
    const gs = G.gantries.filter((g) => g.d === d).sort((a, b) => ahead(d, b.km, a.km));
    STATIC.gantryOrder[d] = gs.map((g) => g.id);
    for (let j = 0; j < 40; j++) {
      const m = cellMid(d, j);
      let zone = null;
      for (const g of gs) if (ahead(d, g.km, m) >= 0) zone = g.id;
      STATIC.zoneOf[d][j] = zone;
    }
    // Knoten an Zellgrenzen: Index der stromabwärtigen Zelle
    STATIC.junctionAt[d] = {};
    for (const jn of NET.junctions) {
      if (jn.end) continue;
      const b = d === 0 ? jn.km : 40 - jn.km;
      STATIC.junctionAt[d][b] = jn;
    }
  }
}

function gantryById(id) { return G.gantries.find((g) => g.id === id); }
// n-te Schilderbrücke stromaufwärts einer Stelle (n=1: direkt davor)
function upstreamGantry(d, km, n = 1, maxDist = 6) {
  const gs = G.gantries.filter((g) => g.d === d && ahead(d, g.km, km) >= 0 && ahead(d, g.km, km) <= maxDist)
    .sort((a, b) => ahead(d, a.km, km) - ahead(d, b.km, km));
  return gs[n - 1] || null;
}
function gantriesBetween(d, km1, km2) {
  const lo = Math.min(km1, km2), hi = Math.max(km1, km2);
  return G.gantries.filter((g) => g.d === d && g.km >= lo && g.km <= hi);
}
function lanesAtGantry(g) {
  // Fahrstreifen direkt hinter der Brücke
  return baseLanes(g.d === 0 ? g.km + 0.3 : g.km - 0.3);
}

// ---------- Neuer Spielstand ----------
function newGame(difficulty) {
  const now = new Date();
  now.setSeconds(0, 0);
  G = {
    version: 2,
    time: now.getTime(),
    speed: 10,
    paused: false,
    difficulty: difficulty || 1,
    cells: [[], []],
    entryQ: [0, 0],
    rampQ: [{}, {}],
    gantries: [],
    tunnel: { closed: [false, false], vent: false },
    detours: {},
    road: [],
    weather: null,
    incidents: [],
    jobs: [],
    vehicles: [],
    log: [],
    radio: [],
    nextId: 1,
    accept: 100,
    stats: { score: 0, lostVehH: 0, dayLost: 0, day: now.toDateString(), accidents: 0, follow: 0, handled: 0, playMs: 0, reports: 0 },
    nextJobAt: now.getTime() + 20 * MIN,
    muted: false,
  };
  for (let d = 0; d < 2; d++) {
    for (let j = 0; j < 40; j++) {
      const lanes = baseLanes(cellMid(d, j));
      G.cells[d].push({ k: lanes * 8, v: 120, q: 0, lanes, open: lanes, cap: lanes * LANE_CAP, vf: 130, blocked: [] });
    }
    NET.gantryKms[d].forEach((km, i) => {
      G.gantries.push({ id: (d === 0 ? 'N' : 'S') + String(i + 1).padStart(2, '0'), d, km, limit: 0, closed: [false, false, false], warn: '', since: 0 });
    });
  }
  for (const u of NET.detours) G.detours[u.id] = { active: [false, false], buf: [0, 0], since: [0, 0] };
  for (let i = 0; i < 40; i++) G.road.push({ wet: 0, snow: 0, glatt: false, treatedUntil: 0 });
  G.weather = initWeather();
  for (const f of FLEET) G.vehicles.push({ ...f, status: 'depot', d: 0, km: NET.depot.km, legs: [], task: null, wait: 0, work: 0 });
  initExtensions(G);
  buildStatic();
  // Baustelle: feste Beschilderung vor der Dauerbaustelle
  for (const g of G.gantries) {
    if ((g.d === 0 && g.km > 29 && g.km < 31) || (g.d === 1 && g.km > 34 && g.km < 36)) { g.limit = 80; g.warn = 'baustelle'; g.fixed = true; }
  }
  // Verkehr einschwingen (eine Stunde vorrechnen)
  for (let i = 0; i < 720; i++) stepTraffic(STEP_S / 3600, true);
  addLog('info', `Dienstbeginn in der Verkehrszentrale. ${NET.road}, km 0 bis 40.`);
  createIncident('panne', { d: 0, km: 11.4 });
}

// ---------- Nachfrage ----------
function demandFactor(t) {
  const dt = new Date(t);
  const h = dt.getHours() + dt.getMinutes() / 60;
  const wd = dt.getDay();
  const prof = (wd === 0 || wd === 6) ? PROFILE_WE : PROFILE_WD;
  const h0 = Math.floor(h) % 24, h1 = (h0 + 1) % 24, f = h - Math.floor(h);
  let p = prof[h0] * (1 - f) + prof[h1] * f;
  if (wd === 0) p *= 0.85;
  if (wd === 5 && h > 13 && h < 19) p *= 1.08;
  return { p, h, wd };
}
function dirBias(d, h) {
  // morgens stadteinwärts (Nordstadt), abends stadtauswärts
  if (h >= 5 && h < 11) return d === 0 ? 1.1 : 0.86;
  if (h >= 15 && h < 20) return d === 0 ? 0.88 : 1.08;
  return 1;
}

// ---------- Verkehrsfluss ----------
function cellEnvironment(d, j) {
  const c = G.cells[d][j];
  const m = cellMid(d, j);
  const r = G.road[Math.floor(m)];
  let capF = 1, vF = 1, risk = 1;
  if (r.wet > 0.3) { capF *= 0.94; risk *= 1.4; }
  if (r.snow > 0.5) { capF *= 0.7; vF *= 0.6; risk *= 3; }
  if (r.glatt) { capF *= 0.72; vF *= 0.62; risk *= 5; }
  if (G.weather.fog && m >= NET.fogZone.from && m <= NET.fogZone.to) { vF *= 0.72; capF *= 0.9; risk *= 2.5; }
  if (G.weather.type === 'regen') { capF *= 0.95; risk *= 1.2; }
  if (r.oilUntil > G.time) { capF *= 0.95; risk *= 2.5; }
  if (inTunnel(m) && G.faults && G.faults.some((f) => f.kind === 'tunnel' && !f.fixed)) risk *= 1.8;
  if (G.major && G.major.type === 'sturm' && !G.major.done) { capF *= 0.95; risk *= 1.3; }
  return { capF, vF, risk, r, c, m };
}

function computeCellParams() {
  for (let d = 0; d < 2; d++) for (let j = 0; j < 40; j++) {
    const c = G.cells[d][j];
    const m = cellMid(d, j);
    const blocked = new Set();
    // Sperrungen durch Schilderbrücke (Zone)
    const gid = STATIC.zoneOf[d][j];
    const g = gid ? gantryById(gid) : null;
    let limit = 0, gantryClosed = 0;
    if (g) {
      limit = g.limit;
      for (let l = 0; l < c.lanes; l++) if (g.closed[l] && g.defect !== l) { blocked.add(l); gantryClosed++; }
    }
    let gaffer = 1;
    for (const inc of G.incidents) {
      if (inc.ended || inc.d !== d || !inc.blocks || !inc.blocks.length) continue;
      if (inc.range) { if (m < Math.min(inc.range[0], inc.range[1]) || m > Math.max(inc.range[0], inc.range[1])) continue; }
      else if (cellOf(d, inc.km) !== j) continue;
      for (const l of inc.blocks) if (l < c.lanes) blocked.add(l);
      if (!inc.secured) gaffer = Math.min(gaffer, 0.8);
      else gaffer = Math.min(gaffer, 0.9);
    }
    for (const v of G.vehicles) {
      if (v.status === 'einsatz' && v.task && v.task.kind === 'wartung' && v.d === d && cellOf(d, v.km) === j) blocked.add(v.task.lane);
    }
    // Gegenrichtung: Gaffer
    for (const inc of G.incidents) {
      if (inc.ended || inc.d === d || !inc.blocks || !inc.blocks.length) continue;
      if (Math.abs(inc.km - m) < 0.6 && inc.type === 'unfall' && !inc.data.sichtschutz) gaffer = Math.min(gaffer, inc.data.gaffRisk ? 0.85 : 0.92);
    }
    if (inTunnel(m) && G.tunnel.closed[d]) for (let l = 0; l < c.lanes; l++) blocked.add(l);
    c.blocked = [...blocked].filter((l) => l < c.lanes);
    c.open = c.lanes - c.blocked.length;
    const env = cellEnvironment(d, j);
    let vf = limit || 130;
    if (inTunnel(m) || inWorks(m)) vf = Math.min(vf, 80);
    // geringe Akzeptanz: Limits werden teils ignoriert
    const acc = G.accept / 100;
    if (limit) vf = limit + (Math.max(limit, 130) - limit) * (1 - acc) * 0.5;
    vf = Math.max(20, vf * env.vF);
    let capF = env.capF * gaffer;
    if (limit && limit <= 60) capF *= 0.93;
    else if (limit && limit <= 100) capF *= 1.03; // Harmonisierung
    if (inTunnel(m)) capF *= 0.92;
    if (inWorks(m)) capF *= 0.93;
    // Seitenstreifenfreigabe
    c.tsf = false; c.tsfBlocked = false;
    const ts = tsfAt(d, m);
    if (ts && G.tsf[ts.id].open) {
      c.tsf = true;
      if (G.incidents.some((i) => !i.ended && i.type === 'panne' && i.d === d && i.data.shoulder && cellOf(d, i.km) === j)) c.tsfBlocked = true;
      if (G.road[Math.floor(m)].snow > 1.5) c.tsfBlocked = true;
    }
    // Sondertransport als langsames Hindernis
    for (const t of G.transports) if (t.status === 'unterwegs' && t.d === d && cellOf(d, t.km) === j) { capF *= 0.72; vf = Math.min(vf, 95); }
    if (inTunnel(m) && G.faults.some((f) => f.kind === 'tunnel' && !f.fixed)) capF *= 0.93;
    c.vf = vf;
    c.cap = (c.open + (c.tsf && !c.tsfBlocked ? 0.85 : 0)) * LANE_CAP * capF;
    c.kj = (c.lanes + (c.tsf ? 1 : 0)) * JAM_DENS;
    c.vref = (inTunnel(m) || inWorks(m)) ? 80 : 125;
  }
}

function stepTraffic(dtH, warmup) {
  computeCellParams();
  const { p, h } = demandFactor(G.time);
  const diverted = {};
  for (let d = 0; d < 2; d++) {
    const cells = G.cells[d];
    const S = cells.map((c) => { const kc = c.cap / Math.max(20, c.vf); return Math.min(c.vf * c.k, c.cap * (c.k > kc * 1.25 ? 0.97 : 1)); });
    const R = cells.map((c) => Math.max(0, Math.min(c.cap, WAVE * (c.kj - c.k))));
    const inflow = new Array(40).fill(0), outflow = new Array(40).fill(0);
    // Zufluss am Streckenanfang
    const dem = PEAK_THROUGH[d] * p * dirBias(d, h) * demandBoost(d, null);
    {
      const want = dem + G.entryQ[d] / dtH;
      const f = Math.min(want, R[0]);
      G.entryQ[d] = clamp(G.entryQ[d] + (dem - f) * dtH, 0, 1200); // darüber weichen Fahrer großräumig aus
      inflow[0] = f;
    }
    for (let b = 1; b < 40; b++) {
      const jn = STATIC.junctionAt[d][b];
      let off = 0, rampDem = 0, detourOff = 0;
      if (jn) {
        off = jn.off[d];
        rampDem = jn.on[d] * p * dirBias(d, h) * demandBoost(d, jn.km);
        // Umleitung: zusätzlicher Abfluss am Beginn, Wiedereinfädeln am Ende
        for (const u of NET.detours) {
          const st = G.detours[u.id];
          if (!st.active[d]) continue;
          const startKm = d === 0 ? u.a : u.b, endKm = d === 0 ? u.b : u.a;
          if (jn.km === startKm) detourOff = detourShare(d, u);
          if (jn.km === endKm) {
            const rel = st.buf[d] / (u.minutes / 60);
            rampDem += rel;
            diverted[u.id + d] = rel;
          }
        }
      }
      const totOff = Math.min(0.98, off + detourOff * (1 - off));
      const key = jn ? jn.km : null;
      const rq = key != null ? (G.rampQ[d][key] || 0) : 0;
      let rampWant = jn ? Math.min(rampDem + rq / dtH, 1700) : 0;
      const mainWant = S[b - 1] * (1 - totOff);
      const meter = jn ? rampMeterAt(d, jn.km) : null;
      if (meter) {
        meter.active = true;
        let allow;
        if (meter.mode === 'auto') { const occ = cells[b].k / Math.max(1, cells[b].cap / Math.max(20, cells[b].vf)); allow = clamp((R[b] * 0.96 - mainWant) * (occ > 0.9 ? 0.6 : 1), 240, 1500); meter.green = Math.round(clamp(allow / 170, 2, 10)); }
        else allow = 1700 * meter.green / 10 * 0.62;
        rampWant = Math.min(rampWant, allow);
      }
      let main = mainWant, ramp = rampWant;
      if (main + ramp > R[b]) {
        ramp = Math.min(rampWant, R[b] * 0.3);
        main = Math.min(mainWant, R[b] - ramp);
        ramp = Math.min(rampWant, R[b] - main);
      }
      // Abfahrt begrenzt (Rampe frei)
      const send = totOff < 1 ? main / (1 - totOff) : S[b - 1];
      const offFlow = send * totOff;
      outflow[b - 1] = send;
      inflow[b] = main + ramp;
      cells[b].rampIn = ramp; cells[b - 1].offOut = offFlow;
      if (jn) {
        G.rampQ[d][key] = clamp(rq + (rampDem - ramp) * dtH, 0, 300);
        if (detourOff > 0) {
          for (const u of NET.detours) {
            const st = G.detours[u.id];
            const startKm = d === 0 ? u.a : u.b;
            if (st.active[d] && jn.km === startKm) {
              const dShare = detourOff * (1 - off) / Math.max(totOff, 1e-6);
              st.buf[d] += offFlow * dShare * dtH;
            }
          }
        }
      }
    }
    outflow[39] = S[39];
    cells[39].offOut = 0; cells[0].rampIn = 0;
    for (let j = 0; j < 40; j++) {
      const c = cells[j];
      c.k = Math.max(0, c.k + (inflow[j] - outflow[j]) * dtH);
      c.q = outflow[j];
      c.qin = inflow[j];
      const v = c.k > 0.5 ? Math.min(c.vf, outflow[j] / c.k) : c.vf;
      c.v = v;
      if (!warmup) {
        const lost = c.k * (1 - Math.min(1, v / c.vref)) * dtH;
        G.stats.lostVehH += lost;
        G.stats.dayLost += lost;
      }
    }
    if (!warmup) {
      const ql = G.entryQ[d] * dtH;
      G.stats.lostVehH += ql; G.stats.dayLost += ql;
      for (const k in G.rampQ[d]) { const x = G.rampQ[d][k] * dtH; G.stats.lostVehH += x; G.stats.dayLost += x; }
    }
  }
  // Umleitungspuffer abbauen
  for (const u of NET.detours) {
    const st = G.detours[u.id];
    for (let d = 0; d < 2; d++) {
      const rel = diverted[u.id + d] || 0;
      st.buf[d] = Math.max(0, st.buf[d] - rel * dtH);
      if (!warmup) { const x = st.buf[d] * dtH * 0.35; G.stats.lostVehH += x; G.stats.dayLost += x; }
    }
  }
}

// Anteil des Durchgangsverkehrs, der der Umleitung folgt
function detourShare(d, u) {
  const lo = Math.min(u.a, u.b), hi = Math.max(u.a, u.b);
  let full = false, partial = false;
  for (let km = lo; km < hi; km++) {
    const c = G.cells[d][cellOf(d, km + 0.5)];
    if (c.open === 0) full = true;
    else if (c.v < 40) partial = true;
  }
  const base = full ? 0.9 : partial ? 0.3 : 0.12;
  return base * (0.4 + 0.6 * G.accept / 100);
}

// ---------- Wetter ----------
function seasonTemp(t) {
  const dt = new Date(t);
  const m = dt.getMonth();
  const h = dt.getHours() + dt.getMinutes() / 60;
  if (G.settings && G.settings.winter) return -2.2 + 3.2 * Math.sin((h - 9) / 24 * 2 * Math.PI);
  return MONTH_TEMP[m] + 4.5 * Math.sin((h - 9) / 24 * 2 * Math.PI);
}
function initWeather() {
  const w = { type: 'bewoelkt', offset: rnd(-2, 2), temp: 0, fog: false, fogUntil: 0, nextChange: G.time + rnd(1, 3) * HOUR, forecast: null };
  w.temp = seasonTemp(G.time) + w.offset;
  w.forecast = nextWeatherType(w.temp);
  return w;
}
function nextWeatherType(temp) {
  const m = new Date(G.time).getMonth();
  const winter = m <= 1 || m >= 10 || (G.settings && G.settings.winter);
  const summer = m >= 5 && m <= 7;
  const r = Math.random();
  let type;
  if (winter) type = r < 0.25 ? 'klar' : r < 0.6 ? 'bewoelkt' : 'niederschlag';
  else if (summer) type = r < 0.5 ? 'klar' : r < 0.78 ? 'bewoelkt' : 'niederschlag';
  else type = r < 0.35 ? 'klar' : r < 0.68 ? 'bewoelkt' : 'niederschlag';
  return type;
}
const WEATHER_LABEL = { klar: 'klar', bewoelkt: 'bewölkt', regen: 'Regen', schnee: 'Schneefall' };
const WEATHER_ICON = { klar: '☀', bewoelkt: '☁', regen: '🌧', schnee: '🌨' };

function stepWeather(dtH) {
  const w = G.weather;
  w.offset += rnd(-0.15, 0.15) * dtH * 12;
  w.offset = clamp(w.offset, -5, 5);
  w.temp = seasonTemp(G.time) + w.offset;
  if (G.time >= w.nextChange) {
    let t = w.forecast;
    if (t === 'niederschlag') t = w.temp <= 1 ? 'schnee' : 'regen';
    if (t !== w.type) {
      const msg = { klar: 'Aufklarend.', bewoelkt: 'Bewölkt, trocken.', regen: 'Regen setzt ein.', schnee: 'Schneefall setzt ein! Winterdienst prüfen.' }[t];
      addLog(t === 'schnee' ? 'warn' : 'info', 'Wetter: ' + msg);
    }
    w.type = t;
    w.nextChange = G.time + rnd(1, 4.5) * HOUR;
    w.forecast = nextWeatherType(w.temp);
    if (w.forecast === 'niederschlag' && w.temp < 2.5) addLog('warn', 'Wetterdienst: In den nächsten Stunden Niederschlag bei Frost möglich. Vorbeugendes Streuen empfohlen.');
  }
  if (w.type === 'regen' && w.temp <= 0.5 && !w.freezingRain) w.type = 'schnee';
  if (w.type === 'schnee' && w.temp > 2) w.type = 'regen';
  // Nebel (Herbst/Winter, früh morgens)
  const dt = new Date(G.time), hh = dt.getHours(), mo = dt.getMonth();
  if (!w.fog && (mo >= 8 || mo <= 2 || G.settings.winter) && hh >= 3 && hh < 9 && w.type !== 'regen' && chance(0.12 * G.difficulty, dtH)) {
    w.fog = true; w.fogUntil = G.time + rnd(1.5, 3.5) * HOUR;
    createIncident('nebel', { d: 0, km: (NET.fogZone.from + NET.fogZone.to) / 2 });
  }
  if (w.fog && (G.time > w.fogUntil || hh >= 12)) { w.fog = false; }
  // Fahrbahnzustand
  const now = G.time;
  for (let i = 0; i < 40; i++) {
    const r = G.road[i];
    const treated = r.treatedUntil > now;
    if (w.type === 'regen') r.wet = Math.min(1, r.wet + dtH * 3);
    else if (w.type === 'schnee') { r.wet = Math.min(1, r.wet + dtH * 2); if (!treated) r.snow = Math.min(10, r.snow + dtH * 2.5); else r.snow = Math.max(0, r.snow - dtH * 4); }
    else { r.wet = Math.max(0, r.wet - dtH * (w.temp > 5 ? 0.8 : 0.35)); r.snow = Math.max(0, r.snow - dtH * (w.temp > 1 ? 3 : 0.2)); }
    if (treated && w.type === 'schnee') r.treatedUntil -= dtH * HOUR * 0.6; // Schnee verbraucht Salz schneller
    const freezing = w.freezingRain || w.temp <= 0.5 + (i >= 23 && i < 26 ? -1.5 : 0) + (i % 7 === 3 ? 0.8 : 0); // Brücken frieren früher
    if (!treated && freezing && (r.wet > 0.35 || r.snow > 0.3)) {
      if (!r.glatt && Math.random() < dtH * (w.freezingRain ? 16 : 3)) r.glatt = true;
    }
    if (r.glatt && (treated || w.temp > 1.8)) r.glatt = false;
    if (inTunnel(i + 0.5)) { r.glatt = false; r.snow = 0; }
  }
}

function isNight(t) { const h = new Date(t).getHours(); return h < 6 || h >= 18; }
function daylight(t) {
  const dt = new Date(t);
  const h = dt.getHours() + dt.getMinutes() / 60;
  const m = dt.getMonth();
  const rise = 6.2 + 1.8 * Math.cos((m + 0.5) / 12 * 2 * Math.PI), set = 18 - 2.3 * Math.cos((m + 0.5) / 12 * 2 * Math.PI);
  if (h < rise - 0.7 || h > set + 0.7) return 0;
  if (h < rise + 0.5) return clamp((h - rise + 0.7) / 1.2, 0, 1);
  if (h > set - 0.5) return clamp((set + 0.7 - h) / 1.2, 0, 1);
  return 1;
}

// ---------- Protokoll ----------
function addLog(level, text) {
  G.log.unshift({ t: G.time, level, text });
  if (G.log.length > 200) G.log.length = 200;
}
function fmtTime(t) { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
const WD_NAMES = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
function fmtDate(t) { const d = new Date(t); return `${WD_NAMES[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`; }
function fmtDur(ms) { const m = Math.max(0, Math.round(ms / MIN)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min'; }
