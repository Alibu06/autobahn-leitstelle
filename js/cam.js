'use strict';
// Kamerabilder aus der Simulation: echte Perspektive (SVG), Fahrbahnzustand, Verkehr, Einsätze, Wetter

const CAMV = { pan: 0, zoom: 1, flip: false, lastMain: 0, lastThumbs: 0, lastReal: 0 };
const CAM_W = 960, CAM_H = 540, THUMB_W = 320, THUMB_H = 180;

function hexRGB(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mixC(a, b, t) {
  t = clamp(t, 0, 1);
  const A = hexRGB(a), B = hexRGB(b);
  return '#' + A.map((v, i) => Math.round(v * (1 - t) + B[i] * t).toString(16).padStart(2, '0')).join('');
}
function n1(x) { return Math.round(x * 10) / 10; }
function nh(x) { return Math.max(0, Math.round(x * 10) / 10); }

// Fahrbahnoberfläche in Worten (für Einblendung und Funk)
function surfaceWord(km) {
  const s = surfaceAt(km);
  if (inTunnel(km)) return 'TROCKEN';
  if (s.glatt) return 'GLATT';
  if (s.cover > 0.45) return 'SCHNEEBEDECKT';
  if (s.treated) return s.wet > 0.3 ? 'GESTREUT, NASS' : 'GESTREUT';
  if (s.wet > 0.3) return 'NASS';
  return 'TROCKEN';
}

function camScene(cam, W, H, o) {
  const id = o.uid;
  const thumb = !!o.thumb;
  const now = o.now || 0;
  const dv = o.flip ? 1 - cam.d : cam.d;
  const sgn = dv === 0 ? 1 : -1;
  const Ld = daylight(G.time);
  const w = G.weather;
  const tunnel = inTunnel(cam.km);
  const sc = W / 640;
  const hz = H * 0.40;
  const cx = W * 0.5 - (o.pan || 0) * W * 1.1;
  const f = W * 0.95 * (o.zoom || 1);
  const camH = tunnel ? 5 : 9;
  const nCam = G.cells[dv][cellOf(dv, clamp(cam.km + sgn * 0.1, 0.01, 39.99))].lanes;
  const camX = tunnel ? 4.6 : nCam * 3.75 * 0.58;
  const P = (x, z, y = 0) => [cx + (x - camX) * f / z, hz + (camH - y) * f / z];
  const pts = (a) => a.map((p) => n1(p[0]) + ',' + n1(p[1])).join(' ');
  const zOf = (km) => (km - cam.km) * sgn * 1000;
  const kmAt = (z) => cam.km + sgn * z / 1000;
  const kmC = (km) => clamp(km, 0.01, 39.99);
  const nAt = (dir, km) => G.cells[dir][cellOf(dir, kmC(km))].lanes;
  const xLf = (dir, lf, n) => { const xr = 1.875 + (n - 1) * 3.75; const v = lf <= n - 1 ? 1.875 + lf * 3.75 : xr + (n * 3.75 + 1.5 - xr) * (lf - (n - 1)) / (3 - (n - 1)); return dir === dv ? v : -5.2 - (v); };
  const xOf = (dir, lane, n) => dir === dv ? (lane === 3 ? n * 3.75 + 1.5 : 1.875 + lane * 3.75) : (lane === 3 ? -5.2 - n * 3.75 - 1.5 : -5.2 - 1.875 - lane * 3.75);
  const C = (night, day) => mixC(night, day, Ld);
  const blink = Math.floor(now / 420) % 2 === 0, blinkF = Math.floor(now / 240) % 2 === 0;
  const snowing = w.type === 'schnee' && !tunnel;
  const raining = (w.type === 'regen' || w.freezingRain) && !tunnel;
  const winterLand = G.settings.winter || w.temp < 1;
  const Z0 = tunnel ? 6 : 8, Z1 = 900;

  // Farben
  const asphaltDry = C('#1d2127', '#4d525a'), asphaltWet = C('#0e1013', '#25282d');
  const snowC = C('#7a8597', '#e2e8ee'), slushC = C('#4b5360', '#9aa3ae');
  const markC = C('#c5cad2', '#f1f3f6');
  const hazeC = tunnel ? '#1a1712' : C('#262d3a', w.type === 'klar' ? '#c9d6e4' : '#b7bfc9');

  let s = `<defs>
    <linearGradient id="${id}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C('#070b12', w.type === 'klar' ? '#6c93c4' : '#8a94a1')}"/><stop offset=".75" stop-color="${C('#18202d', w.type === 'klar' ? '#a9c2df' : '#b3bac4')}"/><stop offset="1" stop-color="${C('#2a3140', '#ccd2d9')}"/></linearGradient>
    <linearGradient id="${id}land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${winterLand ? C('#455063', '#c3cbd5') : C('#1c241c', '#55624a')}"/><stop offset="1" stop-color="${winterLand ? C('#77849a', '#eef2f6') : C('#2a332a', '#6d7a5c')}"/></linearGradient>
    <radialGradient id="${id}red"><stop offset="0" stop-color="#ff5040"/><stop offset=".25" stop-color="#ff2a1a" stop-opacity=".55"/><stop offset="1" stop-color="#ff2a1a" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}white"><stop offset="0" stop-color="#ffffff"/><stop offset=".2" stop-color="#fff4d6" stop-opacity=".6"/><stop offset="1" stop-color="#fff4d6" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}amber"><stop offset="0" stop-color="#ffd27a"/><stop offset=".3" stop-color="#ffa000" stop-opacity=".55"/><stop offset="1" stop-color="#ffa000" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}blue"><stop offset="0" stop-color="#b9d4ff"/><stop offset=".3" stop-color="#2f6bff" stop-opacity=".6"/><stop offset="1" stop-color="#2f6bff" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}fire"><stop offset="0" stop-color="#fff2a8"/><stop offset=".3" stop-color="#ff8a1a" stop-opacity=".8"/><stop offset="1" stop-color="#ff3a00" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}glow" cx=".5" cy="1" r=".9"><stop offset="0" stop-color="#ff9e4a" stop-opacity="${0.18 * (1 - Ld)}"/><stop offset="1" stop-color="#ff9e4a" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}vig" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${0.75 - Ld * 0.35}"/></radialGradient>
    <linearGradient id="${id}refR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff3020" stop-opacity=".6"/><stop offset="1" stop-color="#ff3020" stop-opacity="0"/></linearGradient>
    <linearGradient id="${id}refW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff2c8" stop-opacity=".5"/><stop offset="1" stop-color="#fff2c8" stop-opacity="0"/></linearGradient>
    <linearGradient id="${id}ice" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#cfe8ff" stop-opacity=".05"/><stop offset=".45" stop-color="#e8f4ff" stop-opacity=".38"/><stop offset=".6" stop-color="#cfe8ff" stop-opacity=".12"/><stop offset="1" stop-color="#cfe8ff" stop-opacity=".3"/></linearGradient>
    <linearGradient id="${id}haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hazeC}" stop-opacity=".95"/><stop offset="1" stop-color="${hazeC}" stop-opacity="0"/></linearGradient>
    <linearGradient id="${id}smoke" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2a2c" stop-opacity=".95"/><stop offset="1" stop-color="#2a2a2c" stop-opacity="0"/></linearGradient>
    <filter id="${id}blur"><feGaussianBlur stdDeviation="${1.2 * sc}"/></filter>
    ${thumb ? '' : `<filter id="${id}grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="${Math.floor(now / 450) % 97}"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .55  0 0 0 0 .6  0 0 0 .22 0"/></filter>`}
    <pattern id="${id}scan" width="4" height="3" patternUnits="userSpaceOnUse"><rect width="4" height="1" fill="#000" opacity=".18"/></pattern>
  </defs>`;
  const quad = (x0, x1, za, zb, fill, op = 1) => { zb = zb * 1.025 + 0.05; s += `<polygon points="${pts([P(x0, za), P(x1, za), P(x1, zb), P(x0, zb)])}" fill="${fill}"${op < 1 ? ` opacity="${n1(op * 100) / 100}"` : ''}/>`; };

  // ---------- Hintergrund ----------
  if (tunnel) {
    s += `<rect width="${W}" height="${H}" fill="#0d0c0a"/>`;
  } else {
    s += `<rect width="${W}" height="${H}" fill="url(#${id}sky)"/>`;
    s += `<rect x="0" y="${n1(hz - H * .35)}" width="${W}" height="${nh(H * .5)}" fill="url(#${id}glow)"/>`;
    const seed = cam.km * 7.3 + dv * 3.1;
    let hill = `M0 ${n1(hz)}`;
    for (let i = 0; i <= 24; i++) { const x = i * W / 24; hill += ` L${n1(x)} ${n1(hz - (8 + 10 * Math.sin(i / 24 * 5 + seed) + hash1(seed + i) * 6) * sc)}`; }
    s += `<path d="${hill} L${W} ${n1(hz)} Z" fill="${C('#0d1218', winterLand ? '#8f99a5' : '#5d6672')}"/>`;
    let trees = '';
    for (let i = 0; i < 200; i++) { const x = -10 + i * 4 * sc; if (x > W + 10) break; const th = (6 + hash1(seed * 3 + i) * 16) * sc; trees += `M${n1(x)} ${n1(hz)} l${n1(th * .28)} ${n1(-th)} l${n1(th * .28)} ${n1(th)} Z `; }
    s += `<path d="${trees}" fill="${C('#0a0f13', '#3b4a45')}"/>`;
    s += `<rect x="0" y="${n1(hz)}" width="${W}" height="${nh(H - hz)}" fill="url(#${id}land)"/>`;
  }

  // ---------- Fahrbahn in Abschnitten ----------
  const segs = [];
  for (let z = Z0; z < Z1;) { const z2 = Math.min(Z1, z * 1.09 + 1); segs.push([z, z2]); z = z2; }
  const trackOp = (dir, lane, km) => { const c = G.cells[dir][cellOf(dir, kmC(km))]; const kl = c.k / Math.max(1, c.lanes); return clamp(0.3 + kl / 25 - (lane === 0 && c.lanes === 3 ? 0.25 : 0), 0.15, 0.95); };
  for (const [za, zb] of segs) {
    const km = kmAt((za + zb) / 2);
    if (km < -0.2 || km > 40.2) continue;
    const k = kmC(km), r = G.road[Math.floor(k)], su = surfaceAt(k);
    const n = nAt(dv, k), no = nAt(1 - dv, k);
    const wetish = su.wet > 0.3 || su.treated;
    const base = tunnel ? C('#2a2a2a', '#2a2a2a') : wetish ? asphaltWet : asphaltDry;
    const roadCol = mixC(base, snowC, su.cover);
    const R = n * 3.75;
    const works = inWorks(k);
    // eigene Fahrbahn
    quad(-1.2, R, za, zb, roadCol);
    // Seitenstreifen: geräumter Schnee/Matsch landet am Rand
    const sec = tsfAt(dv, k), tsfOpen = sec && G.tsf[sec.id] && G.tsf[sec.id].open;
    let shCol = roadCol;
    if (!tunnel) {
      if (su.treated) shCol = mixC(asphaltWet, slushC, tsfOpen ? 0.25 : clamp(0.3 + r.snow * 0.35, 0.3, 0.85));
      else shCol = mixC(base, snowC, Math.max(su.cover, tsfOpen ? su.cover : clamp(r.snow / 1.6, 0, 1)));
    }
    quad(R, R + 3, za, zb, shCol);
    if (!tunnel) {
      // Mittelstreifen und Gegenfahrbahn
      quad(-4.5, -1.2, za, zb, winterLand ? C('#5d6878', '#c9d0d9') : C('#1c241c', '#4f5d45'));
      quad(-5.2 - no * 3.75, -4.5, za, zb, roadCol);
      quad(-5.2 - no * 3.75 - 3, -5.2 - no * 3.75, za, zb, shCol);
      // Matsch an den Rändern und zwischen den Fahrstreifen (gestreut + Schnee)
      if (su.treated && (r.snow > 0.08 || snowing)) {
        quad(-1.2, 0.35, za, zb, slushC, 0.85);
        quad(-5.9, -4.5, za, zb, slushC, 0.85);
        for (let i = 1; i < n; i++) quad(i * 3.75 - 0.45, i * 3.75 + 0.45, za, zb, slushC, 0.42);
        for (let i = 1; i < no; i++) quad(-5.2 - i * 3.75 - 0.45, -5.2 - i * 3.75 + 0.45, za, zb, slushC, 0.42);
        quad(R - 0.55, R, za, zb, slushC, 0.7);
      }
      // Reifenspuren im Schnee
      if (su.cover > 0.25) {
        const tc = mixC(asphaltWet, slushC, 0.35);
        for (let l = 0; l < n; l++) { const xl = 1.875 + l * 3.75, op = trackOp(dv, l, k) * su.cover; quad(xl - 1.05, xl - 0.55, za, zb, tc, op); quad(xl + 0.55, xl + 1.05, za, zb, tc, op); }
        for (let l = 0; l < no; l++) { const xl = -5.2 - 1.875 - l * 3.75, op = trackOp(1 - dv, l, k) * su.cover; quad(xl - 1.05, xl - 0.55, za, zb, tc, op); quad(xl + 0.55, xl + 1.05, za, zb, tc, op); }
      }
      // Glätte: spiegelnder Glanz
      if (su.glatt) { quad(-1.2, R + 3, za, zb, `url(#${id}ice)`, 0.9); quad(-5.2 - no * 3.75 - 3, -4.5, za, zb, `url(#${id}ice)`, 0.8); }
    }
    // Randlinien (verschwinden unter Schnee)
    const mop = 0.85 * Math.pow(1 - su.cover, 1.6) * (su.treated && r.snow > 0.3 ? 0.65 : 1);
    if (mop > 0.04) {
      const mc = works ? '#f2c200' : markC;
      quad(-0.98, -0.82, za, zb, mc, mop); quad(R - 0.08, R + 0.08, za, zb, mc, mop);
      if (!tunnel) { quad(-4.98, -4.82, za, zb, markC, mop); quad(-5.2 - no * 3.75 - 0.08, -5.2 - no * 3.75 + 0.08, za, zb, markC, mop); }
    }
  }
  // Leitlinien (6 m Strich, 12 m Lücke), fest an der Strecke verankert
  {
    const startAbs = cam.km * 1000;
    for (let a = Math.floor((startAbs + sgn * Z0) / 18) * 18 - 36; Math.abs(a - startAbs) < 420; a += sgn * 18) {
      const z1 = (a - startAbs) * sgn, z2 = z1 + 6;
      if (z1 < Z0 || z2 > 420) continue;
      const k = kmC(kmAt(z1)), su = surfaceAt(k), r = G.road[Math.floor(k)];
      const mop = 0.8 * Math.pow(1 - su.cover, 1.6) * (su.treated && r.snow > 0.3 ? 0.55 : 1);
      if (mop < 0.04) continue;
      const n = nAt(dv, k), no = nAt(1 - dv, k), mc = inWorks(k) ? '#f2c200' : markC;
      for (let i = 1; i < n; i++) quad(i * 3.75 - 0.08, i * 3.75 + 0.08, z1, z2, mc, mop);
      if (!tunnel) for (let i = 1; i < no; i++) quad(-5.2 - i * 3.75 - 0.08, -5.2 - i * 3.75 + 0.08, z1, z2, markC, mop);
    }
  }

  // ---------- Ränder: Schneewälle, Schutzplanke, Leitpfosten ----------
  if (!tunnel) {
    const snowAmt = clamp(G.road.reduce((a, r) => a + r.snow, 0) / 40 / 2 + (winterLand ? 0.4 : 0), 0, 1);
    if (snowAmt > 0.1) {
      const pile = (x0, x1, salt) => {
        const a = [], b = [];
        for (let z = Z0; z <= Z1; z = z * 1.08 + 0.5) { const am = Math.floor((cam.km * 1000 + sgn * z) / 6); a.push(P(x0 + hash1(am + salt) * 0.4, z, 0.15 + hash1(am * 3 + salt) * 0.35 * snowAmt)); b.unshift(P(x1 + hash1(am + salt + 5) * 0.6, z)); }
        s += `<polygon points="${pts(a.concat(b))}" fill="${mixC(slushC, snowC, 0.6)}" opacity=".9"/>`;
      };
      const R = nCam * 3.75;
      pile(R + 3.1, R + 5.4, 1); pile(-4.3, -1.5, 7);
      const ro = nAt(1 - dv, cam.km);
      pile(-5.2 - ro * 3.75 - 5.3, -5.2 - ro * 3.75 - 3.1, 13);
    }
    // Schutzplanke Mittelstreifen
    const top = [], bot = [];
    for (let z = Z0; z <= Z1; z *= 1.1) { top.push(P(-2.85, z, 0.75)); bot.unshift(P(-2.85, z, 0.45)); }
    s += `<polygon points="${pts(top.concat(bot))}" fill="${C('#a9b2bd', '#c7cdd4')}" opacity=".8"/>`;
    for (let a = Math.ceil((cam.km * 1000) / 4) * 4; Math.abs(a - cam.km * 1000) < 300; a += sgn * 4) {
      const z = (a - cam.km * 1000) * sgn; if (z < Z0 + 1) continue;
      const p = P(-2.85, z), q = P(-2.85, z, 0.75);
      s += `<line x1="${n1(p[0])}" y1="${n1(p[1])}" x2="${n1(q[0])}" y2="${n1(q[1])}" stroke="#7b8592" stroke-width="${nh(Math.max(.5, 1.5 * f / z / 40))}"/>`;
    }
    // Leitpfosten rechts (alle 50 m)
    for (let a = Math.ceil(cam.km * 1000 / 50) * 50 - 100; Math.abs(a - cam.km * 1000) < 500; a += sgn * 50) {
      const z = (a - cam.km * 1000) * sgn; if (z < 10) continue;
      const n = nAt(dv, kmAt(z));
      const p = P(n * 3.75 + 3.6, z), hgt = 1.0 * f / z;
      s += `<rect x="${n1(p[0] - hgt * .05)}" y="${n1(p[1] - hgt)}" width="${nh(Math.max(1, hgt * .1))}" height="${nh(hgt)}" fill="#e8ecf0"/><rect x="${n1(p[0] - hgt * .05)}" y="${n1(p[1] - hgt * .8)}" width="${nh(Math.max(1, hgt * .1))}" height="${nh(hgt * .15)}" fill="#ff9a3c"/>`;
    }
  } else {
    // Tunnel: Wände, Decke, Leuchtbänder
    const fault = G.faults.some((x) => !x.fixed && x.kind === 'tunnel' && x.d === dv);
    const lightK = fault ? 0.45 : 1;
    const wl = -1.6, wr = 2 * 3.75 + 1.4, ceil = 5.6;
    const wallL = [], wallR = [], ceilP = [];
    const zEnd = Math.min(Z1, Math.max(30, zOf(dv === 0 ? NET.tunnel.to : NET.tunnel.from)));
    s += `<polygon points="${pts([P(wl, Z0, 0), P(wl, zEnd, 0), P(wl, zEnd, ceil), P(wl, Z0, ceil)])}" fill="${mixC('#1a1813', '#8d8a80', 0.5 * lightK)}"/>`;
    s += `<polygon points="${pts([P(wr, Z0, 0), P(wr, zEnd, 0), P(wr, zEnd, ceil), P(wr, Z0, ceil)])}" fill="${mixC('#1a1813', '#9c998f', 0.5 * lightK)}"/>`;
    s += `<polygon points="${pts([P(wl, Z0, ceil), P(wr, Z0, ceil), P(wr, zEnd, ceil), P(wl, zEnd, ceil)])}" fill="#14130f"/>`;
    // Ausfahrt-Portal: helles Loch
    const pe = [P(wl, zEnd, 0), P(wr, zEnd, 0), P(wr, zEnd, ceil), P(wl, zEnd, ceil)];
    if (zEnd < Z1) s += `<polygon points="${pts(pe)}" fill="${C('#1c2433', '#e9edf2')}"/>`;
    // Leuchten
    for (let a = Math.ceil(cam.km * 1000 / 12) * 12; Math.abs(a - cam.km * 1000) < 600; a += sgn * 12) {
      const z = (a - cam.km * 1000) * sgn; if (z < Z0 + 1 || z > zEnd) continue;
      const off = fault && hash1(a) < 0.55;
      for (const lx of [0.6, 6.9]) { const p = P(lx, z, ceil - 0.05), q = P(lx + 0.3, z + 1.6, ceil - 0.05); s += `<polygon points="${pts([p, [q[0], p[1]], q, [p[0], q[1]]])}" fill="${off ? '#3a382f' : '#fff3cf'}"/>`; }
    }
    // Notausgang-Schilder grün
    for (let a = Math.ceil(cam.km * 1000 / 150) * 150; Math.abs(a - cam.km * 1000) < 600; a += sgn * 150) {
      const z = (a - cam.km * 1000) * sgn; if (z < Z0 + 3 || z > zEnd) continue;
      const p = P(wr - 0.02, z, 2.2), k = f / z;
      s += `<rect x="${n1(p[0] - 0.4 * k)}" y="${n1(p[1] - 0.25 * k)}" width="${nh(0.8 * k)}" height="${nh(0.5 * k)}" fill="#19c26b"/>`;
    }
  }

  // ---------- Objekte sammeln (nach Tiefe sortiert) ----------
  const items = [];
  const add = (z, fn) => { if (z > 4 && z < Z1) items.push({ z, fn }); };
  const roadAt = (z) => { const k = kmC(kmAt(z)); return { su: surfaceAt(k), r: G.road[Math.floor(k)] }; };
  const darken = (col) => mixC(col, '#0b0d10', 0.55 * (1 - Ld));
  const glow = (x, y, r, grad, op = 1) => { s += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(Math.max(1, r))}" fill="url(#${id}${grad})"${op < 1 ? ` opacity="${n1(op * 100) / 100}"` : ''}/>`; };

  // Fahrzeug von hinten
  const rear = (x, z, o2) => {
    const p = P(x, z), k = f / z;
    const truck = o2.truck, wv = (o2.w || (truck ? 2.5 : 1.85)) * k, hv = (o2.h || (truck ? 3.6 : 1.45)) * k;
    const { su } = roadAt(z);
    s += `<ellipse cx="${n1(p[0])}" cy="${n1(p[1])}" rx="${n1(wv * .6)}" ry="${n1(wv * .08)}" fill="#000" opacity=".5"/>`;
    // Gischt / aufgewirbelter Schnee
    if (!tunnel && !o2.stand && (su.wet > 0.3 || su.cover > 0.2) && z < 400) s += `<ellipse cx="${n1(p[0])}" cy="${n1(p[1] - hv * .15)}" rx="${n1(wv * .75)}" ry="${n1(hv * .3)}" fill="${su.cover > 0.2 ? '#eef3f8' : '#c9d2dc'}" opacity="${n1(0.14 + su.cover * 0.18)}" filter="url(#${id}blur)"/>`;
    const body = darken(o2.col);
    s += `<rect x="${n1(p[0] - wv / 2)}" y="${n1(p[1] - hv)}" width="${nh(wv)}" height="${nh(hv)}" rx="${n1(wv * (truck ? .03 : .14))}" fill="${body}"/>`;
    if (!truck) s += `<rect x="${n1(p[0] - wv * .38)}" y="${n1(p[1] - hv * .95)}" width="${nh(wv * .76)}" height="${nh(hv * .32)}" rx="${n1(wv * .08)}" fill="#0d1016" opacity=".85"/>`;
    if (snowing || su.cover > 0.3 || winterLand) s += `<rect x="${n1(p[0] - wv / 2)}" y="${n1(p[1] - hv * (truck ? 1 : .97))}" width="${nh(wv)}" height="${nh(hv * (truck ? .04 : .07))}" fill="#eef2f6" opacity="${snowing ? .8 : .45}"/>`;
    if (o2.stripes) for (let i = 0; i < 6; i++) s += `<rect x="${n1(p[0] - wv / 2 + i * wv / 6)}" y="${n1(p[1] - hv * .28)}" width="${nh(wv / 12)}" height="${nh(hv * .2)}" fill="#c62828"/>`;
    const night = 1 - Ld;
    const tl = o2.brake ? 1 : 0.35 + night * 0.4, ly = p[1] - hv * (truck ? .15 : .42);
    if (!o2.nolights) {
      s += `<rect x="${n1(p[0] - wv * .47)}" y="${n1(ly)}" width="${nh(wv * .2)}" height="${nh(Math.max(1, hv * .08))}" fill="#ff3a2a"/><rect x="${n1(p[0] + wv * .27)}" y="${n1(ly)}" width="${nh(wv * .2)}" height="${nh(Math.max(1, hv * .08))}" fill="#ff3a2a"/>`;
      if (o2.brake || night > 0.3) for (const sx of [-.37, .37]) glow(p[0] + wv * sx, ly, Math.max(1.5, wv * .32 * tl), 'red', thumb ? .8 : 1);
      if (su.wet > 0.3 || su.glatt) s += `<rect x="${n1(p[0] - wv * .35)}" y="${n1(p[1])}" width="${nh(wv * .7)}" height="${nh(Math.min(H - p[1], k * (su.glatt ? 6 : 3)))}" fill="url(#${id}refR)" opacity="${n1((0.2 + night * 0.3) * tl * 100) / 100}"/>`;
    }
    if (o2.hazard && blink) for (const sx of [-.42, .42]) glow(p[0] + wv * sx, ly, wv * .55, 'amber');
    if (o2.beacon) { const by = p[1] - hv - 0.15 * k; s += `<rect x="${n1(p[0] - wv * .3)}" y="${n1(by)}" width="${nh(wv * .6)}" height="${nh(.18 * k)}" fill="#333"/>`; glow(p[0] + (blink ? -1 : 1) * wv * .25, by, wv * .5, o2.beacon); if (!thumb) glow(p[0] - (blink ? -1 : 1) * wv * .25, by, wv * .25, o2.beacon, .6); }
    return { p, k, wv, hv };
  };
  // Fahrzeug von vorne (Gegenverkehr, Falschfahrer)
  const front = (x, z, o2) => {
    const p = P(x, z), k = f / z, wv = (o2.truck ? 2.5 : 1.85) * k, hv = (o2.truck ? 3.4 : 1.45) * k;
    s += `<rect x="${n1(p[0] - wv / 2)}" y="${n1(p[1] - hv)}" width="${nh(wv)}" height="${nh(hv)}" rx="${n1(wv * .12)}" fill="${darken(o2.col || '#3d434c')}"/>`;
    if (!o2.truck) s += `<rect x="${n1(p[0] - wv * .4)}" y="${n1(p[1] - hv * .95)}" width="${nh(wv * .8)}" height="${nh(hv * .35)}" rx="${n1(wv * .08)}" fill="#0d1016" opacity=".8"/>`;
    const { su } = roadAt(z), night = 1 - Ld;
    if (su.wet > 0.3 || su.glatt) s += `<polygon points="${pts([[p[0] - wv * .3, p[1]], [p[0] + wv * .3, p[1]], [p[0] + wv * .15, Math.min(H, p[1] + k * 5)], [p[0] - wv * .15, Math.min(H, p[1] + k * 5)]])}" fill="url(#${id}refW)" opacity="${n1(0.2 + night * 0.3)}"/>`;
    for (const sx of [-.36, .36]) { glow(p[0] + wv * sx, p[1] - hv * .35, Math.max(2.5, wv * (0.2 + night * 0.35)), 'white', 0.5 + night * 0.5); s += `<circle cx="${n1(p[0] + wv * sx)}" cy="${n1(p[1] - hv * .35)}" r="${n1(Math.max(.8, wv * .09))}" fill="#fffbea"/>`; }
    if (o2.beacon) glow(p[0] + (blink ? -1 : 1) * wv * .25, p[1] - hv - .1 * k, wv * .5, o2.beacon);
    if (o2.plow) s += `<polygon points="${pts([[p[0] - wv * .7, p[1] - hv * .05], [p[0] + wv * .7, p[1] - hv * .25], [p[0] + wv * .7, p[1] - hv * .02], [p[0] - wv * .7, p[1] + hv * .12]])}" fill="#f2c200"/>`;
  };
  // Streufächer hinter dem Streuer
  const spreader = (x, z) => {
    let g = '';
    const N = thumb ? 22 : 70;
    for (let i = 0; i < N; i++) {
      const a = (Math.random() - 0.5) * 2.6, d = Math.random() * 7.5;
      const pp = P(x + Math.sin(a) * d * 1.2, Math.max(Z0 + 1, z - Math.cos(a) * d * 0.4 - 0.5), 0.15 + Math.random() * 0.3), kk = f / z;
      g += `<circle cx="${n1(pp[0])}" cy="${n1(pp[1])}" r="${n1(Math.max(0.6, kk * 0.035))}" fill="#f3f6fa" opacity=".8"/>`;
    }
    s += g;
  };

  // Verkehr: eigene Richtung (Rückansicht)
  for (const c of carsInRange(dv, kmAt(Z0), kmAt(Z1))) {
    const z = zOf(c.km), n = nAt(dv, c.km);
    const x = xLf(dv, c.lf, n) + (hash1(c.id) - 0.5) * 0.5;
    add(z, () => rear(x, z, { truck: c.truck, col: c.truck ? C('#59606b', '#9099a3') : c.col, brake: c.brake }));
  }
  // Gegenverkehr (Frontansicht)
  if (!tunnel) for (const c of carsInRange(1 - dv, kmAt(Z0), kmAt(Z1))) {
    const z = zOf(c.km), n = nAt(1 - dv, c.km);
    add(z, () => front(xLf(1 - dv, c.lf, n) + (hash1(c.id) - 0.5) * 0.5, z, { truck: c.truck, col: c.col }));
  }
  // Schilderbrücken
  for (const g of G.gantries) {
    const z = zOf(g.km);
    if (z < 25 || z > 700) continue;
    if (g.d !== dv) { if (tunnel) continue; add(z, () => { const no = lanesAtGantry(g), x0 = -5.2 - no * 3.75 - 2, x1 = -4.2, hg = 7; const a = P(x0, z, hg), b = P(x1, z, hg), c0 = P(x0, z), k = f / z; s += `<rect x="${n1(a[0])}" y="${n1(a[1])}" width="${nh(b[0] - a[0])}" height="${nh(hg * .13 * k)}" fill="${C('#3b434e', '#6b737e')}"/><rect x="${n1(a[0])}" y="${n1(a[1])}" width="${nh(0.4 * k)}" height="${nh(c0[1] - a[1])}" fill="${C('#3b434e', '#6b737e')}"/>`; }); continue; }
    add(z, () => {
      const lanes = lanesAtGantry(g), R = lanes * 3.75, k = f / z, hg = 7;
      const pL = P(-1.5, z, hg), pR = P(R + 3.3, z, hg), base = P(-1.5, z);
      const col = C('#4b5461', '#7b838e');
      s += `<rect x="${n1(pL[0])}" y="${n1(pL[1])}" width="${nh(pR[0] - pL[0])}" height="${nh(hg * .13 * k)}" fill="${col}"/><rect x="${n1(pL[0])}" y="${n1(pL[1] + hg * .2 * k)}" width="${nh(pR[0] - pL[0])}" height="${nh(hg * .06 * k)}" fill="${C('#3b434e', '#6b737e')}"/>`;
      s += `<rect x="${n1(pL[0] - .35 * k)}" y="${n1(pL[1])}" width="${nh(.55 * k)}" height="${nh(base[1] - pL[1])}" fill="${col}"/><rect x="${n1(pR[0] - .2 * k)}" y="${n1(pL[1])}" width="${nh(.55 * k)}" height="${nh(base[1] - pL[1])}" fill="${col}"/>`;
      const sz = hg * .34 * k, y0 = pL[1] + hg * .18 * k;
      const sign = (lx, v) => {
        s += `<rect x="${n1(lx - sz / 2)}" y="${n1(y0)}" width="${nh(sz)}" height="${nh(sz)}" rx="${n1(sz * .06)}" fill="#050505" stroke="#2b3038"/>`;
        if (v === 'X') { const d = `M${n1(lx - sz * .3)} ${n1(y0 + sz * .2)} L${n1(lx + sz * .3)} ${n1(y0 + sz * .8)} M${n1(lx + sz * .3)} ${n1(y0 + sz * .2)} L${n1(lx - sz * .3)} ${n1(y0 + sz * .8)}`; if (!thumb) s += `<path d="${d}" stroke="#ff3a2a" stroke-width="${nh(sz * .14)}" filter="url(#${id}blur)" opacity=".9"/>`; s += `<path d="${d}" stroke="#ff6a5a" stroke-width="${nh(sz * .08)}"/>`; }
        else if (v === 'G') s += `<path d="M${n1(lx)} ${n1(y0 + sz * .2)} v${n1(sz * .55)} m${n1(-sz * .2)} ${n1(-sz * .2)} l${n1(sz * .2)} ${n1(sz * .2)} l${n1(sz * .2)} ${n1(-sz * .2)}" stroke="#3ce07a" stroke-width="${nh(sz * .09)}" fill="none"/>`;
        else if (v === 'E') { const cx = lx, cy = y0 + sz / 2, r = sz * .38; s += `<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${n1(r)}" fill="none" stroke="#e8e8e8" stroke-width="${nh(sz * .05)}"/>`; for (let k = -2; k <= 2; k++) { const o = k * r * .36, a = Math.sqrt(Math.max(0, r * r - o * o * 2)) * .7; s += `<line x1="${n1(cx + o - a)}" y1="${n1(cy - o + a)}" x2="${n1(cx + o + a)}" y2="${n1(cy - o - a)}" stroke="#e8e8e8" stroke-width="${nh(sz * .04)}"/>`; } }
        else if (v === 'D') s += `<rect x="${n1(lx - sz * .3)}" y="${n1(y0 + sz * .3)}" width="${nh(sz * .15)}" height="${nh(sz * .08)}" fill="#ff3a2a" opacity=".5"/>`;
        else if (v) { s += `<circle cx="${n1(lx)}" cy="${n1(y0 + sz / 2)}" r="${n1(sz * .4)}" fill="none" stroke="#ff3a2a" stroke-width="${nh(sz * .09)}"/><text x="${n1(lx)}" y="${n1(y0 + sz * .63)}" fill="#fff" font-size="${n1(sz * .36)}" font-weight="700" text-anchor="middle" font-family="Inter,Arial">${v}</text>`; }
      };
      for (let l = 0; l < lanes; l++) sign(P(xOf(dv, l, lanes), z)[0], g.defect === l ? 'D' : g.closed[l] ? 'X' : g.limit ? g.limit : gEnde(g) ? 'E' : '');
      const sec = tsfAt(dv, g.km + sgn * 0.3);
      if (sec) sign(P(R + 1.5, z)[0], G.tsf[sec.id].open ? 'G' : 'X');
      if (g.warn) {
        const lx = P(sec ? -0.4 : R + 1.4, z)[0], wv = sz * 1.5, y = y0;
        const txt = ({ glaette: 'GLÄTTE', stau: 'STAU', unfall: 'UNFALL', gefahr: 'GEFAHR', baustelle: 'BAUSTELLE', nebel: 'NEBEL', falsch: 'FALSCHFAHRER' })[g.warn] || '';
        s += `<rect x="${n1(lx - wv / 2)}" y="${n1(y)}" width="${nh(wv)}" height="${nh(sz)}" fill="#050505"/><path d="M${n1(lx)} ${n1(y + sz * .08)} l${n1(sz * .36)} ${n1(sz * .58)} h${n1(-sz * .72)}Z" fill="none" stroke="#ff3a2a" stroke-width="${nh(sz * .07)}"/>`;
        if (sz > 9) s += `<text x="${n1(lx)}" y="${n1(y + sz * .9)}" fill="#ffd000" font-size="${n1(Math.min(sz * .2, 30))}" font-weight="800" text-anchor="middle" font-family="Inter,Arial">${txt}</text>`;
      }
    });
  }
  // Notrufsäulen rechts (alle 2 km)
  if (!tunnel) for (let km = Math.ceil(Math.min(kmAt(10), kmAt(500)) / 2) * 2; km <= Math.max(kmAt(10), kmAt(500)); km += 2) {
    const z = zOf(km); if (z < 10 || z > 500) continue;
    add(z, () => { const n = nAt(dv, km), p = P(n * 3.75 + 3.9, z), k = f / z; s += `<rect x="${n1(p[0] - .22 * k)}" y="${n1(p[1] - 1.5 * k)}" width="${nh(.44 * k)}" height="${nh(1.5 * k)}" rx="${n1(.06 * k)}" fill="#e8701a"/>`; if (k > 14) s += `<rect x="${n1(p[0] - .16 * k)}" y="${n1(p[1] - 1.3 * k)}" width="${nh(.32 * k)}" height="${nh(.28 * k)}" fill="#1b1b1b"/><text x="${n1(p[0])}" y="${n1(p[1] - .6 * k)}" fill="#fff" font-size="${n1(.22 * k)}" font-weight="800" text-anchor="middle" font-family="Inter,Arial">SOS</text>`; });
  }

  // Einsatzstellen (auch noch nicht gemeldete: was die Kamera sieht, ist da)
  for (const inc of G.incidents) {
    if (inc.ended) continue;
    const own = inc.d === dv;
    if (tunnel && !own) continue;
    const dir = inc.d, n = nAt(dir, inc.km);
    const X = (l) => xOf(dir, l, n);
    const zI = zOf(inc.km);
    const up = (m) => own ? zI - m : zI + m; // stromaufwärts liegt bei eigener Richtung näher an der Kamera
    if (inc.type === 'unfall') {
      inc.blocks.forEach((l, i) => add(zI + i * 1.5, () => {
        const p = P(X(l), zI + i * 1.5), k = f / (zI + i * 1.5), wv = (inc.data.hazmat && i === 0 ? 2.5 : 2.0) * k, hv = (inc.data.hazmat && i === 0 ? 3.2 : 1.4) * k;
        const rot = (hash1(inc.id * 3 + i) - 0.5) * 50;
        s += `<g transform="rotate(${n1(rot)} ${n1(p[0])} ${n1(p[1])})"><rect x="${n1(p[0] - wv / 2)}" y="${n1(p[1] - hv)}" width="${nh(wv)}" height="${nh(hv)}" rx="${n1(wv * .12)}" fill="${darken(inc.data.hazmat && i === 0 ? '#c7ccd2' : ['#8b9096', '#6b2a2a', '#2f4a6b', '#d9d2c3'][(inc.id + i) % 4])}"/></g>`;
        if (blink) { glow(p[0] - wv * .4, p[1] - hv * .4, wv * .5, 'amber', .8); glow(p[0] + wv * .4, p[1] - hv * .4, wv * .5, 'amber', .8); }
        if (i === 0) for (let j = 0; j < (thumb ? 8 : 26); j++) s += `<circle cx="${n1(p[0] + (hash1(inc.id + j) - .3) * 5 * k)}" cy="${n1(p[1] + hash1(inc.id * 7 + j) * .5 * k)}" r="${n1(Math.max(.5, .06 * k))}" fill="#e8f0ff" opacity=".75"/>`;
        if (i === 0 && inc.data.hazmat) s += `<ellipse cx="${n1(p[0])}" cy="${n1(p[1] + .2 * k)}" rx="${n1(4 * k)}" ry="${n1(.35 * k)}" fill="#9fcf3a" opacity=".3"/>`;
        if (i === 0 && inc.phase === 'Reinigung') s += `<ellipse cx="${n1(p[0])}" cy="${n1(p[1])}" rx="${n1(3 * k)}" ry="${n1(.3 * k)}" fill="#14120c" opacity=".55"/>`;
      }));
      if (G.time >= inc.ext.police) add(up(55), () => { const z = up(55); const r = own ? rear(X(3), z, { col: '#e3e7ec', nolights: false, stand: true }) : null; if (!own) front(X(3), z, { col: '#e3e7ec' }); const p = P(X(3), z), k = f / z; s += `<rect x="${n1(p[0] - .93 * k)}" y="${n1(p[1] - .85 * k)}" width="${nh(1.86 * k)}" height="${nh(.28 * k)}" fill="#2a5db0"/>`; glow(p[0] + (blinkF ? -.4 : .4) * k, p[1] - 1.55 * k, 2.2 * k, 'blue'); glow(p[0] - (blinkF ? -.4 : .4) * k, p[1] - 1.55 * k, 1.2 * k, 'blue', .6); });
      if (inc.ext.rescue && G.time >= inc.ext.rescue && inc.phase !== 'Reinigung') add(up(-25), () => { const z = up(-25), l = Math.min(n - 1, (inc.blocks[inc.blocks.length - 1] || 0)); const fn = own ? rear : front; fn(X(l), z, { col: '#f2f2f2', truck: true, h: 2.6, w: 2.2, stand: true, nolights: true }); const p = P(X(l), z), k = f / z; s += `<rect x="${n1(p[0] - 1.1 * k)}" y="${n1(p[1] - 1.2 * k)}" width="${nh(2.2 * k)}" height="${nh(.3 * k)}" fill="#e5484d"/>`; glow(p[0] + (blinkF ? -.6 : .6) * k, p[1] - 2.7 * k, 1.8 * k, 'blue'); });
      if (inc.phase === 'Bergung') add(up(-10), () => { const z = up(-10), l = inc.blocks[inc.blocks.length - 1] || 0; (own ? rear : front)(X(l), z, { col: '#e2e5ea', truck: true, h: 2.8, stand: true, beacon: 'amber' }); });
      if (inc.data.hazmat && inc.data.fireCalled && G.time > inc.since + 12 * MIN) add(up(30), () => { const z = up(30); (own ? rear : front)(X(Math.max(0, n - 1)), z, { col: '#c62828', truck: true, h: 3.1, stand: true, beacon: 'blue' }); });
    } else if (inc.type === 'sperrung') {
      const ls = inc.blocks.slice().sort();
      ls.forEach((l, i) => add(zI + i * 2, () => { const z = zI + i * 2; (own ? rear : front)(X(l), z, { col: '#e3e7ec', stand: true }); const p = P(X(l), z), k = f / z; s += `<rect x="${n1(p[0] - .93 * k)}" y="${n1(p[1] - .85 * k)}" width="${nh(1.86 * k)}" height="${nh(.28 * k)}" fill="#2a5db0"/>`; glow(p[0] + ((blinkF ^ (i % 2)) ? -.4 : .4) * k, p[1] - 1.55 * k, 2.2 * k, 'blue'); }));
      for (let m = 0; m < 9; m++) { const z = up(10 + m * 6), fr = m / 8, xl = X(ls[0]) + (X(ls[ls.length - 1]) - X(ls[0]) + 3.75) * (1 - fr) - 1.875; add(z, () => { const p = P(xl, z), k = f / z; s += `<path d="M${n1(p[0])} ${n1(p[1] - .75 * k)} l${n1(.17 * k)} ${n1(.75 * k)} h${n1(-.34 * k)}Z" fill="#ff6d00"/><rect x="${n1(p[0] - .1 * k)}" y="${n1(p[1] - .45 * k)}" width="${nh(.2 * k)}" height="${nh(.1 * k)}" fill="#fff"/>`; }); }
      if (inc.data.heli) add(zI + 25, () => { const z = zI + 25, p = P((X(0) + X(ls[ls.length - 1])) / 2, z), k = f / z; s += `<ellipse cx="${n1(p[0])}" cy="${n1(p[1] - 1.4 * k)}" rx="${n1(2.2 * k)}" ry="${n1(1.2 * k)}" fill="${darken('#e0b020')}"/><rect x="${n1(p[0] + 1.6 * k)}" y="${n1(p[1] - 1.7 * k)}" width="${nh(3.5 * k)}" height="${nh(.35 * k)}" fill="${darken('#e0b020')}"/><line x1="${n1(p[0] - 5 * k)}" y1="${n1(p[1] - 2.8 * k)}" x2="${n1(p[0] + 5 * k)}" y2="${n1(p[1] - 2.7 * k)}" stroke="#2a2a2a" stroke-width="${nh(.15 * k)}" opacity=".7"/><rect x="${n1(p[0] - 1.6 * k)}" y="${n1(p[1] - .25 * k)}" width="${nh(3.2 * k)}" height="${nh(.12 * k)}" fill="#333"/>`; });
    } else if (inc.type === 'panne') {
      const l = inc.data.shoulder ? 3 : (inc.blocks[0] != null ? inc.blocks[0] : n - 1);
      const x = X(l) + (inc.data.shoulder ? 0.3 : 0.6);
      add(zI, () => (own ? rear : front)(x, zI, { col: '#5a626d', hazard: true, stand: true, nolights: !own }));
      add(up(70), () => { const z = up(70), p = P(X(l) - 0.3, z), k = f / z; s += `<path d="M${n1(p[0])} ${n1(p[1] - .75 * k)} l${n1(.4 * k)} ${n1(.7 * k)} h${n1(-.8 * k)}Z" fill="none" stroke="#ff2a1a" stroke-width="${nh(Math.max(.8, .12 * k))}"/>`; });
      const safe = G.calls.some((c) => c.incId === inc.id && c.qa && c.qa.some((q) => q.q === 2));
      const px = safe ? (own ? n * 3.75 + 4.4 : -5.2 - n * 3.75 - 4.4) : x + (own ? 1.4 : -1.4);
      add(zI + (safe ? 6 : -3), () => { const z = zI + (safe ? 6 : -3), p = P(px, z), k = f / z; s += `<ellipse cx="${n1(p[0])}" cy="${n1(p[1] - 1.25 * k)}" rx="${n1(.13 * k)}" ry="${n1(.15 * k)}" fill="#2b2f36"/><rect x="${n1(p[0] - .2 * k)}" y="${n1(p[1] - 1.1 * k)}" width="${nh(.4 * k)}" height="${nh(.65 * k)}" rx="${n1(.1 * k)}" fill="#c9d22a"/><rect x="${n1(p[0] - .16 * k)}" y="${n1(p[1] - .47 * k)}" width="${nh(.32 * k)}" height="${nh(.47 * k)}" fill="#1f232a"/>`; });
    } else if (inc.type === 'wild') {
      add(zI, () => { const p = P(X(inc.blocks[0] || 0), zI), k = f / zI, boar = inc.data.what === 'Wildschwein'; const col = boar ? '#3b2e25' : '#8a5a34'; s += `<ellipse cx="${n1(p[0])}" cy="${n1(p[1] - .6 * k)}" rx="${n1(.65 * k)}" ry="${n1(.32 * k)}" fill="${darken(col)}"/><circle cx="${n1(p[0] + .62 * k)}" cy="${n1(p[1] - (boar ? .6 : .95) * k)}" r="${n1(.2 * k)}" fill="${darken(col)}"/>`; for (const lx of [-.4, -.2, .25, .45]) s += `<rect x="${n1(p[0] + lx * k)}" y="${n1(p[1] - .4 * k)}" width="${nh(.07 * k)}" height="${nh(.4 * k)}" fill="${darken(col)}"/>`; });
    } else if (inc.type === 'gegenstand') {
      if (inc.data.what === 'umgestürzter Baum') add(zI, () => { const a = P(own ? n * 3.75 + 3 : -5.2 - n * 3.75 - 3, zI, 0.4), b = P(X(Math.min(...inc.blocks)) + (own ? -1.5 : 1.5), zI + 4, 0.3), k = f / zI; s += `<line x1="${n1(a[0])}" y1="${n1(a[1])}" x2="${n1(b[0])}" y2="${n1(b[1])}" stroke="${darken('#4a3423')}" stroke-width="${nh(.55 * k)}" stroke-linecap="round"/>`; for (let i = 0; i < 7; i++) s += `<circle cx="${n1(b[0] + (hash1(inc.id + i) - .5) * 3 * k)}" cy="${n1(b[1] - hash1(i + 9) * 1.2 * k)}" r="${n1(.9 * k)}" fill="${darken(winterLand ? '#3d4a42' : '#1e3a24')}"/>`; if (winterLand) for (let i = 0; i < 5; i++) s += `<circle cx="${n1(b[0] + (hash1(inc.id + i * 3) - .5) * 3 * k)}" cy="${n1(b[1] - .3 * k - hash1(i + 2) * 1.3 * k)}" r="${n1(.35 * k)}" fill="#e8edf2" opacity=".8"/>`; });
      else add(zI, () => { const p = P(X(inc.blocks[0] || 0), zI), k = f / zI; s += `<rect x="${n1(p[0] - .6 * k)}" y="${n1(p[1] - .25 * k)}" width="${nh(1.2 * k)}" height="${nh(.25 * k)}" fill="${darken('#9a7b4f')}"/>`; });
    } else if (inc.type === 'falschfahrer' && own) {
      add(zI, () => front(X(0), zI, { col: '#c9ced6' }));
    } else if (inc.type === 'tunnelbrand' && own) {
      add(zI, () => { const p = P(X(1), zI), k = f / zI; rear(X(1), zI, { truck: true, col: '#4a4a4a', stand: true, nolights: true }); if (inc.phase === 'Brand' || inc.phase === 'Löscharbeiten') { glow(p[0], p[1] - 2 * k, 4 * k, 'fire'); glow(p[0] + (blinkF ? .5 : -.5) * k, p[1] - 3 * k, 2.5 * k, 'fire', .8); s += `<rect x="0" y="0" width="${W}" height="${nh(p[1] - 3 * k)}" fill="url(#${id}smoke)" opacity=".85"/>`; } });
      if (G.time >= inc.ext.fire) add(zI - 40, () => rear(X(0), zI - 40, { truck: true, col: '#c62828', stand: true, beacon: 'blue', h: 3.1 }));
    } else if (inc.type === 'baustelle' && own) {
      const lo = Math.min(inc.data.from, inc.data.to), hi = Math.max(inc.data.from, inc.data.to);
      const startKm = dir === 0 ? lo : hi, endKm = dir === 0 ? hi : lo;
      const edgeL = Math.min(...inc.blocks);
      const xe = X(edgeL) - 1.875 - 0.2 + (edgeL === 0 ? 0 : 0);
      for (let m = 0; m < Math.abs(endKm - startKm) * 1000; m += 25) {
        const z = zOf(startKm) + m; if (z < 8 || z > 700) continue;
        add(z, () => { const p = P(xe, z), k = f / z; s += `<rect x="${n1(p[0] - .12 * k)}" y="${n1(p[1] - 1 * k)}" width="${nh(.24 * k)}" height="${nh(1 * k)}" fill="#e8e8e8"/><rect x="${n1(p[0] - .12 * k)}" y="${n1(p[1] - .7 * k)}" width="${nh(.24 * k)}" height="${nh(.22 * k)}" fill="#d32f2f"/>`; if (Ld < 0.6 && Math.floor(now / 140 + m / 25) % 12 === 0) glow(p[0], p[1] - 1.05 * k, .4 * k, 'amber'); });
      }
      const z0 = zOf(startKm);
      add(z0, () => { const p = P(X(inc.blocks[inc.blocks.length - 1]), z0), k = f / z0; s += `<rect x="${n1(p[0] - 1.4 * k)}" y="${n1(p[1] - 1.8 * k)}" width="${nh(2.8 * k)}" height="${nh(1.3 * k)}" fill="#fff"/>`; for (let i = 0; i < 5; i++) s += `<path d="M${n1(p[0] - 1.4 * k + i * .6 * k)} ${n1(p[1] - .5 * k)} l${n1(.3 * k)} ${n1(-1.3 * k)} h${n1(.25 * k)} l${n1(-.3 * k)} ${n1(1.3 * k)}Z" fill="#d32f2f"/>`; if (blink) { glow(p[0] - 1.2 * k, p[1] - 1.9 * k, .7 * k, 'amber'); glow(p[0] + 1.2 * k, p[1] - 1.9 * k, .7 * k, 'amber'); } });
      for (let i = 0; i < 3; i++) { const z = z0 + 120 + i * 140; add(z, () => rear(X(inc.blocks[inc.blocks.length - 1]), z, { truck: true, col: i % 2 ? '#f5a524' : '#e0b000', h: 2.4, stand: true, nolights: true, beacon: 'amber' })); }
    } else if (inc.type === 'wartung' && inc.phase === 'Arbeiten' && own) {
      const l = inc.data.lane, xe = X(l) - 1.875 + (l === 0 ? 3.75 : 0);
      for (let m = 0; m < 160; m += 12) { const z = zI + m - 20; add(z, () => { const p = P(xe, z), k = f / z; s += `<path d="M${n1(p[0])} ${n1(p[1] - .75 * k)} l${n1(.17 * k)} ${n1(.75 * k)} h${n1(-.34 * k)}Z" fill="#ff6d00"/><rect x="${n1(p[0] - .1 * k)}" y="${n1(p[1] - .45 * k)}" width="${nh(.2 * k)}" height="${nh(.1 * k)}" fill="#fff"/>`; }); }
    }
  }
  // Fahrzeuge der Meisterei
  for (const v of G.vehicles) {
    if (v.status === 'depot' || v.status === 'werkstatt') continue;
    const inc = v.task && v.task.incId ? incById(v.task.incId) : null;
    let km = v.km, l = v.status === 'einsatz' ? 2 : 3;
    if (v.status === 'einsatz' && inc) { l = inc.blocks.length ? inc.blocks[inc.blocks.length - 1] : 3; if (v.task.kind === 'wartung') l = inc.data.lane; km = inc.km - (v.d === 0 ? 1 : -1) * (v.task.kind === 'sichern' ? 0.09 : 0.03); }
    if (v.brokenUntil > G.time || v.status === 'pruefen') l = 3;
    if (v.task && v.task.kind === 'begleit') l = 2;
    if (v.status === 'streuen' || v.status === 'anfahrt' || v.status === 'rueckfahrt') l = v.status === 'streuen' && v.streuAktiv ? 1 : 2;
    const own = v.d === dv;
    if (tunnel && !own) continue;
    const z = zOf(km);
    if (z < 6 || z > 800) continue;
    const n = nAt(v.d, km);
    l = Math.min(l, l === 3 ? 3 : n - 1);
    const x = xOf(v.d, l, n);
    const isStreuer = v.type === 'streuer';
    add(z, () => {
      if (!own) { front(x, z, { truck: true, col: '#f59e0b', beacon: 'amber', plow: isStreuer && v.streuAktiv }); return; }
      const arrow = v.status === 'einsatz' && v.task && ['sichern', 'wartung', 'begleit'].includes(v.task.kind);
      const r = rear(x, z, { truck: true, col: isStreuer ? '#f08c00' : '#f5a524', h: isStreuer ? 3.2 : 2.6, w: 2.4, stripes: true, beacon: 'amber', stand: v.status === 'einsatz', hazard: v.brokenUntil > G.time });
      if (arrow) {
        const { p, k, hv } = r; const bw = 2.1 * k, bh = 1.6 * k, by = p[1] - hv - bh * .95;
        s += `<rect x="${n1(p[0] - bw / 2)}" y="${n1(by)}" width="${nh(bw)}" height="${nh(bh)}" rx="${n1(bw * .04)}" fill="#0b0b0b" stroke="#333"/>`;
        if (blink || thumb) {
          const left = l > 0; // Verkehr nach links leiten, außer ganz links
          const m = left ? 1 : -1;
          s += `<path d="M${n1(p[0] + m * bw * .28)} ${n1(by + bh * .22)} L${n1(p[0] - m * bw * .18)} ${n1(by + bh * .5)} L${n1(p[0] + m * bw * .28)} ${n1(by + bh * .78)}" stroke="#ffcc33" stroke-width="${nh(bw * .1)}" fill="none" stroke-linecap="round"/>`;
          glow(p[0], by + bh / 2, bw * .8, 'amber', .5);
        }
      }
      if (isStreuer && v.streuAktiv && v.status === 'streuen') spreader(x, z - 1.2);
    });
  }
  // Sondertransporte
  for (const t of G.transports) {
    if (t.status !== 'unterwegs' || (tunnel && t.d !== dv)) continue;
    const z = zOf(t.km); if (z < 6 || z > 800) continue;
    const n = nAt(t.d, t.km), x = xOf(t.d, Math.max(0, n - 1), n) - (t.d === dv ? 0.5 : -0.5);
    add(z, () => { if (t.d === dv) { const r = rear(x, z, { truck: true, col: '#6b7480', w: t.width, h: 3.9, beacon: 'amber', stand: !!t.blocked, brake: !!t.blocked }); const { p, k } = r; s += `<rect x="${n1(p[0] - t.width * .5 * k)}" y="${n1(p[1] - 1.6 * k)}" width="${nh(t.width * k)}" height="${nh(.5 * k)}" fill="#ffcc00"/><text x="${n1(p[0])}" y="${n1(p[1] - 1.22 * k)}" fill="#111" font-size="${n1(.3 * k)}" font-weight="800" text-anchor="middle" font-family="Inter,Arial">ÜBERBREITE</text>`; } else front(x, z, { truck: true, col: '#c45a00', beacon: 'amber' }); });
    const zp = t.d === dv ? z - 40 : z + 40;
    add(zp, () => { (t.d === dv ? rear : front)(x, zp, { col: '#e3e7ec', beacon: 'blue', stand: !!t.blocked }); });
  }
  // Tunnelportal von außen
  if (!tunnel) for (const pk of [NET.tunnel.from, NET.tunnel.to]) {
    const z = zOf(pk);
    if (z < 30 || z > 850 || inTunnel(kmAt(z + 5)) === false) continue;
    add(z, () => {
      const k = f / z, hh = 9;
      const a = P(-20, z, hh), b = P(18, z, 0);
      s += `<rect x="${n1(a[0])}" y="${n1(a[1])}" width="${nh(b[0] - a[0])}" height="${nh(b[1] - a[1])}" fill="${C('#3a3d42', '#8c9096')}"/>`;
      const o1 = P(-0.6, z, 6), o2 = P(8.8, z, 0), o3 = P(-14, z, 6), o4 = P(-4.6, z, 0);
      s += `<rect x="${n1(o1[0])}" y="${n1(o1[1])}" width="${nh(o2[0] - o1[0])}" height="${nh(o2[1] - o1[1])}" fill="#14130f" opacity=".9"/><rect x="${n1(o3[0])}" y="${n1(o3[1])}" width="${nh(o4[0] - o3[0])}" height="${nh(o4[1] - o3[1])}" fill="#14130f" opacity=".9"/>`;
      if (G.tunnel.closed[dv]) s += `<rect x="${n1(o1[0])}" y="${n1(o1[1] - 1.2 * k)}" width="${nh(o2[0] - o1[0])}" height="${nh(1 * k)}" fill="#0b0b0b"/><text x="${n1((o1[0] + o2[0]) / 2)}" y="${n1(o1[1] - .45 * k)}" fill="#ff3a2a" font-size="${n1(.7 * k)}" font-weight="800" text-anchor="middle" font-family="Inter,Arial">GESPERRT</text>`;
      if (winterLand) s += `<rect x="${n1(a[0])}" y="${n1(a[1] - .3 * k)}" width="${nh(b[0] - a[0])}" height="${nh(.5 * k)}" fill="#eef2f6"/>`;
    });
  }

  items.sort((a, b) => b.z - a.z);
  // Dunst zuerst über die Ferne legen: alles hinter ~250 m wird blasser
  s += `<rect x="0" y="${n1(hz - 1)}" width="${W}" height="${nh((H - hz) * (tunnel ? .15 : .32))}" fill="url(#${id}haze)"/>`;
  let hazeDone = false;
  for (const it of items) {
    if (!hazeDone && it.z < 160) { hazeDone = true; if (!tunnel) s += `<rect x="0" y="${n1(hz - H * .06)}" width="${W}" height="${nh(H * .16)}" fill="url(#${id}haze)" opacity=".35"/>`; }
    it.fn();
  }

  // Nachtlicht: Scheinwerferkegel des Gegenverkehrs aufhellen
  // Nebel
  const fogHere = w.fog && cam.km >= NET.fogZone.from - 1 && cam.km <= NET.fogZone.to + 1 && !tunnel;
  if (fogHere) s += `<rect width="${W}" height="${H}" fill="${C('#3a4250', '#d4d9de')}" opacity=".55"/><rect x="0" y="0" width="${W}" height="${nh(hz + H * .2)}" fill="${C('#3a4250', '#d4d9de')}" opacity=".35"/>`;
  // Niederschlag
  if (snowing || raining) {
    let flakes = '', near = '';
    const N = thumb ? 35 : snowing ? 170 : 120;
    for (let i = 0; i < N; i++) {
      const x = Math.random() * W, y = Math.random() * H, d = Math.random();
      if (snowing) {
        const r = (0.4 + d * d * 2.2) * sc, len = r * (2 + d * 4);
        const line = `<line x1="${n1(x)}" y1="${n1(y)}" x2="${n1(x - len * .35)}" y2="${n1(y + len)}" stroke="#ffffff" stroke-width="${nh(r)}" stroke-linecap="round" opacity="${n1((.25 + d * .5) * 100) / 100}"/>`;
        if (d > .85 && !thumb) near += line; else flakes += line;
      } else {
        const len = (8 + d * 22) * sc;
        flakes += `<line x1="${n1(x)}" y1="${n1(y)}" x2="${n1(x - len * .15)}" y2="${n1(y + len)}" stroke="#cfe0f5" stroke-width="${nh(.6 + d)}" opacity="${n1((.15 + d * .3) * 100) / 100}"/>`;
      }
    }
    s += flakes + (near ? `<g filter="url(#${id}blur)">${near}</g>` : '');
  }
  // Nachbearbeitung
  if (!thumb) s += `<rect width="${W}" height="${H}" filter="url(#${id}grain)" opacity=".5"/>`;
  s += `<rect width="${W}" height="${H}" fill="url(#${id}scan)" opacity="${thumb ? .25 : .5}"/>`;
  s += `<rect width="${W}" height="${H}" fill="#2a4a80" opacity="${n1(0.07 - Ld * 0.04)}"/>`;
  s += `<rect width="${W}" height="${H}" fill="url(#${id}vig)"/>`;

  // Einblendungen
  const fs = thumb ? 10 : 15;
  const osd = (x, y, t, anchor = 'start', col = '#e9eef5') => s += `<text x="${n1(x)}" y="${n1(y)}" fill="${col}" font-size="${fs}" text-anchor="${anchor}" font-family="JetBrains Mono,Menlo,monospace" paint-order="stroke" stroke="#000" stroke-width="3" stroke-opacity=".8">${t}</text>`;
  if (thumb) {
    osd(7, 15, cam.id);
    if (o.alert) s += `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="none" stroke="#ef4444" stroke-width="3"/>`;
  } else {
    const d = new Date(G.time);
    const ds = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}  ${fmtTime(G.time)}:${String(d.getSeconds()).padStart(2, '0')}`;
    osd(18, 30, `${cam.id} · ${esc(cam.name)}`);
    osd(18, 30 + fs * 1.45, `${NET.road}  KM ${cam.km.toFixed(1).replace('.', ',')} · BLICK RI. ${NET.dirs[dv].name.replace(/^Richtung\s*/i, '').toUpperCase()}`, 'start', '#b8c3d1');
    osd(W - 18, 30, `<tspan fill="#ff4d40">●</tspan> REC  ${ds}`, 'end');
    if (o.status) osd(W - 18, 30 + fs * 1.45, esc(o.status), 'end', '#ffd27a');
    osd(18, H - 20, `PTZ  ${dv === 0 ? 'NO' : 'SW'} ${String(Math.round(42 + (o.pan || 0) * 60 + (dv !== cam.d ? 180 : 0)) % 360).padStart(3, '0')}°  TILT −8°  ZOOM ${(o.zoom || 1).toFixed(1)}×`);
    const wx = `${G.weather.temp.toFixed(1).replace('.', ',').replace('-', '−')} °C  ${tunnel ? 'TUNNEL' : (G.weather.freezingRain ? 'EISREGEN' : (WEATHER_LABEL[G.weather.type] || '').toUpperCase())}${fogHere ? ' NEBEL' : ''}  FAHRBAHN ${surfaceWord(kmC(kmAt(60)))}`;
    osd(W - 18, H - 20, wx, 'end', '#9fd8ff');
    const m = W / 2, n2 = H / 2, l = 14;
    s += `<path d="M${m - l} ${n2} h${l * .6} M${m + l} ${n2} h${-l * .6} M${m} ${n2 - l} v${l * .6} M${m} ${n2 + l} v${-l * .6}" stroke="#fff" stroke-opacity=".5"/>`;
    const c = 26, pad = 8;
    s += `<path d="M${pad} ${pad + c} V${pad} H${pad + c} M${W - pad - c} ${pad} H${W - pad} V${pad + c} M${W - pad} ${H - pad - c} V${H - pad} H${W - pad - c} M${pad + c} ${H - pad} H${pad} V${H - pad - c}" stroke="#fff" stroke-opacity=".35" fill="none"/>`;
  }
  return s;
}

// Kamera auf eine Stelle richten (Richtung, Schwenk, Zoom)
function camAimAt(km, d) {
  const cam = camCurrent();
  if (!cam || km == null) return;
  const dv = Math.abs(km - cam.km) < 0.03 ? cam.d : km > cam.km ? 0 : 1;
  CAMV.flip = dv !== cam.d;
  const z = Math.abs(km - cam.km) * 1000;
  if (z < 70) { CAMV.zoom = 1; CAMV.pan = 0; return; }
  const n = G.cells[dv][cellOf(dv, clamp(cam.km, 0.01, 39.99))].lanes;
  const camX = inTunnel(cam.km) ? 4.6 : n * 3.75 * 0.58;
  const x = d === dv ? 1.875 + 3.75 * Math.min(1, n - 1) : -5.2 - 1.875 - 3.75;
  CAMV.zoom = clamp(z / 75, 1, 6);
  CAMV.pan = clamp((x - camX) * 0.95 * CAMV.zoom / (z * 1.1), -0.6, 0.6);
}

// ---------- Anzeige auf der Funk-Seite ----------
function camCurrent() { return allCameras().find((c) => c.id === UI.camSel) || allCameras()[0]; }
function camAlert(cam) {
  if (!camWorking(cam)) return false;
  if (G.calls.some((c) => c.kind === 'sos' && (c.state === 'ringing' || c.state === 'open') && Math.abs(c.km - cam.km) <= CAM_RANGE)) return true;
  return knownIncidents().some((i) => i.type !== 'nebel' && i.type !== 'glaette' && i.type !== 'stau' && i.type !== 'wartung' && Math.abs(i.km - cam.km) <= CAM_RANGE);
}
function camStatusText(cam) {
  const c = G.calls.find((x) => x.kind === 'sos' && (x.state === 'ringing' || x.state === 'open') && Math.abs(x.km - cam.km) <= CAM_RANGE);
  if (c) return `NOTRUFSÄULE ${c.from.replace('Notrufsäule ', '')} IM BILD`;
  const i = knownIncidents().find((x) => x.type !== 'nebel' && x.type !== 'glaette' && x.type !== 'stau' && Math.abs(x.km - cam.km) <= CAM_RANGE);
  return i ? `#${i.id} ${incTitle(i).toUpperCase()}` : 'LIVE';
}
function drawMainCam(now) {
  const svg = $('camMain');
  if (!svg) return;
  const cam = camCurrent();
  if (!cam || !camWorking(cam)) {
    svg.innerHTML = `<rect width="${CAM_W}" height="${CAM_H}" fill="#14171d"/><text x="${CAM_W / 2}" y="${CAM_H / 2}" fill="#ef4444" font-size="22" text-anchor="middle" font-family="JetBrains Mono,monospace">KEIN SIGNAL</text><text x="${CAM_W / 2}" y="${CAM_H / 2 + 30}" fill="#8a93a3" font-size="14" text-anchor="middle" font-family="JetBrains Mono,monospace">${cam ? esc(cam.id) + ' · Störung gemeldet, unter Technik reparieren' : ''}</text>`;
    return;
  }
  svg.innerHTML = camScene(cam, CAM_W, CAM_H, { uid: 'cm', now, flip: CAMV.flip, pan: CAMV.pan, zoom: CAMV.zoom, status: camStatusText(cam) });
}
function drawThumbs(now) {
  const box = $('camThumbs');
  if (!box) return;
  let h = '';
  allCameras().forEach((cam, i) => {
    const on = cam.id === UI.camSel;
    const alert = camAlert(cam);
    h += `<div class="${on ? 'on' : ''} ${alert ? 'alert' : ''}" data-act="cam" data-id="${cam.id}">`;
    if (!camWorking(cam)) h += `<div class="nosig">KEIN SIGNAL<br><span style="color:#8a93a3">${cam.id}</span></div>`;
    else h += `<svg viewBox="0 0 ${THUMB_W} ${THUMB_H}">${camScene(cam, THUMB_W, THUMB_H, { uid: 't' + i, now, thumb: true, alert })}</svg>`;
    h += `<small class="${alert ? 'bad' : 'faint'}">${cam.id} · km ${cam.km.toFixed(1).replace('.', ',')}</small></div>`;
  });
  box.innerHTML = h;
}
function camTick(now) {
  if (!G || UI.page !== 'funk') { CAMV.lastReal = 0; return; }
  const dt = CAMV.lastReal ? Math.min(0.2, (now - CAMV.lastReal) / 1000) : 0;
  CAMV.lastReal = now;
  if (now - CAMV.lastMain > 400) { CAMV.lastMain = now; drawMainCam(now); }
  if (now - CAMV.lastThumbs > 2500) { CAMV.lastThumbs = now; drawThumbs(now); }
}
