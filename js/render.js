'use strict';
// Darstellung der Strecke auf dem Canvas (Stil: Übersichtstafel der Verkehrszentrale)

const R = {
  canvas: null, ctx: null, W: 1200, H: 292, dpr: 1,
  mL: 70, mR: 26, laneH: 18, y0: 66,
  hits: [], anim: [[], []], lastReal: 0, hover: null,
};

function rInit(canvas) {
  R.canvas = canvas;
  R.ctx = canvas.getContext('2d');
  for (let d = 0; d < 2; d++) for (let j = 0; j < 40; j++) R.anim[d][j] = Math.random() * 40;
  rResize();
  window.addEventListener('resize', rResize);
}
function rResize() {
  const box = R.canvas.parentElement.getBoundingClientRect();
  R.W = Math.max(1100, Math.floor(box.width));
  R.dpr = window.devicePixelRatio || 1;
  R.canvas.width = R.W * R.dpr;
  R.canvas.height = R.H * R.dpr;
  R.canvas.style.width = R.W + 'px';
  R.canvas.style.height = R.H + 'px';
}
function xk(km) { return R.mL + km * (R.W - R.mL - R.mR) / 40; }
function kmx(x) { return (x - R.mL) / (R.W - R.mL - R.mR) * 40; }
// y-Lage: Richtung 1 (Südheim) oben, Richtung 0 (Nordstadt) unten; linker Fahrstreifen am Mittelstreifen
function laneY(d, l) {
  const yB = R.y0 + 6;
  if (d === 1) return yB + (2 - l) * R.laneH;
  return yB + 3 * R.laneH + 14 + l * R.laneH;
}
function bandTop(d) { return d === 1 ? R.y0 + 6 : laneY(0, 0); }
function shoulderY(d) { return d === 1 ? R.y0 : laneY(0, 2) + R.laneH; }

function speedColor(v, dens) {
  if (v >= 80) return dens < 6 ? '#16683a' : '#1d8f4a';
  if (v >= 55) return '#b8a300';
  if (v >= 30) return '#d26f00';
  if (v >= 12) return '#c62828';
  return '#6d0d1c';
}

function render(realNow) {
  const ctx = R.ctx;
  const dtReal = R.lastReal ? Math.min(0.1, (realNow - R.lastReal) / 1000) : 0;
  R.lastReal = realNow;
  ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
  R.hits = [];
  const light = daylight(G.time);
  ctx.fillStyle = light > 0.5 ? '#14202e' : light > 0 ? '#101a26' : '#0b121b';
  ctx.fillRect(0, 0, R.W, R.H);
  const blink = Math.floor(realNow / 450) % 2 === 0;

  // km-Skala
  ctx.font = '10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let km = 0; km <= 40; km++) {
    const x = xk(km);
    ctx.strokeStyle = km % 5 === 0 ? '#3a4d63' : '#233244';
    ctx.beginPath(); ctx.moveTo(x, 18); ctx.lineTo(x, km % 5 === 0 ? 30 : 25); ctx.stroke();
    if (km % 5 === 0) { ctx.fillStyle = '#7f93aa'; ctx.fillText('km ' + km, x, 14); }
  }
  // Richtungen
  ctx.textAlign = 'left';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillStyle = '#9fb3c8';
  ctx.fillText('← Südheim', 4, laneY(1, 1) + 12);
  ctx.fillText('Nordstadt →', 4, laneY(0, 1) + 12);

  // Anschlussstellen (Linien hinter der Fahrbahn)
  for (const jn of NET.junctions) {
    const x = xk(jn.km);
    ctx.strokeStyle = jn.big ? '#5a7290' : '#34485e';
    ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(x, 32); ctx.lineTo(x, shoulderY(0) + 26); ctx.stroke();
    ctx.setLineDash([]);
  }

  // Fahrbahn
  for (let d = 0; d < 2; d++) {
    for (let j = 0; j < 40; j++) {
      const c = G.cells[d][j];
      const kmA = d === 0 ? j : 39 - j;
      const x0 = xk(kmA), x1 = xk(kmA + 1), w = x1 - x0;
      const gid = STATIC.zoneOf[d][j];
      const g = gid ? gantryById(gid) : null;
      const incBlocked = new Set();
      for (const inc of G.incidents) if (!inc.ended && inc.d === d && cellOf(d, inc.km) === j) inc.blocks.forEach((l) => incBlocked.add(l));
      for (const v of G.vehicles) if (v.status === 'einsatz' && v.task && v.task.kind === 'wartung' && v.d === d && cellOf(d, v.km) === j) incBlocked.add(v.task.lane);
      const tunnelClosed = inTunnel(kmA + 0.5) && G.tunnel.closed[d];
      const densLane = c.k / Math.max(1, c.open || c.lanes);
      const col = speedColor(c.v, densLane);
      // Animation
      if (!G.paused) R.anim[d][j] = (R.anim[d][j] + dtReal * (c.v / 130) * 34 * Math.min(3, Math.sqrt(G.speed / 5 + 0.2))) % w;
      for (let l = 0; l < 3; l++) {
        const y = laneY(d, l);
        if (l >= c.lanes) {
          // nicht vorhandener Fahrstreifen (Tunnel/Baustelle)
          if (inWorks(kmA + 0.5)) drawStripes(ctx, x0, y + 1, w, R.laneH - 2, '#3b2a10', '#d98b00');
          continue;
        }
        const closedByG = g && g.closed[l];
        const blocked = incBlocked.has(l) || tunnelClosed;
        ctx.fillStyle = blocked ? '#3d0a12' : col;
        ctx.globalAlpha = closedByG && !blocked ? 0.45 : 1;
        ctx.fillRect(x0 + 0.5, y + 1, w - 1, R.laneH - 2);
        ctx.globalAlpha = 1;
        if (blocked) drawStripes(ctx, x0 + 0.5, y + 1, w - 1, R.laneH - 2, '#3d0a12', '#a3132b');
        // Fahrzeuge
        if (!blocked && !(closedByG && c.open < c.lanes)) {
          const n = clamp(Math.round(densLane / 9), 0, 6);
          ctx.fillStyle = light > 0 ? 'rgba(235,240,245,0.85)' : 'rgba(255,236,170,0.9)';
          for (let i = 0; i < n; i++) {
            let p = ((i / n) * w + R.anim[d][j] + l * 7) % w;
            if (d === 1) p = w - p;
            ctx.fillRect(x0 + p - 1.5, y + R.laneH / 2 - 1.5, 3, 3);
          }
        }
      }
      // Fahrbahnzustand am Seitenstreifen
      const r = G.road[kmA];
      const sy = shoulderY(d);
      ctx.fillStyle = r.glatt ? '#7fd4ff' : r.snow > 0.5 ? '#f0f4f8' : r.treatedUntil > G.time ? '#4c6b84' : r.wet > 0.3 ? '#2d4a63' : '#243445';
      ctx.fillRect(x0, sy, w, 6);
      if (r.glatt && blink) { ctx.fillStyle = '#bfeaff'; ctx.font = '9px system-ui'; ctx.textAlign = 'center'; ctx.fillText('❄', x0 + w / 2, d === 1 ? sy - 1 : sy + 15); }
    }
  }
  // Mittelstreifen
  ctx.fillStyle = '#2a3a4c';
  ctx.fillRect(xk(0), laneY(1, 0) + R.laneH, xk(40) - xk(0), 14);
  ctx.fillStyle = '#56687c';
  ctx.fillRect(xk(0), laneY(1, 0) + R.laneH + 6.5, xk(40) - xk(0), 1);

  // Tunnel
  {
    const x0 = xk(NET.tunnel.from), x1 = xk(NET.tunnel.to);
    ctx.strokeStyle = '#a9b8c8'; ctx.lineWidth = 2;
    ctx.strokeRect(x0, R.y0 - 2, x1 - x0, shoulderY(0) + 8 - R.y0 + 2);
    ctx.lineWidth = 1;
    ctx.fillStyle = '#a9b8c8'; ctx.font = 'bold 10px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('TUNNEL HALDENBERG', (x0 + x1) / 2, R.y0 - 22);
    for (let d = 0; d < 2; d++) if (G.tunnel.closed[d]) {
      ctx.fillStyle = blink ? '#ff4d4d' : '#ffb3b3';
      ctx.fillText('RÖHRE GESPERRT', (x0 + x1) / 2, laneY(d, 1) + 12);
    }
    if (G.tunnel.vent) { ctx.fillStyle = '#9fe0ff'; ctx.fillText('Lüftung ▶▶', (x0 + x1) / 2, shoulderY(0) + 18); }
    R.hits.push({ x: x0, y: R.y0 - 32, w: x1 - x0, h: 12, obj: { kind: 'tunnel' } });
  }
  // Baustelle
  {
    const x0 = xk(NET.works.from), x1 = xk(NET.works.to);
    ctx.fillStyle = '#e39b28'; ctx.font = 'bold 10px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('BAUSTELLE', (x0 + x1) / 2, R.y0 - 22);
  }
  // Nebel
  if (G.weather.fog) {
    const x0 = xk(NET.fogZone.from), x1 = xk(NET.fogZone.to);
    ctx.fillStyle = 'rgba(200,210,220,0.22)';
    ctx.fillRect(x0, R.y0 - 4, x1 - x0, shoulderY(0) + 10 - R.y0);
    ctx.fillStyle = '#dfe7ee'; ctx.font = 'bold 10px system-ui';
    ctx.fillText('NEBEL', (x0 + x1) / 2, R.y0 - 22);
  }

  // Schilderbrücken
  for (const g of G.gantries) drawGantry(ctx, g, blink);

  // Ereignisse
  for (const inc of G.incidents) {
    if (inc.ended || inc.type === 'nebel' || inc.type === 'glaette') continue;
    if (inc.type === 'stau') { drawJamMarker(ctx, inc); continue; }
    const x = xk(inc.km);
    const lanes = G.cells[inc.d][cellOf(inc.d, inc.km)].lanes;
    const l = inc.blocks.length ? inc.blocks[0] : (inc.type === 'wartung' ? inc.data.lane : lanes);
    let y = l >= lanes ? shoulderY(inc.d) + 3 : laneY(inc.d, l) + R.laneH / 2;
    if (inc.type === 'falschfahrer') y = laneY(inc.d, 0) + R.laneH / 2;
    const sel = UI.sel && UI.sel.kind === 'inc' && UI.sel.id === inc.id;
    const urgent = INC_TYPES[inc.type].prio <= 3 && (inc.frac == null || inc.frac < 0.99);
    if (inc.type !== 'wartung' || inc.phase === 'Arbeiten') {
      ctx.beginPath();
      ctx.arc(x, y, sel ? 12 : 10, 0, Math.PI * 2);
      ctx.fillStyle = urgent && blink ? 'rgba(255,60,60,0.55)' : 'rgba(255,200,60,0.28)';
      ctx.fill();
    }
    if (sel) { ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1; }
    ctx.font = (inc.type === 'wartung' ? 11 : 13) + 'px system-ui';
    ctx.textAlign = 'center';
    ctx.globalAlpha = inc.type === 'wartung' && inc.phase === 'offen' ? 0.55 : 1;
    ctx.fillText(INC_TYPES[inc.type].icon, x, y + 5);
    ctx.globalAlpha = 1;
    R.hits.push({ x: x - 11, y: y - 11, w: 22, h: 22, obj: { kind: 'inc', id: inc.id }, prio: 3 });
  }

  // Fahrzeuge der Meisterei
  for (const v of G.vehicles) {
    if (v.status === 'depot') continue;
    const x = xk(v.km);
    const y = v.d === 1 ? shoulderY(1) - 11 : shoulderY(0) + 7;
    const sel = UI.sel && UI.sel.kind === 'veh' && UI.sel.id === v.id;
    ctx.fillStyle = v.type === 'streuer' ? '#ff9f1a' : '#ff7a00';
    ctx.fillRect(x - 11, y, 22, 10);
    if ((v.status === 'einsatz' || v.status === 'anfahrt' || v.streuAktiv) && blink) { ctx.fillStyle = '#ffe14d'; ctx.fillRect(x - 3, y - 2, 6, 2); }
    ctx.fillStyle = '#1b1b1b'; ctx.font = 'bold 8px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(v.id, x, y + 8);
    if (sel) { ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2; ctx.strokeRect(x - 13, y - 2, 26, 14); ctx.lineWidth = 1; }
    R.hits.push({ x: x - 12, y: y - 2, w: 24, h: 14, obj: { kind: 'veh', id: v.id }, prio: 4 });
  }

  // Beschriftung Anschlussstellen + Meisterei
  ctx.textAlign = 'center';
  const yl = shoulderY(0) + 40;
  for (const jn of NET.junctions) {
    const x = xk(jn.km);
    ctx.fillStyle = jn.big ? '#cfe0f2' : '#9fb3c8';
    ctx.font = (jn.big ? 'bold ' : '') + '11px system-ui';
    ctx.fillText(jn.name, x, yl);
    ctx.fillStyle = '#5f738a'; ctx.font = '9px system-ui';
    ctx.fillText(jn.end ? '' : 'km ' + jn.km, x, yl + 12);
    // Rampen
    if (!jn.end) {
      ctx.strokeStyle = '#4b6078'; ctx.lineWidth = 2;
      const ya = shoulderY(0) + 6, yb = shoulderY(1);
      ctx.beginPath(); ctx.moveTo(x - 14, ya); ctx.lineTo(x - 4, ya + 12); ctx.moveTo(x + 4, ya + 12); ctx.lineTo(x + 14, ya); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + 14, yb); ctx.lineTo(x + 4, yb - 10); ctx.moveTo(x - 4, yb - 10); ctx.lineTo(x - 14, yb); ctx.stroke();
      ctx.lineWidth = 1;
    }
  }
  {
    const x = xk(NET.depot.km) + 26, y = yl + 22;
    ctx.fillStyle = '#ff9f1a';
    ctx.beginPath(); ctx.moveTo(x - 10, y + 4); ctx.lineTo(x, y - 5); ctx.lineTo(x + 10, y + 4); ctx.closePath(); ctx.fill();
    ctx.fillRect(x - 8, y + 4, 16, 9);
    ctx.fillStyle = '#ffcf8a'; ctx.font = 'bold 10px system-ui'; ctx.textAlign = 'left';
    const home = G.vehicles.filter((v) => v.status === 'depot').length;
    ctx.fillText(`Autobahnmeisterei (${home}/${G.vehicles.length} da)`, x + 14, y + 10);
    R.hits.push({ x: x - 12, y: y - 6, w: 200, h: 20, obj: { kind: 'depot' }, prio: 1 });
  }
  // Umleitungen
  let uy = R.H - 12;
  ctx.textAlign = 'center';
  for (const u of NET.detours) for (let d = 0; d < 2; d++) {
    if (!G.detours[u.id].active[d]) continue;
    const x0 = xk(Math.min(u.a, u.b)), x1 = xk(Math.max(u.a, u.b));
    ctx.strokeStyle = '#3aa0ff'; ctx.setLineDash([6, 4]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0, uy - 8); ctx.lineTo(x0, uy); ctx.lineTo(x1, uy); ctx.lineTo(x1, uy - 8); ctx.stroke();
    ctx.setLineDash([]); ctx.lineWidth = 1;
    ctx.fillStyle = '#8cc8ff'; ctx.font = 'bold 9px system-ui';
    ctx.fillText(`${u.id} ${NET.dirs[d].arrow}`, (x0 + x1) / 2, uy - 3);
    uy -= 4;
  }
  // Hover-Info
  if (R.hover) {
    const h = R.hover;
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.strokeRect(xk(h.kmA), laneY(h.d, h.d === 1 ? 2 : 0) + 0.5, xk(h.kmA + 1) - xk(h.kmA), 3 * R.laneH - 1);
  }
}

function drawStripes(ctx, x, y, w, h, bg, fg) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = fg; ctx.lineWidth = 2;
  for (let i = -h; i < w + h; i += 7) { ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + h, y); ctx.stroke(); }
  ctx.restore();
}

function drawGantry(ctx, g, blink) {
  const x = xk(g.km);
  const lanes = lanesAtGantry(g);
  const sel = UI.sel && UI.sel.kind === 'gantry' && UI.sel.id === g.id;
  const yTop = laneY(g.d, g.d === 1 ? 2 : 0), yBot = laneY(g.d, g.d === 1 ? 0 : 2) + R.laneH;
  // Träger
  ctx.fillStyle = sel ? '#ffe14d' : '#7b8da1';
  ctx.fillRect(x - 0.75, yTop - 4, 1.5, yBot - yTop + 8);
  const bw = 17, bh = R.laneH - 3;
  for (let l = 0; l < lanes; l++) {
    const y = laneY(g.d, l) + 1.5;
    ctx.fillStyle = '#05080b';
    ctx.fillRect(x - bw / 2, y, bw, bh);
    if (g.closed[l]) {
      ctx.strokeStyle = '#ff3030'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - 5, y + 3); ctx.lineTo(x + 5, y + bh - 3); ctx.moveTo(x + 5, y + 3); ctx.lineTo(x - 5, y + bh - 3); ctx.stroke();
      ctx.lineWidth = 1;
    } else if (g.limit) {
      ctx.strokeStyle = '#ff3030'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y + bh / 2, bh / 2 - 0.5, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1;
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 8px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(String(g.limit), x, y + bh / 2 + 3);
    } else {
      // Pfeil abwärts bei Sperrung des Nachbarstreifens (Überleitung)
      const nb = g.closed[l + 1] || g.closed[l - 1];
      if (nb && g.closed.slice(0, lanes).some(Boolean)) { ctx.fillStyle = '#f5f5f5'; ctx.font = '9px system-ui'; ctx.textAlign = 'center'; ctx.fillText('↓', x, y + bh / 2 + 3); }
    }
  }
  if (g.warn) {
    const ws = WARNINGS[g.warn];
    const y = g.d === 1 ? yTop - 15 : yBot + 2;
    ctx.fillStyle = '#05080b';
    ctx.fillRect(x - 13, y, 26, 12);
    ctx.fillStyle = g.warn === 'falsch' ? (blink ? '#ff3030' : '#ffd000') : '#ffd000';
    ctx.font = 'bold 8px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(ws.icon, x, y + 9);
  }
  if (g.badMin > 10) { ctx.fillStyle = blink ? '#ff9f1a' : 'transparent'; ctx.fillRect(x - 2, (g.d === 1 ? yTop - 20 : yBot + 16), 4, 4); }
  R.hits.push({ x: x - 10, y: yTop - 16, w: 20, h: yBot - yTop + 32, obj: { kind: 'gantry', id: g.id }, prio: 2 });
}

function drawJamMarker(ctx, inc) {
  const tailKm = stauTailKm(inc);
  const x = xk(tailKm);
  const y = inc.d === 1 ? shoulderY(1) - 12 : shoulderY(0) + 6;
  const ok = inc.frac != null && inc.frac >= 0.99;
  ctx.fillStyle = ok ? '#2f7d4a' : '#b3261e';
  ctx.fillRect(x - 15, y, 30, 11);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 8px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('STAU', x, y + 8.5);
  const sel = UI.sel && UI.sel.kind === 'inc' && UI.sel.id === inc.id;
  if (sel) { ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 2; ctx.strokeRect(x - 17, y - 2, 34, 15); ctx.lineWidth = 1; }
  R.hits.push({ x: x - 16, y: y - 2, w: 32, h: 15, obj: { kind: 'inc', id: inc.id }, prio: 3 });
}

function rHitTest(mx, my) {
  let best = null;
  for (const h of R.hits) {
    if (mx >= h.x && mx <= h.x + h.w && my >= h.y && my <= h.y + h.h) {
      if (!best || (h.prio || 0) >= (best.prio || 0)) best = h;
    }
  }
  return best ? best.obj : null;
}

function rCellAt(mx, my) {
  const km = kmx(mx);
  if (km < 0 || km >= 40) return null;
  let d = null;
  if (my >= laneY(1, 2) && my < laneY(1, 0) + R.laneH) d = 1;
  else if (my >= laneY(0, 0) && my < laneY(0, 2) + R.laneH) d = 0;
  if (d == null) return null;
  return { d, kmA: Math.floor(km), j: cellOf(d, km), km };
}
