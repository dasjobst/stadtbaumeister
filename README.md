# Stadtbaumeister

Ein Städtebau-Spiel im Stil von SimCity, das direkt im Browser läuft.
Ohne Build-Schritt; die Grafik entsteht vollständig per Code.

## So geht's

1. Eine **Straße** ziehen.
2. Ein **Kraftwerk** an die Straße setzen.
3. **Wohn-**, **Industrie-** und später **Gewerbegebiete** ausweisen, höchstens 2 Felder von einer Straße entfernt.
4. Zeit laufen lassen. Die Balken oben zeigen, was gefragt ist.

## Stadtstufen und Gebäude

| Stufe | ab Einwohnern | neu |
| --- | --- | --- |
| 1 Siedlung | – | Straße, Zonen, Kohle, Windrad, Polizei, Feuerwehr, Schule, Park, Spielplatz |
| 2 Dorf | 100 | Bushaltestelle, Sportplatz, Marktplatz, Kino |
| 3 Kleinstadt | 500 | Allee, Gleis, Bahnhof, Krankenhaus, Freibad, Stadtpark, Yachthafen, Theater |
| 4 Stadt | 2.000 | Hafen, Gaskraftwerk, Solarpark, Universität, Zoo, Museum, Stadion |
| 5 Großstadt | 5.000 | Flughafen, Freizeitpark |
| 6 Metropole | 12.000 | Fernsehturm |
| 7 Weltstadt | 25.000 | – (Zielstufe) |

Zonen wachsen über 5 Stufen mit je 4 Bauarten. Je nach Stufe brauchen sie Bodenwert, Dienste und
Freizeitangebot; mit **Ansehen** zeigt eine Checkliste, was fehlt. Im Menü schaltet **Freies Bauen**
alles sofort frei.

| Aktion | Bedienung |
| --- | --- |
| Bauen | linke Maustaste ziehen |
| Karte schieben | rechte Maustaste, Pfeiltasten oder WASD |
| Zoom | Mausrad |
| Pause | Leertaste |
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
| `public/sim.js` | Spiellogik, läuft auch in Node |
| `public/cloud.js` | Abgleich mit dem Online-Stand |
| `public/art.js` | Zeichen-Bausteine, Straßen, Gleise, Natur, Baustellen |
| `public/art-zones.js` | die 60 Bauarten der Zonengebäude |
| `public/art-civic.js` | Verkehrs-, Freizeit- und Unterhaltungsbauten |
| `public/landscape.js` | Wiese, Wald, Ufer und Wasser |
| `public/render.js` | Bildaufbau, Schatten, Bewegtes |
| `public/vehicles.js` | Autos, Züge, Schiffe, Flugzeuge |
| `public/game.js` | Oberfläche und Eingaben |
| `netlify/functions/city.mts` | `GET`/`PUT /api/city` mit Netlify Blobs |

## Entwickeln

```
npm install
npm test
```

Getestet werden die Spielregeln (auch das Laden alter Spielstände) und zwei Geräte gegen die
echte Server-Funktion (Node 24). Die Typ-Nummern in `sim.js` stehen in Spielständen: nur hinten anfügen.
`public/index.html` lässt sich auch direkt öffnen, dann ohne Online-Speichern.

Ein Push nach `main` veröffentlicht die Seite über Netlify.
