'use strict';
// Spielschleife, Speichern/Laden, Startbildschirm

const SAVE_KEY = 'autobahn-leitstelle-save-v1';
let lastFrame = 0, acc = 0, lastUi = 0, lastSave = 0, running = false;

function simStep() {
  const dtH = STEP_S / 3600;
  const prevMin = Math.floor(G.time / MIN);
  G.time += STEP_S * 1000;
  G.stats.playMs += STEP_S * 1000;
  stepWeather(dtH);
  stepTraffic(dtH);
  stepFleet(dtH);
  stepIncidents(dtH);
  if (Math.floor(G.time / MIN) !== prevMin) {
    stepRisk(1 / 60);
    detectJams();
    stepAcceptance(1 / 60);
    cleanupIncidents();
    const day = new Date(G.time).toDateString();
    if (day !== G.stats.day) {
      addLog('info', `Tagesbilanz ${fmtDate(G.time - HOUR)}: Verlustzeit ${Math.round(G.stats.dayLost)} Fz-h. Neuer Tag beginnt.`);
      G.stats.day = day; G.stats.dayLost = 0;
    }
  }
}

function frame(now) {
  if (!running) return;
  const dt = lastFrame ? Math.min(0.25, (now - lastFrame) / 1000) : 0;
  lastFrame = now;
  const helpOpen = !$('help').classList.contains('hidden');
  if (!G.paused && !helpOpen) {
    acc += dt * G.speed;
    let n = 0;
    while (acc >= STEP_S && n < 200) { simStep(); acc -= STEP_S; n++; }
    if (n >= 200) acc = 0;
  }
  render(now);
  if (now - lastUi > 250) { lastUi = now; refreshUI(); }
  if (now - lastSave > 20000) { lastSave = now; saveGame(false); }
  requestAnimationFrame(frame);
}

function saveGame(manual) {
  if (!G) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(G));
    if (manual) { addLog('good', 'Spielstand gespeichert.'); flash('Gespeichert'); }
  } catch (e) { if (manual) flash('Speichern fehlgeschlagen'); }
}
function loadSave() {
  try { const s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
}
function flash(text) {
  const el = $('flash'); el.textContent = text; el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 1400);
}

function showStart() {
  running = false;
  const s = loadSave();
  $('continueBox').innerHTML = s
    ? `<button class="big green" data-act="continue">▶ Weiterspielen</button><div class="muted">Spielstand: ${fmtDateStatic(s.time)} · ${Math.round(s.stats.score)} Punkte · ${fmtDur(s.stats.playMs)} Spielzeit</div>`
    : '<div class="muted">Kein Spielstand vorhanden.</div>';
  $('start').classList.remove('hidden');
}
function fmtDateStatic(t) { return fmtDate(t) + ' ' + fmtTime(t); }

function startNew(diff) {
  const s = loadSave();
  if (s && !confirmNew()) return;
  G = null;
  newGame(diff);
  begin();
  UI.sel = null;
  addLog('info', 'Tipp: Die Hilfe (?) erklärt alles Wichtige.');
  $('help').classList.remove('hidden');
}
function confirmNew() {
  const el = $('newConfirm');
  if (el.dataset.armed === '1') { el.dataset.armed = '0'; return true; }
  el.dataset.armed = '1';
  el.textContent = 'Achtung: Der alte Spielstand wird überschrieben. Zum Bestätigen noch einmal klicken.';
  return false;
}
function continueGame() {
  const s = loadSave();
  if (!s) return;
  G = s;
  buildStatic();
  begin();
  addLog('info', 'Willkommen zurück in der Verkehrszentrale.');
}
function begin() {
  $('start').classList.add('hidden');
  running = true; lastFrame = 0; acc = 0;
  refreshUI();
  requestAnimationFrame(frame);
}

function setupInput() {
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    if (e.button !== 0) return;
    e.preventDefault();
    doAction(el);
  });
  const cv = $('map');
  cv.addEventListener('pointerdown', (e) => {
    const r = cv.getBoundingClientRect();
    const obj = rHitTest(e.clientX - r.left, e.clientY - r.top);
    if (obj) { UI.sel = obj; refreshUI(); }
  });
  cv.addEventListener('pointermove', (e) => {
    const r = cv.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const obj = rHitTest(mx, my);
    cv.style.cursor = obj ? 'pointer' : 'default';
    const cell = rCellAt(mx, my);
    R.hover = cell;
    const tip = $('tooltip');
    if (cell && G) {
      const c = G.cells[cell.d][cell.j];
      const rd = G.road[cell.kmA];
      tip.style.display = 'block';
      tip.style.left = Math.min(mx + 14, R.W - 200) + 'px';
      tip.style.top = (my + 14) + 'px';
      tip.innerHTML = `<b>${NET.dirs[cell.d].name}</b>, km ${cell.kmA}–${cell.kmA + 1}<br>${Math.round(c.v)} km/h · ${Math.round(c.q)} Fz/h · ${Math.round(c.k)} Fz/km<br>${c.open}/${c.lanes} Fahrstreifen offen${rd.glatt ? '<br><b>❄ Glätte</b>' : rd.snow > 0.5 ? '<br>Schnee' : rd.treatedUntil > G.time ? '<br>gestreut' : rd.wet > 0.3 ? '<br>nass' : ''}`;
    } else tip.style.display = 'none';
  });
  cv.addEventListener('pointerleave', () => { R.hover = null; $('tooltip').style.display = 'none'; });
  document.addEventListener('keydown', (e) => {
    if (!G || !running) return;
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { G.paused = !G.paused; e.preventDefault(); }
    const sp = { Digit1: 1, Digit2: 5, Digit3: 10, Digit4: 30, Digit5: 60 }[e.code];
    if (sp) { G.speed = sp; G.paused = false; }
    if (e.code === 'Escape') { UI.sel = null; $('help').classList.add('hidden'); }
    refreshUI();
  });
  window.addEventListener('beforeunload', () => saveGame(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(false); });
}

window.addEventListener('DOMContentLoaded', () => {
  rInit($('map'));
  setupInput();
  showStart();
});
