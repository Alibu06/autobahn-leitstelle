'use strict';
// Bedienoberfläche: Kopfleiste, Seitenleiste, Lage-Seite, Aktionen

const UI = { page: 'lage', sel: null, tab: 'aktiv', sideTab: 'funk', last: {}, callSel: null, funkTab: 'alle', camSel: 'K-21', techTab: 'alle', depotTab: 'alle', planTab: 'alle', statTab: 'heute', offerCfg: {}, layers: { verkehr: true, wetter: true, kameras: false, technik: false }, howto: {} };
const $ = (id) => document.getElementById(id);

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function setHTML(id, html) { if (UI.last[id] !== html) { UI.last[id] = html; const el = $(id); if (el) el.innerHTML = html; } }
function btn(label, act, data = {}, cls = '') {
  const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  return `<button class="btn ${cls}" data-act="${act}" ${attrs}>${label}</button>`;
}
function pill(label, act, data, on) {
  const attrs = Object.entries(data || {}).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  return `<button class="pill2 ${on ? 'on' : ''}" data-act="${act}" ${attrs}>${label}</button>`;
}
function tabBtn(label, act, v, on) { return `<button class="${on ? 'on' : ''}" data-act="${act}" data-v="${esc(v)}">${label}</button>`; }
function kmS(km) { return 'km ' + km.toFixed(1).replace('.', ','); }
function nfmt(x) { return Math.round(x).toLocaleString('de-DE').replace(/\./g, ' '); }
function meterBar(frac, col, w) { return `<div class="meter" style="${w ? 'width:' + w + 'px' : ''}"><i style="width:${Math.round(clamp(frac, 0, 1) * 100)}%;background:${col}"></i></div>`; }
function ring(frac) {
  const col = frac >= 0.999 ? '#22c55e' : frac > 0.5 ? '#f5a524' : '#ef4444';
  return `<div class="ring" style="background:conic-gradient(${col} 0 ${Math.round(frac * 100)}%,#232a36 0)"><span>${frac >= 0.999 ? '✓' : Math.round(frac * 100) + '%'}</span></div>`;
}
function flash(text) {
  const el = $('flash'); el.textContent = text; el.classList.add('show');
  clearTimeout(flash.t); flash.t = setTimeout(() => el.classList.remove('show'), 1600);
}
function toast(title, sub) {
  const box = $('toasts'); if (!box) return;
  const d = document.createElement('div'); d.className = 'toast'; d.innerHTML = `<b>${esc(title)}</b><small>${esc(sub || '')}</small>`;
  box.appendChild(d); setTimeout(() => d.remove(), 5000);
}

// ---------- Kopfleiste ----------
function updateTop() {
  const w = G.weather;
  const d = new Date(G.time);
  setHTML('clock', `${fmtTime(G.time)}<small>${WD_NAMES[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.</small>`);
  const glatt = G.road.filter((r) => r.glatt).length, snow = G.road.filter((r) => !r.glatt && r.snow > 0.8).length;
  const wl = w.freezingRain ? 'Gefrierender Regen' : (WEATHER_LABEL[w.type] || w.type) + (w.fog ? ', Nebel' : '');
  setHTML('wchip', `<span class="chip weather">${WEATHER_ICON[w.type] || ''} <b>${w.temp.toFixed(1).replace('.', ',').replace('-', '−')} °C</b> ${esc(wl)}</span>${glatt ? ` <span class="chip ice">${glatt} km glatt</span>` : ''}${snow ? ` <span class="chip">❄ ${snow} km Schnee</span>` : ''}`);
  const speeds = [0, 1, 5, 10, 30, 60];
  setHTML('speed', speeds.map((s) => `<button class="${(s === 0 ? G.paused : !G.paused && G.speed === s) ? 'on' : ''}" data-act="speed" data-v="${s}">${s === 0 ? '❚❚' : s + '×'}</button>`).join(''));
  const acc = Math.round(G.accept);
  setHTML('kpis', `
    <div class="kpi" title="Gesamtpunktzahl"><span>Punkte</span><b>${nfmt(G.stats.score)}</b></div>
    <div class="kpi" title="Budget der Meisterei"><span>Budget</span><b style="color:${G.budget < 0 ? '#ff8a80' : ''}">${(G.budget / 1000).toFixed(1).replace('.', ',')} k€</b></div>
    <div class="kpi" title="Verlustzeit heute"><span>Verlustzeit</span><b>${nfmt(G.today.lost)} <small>Fz-h</small></b></div>
    <div class="kpi" title="Unfälle heute (davon Folgeunfälle)"><span>Unfälle</span><b>${G.today.acc}${G.today.follow ? ` <small>/${G.today.follow}</small>` : ''}</b></div>
    <div class="kpi" title="Wie sehr die Fahrer den Anzeigen vertrauen"><span>Akzeptanz</span><b style="color:${acc < 60 ? '#ff8a80' : acc < 85 ? '#fbbf24' : '#22c55e'}">${acc} %</b></div>`);
  $('soundbtn').textContent = G.muted ? '🔇' : '🔊';
}

function updateRail() {
  const crit = knownIncidents().filter((i) => !i.seen && INC_TYPES[i.type].prio <= 4 && i.type !== 'stau').length;
  const ringing = G.calls.filter((c) => c.state === 'ringing').length;
  const calls = openCalls().length;
  const faults = G.faults.filter((f) => !f.fixed).length;
  const depotWarn = (G.salt.t < 60 ? 1 : 0) + G.vehicles.filter((v) => v.rest < 25 || v.cond < 30 || v.brokenUntil > G.time).length;
  const plan = G.offers.length + G.transports.filter((t) => t.status === 'antrag').length;
  const items = [['lage', '◉', 'Lage', crit], ['funk', '☏', 'Funk', calls, ringing], ['technik', '⚙', 'Technik', faults], ['meisterei', '⛟', 'Meisterei', depotWarn], ['planung', '▦', 'Planung', plan], ['bilanz', '▤', 'Bilanz', G.reportPending != null ? 1 : 0]];
  let h = '';
  for (const [k, ic, l, n, pulse] of items) h += `<button class="it ${UI.page === k ? 'on' : ''}" data-act="page" data-v="${k}">${ic}<small>${l}</small>${n ? `<span class="b ${pulse ? 'pulse' : ''}">${n}</span>` : ''}</button>`;
  h += `<div class="gap"></div><button class="it" data-act="menu">☰<small>Menü</small></button>`;
  setHTML('rail', h);
}

// ---------- Lage: Ereignisliste ----------
function incLocation(inc) {
  if (inc.type === 'nebel') return `km ${NET.fogZone.from}–${NET.fogZone.to}, beide Richtungen`;
  if (inc.type === 'glaette') { const ks = G.road.map((r, i) => r.glatt ? i : null).filter((x) => x != null); return ks.length ? `km ${ks[0]}–${ks[ks.length - 1] + 1} · ${NET.dirs[inc.d].name}` : NET.dirs[inc.d].name; }
  if (inc.type === 'stau') return `${NET.dirs[inc.d].short} ${inc.d === 0 ? '▸' : '◂'} Ende bei ${fmtKm(stauTailKm(inc))}`;
  if (inc.type === 'baustelle') return `${NET.dirs[inc.d].short} ${inc.d === 0 ? '▸' : '◂'} km ${inc.data.from}–${inc.data.to}`;
  return `${NET.dirs[inc.d].short} ${inc.d === 0 ? '▸' : '◂'} ${fmtKm(inc.km)}`;
}
function sortedIncidents(list) {
  return list.slice().sort((a, b) => (a.ended - b.ended) || (INC_TYPES[a.type].prio - INC_TYPES[b.type].prio) || (a.since - b.since));
}
function sevColor(inc) {
  if (inc.ended) return '#3a4250';
  const p = INC_TYPES[inc.type].prio;
  if (inc.type === 'wartung' || inc.type === 'baustelle') return '#3b82f6';
  return p <= 2 ? '#ef4444' : '#f5a524';
}
function mmss(ms) { const m = Math.floor(ms / MIN); return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h` : `${String(m).padStart(2, '0')} min`; }

function updateEventList() {
  const vis = G.incidents.filter((i) => !i.hidden);
  const jobs = vis.filter((i) => i.type === 'wartung' && !i.ended && i.phase === 'offen');
  const act = vis.filter((i) => !i.ended && !(i.type === 'wartung' && i.phase === 'offen'));
  const done = vis.filter((i) => i.ended);
  setHTML('lageHead', `Lage <span class="n">${act.length}</span><div class="tabs">${tabBtn('Aktiv', 'lagetab', 'aktiv', UI.tab === 'aktiv')}${tabBtn('Aufträge ' + jobs.length, 'lagetab', 'auftraege', UI.tab === 'auftraege')}${tabBtn('Erledigt', 'lagetab', 'erledigt', UI.tab === 'erledigt')}</div>`);
  const list = UI.tab === 'aktiv' ? sortedIncidents(act) : UI.tab === 'auftraege' ? sortedIncidents(jobs) : sortedIncidents(done);
  if (!list.length) { setHTML('eventlist', `<div class="empty">${UI.tab === 'aktiv' ? 'Ruhige Lage auf der ' + NET.road + '.' : UI.tab === 'auftraege' ? 'Keine offenen Wartungsaufträge.' : 'Noch nichts erledigt.'}</div>`); return; }
  const html = list.map((inc) => {
    const sel = UI.sel && UI.sel.kind === 'inc' && UI.sel.id === inc.id;
    const f = inc.frac != null ? inc.frac : 0;
    const veh = vehiclesFor(inc).map((v) => v.id).join(' ');
    let cls = 'qi';
    if (sel) cls += ' sel';
    if (!inc.seen && !inc.ended && INC_TYPES[inc.type].prio <= 2) cls += ' new';
    if (inc.ended) cls += ' ended';
    let tags = '';
    if (inc.type === 'falschfahrer' && !inc.ended) tags += '<span class="tag red">SOFORT</span>';
    if (inc.follow) tags += '<span class="tag red">Folge</span>';
    if (inc.type === 'glaette') tags += '<span class="tag blue">Winterdienst</span>';
    if (inc.ended && inc.report.sent) tags += '<span class="tag amber">Meldung aufheben!</span>';
    if (inc.data.plannedAt) tags += `<span class="tag blue">${fmtTime(inc.data.plannedAt)}</span>`;
    const sub = inc.ended ? 'beendet' : esc(inc.phase || '');
    return `<div class="${cls}" data-act="sel" data-kind="inc" data-id="${inc.id}"><div class="sv" style="background:${sevColor(inc)}"></div>
      <div><div class="t">${esc(incTitle(inc))} <span class="id">#${inc.id}</span>${tags}</div><div class="m">${esc(incLocation(inc))} · ${sub}${inc.report.sent ? ' · 📻' : ''}${veh ? ' · ' + veh : ''}</div></div>
      <div class="r">${mmss((inc.ended ? inc.endedAt : G.time) - inc.since)}${inc.ended || inc.type === 'wartung' && inc.phase === 'offen' ? '' : ring(f)}</div></div>`;
  }).join('');
  setHTML('eventlist', html);
}

// ---------- Lage: rechte Spalte (Funk + Fuhrpark) ----------
function twistBox(inc) {
  const c = G.calls.find((x) => x.twist && x.incId === inc.id && x.state === 'open');
  if (!c) return '';
  const left = Math.max(0, c.deadline - G.time), K = CALL_KINDS[c.kind] || CALL_KINDS.polizei;
  return `<div class="twist"><div class="mh"><span class="av" style="background:${K.color}">${K.av}</span><b>Entscheidung nötig · ${esc(c.from)}</b><span class="tm ${left < MIN ? 'bad' : ''}">noch ${Math.floor(left / MIN)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}</span></div><p>${esc(c.text)}</p><div class="row">${c.options.map((o, i) => btn(esc(o.label), 'callopt', { id: c.id, i }, 'sm' + (i === 0 ? ' pri' : ''))).join('')}</div></div>`;
}
function callCard(c, compact) {
  const K = CALL_KINDS[c.kind] || CALL_KINDS.polizei;
  let h = `<div class="msg ${c.state === 'ringing' ? 'ring' : ''}"><div class="mh"><span class="av" style="background:${K.color}">${K.av}</span><b>${esc(c.from)}</b>${c.state === 'ringing' ? '<span class="tag red">klingelt</span>' : ''}${c.twist && c.state === 'open' ? `<span class="tag red">Frist ${Math.max(0, Math.ceil((c.deadline - G.time) / MIN))} min</span>` : ''}<span class="tm">${fmtTime(c.t)}</span></div><p>${esc(c.text)}</p>`;
  if (c.kind === 'sos' && c.state !== 'done' && c.state !== 'missed') h += `<div class="row">${btn(c.state === 'ringing' ? '☏ Annehmen' : 'Bearbeiten', 'call', { id: c.id }, 'sm pri')}</div>`;
  else if (c.state === 'open' && c.options.length) h += `<div class="row">${c.options.map((o, i) => btn(esc(o.label), 'callopt', { id: c.id, i }, 'sm' + (i === 0 ? ' pri' : ''))).join('')}</div>`;
  else if (c.result && !compact) h += `<p class="sub">${esc(c.result)}</p>`;
  return h + '</div>';
}
function updateSide() {
  const open = G.calls.filter((c) => c.state === 'ringing' || c.state === 'open');
  const recent = G.calls.filter((c) => c.state === 'info' && G.time - c.t < 20 * MIN).slice(0, 3);
  const free = G.vehicles.filter((v) => !v.task && v.status === 'depot' && vehAvailable(v)).length;
  setHTML('sideHead', `<div class="tabs" style="margin-left:0">${tabBtn('Funk &amp; Telefon' + (open.length ? ' · ' + open.length : ''), 'sidetab', 'funk', UI.sideTab === 'funk')}${tabBtn('Protokoll', 'sidetab', 'log', UI.sideTab === 'log')}${tabBtn('Verkehrsfunk', 'sidetab', 'radio', UI.sideTab === 'radio')}</div>`);
  let h = '';
  if (UI.sideTab === 'funk') {
    h += '<div class="feed">';
    const show = open.concat(recent).slice(0, 5);
    h += show.length ? show.map((c) => callCard(c, true)).join('') : '<div class="empty">Kein Funkverkehr.</div>';
    h += `</div><div class="ch" style="padding-top:4px">Fuhrpark <span class="n">${free}/${G.vehicles.length} frei</span></div>`;
    for (const v of G.vehicles) {
      const sel = UI.sel && UI.sel.kind === 'veh' && UI.sel.id === v.id;
      const col = v.brokenUntil > G.time || v.status === 'werkstatt' ? '#ef4444' : v.status === 'depot' ? '#22c55e' : v.status === 'streuen' ? '#3b82f6' : '#f5a524';
      const right = v.type === 'streuer' ? `Salz ${Math.round((v.salt || 0) / 12 * 100)} %` : v.status === 'depot' ? (v.rest < 25 ? '<span class="bad">müde</span>' : 'bereit') : fmtKm(v.km);
      h += `<div class="fl ${sel ? 'sel' : ''}" data-act="sel" data-kind="veh" data-id="${v.id}"><span class="vid" style="${v.loan ? 'background:#64748b;color:#fff' : ''}">${v.id}</span><span><span class="dot" style="background:${col}"></span>${esc(vehStatusText(v))}</span><span class="sub">${right}</span></div>`;
    }
  } else if (UI.sideTab === 'log') {
    h += '<div class="log">' + G.log.slice(0, 80).map((l) => `<div class="${l.level}"><span>${fmtTime(l.t)}</span>${esc(l.text)}</div>`).join('') + '</div>';
  } else {
    h += '<div class="feed">' + (G.radio.length ? G.radio.slice(0, 20).map((l) => `<div class="radio"><span class="mono faint">${fmtTime(l.t)}</span> ${esc(l.text)}</div>`).join('') : '<div class="empty">Noch keine Verkehrsmeldungen gesendet.</div>') + '</div>';
  }
  setHTML('sidefeed', h);
}

// ---------- Großlage-Banner ----------
function updateBanner() {
  const M = G.major;
  if (!M) { setHTML('majorBanner', ''); return; }
  const MT = MAJOR_TYPES[M.type];
  const goals = majorGoals();
  let h = `<div class="banner"><span class="tag red" style="font-size:11px">${M.done ? 'GROSSLAGE BEENDET' : 'GROSSLAGE'}</span><b>${esc(MT.name)}</b><span class="sub">${esc(MT.sub)} · ${M.done ? `${M.result.ok}/${M.result.n} Ziele geschafft` : 'noch ' + fmtDur(M.end - G.time)}</span><div class="goals">`;
  goals.forEach((g, i) => { h += `<div class="kpi"><span>Ziel ${i + 1}</span><b style="color:${g.ok ? '#4ade80' : g.fail ? '#ff8a80' : ''}">${g.ok ? '✓ ' : ''}${esc(g.label)} <small>${esc(g.prog)}</small></b></div>`; });
  h += `<div class="kpi"><span>Belohnung</span><b style="color:#f5a524">+${MT.reward[0]} P · ${fmtEur(MT.reward[1])}</b></div>`;
  if (!M.done) h += btn('Hilfe &amp; Sammelschaltung', 'sel', { kind: 'major', id: 'm' }, 'sm');
  setHTML('majorBanner', h + '</div></div>');
}

// ---------- Detailansicht ----------
function updateDetail() {
  const s = UI.sel;
  let html = '';
  if (!s) html = detailIdle();
  else if (s.kind === 'inc') { const inc = incById(s.id); html = inc && !inc.hidden ? detailInc(inc) : detailIdle(); if (inc) inc.seen = true; }
  else if (s.kind === 'gantry') html = detailGantry(gantryById(s.id));
  else if (s.kind === 'veh') html = detailVeh(G.vehicles.find((v) => v.id === s.id));
  else if (s.kind === 'tunnel') html = detailTunnel();
  else if (s.kind === 'depot') html = detailDepot();
  else if (s.kind === 'major') html = detailMajor();
  else if (s.kind === 'transport') html = detailTransport(G.transports.find((t) => t.id === s.id));
  else if (s.kind === 'cam') html = detailCam(s.id);
  setHTML('detail', html);
}
function insHead(title, id, sub, right) {
  return `<div class="ch" style="padding:12px 0 6px">${right && right.label ? esc(right.label) : 'Einsatz'}</div><div class="ih"><div style="flex:1;min-width:240px"><h2>${title}${id ? ` <span class="id">${id}</span>` : ''}</h2><div class="sub">${sub}</div></div>${right && right.btns ? right.btns : ''}</div>`;
}
function detailIdle() {
  const open = knownIncidents().filter((i) => i.type !== 'wartung');
  const w = G.weather;
  const fc = w.forecast === 'niederschlag' ? (w.temp < 1 ? 'Schneefall' : 'Regen') : WEATHER_LABEL[w.forecast] || w.forecast;
  const treated = G.road.filter((r) => r.treatedUntil > G.time).length;
  const snowy = G.road.filter((r) => r.snow > 0.8).length, glatt = G.road.filter((r) => r.glatt).length;
  let h = `<div class="ch" style="padding:12px 0 6px">Überblick</div><div class="ih"><div style="flex:1"><h2>Lage ${NET.road}</h2><div class="sub">${open.length ? `${open.length} offene Ereignisse` : 'Derzeit keine Ereignisse'} · ${activeIncidents().filter((i) => i.type === 'wartung').length} Wartungsaufträge</div></div></div>`;
  h += `<div class="grid2" style="margin-top:12px"><div><div class="sect">Winterdienst</div>`;
  h += `<div class="kv"><span>Fahrbahn gestreut</span><b>${treated} / 40 km</b></div><div class="kv"><span>Schneebedeckt</span><b style="color:${snowy ? '#c9d0db' : ''}">${snowy} km</b></div><div class="kv"><span>Glätte</span><b style="color:${glatt ? '#7cc8f2' : ''}">${glatt} km</b></div><div class="kv"><span>Salz im Silo</span><b>${Math.round(G.salt.t)} t</b></div>`;
  h += `<div class="kv"><span>Vorhersage ab ${fmtTime(w.nextChange)}</span><b>${esc(fc)}</b></div>`;
  h += `<div class="row" style="margin-top:10px">${G.vehicles.filter((v) => v.type === 'streuer').map((v) => btn(v.id + ' ' + (v.task ? 'unterwegs' : 'Umlauf starten'), 'sel', { kind: 'veh', id: v.id }, 'sm' + (v.task ? '' : ' pri'))).join('')}</div></div>`;
  h += `<div><div class="sect">So geht's</div><div class="sub wrapw" style="line-height:1.6">Ereignis links anklicken, dann zeigt die Maßnahmenliste, was zu tun ist. Schilderbrücken auf der Karte anklicken zum Schalten. Mausrad über der Strecke zoomt in die Draufsicht.<br>Leertaste = Pause, 1–5 = Tempo.</div>`;
  h += `<div class="sect" style="margin-top:14px">Letzte Meldungen</div><div class="log" style="padding:0">${G.log.slice(0, 6).map((l) => `<div class="${l.level}"><span>${fmtTime(l.t)}</span>${esc(l.text)}</div>`).join('')}</div></div></div>`;
  return h;
}

function extForces(inc) {
  const now = G.time, e = inc.ext, out = [];
  const f = (tag, col, name, at, doneTxt, wait) => out.push(`<div class="res"><span class="vid" style="background:${col};color:#fff">${tag}</span><div class="x">${name}<small>${at == null ? '' : now >= at ? doneTxt : (wait || 'Anfahrt')}</small></div>${at != null && now < at ? `<span class="eta">${Math.max(1, Math.round((at - now) / MIN))} min</span>` : ''}</div>`);
  if (inc.type === 'unfall') {
    f('POL', '#3b82f6', 'Autobahnpolizei', e.police, 'vor Ort, nimmt Unfall auf');
    if (e.rescue) f('RTW', '#dc2626', 'Rettungsdienst', e.rescue, 'vor Ort, versorgt Verletzte');
    if (inc.data.hazmat) out.push(`<div class="res"><span class="vid" style="background:#dc2626;color:#fff">FW</span><div class="x">Gefahrgutzug Feuerwehr<small>${inc.data.fireCalled ? 'alarmiert, dichtet ab' : 'noch nicht angefordert'}</small></div>${inc.data.fireCalled ? '' : btn('Anfordern', 'firecall', { id: inc.id }, 'sm pri')}</div>`);
    f('ABS', '#64748b', 'Abschleppdienst Krämer', e.tow, inc.phase === 'Bergung' ? `Bergung läuft, noch ${Math.max(1, Math.round((e.clearAt - now) / MIN))} min` : 'fertig');
  }
  if (inc.type === 'panne') f('ABS', '#64748b', 'Abschleppdienst Krämer', e.tow, 'vor Ort');
  if (inc.type === 'sperrung') { f('POL', '#3b82f6', inc.data.heli ? 'Polizei, Landeplatz Christoph 77' : 'Polizei sperrt die Fahrbahn', now, `noch ${Math.max(1, Math.round((e.until - now) / MIN))} min`); if (inc.data.parent) out.push(`<div class="row" style="margin-top:4px">${btn('Zum Einsatz #' + inc.data.parent, 'sel', { kind: 'inc', id: inc.data.parent }, 'sm')}</div>`); }
  if (inc.type === 'falschfahrer') f('POL', '#3b82f6', 'Autobahnpolizei', e.police, 'gestoppt', 'jagt den Falschfahrer');
  if (inc.type === 'tunnelbrand') f('FW', '#dc2626', 'Feuerwehr Haldenberg', e.fire, inc.phase === 'Löscharbeiten' ? `löscht, noch ${Math.max(1, Math.round((e.outAt - now) / MIN))} min${G.tunnel.vent ? '' : ' (ohne Lüftung langsamer)'}` : 'fertig');
  return out.join('');
}
function incSteps(inc) {
  const P = {
    unfall: ['Gemeldet', 'Polizei vor Ort', 'Bergung', 'Reinigung', 'Freigabe'],
    panne: ['Gemeldet', 'Abgesichert', 'Abschleppdienst', 'Freigabe'],
    wild: ['Gemeldet', 'Fahrzeug unterwegs', 'Räumung', 'Freigabe'],
    gegenstand: ['Gemeldet', 'Fahrzeug unterwegs', 'Räumung', 'Freigabe'],
    tunnelbrand: ['Brand', 'Löscharbeiten', 'Inspektion', 'Freigabe'],
    wartung: ['Offen', 'Anfahrt', 'Arbeiten', 'Fertig'],
  }[inc.type];
  if (!P) return '';
  let cur = 0;
  if (inc.type === 'unfall') cur = { erstmeldung: 0, 'Polizei vor Ort': 1, Bergung: 2, Reinigung: 3 }[inc.phase] || 0;
  if (inc.type === 'panne') cur = inc.secured ? 2 : 0;
  if (inc.type === 'wild' || inc.type === 'gegenstand') cur = inc.phase === 'Räumung läuft' ? 2 : vehiclesFor(inc).length ? 1 : 0;
  if (inc.type === 'tunnelbrand') cur = { Brand: 0, 'Löscharbeiten': 1, Inspektion: 2, Freigabe: 3 }[inc.phase] || 0;
  if (inc.type === 'wartung') cur = { offen: 0, Anfahrt: 1, Arbeiten: 2 }[inc.phase] || 0;
  return `<div class="steps">${P.map((p, i) => `<div class="st ${i < cur ? 'done' : i === cur ? 'cur' : ''}"><i></i>${p}${i === cur && inc.type === 'unfall' && inc.phase === 'Bergung' ? ` · ${Math.max(1, Math.round((inc.ext.clearAt - G.time) / MIN))} min` : ''}${i === cur && (inc.phase === 'Räumung läuft' || inc.phase === 'Reinigung' || inc.phase === 'Arbeiten' || inc.phase === 'Inspektion') && inc.work > 0 && vehiclesAt(inc).length ? ` · ${Math.max(1, Math.round(inc.work / MIN))} min` : ''}</div>`).join('')}</div>`;
}

function detailInc(inc) {
  const cam = inc.type !== 'nebel' && inc.type !== 'glaette' ? camFor(inc.km) : null;
  const where = inc.type === 'nebel' || inc.type === 'glaette' ? incLocation(inc) : `${NET.road} ${NET.dirs[inc.d].name} · ${fmtKm(inc.km)} · ${sectionText(inc.d, inc.km)}`;
  const src = inc.src === 'sos' ? ' über Notrufsäule' : inc.data.revealHow === 'polizei' ? ' durch Polizei (spät)' : '';
  let h = insHead(esc(incTitle(inc)), '#' + inc.id, `${esc(where)} · gemeldet ${fmtTime(inc.since)}${src}${inc.follow ? ' · <b class="bad">Folgeunfall</b>' : ''}`,
    { btns: `${cam ? btn('Kamera ' + cam.id, 'camgo', { id: cam.id, km: inc.km, d: inc.d }) : ''}${inc.type !== 'nebel' && inc.type !== 'glaette' ? btn('Untersuchen', 'inspect', { km: inc.type === 'stau' ? stauTailKm(inc) : inc.km }) : ''}` });
  if (inc.ended) {
    h += `<p>Beendet um ${fmtTime(inc.endedAt)}. Maßnahmen-Erfüllung: <b>${Math.round((inc.finalFrac || 0) * 100)} %</b>.</p>`;
    if (inc.report.sent) h += `<p class="warnTxt">Die Verkehrsmeldung läuft noch!</p>` + btn('📻 Meldung aufheben', 'cancelrep', { id: inc.id }, 'pri');
    return h;
  }
  h += twistBox(inc);
  h += incSteps(inc);
  if (inc.type === 'wartung' && inc.phase === 'offen') h += `<div style="margin:10px 0" class="sub">${esc(inc.data.label)} · ${laneName(G.cells[inc.d][cellOf(inc.d, inc.km)].lanes, inc.data.lane)} Fahrstreifen · Dauer ca. ${fmtDur(inc.work)} · offen seit ${fmtDur(G.time - inc.since)}${inc.data.plannedAt ? ` · <b>eingeplant ${fmtDate(inc.data.plannedAt)} ${fmtTime(inc.data.plannedAt)}</b>` : ''}</div><div class="row">${btn('Heute Nacht einplanen (20 Uhr)', 'planjob', { id: inc.id, v: 'nacht' }, 'pri')}${btn('Tagsüber (10 Uhr)', 'planjob', { id: inc.id, v: 'tag' })}</div>`;
  const ms = measures(inc);
  const okN = ms.filter((m) => (m.frac != null ? m.frac >= 0.999 : m.ok)).length;
  h += `<div class="grid2"><div><div class="sect">Maßnahmen · ${okN} von ${ms.length}</div>`;
  for (const m of ms) {
    const ok = m.frac != null ? m.frac >= 0.999 : m.ok;
    let extra = '';
    if (m.g) extra = btn('SB öffnen', 'sel', { kind: 'gantry', id: m.g }, 'sm');
    if (m.gs) extra = m.gs.length > 2 ? btn('Alle schalten', 'gsall', { inc: inc.id }, 'sm pri') : m.gs.map((id) => btn(id, 'sel', { kind: 'gantry', id }, 'sm')).join('');
    if (m.detour) extra = btn(G.detours[m.detour].active[inc.d] ? 'aktiv' : 'Aktivieren', 'detour', { u: m.detour, d: inc.d }, 'sm' + (G.detours[m.detour].active[inc.d] ? '' : ' pri'));
    if (m.report && !inc.report.sent) extra = btn('Senden', 'report', { id: inc.id }, 'sm pri');
    if (m.tsf) extra = btn('Schließen', 'tsf', { id: m.tsf, open: 0 }, 'sm pri');
    if (m.firecall && !ok) extra = btn('Anfordern', 'firecall', { id: inc.id }, 'sm pri');
    h += `<div class="ck ${ok ? 'okk' : ''}"><span class="bx ${ok ? 'ok' : 'no'}">✓</span><span class="l">${esc(m.label)}</span>${ok ? '' : extra}</div>`;
  }
  if (inc.type === 'tunnelbrand') h += `<div class="row" style="margin-top:8px">${btn(G.tunnel.closed[inc.d] ? 'Röhre freigeben' : '⛔ Röhre sperren', 'tunnel', { d: inc.d }, G.tunnel.closed[inc.d] ? '' : 'red')} ${btn('Lüftung ' + (G.tunnel.vent ? 'aus' : 'an'), 'vent')}</div>`;
  if (inc.type !== 'wartung' || inc.phase !== 'offen') h += inc.report.sent ? `<div class="radio">„${esc(reportText(inc))}“</div><div class="row" style="margin-top:6px">${btn('Meldung aufheben', 'cancelrep', { id: inc.id }, 'sm')}</div>` : `<div class="radio" style="opacity:.75">Vorschau: „${esc(reportText(inc))}“</div>`;
  h += `</div><div><div class="sect">Kräfte</div>`;
  for (const v of vehiclesFor(inc)) h += `<div class="res"><span class="vid">${v.id}</span><div class="x">${VEH_TYPES[v.type].label}<small>${esc(vehStatusText(v))}</small></div>${v.status === 'anfahrt' ? `<span class="eta">~${etaMinutes(v, inc)} min</span>` : '<span class="tag green">vor Ort</span>'}${btn('↩', 'home', { id: v.id }, 'sm')}</div>`;
  h += extForces(inc);
  const cands = G.vehicles.filter((v) => canHandle(v, inc) && !(v.task && v.task.incId === inc.id) && vehAvailable(v));
  if (cands.length) {
    h += `<div class="sect" style="margin-top:14px">${vehiclesFor(inc).length ? 'Nachalarmieren' : 'Alarmieren'}</div>`;
    for (const v of cands.slice(0, 4)) {
      const busy = v.task && v.task.incId ? `abziehen von #${v.task.incId}` : v.task ? 'im Einsatz' : '';
      h += `<div class="res dash"><span class="vid">${v.id}</span><div class="x">${VEH_TYPES[v.type].label}<small>${busy || (v.rest < 25 ? 'Besatzung müde' : 'frei')}</small></div><span class="eta">~${etaMinutes(v, inc)} min</span>${btn('Alarm', 'dispatch', { v: v.id, inc: inc.id }, 'sm' + (busy ? '' : ' pri'))}</div>`;
    }
  }
  if (!['nebel', 'glaette'].includes(inc.type)) {
    const g = upstreamGantry(inc.d, inc.type === 'stau' ? cellMid(inc.d, inc.data.tail) : inc.km, 1, 6);
    const gn = inc.type === 'stau' ? null : downstreamGantry(inc.d, inc.km);
    if (g || gn) h += `<div class="row" style="margin-top:6px">${g ? btn('Schilderbrücke davor (' + g.id + ')', 'sel', { kind: 'gantry', id: g.id }, 'sm') : ''}${gn ? btn((gEnde(gn) ? '✓ ' : '') + 'Aufhebung danach (' + gn.id + ')', 'gende', { g: gn.id }, 'sm') + btn(gn.id + ' öffnen', 'sel', { kind: 'gantry', id: gn.id }, 'sm') : ''}</div>`;
  }
  return h + '</div></div>';
}

function signHTML(g, l) {
  if (g.defect === l) return '<div class="sign def">DEFEKT</div>';
  if (g.closed[l]) return '<div class="sign x">✕</div>';
  if (g.limit) return `<div class="sign"><div class="lim">${g.limit}</div></div>`;
  if (gEnde(g)) return '<div class="sign end" title="Ende sämtlicher Streckenverbote"><div class="endc"></div></div>';
  return '<div class="sign off">·</div>';
}
function detailGantry(g) {
  if (!g) return detailIdle();
  const lanes = lanesAtGantry(g);
  const order = STATIC.gantryOrder[g.d];
  const idx = order.indexOf(g.id);
  const next = order[idx + 1] ? gantryById(order[idx + 1]) : null;
  const prev = order[idx - 1] || null;
  const c = G.cells[g.d][cellOf(g.d, g.d === 0 ? g.km + 0.2 : g.km - 0.2)];
  let h = insHead(`Schilderbrücke ${g.id}`, '', `${NET.dirs[g.d].name} · ${fmtKm(g.km)} · wirkt bis ${next ? fmtKm(next.km) : 'Streckenende'} · dahinter ${Math.round(c.v)} km/h`, { label: 'Schilderbrücke', btns: btn('Untersuchen', 'inspect', { km: g.km }) });
  const lanesOrder = [...Array(lanes).keys()];
  h += `<div class="signs">${lanesOrder.map((l) => signHTML(g, l)).join('')}${g.warn ? `<div class="sign warn">${esc(WARNINGS[g.warn].label.toUpperCase())}</div>` : ''}</div>`;
  if (g.fixed) h += `<div class="sub">Dauerbeschilderung Baustelle (80 + Baustellenwarnung ist hier Standard).</div>`;
  if (g.badMin > 10) h += `<div class="warnTxt">⚠ Schaltung ohne erkennbaren Grund. Das senkt die Akzeptanz.</div>`;
  if (g.defect != null) h += `<div class="warnTxt">⚠ Anzeige über dem ${laneName(lanes, g.defect)} Fahrstreifen defekt. Unter „Technik“ reparieren.</div>`;
  h += `<div class="grid2" style="margin-top:8px"><div><div class="sect">Tempolimit</div><div class="row">${LIMITS.map((l) => pill(l ? String(l) : 'aus', 'glimit', { g: g.id, v: l }, g.limit === l)).join('')}</div>`;
  h += `<div class="sect">Fahrstreifen sperren</div><div class="row">`;
  for (let l = 0; l < lanes; l++) h += `<button class="pill2 ${g.closed[l] ? 'on' : ''} ${g.defect === l ? 'dis' : ''}" data-act="gclose" data-g="${g.id}" data-l="${l}" ${g.defect === l ? 'disabled' : ''}>${g.closed[l] ? '✕ ' : ''}${laneName(lanes, l)}</button>`;
  h += `</div><div class="sect">Warnhinweis</div><div class="row">${Object.keys(WARNINGS).map((k) => pill(k ? WARNINGS[k].label : 'keiner', 'gwarn', { g: g.id, v: k }, g.warn === k)).join('')}</div></div>`;
  h += `<div><div class="sect">Schnellschaltung</div><div class="row">${btn('Stau + 100', 'gpreset', { g: g.id, v: 'stau' }, 'sm')}${btn('Gefahr + 100', 'gpreset', { g: g.id, v: 'gefahr' }, 'sm')}${btn('Unfall + 80', 'gpreset', { g: g.id, v: 'unfall' }, 'sm')}${btn('Glätte + 80', 'gpreset', { g: g.id, v: 'glaette' }, 'sm')}${btn('Glätte + 60', 'gpreset', { g: g.id, v: 'glaette60' }, 'sm')}${btn('Nebel + 60', 'gpreset', { g: g.id, v: 'nebel' }, 'sm')}${btn('Aufhebung', 'gende', { g: g.id }, 'sm' + (gEnde(g) ? ' pri' : ''))}${btn('Alles aus', 'gpreset', { g: g.id, v: 'aus' }, 'sm red')}</div>`;
  h += `<div class="row" style="margin-top:10px">${prev ? btn('◀ ' + prev, 'sel', { kind: 'gantry', id: prev }, 'sm') : ''}${next ? btn(next.id + ' ▶', 'sel', { kind: 'gantry', id: next.id }, 'sm') : ''}</div>`;
  const near = knownIncidents().filter((i) => i.d === g.d && i.type !== 'nebel' && i.type !== 'glaette').map((i) => ({ i, a: ahead(g.d, g.km, i.type === 'stau' ? stauTailKm(i) : i.km) })).filter((x) => x.a >= 0 && x.a < 6);
  if (near.length) h += `<div class="sect">Voraus (bis 6 km)</div>` + near.map(({ i, a }) => `<div class="ck"><span class="l">#${i.id} ${esc(incTitle(i))}</span><span class="tag">${a.toFixed(1).replace('.', ',')} km</span>${btn('Öffnen', 'sel', { kind: 'inc', id: i.id }, 'sm')}</div>`).join('');
  return h + '</div></div>';
}

function detailVeh(v) {
  if (!v) return detailIdle();
  let h = insHead(`${v.id} · ${esc(v.name)}`, '', `${VEH_TYPES[v.type].label} · ${esc(vehStatusText(v))}${v.status !== 'depot' ? ` · ${NET.dirs[v.d].name}, ${fmtKm(v.km)}` : ''}`, { label: 'Fahrzeug', btns: v.status !== 'depot' ? btn('Untersuchen', 'inspect', { km: v.km }) : '' });
  h += `<div class="grid2" style="margin-top:10px"><div>`;
  h += `<div class="kv"><span>Besatzung</span><b style="font-family:var(--font)">${esc(v.crew)}</b></div><div class="kv"><span>Ausgeruht</span><b>${Math.round(v.rest)} %</b></div><div class="kv"><span>Zustand</span><b>${Math.round(v.cond)} %</b></div>`;
  if (v.type === 'streuer') h += `<div class="kv"><span>Salz geladen</span><b>${(v.salt || 0).toFixed(1).replace('.', ',')} t</b></div>`;
  h += `<div class="row" style="margin-top:10px">`;
  if (v.task && v.task.incId) h += btn('Zum Einsatz #' + v.task.incId, 'sel', { kind: 'inc', id: v.task.incId }, 'sm');
  if (v.status !== 'depot' && v.status !== 'rueckfahrt' && v.status !== 'werkstatt') h += btn('Zurück zur Meisterei', 'home', { id: v.id }, 'sm');
  if (v.rest < 50) h += btn('Fahrerwechsel', 'crewswap', { v: v.id }, 'sm');
  h += `</div></div><div>`;
  if (v.type === 'streuer') {
    h += `<div class="sect">Winterdienst</div><div class="sub wrapw" style="margin-bottom:6px">Ein Umlauf streut beide Richtungen. Salz wirkt etwa 3,5 Stunden, bei Schneefall kürzer. Ein voller Streuer hat 12 t.</div>`;
    for (const k in GRIT_ROUTES) {
      const busy = G.vehicles.find((x) => x.task && x.task.kind === 'streuen' && x.task.route === k);
      h += `<div class="res dash"><div class="x">${esc(GRIT_ROUTES[k].label)}<small>${busy ? busy.id + ' fährt bereits' : 'frei'}</small></div>${btn('Start', 'grit', { v: v.id, r: k }, 'sm' + (busy ? '' : ' pri'))}</div>`;
    }
  }
  const cands = knownIncidents().filter((i) => canHandle(v, i));
  if (cands.length) {
    h += `<div class="sect">Mögliche Einsätze</div>`;
    for (const i of sortedIncidents(cands).slice(0, 5)) h += `<div class="res dash"><div class="x">#${i.id} ${esc(incTitle(i))}<small>${esc(incLocation(i))}</small></div><span class="eta">~${etaMinutes(v, i)} min</span>${btn('Alarm', 'dispatch', { v: v.id, inc: i.id }, 'sm pri')}</div>`;
  }
  return h + '</div></div>';
}

function detailTunnel() {
  let h = insHead('Tunnel Haldenberg', '', `km ${NET.tunnel.from}–${NET.tunnel.to} · zwei Röhren mit je zwei Fahrstreifen · Tempo 80`, { label: 'Tunnel', btns: btn('Untersuchen', 'inspect', { km: 24.5 }) });
  h += '<div style="margin-top:10px">';
  for (let d = 0; d < 2; d++) h += `<div class="ck"><span class="l">Röhre ${NET.dirs[d].name}: <b>${G.tunnel.closed[d] ? 'gesperrt' : 'offen'}</b></span>${btn(G.tunnel.closed[d] ? 'Freigeben' : 'Sperren', 'tunnel', { d }, 'sm' + (G.tunnel.closed[d] ? '' : ' red'))}</div>`;
  h += `<div class="ck"><span class="l">Lüftung: <b>${G.tunnel.vent ? 'an' : 'aus'}</b></span>${btn(G.tunnel.vent ? 'Ausschalten' : 'Einschalten', 'vent', {}, 'sm')}</div>`;
  const f = G.faults.find((x) => !x.fixed && x.kind === 'tunnel');
  if (f) h += `<div class="warnTxt" style="margin-top:8px">⚠ ${esc(f.label)}</div>`;
  return h + `<p class="sub">Bei Sperrung einer Röhre: Portal-Schilderbrücke auf ✕ schalten und Umleitung U 19 aktivieren.</p></div>`;
}
function detailDepot() {
  let h = insHead(NET.depot.name, '', `An der AS Birkenau, km ${NET.depot.km}. Salz im Silo: ${Math.round(G.salt.t)} t.`, { label: 'Meisterei', btns: btn('Zur Meisterei-Seite', 'page', { v: 'meisterei' }) });
  for (const v of G.vehicles) h += `<div class="ck"><span class="vid">${v.id}</span><span class="l">${VEH_TYPES[v.type].label}: ${esc(vehStatusText(v))}</span>${btn('Öffnen', 'sel', { kind: 'veh', id: v.id }, 'sm')}</div>`;
  return h;
}
function detailMajor() {
  const M = G.major;
  if (!M) return detailIdle();
  const MT = MAJOR_TYPES[M.type];
  let h = insHead(esc(MT.name), '', `${esc(MT.sub)} · seit ${fmtTime(M.start)}`, { label: 'Großlage' });
  h += `<div class="grid2" style="margin-top:10px"><div><div class="sect">Ziele</div>`;
  for (const g of majorGoals()) h += `<div class="ck ${g.ok ? 'okk' : ''}"><span class="bx ${g.ok ? 'ok' : 'no'}">✓</span><span class="l">${esc(g.label)}</span><span class="tag ${g.fail ? 'red' : ''}">${esc(g.prog)}</span></div>`;
  h += `<div class="sect">Alle Schilderbrücken auf einmal</div><div class="row">${btn('Glätte + 60 auf allen SB', 'sball', { v: 'glaette60' }, 'pri')}${btn('Nur Ri. Nordstadt', 'sball', { v: 'glaette60', d: 0 })}${btn('Nur Ri. Südheim', 'sball', { v: 'glaette60', d: 1 })}${btn('Alle aus', 'sball', { v: 'aus' }, 'red')}</div></div>`;
  h += `<div><div class="sect">Hilfe anfordern</div>`;
  h += `<div class="res"><div class="x"><b>Streufahrzeug leihen</b><small>AM Ostrach · in 25 min da</small></div>${M.help.streuer ? '<span class="tag green">kommt</span>' : btn('4 000 €', 'major', { v: 'streuer' }, 'sm pri')}</div>`;
  h += `<div class="res"><div class="x"><b>THW-Bergung</b><small>schwerster Unfall doppelt so schnell geräumt</small></div>${M.help.thw ? '<span class="tag green">im Einsatz</span>' : btn('6 500 €', 'major', { v: 'thw' }, 'sm')}</div>`;
  h += `<div class="res"><div class="x"><b>Lkw-Fahrverbot</b><small>über Verkehrsfunk · weniger Unfälle, etwas Akzeptanz</small></div>${M.help.lkw ? '<span class="tag green">gilt</span>' : btn('kostenlos', 'major', { v: 'lkw' }, 'sm')}</div>`;
  return h + '</div></div>';
}
function detailTransport(t) {
  if (!t) return detailIdle();
  return insHead(`Sondertransport ${t.id}`, '', `${esc(t.cargo)} · ${t.weight} t · ${t.len} m · ${NET.dirs[t.d].name} · ${t.status === 'unterwegs' ? fmtKm(t.km) : 'Start ' + fmtTime(t.start)}`, { label: 'Sondertransport', btns: btn('Zur Planung', 'page', { v: 'planung' }) + (t.status === 'unterwegs' ? btn('Untersuchen', 'inspect', { km: t.km }) : '') }) + transportChecks(t);
}
function detailCam(id) {
  return insHead('Kamera ' + esc(id), '', 'Kamerabilder findest du unter „Funk“.', { label: 'Kamera', btns: btn('Kamera öffnen', 'camgo', { id }) });
}

// ---------- Aktionen ----------
function execOption(c, o) {
  switch (o.act) {
    case 'extrablock': {
      const inc = incById(Number(o.inc));
      if (inc && !inc.ended && !inc.blocks.includes(o.lane)) { inc.blocks.push(o.lane); inc.blocks.sort(); }
      const g = o.g ? gantryById(o.g) : null;
      if (g && g.defect !== o.lane) g.closed[o.lane] = true;
      addLog('info', `${laneName(3, o.lane)} Fahrstreifen zusätzlich gesperrt${g ? ' (SB ' + g.id + ')' : ''}.`);
      if (inc) inc.data.extraOk = true;
      break;
    }
    case 'twist': twistResolve(c, o.i, false); return;
    case 'tunnelall': G.tunnel.closed[o.d] = true; G.tunnel.vent = true; addLog('warn', `Tunnel Haldenberg, Röhre ${NET.dirs[o.d].name} gesperrt, Lüftung an.`); checkTunnelAch(o.d); break;
    case 'sball': setAllGantries(o.v); break;
    case 'crewswap': crewSwap(G.vehicles.find((v) => v.id === o.v)); break;
    case 'tsf': tsfToggle(o.id, !!o.open); break;
  }
  c.state = 'done'; c.result = o.label;
}
function checkTunnelAch(d) {
  const f = activeIncidents().find((i) => i.type === 'tunnelbrand' && i.d === d);
  if (f && G.time - f.since <= 2 * MIN) unlock('tunnel');
}

function doAction(el) {
  const a = el.dataset.act;
  const ds = el.dataset;
  switch (a) {
    case 'page': UI.page = ds.v; if (ds.v === 'bilanz') G.reportPending = null; showPage(); break;
    case 'sel': UI.sel = { kind: ds.kind, id: ds.kind === 'inc' ? Number(ds.id) : ds.id }; if (UI.page !== 'lage') { UI.page = 'lage'; showPage(); } if (ds.kind === 'gantry') { const g = gantryById(ds.id); if (g && MAP.mode === 'top') mapFocus(g.km); } break;
    case 'lagetab': UI.tab = ds.v; break;
    case 'sidetab': UI.sideTab = ds.v; break;
    case 'speed': { const v = Number(ds.v); if (v === 0) G.paused = !G.paused; else { G.speed = v; G.paused = false; } break; }
    case 'glimit': { const g = gantryById(ds.g); g.limit = Number(ds.v); g.ende = false; break; }
    case 'gende': {
      const g = gantryById(ds.g);
      g.limit = 0; g.warn = ''; g.closed = [false, false, false]; g.ende = true;
      addLog('info', `SB ${g.id}: Aufhebung (Ende sämtlicher Streckenverbote).`);
      break;
    }
    case 'gclose': { const g = gantryById(ds.g); const l = Number(ds.l); if (g.defect === l) break; g.closed[l] = !g.closed[l]; g.ende = false; const lanes = lanesAtGantry(g); if (g.closed.slice(0, lanes).every(Boolean)) addLog('warn', `SB ${g.id}: alle Fahrstreifen gesperrt, Vollsperrung!`); break; }
    case 'gwarn': { const g = gantryById(ds.g); g.warn = ds.v; g.ende = false; break; }
    case 'gpreset': {
      const g = gantryById(ds.g);
      const p = { stau: ['stau', 100], gefahr: ['gefahr', 100], unfall: ['unfall', 80], glaette: ['glaette', 80], glaette60: ['glaette', 60], nebel: ['nebel', 60], aus: ['', 0] }[ds.v];
      g.warn = p[0]; g.limit = p[1]; g.ende = false;
      if (ds.v === 'aus') { g.closed = [false, false, false]; if (g.fixed) { g.warn = 'baustelle'; g.limit = 80; } }
      break;
    }
    case 'gsall': {
      const inc = incById(Number(ds.inc));
      const m = measures(inc).find((x) => x.gs);
      const preset = inc.type === 'nebel' ? ['nebel', 60] : inc.type === 'falschfahrer' ? ['falsch', 0] : ['glaette', 80];
      for (const id of m.gs) { const g = gantryById(id); g.warn = preset[0]; if (preset[1]) g.limit = Math.min(g.limit || 999, preset[1]); }
      break;
    }
    case 'report': sendReport(incById(Number(ds.id))); break;
    case 'cancelrep': cancelReport(incById(Number(ds.id))); break;
    case 'dispatch': { const v = G.vehicles.find((x) => x.id === ds.v); const inc = incById(Number(ds.inc)); if (v && inc) dispatch(v, inc); break; }
    case 'home': { const v = G.vehicles.find((x) => x.id === ds.id); if (v) { sendHome(v); addLog('info', `${v.id} zurück zur Meisterei.`); } break; }
    case 'grit': { const v = G.vehicles.find((x) => x.id === ds.v); if (v) { if (v.task) releaseVehicle(v); startGritting(v, ds.r); } break; }
    case 'tunnel': { const d = Number(ds.d); G.tunnel.closed[d] = !G.tunnel.closed[d]; addLog(G.tunnel.closed[d] ? 'warn' : 'info', `Tunnel Haldenberg, Röhre ${NET.dirs[d].name} ${G.tunnel.closed[d] ? 'gesperrt' : 'freigegeben'}.`); if (G.tunnel.closed[d]) checkTunnelAch(d); break; }
    case 'vent': G.tunnel.vent = !G.tunnel.vent; addLog('info', `Tunnellüftung ${G.tunnel.vent ? 'eingeschaltet' : 'ausgeschaltet'}.`); break;
    case 'detour': { const st = G.detours[ds.u]; const d = Number(ds.d); st.active[d] = !st.active[d]; addLog('info', `Umleitung ${ds.u} ${NET.dirs[d].name} ${st.active[d] ? 'aktiviert' : 'aufgehoben'}.`); break; }
    case 'firecall': { const inc = incById(Number(ds.id)); if (inc) { inc.data.fireCalled = true; addLog('info', `Gefahrgutzug der Feuerwehr zu #${inc.id} alarmiert.`); } break; }
    case 'call': UI.callSel = Number(ds.id); { const c = callById(UI.callSel); if (c && c.state === 'ringing') c.state = 'open'; } UI.page = 'funk'; showPage(); break;
    case 'callsel': UI.callSel = Number(ds.id); { const c = callById(UI.callSel); if (c && c.state === 'ringing') c.state = 'open'; } break;
    case 'callask': callAsk(callById(Number(ds.id)), Number(ds.q)); break;
    case 'callcam': { const c = callById(Number(ds.id)); const cam = callCam(c); if (cam) { UI.camSel = cam.id; camAimAt(c.km, c.d); } break; }
    case 'calldecide': callDecide(callById(Number(ds.id)), ds.v); break;
    case 'callopt': { const c = callById(Number(ds.id)); if (c && c.options[Number(ds.i)]) execOption(c, c.options[Number(ds.i)]); break; }
    case 'funktab': UI.funkTab = ds.v; break;
    case 'cam': if (UI.camSel !== ds.id) { CAMV.flip = false; CAMV.pan = 0; CAMV.zoom = 1; } UI.camSel = ds.id; break;
    case 'camgo': if (UI.camSel !== ds.id) { CAMV.flip = false; CAMV.pan = 0; CAMV.zoom = 1; } UI.camSel = ds.id; if (ds.km != null) camAimAt(Number(ds.km), Number(ds.d)); UI.page = 'funk'; showPage(); break;
    case 'camreset': CAMV.pan = 0; CAMV.zoom = 1; break;
    case 'showday': showReportModal(G.history[Number(ds.i)]); break;
    case 'campan': CAMV.pan = clamp((CAMV.pan || 0) + Number(ds.v), -0.6, 0.6); break;
    case 'camzoom': CAMV.zoom = clamp((CAMV.zoom || 1) * Number(ds.v), 1, 6); break;
    case 'camdir': CAMV.flip = ds.v === '1'; break;
    case 'camsnap': { const c = allCameras().find((x) => x.id === UI.camSel); addLog('info', `Snapshot ${UI.camSel} gespeichert (${fmtTime(G.time)}).`); flash('Snapshot gespeichert'); break; }
    case 'camevent': { const c = allCameras().find((x) => x.id === UI.camSel); if (!c) break; const inc = G.incidents.find((i) => i.hidden && !i.ended && Math.abs(i.km - c.km) <= CAM_RANGE); if (inc) { revealIncident(inc, 'kamera'); addScore(8, 'Ereignis per Kamera entdeckt'); UI.sel = { kind: 'inc', id: inc.id }; const call = G.calls.find((x) => x.incId === inc.id && x.state !== 'done'); if (call) { call.state = 'done'; call.result = `Per Kamera als #${inc.id} angelegt.`; } } else flash('Nichts Neues im Bild'); break; }
    case 'layer': UI.layers[ds.v] = !UI.layers[ds.v]; break;
    case 'inspect': mapInspect(Number(ds.km)); if (UI.page !== 'lage') { UI.page = 'lage'; showPage(); } break;
    case 'mapzoom': mapZoom(Number(ds.v)); break;
    case 'mappan': mapFocus(MAP.center + Number(ds.v) * MAP.span * 0.5); break;
    case 'mapback': MAP.mode = 'geo'; break;
    case 'sball': setAllGantries(ds.v, ds.d != null ? Number(ds.d) : null); break;
    case 'major': majorHelp(ds.v); break;
    case 'crewswap': crewSwap(G.vehicles.find((x) => x.id === ds.v)); break;
    case 'workshop': { const v = G.vehicles.find((x) => x.id === ds.v); if (v) sendWorkshop(v); break; }
    case 'buy': buy(ds.v); break;
    case 'salt': orderSalt(); break;
    case 'tsf': tsfToggle(ds.id, ds.open === '1'); break;
    case 'tsfcheck': { const v = G.vehicles.find((x) => x.type === 'kontrolle' && !x.task && vehAvailable(x)); if (v) dispatchCheck(v, ds.id); else flash('Streckenkontrolle ist nicht frei'); break; }
    case 'ramp': G.ramps[ds.id].mode = ds.v; break;
    case 'rampgreen': { const r = G.ramps[ds.id]; r.green = clamp(r.green + Number(ds.v), 2, 10); if (r.mode === 'aus') r.mode = 'fest'; break; }
    case 'faultsk': { const f = G.faults.find((x) => x.id === Number(ds.id)); const v = G.vehicles.find((x) => x.type === 'kontrolle' && !x.task && vehAvailable(x)); if (!f) break; if (!v) { flash('Streckenkontrolle ist nicht frei'); break; } if (!canPay(FAULT_KINDS[f.kind].sk[1])) { flash('Budget reicht nicht'); break; } dispatchRepair(v, f); break; }
    case 'faultfirm': { const f = G.faults.find((x) => x.id === Number(ds.id)); if (f) firmRepair(f); break; }
    case 'tab2': UI[ds.k] = ds.v; break;
    case 'offerset': { UI.offerCfg[ds.id] = UI.offerCfg[ds.id] || { when: 'nacht', how: 'eins' }; UI.offerCfg[ds.id][ds.k] = ds.v; break; }
    case 'schedule': { const cfg = UI.offerCfg[ds.id] || { when: 'nacht', how: 'eins' }; schedule(ds.id, cfg.when, cfg.how); break; }
    case 'planjob': { const inc = incById(Number(ds.id)); if (inc) planJob(inc, ds.v); break; }
    case 'transport': transportAction(ds.id, ds.v); break;
    case 'closereport': $('report').classList.add('hidden'); G.reportPending = null; break;
    case 'showreport': UI.page = 'bilanz'; showPage(); $('report').classList.add('hidden'); G.reportPending = null; break;
    case 'howto': UI.howto[ds.v] = true; break;
    case 'save': saveGame(true); break;
    case 'help': $('help').classList.remove('hidden'); break;
    case 'closehelp': $('help').classList.add('hidden'); break;
    case 'sound': G.muted = !G.muted; break;
    case 'menu': saveGame(false); showStart(); break;
    case 'newgame': startNew(Number(ds.diff || 1)); break;
    case 'continue': continueGame(); break;
    case 'noop': break;
  }
  if (a.startsWith('cam') || a === 'callcam') { CAMV.lastMain = 0; CAMV.lastThumbs = 0; }
  if (a === 'noop') { const c = G.calls.find((x) => x.state === 'open' && x.options.some((o) => o.act === 'noop')); if (c) { c.state = 'done'; c.result = 'Verstanden'; } }
  refreshUI();
}

function showPage() {
  for (const p of ['lage', 'funk', 'technik', 'meisterei', 'planung', 'bilanz']) $('page-' + p).classList.toggle('hidden', UI.page !== p);
  UI.last = {};
  if (UI.page === 'lage') mapResize();
}

function refreshUI() {
  if (!G) return;
  updateTop();
  updateRail();
  if (UI.page === 'lage') { updateBanner(); updateEventList(); updateDetail(); updateSide(); updateMapUI(); }
  else renderPage(UI.page);
  if (G.reportPending != null && $('report').classList.contains('hidden') && !G.reportShown) { G.reportShown = true; showReportModal(G.history[G.reportPending]); }
  if (G.reportPending == null) G.reportShown = false;
}

// ---------- Ton ----------
let audioCtx = null;
function beep(n) {
  if (!G || G.muted || G._warmup || typeof window === 'undefined' || !window.AudioContext) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime;
    for (let i = 0; i < n; i++) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = i % 2 ? 660 : 880;
      g.gain.setValueAtTime(0.0001, t0 + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.1, t0 + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.18 + 0.16);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t0 + i * 0.18); o.stop(t0 + i * 0.18 + 0.17);
    }
  } catch (e) { /* kein Ton */ }
}
