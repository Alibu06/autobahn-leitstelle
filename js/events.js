'use strict';
// Ereignisse: Entstehung, Ablauf, erforderliche Maßnahmen, Bewertung

const INC_TYPES = {
  unfall: { name: 'Unfall', icon: '💥', base: 60, prio: 2 },
  panne: { name: 'Pannenfahrzeug', icon: '🚗', base: 30, prio: 4 },
  wild: { name: 'Tier auf Fahrbahn', icon: '🦌', base: 30, prio: 3 },
  gegenstand: { name: 'Gegenstand auf Fahrbahn', icon: '📦', base: 25, prio: 3 },
  falschfahrer: { name: 'Falschfahrer', icon: '⛔', base: 80, prio: 0 },
  tunnelbrand: { name: 'Fahrzeugbrand im Tunnel', icon: '🔥', base: 120, prio: 0 },
  nebel: { name: 'Nebel', icon: '🌫', base: 40, prio: 5 },
  glaette: { name: 'Glätte', icon: '❄', base: 50, prio: 3 },
  stau: { name: 'Stau', icon: '🚦', base: 20, prio: 6 },
  wartung: { name: 'Wartungsauftrag', icon: '🛠', base: 40, prio: 9 },
  baustelle: { name: 'Baustelle', icon: '🏗', base: 60, prio: 8 },
  sperrung: { name: 'Einsatzbedingte Sperrung', icon: '🚓', base: 30, prio: 2 },
};

function incById(id) { return G.incidents.find((i) => i.id === id); }
function activeIncidents() { return G.incidents.filter((i) => !i.ended); }
function knownIncidents() { return G.incidents.filter((i) => !i.ended && !i.hidden); }

function createIncident(type, o) {
  const inc = {
    id: G.nextId++, type, d: o.d, km: o.km, since: G.time, blocks: [], secured: false,
    report: { sent: false, at: 0 }, ended: false, endedAt: 0, phase: 'neu', ext: {}, work: 0,
    sc: { sum: 0, n: 0 }, follow: !!o.follow, seen: false, data: {}, hidden: !!o.hidden, src: o.src || null,
  };
  const lanes = G.cells[o.d][cellOf(o.d, o.km)].lanes;
  const t = G.time;
  switch (type) {
    case 'unfall': {
      const r = Math.random();
      let n = r < 0.55 ? 1 : r < 0.92 ? 2 : lanes;
      n = Math.min(n, lanes);
      const start = rndInt(0, lanes - n);
      inc.blocks = Array.from({ length: n }, (_, i) => start + i);
      inc.severity = n === lanes ? 3 : n;
      if (!o.hazmat && !o.follow && Math.random() < 0.04 && !inTunnel(o.km)) o = { ...o, hazmat: true };
      if (o.hazmat) { inc.blocks = Array.from({ length: lanes }, (_, i) => i); inc.severity = 3; inc.data.hazmat = true; }
      inc.ext.police = t + rnd(6, 13) * MIN;
      inc.ext.tow = inc.ext.police + rnd(14, 32) * MIN;
      inc.ext.clear = rnd(10, 25 + inc.severity * 8) * MIN * (inc.severity >= 2 && G.upgrades.kran ? 0.62 : 1) * (o.hazmat ? 4 : 1);
      if (inc.severity >= 2) inc.ext.rescue = t + rnd(7, 12) * MIN;
      inc.phase = 'erstmeldung';
      break;
    }
    case 'panne': {
      const onLane = Math.random() < 0.65 || inTunnel(o.km);
      inc.blocks = onLane ? [lanes - 1] : [];
      inc.data.shoulder = !onLane;
      inc.ext.tow = t + rnd(18, 42) * MIN;
      inc.phase = 'wartet auf Abschleppdienst';
      break;
    }
    case 'wild':
    case 'gegenstand': {
      inc.blocks = [rndInt(0, lanes - 1)];
      inc.work = (type === 'wild' ? rnd(7, 12) : rnd(4, 8)) * MIN;
      inc.phase = 'Räumung erforderlich';
      inc.data.what = o.what || (type === 'wild' ? pick(['Reh', 'Wildschwein', 'Fuchs', 'Reh']) : pick(['Ladungsteile', 'Reifenteile', 'Holzpalette', 'Matratze', 'Auspuffteil']));
      if (o.what === 'umgestürzter Baum') { inc.work = rnd(14, 24) * MIN; inc.blocks = lanes > 2 ? [rndInt(1, 2), 2].filter((v, i, a) => a.indexOf(v) === i) : [1]; }
      break;
    }
    case 'falschfahrer': {
      inc.ext.police = t + rnd(6, 14) * MIN;
      inc.phase = 'unterwegs';
      inc.data.speed = rnd(70, 110);
      break;
    }
    case 'tunnelbrand': {
      inc.blocks = Array.from({ length: lanes }, (_, i) => i);
      inc.ext.fire = t + rnd(7, 11) * MIN;
      inc.ext.ext = rnd(25, 50) * MIN;
      inc.phase = 'Brand';
      inc.work = 15 * MIN;
      break;
    }
    case 'nebel':
      inc.phase = 'aktiv';
      break;
    case 'sperrung':
      inc.blocks = o.blocks || Array.from({ length: lanes }, (_, i) => i);
      inc.ext.until = t + o.mins * MIN;
      inc.data.why = o.why; inc.data.heli = !!o.heli; inc.data.parent = o.parent || null;
      inc.phase = 'aktiv';
      break;
    case 'glaette':
      inc.phase = 'aktiv';
      inc.data.lastSeen = t;
      break;
    case 'stau':
      inc.data = { tail: o.tail, head: o.head, miss: 0, maxLen: 0 };
      inc.phase = 'aktiv';
      break;
    case 'baustelle': {
      const pr = o.project;
      inc.range = [pr.from, pr.to];
      inc.data = { label: pr.label, how: pr.how, lanesClosed: pr.lanesClosed, hours: pr.hours, night: pr.night, cost: pr.cost, from: pr.from, to: pr.to, kind: pr.kind };
      inc.blocks = Array.from({ length: pr.lanesClosed }, (_, i) => lanes - 1 - i).reverse();
      inc.work = pr.hours * HOUR;
      inc.phase = 'Arbeiten';
      if (pr.lanesClosed >= lanes) { const u = NET.detours.find((x) => (pr.from + pr.to) / 2 > Math.min(x.a, x.b) && (pr.from + pr.to) / 2 < Math.max(x.a, x.b)); inc.data.detour = u ? u.id : null; }
      break;
    }
    case 'wartung': {
      const jk = o.job;
      inc.data = { kind: jk.kind, label: jk.label, lane: jk.lane != null ? jk.lane : lanes - 1, hours: rnd(jk.hours[0], jk.hours[1]) };
      inc.work = inc.data.hours * HOUR;
      inc.phase = 'offen';
      break;
    }
  }
  G.incidents.push(inc);
  if (type === 'unfall') { G.stats.accidents++; G.today.acc++; }
  if (inc.follow) { G.stats.follow++; G.today.follow++; addScore(-60, 'Folgeunfall'); }
  if (inc.hidden) return inc;
  announceIncident(inc);
  return inc;
}

function announceIncident(inc) {
  const type = inc.type;
  if (type === 'baustelle') { addLog('info', `Baustelle #${inc.id} eingerichtet: ${inc.data.label}, ${NET.dirs[inc.d].name} km ${inc.data.from}–${inc.data.to}.`); return; }
  if (type !== 'wartung' && type !== 'stau') {
    const where = type === 'nebel' ? `${NET.road} km ${NET.fogZone.from}–${NET.fogZone.to}, beide Richtungen` : `${NET.road} ${NET.dirs[inc.d].name}, ${fmtKm(inc.km)}`;
    addLog(prioLevel(inc), `${inc.follow ? 'FOLGEUNFALL! ' : ''}${incTitle(inc)} – ${where}`);
    beep(INC_TYPES[type].prio <= 2 ? 2 : 1);
  } else if (type === 'stau') {
    addLog('info', `Stau gemeldet: ${NET.dirs[inc.d].name}, ${stauText(inc)}`);
  } else {
    addLog('info', `Neuer Wartungsauftrag: ${inc.data.label}, ${NET.dirs[inc.d].name} ${fmtKm(inc.km)}`);
  }
}

// verdecktes Ereignis bekannt machen (Notruf beantwortet, Kamera, Polizei)
function revealIncident(inc, how) {
  if (!inc || !inc.hidden) return;
  inc.hidden = false;
  const dl = G.time - inc.since;
  for (const k of ['police', 'tow', 'rescue', 'fire']) if (inc.ext[k]) inc.ext[k] += dl;
  inc.data.revealedAt = G.time;
  inc.data.revealHow = how;
  announceIncident(inc);
}

function prioLevel(inc) { return INC_TYPES[inc.type].prio <= 2 ? 'alarm' : 'warn'; }

function incTitle(inc) {
  const T = INC_TYPES[inc.type];
  const lanes = G.cells[inc.d] ? G.cells[inc.d][cellOf(inc.d, inc.km)].lanes : 3;
  switch (inc.type) {
    case 'unfall': return inc.data.hazmat ? 'Gefahrgutunfall – Vollsperrung' : inc.severity === 3 ? 'Unfall – Vollsperrung' : `Unfall, ${inc.blocks.length} Fahrstreifen blockiert`;
    case 'baustelle': return `${inc.data.label} km ${inc.data.from}–${inc.data.to}`;
    case 'panne': return inc.data.shoulder ? 'Pannenfahrzeug auf Standstreifen' : 'Pannenfahrzeug auf rechtem Fahrstreifen';
    case 'wild': return `${inc.data.what} auf Fahrbahn (${laneName(lanes, inc.blocks[0])} Fahrstreifen)`;
    case 'gegenstand': return `${inc.data.what} auf Fahrbahn (${laneName(lanes, inc.blocks[0])} Fahrstreifen)`;
    case 'stau': return `Stau ${stauLen(inc).toFixed(0)} km`;
    case 'wartung': return inc.data.label;
    case 'glaette': return `Glätte ${NET.dirs[inc.d].name}`;
    case 'sperrung': return `${inc.blocks.length >= lanes ? 'Vollsperrung' : 'Sperrung'}: ${inc.data.why}`;
    default: return T.name;
  }
}
function stauLen(inc) { return Math.abs(inc.data.head - inc.data.tail) + 1; }
function stauTailKm(inc) { return inc.d === 0 ? inc.data.tail : 40 - inc.data.tail; }
function stauText(inc) {
  const tk = stauTailKm(inc), hk = inc.d === 0 ? inc.data.head + 1 : 39 - inc.data.head;
  return `${stauLen(inc).toFixed(0)} km zwischen km ${Math.min(tk, hk)} und km ${Math.max(tk, hk)}`;
}

function addScore(p, why) {
  G.stats.score += p;
  if (G.today) G.today.pts += p;
  if (p > 0 && G.budget != null) G.budget += Math.round(p * 12);
  if (why) addLog(p >= 0 ? 'good' : 'bad', `${p >= 0 ? '+' : ''}${Math.round(p)} Punkte: ${why}`);
}

// ---------- Maßnahmen-Prüfung ----------
function vehiclesAt(inc, kind) {
  return G.vehicles.filter((v) => v.task && v.task.incId === inc.id && v.status === 'einsatz' && (!kind || v.task.kind === kind));
}
function vehiclesFor(inc) { return G.vehicles.filter((v) => v.task && v.task.incId === inc.id); }

function gantryMeasures(inc, opts) {
  const res = [];
  let g = upstreamGantry(inc.d, inc.km, 1, opts.maxDist || 5);
  if (g && opts.close && opts.close.includes(g.defect)) { const g2 = upstreamGantry(inc.d, inc.km, 2, 8); if (g2) g = g2; }
  if (!g) { res.push({ label: 'Keine Schilderbrücke vor der Stelle', ok: true, w: 0 }); return res; }
  if (opts.close) {
    const lanes = lanesAtGantry(g);
    const need = opts.close.filter((l) => l < lanes);
    const ok = need.every((l) => g.closed[l]);
    res.push({ label: `SB ${g.id}: ${need.length === lanes ? 'alle Fahrstreifen' : need.map((l) => laneName(lanes, l)).join(' + ') + ' Fahrstreifen'} sperren (✕)`, ok, w: opts.closeW || 2, g: g.id });
  }
  if (opts.limit) res.push({ label: `SB ${g.id}: Tempo ≤ ${opts.limit}`, ok: g.limit > 0 && g.limit <= opts.limit, w: 1, g: g.id });
  if (opts.warn) res.push({ label: `SB ${g.id}: Warnung „${opts.warn.map((w) => WARNINGS[w].label).join('“ / „')}“`, ok: opts.warn.includes(g.warn), w: opts.warnW || 1, g: g.id });
  return res;
}

function measures(inc) {
  const m = [];
  const rep = (w = 1) => m.push({ label: 'Verkehrsmeldung gesendet', ok: inc.report.sent, w, report: true });
  const secured = vehiclesAt(inc, 'sichern').length > 0;
  inc.secured = secured;
  switch (inc.type) {
    case 'unfall': {
      m.push({ label: 'Sicherungsfahrzeug vor Ort', ok: secured, w: 3 });
      m.push(...gantryMeasures(inc, { close: inc.blocks, limit: 80, warn: ['unfall', 'stau', 'gefahr'] }));
      if (inc.severity === 3) m.push(detourMeasure(inc));
      if (inc.data.hazmat) m.push({ label: 'Feuerwehr (Gefahrgutzug) angefordert', ok: !!inc.data.fireCalled, w: 2, firecall: true });
      rep();
      break;
    }
    case 'panne':
      if (inc.data.shoulder) {
        const ts = tsfAt(inc.d, inc.km);
        if (ts && (G.tsf[ts.id].open || inc.data.tsfWas)) { inc.data.tsfWas = true; m.push({ label: `Seitenstreifen ${ts.id} schließen (Panne steht drauf!)`, ok: !G.tsf[ts.id].open, w: 4, tsf: ts.id }); }
        rep(1); m.push(...gantryMeasures(inc, { warn: ['gefahr', 'unfall'] })); break;
      }
      m.push({ label: 'Sicherungsfahrzeug vor Ort', ok: secured, w: 3 });
      m.push(...gantryMeasures(inc, { close: inc.blocks, limit: 100 }));
      rep();
      break;
    case 'wild':
    case 'gegenstand': {
      const coming = vehiclesFor(inc).length > 0;
      m.push({ label: 'Meisterei-Fahrzeug zur Räumung alarmiert', ok: coming, w: 3 });
      m.push(...gantryMeasures(inc, { limit: 100, warn: ['gefahr'] }));
      rep(2);
      break;
    }
    case 'falschfahrer': {
      m.push({ label: 'Verkehrsmeldung (sofort!)', ok: inc.report.sent, w: 4, report: true });
      const gs = G.gantries.filter((g) => g.d === inc.d && ahead(inc.d, g.km, inc.km) >= 0 && ahead(inc.d, g.km, inc.km) <= 9);
      const warned = gs.filter((g) => g.warn === 'falsch').length;
      const need = Math.min(2, gs.length);
      m.push({ label: `Warnung „Falschfahrer“ auf ${need} SB vor dem Falschfahrer (${warned}/${need})`, ok: warned >= need, w: 2, gs: gs.map((g) => g.id) });
      break;
    }
    case 'tunnelbrand': {
      const portal = upstreamGantry(inc.d, NET.tunnel[inc.d === 0 ? 'from' : 'to'], 1, 3);
      m.push({ label: `Tunnelröhre ${NET.dirs[inc.d].short} gesperrt`, ok: G.tunnel.closed[inc.d], w: 4 });
      if (portal) m.push({ label: `Portal-SB ${portal.id}: alle Fahrstreifen ✕`, ok: portal.closed.slice(0, lanesAtGantry(portal)).every(Boolean), w: 2, g: portal.id });
      m.push({ label: 'Tunnellüftung eingeschaltet', ok: G.tunnel.vent, w: 2 });
      m.push(detourMeasure(inc, 'U19'));
      rep();
      break;
    }
    case 'nebel': {
      const gs = G.gantries.filter((g) => g.km >= NET.fogZone.from - 1.5 && g.km <= NET.fogZone.to);
      const ok = gs.filter((g) => g.warn === 'nebel' && g.limit > 0 && g.limit <= 60).length;
      m.push({ label: `Nebelwarnung + Tempo 60 auf SB im Nebelgebiet (${ok}/${gs.length})`, ok: ok === gs.length, w: 3, frac: ok / gs.length, gs: gs.map((g) => g.id) });
      rep();
      break;
    }
    case 'glaette': {
      const gritting = G.vehicles.some((v) => v.task && v.task.kind === 'streuen');
      m.push({ label: 'Streufahrzeug im Einsatz', ok: gritting, w: 3 });
      const gs = glatteGantries(inc.d);
      const ok = gs.filter((g) => g.warn === 'glaette' && g.limit > 0 && g.limit <= 80).length;
      m.push({ label: `Glättewarnung + Tempo ≤ 80 vor glatten Abschnitten (${ok}/${gs.length})`, ok: gs.length === 0 || ok === gs.length, w: 2, frac: gs.length ? ok / gs.length : 1, gs: gs.map((g) => g.id) });
      rep();
      break;
    }
    case 'stau': {
      const g = upstreamGantry(inc.d, cellMid(inc.d, inc.data.tail), 1, 4.5);
      if (g) {
        m.push({ label: `Stauende sichern: SB ${g.id} Warnung „Stau“`, ok: g.warn === 'stau' || g.warn === 'unfall', w: 3, g: g.id });
        m.push({ label: `SB ${g.id}: Tempo ≤ 100`, ok: g.limit > 0 && g.limit <= 100, w: 1, g: g.id });
      } else m.push({ label: 'Keine Schilderbrücke vor dem Stauende', ok: true, w: 0 });
      if (stauLen(inc) >= 3) rep();
      break;
    }
    case 'sperrung': {
      m.push(...gantryMeasures(inc, { close: inc.blocks, limit: 80, warn: ['unfall', 'gefahr'], closeW: 3 }));
      rep();
      break;
    }
    case 'baustelle': {
      m.push(...gantryMeasures(inc, { close: inc.blocks, limit: 80, warn: ['baustelle'], closeW: 3, maxDist: 5 }));
      if (inc.data.detour) m.push(detourMeasure(inc, inc.data.detour));
      rep(1);
      break;
    }
    case 'wartung': {
      if (inc.phase === 'offen' || inc.phase === 'Anfahrt') { m.push({ label: 'Arbeitskolonne beauftragen (am besten außerhalb der Hauptverkehrszeit)', ok: vehiclesFor(inc).length > 0, w: 0 }); break; }
      m.push(...gantryMeasures(inc, { close: [inc.data.lane], limit: 80, warn: ['baustelle'], closeW: 3 }));
      break;
    }
  }
  return m;
}

function detourMeasure(inc, forceId) {
  const u = forceId ? NET.detours.find((x) => x.id === forceId) : NET.detours.find((x) => inc.km > Math.min(x.a, x.b) && inc.km < Math.max(x.a, x.b));
  if (!u) return { label: 'Keine Umleitung verfügbar', ok: true, w: 0 };
  return { label: `Umleitung ${u.id} ${NET.dirs[inc.d].name} aktivieren`, ok: G.detours[u.id].active[inc.d], w: 2, detour: u.id };
}

function glatteGantries(d) {
  const res = new Set();
  for (let km = 0; km < 40; km++) {
    if (!G.road[km].glatt && !(G.road[km].snow > 1)) continue;
    const g = upstreamGantry(d, km + 0.5, 1, 4);
    if (g) res.add(g);
  }
  return [...res];
}

function measureFrac(inc) {
  const m = measures(inc);
  let s = 0, t = 0;
  for (const x of m) { t += x.w; s += x.w * (x.frac != null ? x.frac : x.ok ? 1 : 0); }
  return t ? s / t : 1;
}

// ---------- Ablauf je Schritt ----------
function stepIncidents(dtH) {
  const now = G.time;
  for (const inc of G.incidents) {
    if (inc.ended) continue;
    const frac = measureFrac(inc);
    inc.frac = frac;
    if (inc.type !== 'wartung' || inc.phase === 'Arbeiten') { inc.sc.sum += frac * dtH; inc.sc.n += dtH; }
    const onsite = G.vehicles.filter((v) => v.task && v.task.incId === inc.id && v.status === 'einsatz');
    switch (inc.type) {
      case 'unfall': {
        if (inc.phase === 'erstmeldung' && now >= inc.ext.police) { inc.phase = 'Polizei vor Ort'; addLog('info', `#${inc.id}: Polizei an der Unfallstelle ${fmtKm(inc.km)}.`); }
        if (inc.ext.rescue && !inc.ext.rescueLogged && now >= inc.ext.rescue) { inc.ext.rescueLogged = true; addLog('info', `#${inc.id}: Rettungsdienst und Feuerwehr vor Ort.`); }
        if (inc.phase === 'Polizei vor Ort' && now >= inc.ext.tow) { inc.phase = 'Bergung'; inc.ext.clearAt = now + inc.ext.clear; addLog('info', `#${inc.id}: Abschleppdienst vor Ort, Bergung läuft.`); }
        if (inc.phase === 'Bergung' && now >= inc.ext.clearAt) {
          inc.phase = 'Reinigung';
          inc.blocks = [inc.blocks[inc.blocks.length - 1]];
          inc.work = rnd(8, 14) * MIN;
          addLog('warn', `#${inc.id}: Fahrzeuge geborgen. Trümmer/Betriebsstoffe auf ${inc.blocks.length} Fahrstreifen – Meisterei muss reinigen.`);
        }
        if (inc.phase === 'Reinigung' && onsite.length) {
          inc.work -= dtH * HOUR * workRate(onsite);
          if (inc.work <= 0) endIncident(inc, 'Unfallstelle geräumt und gereinigt');
        }
        break;
      }
      case 'panne':
        if (now >= inc.ext.tow) endIncident(inc, 'Pannenfahrzeug abgeschleppt');
        break;
      case 'wild':
      case 'gegenstand':
        if (onsite.length) {
          inc.phase = 'Räumung läuft';
          inc.work -= dtH * HOUR * workRate(onsite);
          if (inc.work <= 0) endIncident(inc, 'Fahrbahn geräumt');
        }
        break;
      case 'falschfahrer': {
        inc.km -= (inc.d === 0 ? 1 : -1) * inc.data.speed * dtH;
        if (now >= inc.ext.police) endIncident(inc, 'Falschfahrer von der Polizei gestoppt');
        else if (inc.km < 0.3 || inc.km > 39.7) endIncident(inc, 'Falschfahrer hat den Streckenabschnitt verlassen');
        break;
      }
      case 'tunnelbrand':
        if (inc.phase === 'Brand' && now >= inc.ext.fire) { inc.phase = 'Löscharbeiten'; inc.ext.outAt = now + inc.ext.ext * (G.tunnel.vent ? 1 : 1.6); addLog('info', `#${inc.id}: Feuerwehr im Tunnel, Löscharbeiten laufen.`); }
        if (inc.phase === 'Löscharbeiten' && now >= inc.ext.outAt) { inc.phase = 'Inspektion'; addLog('warn', `#${inc.id}: Brand gelöscht. Tunnel muss von der Streckenkontrolle inspiziert werden.`); }
        if (inc.phase === 'Inspektion' && vehiclesAt(inc, 'inspektion').length) {
          inc.work -= dtH * HOUR;
          if (inc.work <= 0) { inc.phase = 'Freigabe'; inc.blocks = []; addLog('good', `#${inc.id}: Tunnel inspiziert. Röhre kann wieder freigegeben werden.`); }
        }
        if (inc.phase === 'Freigabe' && !G.tunnel.closed[inc.d]) endIncident(inc, 'Tunnel wieder freigegeben');
        break;
      case 'sperrung':
        if (now >= inc.ext.until) endIncident(inc, 'Sperrung aufgehoben');
        break;
      case 'nebel':
        if (!G.weather.fog) endIncident(inc, 'Nebel hat sich aufgelöst');
        break;
      case 'glaette': {
        const any = G.road.some((r) => r.glatt);
        if (any) inc.data.lastSeen = now;
        else if (now - inc.data.lastSeen > 10 * MIN) endIncident(inc, 'Fahrbahn wieder griffig');
        break;
      }
      case 'wartung':
        if (inc.phase === 'Arbeiten') {
          inc.work -= dtH * HOUR * workRate(onsite);
          if (inc.work <= 0) { G.roadCond[Math.floor(inc.km)] = Math.min(100, G.roadCond[Math.floor(inc.km)] + 8); endIncident(inc, 'Wartungsarbeiten abgeschlossen'); }
        }
        break;
      case 'baustelle':
        inc.work -= dtH * HOUR;
        if (inc.work <= 0) { finishProject(inc); endIncident(inc, 'Baustelle abgeschlossen, Fahrbahn wieder frei'); }
        break;
    }
  }
}

function endIncident(inc, why) {
  if (inc.ended) return;
  inc.ended = true;
  inc.endedAt = G.time;
  inc.blocks = [];
  const avg = inc.sc.n > 0 ? inc.sc.sum / inc.sc.n : (inc.frac || 0);
  inc.finalFrac = avg;
  const base = INC_TYPES[inc.type].base;
  let pts = Math.round(base * (avg * 1.4 - 0.4));
  if (inc.type === 'stau' && stauLen(inc) < 2 && inc.data.maxLen < 2) pts = Math.max(0, Math.round(pts / 2));
  G.stats.handled++;
  if (G.today) G.today.handled++;
  addLog('good', `#${inc.id} beendet: ${why}. Maßnahmen-Erfüllung ${Math.round(avg * 100)} %.`);
  addScore(pts, `${INC_TYPES[inc.type].name} #${inc.id}`);
  // Fahrzeuge zurück
  for (const v of G.vehicles) if (v.task && v.task.incId === inc.id) sendHome(v);
  if (!inc.report.sent) inc.removeAt = G.time + 3 * MIN;
}

// ---------- Risiko & neue Ereignisse ----------
function trafficLoad() {
  let s = 0;
  for (let d = 0; d < 2; d++) for (const c of G.cells[d]) s += c.k;
  return s / 1500;
}

function stepRisk(dtH) {
  const diff = G.difficulty;
  const load = trafficLoad();
  const busy = activeIncidents().filter((i) => !['stau', 'wartung', 'glaette', 'nebel'].includes(i.type)).length;
  // Folgeunfälle an ungesicherten Stellen
  for (const inc of activeIncidents()) {
    const f = inc.frac != null ? inc.frac : 0;
    const c = G.cells[inc.d][cellOf(inc.d, inc.km)];
    const env = cellEnvironment(inc.d, cellOf(inc.d, inc.km));
    const dens = clamp(c.k / (c.lanes * 20), 0.2, 1.5);
    let rate = 0;
    switch (inc.type) {
      case 'unfall': rate = inc.phase === 'Reinigung' ? 0.08 : 0.25; break;
      case 'panne': rate = inc.data.shoulder ? (tsfAt(inc.d, inc.km) && G.tsf[tsfAt(inc.d, inc.km).id].open ? 0.5 : 0.02) : 0.18; break;
      case 'baustelle': rate = 0.15; break;
      case 'wild': rate = 0.3; break;
      case 'gegenstand': rate = 0.25; break;
      case 'sperrung': rate = 0.3; break;
      case 'falschfahrer': rate = 0; break;
      case 'stau': rate = 0.12 * clamp(stauLen(inc) / 2, 0.5, 2); break;
      case 'wartung': rate = inc.phase === 'Arbeiten' ? 0.2 : 0; break;
    }
    if ((inc.data.followCount || 0) >= 1 || inc.follow || busy >= 7) rate = 0;
    if (inc.data.riskUntil > G.time) rate *= inc.data.riskX;
    if (rate > 0) {
      rate *= Math.pow(1 - 0.92 * f, 1.5) * dens * Math.sqrt(env.risk) * diff * (1.5 - 0.5 * G.accept / 100);
      if (chance(rate, dtH)) {
        let km = inc.km;
        if (inc.type === 'stau') km = cellMid(inc.d, inc.data.tail);
        km = clamp(km - (inc.d === 0 ? 1 : -1) * rnd(0.05, 0.6), 0.2, 39.8);
        if (activeIncidents().some((o) => o !== inc && o.d === inc.d && o.type === 'unfall' && Math.abs(o.km - km) < 0.5)) continue;
        inc.data.followCount = (inc.data.followCount || 0) + 1;
        createIncident('unfall', { d: inc.d, km, follow: true });
      }
    }
    if (inc.type === 'falschfahrer') {
      const r = 0.45 * (1 - 0.85 * f) * diff * clamp(load, 0.3, 1.5) * (G.time - inc.since < 4 * MIN ? 0.15 : 1);
      if (chance(r, dtH)) {
        createIncident('unfall', { d: inc.d, km: clamp(inc.km, 0.3, 39.7), follow: true });
        addScore(-120, 'Frontalzusammenstoß mit Falschfahrer');
        endIncident(inc, 'Falschfahrer in Unfall verwickelt');
      }
    }
    if (inc.type === 'tunnelbrand' && !G.tunnel.closed[inc.d] && inc.phase !== 'Freigabe') {
      addScore(-8 * dtH * 60 / 1, null);
      if (!inc.data.warned && G.time - inc.since > 3 * MIN) { inc.data.warned = true; addLog('bad', `#${inc.id}: Tunnel immer noch offen! Fahrzeuge fahren in den Rauch.`); }
    }
  }
  // Grundunfallrate
  let wsum = 0;
  const weights = [];
  for (let d = 0; d < 2; d++) for (let j = 0; j < 40; j++) {
    const c = G.cells[d][j];
    const env = cellEnvironment(d, j);
    const g = STATIC.zoneOf[d][j] ? gantryById(STATIC.zoneOf[d][j]) : null;
    let mit = 1;
    if (g && env.risk > 1.5 && g.warn && g.limit && g.limit <= 80) mit = 0.45;
    const w = c.k * env.risk * mit;
    weights.push({ d, j, w });
    wsum += w;
  }
  const avgRisk = wsum / Math.max(1, load * 1500);
  const rates = {
    unfall: 0.22 * load * avgRisk,
    panne: 0.4 * load * (1 + backlogFactor()) * (1 + (60 - G.roadCond.reduce((x, y) => x + y, 0) / 40) / 120),
    wild: 0.22 * (daylight(G.time) < 0.6 ? 2.5 : 0.5),
    gegenstand: 0.2 * load,
    falschfahrer: 0.025 * (isNight(G.time) ? 2 : 0.6),
    tunnelbrand: 0.012 * load,
  };
  for (const type in rates) {
    if (busy >= 7) break;
    if (!chance(rates[type] * diff, dtH)) continue;
    let d, km;
    if (type === 'tunnelbrand') {
      d = rndInt(0, 1);
      if (G.tunnel.closed[d] || activeIncidents().some((i) => i.type === 'tunnelbrand')) continue;
      km = rnd(NET.tunnel.from + 0.3, NET.tunnel.to - 0.3);
    } else if (type === 'falschfahrer') {
      if (activeIncidents().some((i) => i.type === 'falschfahrer')) continue;
      d = rndInt(0, 1);
      const jn = pick(NET.junctions.filter((x) => !x.end));
      km = jn.km;
    } else if (type === 'wild') {
      d = rndInt(0, 1);
      do { km = rnd(0.5, 39.5); } while (inTunnel(km));
    } else {
      // gewichtet nach Verkehr und Risiko
      let r = Math.random() * wsum, sel = weights[0];
      for (const x of weights) { r -= x.w; if (r <= 0) { sel = x; break; } }
      d = sel.d; km = cellMid(d, sel.j) + rnd(-0.45, 0.45);
    }
    // nicht direkt auf bestehenden Ereignissen
    if (activeIncidents().some((i) => i.d === d && Math.abs(i.km - km) < 0.8 && i.type !== 'stau' && i.type !== 'glaette' && i.type !== 'nebel')) continue;
    spawnIncident(type, { d, km });
  }
  // Glätte-Ereignisse je Richtung
  const anyGlatt = G.road.some((r) => r.glatt);
  if (anyGlatt) for (let d = 0; d < 2; d++) {
    if (!activeIncidents().some((i) => i.type === 'glaette' && i.d === d)) {
      const km = G.road.findIndex((r) => r.glatt) + 0.5;
      if (!iceDetected()) continue;
      createIncident('glaette', { d, km });
    }
  }
  // Wartungsaufträge
  if (G.time >= G.nextJobAt) {
    G.nextJobAt = G.time + rnd(2.5, 5) * HOUR / Math.sqrt(diff);
    if (activeIncidents().filter((i) => i.type === 'wartung').length < 6) {
      const jk = pick(JOB_KINDS);
      const d = rndInt(0, 1);
      let km;
      let best = null;
      for (let t = 0; t < 3; t++) { let k; do { k = Math.round(rnd(1, 39) * 10) / 10; } while (inTunnel(k) || inWorks(k)); if (best == null || G.roadCond[Math.floor(k)] < G.roadCond[Math.floor(best)]) best = k; }
      km = best;
      createIncident('wartung', { d, km, job: jk });
    }
  }
}

function backlogFactor() {
  let f = 0;
  for (const i of activeIncidents()) if (i.type === 'wartung' && G.time - i.since > 24 * HOUR) f += 0.15;
  return f;
}

// ---------- Stauerkennung ----------
function detectJams() {
  for (let d = 0; d < 2; d++) {
    const groups = [];
    let cur = null;
    for (let j = 0; j < 40; j++) {
      const c = G.cells[d][j];
      const jam = c.v < 35 && c.k > c.lanes * 22;
      if (jam) { if (!cur) { cur = { tail: j, head: j }; groups.push(cur); } else cur.head = j; }
      else cur = null;
    }
    const stau = activeIncidents().filter((i) => i.type === 'stau' && i.d === d);
    const used = new Set();
    for (const gr of groups) {
      let match = stau.find((s) => !used.has(s.id) && gr.tail <= s.data.head + 1 && gr.head >= s.data.tail - 1);
      if (match) {
        used.add(match.id);
        match.data.tail = gr.tail; match.data.head = gr.head; match.data.miss = 0;
        match.km = cellMid(d, gr.tail);
        match.data.maxLen = Math.max(match.data.maxLen, stauLen(match));
      } else {
        // erst melden, wenn der Stau zwei Minuten besteht
        const pend = (STATIC.pendingJams[d] || []).some((p) => gr.tail <= p.head + 1 && gr.head >= p.tail - 1);
        if (pend) { const inc = createIncident('stau', { d, km: cellMid(d, gr.tail), tail: gr.tail, head: gr.head }); used.add(inc.id); }
      }
    }
    STATIC.pendingJams[d] = groups;
    for (const s of stau) if (!used.has(s.id)) { s.data.miss++; if (s.data.miss >= 3) endIncident(s, 'Stau hat sich aufgelöst'); }
  }
}

// ---------- Akzeptanz der Anzeigen ----------
// Gibt es in Fahrtrichtung bis 5,5 km einen Grund für die Schaltung?
// mode 'close': nur echte Hindernisse rechtfertigen Fahrstreifensperrungen
function gantryJustified(g, mode) {
  for (const inc of activeIncidents()) {
    if (inc.type === 'nebel') { if (mode !== 'close' && g.km >= NET.fogZone.from - 2 && g.km <= NET.fogZone.to) return true; continue; }
    if (inc.type === 'glaette') { if (mode !== 'close' && glatteGantries(g.d).includes(g)) return true; continue; }
    if (inc.type === 'stau') { if (mode === 'close' || inc.d !== g.d) continue; }
    if (inc.type === 'wartung' && inc.phase !== 'Arbeiten' && inc.phase !== 'Anfahrt') continue;
    if (inc.hidden && mode !== 'close') continue;
    if (inc.d !== g.d) continue;
    let km = inc.km;
    if (inc.type === 'falschfahrer') { const a = ahead(g.d, g.km, km); if (a >= -1 && a <= 10) return true; continue; }
    if (inc.type === 'tunnelbrand') km = NET.tunnel[g.d === 0 ? 'from' : 'to'];
    if (inc.type === 'stau') km = cellMid(inc.d, inc.data.tail);
    if (mode === 'close' && !inc.blocks.length && inc.type !== 'tunnelbrand' && inc.type !== 'wartung') continue;
    const a = ahead(g.d, g.km, km);
    if (a >= -0.5 && a <= 5.5) return true;
  }
  if (G.tunnel.closed[g.d]) { const a = ahead(g.d, g.km, NET.tunnel[g.d === 0 ? 'from' : 'to']); if (a >= 0 && a <= 4) return true; }
  if (mode === 'close') return false;
  // dichter Verkehr / Stau / Witterung voraus
  for (let a = 0; a <= 4; a++) {
    const km = g.d === 0 ? g.km + a : g.km - a;
    if (km < 0 || km > 40) continue;
    const c = G.cells[g.d][cellOf(g.d, km)];
    if (c.v < 70) return true;
    const r = G.road[Math.floor(clamp(km, 0, 39.9))];
    if (r.glatt || r.snow > 0.5) return true;
  }
  if (G.weather.fog && g.km >= NET.fogZone.from - 2 && g.km <= NET.fogZone.to) return true;
  return false;
}

function stepAcceptance(dtH) {
  let bad = 0;
  for (const g of G.gantries) {
    if (g.fixed && !g.closed.some(Boolean) && (g.warn === 'baustelle' || !g.warn) && (g.limit === 80 || !g.limit)) { g.badMin = 0; continue; }
    const closed = g.closed.slice(0, lanesAtGantry(g)).some(Boolean);
    const active = g.limit > 0 || g.warn || closed;
    if (!active || ((!closed || gantryJustified(g, 'close')) && (!(g.limit > 0 || g.warn) || gantryJustified(g)))) { g.badMin = 0; continue; }
    g.badMin = (g.badMin || 0) + dtH * 60;
    if (g.badMin > 10) bad++;
  }
  for (const u of NET.detours) for (let d = 0; d < 2; d++) {
    const st = G.detours[u.id];
    if (!st.active[d]) continue;
    const lo = Math.min(u.a, u.b), hi = Math.max(u.a, u.b);
    let reason = false;
    for (let km = lo; km < hi; km++) { const c = G.cells[d][cellOf(d, km + 0.5)]; if (c.open === 0 || c.v < 50) reason = true; }
    if (activeIncidents().some((i) => i.d === d && i.km > lo && i.km < hi && i.type !== 'wartung')) reason = true;
    if (!reason) bad++;
  }
  G.badGantries = bad;
  if (bad) G.accept = Math.max(20, G.accept - bad * 0.25 * dtH * 60);
  else G.accept = Math.min(100, G.accept + 0.08 * dtH * 60);
}

// ---------- Verkehrsmeldungen ----------
function reportText(inc, cancel) {
  const dir = NET.dirs[inc.d];
  const lanes = G.cells[inc.d][cellOf(inc.d, inc.km)].lanes;
  const head = `${NET.road} ${dir.name}`;
  if (cancel) return `${head}: Die Meldung über ${INC_TYPES[inc.type].name.toLowerCase()} ${sectionText(inc.d, inc.km)} ist aufgehoben.`;
  switch (inc.type) {
    case 'unfall':
      if (inc.severity === 3) return `${head} ${sectionText(inc.d, inc.km)}: Unfall, Vollsperrung. Bitte die Umleitung nutzen.`;
      return `${head} ${sectionText(inc.d, inc.km)}: Unfall, ${inc.blocks.map((l) => laneName(lanes, l)).join(' und ')} Fahrstreifen gesperrt.`;
    case 'panne': return `${head} ${sectionText(inc.d, inc.km)}: Pannenfahrzeug ${inc.data.shoulder ? 'auf dem Standstreifen' : 'auf dem rechten Fahrstreifen'}.`;
    case 'wild': return `${head} ${sectionText(inc.d, inc.km)}: Gefahr durch ${inc.data.what === 'Wildschwein' ? 'ein Wildschwein' : 'ein Tier'} auf der Fahrbahn.`;
    case 'gegenstand': return `${head} ${sectionText(inc.d, inc.km)}: Gefahr durch Gegenstände (${inc.data.what}) auf der Fahrbahn.`;
    case 'falschfahrer': return `ACHTUNG, ${head} ${sectionText(inc.d, inc.km)} kommt Ihnen ein Falschfahrer entgegen! Fahren Sie bitte äußerst rechts und überholen Sie nicht.`;
    case 'tunnelbrand': return `${head}: ${NET.tunnel.name} wegen eines Fahrzeugbrands gesperrt. Umleitung U 19 über die L 112.`;
    case 'nebel': return `${NET.road} zwischen ${junctionName(19)} und ${junctionName(28)} in beiden Richtungen Sichtbehinderung durch Nebel, Sichtweite unter 50 Meter.`;
    case 'glaette': return `${head}: Gefahr durch Glätte. Bitte fahren Sie besonders vorsichtig.`;
    case 'stau': return `${head}: ${stauText(inc)}, ${sectionText(inc.d, cellMid(inc.d, inc.data.head))}.`;
    case 'sperrung': return `${head} ${sectionText(inc.d, inc.km)}: ${inc.blocks.length >= lanes ? 'Vollsperrung' : 'Fahrstreifen gesperrt'} wegen eines Rettungseinsatzes.`;
    case 'baustelle': return `${head} zwischen km ${inc.data.from} und km ${inc.data.to}: Baustelle, ${inc.data.lanesClosed >= 3 ? 'Vollsperrung, bitte Umleitung nutzen' : inc.data.lanesClosed + ' Fahrstreifen gesperrt'}.`;
    default: return `${head}: Behinderung bei ${fmtKm(inc.km)}.`;
  }
}

function sendReport(inc) {
  if (inc.report.sent) return;
  inc.report.sent = true;
  inc.report.at = G.time;
  G.stats.reports++;
  if (G.today) G.today.reports++;
  G.radio.unshift({ t: G.time, text: reportText(inc) });
  if (G.radio.length > 40) G.radio.length = 40;
  addLog('info', `📻 Verkehrsmeldung #${inc.id} gesendet.`);
  if (inc.type === 'falschfahrer' && G.time - inc.since < 3 * MIN) addScore(20, 'schnelle Falschfahrer-Warnung');
  if (inc.type === 'falschfahrer' && G.time - inc.since <= 1 * MIN) unlock('geist');
}
function cancelReport(inc) {
  if (!inc.report.sent) return;
  inc.report.sent = false;
  G.radio.unshift({ t: G.time, text: reportText(inc, true) });
  addLog('info', `📻 Verkehrsmeldung #${inc.id} aufgehoben.`);
  if (inc.ended) {
    if (G.time - inc.endedAt <= 10 * MIN) addScore(5, 'Meldung rechtzeitig aufgehoben');
    inc.removeAt = G.time + 1 * MIN;
  }
}

function cleanupIncidents() {
  for (const inc of G.incidents) {
    if (!inc.ended) continue;
    if (inc.report.sent && !inc.data.staleWarned && G.time - inc.endedAt > 10 * MIN) {
      inc.data.staleWarned = true;
      addLog('bad', `Verkehrsmeldung #${inc.id} ist veraltet – bitte aufheben!`);
    }
    if (inc.report.sent && G.time - inc.endedAt > 30 * MIN) {
      inc.report.sent = false;
      addScore(-15, `veraltete Verkehrsmeldung #${inc.id} automatisch gelöscht`);
      inc.removeAt = G.time;
    }
  }
  G.incidents = G.incidents.filter((i) => !(i.ended && i.removeAt && G.time >= i.removeAt));
}
