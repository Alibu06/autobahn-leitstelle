'use strict';
// Fuhrpark der Autobahnmeisterei: Routen, Fahrt, Einsätze

function opp(d) { return 1 - d; }

// Route als Liste von Abschnitten {d, to}; Wenden nur an Anschlussstellen
function planRoute(from, to) {
  const starts = from.depot ? [{ d: 0, km: NET.depot.km, extra: 0 }, { d: 1, km: NET.depot.km, extra: 0 }] : [{ d: from.d, km: from.km, extra: 0 }];
  let best = null;
  const consider = (legs, dist) => { if (!best || dist < best.dist) best = { legs, dist }; };
  for (const s of starts) {
    for (const td of (to.anyDir ? [0, 1] : [to.d])) {
      if (s.d === td && ahead(s.d, s.km, to.km) >= -0.01) consider([{ d: td, to: to.km }], ahead(s.d, s.km, to.km));
      if (s.d !== td) {
        for (const T of NET.turnKms) {
          const a1 = ahead(s.d, s.km, T), a2 = ahead(td, T, to.km);
          if (a1 >= 0 && a2 >= 0) consider([{ d: s.d, to: T }, { d: td, to: to.km }], a1 + a2 + 1);
        }
      } else {
        for (const T1 of NET.turnKms) {
          const a1 = ahead(s.d, s.km, T1);
          if (a1 < 0) continue;
          for (const T2 of NET.turnKms) {
            const a2 = ahead(opp(s.d), T1, T2), a3 = ahead(td, T2, to.km);
            if (a2 >= 0 && a3 >= 0) consider([{ d: s.d, to: T1 }, { d: opp(s.d), to: T2 }, { d: td, to: to.km }], a1 + a2 + a3 + 2);
          }
        }
      }
    }
  }
  return best;
}

function vehFrom(v) {
  if (v.status === 'depot') return { depot: true };
  return { d: v.d, km: v.km };
}

function etaMinutes(v, inc) {
  const r = planRoute(vehFrom(v), { d: inc.d, km: inc.km });
  if (!r) return null;
  // grobe Schätzung mit aktueller Verkehrslage
  let t = v.status === 'depot' ? 3 : 0;
  let pos = vehFrom(v).depot ? { d: r.legs[0].d, km: NET.depot.km } : { d: v.d, km: v.km };
  for (const leg of r.legs) {
    const dist = Math.abs(leg.to - pos.km);
    const steps = Math.max(1, Math.ceil(dist));
    for (let i = 0; i < steps; i++) {
      const km = pos.km + (leg.to - pos.km) * (i + 0.5) / steps;
      const sp = vehSpeed(v, leg.d, km);
      t += (dist / steps) / sp * 60;
    }
    pos = { d: leg.d, km: leg.to };
    t += 1;
  }
  return Math.max(1, Math.round(t - 1));
}

function vehSpeed(v, d, km) {
  const T = VEH_TYPES[v.type];
  const c = G.cells[d][cellOf(d, km)];
  let s = Math.min(T.vmax, Math.max(c.v, 28)); // im Stau über Standstreifen/Rettungsgasse
  if (v.task && v.task.kind === 'streuen' && v.streuAktiv) s = Math.min(s, 50);
  return s;
}

function canHandle(v, inc) {
  const T = VEH_TYPES[v.type];
  switch (inc.type) {
    case 'unfall': return T.can.includes('sichern') || (inc.phase === 'Reinigung' && T.can.includes('raeumen'));
    case 'panne': return !inc.data.shoulder && T.can.includes('sichern');
    case 'wild': case 'gegenstand': return T.can.includes('raeumen');
    case 'tunnelbrand': return T.can.includes('inspektion');
    case 'wartung': return T.can.includes('wartung');
    default: return false;
  }
}
function taskKind(v, inc) {
  const T = VEH_TYPES[v.type];
  if (inc.type === 'tunnelbrand') return 'inspektion';
  if (inc.type === 'wartung') return 'wartung';
  if (T.can.includes('sichern') && inc.type !== 'wild' && inc.type !== 'gegenstand') return 'sichern';
  return 'raeumen';
}
function isFree(v) { return !v.task && (v.status === 'depot' || v.status === 'rueckfahrt'); }

function dispatch(v, inc) {
  if (!canHandle(v, inc)) return false;
  // Bei Wartung: Haltepunkt etwas vor der Stelle egal; Stelle selbst
  const r = planRoute(vehFrom(v), { d: inc.d, km: inc.km });
  if (!r) return false;
  if (v.task && v.task.incId) releaseVehicle(v);
  if (v.status === 'depot') { v.d = r.legs[0].d; v.km = NET.depot.km; v.wait = 2 * MIN; }
  v.legs = r.legs.slice();
  v.task = { kind: taskKind(v, inc), incId: inc.id, lane: inc.type === 'wartung' ? inc.data.lane : null };
  v.status = 'anfahrt';
  v.d = v.legs[0].d;
  if (inc.type === 'wartung') inc.phase = 'Anfahrt';
  if (!inc.data.firstDispatch) inc.data.firstDispatch = G.time;
  addLog('info', `${v.id} alarmiert zu #${inc.id} (${INC_TYPES[inc.type].name}, ${fmtKm(inc.km)}).`);
  return true;
}

function releaseVehicle(v) {
  const inc = v.task && v.task.incId ? incById(v.task.incId) : null;
  if (inc && inc.type === 'wartung' && !inc.ended) {
    inc.phase = 'offen'; inc.blocks = [];
    addLog('warn', `Wartungsauftrag #${inc.id} unterbrochen.`);
  }
}

function sendHome(v) {
  if (v.task && v.task.incId) releaseVehicle(v);
  v.task = null;
  v.streuAktiv = false;
  if (v.status === 'depot') return;
  const r = planRoute({ d: v.d, km: v.km }, { anyDir: true, km: NET.depot.km });
  v.legs = r ? r.legs.slice() : [];
  v.status = 'rueckfahrt';
  if (v.legs.length) v.d = v.legs[0].d;
}

function startGritting(v, routeKey) {
  if (v.type !== 'streuer') return;
  const R = GRIT_ROUTES[routeKey];
  let legs = R.legs.map((l) => ({ ...l }));
  if (v.status !== 'depot') {
    const r = planRoute({ d: v.d, km: v.km }, { d: legs[0].d, km: NET.depot.km });
    if (r) legs = r.legs.concat(legs);
  } else v.wait = 4 * MIN; // beladen
  v.legs = legs;
  v.d = legs[0].d;
  if (v.status === 'depot') v.km = NET.depot.km;
  v.task = { kind: 'streuen', route: routeKey };
  v.streuAktiv = v.status === 'depot';
  v.status = 'streuen';
  addLog('info', `${v.id} startet ${R.label}.`);
}

function stepFleet(dtH) {
  const dtMs = dtH * HOUR;
  for (const v of G.vehicles) {
    if (v.status === 'depot' || v.status === 'einsatz') continue;
    if (v.wait > 0) { v.wait -= dtMs; continue; }
    const leg = v.legs[0];
    if (!leg) { arrive(v); continue; }
    v.d = leg.d;
    const sp = vehSpeed(v, v.d, v.km);
    const dist = sp * dtH;
    const remaining = ahead(v.d, v.km, leg.to);
    // Streuen
    if (v.status === 'streuen') {
      const segStart = v.km;
      if (!v.streuAktiv && Math.abs(v.km - NET.depot.km) < 0.05) v.streuAktiv = true;
      if (v.streuAktiv) {
        const kmIdx = Math.floor(clamp(segStart, 0, 39.99));
        const r = G.road[kmIdx];
        const was = r.glatt;
        r.treatedUntil = Math.max(r.treatedUntil, G.time + 3.5 * HOUR);
        r.snow = Math.max(0, r.snow - 3);
        if (was) { r.glatt = false; G.stats.score += 0.5; }
        if (!r.treatedCredit || G.time - r.treatedCredit > 2 * HOUR) { r.treatedCredit = G.time; }
      }
    }
    if (remaining <= dist) {
      v.km = leg.to;
      v.legs.shift();
      if (v.legs.length) { v.wait = 1 * MIN; v.d = v.legs[0].d; }
      else arrive(v);
    } else {
      v.km += (v.d === 0 ? 1 : -1) * dist;
    }
  }
  // Einsatz vor Ort: Arbeiten
  for (const v of G.vehicles) {
    if (v.status !== 'einsatz' || !v.task) continue;
    const inc = incById(v.task.incId);
    if (!inc || inc.ended) { sendHome(v); continue; }
    if (v.task.kind === 'raeumen' && inc.type === 'unfall' && inc.phase !== 'Reinigung') {
      // wartet auf Freigabe zur Reinigung
    }
  }
}

function arrive(v) {
  if (v.status === 'rueckfahrt' || (v.status === 'streuen')) {
    if (v.status === 'streuen') addLog('good', `${v.id}: Streu-Umlauf beendet, zurück in der Meisterei.`);
    v.status = 'depot'; v.km = NET.depot.km; v.task = null; v.streuAktiv = false; v.legs = [];
    return;
  }
  if (v.status === 'anfahrt') {
    const inc = v.task ? incById(v.task.incId) : null;
    if (!inc || inc.ended) { v.task = null; v.status = 'rueckfahrt'; sendHome(v); return; }
    if (inc.type === 'falschfahrer') { sendHome(v); return; }
    v.status = 'einsatz';
    v.km = inc.km;
    v.arrivedAt = G.time;
    const resp = Math.round((G.time - inc.since) / MIN);
    addLog('good', `${v.id} an Einsatzstelle #${inc.id} eingetroffen (${resp} min nach Meldung).`);
    if (v.task.kind === 'sichern' && !inc.data.securedAt) {
      inc.data.securedAt = G.time;
      if (resp <= 20) addScore(10, `schnelle Absicherung #${inc.id}`);
    }
    if (inc.type === 'wartung') {
      inc.phase = 'Arbeiten';
      inc.blocks = [inc.data.lane];
      const h = new Date(G.time).getHours();
      const wd = new Date(G.time).getDay();
      if (wd >= 1 && wd <= 5 && ((h >= 6 && h < 9) || (h >= 15 && h < 19))) addLog('warn', `Arbeitskolonne arbeitet in der Hauptverkehrszeit – Staugefahr!`);
    }
  }
}

function vehStatusText(v) {
  const inc = v.task && v.task.incId ? incById(v.task.incId) : null;
  switch (v.status) {
    case 'depot': return 'in der Meisterei';
    case 'anfahrt': return `Anfahrt zu #${inc ? inc.id : '?'}${v.wait > 0 ? ' (rückt aus/wendet)' : ''}`;
    case 'einsatz': return `vor Ort #${inc ? inc.id : '?'} (${v.task.kind === 'sichern' ? 'sichert ab' : v.task.kind === 'wartung' ? 'Arbeiten' : v.task.kind === 'inspektion' ? 'Inspektion' : 'räumt'})`;
    case 'rueckfahrt': return 'Rückfahrt zur Meisterei';
    case 'streuen': return v.streuAktiv ? 'streut' : 'Anfahrt zum Streu-Umlauf';
  }
  return v.status;
}
