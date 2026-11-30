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

## Bereiche

- **Lage:** Landkarte der ganzen Strecke mit Verkehrslage je Richtung. „Untersuchen“ oder das Mausrad öffnet die Draufsicht mit jedem Auto, Polizei, Abschleppwagen, Rettungsdienst und den Fahrzeugen der Meisterei.
- **Funk:** Notrufsäulen klingeln, Rückfragen stellen, Fehlalarme erkennen. 14 Kameras zeigen live, was auf der Strecke passiert, auch Dinge, die noch niemand gemeldet hat.
- **Technik:** Seitenstreifen freigeben (nach Prüffahrt), Auffahrten dosieren, Störungen an Schilderbrücken, Kameras, Tunnel und Sensoren reparieren.
- **Meisterei:** Müde Besatzungen, Verschleiß, Werkstatt, Salzlager und Einkauf (Fahrzeuge, Kamera, Bergekran, Silo).
- **Planung:** Baustellen und Wartung in die Nacht legen, Sondertransporte genehmigen und begleiten.
- **Bilanz:** Tagesnote um Mitternacht, Verlauf und 24 Erfolge. Dazu Großlagen wie Blitzeis, Sturm, Ferienbeginn, Gefahrgut und Großveranstaltung.

## Dauerwinter

Ungestreut wird die Fahrbahn bei Schneefall weiß, die Markierungen verschwinden und es bleiben Reifenspuren. Gestreute Fahrstreifen sind nass und schwarz, der Matsch sammelt sich am Rand und auf dem Seitenstreifen. Glätte glänzt. Streufahrzeuge fahren mit Rundumlicht und Streufächer. Das sieht man in der Draufsicht und auf den Kameras.

Der Verkehr wird mit einem Zellmodell (Cell Transmission Model) gerechnet: Staus wachsen gegen die Fahrtrichtung zurück, und Engstellen wie Tunnel und Baustelle werden zur Spitzenstunde eng.

## Steuerung

- Ereignis anklicken: Die Maßnahmenliste zeigt, was zu tun ist.
- Schilderbrücke anklicken (schwarze Anzeigen über den Fahrstreifen): Tempo, ✕ und Warnung schalten.
- Leertaste = Pause, 1–5 = Tempo (Echtzeit, 5×, 10×, 30×, 60×), Esc = Auswahl aufheben und zurück zur Karte.

## Lokal starten

Kein Build nötig. `index.html` direkt im Browser öffnen oder einen kleinen Server starten:

```
python3 -m http.server
```

Strecke, Orte und Ereignisse sind frei erfunden.

## Lageentwicklung

Einsätze entwickeln sich weiter. Per Funk kommen Entscheidungen mit Frist, zum Beispiel ein Landeplatz für den Rettungshubschrauber, schonende oder schnelle Bergung, Gaffer in der Gegenrichtung, ein Stauende hinter einer Kuppe, eine dichte Rettungsgasse, eine Wildschwein-Rotte, ein Lkw, der weiter Ladung verliert, eine Polizeisperre gegen Falschfahrer, die Lüftungsrichtung beim Tunnelbrand, auslaufendes Gefahrgut oder eine Familie im Pannenauto. Ohne Antwort tritt die schlechteste Folge ein. Manche Entscheidungen erzeugen eine „Einsatzbedingte Sperrung“, die du mit den Schilderbrücken absichern musst.
