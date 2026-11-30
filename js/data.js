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
