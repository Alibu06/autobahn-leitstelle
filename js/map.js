'use strict';
// Karte: geografische Normalansicht + Draufsicht ("Untersuchen"). Beide nutzen dieselben Daten.

const MAP = {
  mode: 'geo', center: 18, span: 1.2, cv: null, ctx: null, W: 1200, H: 380, dpr: 1, hits: [], hover: null, mouse: null,
  cars: null, carsG: null, carSeq: 0, carAcc: null, bg: null, lastReal: 0, drag: null, geo: null, spans: [0.6, 1.2, 2.5, 5],
};
const FONT = 'Inter,Segoe UI,system-ui,sans-serif', MONO = 'JetBrains Mono,SF Mono,Menlo,monospace';

// ---------- deterministische Zufallszahlen (Landschaft bleibt immer gleich) ----------
function hash1(n) { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
function hash2(a, b) { return hash1(a * 57.3 + b * 13.7); }
const CAR_COLS = ['#c9ced6', '#5c6b80', '#8b2f2f', '#2f4a6b', '#d9d2c3', '#3d3d45', '#9aa3ae', '#1f2a36', '#6b5a3a', '#e8e8e8'];

// ---------- Verkehr als Einzelfahrzeuge ----------
// Jedes Auto ist ein eigenes Objekt mit Position s (km ab Streckenanfang in Fahrtrichtung), Fahrstreifen
// und Tempo. Es fährt nur vorwärts, hält Abstand zum Vordermann, fädelt vor Sperrungen ein und hält vor
// gesperrten Stellen an. Tempo, Zufluss, Auf- und Abfahrten kommen aus dem Zellmodell der Simulation,
// dadurch passt die Zahl der Autos je Kilometer zur Verkehrsdichte.
const SLOT = 0.025, NSLOT = 1600;
function kmOfS(d, s) { return d === 0 ? s : 40 - s; }
function mapInitPhases() { MAP.cars = null; MAP.carsG = null; }

// Fahrstreifen je 25 m (Index nach s): wohin fährt ein Auto mit Wunschstreifen L, welche Streifen sind zu?
function laneMap(d) {
  const T = new Int8Array(NSLOT * 4), blk = new Uint8Array(NSLOT), dev = new Uint8Array(NSLOT);
  const sg = d === 0 ? 1 : -1;
  const incs = G.incidents.filter((i) => !i.ended && i.d === d && i.blocks && i.blocks.length);
  const lastBlk = new Float64Array(40).fill(-1), firstBlk = new Float64Array(40).fill(99);
  for (let i = 0; i < NSLOT; i++) {
    const s = i * SLOT + SLOT / 2, km = kmOfS(d, s);
    const j = Math.min(39, Math.floor(s)), c = G.cells[d][j];
    const n = c.lanes, tsfOk = c.tsf && !c.tsfBlocked;
    let b = 0;
    const gid = STATIC.zoneOf[d][j], g = gid ? gantryById(gid) : null;
    if (g && (cellOf(d, g.km + sg * 0.001) !== j || ahead(d, g.km, km) >= 0)) g.closed.forEach((x, l) => { if (x && g.defect !== l) b |= 1 << l; });
    for (const inc of incs) {
      if (inc.range) { if (km > Math.min(inc.range[0], inc.range[1]) && km < Math.max(inc.range[0], inc.range[1])) inc.blocks.forEach((l) => { b |= 1 << l; }); }
      else { const a = ahead(d, inc.km, km); if (a > -0.12 && a < 0.035) inc.blocks.forEach((l) => { b |= 1 << l; }); }
    }
    if (inTunnel(km) && G.tunnel.closed[d]) b |= 7;
    for (let l = n; l < 3; l++) b |= 1 << l;
    if (!tsfOk) b |= 8;
    blk[i] = b;
    if (b & ~(8 | (n < 3 ? 4 : 0) | (n < 2 ? 2 : 0))) { lastBlk[j] = s + SLOT / 2; firstBlk[j] = Math.min(firstBlk[j], s - SLOT / 2); }
    const free = [];
    for (let l = 0; l < 4; l++) if (!(b & (1 << l))) free.push(l);
    for (let L = 0; L < 4; L++) {
      let want = L === 3 ? (tsfOk ? 3 : n - 1) : Math.min(L, n - 1);
      if (!free.includes(want) && free.length) { let best = free[0]; for (const f of free) { const df = Math.abs((f === 3 ? n : f) - want), db = Math.abs((best === 3 ? n : best) - want); if (df < db || (df === db && f > best)) best = f; } want = best; }
      T[i * 4 + L] = want;
      if (want !== L) dev[i] = 1;
    }
  }
  return { T, blk, dev, lastBlk, firstBlk };
}

const CAR_GAP = 0.0012; // km Mindestabstand Stoßstange zu Stoßstange
function newCar(d, s, lf, v) {
  const id = ++MAP.carSeq;
  const h = hash1(id * 0.618 + d * 91.7), h2 = hash1(id * 1.37 + 5.1 + d);
  const truck = h2 < 0.17;
  const L = truck ? (h < 0.8 ? 2 : 1) : h < 0.38 ? 0 : h < 0.74 ? 1 : 2;
  return { id: id + d * 1e7, s, L, tsf: !truck && hash1(id * 2.71 + 0.4) < 0.22, lf: lf == null ? Math.min(L, 2) : lf, v, truck, len: truck ? 0.012 : 0.0043, col: CAR_COLS[Math.floor(hash2(id, 3) * CAR_COLS.length)], brake: false, wait: 0 };
}
function mapCarsInit() {
  MAP.carsG = G; MAP.carSeq = 0;
  MAP.carAcc = [0, 1].map(() => ({ entry: 0, ramp: new Float64Array(41), off: new Float64Array(41) }));
  MAP.cars = [0, 1].map((d) => {
    const LM = laneMap(d), out = [];
    let carry = 0;
    for (let j = 0; j < 40; j++) {
      const c = G.cells[d][j];
      const want = c.k + carry, cnt = Math.max(0, Math.round(want)); carry = want - cnt;
      for (let i = 0; i < cnt; i++) {
        const s = j + (i + 0.2 + hash1(MAP.carSeq + 0.3) * 0.6) / cnt;
        const car = newCar(d, s, null, c.v);
        car.lf = LM.T[Math.min(NSLOT - 1, Math.floor(s / SLOT)) * 4 + (car.tsf && !(LM.blk[Math.min(NSLOT - 1, Math.floor(s / SLOT))] & 8) ? 3 : car.L)];
        out.push(car);
      }
    }
    return out;
  });
}
// Ist auf Streifen lane um s herum Platz? (Liste absteigend nach s sortiert)
function laneFree(list, s, len) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].s > s) lo = m + 1; else hi = m; }
  for (let k = Math.max(0, lo - 2); k < Math.min(list.length, lo + 2); k++) {
    const o = list[k];
    if (o.s > s ? o.s - o.len - CAR_GAP < s : s - len - CAR_GAP < o.s) return false;
  }
  return true;
}
function carsStep(d, h, LM) {
  const cars = MAP.cars[d], cells = G.cells[d], acc = MAP.carAcc[d], dtH = h / 3600;
  cars.sort((a, b) => b.s - a.s);
  const occ = [[], [], [], []];
  for (const c of cars) { const a = Math.floor(c.lf + 1e-6), b = Math.ceil(c.lf - 1e-6); occ[a].push(c); if (b !== a) occ[b].push(c); }
  const last = [null, null, null, null];
  const cnt = new Float64Array(40);
  const keep = [];
  for (const c of cars) {
    const j = Math.min(39, Math.floor(c.s)), cell = cells[j], i0 = Math.min(NSLOT - 1, Math.floor(c.s / SLOT));
    // Ziel-Fahrstreifen: aktueller Bedarf, vorausschauend 300 m vor einer Sperrung wechseln
    const cur = Math.round(c.lf);
    const Lw = (i) => (c.tsf && !(LM.blk[i] & 8) ? 3 : c.L);
    let tgt = LM.T[i0 * 4 + Lw(i0)];
    for (let k = 1; k <= 12 && i0 + k < NSLOT; k++) {
      const t = LM.T[(i0 + k) * 4 + Lw(i0 + k)];
      if (t !== tgt && (LM.blk[i0 + k] & (1 << tgt))) { tgt = t; break; }
    }
    // Spurwechsel nur mit Lücke (oder wenn es nicht mehr anders geht)
    if (Math.abs(tgt - c.lf) > 1e-3) {
      const dir = Math.sign(tgt - c.lf);
      const nxt = Math.abs(c.lf - cur) < 0.02 ? (tgt === 3 && cur >= 1 ? 3 : cur + dir) : null;
      let ok = true;
      if (nxt != null && nxt >= 0 && nxt <= 3) {
        ok = laneFree(occ[nxt], c.s, c.len);
        if (!ok) { c.wait += h; if (c.wait > 6) ok = true; }
      }
      if (ok) { const step = h / 2.5 * (nxt === 3 && cur < 2 ? 2 : 1); c.lf += dir * Math.min(Math.abs(tgt - c.lf), step); if (Math.abs(tgt - c.lf) < 1e-3) { c.lf = tgt; c.wait = 0; } }
    } else c.wait = 0;
    const la = Math.floor(c.lf + 1e-6), lb = Math.ceil(c.lf - 1e-6);
    // Wunschtempo aus dem Zellmodell; hinter einer Engstelle in der Zelle wieder schneller
    let vt = cell.v;
    if (LM.lastBlk[j] >= 0 && c.s >= LM.lastBlk[j]) vt = Math.max(cell.v, j < 39 ? cells[j + 1].v : cell.vf);
    vt = Math.max(4, Math.min(vt, cell.vf * 1.05));
    // Vordermann auf den belegten Streifen
    let lim = Infinity, ldr = null;
    for (const l of la === lb ? [la] : [la, lb]) { const o = last[l]; if (o && o.s - o.len < lim) { lim = o.s - o.len; ldr = o; } }
    // gesperrte Stelle voraus (wer schon drin ist, fährt weiter)
    const mask = (1 << la) | (1 << lb);
    if (LM.blk[i0] & mask) vt = Math.max(vt, 60);
    else for (let k = 1; k <= 10 && i0 + k < NSLOT; k++) {
      if (LM.blk[i0 + k] & mask) { const bs = (i0 + k) * SLOT; if (bs - 0.003 < lim) { lim = bs - 0.003; ldr = { v: 0 }; } break; }
    }
    // im Stau zur Dichte der Simulation aufschließen: große Lücke = weiter vorfahren
    // vor einer Sperrung mitten in der Zelle steht der Stau der Simulation schon in der Zelle davor
    const kk = j > 0 && LM.firstBlk[j] < 99 && c.s < LM.firstBlk[j] ? Math.max(cell.k, cells[j - 1].k) : cell.k;
    const sp = Math.max(1, cell.open + (cell.tsf && !cell.tsfBlocked ? 1 : 0)) / Math.max(1, kk);
    const extra = (ldr ? lim - c.s : 1) - 1.6 * sp - c.len;
    if (extra > 0) vt = Math.max(vt, Math.min(cell.vf, extra * 1000 / 2.5 * 3.6));
    if (ldr) {
      const gap = (lim - CAR_GAP - c.s) * 1000; // m
      vt = Math.min(vt, Math.max(0, gap) / 1.4 * 3.6 + (ldr.v || 0) * 0.3);
    }
    const dv = vt - c.v;
    c.v = Math.max(0, c.v + clamp(dv, -32 * h, 9 * h));
    let ds = c.v * dtH;
    if (ldr) ds = Math.min(ds, Math.max(0, lim - CAR_GAP - c.s));
    c.brake = c.v < 45 || dv < -4 || Math.abs(c.lf - Math.round(c.lf)) > 0.05;
    const s0 = c.s;
    c.s += ds;
    if (ds < c.v * dtH * 0.6) c.v = ds / dtH;
    // Abfahrt: Autos verlassen die Autobahn an der Anschlussstelle
    const b = Math.floor(c.s);
    if (b > Math.floor(s0) && b < 40 && acc.off[b] >= 1) {
      const nPrev = cells[b - 1].lanes;
      if (Math.round(c.lf) >= nPrev - 1 || acc.off[b] > 2.5) { acc.off[b] -= 1; continue; }
    }
    if (c.s >= 40) continue;
    last[la] = c; if (lb !== la) last[lb] = c;
    cnt[Math.min(39, Math.floor(c.s))]++;
    keep.push(c);
  }
  // Zufluss: Streckenanfang und Auffahrten; Abflüsse sammeln
  acc.entry += (cells[0].qin || 0) * dtH;
  for (let bb = 1; bb < 40; bb++) {
    acc.ramp[bb] += (cells[bb].rampIn || 0) * dtH;
    acc.off[bb] += (cells[bb - 1].offOut || 0) * dtH;
  }
  // sanfter Abgleich mit der Dichte der Simulation (nur dort, wo Autos auf- oder abfahren)
  const fix = h / 25;
  if (cells[0].k - cnt[0] > 1.5) acc.entry += (cells[0].k - cnt[0]) * fix;
  for (let bb = 1; bb < 40; bb++) {
    if (!STATIC.junctionAt[d][bb]) continue;
    const e = cells[bb].k - cnt[bb], e0 = cnt[bb - 1] - cells[bb - 1].k;
    if (e > 1.5) acc.ramp[bb] += e * fix;
    if (e0 > 1.5) acc.off[bb] += e0 * fix;
  }
  const spawn = (s, lane) => {
    const car = newCar(d, s, null, cells[Math.floor(s)].v);
    const i = Math.floor(s / SLOT);
    car.lf = lane != null ? lane : LM.T[i * 4 + (car.tsf && !(LM.blk[i] & 8) ? 3 : car.L)];
    for (const o of keep) {
      if (Math.abs(o.s - s) > 0.03 || Math.abs(o.lf - car.lf) > 0.9) continue;
      if (o.s > s ? o.s - o.len - CAR_GAP < s : s - car.len - CAR_GAP < o.s) { MAP.carSeq--; return false; }
    }
    keep.push(car); return true;
  };
  for (let tries = 0; acc.entry >= 1 && tries < 4; tries++) { if (spawn(0.001, null)) acc.entry -= 1; else break; }
  acc.entry = Math.min(acc.entry, 4);
  for (let bb = 1; bb < 40; bb++) {
    for (let tries = 0; acc.ramp[bb] >= 1 && tries < 3; tries++) {
      const n = cells[bb].lanes, s = bb + 0.004, i = Math.floor(s / SLOT);
      let lane = n - 1; if (LM.blk[i] & (1 << lane)) lane = LM.T[i * 4 + lane];
      if (spawn(s, lane)) acc.ramp[bb] -= 1; else break;
    }
    acc.ramp[bb] = Math.min(acc.ramp[bb], 4);
    acc.off[bb] = Math.min(acc.off[bb], 4);
  }
  MAP.cars[d] = keep;
}
function mapAdvance(dtS) {
  if (!G) return;
  if (!MAP.cars || MAP.carsG !== G) mapCarsInit();
  if (!(dtS > 0)) return;
  const LMs = [laneMap(0), laneMap(1)];
  let rem = Math.min(dtS, 30);
  while (rem > 1e-6) { const h = Math.min(1, rem); rem -= h; carsStep(0, h, LMs[0]); carsStep(1, h, LMs[1]); }
}
function carsInRange(d, k0, k1) {
  if (!MAP.cars || MAP.carsG !== G) mapCarsInit();
  const lo = Math.min(k0, k1), hi = Math.max(k0, k1), out = [];
  for (const c of MAP.cars[d]) {
    const km = kmOfS(d, c.s);
    if (km < lo || km > hi) continue;
    const lane = c.lf > 2.5 ? 3 : clamp(Math.round(c.lf), 0, 2);
    out.push({ km, lane, lf: c.lf, shift: lane === 3 ? 0 : c.lf - lane, truck: c.truck, col: c.col, brake: c.brake, id: c.id });
  }
  return out;
}

// Fahrbahnzustand für Darstellung: 0..1 Schneedecke, nass, glatt, gestreut
function surfaceAt(km) {
  const r = G.road[Math.floor(clamp(km, 0, 39.99))];
  const treated = r.treatedUntil > G.time;
  const cover = inTunnel(km) ? 0 : clamp((r.snow - 0.2) / 3, 0, 1) * (treated ? 0.15 : 1);
  return { cover, treated: treated && !inTunnel(km), glatt: r.glatt, wet: r.wet };
}

// Farben mischen (Hex oder rgb(), damit man Mischungen weiter mischen kann)
function parseCol(c) {
  if (c[0] === '#') return [1, 3, 5].map((i) => parseInt(c.substr(i, 2), 16));
  return c.slice(c.indexOf('(') + 1, -1).split(',').map(Number);
}
function mixRGB(a, b, t) {
  const pa = parseCol(a), pb = parseCol(b);
  t = Math.max(0, Math.min(1, t));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i] - v) * t)).join(',')})`;
}

// ---------- Setup ----------
function mapInit(cv) {
  MAP.cv = cv; MAP.ctx = cv.getContext('2d');
  mapInitPhases();
  mapBuildGeo();
  mapResize();
  window.addEventListener('resize', mapResize);
  cv.addEventListener('pointerdown', mapPointerDown);
  cv.addEventListener('pointermove', mapPointerMove);
  window.addEventListener('pointerup', () => { MAP.drag = null; });
  cv.addEventListener('pointerleave', () => { MAP.mouse = null; $('tooltip').style.display = 'none'; });
  cv.addEventListener('wheel', mapWheel, { passive: false });
}
function mapResize() {
  if (!MAP.cv) return;
  const box = MAP.cv.parentElement.getBoundingClientRect();
  if (box.width < 10) return;
  MAP.W = Math.floor(box.width); MAP.H = Math.floor(box.height);
  MAP.dpr = window.devicePixelRatio || 1;
  MAP.cv.width = MAP.W * MAP.dpr; MAP.cv.height = MAP.H * MAP.dpr;
  MAP.bg = null;
}

// ---------- Geografie (Weltkoordinaten 1600 × 400) ----------
function mapBuildGeo() {
  const ctrl = [[70, 330], [190, 300], [300, 318], [420, 270], [520, 200], [640, 190], [760, 230], [880, 205], [990, 140], [1110, 120], [1230, 160], [1350, 120], [1470, 78], [1560, 70]];
  const pts = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    for (let t = 0; t < 1; t += 0.02) {
      const t2 = t * t, t3 = t2 * t;
      pts.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
    }
  }
  pts.push(ctrl[ctrl.length - 1]);
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  MAP.geo = { pts, L, total: L[L.length - 1] };
}
function geoAt(km) {
  const { pts, L, total } = MAP.geo;
  const target = clamp(km, 0, 40) / 40 * total;
  let i = 1; while (i < L.length - 1 && L[i] < target) i++;
  const f = (target - L[i - 1]) / (L[i] - L[i - 1] || 1);
  const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f;
  const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], n = Math.hypot(dx, dy) || 1;
  return { x, y, nx: -dy / n, ny: dx / n };
}
function geoTransform() {
  const s = Math.min(MAP.W / 1600, MAP.H / 400);
  return { s, ox: (MAP.W - 1600 * s) / 2, oy: (MAP.H - 400 * s) / 2 };
}
function geoNearestKm(wx, wy) {
  let best = 0, bd = 1e9;
  for (let k = 0; k <= 40; k += 0.1) { const p = geoAt(k); const d = (p.x - wx) ** 2 + (p.y - wy) ** 2; if (d < bd) { bd = d; best = k; } }
  return { km: best, dist: Math.sqrt(bd) };
}

function drawGeoStatic(ctx) {
  const at = geoAt;
  ctx.fillStyle = '#0c0f13'; ctx.fillRect(-200, -200, 2000, 800);
  const ell = (cx, cy, rx, ry, r, fill, stroke) => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, r * Math.PI / 180, 0, Math.PI * 2); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); } };
  [[250, 200, 90, 40, -10], [560, 320, 120, 45, 8], [980, 290, 140, 55, -5], [1200, 250, 90, 35, 12], [760, 110, 110, 40, 0], [1420, 220, 120, 50, -8]].forEach((b) => ell(b[0], b[1], b[2], b[3], b[4], '#12241b'));
  // Wald-Struktur
  for (let i = 0; i < 380; i++) { const b = [[250, 200, 90, 40], [560, 320, 120, 45], [980, 290, 140, 55], [1200, 250, 90, 35], [760, 110, 110, 40], [1420, 220, 120, 50]][i % 6]; const a = hash1(i) * 6.28, r = Math.sqrt(hash1(i + 99)); ctx.fillStyle = 'rgba(30,56,40,.6)'; ctx.beginPath(); ctx.arc(b[0] + Math.cos(a) * r * b[2] * 0.9, b[1] + Math.sin(a) * r * b[3] * 0.9, 2.2, 0, 7); ctx.fill(); }
  const hp = at(24.5);
  ctx.lineWidth = 1;
  for (let r = 1; r <= 6; r++) ell(hp.x + 10, hp.y + 6, 30 + r * 22, 18 + r * 13, 0, null, '#1a2230');
  ctx.font = `italic 11px ${FONT}`; ctx.fillStyle = '#3a4556'; ctx.textAlign = 'center'; ctx.fillText('Haldenberg 612 m', hp.x + 10, hp.y + 100);
  // Fluss
  ctx.strokeStyle = '#10283a'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 230); ctx.bezierCurveTo(150, 260, 260, 180, 380, 230); ctx.bezierCurveTo(500, 280, 560, 300, 700, 270); ctx.bezierCurveTo(840, 240, 900, 330, 1050, 300); ctx.bezierCurveTo(1200, 270, 1300, 360, 1600, 330); ctx.stroke();
  ctx.font = `italic 10.5px ${FONT}`; ctx.fillStyle = '#2a4a63'; ctx.textAlign = 'left'; ctx.fillText('Lauter', 830, 315);
  // Orte
  const town = (x, y, w, h, name, big) => { ctx.fillStyle = '#171c24'; ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2.4); ctx.fill(); ctx.fillStyle = big ? '#aeb7c4' : '#6b7584'; ctx.font = `${big ? 650 : 500} ${big ? 12 : 10.5}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(name, x, y + 4); };
  town(60, 370, 110, 34, 'Südheim', true); town(200, 352, 70, 22, 'Ostrach'); town(380, 330, 80, 22, 'Birkenau');
  town(470, 100, 90, 24, 'Lindenfeld'); town(790, 290, 80, 22, 'Weilertal'); town(1080, 50, 90, 22, 'Haldenberg');
  town(1270, 230, 80, 22, 'Feldkirch'); town(1540, 30, 110, 32, 'Nordstadt', true);
  // A 8 am Kreuz Lindenfeld
  const k = at(14);
  ctx.strokeStyle = '#3a4250'; ctx.lineWidth = 7; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(k.x - 140, -10); ctx.lineTo(k.x - 30, k.y - 40); ctx.lineTo(k.x + 40, k.y + 40); ctx.lineTo(k.x + 130, 410); ctx.stroke();
  ctx.lineWidth = 3; for (const [dx, dy] of [[-16, -16], [16, -16], [-16, 16], [16, 16]]) { ctx.beginPath(); ctx.arc(k.x + dx, k.y + dy, 11, 0, 7); ctx.stroke(); }
  ctx.font = `700 10px ${MONO}`; ctx.fillStyle = '#6b7584'; ctx.textAlign = 'left'; ctx.fillText('A 8', k.x - 118, 28);
  // Straßengehäuse der A 77
  ctx.strokeStyle = '#05070a'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); MAP.geo.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke();
}
function detourPath(u) {
  const a = geoAt(u.a), b = geoAt(u.b);
  if (u.id === 'U9') return [[a.x, a.y], [a.x + 120, a.y - 120], [b.x - 80, b.y - 110], [b.x, b.y]];
  if (u.id === 'U19') return [[a.x, a.y], [a.x + 140, a.y + 85], [b.x - 60, b.y + 95], [b.x, b.y]];
  return [[a.x, a.y], [a.x + 60, a.y + 90], [b.x - 40, b.y + 80], [b.x, b.y]];
}
function speedCol(v) { return v >= 80 ? '#2bb673' : v >= 55 ? '#d6b21c' : v >= 30 ? '#ef7d1a' : '#e5484d'; }

function drawGeo(ctx, now) {
  const T = geoTransform();
  if (!MAP.bg) {
    MAP.bg = document.createElement('canvas');
    MAP.bg.width = MAP.cv.width; MAP.bg.height = MAP.cv.height;
    const b = MAP.bg.getContext('2d');
    b.setTransform(MAP.dpr * T.s, 0, 0, MAP.dpr * T.s, MAP.dpr * T.ox, MAP.dpr * T.oy);
    drawGeoStatic(b);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(MAP.bg, 0, 0);
  ctx.setTransform(MAP.dpr * T.s, 0, 0, MAP.dpr * T.s, MAP.dpr * T.ox, MAP.dpr * T.oy);
  const hits = MAP.hits;
  const H = (x, y, r, obj) => hits.push({ x: x * T.s + T.ox, y: y * T.s + T.oy, r: r * T.s + 4, obj });
  const blink = Math.floor(now / 450) % 2 === 0;
  // Umleitungen
  for (const u of NET.detours) {
    const act = G.detours[u.id].active[0] || G.detours[u.id].active[1];
    const p = detourPath(u);
    ctx.strokeStyle = act ? '#3b82f6' : '#2a313c'; ctx.lineWidth = 2.5; ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); ctx.bezierCurveTo(p[1][0], p[1][1], p[2][0], p[2][1], p[3][0], p[3][1]); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = `600 10px ${FONT}`; ctx.fillStyle = act ? '#7ab3ff' : '#4b5563'; ctx.textAlign = 'center';
    const mx = (p[1][0] + p[2][0]) / 2, my = (p[1][1] + p[2][1]) / 2;
    ctx.fillText(`${u.id.replace('U', 'U ')}${act ? ' aktiv' : ''}`, mx, my + (u.id === 'U9' ? -4 : 12));
  }
  // Wetter: Glätte / Schnee entlang der Strecke
  if (UI.layers.wetter) {
    for (let km = 0; km < 40; km++) {
      const r = G.road[km];
      const col = r.glatt ? 'rgba(124,200,242,.28)' : r.snow > 0.8 && r.treatedUntil <= G.time ? 'rgba(230,236,245,.16)' : null;
      if (!col) continue;
      ctx.strokeStyle = col; ctx.lineWidth = 30; ctx.lineCap = 'butt';
      ctx.beginPath(); for (let k = km; k <= km + 1.001; k += 0.25) { const p = geoAt(k); k === km ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y); } ctx.stroke();
    }
    if (G.weather.fog) { const p = geoAt(22); ctx.fillStyle = 'rgba(180,190,200,.08)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 260, 80, 0, 0, 7); ctx.fill(); }
  }
  // Verkehrslinien
  ctx.lineCap = 'round';
  for (const d of [0, 1]) {
    const off = d === 0 ? 4 : -4;
    for (let km = 0; km < 40; km += 0.25) {
      const c = G.cells[d][cellOf(d, km + 0.125)];
      const p = geoAt(km), q = geoAt(km + 0.26);
      ctx.strokeStyle = c.open === 0 ? '#7a1020' : speedCol(c.k > 2 ? c.v : 130);
      ctx.globalAlpha = inTunnel(km + 0.1) ? 0.4 : 1;
      ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.moveTo(p.x + p.nx * off, p.y + p.ny * off); ctx.lineTo(q.x + q.nx * off, q.y + q.ny * off); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  // Seitenstreifen (Technik)
  for (const t of TSF_SECTIONS) {
    const st = G.tsf[t.id];
    if (!st.open && !UI.layers.technik) continue;
    const off = (t.d === 0 ? 9 : -9);
    ctx.strokeStyle = st.open ? '#22c55e' : '#2c3340'; ctx.lineWidth = 2; ctx.setLineDash(st.open ? [] : [3, 3]);
    ctx.beginPath(); const lo = Math.min(t.from, t.to), hi = Math.max(t.from, t.to); for (let k = lo; k <= hi; k += 0.25) { const p = geoAt(k); k === lo ? ctx.moveTo(p.x + p.nx * off, p.y + p.ny * off) : ctx.lineTo(p.x + p.nx * off, p.y + p.ny * off); } ctx.stroke(); ctx.setLineDash([]);
  }
  // Tunnel & Baustelle
  for (const kk of [23, 26]) { const p = geoAt(kk); ctx.strokeStyle = '#c9d0db'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(p.x + p.nx * 11, p.y + p.ny * 11); ctx.lineTo(p.x - p.nx * 11, p.y - p.ny * 11); ctx.stroke(); }
  { const p = geoAt(24.5); ctx.font = `9.5px ${FONT}`; ctx.fillStyle = G.tunnel.closed[0] || G.tunnel.closed[1] ? '#ff8a80' : '#8a93a3'; ctx.textAlign = 'center'; ctx.fillText(G.tunnel.closed[0] || G.tunnel.closed[1] ? 'TUNNEL GESPERRT' : 'TUNNEL', p.x, p.y - 18); H(p.x, p.y, 16, { kind: 'tunnel', id: 't' }); }
  for (let kk = 31; kk < 34; kk += 0.4) { const p = geoAt(kk); ctx.fillStyle = '#e6912a'; ctx.beginPath(); ctx.arc(p.x - p.nx * 13, p.y - p.ny * 13, 2, 0, 7); ctx.fill(); }
  { const p = geoAt(32.5); ctx.fillStyle = '#e6912a'; ctx.font = `9.5px ${FONT}`; ctx.fillText('BAUSTELLE', p.x - p.nx * 26, p.y - p.ny * 26); }
  for (const inc of G.incidents) if (inc.type === 'baustelle' && !inc.ended) { for (let kk = Math.min(inc.data.from, inc.data.to); kk < Math.max(inc.data.from, inc.data.to); kk += 0.3) { const p = geoAt(kk); const o = inc.d === 0 ? 12 : -12; ctx.fillStyle = blink ? '#ffb000' : '#e6912a'; ctx.beginPath(); ctx.arc(p.x + p.nx * o, p.y + p.ny * o, 2, 0, 7); ctx.fill(); } }
  // Anschlussstellen
  for (const j of NET.junctions) {
    if (j.end) continue;
    const p = geoAt(j.km);
    ctx.fillStyle = '#0c0f13'; ctx.strokeStyle = '#e6e9ef'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, j.big ? 7 : 5, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = `600 10.5px ${FONT}`; ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = '#0c0f13'; ctx.strokeText(j.name, p.x + 10, p.y - 13); ctx.fillStyle = '#c9d0db'; ctx.fillText(j.name, p.x + 10, p.y - 13);
    if (UI.layers.technik) for (const r of RAMP_METERS.filter((x) => x.km === j.km)) { const st = G.ramps[r.id]; if (st.mode === 'aus') continue; const o = r.d === 0 ? 14 : -14; ctx.fillStyle = blink ? '#22c55e' : '#ef4444'; ctx.beginPath(); ctx.arc(p.x + p.nx * o, p.y + p.ny * o, 3, 0, 7); ctx.fill(); }
  }
  // Meisterei
  { const p = geoAt(9); ctx.fillStyle = '#f5a524'; ctx.fillRect(p.x + 18, p.y + 22, 12, 12); ctx.fillStyle = '#8a93a3'; ctx.font = `10px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText('Meisterei', p.x + 35, p.y + 32); H(p.x + 24, p.y + 28, 10, { kind: 'depot', id: 'd' }); }
  // Schilderbrücken
  for (const g of G.gantries) {
    const p = geoAt(g.km), s = g.d === 0 ? 1 : -1;
    ctx.strokeStyle = '#e6e9ef'; ctx.globalAlpha = 0.65; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.nx * 11 * s, p.y + p.ny * 11 * s); ctx.stroke(); ctx.globalAlpha = 1;
    const parts = [];
    if (g.limit) parts.push(g.limit);
    if (g.closed.some(Boolean)) parts.push('✕');
    if (g.warn) parts.push(WARNINGS[g.warn].icon);
    if (gEnde(g)) parts.push('ENDE');
    const cx = p.x + p.nx * 24 * s, cy = p.y + p.ny * 24 * s;
    if (parts.length) {
      const txt = parts.join(' ');
      ctx.font = `700 8.5px ${MONO}`;
      const w = ctx.measureText(txt).width + 8;
      ctx.fillStyle = '#000'; ctx.strokeStyle = g.defect != null ? '#ef4444' : UI.sel && UI.sel.kind === 'gantry' && UI.sel.id === g.id ? '#f5a524' : '#2c3340'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - 7, w, 14, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = g.closed.some(Boolean) ? '#ff5a4f' : '#ffc800'; ctx.textAlign = 'center'; ctx.fillText(txt, cx, cy + 3.5);
    } else if (g.defect != null) { ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, 7); ctx.fill(); }
    H(parts.length ? cx : p.x + p.nx * 8 * s, parts.length ? cy : p.y + p.ny * 8 * s, 9, { kind: 'gantry', id: g.id });
  }
  // Kameras
  if (UI.layers.kameras) for (const c of allCameras()) {
    const p = geoAt(c.km); const o = c.d === 0 ? -20 : 20; const cx = p.x + p.nx * o, cy = p.y + p.ny * o;
    ctx.fillStyle = camWorking(c) ? '#8a93a3' : '#ef4444';
    ctx.fillRect(cx - 6, cy - 4, 9, 8); ctx.beginPath(); ctx.moveTo(cx + 3, cy); ctx.lineTo(cx + 7, cy - 3); ctx.lineTo(cx + 7, cy + 3); ctx.fill();
    H(cx, cy, 8, { kind: 'cam', id: c.id });
  }
  // Störungen (Technik)
  if (UI.layers.technik) for (const f of G.faults) if (!f.fixed) { const p = geoAt(f.km); ctx.fillStyle = '#ef4444'; ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('⚠', p.x, p.y + 22); }
  // Stau-Beschriftung
  for (const inc of knownIncidents()) if (inc.type === 'stau' && stauLen(inc) >= 2) { const k = (stauTailKm(inc) + (inc.d === 0 ? inc.data.head + 1 : 39 - inc.data.head)) / 2; const p = geoAt(k); const o = inc.d === 0 ? 30 : -24; ctx.font = `700 10.5px ${FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#0c0f13'; const t = `Stau ${stauLen(inc).toFixed(0)} km`; ctx.strokeText(t, p.x + p.nx * o, p.y + p.ny * o); ctx.fillStyle = '#ff8a80'; ctx.fillText(t, p.x + p.nx * o, p.y + p.ny * o); }
  // Fahrzeuge
  for (const v of G.vehicles) {
    if (v.status === 'depot' || v.status === 'werkstatt') continue;
    const p = geoAt(v.km); const o = v.d === 0 ? 14 : -14; const cx = p.x + p.nx * o, cy = p.y + p.ny * o;
    ctx.fillStyle = v.brokenUntil > G.time ? '#ef4444' : v.loan ? '#94a3b8' : '#f5a524'; ctx.strokeStyle = '#0c0f13'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(cx - 13, cy - 5.5, 26, 11, 5.5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1000'; ctx.font = `800 7.5px ${MONO}`; ctx.textAlign = 'center'; ctx.fillText(v.id.slice(0, 4), cx, cy + 3);
    H(cx, cy, 10, { kind: 'veh', id: v.id });
  }
  for (const t of G.transports) if (t.status === 'unterwegs') { const p = geoAt(t.km); const o = t.d === 0 ? 14 : -14; const cx = p.x + p.nx * o, cy = p.y + p.ny * o; ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.roundRect(cx - 14, cy - 6, 28, 12, 6); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `800 7.5px ${MONO}`; ctx.textAlign = 'center'; ctx.fillText('ST', cx, cy + 3); H(cx, cy, 11, { kind: 'transport', id: t.id }); }
  // Ereignis-Pins
  for (const inc of knownIncidents()) {
    if (['stau', 'glaette', 'nebel'].includes(inc.type) || (inc.type === 'wartung' && inc.phase === 'offen')) continue;
    const p = geoAt(inc.km);
    const col = inc.type === 'wartung' || inc.type === 'baustelle' ? '#3b82f6' : INC_TYPES[inc.type].prio <= 2 ? '#e5484d' : '#f59e0b';
    const sel = UI.sel && UI.sel.kind === 'inc' && UI.sel.id === inc.id;
    const px = p.x, py = p.y - 4;
    ctx.fillStyle = col; ctx.strokeStyle = sel ? '#fff' : '#0c0f13'; ctx.lineWidth = sel ? 2 : 1.5;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.bezierCurveTo(px - 9, py - 12, px - 12, py - 16, px - 12, py - 22); ctx.arc(px, py - 22, 12, Math.PI, 0); ctx.bezierCurveTo(px + 12, py - 16, px + 9, py - 12, px, py); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `800 11px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(inc.type === 'wartung' || inc.type === 'baustelle' ? '⚒' : '!', px, py - 18);
    if (INC_TYPES[inc.type].prio <= 4 || sel) {
      const label = `#${inc.id} ${INC_TYPES[inc.type].name}`;
      ctx.font = `600 10.5px ${FONT}`; const w = ctx.measureText(label).width + 14;
      ctx.fillStyle = '#12151b'; ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(px + 14, py - 36, w, 18, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e6e9ef'; ctx.textAlign = 'left'; ctx.fillText(label, px + 21, py - 23.5);
    }
    H(px, py - 20, 14, { kind: 'inc', id: inc.id });
  }
  ctx.font = `9.5px ${FONT}`; ctx.fillStyle = '#3a4250'; ctx.textAlign = 'right'; ctx.fillText('1 : 60 000 · Gelände fiktiv', 1590, 394);
  // Hover-Lupe
  if (MAP.mouse && !MAP.mouse.hit && MAP.mouse.km != null && MAP.mouse.dist < 40) {
    const k0 = clamp(MAP.mouse.km - MAP.span / 2, 0, 40 - MAP.span);
    let xs = [], ys = [];
    for (let k = k0; k <= k0 + MAP.span; k += 0.1) { const p = geoAt(k); xs.push(p.x); ys.push(p.y); }
    const x0 = Math.min(...xs) - 14, x1 = Math.max(...xs) + 14, y0 = Math.min(...ys) - 22, y1 = Math.max(...ys) + 22;
    ctx.fillStyle = 'rgba(245,165,36,.07)'; ctx.strokeStyle = '#f5a524'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 8); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#f5a524'; ctx.beginPath(); ctx.roundRect(x1 - 6, y1 + 6, 150, 22, 11); ctx.fill();
    ctx.fillStyle = '#1a1100'; ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText('🔍 Klick: untersuchen', x1 + 6, y1 + 21);
  }
}

// ---------- Draufsicht ----------
function topLayout() {
  const W = MAP.W, H = MAP.H;
  const k0 = MAP.center - MAP.span / 2, k1 = MAP.center + MAP.span / 2;
  const pxm = W / (MAP.span * 1000);
  const top = 92;
  const lane = clamp(3.75 * pxm * 2.4, 9, 24);
  const sh = lane * 0.85, med = Math.max(8, lane * 0.75);
  const roadH = 6 * lane + 2 * sh + med;
  const yMid = top + (H - top) / 2 + 4;
  const yMed = yMid - med / 2;
  // Richtung 1 (Südheim) oben, Fahrstreifen 0 am Mittelstreifen
  const laneY = (d, l) => d === 1 ? yMed - (l + 0.5) * lane : yMed + med + (l + 0.5) * lane;
  const shY = (d) => d === 1 ? yMed - 3 * lane - sh / 2 : yMed + med + 3 * lane + sh / 2;
  const x = (km) => (km - k0) / MAP.span * W;
  return { W, H, k0, k1, pxm, top, lane, sh, med, yMed, roadTop: yMed - 3 * lane - sh, roadBot: yMed + med + 3 * lane + sh, laneY, shY, x, roadH };
}
function laneYOf(Lo, d, l) { return l === 3 ? Lo.shY(d) : Lo.laneY(d, l); }

function drawTop(ctx, now) {
  const Lo = topLayout();
  const { W, H, k0, k1, x, lane, sh, med, yMed } = Lo;
  ctx.setTransform(MAP.dpr, 0, 0, MAP.dpr, 0, 0);
  const light = daylight(G.time);
  const blink = Math.floor(now / 450) % 2 === 0, blinkF = Math.floor(now / 230) % 2 === 0;
  const hits = MAP.hits;
  const mix = mixRGB;
  // Gelände: Schnee (nachts dunkelblau, tags hell)
  ctx.fillStyle = mix('#1c2430', '#c9d2dc', light * 0.85); ctx.fillRect(0, 0, W, H);
  // Schneestruktur + Bäume (deterministisch je 25 m)
  const slot0 = Math.floor(k0 * 40), slot1 = Math.ceil(k1 * 40);
  for (let s = slot0; s <= slot1; s++) {
    const km = s / 40;
    for (let side = 0; side < 2; side++) {
      const h = hash2(s, side + 1);
      const yEdge = side ? Lo.roadBot : Lo.roadTop;
      const room = side ? H - Lo.roadBot : Lo.roadTop - Lo.top;
      // Rampen/Brücken an Anschlussstellen freihalten
      if (NET.junctions.some((j) => Math.abs(j.km - km) < 0.45) || inTunnel(km)) continue;
      if (h < 0.55) {
        const yy = side ? yEdge + 14 + hash2(s, side + 7) * (room - 18) : yEdge - 14 - hash2(s, side + 7) * (room - 18);
        if (yy < Lo.top + 4 || yy > H - 4) continue;
        const r = (3 + hash2(s, 9 + side) * 5) * clamp(Lo.pxm * 2.2, 0.6, 1.6);
        ctx.fillStyle = mix('#162019', '#4c5e52', light * 0.6); ctx.beginPath(); ctx.arc(x(km + hash2(s, side + 3) / 40), yy, r, 0, 7); ctx.fill();
        ctx.fillStyle = `rgba(230,236,244,${0.22 + light * 0.25})`; ctx.beginPath(); ctx.arc(x(km + hash2(s, side + 3) / 40) - r * 0.25, yy - r * 0.25, r * 0.55, 0, 7); ctx.fill();
      }
    }
  }
  // Anschlussstellen: Brücke + Rampen
  for (const j of NET.junctions) {
    if (j.km < k0 - 1 || j.km > k1 + 1) continue;
    const xq = x(j.km + 0.05);
    const rw = Math.max(6, lane * 0.9);
    ctx.strokeStyle = mix('#30363f', '#6b7480', light * 0.4); ctx.lineWidth = rw;
    for (const d of [0, 1]) {
      const ys = d === 0 ? Lo.roadBot - sh / 2 : Lo.roadTop + sh / 2;
      const yr = d === 0 ? Lo.roadBot + Math.min(60, (H - Lo.roadBot) * 0.6) : Lo.roadTop - Math.min(50, (Lo.roadTop - Lo.top) * 0.6);
      const s1 = d === 0 ? -1 : 1;
      if (j.end) continue;
      ctx.beginPath(); ctx.moveTo(x(j.km + s1 * 0.45), ys); ctx.bezierCurveTo(x(j.km + s1 * 0.25), ys, xq + s1 * 60, yr, xq + s1 * 16, yr); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(xq - s1 * 16, yr); ctx.bezierCurveTo(xq - s1 * 60, yr, x(j.km - s1 * 0.25), ys, x(j.km - s1 * 0.45), ys); ctx.stroke();
    }
  }
  // Fahrbahn je 50 m mit Zustand
  for (let i = Math.max(0, Math.floor(k0 * 20)); i / 20 < Math.min(40, k1); i++) {
    const km = i / 20;
    const s = surfaceAt(km + 0.025);
    const xa = x(km), xb = x(km + 0.05) + 1;
    let base = inTunnel(km) ? '#2a2d33' : s.glatt ? '#1f2a36' : s.treated ? '#17191d' : s.wet > 0.4 ? '#1d2025' : '#23272e';
    let road = mix(base, mix('#7a8597', '#e9eef4', light * 0.9), s.cover * 0.92);
    ctx.fillStyle = road;
    ctx.fillRect(xa, Lo.roadTop, xb - xa, 3 * lane + sh);
    ctx.fillRect(xa, yMed + med, xb - xa, 3 * lane + sh);
    // Matsch am Rand bei gestreuter Fahrbahn
    if (s.treated && G.road[Math.floor(km)].snow > 0.05 || (s.treated && G.weather.type === 'schnee')) {
      ctx.fillStyle = mix('#5b6573', '#c3ccd6', light * 0.7);
      ctx.fillRect(xa, Lo.roadTop, xb - xa, sh * 0.8); ctx.fillRect(xa, Lo.roadBot - sh * 0.8, xb - xa, sh * 0.8);
      ctx.fillRect(xa, yMed - 2, xb - xa, 3); ctx.fillRect(xa, yMed + med - 1, xb - xa, 3);
    }
    // Glätte-Glanz
    if (s.glatt) { ctx.fillStyle = 'rgba(160,210,255,.10)'; ctx.fillRect(xa, Lo.roadTop + sh, xb - xa, 3 * lane); ctx.fillRect(xa, yMed + med, xb - xa, 3 * lane); if (hash1(Math.round(km * 20)) < 0.35) { ctx.strokeStyle = 'rgba(220,240,255,.35)'; ctx.lineWidth = 1; ctx.beginPath(); const y0 = yMed + med + lane * (0.5 + hash1(km * 33) * 2); ctx.moveTo(xa, y0); ctx.lineTo(xb, y0 + 1); ctx.stroke(); } }
    // Reifenspuren im Schnee
    if (s.cover > 0.25) {
      ctx.strokeStyle = `rgba(40,48,58,${0.25 + s.cover * 0.35})`; ctx.lineWidth = Math.max(1, lane * 0.12);
      ctx.lineWidth = Math.max(1.5, lane * 0.16);
      for (const d of [0, 1]) for (let l = 0; l < baseLanes(km + 0.025); l++) { const c = G.cells[d][cellOf(d, km + 0.02)]; const kl = c.k / Math.max(1, c.lanes); ctx.strokeStyle = `rgba(55,64,76,${clamp((0.12 + kl / 40) * s.cover - (l === 0 ? 0.05 : 0), 0.06, 0.5)})`; const yy = Lo.laneY(d, l); ctx.fillStyle = ctx.strokeStyle; const ra = Math.round(xa), rb = Math.round(x(km + 0.05)), tw = ctx.lineWidth; ctx.fillRect(ra, yy - lane * 0.22 - tw / 2, rb - ra, tw); ctx.fillRect(ra, yy + lane * 0.22 - tw / 2, rb - ra, tw); }
    }
    // Baustelle Feldkirch / Tunnel: 3. Fahrstreifen nicht vorhanden
    if (baseLanes(km + 0.025) < 3) {
      for (const d of [0, 1]) { const yy = Lo.laneY(d, 2); ctx.fillStyle = inTunnel(km) ? '#14161a' : mix('#6b7686', '#d7dee6', light * 0.8); ctx.fillRect(xa, yy - lane / 2, xb - xa, lane + (d === 0 ? sh : -sh) * 0); ctx.fillRect(xa, d === 0 ? yy + lane / 2 : yy - lane / 2 - sh, xb - xa, sh); }
    }
    // Markierungen (verschwinden unter Schnee)
    const mAlpha = 1 - s.cover * 0.95;
    if (mAlpha > 0.05) {
      ctx.globalAlpha = mAlpha;
      ctx.fillStyle = '#c4cad2';
      for (const d of [0, 1]) {
        const n = baseLanes(km + 0.025);
        const yIn = d === 1 ? yMed : yMed + med, yOut = d === 1 ? yMed - n * lane : yMed + med + n * lane;
        ctx.fillRect(xa, yIn - 0.7, xb - xa - 1, 1.4); ctx.fillRect(xa, yOut - 0.7, xb - xa - 1, 1.4);
        for (let l = 1; l < n; l++) { const yy = d === 1 ? yMed - l * lane : yMed + med + l * lane; for (let m = Math.ceil(km * 1000 / 18) * 18; m < km * 1000 + 50; m += 18) ctx.fillRect(x(m / 1000), yy - 0.6, Math.max(1, x((m + 6) / 1000) - x(m / 1000)), 1.2); }
      }
      ctx.globalAlpha = 1;
    }
  }
  // Mittelstreifen + Schutzplanke
  ctx.fillStyle = mix('#2a323d', '#b9c3ce', light * 0.7); ctx.fillRect(0, yMed, W, med);
  ctx.strokeStyle = '#7d8794'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(0, yMed + med / 2 - 1.5); ctx.lineTo(W, yMed + med / 2 - 1.5); ctx.moveTo(0, yMed + med / 2 + 1.5); ctx.lineTo(W, yMed + med / 2 + 1.5); ctx.stroke();
  // Schutzplanke außen
  ctx.strokeStyle = mix('#56606f', '#8b95a3', light); ctx.beginPath(); ctx.moveTo(0, Lo.roadTop - 1); ctx.lineTo(W, Lo.roadTop - 1); ctx.moveTo(0, Lo.roadBot + 1); ctx.lineTo(W, Lo.roadBot + 1); ctx.stroke();
  // Seitenstreifenfreigabe
  for (const t of TSF_SECTIONS) {
    const lo = Math.min(t.from, t.to), hi = Math.max(t.from, t.to);
    if (hi < k0 || lo > k1 || !G.tsf[t.id].open) continue;
    const yy = Lo.shY(t.d);
    ctx.strokeStyle = 'rgba(34,197,94,.45)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(x(lo), yy + (t.d === 0 ? -sh / 2 : sh / 2)); ctx.lineTo(x(hi), yy + (t.d === 0 ? -sh / 2 : sh / 2)); ctx.stroke(); ctx.setLineDash([]);
  }
  // Brücken an Anschlussstellen
  for (const j of NET.junctions) {
    if (j.end || j.km < k0 - 0.2 || j.km > k1 + 0.2) continue;
    const xq = x(j.km + 0.05), bw = Math.max(18, 28 * Lo.pxm * 2);
    ctx.fillStyle = mix('#2b3038', '#9aa3ae', light * 0.5); ctx.globalAlpha = 0.93; ctx.fillRect(xq - bw / 2, Lo.top, bw, H - Lo.top); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#4a525e'; ctx.lineWidth = 1; ctx.strokeRect(xq - bw / 2, Lo.top, bw, H - Lo.top);
    ctx.strokeStyle = '#9aa3ae'; ctx.setLineDash([8, 8]); ctx.beginPath(); ctx.moveTo(xq, Lo.top); ctx.lineTo(xq, H); ctx.stroke(); ctx.setLineDash([]);
    // Wegweiser
    ctx.fillStyle = '#1f5fae'; ctx.strokeStyle = '#fff'; const sx = xq - bw / 2 - 110, sy = Lo.roadBot + 12;
    if (sy + 28 < H) { ctx.beginPath(); ctx.roundRect(sx, sy, 92, 28, 3); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = `700 9px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(`${NET.junctions.indexOf(j)}  ${j.short}`, sx + 7, sy + 12); ctx.font = `8px ${FONT}`; ctx.fillText(j.name.startsWith('AK') ? 'A 8' : 'Ausfahrt', sx + 7, sy + 23); }
    // Zuflussampeln
    for (const r of RAMP_METERS.filter((q) => q.km === j.km)) {
      const st = G.ramps[r.id]; if (st.mode === 'aus') continue;
      const yr = r.d === 0 ? Lo.roadBot + 10 : Lo.roadTop - 10, xr = x(j.km + (r.d === 0 ? 0.3 : -0.3));
      ctx.fillStyle = '#111'; ctx.fillRect(xr - 3, yr - 7, 6, 14); ctx.fillStyle = blink ? '#22c55e' : '#ef4444'; ctx.beginPath(); ctx.arc(xr, blink ? yr + 3 : yr - 3, 2, 0, 7); ctx.fill();
      const q = G.rampQ[r.d][r.km] || 0;
      if (q > 3) { ctx.fillStyle = '#8a93a3'; ctx.font = `9px ${MONO}`; ctx.fillText(`${Math.round(q)} Fz`, xr + 6, yr + 3); }
    }
  }
  // Tunnel
  if (NET.tunnel.to > k0 && NET.tunnel.from < k1) {
    const xa = x(NET.tunnel.from), xb = x(NET.tunnel.to);
    ctx.fillStyle = 'rgba(40,44,52,.55)'; ctx.fillRect(xa, Lo.roadTop - 8, xb - xa, Lo.roadBot - Lo.roadTop + 16);
    ctx.strokeStyle = '#8b95a3'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(xa, Lo.roadTop - 8); ctx.lineTo(xa, Lo.roadBot + 8); ctx.moveTo(xb, Lo.roadTop - 8); ctx.lineTo(xb, Lo.roadBot + 8); ctx.stroke();
    // Lampenreihen
    const tf = G.faults.find((f) => !f.fixed && f.kind === 'tunnel');
    for (let km = NET.tunnel.from; km < NET.tunnel.to; km += 0.05) { for (const d of [0, 1]) { if (tf && tf.d === d && hash1(km * 40) < 0.5) continue; ctx.fillStyle = 'rgba(255,214,140,.55)'; ctx.fillRect(x(km), d === 0 ? Lo.roadBot - 2 : Lo.roadTop, 3, 2); } }
    ctx.fillStyle = '#c9d0db'; ctx.font = `600 10px ${FONT}`; ctx.textAlign = 'center';
    for (let kk = Math.max(NET.tunnel.from + 0.4, k0 + 0.3); kk < Math.min(NET.tunnel.to, k1); kk += 1.2) ctx.fillText('TUNNEL HALDENBERG', x(kk), Lo.roadTop - 12);
    hits.push({ x: x((Math.max(NET.tunnel.from, k0) + Math.min(NET.tunnel.to, k1)) / 2), y: Lo.roadTop - 14, r: 30, obj: { kind: 'tunnel', id: 't' } });
    for (const d of [0, 1]) if (G.tunnel.closed[d]) { ctx.fillStyle = '#ef4444'; const xx = d === 0 ? xa : xb; for (let l = 0; l < 2; l++) { ctx.fillRect(xx - 3, Lo.laneY(d, l) - lane / 2 + 2, 6, lane - 4); } }
  }
  // Dauerbaustelle Feldkirch: Bake und Leitwand
  if (NET.works.to > k0 && NET.works.from < k1) {
    for (let km = NET.works.from; km < NET.works.to; km += 0.025) {
      if (km < k0 || km > k1) continue;
      for (const d of [0, 1]) { const yy = Lo.laneY(d, 2) + (d === 0 ? -lane / 2 : lane / 2); ctx.fillStyle = Math.round(km * 40) % 2 ? '#e8e8e8' : '#e5484d'; ctx.fillRect(x(km), yy - 1.5, Math.max(2, x(km + 0.012) - x(km)), 3); }
    }
  }
  // km-Steine und Notrufsäulen
  ctx.font = `700 7px ${MONO}`; ctx.textAlign = 'center';
  const stepKm = MAP.span > 2.6 ? 1 : MAP.span > 1.3 ? 0.5 : 0.1;
  for (let km = Math.ceil(k0 / stepKm) * stepKm; km <= k1; km += stepKm) {
    const xx = x(km); if (Math.abs(km - Math.round(km * 10) / 10) > 1e-6) continue;
    ctx.fillStyle = '#e6e9ef'; ctx.fillRect(xx - 10, Lo.roadBot + 3, 20, 9); ctx.fillStyle = '#111'; ctx.fillText(km.toFixed(1).replace('.', ','), xx, Lo.roadBot + 10);
  }
  for (let km = Math.ceil(k0 / SOS_STEP) * SOS_STEP; km <= k1; km += SOS_STEP) for (const d of [0, 1]) {
    if (inTunnel(km)) continue;
    const yy = d === 0 ? Lo.roadBot + 1 : Lo.roadTop - 1, xx = x(km + (d === 0 ? 0.03 : -0.03));
    ctx.fillStyle = sosWorking(km) ? '#e8701a' : '#555'; ctx.fillRect(xx - 2.5, yy - 3.5, 5, 7);
  }
  // Kameras
  for (const c of allCameras()) {
    if (c.km < k0 || c.km > k1) continue;
    const xx = x(c.km), yy = c.d === 0 ? Lo.roadTop - 18 : Lo.roadBot + 26;
    ctx.strokeStyle = '#56606f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx, c.d === 0 ? Lo.roadTop - 2 : Lo.roadBot + 2); ctx.stroke();
    ctx.fillStyle = camWorking(c) ? '#8a93a3' : '#ef4444'; ctx.fillRect(xx - 7, yy - 6, 12, 8); ctx.beginPath(); ctx.moveTo(xx + 5, yy - 2); ctx.lineTo(xx + (c.d === 0 ? 10 : 10), yy - 6); ctx.lineTo(xx + 10, yy + 2); ctx.fill();
    ctx.font = `9.5px ${MONO}`; ctx.textAlign = 'left'; ctx.fillStyle = mix('#8a93a3', '#3a4250', light); ctx.fillText(c.id, xx + 12, yy);
    hits.push({ x: xx, y: yy - 2, r: 12, obj: { kind: 'cam', id: c.id } });
  }
  // ---- Fahrzeuge aus dem Verkehrsmodell ----
  const E = 1.6;
  const carL = clamp(4.6 * Lo.pxm * E, 3, 24), carW = clamp(lane * 0.5, 2.5, 11);
  for (const d of [0, 1]) {
    const dir = d === 0 ? 1 : -1;
    for (const c of carsInRange(d, k0 - 0.05, k1 + 0.05)) {
      const cx = x(c.km), cy = (c.lf <= 2 ? Lo.laneY(d, c.lf) : Lo.laneY(d, 2) + (Lo.shY(d) - Lo.laneY(d, 2)) * (c.lf - 2)) + (hash1(c.id) - 0.5) * lane * 0.12;
      const L = c.truck ? carL * 2.6 : carL, Wd = c.truck ? carW * 1.12 : carW;
      drawCar(ctx, cx, cy, L, Wd, dir, c.truck ? '#8f98a4' : c.col, c.brake, light, c.truck);
    }
  }
  // ---- Einsatzstellen ----
  for (const inc of activeIncidents()) drawIncidentTop(ctx, Lo, inc, now, carL, carW, light);
  // ---- Meisterei-Fahrzeuge ----
  for (const v of G.vehicles) {
    if (v.status === 'depot' || v.status === 'werkstatt' || v.km < k0 - 0.1 || v.km > k1 + 0.1) continue;
    const inc = v.task && v.task.incId ? incById(v.task.incId) : null;
    let km = v.km, l = v.status === 'einsatz' ? 2 : 3;
    if (v.status === 'einsatz' && inc) { l = inc.blocks.length ? inc.blocks[inc.blocks.length - 1] : 3; if (v.task.kind === 'wartung') l = inc.data.lane; km = inc.km - (v.d === 0 ? 1 : -1) * (v.task.kind === 'sichern' ? 0.09 : 0.03); }
    if (v.brokenUntil > G.time) l = 3;
    if (v.status === 'pruefen') l = 3;
    if (v.task && v.task.kind === 'begleit') l = 2;
    const cx = x(km), cy = laneYOf(Lo, v.d, l);
    const dir = v.d === 0 ? 1 : -1;
    drawWorkVehicle(ctx, cx, cy, carL * 1.35, carW * 1.12, dir, v, now, light);
    ctx.font = `700 9.5px ${MONO}`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(12,15,19,.85)'; ctx.strokeText(v.id, cx, cy - carW - 4); ctx.fillStyle = '#ffcf8a'; ctx.fillText(v.id, cx, cy - carW - 4);
    hits.push({ x: cx, y: cy, r: Math.max(12, carL), obj: { kind: 'veh', id: v.id } });
  }
  // ---- Sondertransporte ----
  for (const t of G.transports) {
    if (t.status !== 'unterwegs' || t.km < k0 - 0.2 || t.km > k1 + 0.2) continue;
    const dir = t.d === 0 ? 1 : -1, cx = x(t.km), cy = Lo.laneY(t.d, 2);
    const L = clamp(t.len * Lo.pxm * E, 20, 120);
    ctx.fillStyle = '#c45a00'; ctx.fillRect(cx - (dir > 0 ? 0 : -L * 0.12), cy - carW * 0.7, dir * L * 0.12, carW * 1.4);
    ctx.fillStyle = '#6b7480'; ctx.fillRect(Math.min(cx - dir * L * 0.88, cx), cy - carW * 0.8, L * 0.88, carW * 1.6);
    ctx.fillStyle = '#e6e9ef'; ctx.fillRect(Math.min(cx - dir * L * 0.8, cx - dir * L * 0.1), cy - carW * 0.55, L * 0.7, carW * 1.1);
    if (blink) { ctx.fillStyle = 'rgba(255,176,0,.35)'; ctx.beginPath(); ctx.arc(cx, cy, carW * 2.5, 0, 7); ctx.fill(); }
    // Polizei vorneweg
    drawPolice(ctx, cx + dir * Math.max(30, 120 * Lo.pxm), Lo.laneY(t.d, 1), carL, carW, dir, blinkF);
    ctx.font = `700 10px ${FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(12,15,19,.85)'; ctx.strokeText(t.id, cx - dir * L / 2, cy + carW + 14); ctx.fillStyle = '#ffcf8a'; ctx.fillText(t.id, cx - dir * L / 2, cy + carW + 14);
    hits.push({ x: cx - dir * L / 2, y: cy, r: L / 2, obj: { kind: 'transport', id: t.id } });
  }
  // ---- Schilderbrücken ----
  for (const g of G.gantries) {
    if (g.km < k0 - 0.05 || g.km > k1 + 0.05) continue;
    const xx = x(g.km), d = g.d;
    const y0 = d === 0 ? yMed + med - 3 : Lo.roadTop - 3, y1 = d === 0 ? Lo.roadBot + 3 : yMed + 3;
    const sel = UI.sel && UI.sel.kind === 'gantry' && UI.sel.id === g.id;
    const bw = clamp(lane * 0.95, 9, 20);
    ctx.fillStyle = '#3d4550'; ctx.strokeStyle = sel ? '#f5a524' : '#56606f'; ctx.lineWidth = sel ? 2 : 1;
    ctx.fillRect(xx - bw * 0.3, y0, bw * 0.6, y1 - y0); ctx.strokeRect(xx - bw * 0.3, y0, bw * 0.6, y1 - y0);
    const lanes = lanesAtGantry(g);
    for (let l = 0; l < 4; l++) {
      if (l === 3 && !(tsfAt(d, g.km + (d === 0 ? 0.2 : -0.2)))) continue;
      if (l === 2 && lanes < 3) continue;
      const yy = laneYOf(Lo, d, l), s = (l === 3 ? sh : lane) - 4;
      ctx.fillStyle = '#000'; ctx.fillRect(xx - bw / 2, yy - s / 2, bw, s);
      if (l === 3) { const ts = tsfAt(d, g.km + (d === 0 ? 0.2 : -0.2)); if (G.tsf[ts.id].open) { ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(xx, yy - s * 0.35); ctx.lineTo(xx, yy + s * 0.3); ctx.moveTo(xx - s * 0.25, yy + s * 0.05); ctx.lineTo(xx, yy + s * 0.3); ctx.lineTo(xx + s * 0.25, yy + s * 0.05); ctx.stroke(); } else { ctx.strokeStyle = '#ff3b30'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(xx - s * 0.3, yy - s * 0.3); ctx.lineTo(xx + s * 0.3, yy + s * 0.3); ctx.moveTo(xx + s * 0.3, yy - s * 0.3); ctx.lineTo(xx - s * 0.3, yy + s * 0.3); ctx.stroke(); } continue; }
      if (g.defect === l) { ctx.fillStyle = '#3a1416'; ctx.fillRect(xx - bw / 2, yy - s / 2, bw, s); continue; }
      if (g.closed[l]) { ctx.strokeStyle = '#ff3b30'; ctx.lineWidth = Math.max(1.4, s * 0.12); ctx.beginPath(); ctx.moveTo(xx - s * 0.32, yy - s * 0.35); ctx.lineTo(xx + s * 0.32, yy + s * 0.35); ctx.moveTo(xx + s * 0.32, yy - s * 0.35); ctx.lineTo(xx - s * 0.32, yy + s * 0.35); ctx.stroke(); }
      else if (gEnde(g)) {
        // Aufhebung: weißer Ring mit schrägen Streifen
        const r = Math.min(bw, s) / 2 - 1.5;
        ctx.save(); ctx.beginPath(); ctx.arc(xx, yy, r, 0, 7); ctx.clip();
        ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = Math.max(0.8, r * 0.12);
        for (let k = -2; k <= 2; k++) { const o = k * r * 0.36; ctx.beginPath(); ctx.moveTo(xx - r + o, yy + r + o); ctx.lineTo(xx + r + o, yy - r + o); ctx.stroke(); }
        ctx.restore(); ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = Math.max(0.8, r * 0.1); ctx.beginPath(); ctx.arc(xx, yy, r, 0, 7); ctx.stroke();
      }
      else if (g.limit) { const r = Math.min(bw, s) / 2 - 1; ctx.strokeStyle = '#ff3b30'; ctx.lineWidth = Math.max(1, r * 0.22); ctx.beginPath(); ctx.arc(xx, yy, r, 0, 7); ctx.stroke(); if (r > 5) { ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.max(6, r * 0.95)}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(String(g.limit), xx, yy + r * 0.35); } }
    }
    if (g.warn) {
      // Warnanzeige (rotes Dreieck) auf der Brücke über dem Seitenstreifen bzw. außen daneben
      const hasTsf = !!tsfAt(d, g.km + (d === 0 ? 0.2 : -0.2));
      const wyc = hasTsf ? (d === 0 ? Lo.roadBot + sh * 0.55 : Lo.roadTop - sh * 0.55) : Lo.shY(d);
      const ws = Math.max(9, sh - 3);
      ctx.fillStyle = '#000'; ctx.fillRect(xx - ws / 2, wyc - ws / 2, ws, ws);
      ctx.strokeStyle = '#ff3b30'; ctx.lineWidth = Math.max(1.2, ws * 0.1); ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(xx, wyc - ws * 0.36); ctx.lineTo(xx + ws * 0.38, wyc + ws * 0.32); ctx.lineTo(xx - ws * 0.38, wyc + ws * 0.32); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = '#ffc800'; ctx.font = `800 ${Math.max(6, ws * 0.42)}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(g.warn === 'glaette' ? '❄' : '!', xx, wyc + ws * 0.24);
      const wy = d === 0 ? Lo.roadBot + 6 : Lo.roadTop - 22;
      ctx.font = `800 ${clamp(lane * 0.4, 7, 9)}px ${FONT}`;
      const txt = WARNINGS[g.warn].label.toUpperCase(), tw = ctx.measureText(txt).width + 8;
      ctx.fillStyle = '#000'; ctx.strokeStyle = '#3d4550'; ctx.lineWidth = 1; ctx.fillRect(xx - tw / 2, wy, tw, 15); ctx.strokeRect(xx - tw / 2, wy, tw, 15);
      ctx.fillStyle = '#ffc800'; ctx.textAlign = 'center'; ctx.fillText(txt, xx, wy + 11);
    }
    ctx.font = `9.5px ${MONO}`; ctx.fillStyle = sel ? '#f5a524' : mix('#8a93a3', '#2c3340', light); ctx.textAlign = 'left';
    ctx.fillText(g.id, xx + bw / 2 + 3, d === 0 ? Lo.roadBot + (g.warn ? 34 : 14) : Lo.roadTop - (g.warn ? 26 : 6));
    hits.push({ x: xx, y: (y0 + y1) / 2, r: Math.max(16, (y1 - y0) / 2), obj: { kind: 'gantry', id: g.id } });
  }
  // Schneefall / Nebel
  if (G.weather.type === 'schnee' || G.weather.freezingRain) {
    ctx.fillStyle = G.weather.freezingRain ? 'rgba(180,210,255,.35)' : 'rgba(255,255,255,.55)';
    const t = now / 1000;
    for (let i = 0; i < 220; i++) { const sx = (hash1(i) * W + t * (20 + hash1(i + 5) * 30)) % W, sy = Lo.top + ((hash1(i + 9) * (H - Lo.top) + t * (40 + hash1(i + 3) * 40)) % (H - Lo.top)); ctx.fillRect(sx, sy, 1.6, G.weather.freezingRain ? 4 : 1.6); }
  }
  if (G.weather.fog && MAP.center > NET.fogZone.from - 1 && MAP.center < NET.fogZone.to + 1) { ctx.fillStyle = 'rgba(170,180,190,.18)'; ctx.fillRect(0, Lo.top, W, H - Lo.top); }
  // Nachtdunkel
  if (light < 1) { ctx.fillStyle = `rgba(4,8,16,${(1 - light) * 0.18})`; ctx.fillRect(0, Lo.top, W, H - Lo.top); }
  // Richtungen
  ctx.font = `650 11.5px ${FONT}`; ctx.textAlign = 'left'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(12,15,19,.8)';
  ctx.strokeText('◀ Südheim', 12, Lo.roadTop - 8); ctx.fillStyle = '#e6e9ef'; ctx.fillText('◀ Südheim', 12, Lo.roadTop - 8);
  ctx.strokeText('Nordstadt ▶', 12, Lo.roadBot + 18); ctx.fillText('Nordstadt ▶', 12, Lo.roadBot + 18);
  // Übersichtsband
  drawOverviewBand(ctx, Lo);
}

function drawCar(ctx, cx, cy, L, W, dir, col, brake, light, truck) {
  const x0 = dir > 0 ? cx - L : cx;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x0 + 1, cy - W / 2 + 1, L, W);
  ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x0, cy - W / 2, L, W, Math.min(2, W / 3)); ctx.fill();
  if (!truck && L > 8) { ctx.fillStyle = 'rgba(15,18,24,.75)'; ctx.fillRect(dir > 0 ? x0 + L * 0.52 : x0 + L * 0.2, cy - W * 0.38, L * 0.25, W * 0.76); }
  if (truck && L > 10) { ctx.fillStyle = 'rgba(30,34,40,.5)'; ctx.fillRect(dir > 0 ? x0 + L * 0.8 : x0 + L * 0.02, cy - W / 2, L * 0.18, W); }
  const fx = dir > 0 ? x0 + L : x0, bx = dir > 0 ? x0 : x0 + L;
  const lw = Math.max(1, L * 0.08);
  ctx.fillStyle = '#fff6cf'; ctx.fillRect(fx - (dir > 0 ? lw : 0), cy - W / 2 + 0.5, lw, Math.max(1, W * 0.22)); ctx.fillRect(fx - (dir > 0 ? lw : 0), cy + W / 2 - 0.5 - Math.max(1, W * 0.22), lw, Math.max(1, W * 0.22));
  ctx.fillStyle = brake ? '#ff2d2d' : '#a3161b'; ctx.fillRect(bx - (dir > 0 ? 0 : lw), cy - W / 2 + 0.3, lw, Math.max(1, W * 0.25)); ctx.fillRect(bx - (dir > 0 ? 0 : lw), cy + W / 2 - 0.3 - Math.max(1, W * 0.25), lw, Math.max(1, W * 0.25));
  if (light < 0.6) {
    ctx.fillStyle = 'rgba(255,240,200,.10)'; ctx.beginPath(); ctx.moveTo(fx, cy - W / 2); ctx.lineTo(fx + dir * L * 1.6, cy - W); ctx.lineTo(fx + dir * L * 1.6, cy + W); ctx.lineTo(fx, cy + W / 2); ctx.fill();
    if (brake) { ctx.fillStyle = 'rgba(255,40,40,.16)'; ctx.beginPath(); ctx.arc(bx, cy, W * 1.1, 0, 7); ctx.fill(); }
  }
}
function drawPolice(ctx, cx, cy, L, W, dir, blink) {
  drawCar(ctx, cx, cy, L * 1.05, W, dir, '#e8edf3', false, 1, false);
  ctx.fillStyle = '#2a5db0'; ctx.fillRect(cx - (dir > 0 ? L * 0.6 : -L * 0.4) - L * 0.1, cy - W / 2, L * 0.2, W);
  ctx.fillStyle = blink ? 'rgba(59,130,246,.45)' : 'rgba(59,130,246,.12)'; ctx.beginPath(); ctx.arc(cx - dir * L * 0.5, cy, W * 2.2, 0, 7); ctx.fill();
}
function drawWorkVehicle(ctx, cx, cy, L, W, dir, v, now, light) {
  const blink = Math.floor(now / 300) % 2 === 0;
  const col = v.type === 'streuer' ? '#f59e0b' : v.type === 'kolonne' ? '#f5a524' : '#f5a524';
  drawCar(ctx, cx, cy, L, W, dir, col, false, light, true);
  const x0 = dir > 0 ? cx - L : cx, bx = dir > 0 ? x0 : x0 + L;
  // Warnmarkierung hinten
  ctx.fillStyle = '#c62828'; for (let i = 0; i < 3; i++) ctx.fillRect(bx - (dir > 0 ? 0 : 2), cy - W / 2 + i * W / 3, 2, W / 6);
  // Rundumleuchten
  ctx.fillStyle = blink ? 'rgba(255,176,0,.5)' : 'rgba(255,176,0,.15)'; ctx.beginPath(); ctx.arc(cx - dir * L * 0.3, cy, W * 1.6, 0, 7); ctx.fill();
  // Pfeiltafel bei Absicherung
  if (v.status === 'einsatz' && (v.task.kind === 'sichern' || v.task.kind === 'wartung' || v.task.kind === 'begleit')) {
    ctx.fillStyle = '#111'; ctx.fillRect(bx - (dir > 0 ? 4 : -1), cy - W * 0.9, 3, W * 1.8);
    if (blink) { ctx.fillStyle = 'rgba(255,207,51,.4)'; ctx.beginPath(); ctx.arc(bx, cy, W * 2.4, 0, 7); ctx.fill(); }
    if (v.task.kind === 'wartung') { ctx.fillStyle = '#ff7a00'; for (let i = 1; i <= 5; i++) { ctx.beginPath(); ctx.arc(bx - dir * i * L * 0.7, cy + (i % 2 ? -W * 0.35 : W * 0.35) * 0, 1.8, 0, 7); ctx.fill(); } }
  }
  // Streufächer
  if (v.type === 'streuer' && v.streuAktiv) {
    for (let i = 0; i < 26; i++) { const a = (hash1(i + Math.floor(now / 90)) - 0.5) * 1.5, r = hash1(i * 3 + Math.floor(now / 70)) * W * 2.6; ctx.fillStyle = 'rgba(235,240,248,.75)'; ctx.fillRect(bx - dir * Math.cos(a) * r, cy + Math.sin(a) * r, 1.4, 1.4); }
  }
  if (v.brokenUntil > G.time && blink) { ctx.fillStyle = 'rgba(255,176,0,.5)'; ctx.beginPath(); ctx.arc(cx, cy, W * 1.5, 0, 7); ctx.fill(); }
}
function drawIncidentTop(ctx, Lo, inc, now, carL, carW, light) {
  const { x, lane } = Lo;
  if (inc.type === 'stau' || inc.type === 'glaette' || inc.type === 'nebel') return;
  const dir = inc.d === 0 ? 1 : -1;
  const blink = Math.floor(now / 380) % 2 === 0, blinkF = Math.floor(now / 230) % 2 === 0;
  if (inc.type === 'baustelle') {
    const lo = Math.min(inc.data.from, inc.data.to), hi = Math.max(inc.data.from, inc.data.to);
    if (hi < Lo.k0 || lo > Lo.k1) return;
    for (const l of inc.blocks) { const yy = Lo.laneY(inc.d, l); ctx.fillStyle = 'rgba(245,165,36,.18)'; ctx.fillRect(x(lo), yy - lane / 2, x(hi) - x(lo), lane); }
    for (let km = lo; km < hi; km += 0.02) { if (km < Lo.k0 || km > Lo.k1) continue; const l = Math.min(...inc.blocks); const yy = Lo.laneY(inc.d, l) + (inc.d === 0 ? -lane / 2 : lane / 2); ctx.fillStyle = blink && Math.round(km * 50) % 4 === 0 ? '#ffcf33' : '#e5484d'; ctx.fillRect(x(km), yy - 1.5, 3, 3); }
    for (let i = 0; i < 4; i++) { const km = lo + (hi - lo) * (0.2 + i * 0.2); if (km < Lo.k0 || km > Lo.k1) continue; drawCar(ctx, x(km), Lo.laneY(inc.d, inc.blocks[inc.blocks.length - 1]), carL * 1.6, carW * 1.2, dir, i % 2 ? '#f5a524' : '#e8e8e8', false, light, true); }
    return;
  }
  if (inc.km < Lo.k0 - 0.2 || inc.km > Lo.k1 + 0.2) return;
  const cx = x(inc.km);
  const l0 = inc.blocks.length ? inc.blocks[0] : 3;
  const cy = laneYOf(Lo, inc.d, inc.type === 'panne' && inc.data.shoulder ? 3 : l0);
  const now2 = G.time;
  if (inc.type === 'unfall') {
    inc.blocks.forEach((l, i) => {
      const yy = Lo.laneY(inc.d, l);
      ctx.save(); ctx.translate(cx + dir * i * carL * 0.3, yy); ctx.rotate((hash1(inc.id + i) - 0.5) * 1.2);
      ctx.fillStyle = ['#9aa3ae', '#7a2d2d', '#2f4a6b', '#d9d2c3'][(inc.id + i) % 4]; ctx.fillRect(-carL / 2, -carW / 2, carL, carW); ctx.restore();
      if (blink) { ctx.fillStyle = 'rgba(255,176,0,.35)'; ctx.beginPath(); ctx.arc(cx, yy, carW * 1.3, 0, 7); ctx.fill(); }
    });
    ctx.fillStyle = 'rgba(215,227,239,.8)';
    for (let i = 0; i < 18; i++) ctx.fillRect(cx + (hash1(inc.id * 5 + i) - 0.3) * carL * 3, Lo.laneY(inc.d, inc.blocks[0] || 0) + (hash1(inc.id + i * 7) - 0.5) * lane * Math.max(1, inc.blocks.length), 1.3, 1.3);
    if (inc.phase === 'Reinigung') { ctx.fillStyle = 'rgba(30,30,20,.45)'; ctx.beginPath(); ctx.ellipse(cx, cy, carL * 1.5, lane * 0.4, 0, 0, 7); ctx.fill(); }
    const pol = now2 >= inc.ext.police;
    if (pol && !inc.hidden) drawPolice(ctx, cx + dir * carL * 2.4, Lo.shY(inc.d), carL, carW, dir, blinkF);
    if (inc.ext.rescue && now2 >= inc.ext.rescue && inc.phase !== 'Reinigung') { const ax = cx + dir * carL * 4; const ay = Lo.laneY(inc.d, Math.min(2, (inc.blocks[inc.blocks.length - 1] || 0))); drawCar(ctx, ax, ay, carL * 1.4, carW * 1.15, dir, '#f2f2f2', false, light, true); ctx.fillStyle = '#e5484d'; ctx.fillRect(ax - dir * carL * 0.7 - 1, ay - 1, carL * 1.2, 2); ctx.fillStyle = blinkF ? 'rgba(59,130,246,.45)' : 'rgba(59,130,246,.1)'; ctx.beginPath(); ctx.arc(ax - dir * carL * 0.4, ay, carW * 2.2, 0, 7); ctx.fill(); }
    if (inc.data.hazmat) { ctx.fillStyle = 'rgba(160,200,40,.25)'; ctx.beginPath(); ctx.ellipse(cx + dir * carL, Lo.laneY(inc.d, 1), carL * 3.5, lane * 1.6, 0, 0, 7); ctx.fill(); if (inc.data.fireCalled) drawCar(ctx, cx - dir * carL * 3, Lo.shY(inc.d), carL * 1.8, carW * 1.25, dir, '#c62828', false, light, true); }
    if (inc.phase === 'Bergung') { const tx = cx + dir * carL * 0.2, ty = Lo.laneY(inc.d, inc.blocks[inc.blocks.length - 1] || 0); drawCar(ctx, tx + dir * carL * 1.9, ty, carL * 2.1, carW * 1.15, dir, '#e2e5ea', false, light, true); ctx.fillStyle = '#c45a00'; ctx.fillRect(dir > 0 ? tx + carL * 1.9 - carL * 0.6 : tx - carL * 1.9, ty - carW * 0.55, carL * 0.6, carW * 1.1); if (blink) { ctx.fillStyle = 'rgba(255,176,0,.35)'; ctx.beginPath(); ctx.arc(tx + dir * carL * 1.6, ty, carW * 2, 0, 7); ctx.fill(); } }
    else if (inc.ext.tow && now2 < inc.ext.tow && now2 > inc.ext.tow - 6 * MIN && !inc.hidden) { const tx = cx - dir * carL * 8; drawCar(ctx, tx, Lo.shY(inc.d), carL * 2.1, carW * 1.1, dir, '#e2e5ea', false, light, true); ctx.fillStyle = blink ? 'rgba(255,176,0,.4)' : 'rgba(255,176,0,.1)'; ctx.beginPath(); ctx.arc(tx - dir * carL, Lo.shY(inc.d), carW * 2, 0, 7); ctx.fill(); }
  } else if (inc.type === 'sperrung') {
    // Streifenwagen quer, Leitkegel schräg davor, ggf. Hubschrauber
    const ls = inc.blocks.slice().sort();
    ls.forEach((l, i) => { if (i % 2 === 0 || i === ls.length - 1) drawPolice(ctx, cx - dir * carL * 0.4 * i, Lo.laneY(inc.d, l), carL, carW, dir, blinkF); });
    ctx.fillStyle = '#ff7a00';
    for (let i = 0; i < 9; i++) { const f = i / 8, l = ls[0] + (ls[ls.length - 1] - ls[0] + 1) * f - 0.5; const yy = Lo.laneY(inc.d, 0) + (Lo.laneY(inc.d, 1) - Lo.laneY(inc.d, 0)) * l; ctx.beginPath(); ctx.arc(cx - dir * carL * (2.5 + (1 - f) * 5), yy, 1.8, 0, 7); ctx.fill(); }
    if (inc.data.heli) {
      const hx = cx + dir * carL * 3.5, hy = (Lo.laneY(inc.d, 0) + Lo.laneY(inc.d, Math.max(...ls))) / 2;
      ctx.fillStyle = '#f2c230'; ctx.beginPath(); ctx.ellipse(hx, hy, carL * 0.9, carW * 0.55, 0, 0, 7); ctx.fill();
      ctx.fillRect(hx + dir * carL * 0.6, hy - 1.2, dir * carL * 1.1, 2.4);
      ctx.strokeStyle = 'rgba(30,30,30,.7)'; ctx.lineWidth = 1.6; const a = now / 60;
      ctx.beginPath(); for (let k = 0; k < 4; k++) { const ang = a + k * Math.PI / 2; ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(ang) * carL * 1.4, hy + Math.sin(ang) * carL * 1.4); } ctx.stroke();
      ctx.font = `800 9px ${FONT}`; ctx.fillStyle = '#ffcf33'; ctx.textAlign = 'center'; ctx.fillText('H', hx, hy + 3);
    }
  } else if (inc.type === 'panne') {
    drawCar(ctx, cx, cy, carL, carW, dir, '#5a626d', false, light, false);
    if (blink) { ctx.fillStyle = 'rgba(255,176,0,.55)'; ctx.beginPath(); ctx.arc(cx - dir * carL, cy, carW * 0.9, 0, 7); ctx.arc(cx, cy, carW * 0.9, 0, 7); ctx.fill(); }
    ctx.strokeStyle = '#ff2a1a'; ctx.lineWidth = 1.5; const tx = cx - dir * carL * 6; ctx.beginPath(); ctx.moveTo(tx, cy - 4); ctx.lineTo(tx + 4, cy + 3); ctx.lineTo(tx - 4, cy + 3); ctx.closePath(); ctx.stroke();
  } else if (inc.type === 'wild') {
    ctx.fillStyle = inc.data.what === 'Wildschwein' ? '#3b2e25' : '#8a5a34';
    ctx.beginPath(); ctx.ellipse(cx, cy, carL * 0.35, carW * 0.3, 0.3, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(cx + carL * 0.3, cy - carW * 0.2, carW * 0.18, 0, 7); ctx.fill();
  } else if (inc.type === 'gegenstand') {
    if (inc.data.what === 'umgestürzter Baum') {
      const y0 = Lo.laneY(inc.d, 2) + (inc.d === 0 ? lane * 0.6 : -lane * 0.6), y1 = Lo.laneY(inc.d, Math.min(...inc.blocks)) - (inc.d === 0 ? lane * 0.4 : -lane * 0.4);
      ctx.strokeStyle = '#4a3423'; ctx.lineWidth = Math.max(3, carW * 0.5); ctx.beginPath(); ctx.moveTo(cx - carL, y0); ctx.lineTo(cx + carL * 0.5, y1); ctx.stroke();
      ctx.fillStyle = '#1e3a24'; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(cx + carL * 0.4 + (hash1(i) - 0.5) * carL, y1 + (hash1(i + 3) - 0.5) * lane, carW * 0.6, 0, 7); ctx.fill(); }
    } else { ctx.fillStyle = '#9a7b4f'; ctx.fillRect(cx - carL * 0.3, cy - carW * 0.35, carL * 0.6, carW * 0.7); ctx.strokeStyle = '#6b5233'; ctx.lineWidth = 1; ctx.strokeRect(cx - carL * 0.3, cy - carW * 0.35, carL * 0.6, carW * 0.7); }
  } else if (inc.type === 'falschfahrer') {
    const yy = Lo.laneY(inc.d, 0);
    drawCar(ctx, cx, yy, carL, carW, -dir, '#c9ced6', false, light, false);
    ctx.fillStyle = blink ? 'rgba(239,68,68,.5)' : 'rgba(239,68,68,.15)'; ctx.beginPath(); ctx.arc(cx, yy, carW * 2.4, 0, 7); ctx.fill();
    ctx.font = `800 10px ${FONT}`; ctx.fillStyle = '#ff8a80'; ctx.textAlign = 'center'; ctx.fillText('FALSCHFAHRER', cx, yy - carW - 6);
  } else if (inc.type === 'tunnelbrand') {
    const yy = Lo.laneY(inc.d, 1);
    if (inc.phase === 'Brand' || inc.phase === 'Löscharbeiten') {
      ctx.fillStyle = blinkF ? 'rgba(255,120,30,.65)' : 'rgba(255,60,20,.5)'; ctx.beginPath(); ctx.arc(cx, yy, carW * 1.4, 0, 7); ctx.fill();
      for (let i = 0; i < 10; i++) { ctx.fillStyle = `rgba(90,90,95,${0.35 - i * 0.03})`; ctx.beginPath(); ctx.arc(cx + dir * i * carL * 0.7 + Math.sin(now / 400 + i) * 3, yy - i * 1.5, carW * (1 + i * 0.25), 0, 7); ctx.fill(); }
    }
    drawCar(ctx, cx, yy, carL * 2.5, carW * 1.1, dir, '#4a4a4a', false, light, true);
    if (now2 >= inc.ext.fire) { drawCar(ctx, cx - dir * carL * 4, Lo.laneY(inc.d, 0), carL * 2, carW * 1.25, dir, '#c62828', false, light, true); ctx.fillStyle = blinkF ? 'rgba(59,130,246,.45)' : 'rgba(59,130,246,.1)'; ctx.beginPath(); ctx.arc(cx - dir * carL * 5, Lo.laneY(inc.d, 0), carW * 2.2, 0, 7); ctx.fill(); }
  } else if (inc.type === 'wartung' && inc.phase === 'Arbeiten') {
    const yy = Lo.laneY(inc.d, inc.data.lane);
    ctx.fillStyle = 'rgba(245,165,36,.15)'; ctx.fillRect(Math.min(cx, cx - dir * carL * 6), yy - lane / 2, carL * 6, lane);
    ctx.fillStyle = '#ff7a00'; for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(cx - dir * carL * (0.5 + i * 0.8), yy + (inc.d === 0 ? -1 : 1) * lane * 0.42, 1.8, 0, 7); ctx.fill(); }
  }
  if (!inc.hidden) Lo && MAP.hits.push({ x: cx, y: cy, r: Math.max(14, carL), obj: { kind: 'inc', id: inc.id } });
}
function drawOverviewBand(ctx, Lo) {
  const W = MAP.W;
  ctx.fillStyle = '#12151b'; ctx.fillRect(0, 40, W, 50);
  ctx.strokeStyle = '#232833'; ctx.beginPath(); ctx.moveTo(0, 90.5); ctx.lineTo(W, 90.5); ctx.stroke();
  const ox = (km) => 110 + km * ((W - 140) / 40);
  ctx.font = `10.5px ${FONT}`; ctx.fillStyle = '#8a93a3'; ctx.textAlign = 'left'; ctx.fillText('Übersicht', 14, 64);
  for (const d of [1, 0]) for (let j = 0; j < 40; j++) { const c = G.cells[d][j]; const km = d === 0 ? j : 39 - j; ctx.fillStyle = c.open === 0 ? '#7a1020' : speedCol(c.k > 2 ? c.v : 130); ctx.fillRect(ox(km) + 0.5, d ? 52 : 61, (W - 140) / 40 - 1, 6); }
  for (const j of NET.junctions) { if (j.end) continue; ctx.strokeStyle = '#3a4250'; ctx.beginPath(); ctx.moveTo(ox(j.km), 49); ctx.lineTo(ox(j.km), 71); ctx.stroke(); ctx.fillStyle = '#5b6474'; ctx.font = `9px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(j.short, ox(j.km), 82); }
  for (const inc of knownIncidents()) { if (['stau', 'glaette', 'nebel'].includes(inc.type) || (inc.type === 'wartung' && inc.phase === 'offen')) continue; ctx.fillStyle = INC_TYPES[inc.type].prio <= 2 ? '#e5484d' : inc.type === 'wartung' || inc.type === 'baustelle' ? '#3b82f6' : '#f59e0b'; ctx.strokeStyle = '#0c0e12'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(ox(inc.km), 60, 4, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.fillStyle = 'rgba(245,165,36,.1)'; ctx.strokeStyle = '#f5a524'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(ox(Lo.k0), 46, Math.max(4, ox(Lo.k1) - ox(Lo.k0)), 28, 3); ctx.fill(); ctx.stroke();
  MAP.band = { ox, y0: 40, y1: 90 };
}

// ---------- Hauptschleife ----------
function mapRender(realNow) {
  if (!G || !MAP.cv || UI.page !== 'lage') return;
  const dtReal = MAP.lastReal ? Math.min(0.1, (realNow - MAP.lastReal) / 1000) : 0;
  MAP.lastReal = realNow;
  if (!MAP.W || MAP.cv.width !== MAP.W * MAP.dpr) mapResize();
  const ctx = MAP.ctx;
  MAP.hits = [];
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, MAP.cv.width, MAP.cv.height);
  if (MAP.mode === 'geo') drawGeo(ctx, realNow); else drawTop(ctx, realNow);
}

// ---------- Bedienung ----------
function mapHit(mx, my) {
  let best = null, bd = 1e9;
  for (const h of MAP.hits) { const d = Math.hypot(h.x - mx, h.y - my); if (d < h.r && d < bd) { bd = d; best = h.obj; } }
  return best;
}
function mapLocal(e) { const r = MAP.cv.getBoundingClientRect(); return { mx: e.clientX - r.left, my: e.clientY - r.top }; }
function mapInspect(km) { MAP.mode = 'top'; if (MAP.span > 2.5) MAP.span = 1.2; mapFocus(km); }
function mapFocus(km) { MAP.center = clamp(km, MAP.span / 2, 40 - MAP.span / 2); }
function mapZoom(dirIn) {
  if (MAP.mode === 'geo') { if (dirIn > 0) mapInspect(MAP.mouse && MAP.mouse.km != null ? MAP.mouse.km : 20); return; }
  let i = MAP.spans.indexOf(MAP.span); if (i < 0) i = 1;
  if (dirIn > 0) i = Math.max(0, i - 1);
  else { if (i === MAP.spans.length - 1) { MAP.mode = 'geo'; return; } i++; }
  MAP.span = MAP.spans[i]; mapFocus(MAP.center);
}
function mapWheel(e) {
  e.preventDefault();
  const { mx, my } = mapLocal(e);
  const now = performance.now();
  if (now - (MAP.lastWheel || 0) < 220) return;
  MAP.lastWheel = now;
  if (MAP.mode === 'geo') {
    if (e.deltaY < 0) { const T = geoTransform(); const n = geoNearestKm((mx - T.ox) / T.s, (my - T.oy) / T.s); mapInspect(n.km); }
    return;
  }
  if (e.deltaY < 0) { const Lo = topLayout(); const km = Lo.k0 + mx / MAP.W * MAP.span; mapZoom(1); mapFocus(km + (MAP.center - km) * 0); }
  else mapZoom(-1);
}
function mapPointerDown(e) {
  if (e.button !== 0) return;
  const { mx, my } = mapLocal(e);
  const hit = mapHit(mx, my);
  if (hit) {
    if (hit.kind === 'cam') { UI.camSel = hit.id; UI.page = 'funk'; showPage(); refreshUI(); return; }
    UI.sel = hit; if (hit.kind === 'inc') { const i = incById(hit.id); if (i) i.seen = true; }
    refreshUI(); return;
  }
  if (MAP.mode === 'geo') {
    const T = geoTransform(); const n = geoNearestKm((mx - T.ox) / T.s, (my - T.oy) / T.s);
    if (n.dist < 40) mapInspect(n.km);
    refreshUI(); return;
  }
  if (MAP.band && my >= MAP.band.y0 && my <= MAP.band.y1) { const km = (mx - 110) / ((MAP.W - 140) / 40); mapFocus(km); return; }
  MAP.drag = { x: mx, c: MAP.center };
}
function mapPointerMove(e) {
  const { mx, my } = mapLocal(e);
  if (MAP.drag && MAP.mode === 'top') { mapFocus(MAP.drag.c - (mx - MAP.drag.x) / MAP.W * MAP.span); return; }
  const hit = mapHit(mx, my);
  MAP.cv.style.cursor = hit ? 'pointer' : MAP.mode === 'top' ? 'grab' : 'default';
  const tip = $('tooltip');
  let km = null, dist = 0, d = null;
  if (MAP.mode === 'geo') { const T = geoTransform(); const n = geoNearestKm((mx - T.ox) / T.s, (my - T.oy) / T.s); km = n.km; dist = n.dist; }
  else { const Lo = topLayout(); if (my > Lo.top) { km = Lo.k0 + mx / MAP.W * MAP.span; d = my < Lo.yMed + Lo.med / 2 ? 1 : 0; } }
  MAP.mouse = { mx, my, km, dist, hit };
  if (hit) {
    let t = '';
    if (hit.kind === 'gantry') { const g = gantryById(hit.id); t = `<b>Schilderbrücke ${g.id}</b><br>${NET.dirs[g.d].name}, ${fmtKm(g.km)}<br><span class="sub">Klick zum Schalten</span>`; }
    if (hit.kind === 'inc') { const i = incById(hit.id); if (i) t = `<b>#${i.id} ${esc(incTitle(i))}</b><br>${esc(i.phase)}`; }
    if (hit.kind === 'veh') { const v = G.vehicles.find((x) => x.id === hit.id); if (v) t = `<b>${v.id}</b> ${esc(vehStatusText(v))}`; }
    if (hit.kind === 'cam') t = `<b>Kamera ${hit.id}</b><br><span class="sub">Klick: Bild öffnen</span>`;
    if (hit.kind === 'transport') t = `<b>Sondertransport ${hit.id}</b>`;
    if (hit.kind === 'tunnel') t = '<b>Tunnel Haldenberg</b>';
    if (hit.kind === 'depot') t = `<b>${NET.depot.name}</b>`;
    showTip(t, mx, my);
  } else if (km != null && (MAP.mode === 'top' || dist < 30)) {
    const dd = d != null ? [d] : [0, 1];
    const r = G.road[Math.floor(clamp(km, 0, 39.9))];
    const surf = r.glatt ? '<b class="ice">Glätte</b>' : r.snow > 0.8 && r.treatedUntil <= G.time ? 'Schnee auf der Fahrbahn' : r.treatedUntil > G.time ? 'gestreut' : r.wet > 0.3 ? 'nass' : 'trocken';
    let t = `<b>${fmtKm(km)}</b> · ${surf}`;
    for (const di of dd) { const c = G.cells[di][cellOf(di, km)]; t += `<br>${NET.dirs[di].short}: ${Math.round(c.v)} km/h · ${Math.round(c.q)} Fz/h · ${c.open}/${c.lanes} offen`; }
    showTip(t, mx, my);
  } else tip.style.display = 'none';
}
function showTip(html, mx, my) {
  const tip = $('tooltip');
  tip.innerHTML = html; tip.style.display = 'block';
  tip.style.left = Math.min(mx + 14, MAP.W - 270) + 'px'; tip.style.top = Math.min(my + 14, MAP.H - 80) + 'px';
}
function updateMapUI() {
  let h = '';
  if (MAP.mode === 'geo') {
    h += `<div class="mapbar">${['verkehr', 'wetter', 'kameras', 'technik'].map((k) => `<button class="${UI.layers[k] ? 'on' : ''}" data-act="layer" data-v="${k}">${{ verkehr: 'Verkehr', wetter: 'Wetter', kameras: 'Kameras', technik: 'Technik' }[k]}</button>`).join('')}</div>`;
    h += `<div class="maphint">Mausrad oder Klick auf die Strecke = untersuchen</div>`;
  } else {
    const k0 = MAP.center - MAP.span / 2, k1 = MAP.center + MAP.span / 2;
    const jn = NET.junctions.reduce((a, j) => Math.abs(j.km - MAP.center) < Math.abs(a.km - MAP.center) ? j : a);
    h += `<div class="crumb"><button class="btn sm" data-act="mapback">◀ Karte</button><span class="sub">›</span><b>Abschnitt ${esc(jn.short)}</b><span class="sub">${kmS(k0)} – ${kmS(k1)} · beide Richtungen</span><span class="tag amber">Draufsicht</span>
      <button class="btn sm" data-act="mappan" data-v="-1">◀</button><button class="btn sm" data-act="mappan" data-v="1">▶</button>
      <span class="sub" style="margin-left:auto">Ziehen = verschieben · Mausrad = zoomen · Klick auf Schilderbrücke = schalten</span></div>`;
  }
  h += `<div class="zoom"><button data-act="mapzoom" data-v="1" title="Hineinzoomen">+</button><button data-act="mapzoom" data-v="-1" title="Herauszoomen">−</button></div>`;
  setHTML('mapui', h);
}
