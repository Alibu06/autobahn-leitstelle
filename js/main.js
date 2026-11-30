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
  stepTransports(dtH);
  if (Math.floor(G.time / MIN) !== prevMin) {
    stepRisk(1 / 60);
    detectJams();
    stepAcceptance(1 / 60);
    cleanupIncidents();
    stepFeatures();
    stepTwists();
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
    mapAdvance(dt * G.speed);
  }
  mapRender(now);
  camTick(now);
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

function showStart() {
  running = false;
  const s = loadSave();
  $('continueBox').innerHTML = s
    ? `<button class="btn pri" data-act="continue">▶ Weiterspielen</button><div class="muted">Spielstand: ${fmtDateStatic(s.time)} · ${Math.round(s.stats.score)} Punkte · ${fmtDur(s.stats.playMs)} Spielzeit</div>`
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
  initExtensions(G);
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
  document.addEventListener('keydown', (e) => {
    if (!G || !running) return;
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { G.paused = !G.paused; e.preventDefault(); }
    const sp = { Digit1: 1, Digit2: 5, Digit3: 10, Digit4: 30, Digit5: 60 }[e.code];
    if (sp) { G.speed = sp; G.paused = false; }
    if (e.code === 'Escape') { UI.sel = null; $('help').classList.add('hidden'); if (MAP.mode === 'top') MAP.mode = 'geo'; }
    refreshUI();
  });
  window.addEventListener('beforeunload', () => saveGame(false));
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(false); });
}

window.addEventListener('DOMContentLoaded', () => {
  mapInit($('map'));
  setupInput();
  showStart();
});
