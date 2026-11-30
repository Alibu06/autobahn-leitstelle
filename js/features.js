'use strict';
// Erweiterungen: Funk & Notrufe, Technik, Meisterei, Planung, Sondertransporte, Großlagen, Bilanz, Erfolge

// ---------- Grundzustand (auch für alte Spielstände) ----------
function initExtensions(g) {
  const T = g.time;
  g.settings = g.settings || { winter: true };
  if (g.budget == null) g.budget = 48200;
  g.salt = g.salt || { t: 186, cap: 300, orders: [], warned: false };
  g.upgrades = g.upgrades || {};
  g.crewSwaps = g.crewSwaps || { max: 2, used: 0 };
  g.calls = g.calls || [];
  g.faults = g.faults || [];
  g.camDown = g.camDown || {};
  g.extraCams = g.extraCams || [];
  g.transports = g.transports || [];
  g.offers = g.offers || [];
  g.planned = g.planned || [];
  g.history = g.history || [];
  g.ach = g.ach || {};
  g.achProg = g.achProg || {};
  g.major = g.major || null;
  g.nextMajorAt = g.nextMajorAt || T + rnd(8, 16) * HOUR;
  g.nextOfferAt = g.nextOfferAt || T + rnd(0.5, 2) * HOUR;
  g.nextTransportAt = g.nextTransportAt || T + rnd(1, 4) * HOUR;
  g.nextFaultAt = g.nextFaultAt || T + rnd(1, 3) * HOUR;
  g.nextFakeCallAt = g.nextFakeCallAt || T + rnd(2, 5) * HOUR;
  g.nextCallId = g.nextCallId || 1;
  g.nextFaultId = g.nextFaultId || 1;
  g.nextStId = g.nextStId || 2291;
  if (!g.roadCond) { g.roadCond = []; for (let i = 0; i < 40; i++) g.roadCond.push(Math.round(rnd(48, 92))); }
  if (!g.tsf) { g.tsf = {}; for (const t of TSF_SECTIONS) g.tsf[t.id] = { open: false, checkedAt: 0, openSince: 0 }; }
  if (!g.ramps) { g.ramps = {}; for (const r of RAMP_METERS) g.ramps[r.id] = { mode: 'aus', green: 6, active: false }; }
  if (!g.today) g.today = newToday(T);
  g.stats.days = g.stats.days || 0;
  g.stats.saltUsed = g.stats.saltUsed || 0;
  let ci = 0;
  for (const v of g.vehicles) {
    if (!v.crew) { v.crew = v.type === 'kolonne' ? 'Team Ost (4)' : v.type === 'sicherung' && v.id === 'SF1' ? `${CREW_NAMES[ci++ % 16]}, ${CREW_NAMES[ci++ % 16]}` : CREW_NAMES[ci++ % 16]; }
    if (v.rest == null) v.rest = Math.round(rnd(55, 95));
    if (v.cond == null) v.cond = Math.round(rnd(58, 92));
    if (v.type === 'streuer' && v.salt == null) v.salt = 12;
  }
  for (const gg of g.gantries) if (gg.defect === undefined) gg.defect = null;
}
function newToday(t) {
  return { date: new Date(t).toDateString(), t, pts: 0, lostStart: G ? G.stats.lostVehH : 0, lost: 0, acc: 0, follow: 0, sec: [], hourly: new Array(24).fill(0), reports: 0, handled: 0, salt: 0, maxJamMorning: 0, frost: false, iceAcc: false };
}

// ---------- kleine Helfer ----------
function tsfAt(d, km) {
  for (const t of TSF_SECTIONS) if (t.d === d && km > Math.min(t.from, t.to) && km < Math.max(t.from, t.to)) return t;
  return null;
}
function rampMeterAt(d, km) {
  const r = RAMP_METERS.find((x) => x.d === d && x.km === km);
  if (!r) return null;
  const st = G.ramps[r.id];
  if (st.mode === 'aus') { st.active = false; return null; }
  if (G.faults.some((f) => !f.fixed && f.kind === 'ramp' && f.ref === r.id)) { st.active = false; return null; }
  return st;
}
function demandBoost(d, jkm) {
  const M = G.major;
  if (!M || M.done || G.time < M.start) return 1;
  if (M.type === 'ferien') return 1.28;
  if (M.type === 'event') return d === 0 ? (jkm == null ? 1.3 : 1.45) : 1;
  return 1;
}
function spend(eur, why) {
  G.budget -= eur;
  addLog('info', `−${fmtEur(eur)}: ${why}`);
}
function canPay(eur) { return G.budget >= eur; }
function fmtEur(x) { return Math.round(x).toLocaleString('de-DE').replace(/\./g, ' ') + ' €'; }
function allCameras() { return CAMERAS.concat(G.extraCams || []); }
function camWorking(c) { return !G.camDown[c.id]; }
function camFor(km) {
  let best = null;
  for (const c of allCameras()) { if (!camWorking(c)) continue; const dd = Math.abs(c.km - km); if (dd <= CAM_RANGE && (!best || dd < Math.abs(best.km - km))) best = c; }
  return best;
}
function sosWorking(km) { return !G.faults.some((f) => !f.fixed && f.kind === 'sos' && Math.abs(f.km - km) < 2.2); }

// ---------- Funk, Telefon, Notrufsäulen ----------
const CALL_KINDS = {
  sos: { label: 'Notrufsäule', color: '#ef4444', av: '☏' },
  polizei: { label: 'Polizei', color: '#3b82f6', av: 'P' },
  meisterei: { label: 'Meisterei', color: '#f5a524', av: 'M' },
  abschlepp: { label: 'Abschleppdienst', color: '#64748b', av: 'A' },
  feuerwehr: { label: 'Feuerwehr', color: '#dc2626', av: 'F' },
  verkehr: { label: 'Wetterdienst', color: '#0ea5e9', av: 'W' },
};
function radioMsg(kind, from, text, options) {
  const c = { id: G.nextCallId++, kind, from, text, t: G.time, state: options && options.length ? 'open' : 'info', options: options || [], qa: [] };
  G.calls.unshift(c);
  if (G.calls.length > 60) G.calls.length = 60;
  if (c.state === 'open') beep(1);
  return c;
}
function openCalls() { return G.calls.filter((c) => c.state === 'open' || c.state === 'ringing'); }

function sosText(inc) {
  if (!inc) return pick(['„… (Rauschen) … Hallo? … ach, Entschuldigung, falscher Knopf.“', '„Ja, hallo, wie weit ist es denn noch bis Nordstadt?“', '„(Kinderstimmen, Lachen) … (aufgelegt)“']);
  switch (inc.type) {
    case 'panne': return inc.data.shoulder ? '„Hallo, ich habe eine Panne. Ich stehe auf dem Standstreifen, Warnblinker ist an.“' : '„Hallo? Mein Auto ist einfach ausgegangen, ich stehe hier am Rand … also halb auf der Straße. Es ist total glatt.“';
    case 'unfall': return inc.blocks.length >= 2 ? '„Hier hat es richtig gekracht! Mehrere Autos stehen quer, da geht nichts mehr!“' : '„Hier ist gerade einer reingefahren, vor mir! Ein Auto steht auf der Fahrbahn.“';
    case 'wild': return `„Da ist ein ${inc.data.what === 'Wildschwein' ? 'Wildschwein' : 'Reh'} auf der Fahrbahn, ich hätte es fast erwischt!“`;
    case 'gegenstand': return `„Da liegt was auf der Fahrbahn … sah aus wie ${inc.data.what === 'Holzpalette' ? 'eine Holzpalette' : inc.data.what === 'Matratze' ? 'eine Matratze' : 'Teile von einer Ladung'}.“`;
  }
  return '„Hallo? Hier ist etwas passiert.“';
}
function sosAnswer(inc, q) {
  if (!inc) return q === 0 ? '„Äh, nein … ich wollte eigentlich nur …“ (aufgelegt)' : q === 1 ? '„Verletzt? Nein, wieso?“' : '„Ja, ja, schon gut.“';
  const lanes = G.cells[inc.d][cellOf(inc.d, inc.km)].lanes;
  if (q === 0) {
    if (inc.type === 'panne') return inc.data.shoulder ? '„Nein, ganz auf dem Standstreifen.“' : '„Ja, so halb auf dem rechten.“';
    if (inc.type === 'unfall') return `„Ja, ${inc.blocks.map((l) => laneName(lanes, l)).join(' und ')} ${inc.blocks.length > 1 ? 'sind' : 'ist'} zu.“`;
    return `„Das liegt auf dem ${laneName(lanes, inc.blocks[0])} Streifen.“`;
  }
  if (q === 1) return inc.type === 'unfall' ? (inc.severity >= 2 ? '„Ich glaube ja, einer bewegt sich nicht!“' : '„Ich glaube nicht, alle sind ausgestiegen.“') : '„Nein, niemand verletzt.“';
  return '„Okay, ich gehe hinter die Planke.“';
}

function spawnIncident(type, o) {
  const viaSos = ['panne', 'unfall', 'wild', 'gegenstand'].includes(type) && Math.random() < 0.55 && !inTunnel(o.km);
  if (viaSos && sosWorking(o.km)) {
    const inc = createIncident(type, { ...o, hidden: true, src: 'sos' });
    makeSosCall(inc, o.d, o.km);
    return inc;
  }
  const hidden = ['panne', 'unfall'].includes(type) && !sosWorking(o.km) && Math.random() < 0.6;
  return createIncident(type, { ...o, hidden, src: hidden ? 'sosdown' : 'polizei' });
}
function makeSosCall(inc, d, km) {
  const sk = Math.round(km / SOS_STEP) * SOS_STEP;
  const c = radioMsg('sos', `Notrufsäule ${sosId(d, km)}`, sosText(inc));
  c.state = 'ringing';
  c.incId = inc ? inc.id : null;
  c.fake = !inc;
  c.d = d; c.km = clamp(sk + (km > sk ? 0.4 : -0.4), 0.2, 39.8);
  beep(3);
  return c;
}
function callById(id) { return G.calls.find((c) => c.id === id); }

function callAsk(c, q) {
  if (!c || c.qa.some((x) => x.q === q)) return;
  if (c.state === 'ringing') c.state = 'open';
  const inc = c.incId ? incById(c.incId) : null;
  const Q = ['„Stehen Sie auf dem Fahrstreifen?“', '„Ist jemand verletzt?“', '„Gehen Sie hinter die Schutzplanke!“'];
  c.qa.push({ q, ask: Q[q], ans: sosAnswer(inc, q) });
  if (q === 2 && inc) addScore(3, 'Anrufer in Sicherheit gebracht');
}
function callCam(c) {
  if (!c) return null;
  if (c.state === 'ringing') c.state = 'open';
  const cam = camFor(c.km);
  if (!cam) { c.camResult = 'Keine funktionierende Kamera in der Nähe.'; return null; }
  const inc = c.incId ? incById(c.incId) : null;
  c.camId = cam.id;
  if (!c.camChecked) { c.camChecked = true; G.achProg.kamera = (G.achProg.kamera || 0) + 1; }
  c.camResult = inc ? `Kamera ${cam.id} zeigt: ${incTitle(inc)}.` : `Kamera ${cam.id} zeigt: nichts Auffälliges an der Säule.`;
  return cam;
}
function callDecide(c, choice) {
  if (!c || c.state === 'done') return;
  const inc = c.incId ? incById(c.incId) : null;
  c.state = 'done';
  if (choice === 'fehlalarm') {
    if (!inc) { addScore(5, 'Fehlalarm richtig erkannt'); G.achProg.fehlalarm = (G.achProg.fehlalarm || 0) + 1; c.result = 'Als Fehlalarm abgelegt.'; }
    else { c.result = 'Als Fehlalarm abgelegt.'; inc.data.dismissed = true; }
    return;
  }
  if (!inc) { addScore(-5, 'Fehlalarm als Ereignis angelegt'); c.result = 'Ereignis angelegt, vor Ort aber nichts gefunden.'; return; }
  if (inc.ended) { c.result = 'Hat sich schon erledigt.'; return; }
  revealIncident(inc, 'sos');
  const fast = G.time - inc.since < 2 * MIN;
  if (fast) addScore(5, 'Notruf schnell bearbeitet');
  c.result = `Ereignis #${inc.id} angelegt.`;
  UI.sel = { kind: 'inc', id: inc.id };
}

function stepComms() {
  const now = G.time;
  for (const c of G.calls) {
    if (c.state === 'ringing' && now - c.t > 3 * MIN) { c.state = 'missed'; addLog('bad', `Notruf von ${c.from} nicht angenommen.`); }
  }
  // verdeckte Ereignisse: Polizei meldet nach einigen Minuten
  for (const inc of G.incidents) {
    if (!inc.hidden || inc.ended) continue;
    const lim = inc.data.dismissed ? 4 * MIN : 6 * MIN;
    if (now - inc.since > lim) {
      revealIncident(inc, 'polizei');
      addScore(-25, `#${inc.id} erst spät durch die Polizei bekannt`);
      const c = G.calls.find((x) => x.incId === inc.id && x.state !== 'done');
      if (c) { c.state = 'done'; c.result = 'Polizei hat das Ereignis inzwischen gemeldet.'; }
      radioMsg('polizei', 'Autobahnpolizei 14/2', `„Wir haben hier ${incTitle(inc).toLowerCase()} bei ${fmtKm(inc.km)}, ${NET.dirs[inc.d].name}. Wusstet ihr das noch nicht?“`);
    }
  }
  // Funksprüche zu laufenden Einsätzen
  for (const inc of G.incidents) {
    if (inc.ended || inc.hidden) continue;
    if (inc.type === 'unfall') {
      const lanes = G.cells[inc.d][cellOf(inc.d, inc.km)].lanes;
      if (inc.phase === 'Polizei vor Ort' && !inc.data.msgPolice) {
        inc.data.msgPolice = true;
        const free = [...Array(lanes).keys()].filter((l) => !inc.blocks.includes(l));
        const adj = free.filter((l) => inc.blocks.some((b) => Math.abs(b - l) === 1));
        if (adj.length && Math.random() < 0.45) {
          const l = adj[0];
          const g = upstreamGantry(inc.d, inc.km, 1, 5);
          radioMsg('polizei', 'Autobahnpolizei 14/2', `„Hier ist viel Glas auf dem ${laneName(lanes, l)} Streifen. Können Sie den auch dichtmachen?“`, [
            { label: `Ja, ${laneName(lanes, l)} sperren`, act: 'extrablock', inc: inc.id, lane: l, g: g ? g.id : '' },
            { label: 'Nein, reicht so', act: 'noop' }]);
        } else radioMsg('polizei', 'Autobahnpolizei 14/2', inc.severity >= 2 ? '„Unfallaufnahme läuft, es gibt Verletzte. Rettungsdienst ist informiert.“' : '„Unfallaufnahme läuft, ein Leichtverletzter.“');
        radioMsg('abschlepp', 'Abschleppdienst Krämer', `„Sind in ${Math.max(5, Math.round((inc.ext.tow - G.time) / MIN))} Minuten an der Stelle.“`);
      }
      if (inc.phase === 'Reinigung' && !inc.data.msgClean) { inc.data.msgClean = true; radioMsg('abschlepp', 'Abschleppdienst Krämer', '„Fahrzeuge sind am Haken. Da liegt aber noch einiges an Trümmern und Öl, das muss die Meisterei machen.“'); }
    }
    if (inc.type === 'tunnelbrand' && !inc.data.msgFire) {
      inc.data.msgFire = true;
      radioMsg('feuerwehr', 'Feuerwehr Haldenberg', `„Sind in ${Math.max(3, Math.round((inc.ext.fire - G.time) / MIN))} Minuten am Portal. Bitte Röhre sperren und die Lüftung an!“`, [
        { label: 'Röhre sperren + Lüftung an', act: 'tunnelall', d: inc.d }, { label: 'Verstanden', act: 'noop' }]);
    }
    if (inc.type === 'falschfahrer' && !inc.data.msgPol) { inc.data.msgPol = true; radioMsg('polizei', 'Autobahnpolizei 14/1', `„Falschfahrer gemeldet bei ${fmtKm(inc.km)}! Wir sind unterwegs. Bitte sofort Verkehrsfunk und Schilderbrücken!“`); }
  }
  // gelegentliche Fehlalarme
  if (now >= G.nextFakeCallAt) {
    G.nextFakeCallAt = now + rnd(3, 7) * HOUR;
    const km = rnd(1, 39);
    if (!inTunnel(km) && sosWorking(km)) makeSosCall(null, rndInt(0, 1), km);
  }
}

// ---------- Technik: Seitenstreifen, Rampen, Störungen ----------
function tsfState(id) {
  const sec = TSF_SECTIONS.find((x) => x.id === id), st = G.tsf[id];
  const lo = Math.min(sec.from, sec.to), hi = Math.max(sec.from, sec.to);
  let snow = false;
  for (let k = lo; k < hi; k++) if (G.road[k].snow > 1.5) snow = true;
  const panne = G.incidents.some((i) => !i.ended && i.type === 'panne' && i.d === sec.d && i.data.shoulder && i.km > lo && i.km < hi);
  const checked = G.time - st.checkedAt < TSF_CHECK_VALID;
  const checking = G.vehicles.find((v) => v.task && v.task.kind === 'pruef' && v.task.tsf === id);
  return { sec, st, snow, panne, checked, checking };
}
function tsfToggle(id, open) {
  const s = tsfState(id);
  if (open) {
    if (!s.checked) { flash('Erst Prüffahrt mit der Streckenkontrolle'); return; }
    if (s.snow) { flash('Schnee auf dem Standstreifen'); return; }
    if (s.panne) { flash('Pannenfahrzeug auf dem Standstreifen'); return; }
    s.st.open = true; s.st.openSince = G.time;
    addLog('info', `Seitenstreifen ${id} (${s.sec.name}) freigegeben.`);
  } else {
    s.st.open = false;
    addLog('info', `Seitenstreifen ${id} geschlossen.`);
  }
}
function stepTechnik(dtH) {
  // Stunden für Erfolge
  let tsfOpen = false, rampOn = false;
  for (const id in G.tsf) if (G.tsf[id].open) tsfOpen = true;
  for (const id in G.ramps) if (G.ramps[id].mode !== 'aus') rampOn = true;
  if (tsfOpen) G.achProg.tsf = (G.achProg.tsf || 0) + dtH;
  if (rampOn) G.achProg.rampe = (G.achProg.rampe || 0) + dtH;
  // Schnee auf freigegebenem Seitenstreifen
  for (const id in G.tsf) {
    if (!G.tsf[id].open) continue;
    const s = tsfState(id);
    if (s.snow && !G.tsf[id].snowWarned) { G.tsf[id].snowWarned = true; addLog('bad', `Seitenstreifen ${id}: Schnee! Bitte schließen.`); }
    if (!s.snow) G.tsf[id].snowWarned = false;
  }
  // Rückstau an Auffahrten
  for (const r of RAMP_METERS) {
    const q = G.rampQ[r.d][r.km] || 0, st = G.ramps[r.id];
    if (st.mode !== 'aus' && q > 60 && !st.warned) { st.warned = true; addLog('warn', `Zuflussampel ${junctionName(r.km)} ${NET.dirs[r.d].arrow}: Rückstau ${Math.round(q)} Fz bis in den Ort.`); }
    if (q < 30) st.warned = false;
  }
  // neue Störungen
  if (G.time >= G.nextFaultAt) {
    const frost = G.weather.temp < 0 ? 1.5 : 1;
    G.nextFaultAt = G.time + rnd(3, 7) * HOUR / frost;
    if (G.faults.filter((f) => !f.fixed).length < 6) createFault();
  }
  // Fachfirmen
  for (const f of G.faults) if (!f.fixed && f.firmAt && G.time >= f.firmAt) fixFault(f, 'Fachfirma');
  G.faults = G.faults.filter((f) => !f.fixed || G.time - f.fixedAt < 30 * MIN);
}
function createFault(kind) {
  kind = kind || pick(['sb', 'sb', 'cam', 'cam', 'tunnel', 'gma', 'sos', 'ramp']);
  const f = { id: G.nextFaultId++, kind, since: G.time, fixed: false, assigned: null, firmAt: 0 };
  if (kind === 'sb') {
    const g = pick(G.gantries.filter((x) => x.defect == null));
    if (!g) return;
    const lanes = lanesAtGantry(g);
    g.defect = rndInt(0, lanes - 1);
    g.closed[g.defect] = false;
    f.ref = g.id; f.km = g.km; f.d = g.d;
    f.label = `SB ${g.id} · ${laneName(lanes, g.defect)} Anzeige defekt`;
    f.effect = `Sperrung des ${laneName(lanes, g.defect)}n Fahrstreifens dort nicht möglich`;
  } else if (kind === 'cam') {
    const c = pick(allCameras().filter((x) => !G.camDown[x.id]));
    if (!c) return;
    G.camDown[c.id] = true;
    f.ref = c.id; f.km = c.km; f.d = c.d;
    f.label = `Kamera ${c.id} · kein Signal`; f.effect = `Abschnitt km ${Math.floor(c.km - 1)}–${Math.ceil(c.km + 1)} ohne Bild`;
  } else if (kind === 'tunnel') {
    if (G.faults.some((x) => !x.fixed && x.kind === 'tunnel')) return;
    const d = rndInt(0, 1);
    f.ref = 'tunnel'; f.km = 23.2; f.d = d;
    f.label = `Tunnelbeleuchtung Röhre ${NET.dirs[d].short} ${pick([40, 50, 60])} %`; f.effect = 'Unfallrisiko im Tunnel erhöht, Kapazität sinkt';
  } else if (kind === 'gma') {
    const s = pick(ICE_SENSORS.filter((x) => !G.faults.some((y) => !y.fixed && y.ref === x.id)));
    if (!s) return;
    f.ref = s.id; f.km = s.km; f.d = null;
    f.label = `Glättemeldeanlage km ${s.km} · Sensor gestört`; f.effect = `Keine automatische Glättewarnung für km ${s.km - 3}–${s.km + 3}`;
  } else if (kind === 'sos') {
    const km = Math.round(rnd(1, 19)) * 2;
    f.ref = 'sos' + km; f.km = km; f.d = rndInt(0, 1);
    f.label = `Notrufsäulen km ${km - 2}–${km + 2} gestört`; f.effect = 'Notrufe von dort kommen nicht an';
  } else if (kind === 'ramp') {
    const r = pick(RAMP_METERS);
    if (G.faults.some((y) => !y.fixed && y.ref === r.id)) return;
    f.ref = r.id; f.km = r.km; f.d = r.d;
    f.label = `Zuflussampel ${junctionName(r.km)} ${NET.dirs[r.d].arrow} ausgefallen`; f.effect = 'Rampendosierung dort nicht möglich';
  }
  f.prio = FAULT_KINDS[kind].prio;
  G.faults.unshift(f);
  addLog('warn', `Störung: ${f.label}.`);
  if (kind === 'tunnel' || kind === 'sb') radioMsg('meisterei', 'Technik-Leitstand', `„Störungsmeldung: ${f.label}. ${f.effect}.“`);
}
function fixFault(f, by) {
  if (f.fixed) return;
  f.fixed = true; f.fixedAt = G.time;
  if (f.kind === 'sb') { const g = gantryById(f.ref); if (g) g.defect = null; }
  if (f.kind === 'cam') delete G.camDown[f.ref];
  G.achProg.reparatur = (G.achProg.reparatur || 0) + 1;
  addLog('good', `Störung behoben (${by}): ${f.label}.`);
}
function firmRepair(f) {
  const k = FAULT_KINDS[f.kind];
  if (!canPay(k.firm[1])) { flash('Budget reicht nicht'); return; }
  spend(k.firm[1], `Fachfirma: ${f.label}`);
  f.firmAt = G.time + k.firm[0] * HOUR;
  f.assigned = 'Fachfirma';
}
// Glätte wird erkannt, wenn ein funktionierender Sensor in der Nähe ist oder sie länger besteht
function iceDetected() {
  const glatt = [];
  G.road.forEach((r, i) => { if (r.glatt) glatt.push(i + 0.5); });
  if (!glatt.length) { G.iceSince = 0; return false; }
  if (!G.iceSince) G.iceSince = G.time;
  for (const km of glatt) for (const s of ICE_SENSORS) if (Math.abs(s.km - km) <= 3 && !G.faults.some((f) => !f.fixed && f.ref === s.id)) return true;
  if (G.vehicles.some((v) => v.status !== 'depot' && glatt.some((k) => Math.abs(k - v.km) < 1))) return true;
  return G.time - G.iceSince > 15 * MIN;
}

// ---------- Meisterei: Salz, Einkauf, Personal ----------
function orderSalt() {
  if (!canPay(SALT_ORDER.price)) { flash('Budget reicht nicht'); return; }
  const inSilo = G.salt.t + G.salt.orders.reduce((a, o) => a + o.t, 0);
  if (inSilo + SALT_ORDER.t > G.salt.cap + 1) { flash('Silo hat nicht genug Platz'); return; }
  spend(SALT_ORDER.price, `${SALT_ORDER.t} t Streusalz bestellt`);
  G.salt.orders.push({ at: G.time + SALT_ORDER.hours * HOUR, t: SALT_ORDER.t });
}
function stepDepot() {
  for (const o of G.salt.orders) if (G.time >= o.at) { G.salt.t = Math.min(G.salt.cap, G.salt.t + o.t); o.done = true; G.salt.warned = false; addLog('good', `Salzlieferung: ${o.t} t im Silo.`); }
  G.salt.orders = G.salt.orders.filter((o) => !o.done);
}
function buy(id) {
  const it = SHOP.find((x) => x.id === id);
  if (!it || G.upgrades[id]) return;
  if (!canPay(it.price)) { flash('Budget reicht nicht'); return; }
  spend(it.price, it.label);
  G.upgrades[id] = G.time;
  const crew = () => pick(CREW_NAMES);
  if (id === 'sf3') { G.vehicles.push({ id: 'SF3', type: 'sicherung', name: 'Sicherungsfahrzeug 3', status: 'depot', d: 0, km: NET.depot.km, legs: [], task: null, wait: 0, work: 0, crew: crew(), rest: 100, cond: 100 }); unlock('flotte'); }
  if (id === 'wd3') { G.vehicles.push({ id: 'WD3', type: 'streuer', name: 'Streufahrzeug 3', status: 'depot', d: 0, km: NET.depot.km, legs: [], task: null, wait: 0, work: 0, crew: crew(), rest: 100, cond: 100, salt: 0 }); unlock('flotte'); }
  if (id === 'cam') G.extraCams.push({ ...CAMERA_SHOP });
  if (id === 'springer') G.crewSwaps.max += 1;
  if (id === 'silo') G.salt.cap += 150;
  addLog('good', `Gekauft: ${it.label}.`);
}
function crewSwap(v) {
  if (!v) return;
  if (v.status !== 'depot') { v.swapPending = true; addLog('info', `${v.id}: Fahrerwechsel nach Rückkehr eingeplant.`); return; }
  if (G.crewSwaps.used >= G.crewSwaps.max) { flash('Heute keine Springer mehr frei'); return; }
  G.crewSwaps.used++;
  const old = v.crew;
  v.crew = v.type === 'kolonne' ? 'Team West (4)' : pick(CREW_NAMES.filter((n) => !old.includes(n)));
  v.rest = 100; v.swapPending = false;
  G.achProg.ausgeruht = (G.achProg.ausgeruht || 0) + 1;
  addLog('good', `${v.id}: Fahrerwechsel, ${v.crew} übernimmt.`);
}
function stepCrewSwaps() { for (const v of G.vehicles) if (v.swapPending && v.status === 'depot') crewSwap(v); }

// ---------- Planung: Wartung, Baustellen ----------
function nextSlot(kind) {
  const d = new Date(G.time);
  const t = new Date(d);
  if (kind === 'nacht') { t.setHours(20, 0, 0, 0); if (t.getTime() <= G.time + 30 * MIN) t.setDate(t.getDate() + 1); }
  else if (kind === 'tag') { t.setHours(10, 0, 0, 0); if (t.getTime() <= G.time + 30 * MIN) t.setDate(t.getDate() + 1); }
  else { t.setHours(8, 0, 0, 0); do { t.setDate(t.getDate() + 1); } while (t.getDay() !== 6); }
  return t.getTime();
}
function projectQuote(o, when, how) {
  const lanesClosed = how === 'voll' ? 3 : how === 'zwei' ? 2 : 1;
  const hours = Math.round(o.hours * (how === 'voll' ? 0.4 : how === 'zwei' ? 0.62 : 1) * 10) / 10;
  const cost = Math.round(o.base * (when === 'nacht' ? 1.375 : when === 'wochenende' ? 1.6 : 1) / 100) * 100;
  const start = nextSlot(when);
  // grobe Verlustzeit aus Tagesganglinie
  let loss = 0;
  for (let h = 0; h < Math.ceil(hours); h++) {
    const hh = (new Date(start).getHours() + h) % 24;
    const wd = new Date(start + h * HOUR).getDay();
    const p = ((wd === 0 || wd === 6) ? PROFILE_WE : PROFILE_WD)[hh];
    const need = PEAK_THROUGH[o.d] * p, cap = (3 - lanesClosed) * LANE_CAP * 0.9;
    loss += lanesClosed >= 3 ? need * 0.25 : Math.max(0, need - cap) * 0.6 + need * 0.02;
  }
  return { lanesClosed, hours, cost, start, loss: Math.round(loss / 5) * 5 };
}
function stepPlanning() {
  const now = G.time;
  if (now >= G.nextOfferAt) {
    G.nextOfferAt = now + rnd(8, 16) * HOUR;
    if (G.offers.length < 2) {
      const pr = pick(PROJECTS);
      // schlechtester Abschnitt
      let best = 1, bv = 999;
      for (let k = 1; k < 38; k++) { if (inTunnel(k + 0.5) || inWorks(k + 0.5) || inTunnel(k + pr.len) || inWorks(k + pr.len)) continue; const v = G.roadCond[k] + rnd(0, 15); if (v < bv) { bv = v; best = k; } }
      const d = rndInt(0, 1);
      G.offers.push({ id: 'P' + (G.nextFaultId++), kind: pr.kind, label: pr.label, d, from: d === 0 ? best : best + pr.len, to: d === 0 ? best + pr.len : best, hours: pr.hours, base: pr.base, when: 'nacht', how: 'eins' });
      addLog('info', `Neuer Baustellen-Auftrag: ${pr.label} km ${best}–${best + pr.len}. Unter „Planung“ einplanen.`);
    }
  }
  for (const p of G.planned) {
    if (p.started) continue;
    if (now >= p.start) {
      p.started = true;
      const lanes = G.cells[p.d][cellOf(p.d, (p.from + p.to) / 2)].lanes;
      const inc = createIncident('baustelle', { d: p.d, km: p.from + (p.d === 0 ? 0.05 : -0.05), project: { ...p, lanesClosed: Math.min(lanes, p.lanesClosed) } });
      p.incId = inc.id;
    }
  }
  G.planned = G.planned.filter((p) => !p.started || (incById(p.incId) && !incById(p.incId).ended) || now - p.start < 30 * MIN);
  // eingeplante Wartungsaufträge starten
  for (const inc of activeIncidents()) {
    if (inc.type !== 'wartung' || inc.phase !== 'offen' || !inc.data.plannedAt || now < inc.data.plannedAt) continue;
    const ak = G.vehicles.find((v) => v.type === 'kolonne' && !v.task && v.status === 'depot' && vehAvailable(v));
    if (ak) { dispatch(ak, inc); inc.data.plannedAt = 0; }
  }
}
function schedule(offerId, when, how) {
  const o = G.offers.find((x) => x.id === offerId);
  if (!o) return;
  const q = projectQuote(o, when, how);
  if (!canPay(q.cost)) { flash('Budget reicht nicht'); return; }
  spend(q.cost, `${o.label} km ${Math.min(o.from, o.to)}–${Math.max(o.from, o.to)}`);
  G.planned.push({ id: o.id, label: o.label, kind: o.kind, d: o.d, from: o.from, to: o.to, start: q.start, hours: q.hours, lanesClosed: q.lanesClosed, night: when === 'nacht', how, cost: q.cost });
  G.offers = G.offers.filter((x) => x !== o);
  addLog('info', `${o.label} eingeplant: ${fmtDate(q.start)} ${fmtTime(q.start)}.`);
}
function finishProject(inc) {
  const lo = Math.min(inc.data.from, inc.data.to), hi = Math.max(inc.data.from, inc.data.to);
  for (let k = lo; k < hi; k++) G.roadCond[k] = Math.min(100, G.roadCond[k] + 35);
  if (inc.data.night) G.achProg.nacht = (G.achProg.nacht || 0) + 1;
}
function planJob(inc, when) {
  inc.data.plannedAt = nextSlot(when);
  addLog('info', `Auftrag #${inc.id} eingeplant für ${fmtDate(inc.data.plannedAt)} ${fmtTime(inc.data.plannedAt)}.`);
}

// ---------- Sondertransporte ----------
function stepTransports(dtH) {
  const now = G.time;
  if (now >= G.nextTransportAt) {
    G.nextTransportAt = now + rnd(20, 40) * HOUR;
    if (!G.transports.some((t) => t.status === 'antrag')) {
      const d = rndInt(0, 1);
      const t = new Date(now); t.setHours(23, 0, 0, 0); if (t.getTime() < now + 2 * HOUR) t.setDate(t.getDate() + 1);
      G.transports.push({ id: 'ST-' + (G.nextStId++), cargo: pick(ST_CARGO), weight: rndInt(72, 128), len: rndInt(32, 58), width: Math.round(rnd(3.6, 4.6) * 10) / 10, speed: 40, d, km: d === 0 ? 0 : 40, start: t.getTime(), status: 'antrag', fee: rndInt(10, 16) * 100, sf: null, viol: [], wait: 0, sfMiss: 0 });
      radioMsg('verkehr', 'Genehmigungsbehörde', '„Neuer Antrag auf Sondertransport. Bitte unter Planung prüfen und genehmigen.“');
    }
  }
  for (const t of G.transports) {
    if (t.status === 'geplant' && now >= t.start) {
      t.status = 'unterwegs';
      t.km = t.d === 0 ? 0 : 40;
      addLog('info', `Sondertransport ${t.id} fährt los (${NET.dirs[t.d].name}). Auflagen beachten!`);
      radioMsg('polizei', 'Polizei-Begleitung', `„${t.id} fährt jetzt los, ${NET.dirs[t.d].name}. ${t.sf ? 'Euer SF ist hinten dran.' : 'Wo bleibt euer Sicherungsfahrzeug für hinten?'}“`);
      beep(1);
    }
    if (t.status !== 'unterwegs') continue;
    const ahead1 = (km) => t.d === 0 ? km : 40 - km;
    const pos = ahead1(t.km);
    // Auflagen prüfen
    const tunStart = ahead1(t.d === 0 ? NET.tunnel.from : NET.tunnel.to);
    const wStart = ahead1(t.d === 0 ? NET.works.from : NET.works.to);
    const needTunnel = pos > tunStart - 0.4 && pos < tunStart + 3.2;
    const needWorks = pos > wStart - 0.4 && pos < wStart + 3.2;
    let blocked = null;
    if (needTunnel && !G.tunnel.closed[1 - t.d]) blocked = `Röhre ${NET.dirs[1 - t.d].name} sperren, ${t.id} fährt im Gegenverkehr durch`;
    if (needWorks) {
      const g = upstreamGantry(t.d, t.d === 0 ? NET.works.from : NET.works.to, 1, 3);
      if (g && !g.closed.slice(0, 2).every(Boolean)) blocked = `Baustelle Feldkirch: SB ${g.id} beide Fahrstreifen sperren`;
    }
    t.blocked = blocked;
    if (blocked) {
      t.wait += dtH * 60;
      if (!t.waitWarned) { t.waitWarned = true; radioMsg('polizei', 'Polizei-Begleitung', `„Wir stehen! ${blocked}, sonst kommen wir nicht durch.“`); addLog('bad', `${t.id} wartet: ${blocked}.`); beep(2); }
      if (t.wait > 8 && !t.viol.includes(blocked)) { t.viol.push(blocked); addScore(-30, `${t.id} musste warten`); }
      continue;
    }
    t.waitWarned = false;
    const sf = t.sf ? G.vehicles.find((v) => v.id === t.sf) : null;
    if (!sf || sf.status !== 'einsatz') {
      t.sfMiss += dtH * 60;
      if (t.sfMiss > 10 && !t.viol.includes('SF')) { t.viol.push('SF'); addScore(-20, `${t.id} ohne Absicherung hinten`); }
      if (chance(0.5 * G.difficulty, dtH) && t.km > 1 && t.km < 39) { createIncident('unfall', { d: t.d, km: clamp(t.km - (t.d === 0 ? 0.15 : -0.15), 0.3, 39.7), follow: true }); t.viol.push('Auffahrunfall'); }
    }
    t.km += (t.d === 0 ? 1 : -1) * t.speed * dtH;
    if (t.km >= 40 || t.km <= 0) {
      t.km = clamp(t.km, 0, 40);
      t.status = 'fertig'; t.doneAt = now;
      const ok = t.viol.length === 0;
      addScore(ok ? 60 : 15, `Sondertransport ${t.id} ${ok ? 'ohne Zwischenfall' : 'mit Problemen'} durch`);
      if (ok) G.achProg.schwer = (G.achProg.schwer || 0) + 1;
      if (sf) sendHome(sf);
    }
  }
  G.transports = G.transports.filter((t) => t.status !== 'fertig' || now - t.doneAt < 2 * HOUR);
}
function transportAction(id, a) {
  const t = G.transports.find((x) => x.id === id);
  if (!t) return;
  if (a === 'ok') { t.status = 'geplant'; G.budget += t.fee; addLog('good', `Sondertransport ${t.id} genehmigt: +${fmtEur(t.fee)}. Start ${fmtDate(t.start)} ${fmtTime(t.start)}.`); }
  if (a === 'later') { t.start += 24 * HOUR; addLog('info', `${t.id}: neuer Termin ${fmtDate(t.start)} ${fmtTime(t.start)}.`); }
  if (a === 'no') { G.transports = G.transports.filter((x) => x !== t); addLog('info', `${t.id} abgelehnt.`); }
  if (a === 'sf') {
    const v = G.vehicles.find((x) => x.type === 'sicherung' && !x.task && vehAvailable(x) && (x.status === 'depot' || x.status === 'rueckfahrt'));
    if (!v) { flash('Kein Sicherungsfahrzeug frei'); return; }
    const startKm = t.status === 'unterwegs' ? t.km : (t.d === 0 ? 0 : 40);
    const r = planRoute(vehFrom(v), { d: t.d, km: clamp(startKm + (t.d === 0 ? -0.1 : 0.1), 0, 40) });
    if (!r) return;
    if (v.status === 'depot') { v.km = NET.depot.km; v.wait = 2 * MIN; }
    v.legs = r.legs.slice(); v.d = v.legs[0].d; v.task = { kind: 'begleit', transport: t.id }; v.status = 'anfahrt';
    t.sf = v.id;
    addLog('info', `${v.id} sichert ${t.id} hinten ab.`);
  }
}

// ---------- Großlagen ----------
function startMajor(type) {
  type = type || pick(Object.keys(MAJOR_TYPES));
  const MT = MAJOR_TYPES[type];
  const M = { type, start: G.time, end: G.time + rnd(MT.hours[0], MT.hours[1]) * HOUR, done: false, follow0: G.stats.follow, lost0: G.stats.lostVehH, goals: {}, data: {}, help: {} };
  G.major = M;
  if (type === 'blitzeis') { G.weather.freezingRain = true; G.weather.type = 'regen'; G.weather.temp = Math.min(G.weather.temp, -0.8); M.deadline = G.time + 2 * HOUR; }
  if (type === 'sturm') { M.data.trees = []; M.data.nextTree = G.time + 2 * MIN; M.data.left = rndInt(4, 6); }
  if (type === 'gefahrgut') {
    let km; do { km = rnd(2, 38); } while (inTunnel(km) || inWorks(km));
    const inc = createIncident('unfall', { d: rndInt(0, 1), km, hazmat: true });
    M.data.inc = inc.id;
  }
  addLog('alarm', `GROSSLAGE: ${MT.name}! ${MT.sub}.`);
  radioMsg('polizei', 'Polizei-Leitstelle', {
    blitzeis: '„Wir bekommen Notrufe im Minutentakt. Können Sie die ganze Strecke auf 60 setzen?“',
    sturm: '„Bei dem Sturm fallen überall Bäume. Wir melden jeden einzelnen, bitte schnell räumen.“',
    ferien: '„Ferienbeginn, das wird heute voll. Seitenstreifen auf, wo es geht.“',
    gefahrgut: '„Gefahrgut! Tanklaster ausgelaufen. Vollsperrung und Umleitung, sofort!“',
    event: '„Konzert im Stadion Nordstadt. Die Auffahrten Richtung Nordstadt werden voll, bitte dosieren.“',
  }[type], type === 'blitzeis' ? [{ label: 'Ja, alle SB auf 60', act: 'sball', v: 'glaette60' }] : []);
  beep(3);
}
function majorGoals() {
  const M = G.major;
  if (!M) return [];
  const follow = G.stats.follow - M.follow0;
  const lost = G.stats.lostVehH - M.lost0;
  const goals = [];
  const sticky = (k, v) => { if (v) M.goals[k] = true; return !!M.goals[k]; };
  if (M.type === 'blitzeis') {
    const gs = G.gantries;
    const ok = gs.filter((g) => g.warn === 'glaette' && g.limit > 0 && g.limit <= 60).length;
    goals.push({ label: 'Alle SB: Glätte + 60', prog: `${ok}/${gs.length}`, ok: sticky('sb', ok >= gs.length - 1) });
    const treated = G.road.filter((r) => r.treatedUntil > G.time && !r.glatt).length;
    const inTime = G.time <= M.deadline;
    goals.push({ label: `Alles gestreut bis ${fmtTime(M.deadline)}`, prog: `${Math.round(treated / 40 * 100)} %`, ok: sticky('streu', inTime && treated >= 37), fail: !inTime && !M.goals.streu });
  }
  if (M.type === 'sturm') {
    const trees = M.data.trees.map(incById).filter(Boolean);
    const open = trees.filter((i) => !i.ended).length;
    goals.push({ label: 'Alle Bäume geräumt', prog: `${trees.length - open}/${trees.length + M.data.left}`, ok: M.data.left === 0 && open === 0 && trees.length > 0 });
    const rep = trees.filter((i) => i.report.sent || (i.ended && i.data.repSent)).length;
    goals.push({ label: 'Für jeden Baum Verkehrsmeldung', prog: `${rep}/${trees.length}`, ok: sticky('rep', trees.length > 0 && M.data.left === 0 && trees.every((i) => i.data.repSent || i.report.sent)) });
  }
  if (M.type === 'ferien') {
    goals.push({ label: 'Verlustzeit unter 900 Fz-h', prog: `${Math.round(lost)}`, ok: lost < 900, fail: lost >= 900 });
    const open = Object.values(G.tsf).filter((t) => t.open).length;
    goals.push({ label: 'Mind. 2 Seitenstreifen frei', prog: `${open}/2`, ok: sticky('tsf', open >= 2) });
  }
  if (M.type === 'gefahrgut') {
    const inc = incById(M.data.inc);
    const fast = inc && (inc.ended || (G.time - inc.since <= 12 * MIN && inc.frac > 0.7));
    goals.push({ label: 'In 12 min: Sperrung + Umleitung', prog: inc ? `${Math.round((inc.frac || 0) * 100)} %` : '–', ok: sticky('fast', fast && inc && inc.frac > 0.7), fail: !M.goals.fast && inc && G.time - inc.since > 12 * MIN });
    goals.push({ label: 'Feuerwehr angefordert', prog: inc && inc.data.fireCalled ? '✓' : '–', ok: sticky('fire', inc && inc.data.fireCalled) });
  }
  if (M.type === 'event') {
    goals.push({ label: 'Verlustzeit unter 700 Fz-h', prog: `${Math.round(lost)}`, ok: lost < 700, fail: lost >= 700 });
    const on = RAMP_METERS.filter((r) => r.d === 0 && G.ramps[r.id].mode !== 'aus').length;
    goals.push({ label: 'Mind. 3 Auffahrten Ri. Nordstadt dosiert', prog: `${on}/3`, ok: sticky('ramp', on >= 3) });
  }
  const maxF = M.type === 'blitzeis' || M.type === 'sturm' ? 2 : 1;
  goals.push({ label: `Max. ${maxF} Folgeunfall${maxF > 1 ? 'e' : ''}`, prog: `${follow}/${maxF}`, ok: follow <= maxF, fail: follow > maxF });
  return goals;
}
function stepMajor() {
  const now = G.time;
  if (!G.major && now >= G.nextMajorAt) startMajor();
  const M = G.major;
  if (!M) return;
  if (M.done) { if (now - M.doneAt > 20 * MIN) G.major = null; return; }
  if (M.type === 'sturm' && M.data.left > 0 && now >= M.data.nextTree) {
    M.data.nextTree = now + rnd(8, 20) * MIN;
    let km; do { km = rnd(1, 39); } while (inTunnel(km));
    const inc = createIncident('gegenstand', { d: rndInt(0, 1), km, what: 'umgestürzter Baum' });
    M.data.trees.push(inc.id); M.data.left--;
  }
  if (M.type === 'sturm') for (const id of M.data.trees) { const i = incById(id); if (i && i.report.sent) i.data.repSent = true; }
  if (M.type === 'blitzeis' && now > M.start + 1.2 * HOUR) G.weather.freezingRain = false;
  const goals = majorGoals();
  const allOk = goals.every((g) => g.ok);
  if (now >= M.end || (allOk && M.type !== 'ferien' && M.type !== 'event' && now > M.start + 40 * MIN)) {
    M.done = true; M.doneAt = now;
    G.weather.freezingRain = false;
    if (M.help.streuer) { const v = G.vehicles.find((x) => x.id === 'WD-L'); if (v) { v.leaving = true; sendHome(v); } }
    const okN = goals.filter((g) => g.ok).length;
    const MT = MAJOR_TYPES[M.type];
    const f = okN / goals.length;
    M.result = { ok: okN, n: goals.length };
    addScore(Math.round(MT.reward[0] * (allOk ? 1 : f * 0.5)), `Großlage „${MT.name}“ (${okN}/${goals.length} Zielen)`);
    const eur = Math.round(MT.reward[1] * (allOk ? 1 : f * 0.4));
    G.budget += eur;
    addLog('good', `Großlage beendet. Extra-Budget: +${fmtEur(eur)}.`);
    if (allOk) { unlock('grosslage'); G.achProg.grosslage3 = (G.achProg.grosslage3 || 0) + 1; }
    G.nextMajorAt = now + rnd(36, 72) * HOUR;
  }
}
function majorHelp(kind) {
  const M = G.major;
  if (!M || M.done) return;
  if (kind === 'streuer') {
    if (M.help.streuer) return;
    if (!canPay(4000)) { flash('Budget reicht nicht'); return; }
    spend(4000, 'Streufahrzeug von AM Ostrach geliehen');
    M.help.streuer = true;
    const v = { id: 'WD-L', type: 'streuer', name: 'Leihfahrzeug AM Ostrach', status: 'depot', d: 0, km: NET.depot.km, legs: [], task: null, wait: 25 * MIN, work: 0, crew: 'Gastfahrer', rest: 100, cond: 100, salt: 12, loan: true };
    G.vehicles.push(v);
    startGritting(v, 'mitte');
    v.wait = 25 * MIN;
  }
  if (kind === 'thw') {
    const acc = activeIncidents().filter((i) => i.type === 'unfall' && !i.hidden).sort((a, b) => b.severity - a.severity)[0];
    if (!acc || M.help.thw) { flash('Kein passender Unfall'); return; }
    if (!canPay(6500)) { flash('Budget reicht nicht'); return; }
    spend(6500, `THW-Bergung für #${acc.id}`);
    M.help.thw = acc.id;
    acc.ext.clear *= 0.5; if (acc.ext.clearAt) acc.ext.clearAt = G.time + (acc.ext.clearAt - G.time) * 0.5;
    acc.ext.tow = Math.min(acc.ext.tow, G.time + 35 * MIN);
  }
  if (kind === 'lkw') {
    if (M.help.lkw) return;
    M.help.lkw = true;
    G.accept = Math.max(20, G.accept - 3);
    addLog('info', 'Lkw-Fahrverbot über den Verkehrsfunk durchgegeben.');
    G.radio.unshift({ t: G.time, text: `${NET.road}: Wegen der Wetterlage gilt ab sofort ein Fahrverbot für Lkw über 7,5 t zwischen ${junctionName(0)} und ${junctionName(40)}.` });
  }
}
function setAllGantries(preset, dirOnly) {
  const p = { glaette60: ['glaette', 60], glaette80: ['glaette', 80], aus: ['', 0], stau100: ['stau', 100] }[preset];
  for (const g of G.gantries) {
    if (dirOnly != null && g.d !== dirOnly) continue;
    if (g.fixed && preset === 'aus') { g.warn = 'baustelle'; g.limit = 80; continue; }
    g.warn = p[0]; g.limit = p[1];
  }
  addLog('info', `Alle Schilderbrücken${dirOnly != null ? ' ' + NET.dirs[dirOnly].name : ''}: ${preset === 'aus' ? 'aus' : WARNINGS[p[0]].label + ' + ' + p[1]}.`);
}

// ---------- Tagesbilanz & Statistik ----------
function gradeOf(day) {
  const p = day.pts;
  const steps = ['E', 'D', 'C', 'C+', 'B', 'B+', 'A', 'A+'];
  let i = p >= 3000 ? 7 : p >= 2300 ? 6 : p >= 1700 ? 5 : p >= 1200 ? 4 : p >= 800 ? 3 : p >= 450 ? 2 : p >= 150 ? 1 : 0;
  if (day.follow >= 3) i--;
  if (day.lost > 30000) i--;
  return steps[clamp(i, 0, 7)];
}
function stepStats() {
  const T = G.today;
  const h = new Date(G.time).getHours();
  const lostNow = G.stats.lostVehH - T.lostStart;
  const add = lostNow - T.lost;
  T.hourly[h] += add;
  T.lost = lostNow;
  if (G.weather.temp < 0 && (h >= 22 || h < 6)) T.frost = true;
  // Stau im Berufsverkehr
  if (h >= 6 && h < 9) for (const i of activeIncidents()) if (i.type === 'stau') T.maxJamMorning = Math.max(T.maxJamMorning, stauLen(i));
  // Unfälle auf Glätte
  for (const i of G.incidents) {
    if (i.type !== 'unfall' || i.data.iceChecked) continue;
    i.data.iceChecked = true;
    const hh = new Date(i.since).getHours();
    if (G.road[Math.floor(clamp(i.km, 0, 39.9))].glatt && (hh >= 22 || hh < 6)) T.iceAcc = true;
  }
  for (const i of G.incidents) if (i.data.securedAt && !i.data.secCounted) { i.data.secCounted = true; const m = (i.data.securedAt - i.since) / MIN; T.sec.push(m); if (m < 10 && i.type === 'unfall') unlock('absicherung'); }
  // Morgenauswertung
  const d = new Date(G.time);
  if (d.getHours() === 6 && d.getMinutes() === 0) { if (T.frost && !T.iceAcc) unlock('salz'); T.frost = false; T.iceAcc = false; }
  if (d.getHours() === 9 && d.getMinutes() === 0 && d.getDay() >= 1 && d.getDay() <= 5 && T.maxJamMorning <= 2) unlock('ohnestau');
  // Akzeptanz-Stunden
  if (G.accept >= 95) G.achProg.akzeptanz = (G.achProg.akzeptanz || 0) + 1 / 60; else G.achProg.akzeptanz = 0;
  // Tageswechsel
  const day = d.toDateString();
  if (day !== T.date) {
    const rec = { date: T.date, t: T.t, pts: Math.round(T.pts), lost: Math.round(T.lost), acc: T.acc, follow: T.follow, secAvg: T.sec.length ? Math.round(T.sec.reduce((a, b) => a + b, 0) / T.sec.length) : null, hourly: T.hourly.map((x) => Math.round(x)), reports: T.reports, handled: T.handled, salt: Math.round(T.salt) };
    rec.grade = gradeOf(rec);
    rec.lostPrev = G.history.length ? G.history[G.history.length - 1].lost : null;
    G.history.push(rec);
    if (G.history.length > 60) G.history.shift();
    G.stats.days++;
    G.budget += DAILY_BUDGET;
    G.crewSwaps.used = 0;
    addLog('good', `Tagesbilanz ${fmtDate(T.t)}: Note ${rec.grade}, ${rec.pts} Punkte, Verlustzeit ${rec.lost} Fz-h. +${fmtEur(DAILY_BUDGET)} Tagesbudget.`);
    if (rec.grade.startsWith('A')) unlock('note_a');
    if (rec.acc >= 5 && rec.follow === 0) unlock('folgefrei');
    G.reportPending = G.history.length - 1;
    // Straßenzustand altert im Winter
    for (let k = 0; k < 40; k++) G.roadCond[k] = Math.max(5, G.roadCond[k] - rnd(0.3, 1.2));
    const keepFrost = T.frost;
    G.today = newToday(G.time);
    G.today.frost = keepFrost && d.getHours() < 6;
    G.stats.dayLost = 0;
  }
  checkAchievements();
}

// ---------- Erfolge ----------
function unlock(id) {
  if (!G.ach || G.ach[id]) return;
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) return;
  G.ach[id] = G.time;
  addLog('good', `🏆 Erfolg freigeschaltet: ${a.title}`);
  if (typeof toast === 'function') toast(`🏆 ${a.title}`, a.desc);
}
function achValue(a) {
  switch (a.id) {
    case 'meldungen': return G.stats.reports;
    case 'punkte': return G.stats.score;
    case 'dauer': return G.stats.days;
    case 'streuer': return G.stats.saltUsed;
    default: return G.achProg[a.id] || 0;
  }
}
function checkAchievements() {
  for (const a of ACHIEVEMENTS) if (a.goal && !G.ach[a.id] && achValue(a) >= a.goal) unlock(a.id);
  if (G.budget >= 100000) unlock('budget');
}

// ---------- pro Spielminute ----------
function stepFeatures() {
  const dtH = 1 / 60;
  stepComms();
  stepTechnik(dtH);
  stepDepot();
  stepCrewSwaps();
  stepPlanning();
  stepMajor();
  stepStats();
  // Leihfahrzeug nach Großlage entfernen
  G.vehicles = G.vehicles.filter((v) => !(v.leaving && v.status === 'depot'));
}
