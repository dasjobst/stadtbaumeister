# Stadtbaumeister

Ein Städtebau-Spiel im Stil von SimCity 2000, das direkt im Browser läuft.
Ohne Abhängigkeiten und ohne Build-Schritt: `index.html` öffnen und losbauen.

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

Der Spielstand wird automatisch im Browser gespeichert.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `sim.js` | Spiellogik, läuft auch in Node |
| `render.js` | isometrische Darstellung |
| `game.js` | Oberfläche, Eingaben, Speichern |
