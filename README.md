# Stadtbaumeister

Ein Städtebau-Spiel im Stil von SimCity, das direkt im Browser läuft. Das Ziel ist die
**saubere Stadt**: mit U-Bahn, erneuerbarer Energie, moderner Umwelttechnik und Handel mit den Nachbarstädten.
Ohne Build-Schritt; die Grafik entsteht vollständig per Code.

## So geht's

1. Eine **Straße** ziehen.
2. Ein **Kraftwerk** an die Straße setzen.
3. **Wohn-**, **Industrie-** und später **Gewerbegebiete** ausweisen, höchstens 2 Felder von einer Straße entfernt.
4. Zeit laufen lassen. Die Balken oben zeigen, was gefragt ist.

## Stadtstufen und Gebäude

| Stufe | ab Einwohnern | neu |
| --- | --- | --- |
| 1 Siedlung | – | Straße, Zonen, Kohle, Windrad, Aufforsten, Polizei, Feuerwehr, Schule, Park, Spielplatz |
| 2 Dorf | 100 | Bushaltestelle, Fahrradstation, Solarpark, Kläranlage, Recyclinghof, Sportplatz, Marktplatz, Kino |
| 3 Kleinstadt | 500 | U-Bahn, E-Ladepark, Allee, Gleis, Bahnhof, Batteriespeicher, Wasserkraft, Offshore-Wind, Biogas, Krankenhaus, Freibad, Stadtpark, Yachthafen, Theater |
| 4 Stadt | 2.000 | Geothermie, Gaskraftwerk, Müllheizkraftwerk, Umwelt-Campus, Vertikale Farm, Hafen, Universität, Zoo, Museum, Stadion |
| 5 Großstadt | 5.000 | Wasserstoffwerk, Flughafen, Freizeitpark |
| 6 Metropole | 12.000 | Fernsehturm |
| 7 Weltstadt | 25.000 | – (Zielstufe) |

Zonen wachsen über 5 Stufen mit je 4 Bauarten. Je nach Stufe brauchen sie Bodenwert, Dienste und
Freizeitangebot; mit **Ansehen** zeigt eine Checkliste, was fehlt. Im Menü schaltet **Freies Bauen**
alles sofort frei.

## Land kaufen

Die Karte beginnt mit 56 × 56 Feldern. Unter **Land kaufen** kommt zweimal rundum ein Streifen von
6 Feldern dazu: ab der Stufe **Stadt** für 30.000 € (68 × 68), ab **Großstadt** für 70.000 € (80 × 80).
Die Stadt bleibt in der Mitte. Straßen und Gleise, die zum Rand führen, werden verlängert, damit die
Nachbarstädte angeschlossen bleiben; Fluss und Seen am Rand laufen weiter. Der Kauf ist endgültig.

## U-Bahn

Stationen stehen an einer Straße und bringen ihr Tunnelstück mit. Tunnel (60 €, unter Wasser
150 €) laufen unter allem hindurch. Eine Station fährt, sobald per Tunnel eine zweite
mindestens 5 Felder entfernt liegt. Sie nimmt Verkehr von den Straßen und bringt Fahrgeld.
**U** zeigt den Untergrund; dort schüttet der Abriss Tunnel zu.

## Nachbarstädte und Handel

In jeder Himmelsrichtung liegt eine Nachbarstadt (Industriestadt, Windküste, Handelsmetropole,
Ausflugsregion; welche wo liegt, hängt von der Karte ab). Ab der Stufe **Dorf** schließt man unter
**Handel** Verträge: Strom beziehen oder übrigen Ökostrom verkaufen, Waren liefern, Müll abgeben oder
verwerten, Gäste empfangen.

- Eine **Straße** bis zum Kartenrand zählt, wenn mindestens 4 Gebäude daran hängen (Stärke 0,4).
- Ein **Gleis** bis zum Rand zählt über einen **Bahnhof** mit Strom (Stärke 1, als Großanlage mehr).
- **Überseehandel** braucht einen Hafen, dessen Gewässer bis zum Rand reicht.
- **Flugverkehr** braucht einen Internationalen Flughafen.

Beim Setzen eines Bahnhofs zeigt das Schild an der Maus, wohin das Gleis führt (oder wie weit der
nächste Rand ist), welcher Nahverkehr in der Nähe liegt und ob eine Großanlage entsteht.
Die Ansicht **Bahnnetz & Anschlüsse** färbt nützliche Gleise grün.

## Großanlagen

Gleiche Gebäude, die sich an einer Seite berühren, werden eine Einheit und **bauen sich um**: Das
mittlere wird Haupthaus (etwa Bahnhofsportal mit Uhrturm, Hauptterminal mit Tower, Bettenturm), die
übrigen werden Flügel mit eigener Aufgabe. Stehen sie bündig nebeneinander oder übereinander, laufen
Hallen, Startbahn, Kai, Wege, Zäune und Übergänge durch. Nach einem Abriss baut sich der Rest zurück.
Beschreibung, Statistik, Kartenbeschriftung und Einwohnerstimmen nennen die neue Anlage.

| Gebäude | ab Anzahl |
| --- | --- |
| Bahnhof | 2 Hauptbahnhof · 3 Fernbahnknoten |
| Flughafen | 2 Internationaler Flughafen · 3 Luftverkehrs-Drehkreuz |
| Hafen | 2 Containerhafen · 3 Überseehafen |
| Windrad | 4 Windpark |
| Solarpark | 3 Solarfeld |
| Krankenhaus | 2 Klinikum |
| Universität | 2 Universitätscampus |

## Statistik und Stimmen

- **Ansehen** auf ein Gebäude zeigt seine Zahlen und den Verlauf der letzten 24 Monate.
- **Stadtbericht → Gebäude** listet alle Gebäude nach Art; ein Klick führt zur Stelle auf der Karte.
- **Stadtbericht → Stimmen** (oder ein Klick auf die Zufriedenheit) zeigt, wie sich die Zufriedenheit
  zusammensetzt, worüber wie viele Menschen klagen, und Aussagen aus einzelnen Häusern.
  Die Stimmen richten sich nach der Lage vor jedem Haus und wechseln alle 3 Monate.

## Umwelt

- **Öko-Index** (A–F) aus CO₂ je Einwohner, Ökostrom, Luft, Recycling, Wasser und Wegen ohne Auto.
  Er wirkt auf Zufriedenheit und Zuzug; ab 60 Punkten zahlt der Klimafonds.
- **Strom** wird in der Reihenfolge des Ausstoßes genutzt: erst sauber, zuletzt Kohle.
  Kraftwerke in Bereitschaft stoßen kaum etwas aus. Speicher holen mehr aus Wind und Sonne.
- **Abwasser und Müll** werden ab einigen hundert Einwohnern zum Problem (trübes Wasser, Müllsäcke).
  Wer Kläranlagen und Recyclinghöfe baut, nimmt dafür Gebühren ein.
- Sechs **Förderprogramme** (u. a. Solardächer, Gründächer, E-Mobilität) und sechs **Umweltziele**
  mit Prämien, bis zur klimaneutralen Stadt.
- Spielstände früherer Fassungen bekommen 36 Spielmonate **Schonfrist**.

| Aktion | Bedienung |
| --- | --- |
| Bauen | linke Maustaste ziehen |
| Karte schieben | rechte Maustaste, Pfeiltasten oder WASD |
| Zoom | Mausrad |
| Pause | Leertaste |
| Untergrund zeigen | U |
| Werkzeug ablegen | Esc |

## Speichern und Gerätewechsel

Die Stadt wird immer im Browser gespeichert. Unter **Menü → Stadt online speichern**
entsteht zusätzlich ein Online-Stand mit geheimem Link (ohne Anmeldung). Wer den Link
auf einem anderen Gerät öffnet, baut dort weiter.

- Gespeichert wird kurz nach jeder Bauaktion, beim Verlassen der Seite und regelmäßig, solange gespielt wird.
- Beim Zurückkehren wird nachgesehen, ob ein anderes Gerät weitergebaut hat.
- Wurde an zwei Geräten etwas geändert, fragt das Spiel, welcher Stand bleiben soll.
- Speichern zwei Geräte fast im selben Moment, meldet der Speicherdienst manchmal beiden Erfolg.
  Das unterlegene Gerät erkennt das beim nächsten Abgleich an der Kennung seines Stands und fragt
  nach, wenn darin eigene Änderungen waren (geprüft werden die letzten 200 Speicherungen).
- Wer den Link kennt, kann die Stadt öffnen und verändern. Ohne ihn lässt sie sich nicht wiederfinden.
- Gespeichert wird der Spielstand unter dem SHA-256 des Codes, der Code selbst nicht.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `public/region.js` | Großanlagen, Nachbarstädte und Handelsangebote |
| `public/sim.js` | Spiellogik, läuft auch in Node |
| `public/report.js` | Gebäudestatistik, Handelsübersicht, Stimmen der Einwohner |
| `public/cloud.js` | Abgleich mit dem Online-Stand |
| `public/art.js` | Zeichen-Bausteine, Straßen, Gleise, Natur, Baustellen |
| `public/art-zones.js` | die 60 Bauarten der Zonengebäude |
| `public/art-civic.js` | Verkehrs-, Freizeit- und Unterhaltungsbauten |
| `public/art-eco.js` | U-Bahn-Station, saubere Energie und Umwelttechnik |
| `public/art-units.js` | umgebaute Gebäude der Großanlagen |
| `public/landscape.js` | Wiese, Wald, Ufer und Wasser |
| `public/render.js` | Bildaufbau, Schatten, Nacht, Untergrund, Bewegtes |
| `public/vehicles.js` | Autos, Menschen, Züge, U-Bahnen, Schiffe, Flugzeuge |
| `public/game.js` | Oberfläche und Eingaben |
| `netlify/functions/city.mts` | `GET`/`PUT /api/city` mit Netlify Blobs |

## Entwickeln

```
npm install
npm test
```

Vergrößerte Karten werden als Format 5 gespeichert, alle anderen weiterhin als Format 4.

Getestet werden die Spielregeln (auch das Laden alter Spielstände), Statistiken und Stimmen sowie zwei
Geräte gegen die echte Server-Funktion (Node 24). Die Typ-Nummern in `sim.js` und die Reihenfolge der
Angebote in `region.js` stehen in Spielständen: nur hinten anfügen.
`public/index.html` lässt sich auch direkt öffnen, dann ohne Online-Speichern.

Ein Push nach `main` veröffentlicht die Seite über Netlify.
