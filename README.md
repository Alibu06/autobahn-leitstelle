# Autobahn-Leitstelle A 77

Ein Browser-Managementspiel: Du leitest die Verkehrszentrale und die Autobahnmeisterei für 40 Kilometer der (fiktiven) A 77 zwischen Südheim und Nordstadt.

**Spielen:** https://alibu06.github.io/autobahn-leitstelle/

## Worum geht's

- **Strecke:** 2 × 3 Fahrstreifen mit dem Autobahnkreuz Lindenfeld, dem Tunnel Haldenberg (2 Röhren) und der Dauerbaustelle Feldkirch.
- **Verkehrszentrale:** Schilderbrücken schalten (Tempolimit, Fahrstreifensperrung ✕, Warnhinweise), Verkehrsmeldungen senden und wieder aufheben, Bedarfsumleitungen aktivieren, Tunnelröhren sperren und die Lüftung steuern.
- **Autobahnmeisterei:** Sicherungsfahrzeuge zu Unfällen und Pannen, die Streckenkontrolle zu Tieren und Gegenständen auf der Fahrbahn, Streufahrzeuge gegen Glätte und die Arbeitskolonne zu Wartungsaufträgen schicken.
- **Ereignisse** laufen ständig ein: Unfälle, Pannen, Wild, verlorene Ladung, Falschfahrer, Brände im Tunnel, Nebel, Glätte und Staus. Ungesicherte Stellen und ungewarnte Stauenden führen zu Folgeunfällen.
- **Akzeptanz:** Wer ohne Grund Limits schaltet oder Fahrstreifen sperrt, verliert das Vertrauen der Fahrer. Dann halten sie sich weniger an die Anzeigen.
- **Endlos:** Keine Schichten und kein Spielende. Uhr, Tageszeiten, Wochentage und Wetter laufen einfach weiter. Der Spielstand wird automatisch im Browser gespeichert (localStorage).

Der Verkehr wird mit einem Zellmodell (Cell Transmission Model) gerechnet: Staus wachsen gegen die Fahrtrichtung zurück, und Engstellen wie Tunnel und Baustelle werden zur Spitzenstunde eng.

## Steuerung

- Ereignis anklicken: Die Maßnahmenliste zeigt, was zu tun ist.
- Schilderbrücke anklicken (schwarze Anzeigen über den Fahrstreifen): Tempo, ✕ und Warnung schalten.
- Leertaste = Pause, 1–5 = Tempo (Echtzeit, 5×, 10×, 30×, 60×), Esc = Auswahl aufheben.

## Lokal starten

Kein Build nötig. `index.html` direkt im Browser öffnen oder einen kleinen Server starten:

```
python3 -m http.server
```

Strecke, Orte und Ereignisse sind frei erfunden.
