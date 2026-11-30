'use strict';
// Unterseiten: Funk, Technik, Meisterei, Planung, Bilanz + Tagesbilanz-Fenster

const PAGE_INFO = {
  funk: ['Funk, Telefon &amp; Kameras', 'Alle Gespräche, Notrufsäulen und Kamerabilder an einem Ort'],
  technik: ['Technik', 'Seitenstreifen, Rampendosierung und Störungen der Anlagen'],
  meisterei: ['Autobahnmeisterei Birkenau', 'Fuhrpark, Personal, Salzlager und Einkauf'],
  planung: ['Planung', 'Baustellen, Wartung und Sondertransporte vorausplanen'],
  bilanz: ['Bilanz', 'Tagesbilanz, Verlauf und Erfolge'],
};
const HOWTO = {
  funk: ['Neue Anrufe blinken links und in der Seitenleiste bei „Funk“. Notrufsäulen klingeln mit eigenem Ton.', 'Stell Rückfragen oder schalte die Kamera auf, um die Lage zu prüfen. Manche Anrufe sind Fehlalarme.', 'Mit einem Klick wird daraus ein Ereignis mit Maßnahmenliste. Was die Kamera sieht, ist wirklich da, auch wenn es noch niemand gemeldet hat.', 'Funksprüche von Polizei und Meisterei haben Antwortknöpfe. Die Antwort schaltet direkt.'],
  technik: ['Seitenstreifen: erst Prüffahrt mit der Streckenkontrolle, dann freigeben. Bei Panne oder Schnee sofort schließen.', 'Rampendosierung im Berufsverkehr einschalten. Wird der Rückstau zu lang, die Grünzeit erhöhen.', 'Störungen tauchen zufällig auf, bei Frost häufiger. Reparieren kostet Geld und Personal.'],
  meisterei: ['Gute Arbeit bringt Budget. Damit kaufst du Fahrzeuge, Kameras, Salz und Reparaturen.', 'Die Leute werden müde und die Fahrzeuge verschleißen. Ein Fahrerwechsel oder die Werkstatt hält sie fit.', 'Ohne Salz kein Streuen. Rechtzeitig bestellen, die Lieferung dauert 6 Stunden.'],
  planung: ['Baustellen-Aufträge kommen von selbst. Nachts ist es teurer, aber es gibt kaum Stau.', 'Wartungsaufträge der Arbeitskolonne kannst du in die Nacht legen.', 'Sondertransporte bringen Geld. Während der Fahrt musst du Tunnel und Baustelle passend schalten und ein Sicherungsfahrzeug mitschicken.'],
};
function howtoBox(p) {
  if (UI.howto[p] || !HOWTO[p]) return '';
  return `<div class="card" style="border-color:#3a2f17"><div class="howto" style="position:static;width:auto;border:0;padding:0;background:transparent;box-shadow:none"><h4>So funktioniert's <button data-act="howto" data-v="${p}">✕</button></h4><ol>${HOWTO[p].map((t) => `<li>${t}</li>`).join('')}</ol></div></div>`;
}
function pageSkeleton(p, body) {
  const el = $('page-' + p);
  if (el.dataset.built === '1') return;
  el.dataset.built = '1';
  el.innerHTML = `<div class="ph"><h1>${PAGE_INFO[p][0]}</h1><span class="sub">${PAGE_INFO[p][1]}</span><span class="sp"></span><span id="${p}-right"></span></div><div class="tabs2" id="${p}-tabs"></div><div class="pscroll">${body}</div>`;
}
function renderPage(p) {
  if (!PAGE_INFO[p]) return;
  if (p === 'funk') pageFunk();
  else if (p === 'technik') pageTechnik();
  else if (p === 'meisterei') pageMeisterei();
  else if (p === 'planung') pagePlanung();
  else if (p === 'bilanz') pageBilanz();
}

// ================= Funk =================
function pageFunk() {
  pageSkeleton('funk', `<div class="grid" style="grid-template-columns:minmax(250px,.8fr) minmax(320px,1.15fr) minmax(420px,1.6fr);align-items:start">
    <div class="card" style="padding:8px"><div id="funk-list"></div></div>
    <div class="card"><div id="funk-detail"></div></div>
    <div class="card"><div id="cam-head"></div>
      <div class="camwrap" style="margin-top:8px"><svg id="camMain" viewBox="0 0 ${CAM_W} ${CAM_H}"></svg>
        <div class="ptz"><span></span><button data-act="noop" style="visibility:hidden"></button><span></span>
          <button data-act="campan" data-v="-0.08">◀</button><button data-act="camreset">●</button><button data-act="campan" data-v="0.08">▶</button></div>
        <div class="zbtn"><button data-act="camzoom" data-v="1.25">+</button><button data-act="camzoom" data-v="0.8">−</button></div>
      </div>
      <div id="cam-ctl" style="margin-top:10px"></div>
      <div class="thumbs" id="camThumbs" style="margin-top:10px"></div>
    </div>
  </div><div class="grid" style="padding-top:0" id="funk-howto"></div>`);
  const kinds = ['alle', 'sos', 'polizei', 'meisterei', 'abschlepp', 'feuerwehr', 'verkehr'];
  const open = (k) => G.calls.filter((c) => (k === 'alle' || c.kind === k) && (c.state === 'ringing' || c.state === 'open')).length;
  setHTML('funk-tabs', kinds.map((k) => { const n = open(k); return tabBtn((k === 'alle' ? 'Alle' : CALL_KINDS[k].label) + (n ? ' ' + n : ''), 'funktab', k, UI.funkTab === k); }).join(''));
  const list = G.calls.filter((c) => UI.funkTab === 'alle' || c.kind === UI.funkTab).slice(0, 40);
  let h = '';
  if (!list.length) h = '<div class="empty">Kein Funkverkehr.</div>';
  for (const c of list) {
    const K = CALL_KINDS[c.kind] || CALL_KINDS.polizei;
    const sel = UI.callSel === c.id;
    const bar = c.state === 'ringing' ? '#ef4444' : c.state === 'open' ? K.color : '#2c3340';
    const sub = c.kind === 'sos' ? `${NET.dirs[c.d].short} ${c.d === 0 ? '▸' : '◂'} ${fmtKm(c.km)}${c.state === 'ringing' ? ' · seit ' + fmtDur(G.time - c.t) : ''}` : esc(c.text.length > 70 ? c.text.slice(0, 68) + '…“' : c.text);
    h += `<div class="qi ${sel ? 'sel' : ''} ${c.state === 'ringing' ? 'new' : ''} ${c.state === 'done' || c.state === 'missed' || c.state === 'info' ? 'ended' : ''}" data-act="callsel" data-id="${c.id}" style="${c.state === 'info' ? 'opacity:.8' : ''}"><div class="sv" style="background:${bar}"></div>
      <div><div class="t">${c.kind === 'sos' ? '☏ ' : ''}${esc(c.from)}${c.state === 'ringing' ? '<span class="tag red">klingelt</span>' : c.state === 'open' ? '<span class="tag amber">offen</span>' : c.state === 'missed' ? '<span class="tag red">verpasst</span>' : ''}</div><div class="m">${sub}</div></div><div class="r">${fmtTime(c.t)}</div></div>`;
  }
  setHTML('funk-list', h);
  setHTML('funk-detail', funkDetail(callById(UI.callSel)));
  // Kamera-Kopf und Bedienung
  const cams = allCameras(), down = cams.filter((c) => !camWorking(c)).length;
  const cam = camCurrent();
  setHTML('cam-head', `<div class="row"><h3 style="margin:0">Kameras</h3><span class="sub">${cams.length} Kameras${down ? ` · <span class="bad">${down} gestört</span>` : ''}</span><span class="sp"></span><span class="tag">${cam ? esc(cam.id + ' · ' + cam.name) : ''}</span></div>`);
  if (cam) {
    const look = CAMV.flip ? 1 - cam.d : cam.d;
    const hidden = G.incidents.some((i) => i.hidden && !i.ended && Math.abs(i.km - cam.km) <= CAM_RANGE);
    setHTML('cam-ctl', `<div class="row">${[1, 0].map((dd) => `<button class="btn sm ${look === dd ? 'on' : ''}" data-act="camdir" data-v="${dd !== cam.d ? 1 : 0}">${dd === 1 ? '◀ Blick Südheim' : 'Blick Nordstadt ▶'}</button>`).join('')}${btn('Untersuchen', 'inspect', { km: cam.km }, 'sm')}<span class="sp"></span>${btn('Snapshot', 'camsnap', {}, 'sm')}${btn('Ereignis aus Bild anlegen', 'camevent', {}, 'sm' + (hidden ? ' pri' : ''))}</div><div class="sub" style="margin-top:6px">Fahrbahn im Bild: <b style="color:var(--text)">${esc(surfaceWord(clamp(cam.km + (look === 0 ? 0.1 : -0.1), 0.01, 39.99)).toLowerCase())}</b>${G.road[Math.floor(clamp(cam.km, 0, 39.9))].treatedUntil > G.time ? ` · gestreut bis ${fmtTime(G.road[Math.floor(clamp(cam.km, 0, 39.9))].treatedUntil)}` : ''}</div>`);
  }
  setHTML('funk-howto', howtoBox('funk'));
}
function funkDetail(c) {
  if (!c) {
    const ring = G.calls.find((x) => x.state === 'ringing') || G.calls.find((x) => x.state === 'open');
    return `<div class="empty" style="padding:40px 10px">${ring ? `Ein Anruf wartet.<div class="row" style="justify-content:center;margin-top:10px">${btn('☏ ' + esc(ring.from), 'callsel', { id: ring.id }, 'pri')}</div>` : 'Wähle links einen Anruf oder Funkspruch.'}</div>`;
  }
  const K = CALL_KINDS[c.kind] || CALL_KINDS.polizei;
  let h = `<div class="row" style="align-items:flex-start"><span class="av" style="background:${K.color};width:34px;height:34px;font-size:15px;border-radius:9px">${K.av}</span><div style="flex:1"><h3 style="font-size:16px">${esc(c.from)}</h3><div class="sub">${c.kind === 'sos' ? `${NET.road} ${NET.dirs[c.d].name} · ${fmtKm(c.km)} · ${esc(sectionText(c.d, c.km))}` : K.label} · ${fmtTime(c.t)}</div></div></div>`;
  if (c.kind === 'sos') {
    const cam = camFor(c.km);
    h += `<div class="row" style="margin:10px 0">${cam ? btn('📷 Kamera ' + cam.id + ' aufschalten', 'callcam', { id: c.id }, 'sm' + (c.camChecked ? '' : ' blue')) : '<span class="sub">Keine Kamera in der Nähe.</span>'}</div>`;
    h += `<div class="sect">Gespräch</div><div class="msg"><p><b>Anrufer:</b> ${esc(c.text)}</p>${c.qa.map((q) => `<p class="sub" style="margin:4px 0 0"><b>Du:</b> ${esc(q.ask)}</p><p style="margin:2px 0 4px"><b>Anrufer:</b> ${esc(q.ans)}</p>`).join('')}${c.camResult ? `<p class="sub" style="margin-top:6px">📷 ${esc(c.camResult)}</p>` : ''}</div>`;
    if (c.state === 'ringing' || c.state === 'open') {
      const Q = ['„Stehen Sie auf dem Fahrstreifen?“', '„Ist jemand verletzt?“', '„Gehen Sie hinter die Schutzplanke!“'];
      h += `<div class="sect">Rückfragen</div><div class="row">${Q.map((q, i) => c.qa.some((x) => x.q === i) ? '' : btn(esc(q), 'callask', { id: c.id, q: i }, 'sm')).join('')}</div>`;
      h += `<div class="sect">Ereignis anlegen</div><div class="row">${btn('Panne', 'calldecide', { id: c.id, v: 'panne' }, 'pri')}${btn('Unfall', 'calldecide', { id: c.id, v: 'unfall' })}${btn('Tier / Gegenstand', 'calldecide', { id: c.id, v: 'hindernis' })}${btn('Fehlalarm / aufgelegt', 'calldecide', { id: c.id, v: 'fehlalarm' })}</div>`;
      h += `<p class="sub" style="margin-top:14px">Tipp: Ein Fehlalarm, den du ernst nimmst, kostet nur ein paar Punkte. Ein übersehener Unfall meldet später die Polizei, und das kostet viel.</p>`;
    } else {
      h += `<div class="sect">Ergebnis</div><p>${esc(c.result || (c.state === 'missed' ? 'Nicht angenommen.' : ''))}</p>`;
      const inc = c.incId ? incById(c.incId) : null;
      if (inc && !inc.hidden) {
        h += `<div class="row">${btn('Ereignis #' + inc.id + ' öffnen', 'sel', { kind: 'inc', id: inc.id }, 'pri')}</div>`;
        const sf = !inc.ended && G.vehicles.find((v) => canHandle(v, inc) && !v.task && vehAvailable(v));
        if (sf && !vehiclesFor(inc).length) h += `<div class="sect">Vorschlag</div><div class="res dash"><span class="vid">${sf.id}</span><div class="x">${VEH_TYPES[sf.type].label}<small>frei · Anfahrt ~${etaMinutes(sf, inc)} min</small></div>${btn('Alarmieren', 'dispatch', { v: sf.id, inc: inc.id }, 'sm pri')}</div>`;
      }
    }
  } else {
    h += `<div class="msg" style="margin-top:12px"><p>${esc(c.text)}</p></div>`;
    if (c.twist && c.state === 'open') h += `<p class="warnTxt">Entscheidung nötig, Frist noch ${Math.max(0, Math.ceil((c.deadline - G.time) / MIN))} min. Ohne Antwort tritt die schlechteste Folge ein.</p>`;
    if (c.state === 'open' && c.options.length) h += `<div class="sect">Antwort</div><div class="row">${c.options.map((o, i) => btn(esc(o.label), 'callopt', { id: c.id, i }, i === 0 ? 'pri' : '')).join('')}</div>`;
    else if (c.result) h += `<div class="sect">Erledigt</div><p class="sub">${esc(c.result)}</p>`;
    if (c.incId) h += `<div class="row">${btn('Ereignis #' + c.incId + ' öffnen', 'sel', { kind: 'inc', id: c.incId }, 'sm')}</div>`;
  }
  return h;
}

// ================= Technik =================
function pageTechnik() {
  pageSkeleton('technik', `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(380px,1fr));align-items:start"><div class="card" id="tech-tsf"></div><div class="card" id="tech-ramp"></div><div class="card" id="tech-fault"></div></div><div class="grid" style="padding-top:0" id="tech-howto"></div>`);
  setHTML('technik-tabs', '');
  $('technik-tabs').style.display = 'none';
  // Seitenstreifen
  const nOpen = Object.values(G.tsf).filter((t) => t.open).length;
  let h = `<div class="row"><h3>Seitenstreifenfreigabe</h3><span class="sp"></span>${nOpen ? `<span class="tag green">${nOpen} aktiv</span>` : ''}</div><p class="sub">Bei dichtem Verkehr den Standstreifen als zusätzlichen Fahrstreifen freigeben (+85 % eines Fahrstreifens). Vorher muss die Streckenkontrolle ihn abfahren.</p>`;
  for (const sec of TSF_SECTIONS) {
    const s = tsfState(sec.id);
    const c = G.cells[sec.d][cellOf(sec.d, (sec.from + sec.to) / 2)];
    let state, action;
    if (s.st.open) { state = `<span class="ok">freigegeben</span> seit ${fmtTime(s.st.openSince)}${s.snow ? ' · <b class="bad">Schnee!</b>' : ''}${s.panne ? ' · <b class="bad">Panne auf dem Standstreifen!</b>' : ''}`; action = btn('Schließen', 'tsf', { id: sec.id, open: 0 }, 'sm' + (s.snow || s.panne ? ' red' : '')); }
    else if (s.checking) { state = `Prüffahrt läuft (${s.checking.id})`; action = '<span class="tag amber">prüft</span>'; }
    else if (s.snow) { state = '<span class="ice">Schnee auf dem Standstreifen</span>'; action = '<span class="tag">erst räumen/streuen</span>'; }
    else if (s.panne) { state = '<span class="bad">Pannenfahrzeug auf dem Standstreifen</span>'; action = '<span class="tag red">gesperrt</span>'; }
    else if (s.checked) { state = `geprüft ${fmtTime(s.st.checkedAt)}, gültig bis ${fmtTime(s.st.checkedAt + TSF_CHECK_VALID)}`; action = btn('Freigeben', 'tsf', { id: sec.id, open: 1 }, 'sm pri'); }
    else { state = s.st.checkedAt ? `zuletzt geprüft ${fmtTime(s.st.checkedAt)} (veraltet)` : 'nicht geprüft'; action = btn('Prüffahrt SK', 'tsfcheck', { id: sec.id }, 'sm' + (c.v < 70 ? ' pri' : '')); }
    h += `<div class="res"><div class="x"><b>${sec.id} · ${esc(sec.name)}</b><small>${NET.dirs[sec.d].name} · km ${Math.min(sec.from, sec.to)}–${Math.max(sec.from, sec.to)} · ${Math.round(c.v)} km/h · ${state}</small></div>${action}</div>`;
  }
  h += `<p class="sub">Achtung: Steht ein Pannenfahrzeug auf einem freigegebenen Standstreifen, kracht es schnell.</p>`;
  setHTML('tech-tsf', h);
  // Rampendosierung
  h = `<div class="row"><h3>Rampendosierung</h3><span class="sp"></span><span class="sub">Ampeln an den Auffahrten</span></div><p class="sub">Lässt Autos nur einzeln auf die Autobahn, damit der Hauptstrom nicht zusammenbricht. Zu lange Rotphasen stauen die Auffahrt bis in den Ort zurück.</p>`;
  h += `<table class="t"><tr><th>Auffahrt</th><th>Modus</th><th>Grünzeit</th><th>Rückstau</th></tr>`;
  for (const r of RAMP_METERS) {
    const st = G.ramps[r.id], q = Math.round(G.rampQ[r.d][r.km] || 0);
    const broken = G.faults.some((f) => !f.fixed && f.kind === 'ramp' && f.ref === r.id);
    const modes = ['aus', 'auto', 'fest'].map((m) => `<button class="pill2 ${st.mode === m ? 'on' : ''}" data-act="ramp" data-id="${r.id}" data-v="${m}" style="padding:2px 8px">${m === 'aus' ? 'Aus' : m === 'auto' ? 'Auto' : 'Fest'}</button>`).join(' ');
    const green = st.mode === 'aus' ? '–' : `<span class="row" style="gap:4px;flex-wrap:nowrap">${st.mode === 'fest' ? btn('−', 'rampgreen', { id: r.id, v: -1 }, 'sm') : ''}${meterBar(st.green / 10, '#f5a524', 50)}<span class="mono">${Math.round(st.green)} s</span>${st.mode === 'fest' ? btn('+', 'rampgreen', { id: r.id, v: 1 }, 'sm') : ''}</span>`;
    h += `<tr><td>${esc(junctionName(r.km))} ${NET.dirs[r.d].arrow}</td><td>${broken ? '<span class="tag red">ausgefallen</span>' : modes}</td><td>${green}</td><td class="mono ${q > 60 ? 'bad' : q > 30 ? 'mid' : ''}">${q} Fz${q > 60 ? ' ⚠' : ''}</td></tr>`;
  }
  h += `</table><p class="sub">„Auto“ regelt nach dem Verkehr auf der Autobahn. „Fest“ nutzt deine Grünzeit. Am Autobahnkreuz gibt es keine Dosierung.</p>`;
  setHTML('tech-ramp', h);
  // Störungen
  const faults = G.faults.slice().sort((a, b) => (a.fixed - b.fixed) || ({ HOCH: 0, MITTEL: 1, NIEDRIG: 2 }[a.prio] - { HOCH: 0, MITTEL: 1, NIEDRIG: 2 }[b.prio]));
  const nf = faults.filter((f) => !f.fixed).length;
  h = `<div class="row"><h3>Störungen</h3><span class="sp"></span>${nf ? `<span class="tag red">${nf} offen</span>` : '<span class="tag green">alles in Ordnung</span>'}</div>`;
  if (!faults.length) h += '<div class="empty">Keine Störungen. Bei Frost kommen sie häufiger.</div>';
  for (const f of faults) {
    const K = FAULT_KINDS[f.kind];
    const pc = f.prio === 'HOCH' ? 'red' : f.prio === 'MITTEL' ? 'amber' : '';
    let act = '';
    if (f.fixed) act = '<span class="tag green">behoben</span>';
    else if (f.firmAt) act = `<span class="tag blue">Fachfirma bis ${fmtTime(f.firmAt)}</span>`;
    else if (f.assigned) act = `<span class="tag amber">${esc(f.assigned)} unterwegs</span>`;
    else {
      if (K.sk) act += btn(`SK · ${K.sk[0]} min · ${fmtEur(K.sk[1])}`, 'faultsk', { id: f.id }, 'sm pri');
      act += btn(`Fachfirma · ${K.firm[0]} h · ${fmtEur(K.firm[1])}`, 'faultfirm', { id: f.id }, 'sm');
    }
    h += `<div class="res col2" style="margin-bottom:8px;${f.fixed ? 'opacity:.55' : ''}"><div class="row" style="width:100%;flex-wrap:nowrap"><span class="tag ${pc} mono">${f.prio}</span><div class="x"><b>${esc(f.label)}</b><small>${esc(f.effect)} · seit ${fmtTime(f.since)}</small></div></div><div class="row">${act}</div></div>`;
  }
  setHTML('tech-fault', h);
  setHTML('tech-howto', howtoBox('technik'));
}

// ================= Meisterei =================
function pageMeisterei() {
  pageSkeleton('meisterei', `<div class="grid" style="grid-template-columns:minmax(560px,1.7fr) minmax(320px,1fr);align-items:start"><div style="display:grid;gap:14px"><div class="card" id="dep-fleet"></div><div class="card" id="dep-shop"></div></div><div style="display:grid;gap:14px"><div class="card" id="dep-salt"></div><div class="card" id="dep-maint"></div><div id="dep-howto"></div></div></div>`);
  $('meisterei-tabs').style.display = 'none';
  const swapsLeft = G.crewSwaps.max - G.crewSwaps.used;
  let h = `<div class="row"><h3>Fuhrpark &amp; Besatzung</h3><span class="sp"></span><span class="sub">${G.vehicles.length} Fahrzeuge · Springer heute: ${swapsLeft} von ${G.crewSwaps.max}</span></div>`;
  h += `<table class="t"><tr><th></th><th>Fahrzeug</th><th>Status</th><th>Zustand</th><th>Besatzung</th><th>Ausgeruht</th><th></th></tr>`;
  const col = (x) => x > 60 ? '#22c55e' : x > 30 ? '#f5a524' : '#ef4444';
  for (const v of G.vehicles) {
    const st = v.brokenUntil > G.time || v.status === 'werkstatt' ? '#ef4444' : v.status === 'depot' ? '#22c55e' : v.status === 'streuen' ? '#3b82f6' : '#f5a524';
    let act = '';
    if (v.rest < 70 && !v.loan) act += v.swapPending ? '<span class="tag amber">Wechsel geplant</span>' : btn('Fahrerwechsel', 'crewswap', { v: v.id }, 'sm' + (v.rest < 25 ? ' pri' : ''));
    if (v.cond < 70 && v.status === 'depot' && !v.loan) act += btn('Werkstatt 3 h', 'workshop', { v: v.id }, 'sm' + (v.cond < 30 ? ' pri' : ''));
    h += `<tr class="${UI.sel && UI.sel.kind === 'veh' && UI.sel.id === v.id ? 'sel' : ''}"><td><span class="vid" style="${v.loan ? 'background:#64748b;color:#fff' : ''}">${v.id}</span></td><td><b>${VEH_TYPES[v.type].label}</b>${v.type === 'streuer' ? `<div class="sub">Salz ${(v.salt || 0).toFixed(1).replace('.', ',')} t</div>` : ''}</td><td><span class="dot" style="background:${st}"></span>${esc(vehStatusText(v))}</td><td>${meterBar(v.cond / 100, col(v.cond), 70)}<small class="mono faint">${Math.round(v.cond)} %</small></td><td>${esc(v.crew)}</td><td>${meterBar(v.rest / 100, col(v.rest), 70)}<small class="mono faint">${Math.round(v.rest)} %</small></td><td><div class="row" style="justify-content:flex-end">${act}${btn('Öffnen', 'sel', { kind: 'veh', id: v.id }, 'sm')}</div></td></tr>`;
  }
  h += '</table>';
  const tired = G.vehicles.filter((v) => v.rest < 25);
  if (tired.length) h += `<p class="sub" style="margin-top:8px"><span class="tag red">${tired.map((v) => v.id).join(', ')} braucht Pause</span> Müde Besatzungen fahren langsamer. In der Meisterei erholen sie sich, ein Fahrerwechsel geht sofort.</p>`;
  setHTML('dep-fleet', h);
  // Einkauf
  h = `<div class="row"><h3>Einkauf</h3><span class="sp"></span><span class="sub">Budget: <b class="mono" style="color:var(--text)">${fmtEur(G.budget)}</b> · +${fmtEur(DAILY_BUDGET)} pro Spieltag, dazu Punkte × 12 €</span></div><div class="grid" style="padding:10px 0 0;grid-template-columns:repeat(auto-fill,minmax(180px,1fr))">`;
  for (const it of SHOP) {
    const have = G.upgrades[it.id];
    h += `<div class="res col2" style="${have ? 'opacity:.6' : ''}"><b>${esc(it.label)}</b><small class="sub" style="margin:4px 0 10px">${esc(it.sub)}</small>${have ? '<span class="tag green">gekauft</span>' : btn(fmtEur(it.price), 'buy', { v: it.id }, 'sm' + (G.budget >= it.price ? ' pri' : ' dis'))}</div>`;
  }
  setHTML('dep-shop', h + '</div>');
  // Salz
  const pct = G.salt.t / G.salt.cap;
  const ordered = G.salt.orders.reduce((a, o) => a + o.t, 0);
  const rounds = Math.floor(G.salt.t / 9);
  h = `<h3>Salzlager</h3><div class="sub">Silo Birkenau · reicht für etwa ${rounds} volle Streu-Umläufe</div><div class="row" style="margin-top:12px;align-items:stretch;flex-wrap:nowrap"><div style="width:70px;height:130px;border:2px solid var(--line2);border-radius:8px;position:relative;overflow:hidden;flex:none"><div style="position:absolute;left:0;right:0;bottom:0;height:${Math.round(pct * 100)}%;background:linear-gradient(#e9eef4,#9fb0c4)"></div></div><div style="flex:1"><div class="big" style="color:${pct < 0.2 ? '#ff8a80' : ''}">${Math.round(pct * 100)} %</div><div class="sub">${Math.round(G.salt.t)} von ${G.salt.cap} t</div><div class="kv"><span>Verbrauch heute</span><b>${Math.round(G.today.salt)} t</b></div><div class="kv"><span>Lieferung</span><b>${G.salt.orders.length ? G.salt.orders.map((o) => `${o.t} t um ${fmtTime(o.at)}`).join(', ') : 'keine bestellt'}</b></div></div></div>`;
  const room = G.salt.t + ordered + SALT_ORDER.t <= G.salt.cap + 1;
  h += `<div class="row" style="margin-top:10px">${btn(`${SALT_ORDER.t} t bestellen · ${fmtEur(SALT_ORDER.price)}`, 'salt', {}, 'sm' + (room ? ' pri' : ' dis'))}<span class="sub">${room ? `Lieferung in ~${SALT_ORDER.hours} h` : 'Silo hat keinen Platz'}</span></div>`;
  setHTML('dep-salt', h);
  // Wartung
  h = `<h3>Wartung der Fahrzeuge</h3>`;
  const worn = G.vehicles.filter((v) => !v.loan).sort((a, b) => a.cond - b.cond);
  for (const v of worn.slice(0, 4)) h += `<div class="kv"><span>${v.id} · ${VEH_TYPES[v.type].label}</span><b class="${v.cond < 30 ? 'bad' : v.cond < 60 ? 'mid' : ''}">${Math.round(v.cond)} %</b></div>`;
  h += `<p class="sub">Unter 30 % drohen Pannen auf der Strecke. Die Werkstatt kostet ${fmtEur(1200)} und dauert 3 Stunden.</p>`;
  setHTML('dep-maint', h);
  setHTML('dep-howto', howtoBox('meisterei'));
}

// ================= Planung =================
function transportChecks(t) {
  const sh = new Date(t.start).getHours();
  const ahead1 = (km) => t.d === 0 ? km : 40 - km;
  const pos = t.status === 'unterwegs' ? ahead1(t.km) : -1;
  const tunStart = ahead1(t.d === 0 ? NET.tunnel.from : NET.tunnel.to), wStart = ahead1(t.d === 0 ? NET.works.from : NET.works.to);
  const sf = t.sf ? G.vehicles.find((v) => v.id === t.sf) : null;
  const items = [
    { ok: sh >= 22 || sh < 5, label: 'Zeitfenster 22–05 Uhr', tag: `${fmtDate(t.start).slice(0, 9)} ${fmtTime(t.start)}` },
    { ok: !!sf && (t.status !== 'unterwegs' || sf.status === 'einsatz'), label: 'Polizeibegleitung + Sicherungsfahrzeug hinten', tag: sf ? `${sf.id} ${sf.status === 'einsatz' ? 'dran' : 'unterwegs'}` : 'fehlt', btnSf: !sf && t.status !== 'fertig' },
    { ok: pos > tunStart + 3.2, cur: pos > tunStart - 0.4 && pos <= tunStart + 3.2, label: `Tunnel Haldenberg zu schmal: Röhre ${NET.dirs[1 - t.d].name} sperren, Durchfahrt im Gegenverkehr`, tag: G.tunnel.closed[1 - t.d] ? 'Röhre gesperrt' : '' },
    { ok: pos > wStart + 3.2, cur: pos > wStart - 0.4 && pos <= wStart + 3.2, label: 'Baustelle Feldkirch: beide Fahrstreifen sperren, solange er drin ist', tag: '' },
  ];
  let h = `<div class="sect">Auflagen (musst du beim Durchfahren erfüllen)</div>`;
  for (const it of items) h += `<div class="ck ${it.ok ? 'okk' : ''}"><span class="bx ${it.ok ? 'ok' : 'no'}">✓</span><span class="l">${esc(it.label)}${it.cur ? ' <b class="mid">· jetzt!</b>' : ''}</span>${it.tag ? `<span class="tag">${esc(it.tag)}</span>` : ''}${it.btnSf ? btn('SF schicken', 'transport', { id: t.id, v: 'sf' }, 'sm pri') : ''}</div>`;
  if (t.blocked) h += `<div class="warnTxt" style="margin-top:8px">⚠ ${esc(t.id)} wartet: ${esc(t.blocked)}</div>`;
  if (t.viol && t.viol.length) h += `<div class="sub bad" style="margin-top:6px">Probleme: ${t.viol.map(esc).join(', ')}</div>`;
  return h;
}
function pagePlanung() {
  pageSkeleton('planung', `<div class="grid"><div class="card" id="plan-gantt"></div></div><div class="grid" style="padding-top:0;grid-template-columns:repeat(auto-fit,minmax(440px,1fr));align-items:start"><div style="display:grid;gap:14px"><div id="plan-offers"></div><div class="card" id="plan-jobs"></div></div><div style="display:grid;gap:14px"><div id="plan-st"></div><div id="plan-howto"></div></div></div>`);
  $('planung-tabs').style.display = 'none';
  setHTML('plan-gantt', planGantt());
  // Angebote
  let h = '';
  if (!G.offers.length) h = `<div class="card"><h3>Neue Baustelle planen</h3><div class="empty">Zurzeit keine Baustellen-Aufträge. Neue kommen alle paar Stunden.</div></div>`;
  for (const o of G.offers) {
    const cfg = UI.offerCfg[o.id] || (UI.offerCfg[o.id] = { when: 'nacht', how: 'eins' });
    const q = projectQuote(o, cfg.when, cfg.how);
    const lo = Math.min(o.from, o.to), hi = Math.max(o.from, o.to);
    h += `<div class="card"><h3>${esc(o.label)} km ${lo}–${hi}</h3><div class="sub">${NET.dirs[o.d].name} · Fahrbahnzustand dort ${Math.round(G.roadCond.slice(lo, hi).reduce((a, b) => a + b, 0) / (hi - lo))} % · Grundaufwand ${o.hours} h</div>`;
    h += `<div class="sect">Wann?</div><div class="row">${[['tag', 'Tagsüber'], ['nacht', 'Nachts'], ['wochenende', 'Wochenende']].map(([k, l]) => pill(`${l} · ${fmtEur(projectQuote(o, k, cfg.how).cost)}`, 'offerset', { id: o.id, k: 'when', v: k }, cfg.when === k)).join('')}</div>`;
    h += `<div class="sect">Wie?</div><div class="row">${[['eins', '1 Fahrstreifen gesperrt'], ['zwei', '2 Fahrstreifen'], ['voll', 'Vollsperrung + Umleitung']].map(([k, l]) => pill(`${l} (${projectQuote(o, cfg.when, k).hours} h)`, 'offerset', { id: o.id, k: 'how', v: k }, cfg.how === k)).join('')}</div>`;
    h += `<div class="kv" style="margin-top:8px"><span>Start</span><b>${fmtDate(q.start)} ${fmtTime(q.start)}</b></div><div class="kv"><span>Erwartete Verlustzeit</span><b class="${q.loss > 300 ? 'bad' : q.loss > 80 ? 'mid' : ''}">~${q.loss} Fz-h</b></div><div class="kv"><span>Zustand Fahrbahn danach</span><b class="ok">+35 %</b></div>`;
    h += `<div class="row" style="margin-top:10px">${btn(`Einplanen · ${fmtEur(q.cost)}`, 'schedule', { id: o.id }, 'pri' + (G.budget >= q.cost ? '' : ' dis'))}</div></div>`;
  }
  setHTML('plan-offers', h);
  // Wartungsaufträge
  const jobs = activeIncidents().filter((i) => i.type === 'wartung');
  h = `<div class="row"><h3>Wartungsaufträge der Arbeitskolonne</h3><span class="sp"></span><span class="tag">${jobs.length}</span></div>`;
  if (!jobs.length) h += '<div class="empty">Keine offenen Aufträge.</div>';
  for (const i of jobs) h += `<div class="res"><div class="x"><b>#${i.id} ${esc(i.data.label)}</b><small>${esc(incLocation(i))} · ${i.phase === 'offen' ? (i.data.plannedAt ? `eingeplant ${fmtDate(i.data.plannedAt).slice(0, 9)} ${fmtTime(i.data.plannedAt)}` : 'offen seit ' + fmtDur(G.time - i.since)) : esc(i.phase)}</small></div>${i.phase === 'offen' ? btn('Nachts', 'planjob', { id: i.id, v: 'nacht' }, 'sm' + (i.data.plannedAt ? '' : ' pri')) + btn('Tagsüber', 'planjob', { id: i.id, v: 'tag' }, 'sm') : ''}${btn('Öffnen', 'sel', { kind: 'inc', id: i.id }, 'sm')}</div>`;
  setHTML('plan-jobs', h);
  // Sondertransporte
  h = '';
  const ts = G.transports.filter((t) => t.status !== 'fertig' || G.time - t.doneAt < 2 * HOUR);
  if (!ts.length) h = `<div class="card"><h3>Sondertransporte</h3><div class="empty">Kein Antrag. Die Genehmigungsbehörde meldet sich über Funk.</div></div>`;
  for (const t of ts) {
    const tag = { antrag: '<span class="tag red">Antrag</span>', geplant: '<span class="tag blue">genehmigt</span>', unterwegs: '<span class="tag amber">unterwegs</span>', fertig: '<span class="tag green">durch</span>' }[t.status];
    h += `<div class="card"><div class="row"><h3>Sondertransport ${t.id}</h3>${tag}<span class="sp"></span><span class="sub">${esc(t.cargo)}</span></div>`;
    h += `<div class="grid" style="padding:10px 0;grid-template-columns:repeat(4,1fr)">${[['Gewicht', t.weight + ' t'], ['Länge', t.len + ' m'], ['Breite', String(t.width).replace('.', ',') + ' m'], ['Tempo', t.speed + ' km/h']].map(([a, b]) => `<div><div class="sub">${a}</div><div class="big" style="font-size:20px">${b}</div></div>`).join('')}</div>`;
    h += `<div class="sub">${NET.dirs[t.d].name} · km ${t.d === 0 ? '0 → 40' : '40 → 0'} · ${t.status === 'unterwegs' ? 'jetzt bei ' + fmtKm(t.km) : 'Start ' + fmtDate(t.start) + ' ' + fmtTime(t.start)}</div>`;
    if (t.status !== 'fertig') h += transportChecks(t);
    h += '<div class="row" style="margin-top:10px">';
    if (t.status === 'antrag') h += btn(`Genehmigen · +${fmtEur(t.fee)}`, 'transport', { id: t.id, v: 'ok' }, 'pri') + btn('Anderen Termin (+1 Tag)', 'transport', { id: t.id, v: 'later' }) + btn('Ablehnen', 'transport', { id: t.id, v: 'no' }, 'red');
    if (t.status === 'geplant') h += btn('Termin verschieben', 'transport', { id: t.id, v: 'later' }, 'sm');
    if (t.status === 'unterwegs') h += btn('Untersuchen', 'inspect', { km: t.km }, 'sm pri') + btn('Kamera', 'camgo', { id: (camFor(t.km) || allCameras()[0]).id, km: t.km, d: t.d }, 'sm') + (G.tunnel.closed[1 - t.d] ? btn(`Röhre ${NET.dirs[1 - t.d].short} freigeben`, 'tunnel', { d: 1 - t.d }, 'sm') : btn(`Röhre ${NET.dirs[1 - t.d].short} sperren`, 'tunnel', { d: 1 - t.d }, 'sm'));
    h += '</div></div>';
  }
  setHTML('plan-st', h);
  setHTML('plan-howto', howtoBox('planung'));
}
function planGantt() {
  const d0 = new Date(G.time); d0.setHours(0, 0, 0, 0);
  const T0 = d0.getTime(), SPAN = 72 * HOUR;
  const pc = (t) => clamp((t - T0) / SPAN * 100, 0, 100);
  let h = `<div class="row"><h3>Zeitplan · nächste 3 Tage</h3><span class="sp"></span><span class="sub">Farbe oben = erwarteter Verkehr</span></div>`;
  const row = (label, inner) => `<div style="display:grid;grid-template-columns:150px 1fr;align-items:center;min-height:34px;border-bottom:1px solid var(--line)"><div class="sub">${label}</div><div style="position:relative;height:30px">${inner}</div></div>`;
  // Verkehrsprognose
  let prog = '';
  for (let i = 0; i < 72; i++) {
    const t = T0 + i * HOUR, dd = new Date(t), wd = dd.getDay();
    const p = ((wd === 0 || wd === 6) ? PROFILE_WE : PROFILE_WD)[dd.getHours()];
    const col = p > 0.85 ? '#7a2226' : p > 0.6 ? '#6b5418' : p > 0.35 ? '#2a3a2a' : '#1a231c';
    prog += `<div title="${WD_NAMES[wd]} ${dd.getHours()} Uhr" style="position:absolute;left:${(i / 72 * 100).toFixed(2)}%;width:${(100 / 72).toFixed(2)}%;top:4px;height:16px;background:${col};border-right:1px solid #0c0e12"></div>`;
  }
  let days = '';
  for (let i = 0; i < 3; i++) { const t = T0 + i * 24 * HOUR; days += `<div class="mono faint" style="position:absolute;left:${(i / 3 * 100).toFixed(2)}%;top:-2px;font-size:10.5px">${fmtDate(t).slice(0, 9)}</div>`; for (const hh of [6, 12, 18]) days += `<div class="mono faint" style="position:absolute;left:${((i * 24 + hh) / 72 * 100).toFixed(2)}%;top:-2px;font-size:9.5px">${String(hh).padStart(2, '0')}</div>`; }
  const nowL = pc(G.time);
  const nowLine = `<div style="position:absolute;left:${nowL}%;top:-4px;bottom:-4px;width:2px;background:var(--accent)"></div>`;
  h += row('', days) + row('Verkehrsprognose', prog + nowLine);
  const bar = (t0, t1, label, col, act) => { if (t1 < T0 || t0 > T0 + SPAN) return ''; const l = pc(t0), r = pc(Math.max(t1, t0 + 25 * MIN)); return `<div ${act || ''} title="${esc(label)}" style="position:absolute;left:${l}%;width:${Math.max(4, r - l)}%;top:5px;height:20px;background:${col};border-radius:4px;color:#fff;font-size:10.5px;padding:2px 6px;white-space:nowrap;overflow:hidden;cursor:pointer">${esc(label)}</div>`; };
  // AK1
  let ak = '';
  for (const i of activeIncidents().filter((x) => x.type === 'wartung')) {
    if (i.data.plannedAt) ak += bar(i.data.plannedAt, i.data.plannedAt + i.work, `${i.data.label} km ${Math.round(i.km)}`, '#2563eb', `data-act="sel" data-kind="inc" data-id="${i.id}"`);
    else if (i.phase !== 'offen') ak += bar(i.since, G.time + i.work, `${i.data.label} läuft`, '#1d4ed8', `data-act="sel" data-kind="inc" data-id="${i.id}"`);
  }
  // Baustellen
  let bs = '';
  for (const p of G.planned) if (!p.started) bs += bar(p.start, p.start + p.hours * HOUR, `${p.label} km ${Math.min(p.from, p.to)}–${Math.max(p.from, p.to)}`, p.night ? '#7c3aed' : '#9333ea');
  for (const i of activeIncidents().filter((x) => x.type === 'baustelle')) bs += bar(i.since, i.since + (i.data.hours || 4) * HOUR, `${i.data.label || 'Baustelle'} läuft`, '#6d28d9', `data-act="sel" data-kind="inc" data-id="${i.id}"`);
  // Fachfirma
  let ff = '';
  for (const f of G.faults) if (!f.fixed && f.firmAt) ff += bar(G.time, f.firmAt, f.label, '#b45309');
  // Sondertransporte
  let st = '';
  for (const t of G.transports) if (t.status !== 'fertig') st += bar(t.start, t.start + 1.2 * HOUR, `${t.id} · ${t.weight} t`, t.status === 'antrag' ? '#991b1b' : '#dc2626');
  h += row('AK1 · Arbeitskolonne', ak + nowLine) + row('Fachfirma', ff + nowLine) + row('Baustellen', bs + nowLine) + row('Sondertransport', st + nowLine);
  const bad = G.planned.filter((p) => !p.started && !p.night && new Date(p.start).getDay() % 6 !== 0);
  if (bad.length) h += `<div class="sub warnTxt" style="margin-top:8px">⚠ ${bad.map((p) => esc(p.label)).join(', ')} liegt im Tagesverkehr. Rechne mit Stau.</div>`;
  return h;
}

// ================= Bilanz =================
function pageBilanz() {
  pageSkeleton('bilanz', `<div class="grid" style="grid-template-columns:minmax(520px,1.4fr) minmax(360px,1fr);align-items:start"><div style="display:grid;gap:14px"><div class="card" id="bil-today"></div><div class="card" id="bil-hourly"></div><div class="card" id="bil-week"></div><div class="card" id="bil-hist"></div></div><div class="card" id="bil-ach"></div></div>`);
  $('bilanz-tabs').style.display = 'none';
  const T = G.today;
  const rec = { pts: Math.round(T.pts), lost: Math.round(T.lost), follow: T.follow };
  const grade = gradeOf(rec);
  const sec = T.sec.length ? Math.round(T.sec.reduce((a, b) => a + b, 0) / T.sec.length) : null;
  const prev = G.history.length ? G.history[G.history.length - 1] : null;
  const big = (l, v, sub) => `<div><div class="sub">${l}</div><div class="big">${v}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
  setHTML('bil-today', `<div class="row"><h3>Tagesbilanz ${fmtDate(T.t)}</h3><span class="sp"></span><span class="sub">läuft bis Mitternacht, danach geht es einfach weiter</span></div><div class="row" style="margin-top:12px;gap:28px;align-items:center"><div style="width:96px;height:96px;border-radius:14px;background:#2a210d;border:1px solid #6b4e12;display:grid;place-items:center;font-size:40px;font-weight:800;color:var(--accent)">${grade}</div>${big('Punkte', (rec.pts >= 0 ? '+' : '') + nfmt(rec.pts))}${big('Verlustzeit', nfmt(rec.lost) + ' <small style="font-size:12px">Fz-h</small>', prev ? `<span class="${rec.lost <= prev.lost ? 'ok' : 'bad'}">gestern ${nfmt(prev.lost)}</span>` : '')}${big('Unfälle / Folge', `${T.acc} / ${T.follow}`)}${big('Ø Absicherung', sec != null ? sec + ' min' : '–')}</div>`);
  // Stundenverlauf
  const mx = Math.max(1, ...T.hourly);
  const curH = new Date(G.time).getHours();
  let bars = '';
  T.hourly.forEach((v, i) => { const f = v / mx; const col = f > 0.66 ? '#ef4444' : f > 0.33 ? '#f5a524' : '#3b82f6'; bars += `<div title="${i} Uhr: ${Math.round(v)} Fz-h" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px"><div style="width:70%;height:${Math.max(2, f * 120)}px;background:${i > curH ? '#232a36' : col};border-radius:2px"></div><span class="mono faint" style="font-size:9px">${i % 3 === 0 ? String(i).padStart(2, '0') : ''}</span></div>`; });
  setHTML('bil-hourly', `<div class="row"><h3>Verlustzeit nach Uhrzeit</h3><span class="sp"></span><span class="sub">heute, in Fahrzeugstunden</span></div><div style="display:flex;gap:2px;height:150px;align-items:flex-end;margin-top:10px">${bars}</div>`);
  // Woche
  const last = G.history.slice(-6);
  const vals = last.map((r) => ({ l: fmtDate(r.t).slice(0, 2), v: r.pts, g: r.grade })).concat([{ l: 'heute', v: rec.pts, g: grade, now: true }]);
  const mv = Math.max(1, ...vals.map((x) => Math.abs(x.v)));
  setHTML('bil-week', `<h3>Letzte Tage · Punkte</h3><div style="display:flex;gap:10px;height:130px;align-items:flex-end;margin-top:10px">${vals.map((x) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;height:100%"><span class="mono" style="font-size:11px">${nfmt(x.v)}</span><div style="width:100%;height:${Math.max(3, Math.max(0, x.v) / mv * 90)}px;background:${x.now ? '#22c55e' : '#2c3340'};border-radius:4px"></div><span class="sub">${x.l} · ${x.g}</span></div>`).join('')}</div>`);
  // Verlauf-Tabelle + Gesamt
  let h = `<h3>Gesamt</h3><div class="grid" style="padding:10px 0;grid-template-columns:repeat(4,1fr)">${big('Punkte gesamt', nfmt(G.stats.score))}${big('Spieltage', G.stats.days)}${big('Meldungen', G.stats.reports)}${big('Salz gestreut', Math.round(G.stats.saltUsed) + ' t')}</div>`;
  if (G.history.length) h += `<table class="t"><tr><th>Tag</th><th>Note</th><th>Punkte</th><th>Verlustzeit</th><th>Unfälle</th><th></th></tr>${G.history.slice(-10).reverse().map((r, i) => `<tr><td>${fmtDate(r.t)}</td><td><b>${r.grade}</b></td><td class="mono">${nfmt(r.pts)}</td><td class="mono">${nfmt(r.lost)} Fz-h</td><td class="mono">${r.acc} / ${r.follow}</td><td>${btn('Bericht', 'showday', { i: G.history.length - 1 - i }, 'sm')}</td></tr>`).join('')}</table>`;
  setHTML('bil-hist', h);
  // Erfolge
  const n = ACHIEVEMENTS.filter((a) => G.ach[a.id]).length;
  h = `<div class="row"><h3>Erfolge</h3><span class="sp"></span><span class="sub">${n} von ${ACHIEVEMENTS.length} freigeschaltet</span></div>`;
  const sorted = ACHIEVEMENTS.slice().sort((a, b) => (!!G.ach[b.id] - !!G.ach[a.id]));
  for (const a of sorted) {
    const got = G.ach[a.id];
    const prog = a.goal ? clamp(achValue(a) / a.goal, 0, 1) : 0;
    h += `<div class="res" style="${got ? '' : 'opacity:.75'}"><span style="width:36px;height:36px;border-radius:9px;display:grid;place-items:center;background:${got ? '#2a210d' : '#1a1f28'};font-size:17px;flex:none;${got ? '' : 'filter:grayscale(1)'}">${a.icon}</span><div class="x"><b>${esc(a.title)}</b><small>${esc(a.desc)}${got ? ` · ${fmtDate(got).slice(0, 9)}` : ''}</small>${!got && a.goal ? `<div style="margin-top:5px;display:flex;gap:8px;align-items:center">${meterBar(prog, '#f5a524')}<span class="mono faint" style="font-size:10.5px;white-space:nowrap">${nfmt(Math.min(achValue(a), a.goal))}/${nfmt(a.goal)}</span></div>` : ''}</div>${got ? '<span class="tag green">✓</span>' : ''}</div>`;
  }
  setHTML('bil-ach', h);
}

// ---------- Tagesbilanz-Fenster ----------
function showReportModal(rec) {
  if (!rec) return;
  const box = $('reportBox');
  const diff = rec.lostPrev != null ? Math.round((rec.lost - rec.lostPrev) / Math.max(1, rec.lostPrev) * 100) : null;
  box.innerHTML = `<h2>Tagesbilanz ${fmtDate(rec.t)}</h2><p class="muted">Mitternacht. Das Spiel läuft einfach weiter, hier ist dein Tag in Zahlen.</p>
    <div class="row" style="gap:26px;margin:16px 0;align-items:center"><div style="width:90px;height:90px;border-radius:14px;background:#2a210d;border:1px solid #6b4e12;display:grid;place-items:center;font-size:38px;font-weight:800;color:var(--accent)">${rec.grade}</div>
    <div style="flex:1"><div class="kv"><span>Punkte</span><b>${nfmt(rec.pts)}</b></div><div class="kv"><span>Verlustzeit</span><b>${nfmt(rec.lost)} Fz-h${diff != null ? ` <small class="${diff <= 0 ? 'ok' : 'bad'}">${diff > 0 ? '+' : ''}${diff} %</small>` : ''}</b></div><div class="kv"><span>Unfälle / davon Folgeunfälle</span><b>${rec.acc} / ${rec.follow}</b></div><div class="kv"><span>Ø Zeit bis zur Absicherung</span><b>${rec.secAvg != null ? rec.secAvg + ' min' : '–'}</b></div><div class="kv"><span>Salz gestreut</span><b>${rec.salt} t</b></div><div class="kv"><span>Tagesbudget</span><b class="ok">+${fmtEur(DAILY_BUDGET)}</b></div></div></div>
    <div class="row">${btn('Weiter', 'closereport', {}, 'pri')}${btn('Zur Bilanz', 'showreport')}</div>`;
  $('report').classList.remove('hidden');
}
