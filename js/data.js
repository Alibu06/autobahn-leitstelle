'use strict';
// Streckendaten der (fiktiven) A 77 zwischen Südheim und Nordstadt.
// Richtung 0 = "Richtung Nordstadt" (km steigend), Richtung 1 = "Richtung Südheim" (km fallend).

const NET = {
  road: 'A 77',
  length: 40,
  dirs: [
    { id: 0, name: 'Richtung Nordstadt', short: 'Nordstadt', arrow: '→' },
    { id: 1, name: 'Richtung Südheim', short: 'Südheim', arrow: '←' },
  ],
  // Anschlussstellen / Knoten. on = Auffahrtsnachfrage (Fz/h bei Spitze) je Richtung, off = Abfahrtsanteil
  junctions: [
    { km: 0, name: 'AD Südheim', short: 'Südheim', end: true },
    { km: 3, name: 'AS Ostrach', short: 'Ostrach', on: [300, 260], off: [0.06, 0.07] },
    { km: 9, name: 'AS Birkenau', short: 'Birkenau', on: [380, 340], off: [0.08, 0.08] },
    { km: 14, name: 'AK Lindenfeld', short: 'Lindenfeld', on: [1050, 950], off: [0.24, 0.22], big: true },
    { km: 19, name: 'AS Weilertal', short: 'Weilertal', on: [320, 300], off: [0.07, 0.07] },
    { km: 28, name: 'AS Haldenberg', short: 'Haldenberg', on: [330, 380], off: [0.08, 0.08] },
    { km: 36, name: 'AS Feldkirch', short: 'Feldkirch', on: [400, 350], off: [0.09, 0.08] },
    { km: 40, name: 'AD Nordstadt', short: 'Nordstadt', end: true },
  ],
  turnKms: [0, 3, 9, 14, 19, 28, 36, 40],
  depot: { km: 9, name: 'Autobahnmeisterei Birkenau' },
  tunnel: { from: 23, to: 26, name: 'Tunnel Haldenberg' },
  works: { from: 31, to: 34, name: 'Dauerbaustelle Feldkirch' },
  fogZone: { from: 16, to: 28 },
  // Schilderbrücken (Verkehrsbeeinflussungsanlage) je Richtung
  gantryKms: [
    [1.2, 5.5, 8.2, 12.6, 16.8, 20.5, 22.6, 27.2, 30.2, 35.0, 38.2],
    [38.8, 35.4, 32.0, 29.0, 26.4, 21.8, 17.6, 15.3, 11.0, 7.0, 3.8],
  ],
  // Umleitungsstrecken (Bedarfsumleitung) zwischen zwei Anschlussstellen
  detours: [
    { id: 'U9', a: 9, b: 19, name: 'U 9 Birkenau – Weilertal (über B 31)', minutes: 14 },
    { id: 'U19', a: 19, b: 28, name: 'U 19 Weilertal – Haldenberg (über L 112)', minutes: 16 },
    { id: 'U28', a: 28, b: 36, name: 'U 28 Haldenberg – Feldkirch (über K 7)', minutes: 12 },
  ],
};

// Tagesganglinie (Anteil der Spitzenstunde)
const PROFILE_WD = [0.12, 0.08, 0.06, 0.06, 0.1, 0.25, 0.6, 0.95, 1.0, 0.78, 0.62, 0.6, 0.62, 0.63, 0.66, 0.76, 0.92, 1.0, 0.86, 0.62, 0.46, 0.36, 0.26, 0.18];
const PROFILE_WE = [0.18, 0.12, 0.09, 0.07, 0.07, 0.1, 0.16, 0.25, 0.38, 0.52, 0.62, 0.68, 0.7, 0.7, 0.7, 0.7, 0.68, 0.64, 0.56, 0.46, 0.38, 0.32, 0.26, 0.22];
const PEAK_THROUGH = [3200, 3100]; // Fz/h am Streckenanfang zur Spitzenstunde
const MONTH_TEMP = [0.5, 1.5, 5, 9, 13.5, 17, 19, 18.5, 14.5, 10, 5, 1.5];

const LANE_CAP = 1900;   // Fz/h je Fahrstreifen
const JAM_DENS = 140;    // Fz/km je Fahrstreifen
const WAVE = 18;         // km/h Rückstaugeschwindigkeit

const LIMITS = [0, 120, 100, 80, 60];
const WARNINGS = {
  '': { label: 'keine', icon: '' },
  stau: { label: 'Stau', icon: 'STAU' },
  unfall: { label: 'Unfall', icon: 'UNF' },
  gefahr: { label: 'Gefahrenstelle', icon: '!' },
  baustelle: { label: 'Baustelle', icon: 'BST' },
  glaette: { label: 'Glätte', icon: '❄' },
  nebel: { label: 'Nebel', icon: 'NEB' },
  falsch: { label: 'Falschfahrer', icon: 'FF!' },
};

const VEH_TYPES = {
  sicherung: { label: 'Sicherungsfahrzeug', short: 'SF', vmax: 85, can: ['sichern', 'raeumen'] },
  kontrolle: { label: 'Streckenkontrolle', short: 'SK', vmax: 95, can: ['raeumen', 'inspektion'] },
  streuer: { label: 'Streufahrzeug', short: 'WD', vmax: 70, can: ['streuen'] },
  kolonne: { label: 'Arbeitskolonne', short: 'AK', vmax: 75, can: ['wartung'] },
};

const FLEET = [
  { id: 'SF1', type: 'sicherung', name: 'Sicherungsfahrzeug 1' },
  { id: 'SF2', type: 'sicherung', name: 'Sicherungsfahrzeug 2' },
  { id: 'SK1', type: 'kontrolle', name: 'Streckenkontrolle' },
  { id: 'WD1', type: 'streuer', name: 'Streufahrzeug 1' },
  { id: 'WD2', type: 'streuer', name: 'Streufahrzeug 2' },
  { id: 'AK1', type: 'kolonne', name: 'Arbeitskolonne' },
];

// Streu-Umläufe ab Meisterei (km 9)
const GRIT_ROUTES = {
  nord: { label: 'Umlauf Nord (km 9–40, beide Richtungen)', legs: [{ d: 0, to: 40 }, { d: 1, to: 9 }] },
  sued: { label: 'Umlauf Süd (km 0–9, beide Richtungen)', legs: [{ d: 1, to: 0 }, { d: 0, to: 9 }] },
  mitte: { label: 'Umlauf Mitte (km 9–23, beide Richtungen)', legs: [{ d: 0, to: 23 }, { d: 1, to: 9 }] },
};

const JOB_KINDS = [
  { kind: 'schlagloch', label: 'Schlaglöcher ausbessern', hours: [1, 2] },
  { kind: 'leitplanke', label: 'Schutzplanke instand setzen', hours: [1.5, 3] },
  { kind: 'maehen', label: 'Mäharbeiten Mittelstreifen', hours: [1.5, 2.5], lane: 0 },
  { kind: 'markierung', label: 'Fahrbahnmarkierung erneuern', hours: [1, 2] },
  { kind: 'entwaesserung', label: 'Entwässerung reinigen', hours: [1, 1.5] },
  { kind: 'schilder', label: 'Beschilderung reinigen', hours: [0.75, 1.5] },
];

const LANE_NAMES2 = ['linker', 'rechter'];
const LANE_NAMES3 = ['linker', 'mittlerer', 'rechter'];

function junctionName(km) {
  const j = NET.junctions.find((x) => x.km === km);
  return j ? j.name : 'km ' + km;
}

// Abschnittsbeschreibung "zwischen X und Y" in Fahrtrichtung
function sectionText(d, km) {
  const js = NET.junctions;
  let before = js[0];
  for (const j of js) if (j.km <= km) before = j;
  const after = js.find((j) => j.km > km) || js[js.length - 1];
  if (before === after) return 'bei ' + before.name;
  return d === 0 ? `zwischen ${before.name} und ${after.name}` : `zwischen ${after.name} und ${before.name}`;
}

// ================= Erweiterungen =================

// Kameras (Blick in Fahrtrichtung d). gap: Lücke, die man mit einer neuen Kamera schließen kann
const CAMERAS = [
  { id: 'K-02', km: 2.2, d: 0, name: 'OSTRACH SÜD' },
  { id: 'K-05', km: 5.6, d: 1, name: 'BIRKENAU OST' },
  { id: 'K-08', km: 8.6, d: 0, name: 'MEISTEREI' },
  { id: 'K-12', km: 12.0, d: 0, name: 'LINDENFELD WEST' },
  { id: 'K-14', km: 14.4, d: 1, name: 'AK LINDENFELD' },
  { id: 'K-16', km: 16.2, d: 0, name: 'LINDENFELD NORD' },
  { id: 'K-18', km: 18.2, d: 0, name: 'WEILERTAL SÜD' },
  { id: 'K-21', km: 21.2, d: 0, name: 'HALDENBERG WEST' },
  { id: 'K-22', km: 22.4, d: 1, name: 'TUNNEL PORTAL S' },
  { id: 'K-25', km: 25.0, d: 0, name: 'TUNNEL MITTE' },
  { id: 'K-27', km: 27.0, d: 1, name: 'TUNNEL PORTAL N' },
  { id: 'K-29', km: 29.2, d: 0, name: 'HALDENBERG OST' },
  { id: 'K-37', km: 36.8, d: 1, name: 'FELDKIRCH' },
  { id: 'K-39', km: 39.0, d: 0, name: 'AD NORDSTADT' },
];
const CAMERA_SHOP = { id: 'K-32', km: 32.4, d: 0, name: 'BAUSTELLE FELDKIRCH' };
const CAM_RANGE = 1.6; // km in Blickrichtung

// Notrufsäulen alle 2 km je Seite (Nummer = "km-Nr")
const SOS_STEP = 2;
function sosId(d, km) { const n = Math.round(km / SOS_STEP); return `${String(n * 2).padStart(2, '0')}-${String(d === 0 ? n * 2 + 1 : n * 2 + 2).padStart(2, '0')}`; }

// Seitenstreifenfreigabe: Abschnitte in Fahrtrichtung
const TSF_SECTIONS = [
  { id: 'TSF1', d: 0, from: 9, to: 14, name: 'Birkenau → Lindenfeld' },
  { id: 'TSF2', d: 0, from: 14, to: 19, name: 'Lindenfeld → Weilertal' },
  { id: 'TSF3', d: 1, from: 36, to: 28, name: 'Feldkirch → Haldenberg' },
  { id: 'TSF4', d: 1, from: 19, to: 14, name: 'Weilertal → Lindenfeld' },
];
const TSF_CHECK_VALID = 90 * 60000; // Prüffahrt gilt 90 Minuten

// Rampendosierung (nicht am Autobahnkreuz)
const RAMP_METERS = [
  { id: 'R3-0', km: 3, d: 0 }, { id: 'R9-0', km: 9, d: 0 }, { id: 'R19-0', km: 19, d: 0 }, { id: 'R28-0', km: 28, d: 0 }, { id: 'R36-0', km: 36, d: 0 },
  { id: 'R36-1', km: 36, d: 1 }, { id: 'R28-1', km: 28, d: 1 }, { id: 'R19-1', km: 19, d: 1 }, { id: 'R9-1', km: 9, d: 1 }, { id: 'R3-1', km: 3, d: 1 },
];

// Glättemeldeanlagen (Sensoren)
const ICE_SENSORS = [{ id: 'GMA-06', km: 6 }, { id: 'GMA-17', km: 17 }, { id: 'GMA-30', km: 30 }, { id: 'GMA-38', km: 38 }];

// Einkauf
const SHOP = [
  { id: 'sf3', label: '3. Sicherungsfahrzeug', sub: 'mit fahrbarer Absperrtafel', price: 42000 },
  { id: 'wd3', label: '3. Streufahrzeug', sub: 'eigener Umlauf Mitte', price: 55000 },
  { id: 'kran', label: 'Bergekran', sub: 'Lkw-Unfälle schneller räumen', price: 68000 },
  { id: 'cam', label: 'Neue Kamera', sub: 'Lücke km 30–34 schließen', price: 6500 },
  { id: 'springer', label: 'Springer einstellen', sub: '+1 Fahrerwechsel pro Tag', price: 15000 },
  { id: 'silo', label: 'Silo erweitern', sub: '+150 t Salz-Lagerplatz', price: 24000 },
];
const SALT_ORDER = { t: 100, price: 9500, hours: 6 };
const DAILY_BUDGET = 3100;
const CREW_NAMES = ['Jonas', 'Mehmet', 'Laura', 'Piotr', 'Sandra', 'Kai', 'Elif', 'Tobias', 'Nina', 'Ömer', 'Lea', 'Marco', 'Svenja', 'Dario', 'Ines', 'Ralf'];

// Störungen an Anlagen
const FAULT_KINDS = {
  sb: { label: 'Schilderbrücke · Anzeige defekt', prio: 'MITTEL', sk: [30, 500], firm: [3, 1200] },
  cam: { label: 'Kamera · kein Signal', prio: 'NIEDRIG', sk: [20, 300], firm: [4, 900] },
  tunnel: { label: 'Tunnelbeleuchtung gestört', prio: 'HOCH', sk: [40, 800], firm: [10, 2400] },
  gma: { label: 'Glättemeldeanlage · Sensor gestört', prio: 'MITTEL', sk: null, firm: [4, 1500] },
  sos: { label: 'Notrufsäule gestört', prio: 'NIEDRIG', sk: [25, 300], firm: [6, 700] },
  ramp: { label: 'Zuflussampel ausgefallen', prio: 'MITTEL', sk: [25, 400], firm: [5, 1100] },
};

// Großlagen
const MAJOR_TYPES = {
  blitzeis: { name: 'Blitzeis auf der ganzen Strecke', sub: 'Gefrierender Regen', hours: [2, 3], reward: [400, 15000] },
  sturm: { name: 'Sturm mit umgestürzten Bäumen', sub: 'Orkanböen bis 110 km/h', hours: [2, 3], reward: [350, 12000] },
  ferien: { name: 'Ferienbeginn', sub: 'Reiseverkehr Richtung Süden und Norden', hours: [5, 6], reward: [300, 10000] },
  gefahrgut: { name: 'Gefahrgutunfall', sub: 'Tanklastzug, Ladung tritt aus', hours: [2.5, 3.5], reward: [450, 16000] },
  event: { name: 'Großveranstaltung in Nordstadt', sub: 'Konzert im Stadion, 45 000 Besucher', hours: [4, 5], reward: [300, 9000] },
};

// Baustellen-Projekte (Planung)
const PROJECTS = [
  { kind: 'fahrbahn', label: 'Fahrbahnerneuerung', len: 2, hours: 8, base: 3200 },
  { kind: 'bruecke', label: 'Brückenprüfung', len: 1, hours: 5, base: 2200 },
  { kind: 'schutzplanke', label: 'Schutzplanke erneuern', len: 2, hours: 6, base: 2600 },
  { kind: 'fugen', label: 'Fahrbahnfugen sanieren', len: 1, hours: 6, base: 2800 },
];

// Sondertransporte
const ST_CARGO = ['Kranteile für Windpark Nordstadt', 'Transformator für Umspannwerk Lindenfeld', 'Rotorblatt für Windpark Haldenberg', 'Brückenträger für B 31', 'Maschinenteil für Werk Feldkirch'];

// Erfolge
const ACHIEVEMENTS = [
  { id: 'salz', icon: '❄', title: 'Salzkönig', desc: 'Eine Frostnacht (22–6 Uhr) ohne Glätteunfall' },
  { id: 'absicherung', icon: '🛡', title: 'Erste Absicherung', desc: 'Eine Unfallstelle in unter 10 min abgesichert' },
  { id: 'meldungen', icon: '📻', title: 'Gut informiert', desc: '50 Verkehrsmeldungen gesendet', goal: 50 },
  { id: 'geist', icon: '⛔', title: 'Geisterjäger', desc: 'Falschfahrer innerhalb 1 Minute gemeldet' },
  { id: 'schwer', icon: '🚚', title: 'Schwertransport', desc: '5 Sondertransporte ohne Zwischenfall', goal: 5 },
  { id: 'nacht', icon: '🏗', title: 'Nachtschicht-Planer', desc: '10 Baustellen nachts erledigt', goal: 10 },
  { id: 'tunnel', icon: '🔥', title: 'Tunnelprofi', desc: 'Tunnelbrand: Röhre in unter 2 min gesperrt' },
  { id: 'dauer', icon: '🏆', title: 'Dauerläufer', desc: '7 Spieltage am Stück', goal: 7 },
  { id: 'grosslage', icon: '⚡', title: 'Krisenmanager', desc: 'Eine Großlage mit allen Zielen geschafft' },
  { id: 'grosslage3', icon: '🎖', title: 'Krisenstab', desc: '3 Großlagen mit allen Zielen geschafft', goal: 3 },
  { id: 'tsf', icon: '➕', title: 'Vierspurig', desc: 'Seitenstreifen 10 Stunden freigegeben', goal: 10 },
  { id: 'rampe', icon: '🚦', title: 'Dosiert', desc: 'Rampendosierung 10 Stunden im Einsatz', goal: 10 },
  { id: 'note_a', icon: '🅰', title: 'Einser-Schüler', desc: 'Tagesnote A oder besser' },
  { id: 'kamera', icon: '📷', title: 'Adlerauge', desc: '20 Notrufe per Kamera geprüft', goal: 20 },
  { id: 'fehlalarm', icon: '🧐', title: 'Durchschaut', desc: '5 Fehlalarme richtig erkannt', goal: 5 },
  { id: 'reparatur', icon: '🔧', title: 'Schrauber', desc: '15 Störungen behoben', goal: 15 },
  { id: 'budget', icon: '💶', title: 'Kassenwart', desc: '100 000 € Budget auf dem Konto' },
  { id: 'flotte', icon: '⛟', title: 'Fuhrparkchef', desc: 'Ein neues Fahrzeug gekauft' },
  { id: 'ohnestau', icon: '🟢', title: 'Freie Fahrt', desc: 'Ein Berufsverkehr (6–9 Uhr) ohne Stau über 2 km' },
  { id: 'punkte', icon: '⭐', title: 'Punktesammler', desc: '10 000 Punkte insgesamt', goal: 10000 },
  { id: 'folgefrei', icon: '🧯', title: 'Folgenlos', desc: 'Ein Spieltag ohne Folgeunfall mit mind. 5 Unfällen' },
  { id: 'streuer', icon: '🧂', title: 'Streuweltmeister', desc: '1 000 t Salz gestreut', goal: 1000 },
  { id: 'ausgeruht', icon: '☕', title: 'Gute Chefin, guter Chef', desc: '10 Fahrerwechsel eingeplant', goal: 10 },
  { id: 'akzeptanz', icon: '🤝', title: 'Vertrauenssache', desc: '24 Stunden Akzeptanz über 95 %', goal: 24 },
];
