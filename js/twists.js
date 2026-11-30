'use strict';
// Lageentwicklung: Einsätze entwickeln sich weiter und verlangen Entscheidungen unter Zeitdruck.
// Jede Entwicklung kommt als Funkspruch mit Antwortmöglichkeiten und Frist. Wer nicht antwortet,
// bekommt die schlechteste Folge.

function twGantry(d, km, set) {
  const g = upstreamGantry(d, km, 1, 5);
  if (!g) return null;
  if (set.limit) g.limit = g.limit ? Math.min(g.limit, set.limit) : set.limit;
  if (set.warn) g.warn = set.warn;
  if (set.close) for (const l of set.close) if (l < 3 && g.defect !== l) g.closed[l] = true;
  g.ende = false;
  return g;
}
function twRisk(inc, x, mins) { inc.data.riskX = x; inc.data.riskUntil = G.time + mins * MIN; }
function twLater(inc, mins, what, p) { inc.data.later = inc.data.later || []; inc.data.later.push({ at: G.time + mins * MIN, what, p }); }
function twOtherKm(inc) { return clamp(inc.km, 0.3, 39.7); }
function twFreeVehicle(type) { return G.vehicles.find((v) => v.type === type && !v.task && vehAvailable(v)); }

const TWISTS = {
  // Rettungshubschrauber braucht Landeplatz
  heli: {
    when: (i) => i.type === 'unfall' && i.severity >= 2 && !i.data.hazmat && !inTunnel(i.km) && (i.phase === 'erstmeldung' || i.phase === 'Polizei vor Ort'),
    p: 0.18, mins: 3, def: 1,
    ask: (i) => ({ kind: 'feuerwehr', from: 'Einsatzleitung Rettungsdienst', text: `„Bei #${i.id} gibt es einen Schwerverletzten. Christoph 77 ist in sechs Minuten da und braucht einen Landeplatz. Am besten wäre die Fahrbahn der Gegenrichtung bei ${fmtKm(i.km)}. Könnt ihr die sperren?“`, opts: ['Gegenrichtung sperren', 'Auf dem Acker daneben landen'] }),
    fx: [
      (i) => {
        const s = createIncident('sperrung', { d: 1 - i.d, km: twOtherKm(i), why: 'Landung Rettungshubschrauber', mins: 22, heli: true, parent: i.id });
        addScore(15, 'Landeplatz schnell freigegeben');
        radioMsg('feuerwehr', 'Christoph 77', `„Landen auf der Fahrbahn ${NET.dirs[1 - i.d].name}. Bitte die Sperrung #${s.id} absichern, Schilderbrücke davor auf Rot!“`);
      },
      (i, late) => {
        const add = (late ? 25 : 14) * MIN;
        if (i.ext.tow) i.ext.tow += add;
        if (i.ext.clearAt) i.ext.clearAt += add; else i.ext.clear += add;
        if (late) addScore(-20, 'Hubschrauber musste kreisen');
        radioMsg('feuerwehr', 'Christoph 77', late ? '„Wir kreisen seit Minuten! Landen jetzt auf dem Feld. Der Transport zur Fahrbahn dauert, die Bergung verschiebt sich um fast eine halbe Stunde.“' : '„Landen auf dem Acker. Der Patient muss über die Böschung getragen werden, die Bergung verzögert sich um etwa eine Viertelstunde.“');
      },
    ],
  },
  // Bergung: schonend und lang oder schnell mit Fahrbahnschaden
  bergung: {
    when: (i) => i.type === 'unfall' && i.severity >= 2 && i.phase === 'Bergung',
    p: 0.5, mins: 4, def: 2,
    ask: (i) => ({ kind: 'abschlepp', from: 'Abschleppdienst Krämer', text: `„Bei #${i.id} liegt ein Lkw auf der Seite. Mit dem Kran schonend aufrichten dauert gut eine Stunde. Mit der Seilwinde rüberziehen geht in 30 Minuten, aber das reißt die Fahrbahn auf. Was sollen wir machen?“`, opts: ['Schonend mit Kran', 'Schnell mit Seilwinde'] }),
    fx: [
      (i) => { i.ext.clearAt = G.time + (G.upgrades.kran ? 48 : 70) * MIN; radioMsg('abschlepp', 'Abschleppdienst Krämer', '„Alles klar, Kran wird aufgebaut.“'); },
      (i) => {
        i.ext.clearAt = G.time + 30 * MIN;
        const k = Math.floor(clamp(i.km, 0, 39.9));
        G.roadCond[k] = Math.max(5, G.roadCond[k] - 22);
        twLater(i, 35, 'schaden', { lane: i.blocks[i.blocks.length - 1] || 0 });
        radioMsg('abschlepp', 'Abschleppdienst Krämer', '„Wir ziehen ihn rüber. Die Fahrbahn wird danach nicht schön aussehen.“');
      },
      (i) => { i.ext.clearAt = G.time + (G.upgrades.kran ? 58 : 80) * MIN; addScore(-10, 'Abschleppdienst hat auf Entscheidung gewartet'); radioMsg('abschlepp', 'Abschleppdienst Krämer', '„Wir haben keine Antwort bekommen und machen es jetzt mit dem Kran. Hat uns zehn Minuten gekostet.“'); },
    ],
  },
  // Ölspur: billig und langsam oder teuer und schnell
  oel: {
    when: (i) => i.type === 'unfall' && i.phase === 'Reinigung',
    p: 0.35, mins: 3, def: 1,
    ask: (i) => ({ kind: 'meisterei', from: 'Meisterei, Kolonne 2', text: `„An der Unfallstelle #${i.id} ist Öl auf gut 300 Metern. Mit Bindemittel brauchen wir 40 Minuten. Die Fachfirma für Nassreinigung schafft es in 15 Minuten, kostet aber ${fmtEur(1800)}.“`, opts: [`Fachfirma holen (${fmtEur(1800)})`, 'Bindemittel streuen'] }),
    fx: [
      (i) => { if (!canPay(1800)) { i.work += 25 * MIN; radioMsg('meisterei', 'Meisterei, Kolonne 2', '„Die Kasse sagt nein, das Budget reicht nicht. Wir streuen also ab.“'); return; } spend(1800, `Nassreinigung #${i.id}`); i.work = Math.min(i.work, 6 * MIN); i.data.fast = true; radioMsg('meisterei', 'Meisterei, Kolonne 2', '„Fachfirma ist unterwegs.“'); },
      (i, late) => { i.work += (late ? 32 : 25) * MIN; twLater(i, 1, 'rutsch', {}); radioMsg('meisterei', 'Meisterei, Kolonne 2', late ? '„Wir haben nichts gehört und streuen ab. Danach bleibt es eine Weile rutschig.“' : '„Wir streuen ab. Danach bleibt es eine Weile rutschig, bitte Tempo runter.“'); },
    ],
  },
  // Gaffer in der Gegenrichtung
  gaffer: {
    when: (i) => i.type === 'unfall' && i.phase !== 'Reinigung' && !inTunnel(i.km) && G.cells[1 - i.d][cellOf(1 - i.d, i.km)].k > 25,
    p: 0.12, mins: 3, def: 2,
    ask: (i) => ({ kind: 'polizei', from: 'Autobahnpolizei 14/2', text: `„In der Gegenrichtung ${NET.dirs[1 - i.d].name} wird bei #${i.id} massiv gegafft und gefilmt. Gerade gab es fast einen Auffahrunfall.“`, opts: [`Sichtschutzwand aufstellen (${fmtEur(600)})`, 'Gegenrichtung: Tempo 80 + Warnung', 'Abwarten'] }),
    fx: [
      (i) => { if (!canPay(600)) { twRisk(i, 1, 0); i.data.gaffRisk = true; radioMsg('meisterei', 'Meisterei', '„Kein Budget für die Wand, tut mir leid.“'); return; } spend(600, `Sichtschutzwand #${i.id}`); i.data.sichtschutz = true; addScore(8, 'Sichtschutz gegen Gaffer'); radioMsg('meisterei', 'Meisterei', '„Sichtschutzwand steht in zehn Minuten.“'); },
      (i) => { const g = twGantry(1 - i.d, i.km, { limit: 80, warn: 'unfall' }); i.data.gaffSB = g ? g.id : null; addScore(4, 'Gegenrichtung gewarnt'); },
      (i) => { i.data.gaffRisk = true; },
    ],
  },
  // Stauende hinter einer Kurve
  stauende: {
    when: (i) => i.type === 'stau' && stauLen(i) >= 3,
    p: 0.1, mins: 3, def: 2,
    ask: (i) => ({ kind: 'polizei', from: 'Autobahnpolizei 14/1', text: `„Das Stauende ${NET.dirs[i.d].name} liegt jetzt bei ${fmtKm(stauTailKm(i))} direkt hinter einer Kuppe. Die Leute sehen es viel zu spät!“`, opts: ['Zwei Brücken davor: Stau + Tempo 80', 'Streifenwagen ans Stauende', 'Abwarten'] }),
    fx: [
      (i) => { const km = stauTailKm(i); const g1 = twGantry(i.d, km, { limit: 80, warn: 'stau' }); const g2 = g1 ? upstreamGantry(i.d, g1.km - (i.d === 0 ? 0.01 : -0.01), 1, 4) : null; if (g2) { g2.limit = g2.limit ? Math.min(g2.limit, 100) : 100; g2.warn = 'stau'; g2.ende = false; } twRisk(i, 0.4, 40); addScore(6, 'Stauende früh gewarnt'); },
      (i) => { twRisk(i, 1.6, 10); twLater(i, 10, 'streife', {}); radioMsg('polizei', 'Autobahnpolizei 14/1', '„Wir fahren hin, sind in zehn Minuten dort.“'); },
      (i) => { twRisk(i, 3, 25); },
    ],
  },
  // Rettungsgasse dicht
  gasse: {
    when: (i) => i.type === 'unfall' && i.ext.rescue && G.time < i.ext.rescue - 2 * MIN && G.cells[i.d][cellOf(i.d, i.km - (i.d === 0 ? 1 : -1))].v < 40,
    p: 0.35, mins: 2, def: 2,
    ask: (i) => ({ kind: 'feuerwehr', from: 'RTW 3/83-1', text: `„Wir stecken auf dem Weg zu #${i.id} im Stau. Die Rettungsgasse ist dicht, hier geht nichts!“`, opts: ['Verkehrsfunk: Rettungsgasse bilden!', 'Über den Seitenstreifen fahren'] }),
    fx: [
      (i) => { i.ext.rescue = Math.min(i.ext.rescue, G.time + 3 * MIN); addScore(8, 'Rettungsgasse durchgesagt'); addLog('info', 'Verkehrsfunk: „Bilden Sie eine Rettungsgasse!“'); },
      (i) => {
        const ts = tsfAt(i.d, i.km - (i.d === 0 ? 1 : -1));
        if (ts && G.tsf[ts.id].open) { i.ext.rescue += 6 * MIN; addScore(-12, 'RTW auf freigegebenem Seitenstreifen festgefahren'); radioMsg('feuerwehr', 'RTW 3/83-1', '„Der Seitenstreifen ist freigegeben und voll mit Autos! Wir kommen hier nicht durch!“'); }
        else { i.ext.rescue = Math.min(i.ext.rescue, G.time + 4 * MIN); radioMsg('feuerwehr', 'RTW 3/83-1', '„Seitenstreifen ist frei, wir kommen durch.“'); }
      },
      (i) => { i.ext.rescue += 6 * MIN; addScore(-15, 'Rettungsdienst stand im Stau'); },
    ],
  },
  // Wildschwein-Rotte
  rotte: {
    when: (i) => i.type === 'wild' && i.data.what === 'Wildschwein',
    p: 0.45, mins: 3, def: 2,
    ask: (i) => ({ kind: 'meisterei', from: 'Jagdpächter Brandl', text: `„Bei ${fmtKm(i.km)} steht noch die ganze Rotte am Waldrand. Die können jederzeit wieder über die Fahrbahn!“`, opts: ['Brücke davor: Tempo 60 + Gefahrenstelle', 'Jäger soll sie vertreiben', 'Abwarten'] }),
    fx: [
      (i) => { twGantry(i.d, i.km, { limit: 60, warn: 'gefahr' }); i.data.rotteP = 0.08; addScore(5, 'Vor Wildwechsel gewarnt'); },
      (i) => { i.data.rotteP = 0.25; twLater(i, 15, 'jaeger', {}); radioMsg('meisterei', 'Jagdpächter Brandl', '„Ich fahre hin, dauert eine Viertelstunde.“'); },
      (i) => { i.data.rotteP = 0.55; },
    ],
    after: (i) => twLater(i, rnd(4, 14), 'rotte', {}),
  },
  // Lkw verliert weiter Ladung
  ladung: {
    when: (i) => i.type === 'gegenstand' && i.data.what !== 'umgestürzter Baum',
    p: 0.35, mins: 2, def: 1,
    ask: (i) => ({ kind: 'polizei', from: 'Autobahnpolizei 14/2', text: `„Zeugen sagen: Der Lkw, der bei ${fmtKm(i.km)} das ${i.data.what} verloren hat, fährt weiter Richtung ${NET.dirs[i.d].name} und verliert noch mehr. Grüner Planen-Lkw.“`, opts: ['Streife soll ihn stoppen', 'Nur beobachten'] }),
    fx: [
      (i) => { i.data.ladP = 0.25; addScore(5, 'Ladungsverlierer gestoppt'); radioMsg('polizei', 'Autobahnpolizei 14/2', '„Wir holen ihn auf dem nächsten Parkplatz raus.“'); },
      (i) => { i.data.ladP = 0.7; },
    ],
    after: (i) => twLater(i, rnd(3, 8), 'ladung', {}),
  },
  // Falschfahrer mit Sperrung stoppen
  ffstopp: {
    when: (i) => i.type === 'falschfahrer' && G.time - i.since > MIN,
    p: 0.6, mins: 2, def: 1,
    ask: (i) => ({ kind: 'polizei', from: 'Autobahnpolizei 14/1', text: `„Wir können den Falschfahrer stoppen, wenn ihr die Fahrbahn ${NET.dirs[i.d].name} vor ihm für ein paar Minuten komplett dichtmacht. Dann kommt ihm keiner mehr entgegen.“`, opts: ['Ja, Fahrbahn sperren', 'Nein, nur verfolgen'] }),
    fx: [
      (i) => {
        const km = clamp(i.km - (i.d === 0 ? 1 : -1) * 2.2, 0.4, 39.6);
        createIncident('sperrung', { d: i.d, km, why: 'Polizeisperre wegen Falschfahrer', mins: 14, parent: i.id });
        i.ext.police = Math.min(i.ext.police, G.time + 4 * MIN);
        i.data.blockade = true;
        addScore(10, 'Polizeisperre gegen Falschfahrer');
      },
      (i) => {},
    ],
  },
  // Tunnelbrand: Lüftungsrichtung
  luft: {
    when: (i) => i.type === 'tunnelbrand' && (i.phase === 'Brand' || i.phase === 'Löscharbeiten'),
    p: 0.7, mins: 2, def: 2,
    ask: (i) => { const ppl = Math.random() < 0.5 ? 0 : 1; i.data.ppl = ppl; return { kind: 'feuerwehr', from: 'Feuerwehr Haldenberg', text: `„Im Tunnel stehen noch Leute am Portal ${ppl === 0 ? 'Süd' : 'Nord'} und laufen zum Ausgang. Wohin soll die Lüftung den Rauch drücken?“`, opts: ['Rauch Richtung Nord', 'Rauch Richtung Süd'] }; },
    fx: [
      (i) => { const ok = i.data.ppl === 0; G.tunnel.vent = true; if (ok) { addScore(20, 'Lüftung richtig gesteuert'); radioMsg('feuerwehr', 'Feuerwehr Haldenberg', '„Rauch zieht ab, die Leute kommen raus!“'); } else { addScore(-40, 'Rauch zu den Flüchtenden gedrückt'); i.ext.outAt = (i.ext.outAt || G.time) + 12 * MIN; radioMsg('feuerwehr', 'Feuerwehr Haldenberg', '„Falsche Richtung!! Der Rauch zieht genau zu den Leuten! Wir müssen erst alle rausholen.“'); } },
      (i) => { const ok = i.data.ppl === 1; G.tunnel.vent = true; if (ok) { addScore(20, 'Lüftung richtig gesteuert'); radioMsg('feuerwehr', 'Feuerwehr Haldenberg', '„Rauch zieht ab, die Leute kommen raus!“'); } else { addScore(-40, 'Rauch zu den Flüchtenden gedrückt'); i.ext.outAt = (i.ext.outAt || G.time) + 12 * MIN; radioMsg('feuerwehr', 'Feuerwehr Haldenberg', '„Falsche Richtung!! Der Rauch zieht genau zu den Leuten! Wir müssen erst alle rausholen.“'); } },
      (i) => { addScore(-30, 'Keine Entscheidung zur Tunnellüftung'); if (i.ext.outAt) i.ext.outAt += 8 * MIN; else i.ext.ext += 8 * MIN; },
    ],
  },
  // Gefahrgut läuft aus
  gefahrgut: {
    when: (i) => i.type === 'unfall' && i.data.hazmat && G.time - i.since > 4 * MIN,
    p: 0.6, mins: 3, def: 2,
    ask: (i) => ({ kind: 'feuerwehr', from: 'Gefahrgutzug Feuerwehr', text: `„Bei #${i.id} läuft Diesel in den Gully, Richtung Bach! Wir brauchen auch die Gegenrichtung für Pumpen und Ölsperre, etwa 45 Minuten.“`, opts: ['Gegenrichtung voll sperren', 'Nur linken Fahrstreifen geben', 'Abwarten'] }),
    fx: [
      (i) => { createIncident('sperrung', { d: 1 - i.d, km: twOtherKm(i), why: 'Feuerwehr pumpt Gefahrgut ab', mins: 45, parent: i.id }); addScore(15, 'Umweltschaden verhindert'); },
      (i) => { createIncident('sperrung', { d: 1 - i.d, km: twOtherKm(i), why: 'Feuerwehr pumpt Gefahrgut ab', mins: 45, blocks: [0], parent: i.id }); if (i.ext.clearAt) i.ext.clearAt += 20 * MIN; else i.ext.clear += 20 * MIN; radioMsg('feuerwehr', 'Gefahrgutzug Feuerwehr', '„Ein Streifen ist knapp. Das dauert jetzt deutlich länger.“'); },
      (i) => { if (i.ext.clearAt) i.ext.clearAt += 40 * MIN; else i.ext.clear += 40 * MIN; addScore(-35, 'Diesel im Bach'); radioMsg('feuerwehr', 'Gefahrgutzug Feuerwehr', '„Zu spät, das Zeug ist im Bach. Jetzt wird es richtig aufwendig.“'); },
    ],
  },
  // Panne: Familie im Auto
  familie: {
    when: (i) => i.type === 'panne' && !i.data.shoulder,
    p: 0.22, mins: 2, def: 1,
    ask: (i) => ({ kind: 'polizei', from: 'Notruf 110 (weitergeleitet)', text: `„Eine Mutter mit zwei Kindern sitzt im liegengebliebenen Auto bei ${fmtKm(i.km)} auf dem rechten Fahrstreifen. Sie traut sich nicht raus. Was sollen wir ihr sagen?“`, opts: ['Alle hinter die Schutzplanke!', 'Angeschnallt im Auto bleiben', `Abschlepper beeilen (${fmtEur(250)})`] }),
    fx: [
      (i) => { addScore(8, 'Familie in Sicherheit gebracht'); twRisk(i, 0.8, 30); },
      (i, late) => { twRisk(i, 2.5, 25); if (!late) addScore(-8, 'Falscher Rat: im Auto bleiben'); },
      (i) => { if (canPay(250)) { spend(250, `Eil-Abschleppen #${i.id}`); i.ext.tow = Math.max(G.time + 4 * MIN, i.ext.tow - 12 * MIN); } twRisk(i, 1.8, 15); },
    ],
  },
};

function twistOpen() { return G.calls.filter((c) => c.twist && c.state === 'open'); }

function twistFire(inc, key) {
  const T = TWISTS[key];
  const a = T.ask(inc);
  const c = radioMsg(a.kind, a.from, a.text, a.opts.map((label, i) => ({ label, act: 'twist', key, i })));
  c.incId = inc.id; c.twist = key; c.deadline = G.time + T.mins * MIN;
  inc.data.tw = inc.data.tw || {};
  inc.data.tw[key] = 'open';
  addLog('alarm', `Entscheidung nötig (#${inc.id}): ${a.from}`);
  beep(2);
  if (G.speed > 5) { G.speed = 1; addLog('info', 'Zeitraffer gestoppt: Eine Entscheidung wartet.'); }
}

function twistResolve(c, i, late) {
  const T = TWISTS[c.twist];
  const inc = incById(c.incId);
  c.state = 'done';
  if (!T || !inc) return;
  inc.data.tw[c.twist] = 'done';
  const idx = late ? (T.def != null ? T.def : T.fx.length - 1) : i;
  if (late) c.result = 'Keine Antwort. ' + (idx < c.options.length ? 'Es gilt: ' + c.options[idx].label : 'Die Lage hat sich ohne dich entschieden.');
  else c.result = c.options[i].label;
  if (late) addLog('bad', `#${inc.id}: Frist verpasst (${c.from}).`);
  if (!inc.ended || inc.type === 'falschfahrer') T.fx[idx](inc, late);
  if (T.after) T.after(inc);
  G.achProg = G.achProg || {};
  if (!late) G.achProg.entscheid = (G.achProg.entscheid || 0) + 1;
}

// jede Spielminute
function stepTwists() {
  const now = G.time;
  for (const c of twistOpen()) if (now > c.deadline) twistResolve(c, null, true);
  for (const inc of G.incidents) {
    if (inc.ended || inc.hidden) continue;
    inc.data.tw = inc.data.tw || {};
    // spätere Folgen
    if (inc.data.later && inc.data.later.length) {
      for (const L of inc.data.later.filter((x) => now >= x.at)) twistLater(inc, L);
      inc.data.later = inc.data.later.filter((x) => now < x.at);
    }
    // Gaffer in der Gegenrichtung
    if (inc.data.gaffRisk && inc.type === 'unfall' && !inc.data.sichtschutz && chance(0.5, 1 / 60)) {
      inc.data.gaffRisk = false;
      createIncident('unfall', { d: 1 - inc.d, km: clamp(inc.km + (inc.d === 0 ? 1 : -1) * rnd(0.1, 0.4), 0.3, 39.7), follow: true });
      addLog('bad', 'Auffahrunfall durch Gaffer in der Gegenrichtung!');
    }
    if (Object.values(inc.data.tw).includes('open')) continue;
    if (twistOpen().length >= 2) continue;
    for (const key in TWISTS) {
      if (inc.data.tw[key]) continue;
      const T = TWISTS[key];
      if (!T.when(inc)) continue;
      if (Math.random() < T.p) { twistFire(inc, key); break; }
    }
  }
}

function twistLater(inc, L) {
  switch (L.what) {
    case 'schaden': {
      const lane = L.p.lane;
      createIncident('wartung', { d: inc.d, km: Math.round(clamp(inc.km, 0.5, 39.5) * 10) / 10, job: { kind: 'schlagloch', label: 'Fahrbahnschaden nach Bergung', hours: [1.5, 2.5], lane } });
      radioMsg('meisterei', 'Meisterei', `„Nach der Bergung bei ${fmtKm(inc.km)} ist die Deckschicht aufgerissen. Das müssen wir flicken, sonst gibt es Schlaglöcher.“`);
      break;
    }
    case 'rutsch': {
      const k = Math.floor(clamp(inc.km, 0, 39.9));
      G.road[k].oilUntil = G.time + 90 * MIN;
      break;
    }
    case 'streife': twRisk(inc, 0.5, 40); radioMsg('polizei', 'Autobahnpolizei 14/1', '„Wir stehen am Stauende mit Blaulicht.“'); break;
    case 'jaeger': inc.data.rotteP = 0.05; radioMsg('meisterei', 'Jagdpächter Brandl', '„Die Rotte ist in den Wald zurück.“'); break;
    case 'rotte':
      if (Math.random() < (inc.data.rotteP || 0.3)) {
        const km = clamp(inc.km + rnd(-0.8, 0.8), 0.5, 39.5);
        if (!inTunnel(km)) { createIncident('wild', { d: Math.random() < 0.6 ? inc.d : 1 - inc.d, km, what: 'Wildschwein' }); addLog('bad', 'Die Rotte ist wieder auf der Fahrbahn!'); }
      }
      break;
    case 'ladung':
      if (Math.random() < (inc.data.ladP || 0.5)) {
        const km = clamp(inc.km + (inc.d === 0 ? 1 : -1) * rnd(1, 3.5), 0.5, 39.5);
        if (!inTunnel(km)) { createIncident('gegenstand', { d: inc.d, km, what: inc.data.what }); addLog('bad', 'Der Lkw hat weitere Ladung verloren!'); }
      }
      break;
  }
}
