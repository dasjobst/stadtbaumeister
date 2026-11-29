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
| 4 Stadt | 2.000 | Geothermie, Gaskraftwerk, Müllheizkraftwerk, Umwelt-Campus, Vertikale Farm, Hafen, Universität, Zoo, Museum, Stadion, Hotel, Rechenzentrum |
| 5 Großstadt | 5.000 | Wasserstoffwerk, Flughafen, Freizeitpark, Messegelände, Kongresszentrum, Technologiepark, Konzerthaus |
| 6 Metropole | 12.000 | Fernsehturm |
| 7 Weltstadt | 25.000 | Zukunftszentrum |
| 8 Megastadt | 45.000 | Ausbau zur Klimaquartier-Zentrale |
| 9 Zukunftsmetropole | 65.000 | Ausbau zum Zukunftsforum |

Zonen wachsen über 5 Stufen, im Zukunftsquartier über 6, mit je 4 Bauarten. Je nach Stufe brauchen sie Bodenwert, Dienste und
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

## Wirtschaft

| Gebäude | Wirkung |
| --- | --- |
| Messegelände | Gäste, Einnahmen und Nachfrage nach Gewerbe. Die Messen wechseln jedes Vierteljahr. Fernbahn bringt 20 % mehr Gäste, ein Internationaler Flughafen 35 %. |
| Kongresszentrum | Gäste; das Vertrauen der Rathäuser wächst schneller (mit genug Betten um 25 %, ausgebaut bis 60 %). |
| Hotel | Betten für Messen, Kongresse und Besucher. Belegte Betten bringen Geld. |
| Technologiepark | Industrie stößt 10 % weniger aus (ausgebaut bis 28 %). Lizenzen je Arbeitsplatz der Industriestufe 5. Höchstens 10 Felder von einer Universität. |
| Rechenzentrum | Einnahmen bei hohem Strombedarf. Die Abwärme heizt Wohnungen im Umkreis. |

- **Betten:** Gibt es gar keine, kommen zu Messen und Kongressen nur 40 % der Gäste.
- Von mehreren Messen, Kongresszentren, Technologieparks oder Rechenzentren zählt das größte ganz, jedes
  weitere weniger. Bei der Sauberkeit und beim Vertrauen zählt nur das beste.
- Die Einnahmen stehen in der Abrechnung als eigener Posten.

## Ausbauen

Mit **Ansehen** anklicken: Das Fenster zeigt den nächsten Ausbau mit Preis, neuem Unterhalt, neuem
Stromverbrauch und allen Bedingungen (etwa Stadtstufe, Hotelbetten, Fernanschluss oder Ökostrom). Ab 20.000 €
fragt der Knopf nach. Das Gebäude sieht danach anders aus. Ein Ausbau lässt sich nicht rückgängig machen;
nach einem Abriss beginnt man wieder von vorn.

| Gebäude | Stufe 2 | Stufe 3 |
| --- | --- | --- |
| Messehallen | Internationale Messe (60.000 €) | Weltausstellung (250.000 €) |
| Kongresszentrum | Internationales Kongresszentrum (45.000 €) | Gipfelzentrum (150.000 €) |
| Stadthotel | Hotelturm (14.000 €) | Grandhotel (45.000 €) |
| Technologiepark | Innovationsviertel (40.000 €) | Zukunftslabor (120.000 €) |
| Rechenzentrum | Großrechenzentrum (35.000 €) | KI-Rechenzentrum (120.000 €) |
| Konzerthaus | Philharmonie (35.000 €) | Opernhaus (120.000 €) |
| Schule | Gesamtschule (5.000 €) | Bildungscampus (25.000 €) |
| Museum | Museumsquartier (18.000 €) | Nationalmuseum (110.000 €) |
| Stadion | Arena (40.000 €) | Olympiapark (160.000 €) |
| Zukunftszentrum | Klimaquartier-Zentrale (60.000 €) | Zukunftsforum (180.000 €) |

Die Bedingungen, Preise und Werte stehen in `public/upgrades.js`.

## Zukunftsquartier

Ab der **Weltstadt** gibt es im Menü „Wirtschaft“ das **Zukunftszentrum** (25.000 €,
150 € Unterhalt, 2 × 2 Felder, an einer Straße). Rundherum entsteht ein Zukunftsquartier:
8 Felder weit, als Klimaquartier-Zentrale 12 und als Zukunftsforum 16 Felder.

Dort wachsen Wohn-, Gewerbe- und Industriegebiete auf **Stufe 6**, wenn

- die ganze Stadt mindestens 80 % Ökostrom nutzt,
- alles erfüllt ist, was die Stufe davor an Diensten verlangt, und dazu bei Wohnhäusern Bodenwert 62 %,
  Freizeit 60 % und Nahverkehr, bei Gewerbe Bodenwert 56 % und Nahverkehr.

| Stufe 5 → 6 | Wohnen | Gewerbe | Industrie |
| --- | --- | --- | --- |
| Einwohner bzw. Arbeitsplätze je Feld | 72 → 110 | 42 → 64 | 36 → 48 |

Häuser der Stufe 6 brauchen nicht mehr Strom als auf Stufe 5, heizen sparsamer, und die Industrie stößt
deutlich weniger aus. Sie ziehen aber mehr Verkehr nach sich. Wird das Zentrum abgerissen, bleiben sie
stehen; neue entstehen dann nicht mehr. **Ansehen** auf das Zentrum zeigt, wie viele Gebäude im Umkreis
schon auf Stufe 6 sind.

## Stadtgeräusche

Der Lautsprecher in der oberen Leiste schaltet den Ton ein; anfangs ist er aus. Die Einstellung samt
Lautstärke gilt nur für das Gerät und steht nicht im Spielstand.

- **Je nach Bildausschnitt:** Wind, Verkehr, Stimmen in Geschäftsvierteln, Industrie und Wasser. Nah
  herangezoomt wird es deutlicher, von weit oben hört man mehr Wind.
- **Besondere Orte:** Vögel, Kinder, Züge, Flugzeuge, Schiffe und Möwen, Stadionjubel, Karussell, Zootiere,
  Baustellen, Sirenen bei Bränden und ein leises Summen im Zukunftsquartier.
- **Tag und Nacht:** Nachts ist es ruhiger, statt Vögeln hört man Grillen und ab und zu eine Eule.
- **Signale:** Bauen, Abriss, Ausbau, neue Stadtstufe, Umweltziel, Messe, Brand und leere Kasse.

Alle Klänge erzeugt der Browser selbst (Web Audio, `public/sound.js`); es gibt keine Audiodateien. Der Ton
läuft neben der Spielschleife und würfelt nicht mit dem Spielzufall.

## Statistik und Stimmen

- **Ansehen** auf ein Gebäude zeigt seine Zahlen und den Verlauf der letzten 24 Monate.
- **Stadtbericht → Gebäude** listet alle Gebäude nach Art; ein Klick führt zur Stelle auf der Karte.
- **Stadtbericht → Stimmen** (oder ein Klick auf die Zufriedenheit) zeigt, wie sich die Zufriedenheit
  zusammensetzt, worüber wie viele Menschen klagen, und Aussagen aus einzelnen Häusern.
  Die Stimmen richten sich nach der Lage vor jedem Haus und wechseln alle 3 Monate.

## Steuern und Förderung

Unter **Steuern & Förderung** lässt sich alles einzeln einstellen; die Abrechnung daneben rechnet sofort mit.

- **Wohn-, Gewerbe- und Industriesteuer** (0–20 %). Nur die Wohnsteuer drückt die Stimmung, die anderen
  beiden bremsen die Ansiedlung. Der Regler oben verschiebt alle drei um denselben Betrag.
- **Fünf Förderungen** in vier Stufen (ab Dorf): Wohnungsbau, Gewerbe, Industrie, Kultur & Vereine,
  Familien & Soziales. Sie kosten je Stufe nach Stadtgröße.
- **Etats** für Polizei, Feuerwehr, Schulen und Gesundheit (50–150 %): Sie ändern Unterhalt und Reichweite.

## Gespräche: zehn Menschen

Zehn Menschen mit eigener Biografie ziehen nach und nach in Häuser ein, die zu ihnen passen (am Wasser, nah
an Industrie, an Haltestellen, am Stadtrand …). Unter **Gespräche → Berichte** erzählen sie laufend von ihrem
Alltag, von Neubauten in ihrer Nähe, von Steueränderungen und davon, wie ihr Leben weitergeht. Wer sein Haus
verliert, zieht um.

**Anweisungen** schreibt man einfach in den Chat, etwa:

- „Berichte vor allem über Verkehr und Umwelt.“
- „Melde dich öfter“ / „seltener“ / „nicht mehr“
- „Fass dich kurz.“ · „Nenn mich Chefin.“
- „Sag Bescheid, wenn die Kasse unter 2000 fällt.“ (auch Zufriedenheit, Öko-Index, Einwohner, Strom,
  Brände, Probleme bei der Person zu Hause)
- „Vergiss alle Anweisungen.“

Diese Anweisungen wirken auch ohne KI auf die Berichte und lassen sich einzeln löschen. Freie Wünsche
(Haken **Als dauerhafte Anweisung merken**) befolgt nur der KI-Chat.

## Nachbarstädte und ihre Rathäuser

Jede Nachbarstadt hat eine Bürgermeisterin oder einen Bürgermeister mit eigener Art und eigenen Interessen.
**Vertrauen** wächst durch Anschluss (die Bahn zählt mehr), laufende Verträge und das, was die Stadt schätzt;
ohne Kontakt kühlt es ab, und wer einen eingespielten Vertrag kündigt, verliert Punkte. Dazu kommen
**Anliegen**, **Delegationen** und ab Vertrauen 50, 70 und 90 je drei **gemeinsame Vorhaben**. Aus dem, was man
zusammen tut, entsteht eine eigene **Ausprägung** (Wirtschaftsbündnis, Energiepartnerschaft,
Klimapartnerschaft, Kulturaustausch, Verkehrsverbund), und die Nachbarstadt verändert sich entsprechend.
Vorhaben wirken, solange eine Verbindung besteht.

## Chat: einfach oder mit KI

Ohne Einrichtung antwortet ein **einfacher Chat**: kostenlos, auch offline, aber er versteht nur bekannte
Fragen und Anweisungen auf Deutsch. Für freie Gespräche kann die Netlify-Funktion `/api/chat` die KI
**Claude Haiku 5.5** fragen. Abgerechnet wird über ein eigenes Anthropic-Konto. Berichte kosten nie etwas.

Einrichten:

1. In der [Claude Console](https://platform.claude.com/) einen API-Schlüssel anlegen und dort ein
   **Ausgabenlimit** setzen.
2. Bei Netlify im Projekt unter **Project configuration → Environment variables** zwei Variablen anlegen
   (den Schlüssel als geheim markieren):
   - `STADT_ANTHROPIC_KEY`: der API-Schlüssel
   - `STADT_CHAT_CODE`: ein selbst gewählter, langer Zugangscode (mindestens 12 Zeichen)
   - wahlweise `STADT_CHAT_DAILY_LIMIT`: Antworten je Tag (Vorgabe 200)
3. Die Seite neu veröffentlichen, damit die Funktion die Variablen sieht.
4. Im Spiel unter **Gespräche → eine Person → KI einrichten** den Zugangscode eintragen.

Die Variablen heißen **bewusst nicht** `ANTHROPIC_API_KEY`: Diesen Namen füllt Netlify sonst selbst für sein
AI Gateway und rechnet dann über Netlify-Credits ab. Die Funktion nutzt nur ihren eigenen Schlüssel und
spricht nur mit `api.anthropic.com`. Ohne beide Variablen bleibt die KI aus.

Mit KI gehen Nachricht, Gesprächsverlauf und die Beschreibung von Figur und Stadt an Anthropic. Die KI kann
im Spiel nichts ändern. Der Zugangscode bleibt auf dem jeweiligen Gerät; Gespräche und Anweisungen sind Teil
des Spielstands. Die Tageszählung ist bei gleichzeitigen Anfragen nicht ganz genau; verlässlich begrenzt
das Ausgabenlimit bei Anthropic.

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
| `public/relations.js` | Rathäuser, Vertrauen, Vorhaben und Ausprägungen |
| `public/personas.js` | die zehn Menschen: Biografien und was gespeichert wird |
| `public/upgrades.js` | Ausbaustufen: Preise, Bedingungen und Werte; die Messen |
| `public/sound.js` | Stadtgeräusche: was wann zu hören ist und wie es klingt |
| `public/sim.js` | Spiellogik, läuft auch in Node |
| `public/report.js` | Gebäudestatistik, Handelsübersicht, Stimmen der Einwohner |
| `public/people.js` | Einzug, laufende Berichte, Beobachtungen |
| `public/talk.js` | Anweisungen, einfacher Chat und Kontext für die KI |
| `public/panels.js` | Fenster „Steuern & Förderung“ und „Gespräche“ |
| `public/cloud.js` | Abgleich mit dem Online-Stand |
| `public/art.js` | Zeichen-Bausteine, Straßen, Gleise, Natur, Baustellen |
| `public/art-zones.js` | die 60 Bauarten der Zonengebäude |
| `public/art-future.js` | Zonen der Stufe 6 und das Zukunftszentrum |
| `public/art-civic.js` | Verkehrs-, Freizeit- und Unterhaltungsbauten |
| `public/art-eco.js` | U-Bahn-Station, saubere Energie und Umwelttechnik |
| `public/art-units.js` | umgebaute Gebäude der Großanlagen |
| `public/art-business.js` | Wirtschaftsbauten, Konzerthaus und alle Ausbaustufen |
| `public/landscape.js` | Wiese, Wald, Ufer und Wasser |
| `public/render.js` | Bildaufbau, Schatten, Nacht, Untergrund, Bewegtes |
| `public/vehicles.js` | Autos, Menschen, Züge, U-Bahnen, Schiffe, Flugzeuge |
| `public/game.js` | Oberfläche und Eingaben |
| `netlify/functions/city.mts` | `GET`/`PUT /api/city` mit Netlify Blobs |
| `netlify/functions/chat.mts` | `POST /api/chat`: KI-Antworten, nur mit Zugangscode |

## Entwickeln

```
npm install
npm test
```

Gespeichert wird in Format 6, mit Wirtschaftsbauten, Konzerthaus oder Ausbaustufen in Format 7, mit
Zukunftszentrum, Zonen der Stufe 6 oder einer Stadtstufe nach der Weltstadt in Format 8. Ältere
Spielstände lassen sich weiter laden. Eine ältere, noch offene Seite kann neuere Formate nicht lesen.

Getestet werden die Spielregeln (auch das Laden alter Spielstände und jede Ausbaustufe), alle Zeichnungen
von Straßen, Gleisen und Gebäuden, Statistiken und Stimmen, die zehn
Menschen mit ihren Chats sowie zwei Geräte und die KI-Funktion gegen die echten Server-Funktionen (Node 24,
Anfragen an Anthropic werden abgefangen). Die Typ-Nummern in `sim.js` sowie die Reihenfolge der Listen in
`region.js`, `relations.js`, `personas.js`, die Stufen in `upgrades.js` und die Förderungen und Etats stehen
in Spielständen: nur hinten anfügen.
`public/index.html` lässt sich auch direkt öffnen, dann ohne Online-Speichern.

Ein Push nach `main` veröffentlicht die Seite über Netlify.
