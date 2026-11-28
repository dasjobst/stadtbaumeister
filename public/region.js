/* Stadtbaumeister – Großanlagen, Fernanschlüsse und Nachbarstädte (ohne Grafik, läuft auch in Node) */
(function (root) {
  'use strict';

  /* ---------- Großanlagen ---------- */
  // Gleiche Gebäude, die sich an einer Seite berühren, bilden eine Einheit.
  // Je Stufe: [Anzahl, Name, was sie bringt, was dort jetzt steht]. Die Schlüssel sind die Gebäudenummern.
  function complexTable(T) {
    return {
      [T.STATION]: [
        [2, 'Hauptbahnhof', 'Größeres Einzugsgebiet, mehr Handel, 50 % mehr Fracht auf der Schiene, 10 % weniger Unterhalt.',
          'Eine gemeinsame Glashalle über den Gleisen, ein Empfangsgebäude mit Uhrturm und Flügel mit Läden und Busbahnhof.'],
        [3, 'Fernbahnknoten', 'Noch größeres Einzugsgebiet, doppelte Fracht auf der Schiene.',
          'Die hohe Halle und der gewachsene Uhrturm zeigen: Hier halten Fernzüge aus allen Richtungen.']
      ],
      [T.AIRPORT]: [
        [2, 'Internationaler Flughafen',
          'Öffnet den Flugverkehr in alle Welt, 25 % mehr Einnahmen, mehr Nachfrage, 10 % weniger Unterhalt. Etwas lauter.',
          'Eine lange Startbahn, ein Hauptterminal mit hohem Tower, dazu Fluggaststeig und Frachtzentrum.'],
        [3, 'Luftverkehrs-Drehkreuz', '40 % mehr Einnahmen und 50 % mehr Fernflug-Handel.',
          'Zwei Flügel mit Gates und ein noch höherer Tower: Hier steigt die halbe Welt um.']
      ],
      [T.HARBOR]: [
        [2, 'Containerhafen', '50 % mehr Überseehandel, mehr Industrie-Nachfrage, 10 % weniger Unterhalt.',
          'Ein durchgehender Kai mit Containerbrücken, Containerlager und Hafenmeisterei.'],
        [3, 'Überseehafen', 'Doppelter Überseehandel.',
          'Höhere Brücken und Stapel für die größten Frachter der Welt.']
      ],
      [T.WIND]: [[4, 'Windpark', '10 % mehr Strom je Windrad.',
        'Höhere Anlagen mit längeren Flügeln, Schotterwegen und gemeinsamem Umspannwerk.']],
      [T.SOLAR]: [[3, 'Solarfeld', '15 % mehr Strom je Solarpark.',
        'Durchgehende Modulreihen mit Wechselrichterhaus, rundherum eingezäunt.']],
      [T.HOSPITAL]: [[2, 'Klinikum', '4 Felder größere Reichweite.',
        'Ein Bettenturm mit Hubschrauberdach und Fachkliniken mit Patientengarten.']],
      [T.UNIVERSITY]: [[2, 'Universitätscampus', 'Wertet die Gegend stärker auf und schafft Nachfrage nach Gewerbe.',
        'Audimax mit Campusturm, gläserne Bibliothek und Hörsaal um gemeinsame Wiesen.']]
    };
  }

  /* ---------- Nachbarstädte ---------- */
  // Reihenfolge wie auf der Karte: y = 0 ist der Norden
  const SIDES = [
    { id: 'north', name: 'Norden', where: 'Kartenrand oben rechts' },
    { id: 'east', name: 'Osten', where: 'Kartenrand unten rechts' },
    { id: 'south', name: 'Süden', where: 'Kartenrand unten links' },
    { id: 'west', name: 'Westen', where: 'Kartenrand oben links' }
  ];

  const PROFILES = [
    { id: 'industry', kind: 'Industriestadt', names: ['Eisenhütten', 'Zechenburg', 'Hammerfeld', 'Kesselstadt'],
      text: 'Fabriken und Schlote. Braucht sauberen Strom, verkauft billigen Kohlestrom und verbrennt fremden Müll.' },
    { id: 'coast', kind: 'Windküste', names: ['Windhaven', 'Dünenkoog', 'Sturmwarft', 'Priehlsiel'],
      text: 'Windräder bis zum Horizont. Verkauft Ökostrom und kauft Waren.' },
    { id: 'metro', kind: 'Handelsmetropole', names: ['Königsfurt', 'Handelshausen', 'Markgrafenstadt', 'Brückenau'],
      text: 'Die große Nachbarin. Kauft viele Waren und zahlt dafür, dass ihr Müll verwertet wird.' },
    { id: 'resort', kind: 'Ausflugsregion', names: ['Bad Tannenau', 'Seeruh', 'Lindenthal', 'Waldfrieden'],
      text: 'Ruhige Kurorte. Von dort kommen Gäste, und im Winter fehlt Strom.' }
  ];
  const SEA = { id: 'sea', name: 'Übersee', kind: 'Seehandel', text: 'Frachter und Kreuzfahrtschiffe aus aller Welt.' };
  const AIR = { id: 'air', name: 'Weltweit', kind: 'Flugverkehr', text: 'Direktflüge zu Metropolen auf allen Kontinenten.' };

  /*
   * kind      powerIn/powerOut: Strom beziehen/liefern · wasteOut/wasteIn: Müll abgeben/annehmen
   *           goods: Industriewaren · hightech: Waren der Industriestufe 5 · visitors: Gäste
   * volume    Höchstmenge bei Anschlussstärke 1
   * price     Euro je Einheit und Monat
   * Die Reihenfolge steht in Spielständen: nur hinten anfügen
   */
  const OFFERS = [
    { id: 'greenOut', partner: 'industry', kind: 'powerOut', name: 'Ökostrom liefern', volume: 300, price: 0.09 },
    { id: 'coalIn', partner: 'industry', kind: 'powerIn', name: 'Kohlestrom beziehen', volume: 250, price: 0.35, co2: 1 },
    { id: 'wasteOut', partner: 'industry', kind: 'wasteOut', name: 'Müll abgeben', volume: 2500, price: 0.02 },
    { id: 'greenIn', partner: 'coast', kind: 'powerIn', name: 'Ökostrom beziehen', volume: 250, price: 0.5, co2: 0 },
    { id: 'goodsCoast', partner: 'coast', kind: 'goods', name: 'Waren liefern', volume: 300, price: 0.1 },
    { id: 'goodsMetro', partner: 'metro', kind: 'goods', name: 'Waren liefern', volume: 600, price: 0.12 },
    { id: 'wasteIn', partner: 'metro', kind: 'wasteIn', name: 'Müll verwerten', volume: 3000, price: 0.015 },
    { id: 'visitors', partner: 'resort', kind: 'visitors', name: 'Ausflugsverkehr', volume: 1500, price: 0.12, share: 1 },
    { id: 'greenResort', partner: 'resort', kind: 'powerOut', name: 'Ökostrom liefern', volume: 200, price: 0.09 },
    { id: 'goodsSea', partner: 'sea', kind: 'goods', name: 'Containerexport', volume: 900, price: 0.13 },
    { id: 'cruise', partner: 'sea', kind: 'visitors', name: 'Kreuzfahrtgäste', volume: 1200, price: 0.14, share: 0.6 },
    { id: 'world', partner: 'air', kind: 'visitors', name: 'Fernreisende', volume: 3000, price: 0.16, share: 1.4 },
    { id: 'hightech', partner: 'air', kind: 'hightech', name: 'Hightech-Export', volume: 900, price: 0.25 }
  ];

  const TRADE_RANK = 2;        // Verträge ab Stufe „Dorf“
  const ROAD_STRENGTH = 0.4;   // Lastwagen schaffen weniger als Güterzüge
  const MIN_SERVED = 4;        // so viele Gebäude müssen an der Fernstraße hängen
  const FREIGHT = [1, 1.5, 2]; // Schienen- und Seefracht je Ausbaustufe

  // Zahl aus zwei Zahlen: für Namen und Stimmen, ohne den Spielzufall zu verändern
  function mix(a, b) {
    let h = Math.imul((a >>> 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b >>> 0, 0x27d4eb2f);
    h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }

  // Welche Nachbarstadt liegt in welcher Richtung? Das ergibt sich allein aus dem Startwert der Karte
  function partnersFor(seed) {
    const order = PROFILES.slice();
    for (let k = order.length - 1; k > 0; k--) {
      const j = mix(seed, k) % (k + 1);
      [order[k], order[j]] = [order[j], order[k]];
    }
    return SIDES.map((side, k) => {
      const profile = order[k];
      const name = profile.names[mix(seed, 100 + k) % profile.names.length];
      return { id: profile.id, name, kind: profile.kind, text: profile.text, side: side.id };
    });
  }

  root.Region = { SIDES, PROFILES, SEA, AIR, OFFERS, TRADE_RANK, ROAD_STRENGTH, MIN_SERVED, FREIGHT, complexTable, partnersFor, mix };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Region;
})(typeof globalThis !== 'undefined' ? globalThis : this);
