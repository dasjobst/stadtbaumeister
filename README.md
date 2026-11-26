# Stadtbaumeister

Ein Städtebau-Spiel im Stil von SimCity, das direkt im Browser läuft.
Ohne Build-Schritt; die Grafik entsteht vollständig per Code.

## So geht's

1. Eine **Straße** ziehen.
2. Ein **Kraftwerk** an die Straße setzen.
3. **Wohn-**, **Industrie-** und später **Gewerbegebiete** ausweisen, höchstens 2 Felder von einer Straße entfernt.
4. Zeit laufen lassen. Die Balken oben zeigen, was gefragt ist.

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
- Wer den Link kennt, kann die Stadt öffnen und verändern. Ohne ihn lässt sie sich nicht wiederfinden.
- Gespeichert wird der Spielstand unter dem SHA-256 des Codes, der Code selbst nicht.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `public/sim.js` | Spiellogik, läuft auch in Node |
| `public/cloud.js` | Abgleich mit dem Online-Stand |
| `public/art.js` | Zeichnungen für Gebäude, Straßen, Bäume |
| `public/landscape.js` | Wiese, Wald, Ufer und Wasser |
| `public/render.js` | Bildaufbau, Schatten, Bewegtes |
| `public/game.js` | Oberfläche und Eingaben |
| `netlify/functions/city.mts` | `GET`/`PUT /api/city` mit Netlify Blobs |

## Entwickeln

```
npm install
npm test
```

Der Test simuliert zwei Geräte gegen die echte Server-Funktion (Node 24).
`public/index.html` lässt sich auch direkt öffnen, dann ohne Online-Speichern.

Ein Push nach `main` veröffentlicht die Seite über Netlify.
