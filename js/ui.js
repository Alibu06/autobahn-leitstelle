'use strict';
// Bedienoberfläche: Listen, Detailansicht, Aktionen

const UI = { sel: null, tab: 'aktuell', logTab: 'log', last: {}, };
const $ = (id) => document.getElementById(id);

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function setHTML(id, html) { if (UI.last[id] !== html) { UI.last[id] = html; $(id).innerHTML = html; } }
function btn(label, act, data = {}, cls = '') {
  const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  return `<button class="${cls}" data-act="${act}" ${attrs}>${label}</button>`;
}

// ---------- Kopfzeile ----------
function updateTop() {
  const w = G.weather;
  const wtype = WEATHER_LABEL[w.type] || w.type;
  const glatt = G.road.filter((r) => r.glatt).length;
  setHTML('clock', `<div class="time">${fmtTime(G.time)}</div><div class="date">${fmtDate(G.time)}</div>`);
  setHTML('weather', `<span class="wicon">${WEATHER_ICON[w.type] || ''}${w.fog ? '🌫' : ''}</span> ${wtype}${w.fog ? ', Nebel' : ''} · ${w.temp.toFixed(1).replace('.', ',')} °C${glatt ? ` · <b class="ice">❄ ${glatt} km glatt</b>` : ''}`);
  const speeds = [0, 1, 5, 10, 30, 60];
  setHTML('speed', speeds.map((s) => btn(s === 0 ? '⏸' : s === 1 ? '1× Echtzeit' : s + '×', 'speed', { v: s }, (s === 0 ? G.paused : !G.paused && G.speed === s) ? 'on' : '')).join(''));
  const acc = Math.round(G.accept);
  setHTML('stats', `
    <div title="Gesamtpunktzahl"><span>Punkte</span><b>${Math.round(G.stats.score)}</b></div>
    <div title="Verlorene Fahrzeugstunden durch Stau heute"><span>Verlustzeit heute</span><b>${Math.round(G.stats.dayLost)} Fz-h</b></div>
    <div title="Unfälle (davon Folgeunfälle)"><span>Unfälle</span><b>${G.stats.accidents}${G.stats.follow ? ` <small>(${G.stats.follow} Folge)</small>` : ''}</b></div>
    <div title="Wie sehr die Fahrer den Anzeigen vertrauen. Sinkt bei Schaltungen ohne Grund."><span>Akzeptanz</span><b class="${acc < 60 ? 'bad' : acc < 85 ? 'mid' : ''}">${acc} %</b></div>`);
  $('soundbtn').textContent = G.muted ? '🔇' : '🔊';
}

// ---------- Ereignisliste ----------
function incLocation(inc) {
  if (inc.type === 'nebel') return `km ${NET.fogZone.from}–${NET.fogZone.to}, beide Richtungen`;
  if (inc.type === 'glaette') return NET.dirs[inc.d].name;
  if (inc.type === 'stau') return `${NET.dirs[inc.d].short} ${NET.dirs[inc.d].arrow} Ende bei ${fmtKm(stauTailKm(inc))}`;
  return `${NET.dirs[inc.d].short} ${NET.dirs[inc.d].arrow} ${fmtKm(inc.km)}`;
}

function sortedIncidents(list) {
  return list.slice().sort((a, b) => (a.ended - b.ended) || (INC_TYPES[a.type].prio - INC_TYPES[b.type].prio) || (a.since - b.since));
}

function updateEventList() {
  const all = G.incidents;
  const jobs = all.filter((i) => i.type === 'wartung' && !i.ended);
  const cur = all.filter((i) => i.type !== 'wartung' || i.ended || i.phase !== 'offen');
  const curOpen = cur.filter((i) => !i.ended).length;
  setHTML('evtabs', btn(`Aktuell <span class="cnt">${curOpen}</span>`, 'tab', { v: 'aktuell' }, UI.tab === 'aktuell' ? 'on' : '') + btn(`Aufträge <span class="cnt">${jobs.filter((j) => j.phase === 'offen').length}</span>`, 'tab', { v: 'auftraege' }, UI.tab === 'auftraege' ? 'on' : ''));
  const list = UI.tab === 'aktuell' ? sortedIncidents(cur) : sortedIncidents(jobs);
  if (!list.length) { setHTML('eventlist', `<div class="empty">${UI.tab === 'aktuell' ? 'Keine Ereignisse. Ruhige Lage auf der ' + NET.road + '.' : 'Keine offenen Wartungsaufträge.'}</div>`); return; }
  const html = list.map((inc) => {
    const T = INC_TYPES[inc.type];
    const sel = UI.sel && UI.sel.kind === 'inc' && UI.sel.id === inc.id;
    const f = inc.frac != null ? inc.frac : 0;
    const veh = vehiclesFor(inc).map((v) => v.id).join(' ');
    const age = fmtDur(G.time - inc.since);
    let cls = 'ev';
    if (sel) cls += ' sel';
    if (!inc.seen && !inc.ended && inc.type !== 'stau' && inc.type !== 'wartung') cls += ' new';
    if (inc.ended) cls += ' ended';
    if (T.prio <= 2 && !inc.ended) cls += ' crit';
    const status = inc.ended
      ? (inc.report.sent ? '<span class="warnTxt">beendet – Verkehrsmeldung noch aktiv!</span>' : 'beendet')
      : esc(inc.phase || '');
    return `<div class="${cls}" data-act="sel" data-kind="inc" data-id="${inc.id}">
      <div class="evh"><span class="ico">${T.icon}</span><b>${esc(incTitle(inc))}</b><span class="id">#${inc.id}</span></div>
      <div class="evl">${esc(incLocation(inc))} · ${age}${inc.report.sent ? ' · 📻' : ''}${veh ? ' · 🚧 ' + veh : ''}</div>
      <div class="evs">${status}</div>
      ${inc.ended ? '' : `<div class="bar"><i style="width:${Math.round(f * 100)}%;background:${f > 0.85 ? '#2fae5c' : f > 0.5 ? '#d9a400' : '#d6402b'}"></i></div>`}
    </div>`;
  }).join('');
  setHTML('eventlist', html);
}

// ---------- Fuhrpark & Infrastruktur ----------
function updateFleet() {
  const html = G.vehicles.map((v) => {
    const sel = UI.sel && UI.sel.kind === 'veh' && UI.sel.id === v.id;
    const pos = v.status === 'depot' ? '' : ` · ${NET.dirs[v.d].arrow} ${fmtKm(v.km)}`;
    return `<div class="veh ${sel ? 'sel' : ''} st-${v.status}" data-act="sel" data-kind="veh" data-id="${v.id}">
      <b>${v.id}</b> <span class="vt">${VEH_TYPES[v.type].label}</span><div class="vs">${esc(vehStatusText(v))}${pos}</div></div>`;
  }).join('');
  setHTML('fleet', html);
  let inf = '';
  inf += `<div class="infra-row"><b>Tunnel Haldenberg</b> `;
  for (let d = 0; d < 2; d++) inf += btn(`${NET.dirs[d].arrow} ${G.tunnel.closed[d] ? 'gesperrt' : 'offen'}`, 'tunnel', { d }, G.tunnel.closed[d] ? 'red' : '');
  inf += btn(`Lüftung ${G.tunnel.vent ? 'an' : 'aus'}`, 'vent', {}, G.tunnel.vent ? 'on' : '') + '</div>';
  for (const u of NET.detours) {
    inf += `<div class="infra-row"><span class="un" title="${esc(u.name)}">${u.id}</span>`;
    for (let d = 0; d < 2; d++) inf += btn(`${NET.dirs[d].arrow} ${G.detours[u.id].active[d] ? 'aktiv' : 'aus'}`, 'detour', { u: u.id, d }, G.detours[u.id].active[d] ? 'blue' : '');
    inf += `<span class="small">${esc(u.name.replace(/^U \d+ /, ''))}</span></div>`;
  }
  setHTML('infra', inf);
}

function updateLog() {
  setHTML('logtabs', btn('Protokoll', 'logtab', { v: 'log' }, UI.logTab === 'log' ? 'on' : '') + btn('📻 Verkehrsfunk', 'logtab', { v: 'radio' }, UI.logTab === 'radio' ? 'on' : ''));
  if (UI.logTab === 'log') setHTML('log', G.log.slice(0, 80).map((l) => `<div class="lg ${l.level}"><span>${fmtTime(l.t)}</span> ${esc(l.text)}</div>`).join(''));
  else setHTML('log', G.radio.length ? G.radio.map((l) => `<div class="lg radio"><span>${fmtTime(l.t)}</span> ${esc(l.text)}</div>`).join('') : '<div class="empty">Noch keine Verkehrsmeldungen gesendet.</div>');
}

// ---------- Detailansicht ----------
function updateDetail() {
  const s = UI.sel;
  let html = '';
  if (!s) html = detailIdle();
  else if (s.kind === 'inc') { const inc = incById(s.id); html = inc ? detailInc(inc) : detailIdle(); if (inc) inc.seen = true; }
  else if (s.kind === 'gantry') html = detailGantry(gantryById(s.id));
  else if (s.kind === 'veh') html = detailVeh(G.vehicles.find((v) => v.id === s.id));
  else if (s.kind === 'tunnel') html = detailTunnel();
  else if (s.kind === 'depot') html = detailDepot();
  setHTML('detail', html);
}

function detailIdle() {
  const open = activeIncidents().filter((i) => i.type !== 'wartung');
  return `<h3>Lage ${NET.road}</h3>
    <p class="muted">Klicke auf ein Ereignis, eine Schilderbrücke (die schwarzen Anzeigen über den Fahrstreifen) oder ein Fahrzeug.</p>
    <p>${open.length ? `<b>${open.length}</b> offene Ereignisse.` : 'Derzeit keine Ereignisse.'} Wartungsaufträge offen: ${activeIncidents().filter((i) => i.type === 'wartung').length}.</p>
    <p class="muted">Tipps: Ereignis anklicken → die Maßnahmenliste zeigt, was zu tun ist. Mit „SB öffnen“ springst du direkt zur passenden Schilderbrücke. Tastatur: Leertaste = Pause, 1–5 = Tempo.</p>
    <p class="muted">Wetter-Vorhersage: ${G.weather.forecast === 'niederschlag' ? 'Niederschlag erwartet' : WEATHER_LABEL[G.weather.forecast] || G.weather.forecast} ab etwa ${fmtTime(G.weather.nextChange)}.</p>`;
}

function extStatus(inc) {
  const now = G.time, e = inc.ext, rows = [];
  const st = (label, at, doneText) => rows.push(`<div>${label}: ${at == null ? '–' : now >= at ? `<span class="ok">${doneText || 'vor Ort'}</span>` : `ETA ${fmtDur(at - now)}`}</div>`);
  if (inc.type === 'unfall') {
    st('Polizei', e.police);
    if (e.rescue) st('Rettungsdienst/Feuerwehr', e.rescue);
    st('Abschleppdienst', e.tow);
    if (inc.phase === 'Bergung') rows.push(`<div>Bergung: noch ca. ${fmtDur(e.clearAt - now)}</div>`);
    if (inc.phase === 'Reinigung') rows.push(`<div>Reinigung: ${vehiclesAt(inc).length ? 'läuft, noch ca. ' + fmtDur(inc.work) : '<span class="bad">wartet auf Meisterei-Fahrzeug!</span>'}</div>`);
  }
  if (inc.type === 'panne') st('Abschleppdienst', e.tow);
  if (inc.type === 'falschfahrer') { st('Polizei-Zugriff', e.police, 'gestoppt'); rows.push(`<div>Position: ${fmtKm(inc.km)}, fährt ${NET.dirs[1 - inc.d].arrow} entgegen ${NET.dirs[inc.d].name}</div>`); }
  if (inc.type === 'tunnelbrand') {
    st('Feuerwehr', e.fire);
    if (inc.phase === 'Löscharbeiten') rows.push(`<div>Löschen: noch ca. ${fmtDur(e.outAt - now)}${G.tunnel.vent ? '' : ' <span class="bad">(ohne Lüftung langsamer)</span>'}</div>`);
    if (inc.phase === 'Inspektion') rows.push(`<div>Inspektion: ${vehiclesAt(inc, 'inspektion').length ? 'läuft, noch ' + fmtDur(inc.work) : '<span class="bad">Streckenkontrolle schicken!</span>'}</div>`);
    if (inc.phase === 'Freigabe') rows.push(`<div><b>Tunnel inspiziert – Röhre jetzt freigeben (und SB zurückschalten).</b></div>`);
  }
  if ((inc.type === 'wild' || inc.type === 'gegenstand') && vehiclesAt(inc).length) rows.push(`<div>Räumung: noch ca. ${fmtDur(inc.work)}</div>`);
  if (inc.type === 'wartung') rows.push(`<div>Dauer der Arbeiten: ${inc.phase === 'Arbeiten' ? 'noch ' + fmtDur(inc.work) : 'ca. ' + fmtDur(inc.work)} · ${laneName(G.cells[inc.d][cellOf(inc.d, inc.km)].lanes, inc.data.lane)} Fahrstreifen</div><div class="muted">Auftrag offen seit ${fmtDur(G.time - inc.since)}. Lange liegengebliebene Aufträge erhöhen Pannen.</div>`);
  if (inc.type === 'stau') rows.push(`<div>${esc(stauText(inc))}</div><div class="muted">Stauenden sind gefährlich: Warnung „Stau“ auf der Schilderbrücke davor schalten und mit dem Stau mitwandern.</div>`);
  if (inc.type === 'glaette') rows.push(`<div>Glatte Abschnitte: ${G.road.map((r, i) => r.glatt ? i : null).filter((x) => x != null).map((i) => 'km ' + i).join(', ') || 'keine mehr'}</div>`);
  return rows.join('');
}

function detailInc(inc) {
  const T = INC_TYPES[inc.type];
  let h = `<h3><span class="ico">${T.icon}</span> ${esc(incTitle(inc))} <span class="id">#${inc.id}</span></h3>`;
  h += `<div class="muted">${esc(incLocation(inc))}${inc.type !== 'nebel' && inc.type !== 'glaette' ? ' · ' + esc(sectionText(inc.d, inc.km)) : ''}</div>`;
  h += `<div class="muted">gemeldet ${fmtTime(inc.since)} (vor ${fmtDur(G.time - inc.since)})${inc.follow ? ' · <b class="bad">Folgeunfall</b>' : ''}</div>`;
  if (inc.ended) {
    h += `<p><b>Beendet</b> um ${fmtTime(inc.endedAt)}. Maßnahmen-Erfüllung: ${Math.round((inc.finalFrac || 0) * 100)} %.</p>`;
    if (inc.report.sent) h += `<p class="warnTxt">Die Verkehrsmeldung läuft noch!</p>` + btn('📻 Meldung aufheben', 'cancelrep', { id: inc.id }, 'big');
    return h;
  }
  h += `<div class="phase">Status: <b>${esc(inc.phase)}</b></div><div class="ext">${extStatus(inc)}</div>`;
  // Maßnahmen
  const ms = measures(inc);
  h += `<h4>Maßnahmen</h4><ul class="measures">`;
  for (const m of ms) {
    const ok = m.frac != null ? m.frac >= 0.999 : m.ok;
    let extra = '';
    if (m.g) extra = btn('SB öffnen', 'sel', { kind: 'gantry', id: m.g }, 'mini');
    if (m.gs) extra = m.gs.slice(0, 6).map((id) => btn(id, 'sel', { kind: 'gantry', id }, 'mini' + (gantryById(id).warn ? ' on' : ''))).join('');
    if (m.detour) extra = btn(G.detours[m.detour].active[inc.d] ? 'aktiv' : 'aktivieren', 'detour', { u: m.detour, d: inc.d }, 'mini');
    if (m.report && !inc.report.sent) extra = btn('senden', 'report', { id: inc.id }, 'mini');
    h += `<li class="${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'} ${esc(m.label)} ${extra}</li>`;
  }
  h += `</ul>`;
  if (inc.type === 'tunnelbrand') h += `<div class="row">${btn(G.tunnel.closed[inc.d] ? 'Röhre freigeben' : '⛔ Röhre sperren', 'tunnel', { d: inc.d }, G.tunnel.closed[inc.d] ? '' : 'red big')} ${btn('Lüftung ' + (G.tunnel.vent ? 'aus' : 'an'), 'vent')}</div>`;
  // Fahrzeuge
  const assigned = vehiclesFor(inc);
  if (assigned.length) {
    h += `<h4>Eingesetzte Fahrzeuge</h4>`;
    for (const v of assigned) h += `<div class="vrow"><b>${v.id}</b> ${esc(vehStatusText(v))}${v.status === 'anfahrt' ? ` · ETA ~${etaMinutes(v, inc)} min` : ''} ${btn('zurückrufen', 'home', { id: v.id }, 'mini')}</div>`;
  }
  const cands = G.vehicles.filter((v) => canHandle(v, inc) && !(v.task && v.task.incId === inc.id));
  if (cands.length) {
    h += `<h4>Meisterei alarmieren</h4>`;
    for (const v of cands) {
      const busy = v.task && v.task.incId ? ` (abziehen von #${v.task.incId})` : v.task ? ' (im Einsatz)' : '';
      const eta = etaMinutes(v, inc);
      h += `<div class="vrow">${btn(`${v.id} alarmieren`, 'dispatch', { v: v.id, inc: inc.id }, busy ? 'warnb' : 'green')} ${VEH_TYPES[v.type].label} · ~${eta} min${busy}</div>`;
    }
  }
  // Meldung
  h += `<h4>Verkehrsmeldung</h4>`;
  if (inc.report.sent) h += `<p class="radio">„${esc(reportText(inc))}“</p>` + btn('Meldung aufheben', 'cancelrep', { id: inc.id }, 'mini');
  else h += `<p class="radio muted">Vorschau: „${esc(reportText(inc))}“</p>` + btn('📻 Meldung senden', 'report', { id: inc.id }, 'big');
  if (inc.type !== 'nebel' && inc.type !== 'glaette') {
    const g = upstreamGantry(inc.d, inc.type === 'stau' ? cellMid(inc.d, inc.data.tail) : inc.km, 1, 6);
    if (g) h += `<div class="row">${btn('▶ Schilderbrücke davor öffnen (' + g.id + ')', 'sel', { kind: 'gantry', id: g.id })}</div>`;
  }
  return h;
}

function detailGantry(g) {
  if (!g) return detailIdle();
  const lanes = lanesAtGantry(g);
  const order = STATIC.gantryOrder[g.d];
  const idx = order.indexOf(g.id);
  const next = order[idx + 1] ? gantryById(order[idx + 1]) : null;
  const prev = order[idx - 1] || null;
  const c = G.cells[g.d][cellOf(g.d, g.d === 0 ? g.km + 0.2 : g.km - 0.2)];
  let h = `<h3>Schilderbrücke ${g.id}</h3><div class="muted">${NET.dirs[g.d].name} · ${fmtKm(g.km)} · wirkt bis ${next ? fmtKm(next.km) : 'Streckenende'}</div>`;
  h += `<div class="muted">Verkehr dahinter: ${Math.round(c.v)} km/h, ${Math.round(c.q)} Fz/h</div>`;
  if (g.fixed) h += `<div class="muted">Dauerbeschilderung Baustelle (80 + Baustellenwarnung ist hier Standard).</div>`;
  if (g.badMin > 10) h += `<div class="warnTxt">⚠ Schaltung ohne erkennbaren Grund – das senkt die Akzeptanz der Anlage.</div>`;
  h += `<h4>Tempolimit (alle Fahrstreifen)</h4><div class="row">` + LIMITS.map((l) => btn(l ? String(l) : 'aus', 'glimit', { g: g.id, v: l }, g.limit === l ? 'on' : '')).join('') + `</div>`;
  h += `<h4>Fahrstreifen sperren</h4><div class="row">`;
  for (let l = 0; l < lanes; l++) h += btn(`${g.closed[l] ? '✕ ' : ''}${laneName(lanes, l)}`, 'gclose', { g: g.id, l }, g.closed[l] ? 'red' : '');
  h += `</div><h4>Warnhinweis</h4><div class="row">` + Object.keys(WARNINGS).map((k) => btn(k ? WARNINGS[k].label : 'keiner', 'gwarn', { g: g.id, v: k }, g.warn === k ? 'on' : '')).join('') + `</div>`;
  h += `<h4>Schnellschaltung</h4><div class="row">
    ${btn('Stauwarnung + 100', 'gpreset', { g: g.id, v: 'stau' })}${btn('Gefahr + 100', 'gpreset', { g: g.id, v: 'gefahr' })}${btn('Unfall + 80', 'gpreset', { g: g.id, v: 'unfall' })}
    ${btn('Glätte + 80', 'gpreset', { g: g.id, v: 'glaette' })}${btn('Nebel + 60', 'gpreset', { g: g.id, v: 'nebel' })}${btn('Alles aus', 'gpreset', { g: g.id, v: 'aus' }, 'red')}</div>`;
  h += `<div class="row nav">${prev ? btn('◀ SB davor (' + prev + ')', 'sel', { kind: 'gantry', id: prev }) : ''}${next ? btn('nächste SB (' + next.id + ') ▶', 'sel', { kind: 'gantry', id: next.id }) : ''}</div>`;
  // Gründe in Reichweite
  const near = activeIncidents().filter((i) => i.d === g.d && i.type !== 'nebel' && i.type !== 'glaette' && ahead(g.d, g.km, i.type === 'stau' ? cellMid(i.d, i.data.tail) : i.km) >= 0 && ahead(g.d, g.km, i.type === 'stau' ? cellMid(i.d, i.data.tail) : i.km) < 6);
  if (near.length) h += `<h4>Voraus (bis 6 km)</h4>` + near.map((i) => `<div class="vrow">${INC_TYPES[i.type].icon} ${btn('#' + i.id + ' ' + esc(incTitle(i)), 'sel', { kind: 'inc', id: i.id }, 'mini')} in ${ahead(g.d, g.km, i.type === 'stau' ? stauTailKm(i) : i.km).toFixed(1).replace('.', ',')} km</div>`).join('');
  return h;
}

function detailVeh(v) {
  if (!v) return detailIdle();
  let h = `<h3>${v.id} – ${esc(v.name)}</h3><div class="muted">${VEH_TYPES[v.type].label}</div>`;
  h += `<p>${esc(vehStatusText(v))}${v.status !== 'depot' ? ` · ${NET.dirs[v.d].name}, ${fmtKm(v.km)}` : ''}</p>`;
  if (v.task && v.task.incId) h += btn('Zum Einsatz #' + v.task.incId, 'sel', { kind: 'inc', id: v.task.incId }) + ' ';
  if (v.status !== 'depot' && v.status !== 'rueckfahrt') h += btn('Zurück zur Meisterei', 'home', { id: v.id });
  if (v.type === 'streuer') {
    h += `<h4>Winterdienst</h4><p class="muted">Ein Umlauf streut beide Richtungen eines Streckenteils. Salz wirkt etwa 3,5 Stunden, bei Schneefall kürzer.</p>`;
    for (const k in GRIT_ROUTES) {
      const busy = G.vehicles.find((x) => x.task && x.task.kind === 'streuen' && x.task.route === k);
      h += `<div class="vrow">${btn('Start: ' + GRIT_ROUTES[k].label, 'grit', { v: v.id, r: k }, busy ? '' : 'green')}${busy ? ` <span class="muted">(${busy.id} fährt bereits)</span>` : ''}</div>`;
    }
  }
  const cands = activeIncidents().filter((i) => canHandle(v, i));
  if (cands.length) {
    h += `<h4>Mögliche Einsätze</h4>`;
    for (const i of sortedIncidents(cands)) h += `<div class="vrow">${btn('alarmieren', 'dispatch', { v: v.id, inc: i.id }, 'mini green')} ${INC_TYPES[i.type].icon} #${i.id} ${esc(incTitle(i))} · ${esc(incLocation(i))} · ~${etaMinutes(v, i)} min</div>`;
  }
  return h;
}

function detailTunnel() {
  let h = `<h3>Tunnel Haldenberg</h3><div class="muted">km ${NET.tunnel.from}–${NET.tunnel.to}, zwei Röhren mit je zwei Fahrstreifen, Tempo 80.</div>`;
  for (let d = 0; d < 2; d++) h += `<div class="vrow">Röhre ${NET.dirs[d].name}: <b>${G.tunnel.closed[d] ? 'gesperrt' : 'offen'}</b> ${btn(G.tunnel.closed[d] ? 'freigeben' : 'sperren', 'tunnel', { d }, G.tunnel.closed[d] ? '' : 'red')}</div>`;
  h += `<div class="vrow">Lüftung: <b>${G.tunnel.vent ? 'an' : 'aus'}</b> ${btn(G.tunnel.vent ? 'ausschalten' : 'einschalten', 'vent')}</div>`;
  h += `<p class="muted">Bei Sperrung einer Röhre: Portal-Schilderbrücke auf ✕ schalten und Umleitung U 19 aktivieren.</p>`;
  return h;
}

function detailDepot() {
  let h = `<h3>${NET.depot.name}</h3><div class="muted">An der AS Birkenau, km ${NET.depot.km}. Auffahrt in beide Richtungen.</div>`;
  for (const v of G.vehicles) h += `<div class="vrow">${btn(v.id, 'sel', { kind: 'veh', id: v.id }, 'mini')} ${VEH_TYPES[v.type].label}: ${esc(vehStatusText(v))}</div>`;
  return h;
}

// ---------- Aktionen ----------
function doAction(el) {
  const a = el.dataset.act;
  const ds = el.dataset;
  switch (a) {
    case 'sel': UI.sel = { kind: ds.kind, id: ds.kind === 'inc' ? Number(ds.id) : ds.id }; break;
    case 'tab': UI.tab = ds.v; break;
    case 'logtab': UI.logTab = ds.v; break;
    case 'speed': { const v = Number(ds.v); if (v === 0) G.paused = !G.paused; else { G.speed = v; G.paused = false; } break; }
    case 'glimit': { const g = gantryById(ds.g); g.limit = Number(ds.v); break; }
    case 'gclose': { const g = gantryById(ds.g); const l = Number(ds.l); g.closed[l] = !g.closed[l]; const lanes = lanesAtGantry(g); if (g.closed.slice(0, lanes).every(Boolean)) addLog('warn', `SB ${g.id}: alle Fahrstreifen gesperrt – Vollsperrung!`); break; }
    case 'gwarn': { const g = gantryById(ds.g); g.warn = ds.v; break; }
    case 'gpreset': {
      const g = gantryById(ds.g);
      const p = { stau: ['stau', 100], gefahr: ['gefahr', 100], unfall: ['unfall', 80], glaette: ['glaette', 80], nebel: ['nebel', 60], aus: ['', 0] }[ds.v];
      g.warn = p[0]; g.limit = p[1];
      if (ds.v === 'aus') g.closed = [false, false, false];
      break;
    }
    case 'report': sendReport(incById(Number(ds.id))); break;
    case 'cancelrep': cancelReport(incById(Number(ds.id))); break;
    case 'dispatch': { const v = G.vehicles.find((x) => x.id === ds.v); const inc = incById(Number(ds.inc)); if (v && inc) dispatch(v, inc); break; }
    case 'home': { const v = G.vehicles.find((x) => x.id === ds.id); if (v) { sendHome(v); addLog('info', `${v.id} zurück zur Meisterei.`); } break; }
    case 'grit': { const v = G.vehicles.find((x) => x.id === ds.v); if (v) { if (v.task && v.task.incId) releaseVehicle(v); startGritting(v, ds.r); } break; }
    case 'tunnel': { const d = Number(ds.d); G.tunnel.closed[d] = !G.tunnel.closed[d]; addLog(G.tunnel.closed[d] ? 'warn' : 'info', `Tunnel Haldenberg, Röhre ${NET.dirs[d].name} ${G.tunnel.closed[d] ? 'gesperrt' : 'freigegeben'}.`); break; }
    case 'vent': G.tunnel.vent = !G.tunnel.vent; addLog('info', `Tunnellüftung ${G.tunnel.vent ? 'eingeschaltet' : 'ausgeschaltet'}.`); break;
    case 'detour': { const st = G.detours[ds.u]; const d = Number(ds.d); st.active[d] = !st.active[d]; addLog('info', `Umleitung ${ds.u} ${NET.dirs[d].name} ${st.active[d] ? 'aktiviert' : 'aufgehoben'}.`); break; }
    case 'save': saveGame(true); break;
    case 'help': $('help').classList.remove('hidden'); break;
    case 'closehelp': $('help').classList.add('hidden'); break;
    case 'sound': G.muted = !G.muted; break;
    case 'menu': saveGame(false); showStart(); break;
    case 'newgame': startNew(Number(ds.diff || 1)); break;
    case 'continue': continueGame(); break;
    case 'difficulty': G.difficulty = Number(ds.v); break;
  }
  refreshUI(true);
}

function refreshUI() {
  if (!G) return;
  updateTop();
  updateEventList();
  updateFleet();
  updateDetail();
  updateLog();
}

// ---------- Ton ----------
let audioCtx = null;
function beep(n) {
  if (!G || G.muted || G._warmup) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime;
    for (let i = 0; i < n; i++) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = i % 2 ? 660 : 880;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.12, t0 + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.18 + 0.16);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t0 + i * 0.18); o.stop(t0 + i * 0.18 + 0.17);
    }
  } catch (e) { /* kein Ton verfügbar */ }
}
