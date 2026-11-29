/* Stadtbaumeister – Spiellogik (ohne Grafik, läuft auch in Node) */
(function (root) {
  'use strict';

  const SIZE = 56;

  const TERRAIN = { GRASS: 0, WATER: 1, FOREST: 2 };

  // Die Nummern stehen in Spielständen: nur hinten anfügen, nie umsortieren
  const T = {
    NONE: 0, ROAD: 1, RES: 2, COM: 3, IND: 4,
    COAL: 5, WIND: 6, POLICE: 7, FIRE: 8, SCHOOL: 9, PARK: 10, RUBBLE: 11,
    AVENUE: 12, RAIL: 13, CROSSING: 14, BUS: 15, STATION: 16, HARBOR: 17, AIRPORT: 18,
    SOLAR: 19, GAS: 20, HOSPITAL: 21, UNIVERSITY: 22,
    PLAYGROUND: 23, SPORTS: 24, POOL: 25, CITYPARK: 26, MARINA: 27, ZOO: 28,
    MARKET: 29, CINEMA: 30, THEATER: 31, MUSEUM: 32, STADIUM: 33, FUNPARK: 34, TVTOWER: 35,
    BIKE: 36, ECHARGE: 37, SUBSTATION: 38, TUBE: 39, OFFSHORE: 40, HYDRO: 41, GEOTHERMAL: 42,
    BIOGAS: 43, STORAGE: 44, SEWAGE: 45, RECYCLING: 46, WTE: 47, PLANT: 48, CAMPUS: 49,
    HYDROGEN: 50, VFARM: 51, FAIRGROUND: 52, CONGRESS: 53, HOTEL: 54, TECHPARK: 55, DATACENTER: 56, CONCERTHALL: 57,
    FUTUREHUB: 58
  };
  const LAST_TYPE = T.FUTUREHUB;
  const LAST_TYPE_V7 = T.CONCERTHALL;
  const LAST_TYPE_V6 = T.VFARM;
  const LAST_TYPE_V2 = T.TVTOWER;

  // Daten zu Großanlagen, Nachbarstädten und Menschen (im Browser vorher geladen)
  const Region = root.Region || require('./region.js');
  const Relations = root.Relations || require('./relations.js');
  const Personas = root.Personas || require('./personas.js');
  const { OFFERS, TRADE_RANK } = Region;
  const COMPLEXES = Region.complexTable(T);
  const Upgrades = root.Upgrades || require('./upgrades.js');
  const STAGES = Upgrades.table(T);

  // Was die Ausbaustufen einer Großanlage ändern: [einzeln, Stufe 1, Stufe 2]
  const BONUS = {
    [T.STATION]: { transit: [[0.45, 11], [0.52, 13], [0.58, 15]], demand: [1, 1.4, 1.7] },
    [T.AIRPORT]: { demand: [1, 1.35, 1.6], tickets: [1, 1.25, 1.4], noise: [1, 1.15, 1.3] },
    [T.HARBOR]: { demand: [1, 1.3, 1.5] },
    [T.WIND]: { power: [1, 1.1] },
    [T.SOLAR]: { power: [1, 1.15] },
    [T.HOSPITAL]: { radius: [0, 4] },
    [T.UNIVERSITY]: { appeal: [1, 1.5], campusCom: [0, 25] }
  };
  const HUBS = [T.STATION, T.AIRPORT, T.HARBOR]; // als Einheit 10 % günstiger im Unterhalt
  const HUB_SAVING = 0.9;

  // Wie sehr Sehenswürdigkeiten Gäste aus anderen Städten anziehen
  const ATTRACTION = {
    [T.FUNPARK]: 40, [T.STADIUM]: 25, [T.TVTOWER]: 25, [T.ZOO]: 20, [T.MUSEUM]: 12, [T.THEATER]: 10,
    [T.MARINA]: 8, [T.CITYPARK]: 8, [T.POOL]: 6, [T.MARKET]: 5, [T.CINEMA]: 4
  };
  // Land dazukaufen: Jedes Mal kommt rund um die Karte ein Streifen dazu
  const LAND_STEP = 6;
  const LAND = [{ cost: 30000, rank: 4 }, { cost: 70000, rank: 5 }];
  // Alle Kartengrößen: die erste und je eine nach jedem Kauf
  const SIZES = [SIZE, ...LAND.map((_, k) => SIZE + 2 * LAND_STEP * (k + 1))];
  const MAX_SIZE = SIZES[SIZES.length - 1];

  const LOG_MONTHS = 24;
  const LOG_LIMIT = 400;

  const CATEGORIES = [
    { id: 'zone', name: 'Zonen' },
    { id: 'traffic', name: 'Verkehr' },
    { id: 'subway', name: 'U-Bahn' },
    { id: 'utility', name: 'Energie' },
    { id: 'eco', name: 'Umwelt' },
    { id: 'service', name: 'Dienste' },
    { id: 'leisure', name: 'Freizeit' },
    { id: 'fun', name: 'Unterhaltung' },
    { id: 'business', name: 'Wirtschaft' }
  ];

  /*
   * rank       Stadtstufe, ab der gebaut werden darf (1 = von Anfang an)
   * size       Kantenlänge in Feldern
   * use/power  Stromverbrauch bzw. -erzeugung
   * leisure    Freizeitangebot für Wohnungen im Umkreis: [Stärke, Reichweite]
   * appeal     hebt den Bodenwert: [Stärke, Reichweite]
   * noise      Lärm und Abgase: [Stärke, Reichweite]
   * transit    nimmt Verkehr von den Straßen: [Anteil, Reichweite]; je `mode` zählt das beste Angebot
   * co2        Ausstoß je erzeugter Stromeinheit; saubere Kraftwerke werden zuerst genutzt
   * volatile   Wind und Sonne: Batteriespeicher holen mehr heraus
   * sewage     klärt Abwasser für so viele Menschen
   * recycle    verwertet den Müll von so vielen Menschen; `burn` verbrennt ihn nur
   * toolOnly   Werkzeug, das nie als Gebäude auf der Karte steht
   * tickets    Einnahmen je Einwohner und Monat, höchstens `cap`
   * demand     zusätzliche Nachfrage nach Arbeitsplätzen
   * trips      Verkehr, den das Gebäude anzieht
   * near       wirkt nur, wenn dieses Gebäude in der Nähe steht: [Gebäude, Abstand]
   * beds       Hotelbetten · guests: Messe- oder Kongressgäste im Monat · bedNeed: Betten, die sie brauchen
   * trust      so viel schneller wächst das Vertrauen der Rathäuser
   * revenue    Einnahmen eines Rechenzentrums · heat/heatRadius: Menschen, die seine Abwärme heizt
   * cleanTech  Faktor für den Ausstoß der Industrie · royalty: [€ je Hightech-Arbeitsplatz, höchstens]
   * attraction zieht Gäste aus anderen Städten an
   */
  const BUILDINGS = {
    [T.RES]: { name: 'Wohngebiet', cat: 'zone', cost: 20, upkeep: 0 },
    [T.COM]: { name: 'Gewerbe', cat: 'zone', cost: 20, upkeep: 0 },
    [T.IND]: { name: 'Industrie', cat: 'zone', cost: 20, upkeep: 0 },

    [T.ROAD]: { name: 'Straße', cat: 'traffic', cost: 10, upkeep: 0.2, lanes: 1,
      desc: 'Erschließt Zonen und leitet Strom.' },
    [T.AVENUE]: { name: 'Allee', cat: 'traffic', rank: 3, cost: 30, upkeep: 0.6, lanes: 2.8,
      desc: 'Breite Straße, schluckt viel Verkehr. Lässt sich über eine Straße bauen.' },
    [T.BUS]: { name: 'Bushaltestelle', cat: 'traffic', rank: 2, cost: 150, upkeep: 8, transit: [0.25, 6], mode: 'bus',
      needsRoad: true, desc: 'Weniger Autos in der Umgebung. Muss an eine Straße.' },
    [T.BIKE]: { name: 'Fahrradstation', cat: 'traffic', rank: 2, cost: 180, upkeep: 4, transit: [0.12, 5], mode: 'bike',
      needsRoad: true, desc: 'Leihräder und Stellplätze. Wirkt zusätzlich zu Bus und Bahn.' },
    [T.ECHARGE]: { name: 'E-Ladepark', cat: 'traffic', rank: 3, cost: 500, upkeep: 10, use: 6, charging: [0.6, 8],
      needsRoad: true, desc: 'Mehr Elektroautos im Umkreis: weniger Abgase und CO₂.' },
    [T.RAIL]: { name: 'Gleis', cat: 'traffic', rank: 3, cost: 25, upkeep: 0.5,
      desc: 'Verbindet Bahnhöfe miteinander oder mit dem Kartenrand. Kreuzt Straßen.' },
    [T.CROSSING]: { name: 'Bahnübergang', cost: 25, upkeep: 0.7, lanes: 0.9 },
    [T.STATION]: { name: 'Bahnhof', cat: 'traffic', rank: 3, size: 2, cost: 1200, upkeep: 45, use: 6,
      transit: [0.45, 11], mode: 'rail', demand: { com: 25 }, needsRail: true,
      desc: 'Braucht Gleise zu einem zweiten Bahnhof oder zum Kartenrand. Weniger Stau, mehr Handel.' },
    [T.HARBOR]: { name: 'Hafen', cat: 'traffic', rank: 4, size: 2, cost: 3500, upkeep: 100, use: 12,
      demand: { ind: 70 }, noise: [0.12, 5], trips: 150, needsWater: true,
      desc: 'Muss ans Wasser. Zieht viel Industrie an.' },
    [T.AIRPORT]: { name: 'Flughafen', cat: 'traffic', rank: 5, size: 4, cost: 18000, upkeep: 420, use: 50,
      demand: { com: 110, ind: 80 }, noise: [0.4, 12], trips: 500, tickets: [0.03, 450],
      desc: 'Viel neue Nachfrage und Einnahmen, aber laut.' },

    [T.TUBE]: { name: 'U-Bahn-Tunnel', cat: 'subway', rank: 3, cost: 60, upkeep: 0.4, toolOnly: true,
      desc: 'Verläuft unter Häusern, Straßen und Flüssen. Mit der Maus ziehen.' },
    [T.SUBSTATION]: { name: 'U-Bahn-Station', cat: 'subway', rank: 3, cost: 900, upkeep: 28, use: 5,
      transit: [0.3, 7], mode: 'subway', needsRoad: true,
      desc: 'Verbinde zwei Stationen (mindestens 5 Felder Abstand) mit einem Tunnel. Bringt Fahrgeld.' },

    [T.COAL]: { name: 'Kohlekraftwerk', cat: 'utility', cost: 3000, upkeep: 60, power: 300, co2: 1,
      desc: 'Billiger Strom mit viel Dreck und CO₂. Läuft nur, wenn sauberer Strom nicht reicht.' },
    [T.WIND]: { name: 'Windrad', cat: 'utility', cost: 900, upkeep: 10, power: 55, co2: 0, volatile: true,
      desc: 'Sauberer Strom. Wird vor Kohle und Gas genutzt.' },
    [T.SOLAR]: { name: 'Solarpark', cat: 'utility', rank: 2, size: 2, cost: 2400, upkeep: 20, power: 170, co2: 0,
      volatile: true, desc: 'Sauber und günstig im Unterhalt.' },
    [T.STORAGE]: { name: 'Batteriespeicher', cat: 'utility', rank: 3, cost: 1200, upkeep: 12, storage: 150,
      desc: 'Rettet überschüssigen Wind- und Sonnenstrom: bis zu 30 % mehr Leistung im selben Netz.' },
    [T.HYDRO]: { name: 'Wasserkraftwerk', cat: 'utility', rank: 3, size: 2, cost: 4000, upkeep: 40, power: 280, co2: 0,
      needsWater: true, desc: 'Gleichmäßiger sauberer Strom. Muss ans Wasser.' },
    [T.OFFSHORE]: { name: 'Offshore-Windpark', cat: 'utility', rank: 3, size: 2, cost: 4200, upkeep: 40, power: 340,
      co2: 0, volatile: true, onWater: true,
      desc: 'Steht im Wasser, höchstens 1 Feld Abstand zu Straße oder Gebäude (Stromkabel).' },
    [T.BIOGAS]: { name: 'Biogasanlage', cat: 'utility', rank: 3, size: 2, cost: 2600, upkeep: 55, power: 200, co2: 0.08,
      recycle: 1500, noise: [0.06, 3], desc: 'Fast klimafreundlicher Strom aus Bioabfall.' },
    [T.GEOTHERMAL]: { name: 'Geothermie-Werk', cat: 'utility', rank: 4, size: 2, cost: 9000, upkeep: 90, power: 560,
      co2: 0, desc: 'Viel sauberer Strom aus Erdwärme.' },
    [T.GAS]: { name: 'Gaskraftwerk', cat: 'utility', rank: 4, size: 2, cost: 8000, upkeep: 190, power: 1100, co2: 0.45,
      noise: [0.35, 6], desc: 'Sehr viel Strom bei mäßigem Dreck und CO₂.' },

    [T.PLANT]: { name: 'Aufforsten', cat: 'eco', cost: 25, upkeep: 0, toolOnly: true,
      desc: 'Pflanzt Wald. Er bindet CO₂ und filtert die Luft.' },
    [T.SEWAGE]: { name: 'Kläranlage', cat: 'eco', rank: 2, size: 2, cost: 800, upkeep: 14, use: 6, sewage: 6000,
      noise: [0.05, 3], desc: 'Bringt Gebühren. Reinigt das Abwasser von 6.000 Menschen. Hält Flüsse und Seen sauber.' },
    [T.RECYCLING]: { name: 'Recyclinghof', cat: 'eco', rank: 2, size: 2, cost: 700, upkeep: 12, use: 4,
      recycle: 4000, trips: 40, desc: 'Verwertet den Müll von 4.000 Menschen und bringt Gebühren.' },
    [T.WTE]: { name: 'Müllheizkraftwerk', cat: 'eco', rank: 4, size: 2, cost: 7000, upkeep: 150, power: 300, co2: 0.35,
      burn: 20000, noise: [0.18, 5],
      desc: 'Verbrennt den Müll von 20.000 Menschen zu Strom. Das zählt nicht als Recycling.' },
    [T.VFARM]: { name: 'Vertikale Farm', cat: 'eco', rank: 4, cost: 2200, upkeep: 35, use: 6, absorb: 14,
      appeal: [0.06, 3], demand: { com: 6 }, desc: 'Gemüse auf vielen Etagen. Bindet CO₂.' },
    [T.CAMPUS]: { name: 'Umwelt-Campus', cat: 'eco', rank: 4, size: 2, cost: 6500, upkeep: 160, use: 14,
      appeal: [0.12, 6], demand: { com: 20 }, trips: 60,
      desc: 'Forschung für saubere Technik: Industrie stößt ein Viertel weniger aus.' },
    [T.HYDROGEN]: { name: 'Wasserstoffwerk', cat: 'eco', rank: 5, size: 2, cost: 11000, upkeep: 220, use: 90,
      desc: 'Bei mindestens 80 % Ökostrom heizt die Industrie mit grünem Wasserstoff: 40 % weniger Ausstoß.' },

    [T.POLICE]: { name: 'Polizei', cat: 'service', cost: 600, upkeep: 35, use: 4, radius: 9, cover: 'police',
      desc: 'Senkt die Kriminalität.' },
    [T.FIRE]: { name: 'Feuerwehr', cat: 'service', cost: 600, upkeep: 35, use: 4, radius: 9, cover: 'fire',
      desc: 'Löscht Brände. Nötig für große Industrie.' },
    [T.SCHOOL]: { name: 'Schule', cat: 'service', cost: 800, upkeep: 45, use: 4, radius: 9, cover: 'school',
      desc: 'Bildung für höhere Wohnstufen.' },
    [T.HOSPITAL]: { name: 'Krankenhaus', cat: 'service', rank: 3, size: 2, cost: 2800, upkeep: 130, use: 10,
      radius: 13, cover: 'hospital', trips: 80,
      desc: 'Gesundheit. Nötig für die höchste Wohnstufe.' },
    [T.UNIVERSITY]: { name: 'Universität', cat: 'service', rank: 4, size: 3, cost: 7500, upkeep: 240, use: 18,
      appeal: [0.1, 7], trips: 120,
      desc: 'Ermöglicht Hightech-Industrie (höchste Industriestufe).' },

    [T.PARK]: { name: 'Park', cat: 'leisure', cost: 60, upkeep: 1.5, leisure: [0.14, 4], appeal: [0.2, 4],
      desc: 'Hebt den Bodenwert.' },
    [T.PLAYGROUND]: { name: 'Spielplatz', cat: 'leisure', cost: 90, upkeep: 3, leisure: [0.18, 4], appeal: [0.08, 3],
      desc: 'Günstiges Freizeitangebot für die Nachbarschaft.' },
    [T.SPORTS]: { name: 'Sportplatz', cat: 'leisure', rank: 2, size: 2, cost: 600, upkeep: 22,
      leisure: [0.3, 8], appeal: [0.08, 4],
      desc: 'Freizeit für ein ganzes Viertel.' },
    [T.POOL]: { name: 'Freibad', cat: 'leisure', rank: 3, size: 2, cost: 1400, upkeep: 55, use: 6,
      leisure: [0.34, 10], appeal: [0.12, 5], tickets: [0.008, 30],
      desc: 'Sehr beliebt, bringt etwas Eintritt.' },
    [T.CITYPARK]: { name: 'Stadtpark', cat: 'leisure', rank: 3, size: 3, cost: 1500, upkeep: 30,
      leisure: [0.42, 10], appeal: [0.3, 7],
      desc: 'Große grüne Oase mit See. Hebt den Bodenwert stark.' },
    [T.MARINA]: { name: 'Yachthafen', cat: 'leisure', rank: 3, size: 2, cost: 1700, upkeep: 40,
      leisure: [0.26, 9], appeal: [0.22, 6], tickets: [0.008, 36], needsWater: true,
      desc: 'Muss ans Wasser. Macht die Gegend edel.' },
    [T.ZOO]: { name: 'Zoo', cat: 'leisure', rank: 4, size: 3, cost: 5000, upkeep: 170, use: 8,
      leisure: [0.36, 13], appeal: [0.08, 5], tickets: [0.015, 140], trips: 180, demand: { com: 12 },
      desc: 'Zieht Besucher aus der ganzen Stadt an.' },

    [T.MARKET]: { name: 'Marktplatz', cat: 'fun', rank: 2, size: 2, cost: 700, upkeep: 18, use: 3,
      leisure: [0.2, 7], appeal: [0.1, 4], tickets: [0.008, 24], trips: 60, demand: { com: 10 },
      desc: 'Treffpunkt mit Ständen. Gut für Geschäfte.' },
    [T.CINEMA]: { name: 'Kino', cat: 'fun', rank: 2, cost: 800, upkeep: 30, use: 5,
      leisure: [0.24, 9], tickets: [0.012, 28], trips: 60,
      desc: 'Unterhaltung auf kleinem Raum.' },
    [T.THEATER]: { name: 'Theater', cat: 'fun', rank: 3, size: 2, cost: 2400, upkeep: 85, use: 8,
      leisure: [0.32, 11], appeal: [0.16, 6], tickets: [0.01, 55], trips: 70,
      desc: 'Kultur, die die Gegend aufwertet.' },
    [T.MUSEUM]: { name: 'Museum', cat: 'fun', rank: 4, size: 2, cost: 3200, upkeep: 95, use: 8,
      leisure: [0.26, 12], appeal: [0.16, 6], tickets: [0.008, 60], trips: 60,
      desc: 'Kultur mit großer Reichweite.' },
    [T.STADIUM]: { name: 'Stadion', cat: 'fun', rank: 4, size: 3, cost: 8000, upkeep: 240, use: 22,
      leisure: [0.36, 15], noise: [0.12, 5], tickets: [0.025, 260], trips: 450, demand: { com: 22 },
      desc: 'Großes Freizeitangebot und gute Einnahmen, aber voller Straßen.' },
    [T.FUNPARK]: { name: 'Freizeitpark', cat: 'fun', rank: 5, size: 4, cost: 12000, upkeep: 330, use: 30,
      leisure: [0.45, 17], noise: [0.12, 6], tickets: [0.03, 420], trips: 450, demand: { com: 30 },
      desc: 'Mit Riesenrad und Achterbahn. Lockt Touristen.' },
    [T.TVTOWER]: { name: 'Fernsehturm', cat: 'fun', rank: 6, size: 2, cost: 15000, upkeep: 180, use: 12,
      leisure: [0.24, 20], appeal: [0.18, 10], tickets: [0.012, 200], trips: 90, demand: { com: 40 },
      desc: 'Das Wahrzeichen deiner Metropole.' },

    [T.CONCERTHALL]: { name: 'Konzerthaus', cat: 'fun', rank: 5, size: 2, cost: 11000, upkeep: 160, use: 12,
      leisure: [0.28, 12], appeal: [0.28, 8], tickets: [0.01, 120], attraction: 22, trips: 80,
      desc: 'Wertet das Viertel stark auf. Lässt sich zur Philharmonie und zum Opernhaus ausbauen.' },

    [T.FAIRGROUND]: { name: 'Messegelände', cat: 'business', rank: 5, size: 4, cost: 24000, upkeep: 300, use: 40,
      guests: 6000, bedNeed: 300, demand: { com: 30 }, noise: [0.1, 5], attraction: 12, trips: 400, needsRoad: true,
      desc: 'Wechselnde Messen bringen Gäste. Stärker mit Fernbahn oder Flughafen und mit genug Hotelbetten.' },
    [T.CONGRESS]: { name: 'Kongresszentrum', cat: 'business', rank: 5, size: 3, cost: 14000, upkeep: 180, use: 18,
      guests: 1200, bedNeed: 150, trust: 0.25, demand: { com: 20 }, trips: 200, needsRoad: true,
      desc: 'Die Rathäuser fassen schneller Vertrauen. Braucht für volle Wirkung genug Hotelbetten.' },
    [T.HOTEL]: { name: 'Hotel', cat: 'business', rank: 4, size: 2, cost: 4000, upkeep: 70, use: 10, beds: 300, trips: 60,
      needsRoad: true, desc: 'Betten für Messe, Kongresse und Besucher. Belegte Betten bringen Geld.' },
    [T.TECHPARK]: { name: 'Technologiepark', cat: 'business', rank: 5, size: 3, cost: 12000, upkeep: 200, use: 20,
      cleanTech: 0.9, royalty: [0.05, 250], demand: { ind: 40, com: 10 }, appeal: [0.08, 5], trips: 150,
      near: [T.UNIVERSITY, 10],
      desc: 'Sauberere Industrie und Lizenzeinnahmen. Höchstens 10 Felder von einer Universität entfernt.' },
    [T.DATACENTER]: { name: 'Rechenzentrum', cat: 'business', rank: 4, size: 2, cost: 9000, upkeep: 90, use: 120,
      revenue: 220, heat: 2500, heatRadius: 8, noise: [0.04, 3], trips: 20,
      desc: 'Einnahmen bei hohem Strombedarf. Die Abwärme heizt Wohnungen im Umkreis: weniger CO₂.' },
    [T.FUTUREHUB]: { name: 'Zukunftszentrum', cat: 'business', rank: 7, size: 2, cost: 25000, upkeep: 150, use: 30,
      future: 8, trips: 80, needsRoad: true,
      desc: 'Rundherum entsteht ein Zukunftsquartier: Dort dürfen Zonen mit viel Ökostrom auf Stufe 6 wachsen.' },

    [T.RUBBLE]: { name: 'Trümmer', cost: 0, upkeep: 0 }
  };

  // Werte je Ausbaustufe: Jede baut auf der vorigen auf
  const DEFS = Object.fromEntries(Object.entries(STAGES).map(([type, list]) => {
    const defs = [BUILDINGS[type]];
    for (let k = 1; k < list.length; k++) defs.push({ ...defs[k - 1], ...list[k].stats });
    return [type, defs];
  }));
  const MAX_STAGE = Math.max(...Object.values(STAGES).map((list) => list.length - 1));
  // Welche Werte gelten für das Gebäude auf Feld i?
  const defOf = (s, i) => (s.stage[i] ? DEFS[s.type[i]][s.stage[i]] : BUILDINGS[s.type[i]]);
  // Ausgebaute Häuser und die Wirtschaftsbauten tragen den Namen ihrer Stufe
  const nameOf = (s, i) => (STAGES[s.type[i]] && (s.stage[i] || BUILDINGS[s.type[i]].cat === 'business')
    ? STAGES[s.type[i]][s.stage[i]].name : BUILDINGS[s.type[i]].name);

  // Wirtschaftsbauten: Von gleichen zählt das größte ganz, jedes weitere weniger
  const SHARED = [T.FAIRGROUND, T.CONGRESS, T.TECHPARK, T.DATACENTER];
  const GUEST_VALUE = { fair: 0.07, congress: 0.09, bed: 0.45 };

  // Städtische Umweltprogramme. Die Reihenfolge steht in Spielständen: nur hinten anfügen
  const POLICIES = [
    { id: 'solar', name: 'Solardächer fördern', rank: 2, perHead: 0.03,
      desc: 'Häuser erzeugen Strom auf dem Dach: 30 % weniger Bedarf aus dem Netz.' },
    { id: 'green', name: 'Gründächer & Stadtgrün', rank: 2, perHead: 0.025,
      desc: 'Begrünte Dächer und Straßenbäume: bessere Luft, höherer Bodenwert.' },
    { id: 'heat', name: 'Wärmepumpen & Dämmung', rank: 3, perHead: 0.03,
      desc: 'Heizen stößt viel weniger CO₂ aus, mit Ökostrom fast keins. Braucht 15 % mehr Strom.' },
    { id: 'emobil', name: 'E-Mobilität', rank: 3, perHead: 0.03,
      desc: 'Elektroautos: viel weniger Abgase. Je sauberer der Strom, desto weniger CO₂. 10 % mehr Strombedarf.' },
    { id: 'fares', name: 'Günstiger Nahverkehr', rank: 3, perHead: 0.015,
      desc: 'Mehr Menschen fahren Bus, Rad und Bahn. Die U-Bahn nimmt kaum noch Fahrgeld ein.' },
    { id: 'rules', name: 'Saubere-Industrie-Auflagen', rank: 3, perHead: 0,
      desc: 'Industrie wird deutlich sauberer, siedelt sich aber etwas zögerlicher an.' }
  ];

  const share = (v) => `${Math.floor(v * 100)} %`;

  // Umweltziele: einmal erreicht, gibt es eine Belohnung. Auch hier nur hinten anfügen
  const GOALS = [
    { id: 'air', name: 'Saubere Luft', pop: 500, reward: 1500,
      text: 'Keine Kohle in Betrieb und höchstens 5 % Verschmutzung in den Wohnungen',
      test: (s) => s.stats.avgPollution <= 0.05 && s.stats.coalUsed < 0.5,
      now: (s) => `${Math.round(s.stats.avgPollution * 100)} % Dreck${s.stats.coalUsed < 0.5 ? '' : ', Kohle läuft'}` },
    { id: 'subway', name: 'Die erste U-Bahn-Linie', pop: 0, reward: 3000, text: '3 Stationen in einem Netz',
      test: (s) => s.stats.longestLine >= 3, now: (s) => `${s.stats.longestLine} Stationen` },
    { id: 'cycle', name: 'Kreislaufstadt', pop: 2000, reward: 4000, text: '90 % Recycling und alles Abwasser geklärt',
      test: (s) => s.stats.eco.recycling >= 0.9 && s.stats.eco.water >= 1,
      now: (s) => `Recycling ${share(s.stats.eco.recycling)}, Abwasser ${share(s.stats.eco.water)}` },
    { id: 'renew', name: '100 % Ökostrom', pop: 2000, reward: 6000, text: 'Kohle und Gas stehen still',
      test: (s) => s.stats.eco.renewable >= 0.995 && s.stats.powerSupply >= s.stats.powerDemand,
      now: (s) => share(s.stats.eco.renewable) },
    { id: 'mobility', name: 'Verkehrswende', pop: 5000, reward: 8000, text: '35 % der Wege ohne Auto',
      test: (s) => s.stats.avgTransit >= 0.35, now: (s) => share(s.stats.avgTransit) },
    { id: 'neutral', name: 'Klimaneutrale Stadt', pop: 5000, reward: 25000,
      text: 'Wälder und Parks binden so viel CO₂, wie die Stadt ausstößt',
      test: (s) => s.stats.eco.net <= 0 && s.stats.eco.renewable >= 0.99,
      now: (s) => `${Math.round(s.stats.eco.net).toLocaleString('de-DE')} t je Monat` }
  ];

  // Woraus sich der Öko-Index zusammensetzt
  const ECO_PARTS = [
    { id: 'climate', name: 'Klima (CO₂ je Einwohner)', weight: 0.3 },
    { id: 'energy', name: 'Ökostrom', weight: 0.2 },
    { id: 'air', name: 'Saubere Luft', weight: 0.2 },
    { id: 'recycling', name: 'Recycling', weight: 0.1 },
    { id: 'water', name: 'Sauberes Wasser', weight: 0.1 },
    { id: 'mobility', name: 'Wege ohne Auto', weight: 0.1 }
  ];
  const ECO_GRADES = [[85, 'A'], [70, 'B'], [55, 'C'], [40, 'D'], [25, 'E'], [0, 'F']];

  // Förderungen in vier Stufen. Wirkung und Kosten gelten je Stufe. Nur hinten anfügen
  const SUBSIDIES = [
    { id: 'housing', name: 'Wohnungsbau', rank: 2, perHead: 0.014, demand: { res: 0.06 },
      desc: 'Zuschüsse für neue Wohnungen: mehr Nachfrage nach Wohngebieten.' },
    { id: 'business', name: 'Gewerbe & Gründungen', rank: 2, perHead: 0.014, demand: { com: 0.06 },
      desc: 'Gründerzuschüsse: mehr Nachfrage nach Gewerbe.' },
    { id: 'industry', name: 'Industrie & Technik', rank: 2, perHead: 0.014, demand: { ind: 0.06 },
      desc: 'Förderung für Betriebe: mehr Nachfrage nach Industrie.' },
    { id: 'culture', name: 'Kultur & Vereine', rank: 2, perHead: 0.014, mood: 2,
      desc: 'Feste, Vereine und freier Eintritt: Die Menschen sind zufriedener.' },
    { id: 'social', name: 'Familien & Soziales', rank: 2, perHead: 0.014, mood: 1.5, calm: 0.08,
      desc: 'Jugendtreffs und Beratung: zufriedenere Menschen und weniger Kriminalität.' }
  ];
  const SUBSIDY_LEVELS = ['Aus', 'Etwas', 'Spürbar', 'Stark'];

  // Etats der Dienste in Prozent: Sie ändern Unterhalt und Reichweite. Nur hinten anfügen
  const SERVICES = [
    { id: 'police', name: 'Polizei' },
    { id: 'fire', name: 'Feuerwehr' },
    { id: 'school', name: 'Schulen' },
    { id: 'hospital', name: 'Gesundheit' }
  ];
  const SERVICE_STEPS = [50, 75, 100, 125, 150];
  const TAXES = { res: 'tax', com: 'taxCom', ind: 'taxInd' };
  const MAX_TAX = 20;
  // Posten der Monatsabrechnung; die Reihenfolge steht in Spielständen: nur hinten anfügen
  const BUDGET_KEYS = ['income', 'upkeep', 'tickets', 'admin', 'fees', 'fares', 'fund', 'programs', 'trade', 'imports',
    'subsidies', 'business'];

  const policyBit = (id) => 1 << POLICIES.findIndex((p) => p.id === id);
  const hasPolicy = (s, id) => (s.policies & policyBit(id)) !== 0;

  const BULLDOZE = 'bulldoze';
  const UNTUBE = 'untube';
  const TUBE_WATER_COST = 150;
  const MAX_TRANSIT = 0.75;
  const SUBWAY_SPACING = 5;
  const BULLDOZE_COST = 5;
  const BRIDGE_COST = 50;
  const RAIL_BRIDGE_COST = 80;
  const CLEAR_COST = 5;
  const MAX_LEVEL = 6;
  // Die oberste Stufe gibt es nur im Zukunftsquartier und nur mit viel Ökostrom
  const FUTURE_LEVEL = 6;
  const FUTURE_RENEWABLE = 0.8;
  const BUILD_MONTHS = 2;
  const ROAD_CAPACITY = 1600;

  // Einwohner bzw. Arbeitsplätze je Ausbaustufe
  const RES_POP = [0, 8, 16, 28, 45, 72, 110];
  const COM_JOBS = [0, 5, 9, 17, 27, 42, 64];
  const IND_JOBS = [0, 7, 12, 20, 30, 36, 48];

  // Stadtstufe, ab der eine Zone so hoch wachsen darf
  const LEVEL_RANK = [1, 1, 1, 2, 3, 4, 7];
  // Passivhäuser: So viel weniger Heiz-CO₂ verursacht ein Mensch im Zukunftsquartier (sonst 0,04)
  const FUTURE_HEAT_SAVING = 0.025;

  // Stufe 1 ist die Siedlung ganz am Anfang; jede weitere wird ab `pop` Einwohnern erreicht
  const MILESTONES = [
    { pop: 100, name: 'Dorf', bonus: 1000 },
    { pop: 500, name: 'Kleinstadt', bonus: 2000 },
    { pop: 2000, name: 'Stadt', bonus: 5000 },
    { pop: 5000, name: 'Großstadt', bonus: 9000 },
    { pop: 12000, name: 'Metropole', bonus: 18000 },
    { pop: 25000, name: 'Weltstadt', bonus: 40000 },
    { pop: 45000, name: 'Megastadt', bonus: 70000 },
    { pop: 65000, name: 'Zukunftsmetropole', bonus: 120000 }
  ];
  // So viele Stadtstufen gab es bis Format 7
  const MILESTONES_V7 = 6;
  const RANK_NAMES = ['Siedlung', ...MILESTONES.map((m) => m.name)];

  const isZone = (t) => t === T.RES || t === T.COM || t === T.IND;
  const isRoad = (t) => t === T.ROAD || t === T.AVENUE || t === T.CROSSING;
  const isRail = (t) => t === T.RAIL || t === T.CROSSING;
  const conducts = (t) => t !== T.NONE && t !== T.RUBBLE;
  const toolOnly = (t) => Boolean(BUILDINGS[t] && BUILDINGS[t].toolOnly);
  const sizeOf = (t) => (BUILDINGS[t] && BUILDINGS[t].size) || 1;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  const rank = (s) => s.milestone + 1;
  const unlocked = (s, type) => s.sandbox || ((BUILDINGS[type] && BUILDINGS[type].rank) || 1) <= rank(s);

  /* ---------- Mehrere Felder große Gebäude ---------- */
  // `part` merkt je Feld den Abstand zur oberen linken Ecke (0 = diese Ecke selbst)
  const anchorOf = (s, i) => i - (s.part[i] >> 3) * s.size - (s.part[i] & 7);

  function footprint(s, anchor) {
    const n = sizeOf(s.type[anchor]), out = [];
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) out.push(anchor + dy * s.size + dx);
    return out;
  }

  /* ---------- Zufall (mit Startwert, damit Karten reproduzierbar sind) ---------- */
  function rand(s) {
    s.rng = (s.rng + 0x6D2B79F5) >>> 0;
    let t = s.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const smooth = (t) => t * t * (3 - 2 * t);

  // Weich gemittelt zwischen den vier Gitterpunkten `point(i, j)` rund um (gx, gy)
  function smoothNoise(point, gx, gy) {
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = smooth(gx - x0), fy = smooth(gy - y0);
    const a = point(x0, y0) + (point(x0 + 1, y0) - point(x0, y0)) * fx;
    const b = point(x0, y0 + 1) + (point(x0 + 1, y0 + 1) - point(x0, y0 + 1)) * fx;
    return a + (b - a) * fy;
  }

  function valueNoise(s, size, cell) {
    const g = Math.ceil(size / cell) + 2;
    const pts = [];
    for (let i = 0; i < g * g; i++) pts.push(rand(s));
    const point = (i, j) => pts[j * g + i];
    return (x, y) => smoothNoise(point, x / cell, y / cell);
  }

  function generateTerrain(s) {
    const n = s.size;
    const lakes = valueNoise(s, n, 11);
    const woods = valueNoise(s, n, 7);
    const detail = valueNoise(s, n, 3);

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        if (lakes(x, y) * 0.8 + detail(x, y) * 0.2 > 0.76) s.terrain[i] = TERRAIN.WATER;
        else if (woods(x, y) * 0.75 + detail(x, y) * 0.25 > 0.66) s.terrain[i] = TERRAIN.FOREST;
        s.variant[i] = Math.floor(rand(s) * 256);
      }
    }

    // Ein Fluss quer durch die Karte
    const vertical = rand(s) < 0.5;
    const base = n * (rand(s) < 0.5 ? 0.22 : 0.76);
    const phase = rand(s) * 6.28;
    const river = { vertical, base, phase };
    for (let a = 0; a < n; a++) {
      const c = riverAt(river, a);
      for (let w = 0; w < 3; w++) {
        const b = c + w;
        if (b < 0 || b >= n) continue;
        s.terrain[vertical ? a * n + b : b * n + a] = TERRAIN.WATER;
      }
    }
    return river;
  }

  const riverAt = (river, a) => Math.round(river.base + Math.sin(a / 8 + river.phase) * 4 + Math.sin(a / 3.7) * 1.2);

  // Der Verlauf des Flusses der ursprünglichen Karte, auch über ihren Rand hinaus
  function riverOf(seed) {
    return generateTerrain({
      size: SIZE, seed, rng: seed, terrain: new Uint8Array(SIZE * SIZE), variant: new Uint8Array(SIZE * SIZE)
    });
  }

  /* ---------- Lage trotz Landkauf ---------- */
  // So viele Felder ist die erste Karte durch Landkäufe vom Rand weggerückt
  const originOf = (s) => (s.size - SIZE) / 2;

  // Feste Nummer eines Feldes, die Landkäufe übersteht; auf der ersten Karte ist es sein ursprünglicher Index
  function placeOf(s, i) {
    const origin = originOf(s), x = (i % s.size) - origin, y = ((i / s.size) | 0) - origin;
    if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) return y * SIZE + x;
    // Zugekaufte Felder zählen hinter denen der ersten Karte weiter
    const margin = (MAX_SIZE - SIZE) / 2;
    return SIZE * SIZE + (y + margin) * MAX_SIZE + x + margin;
  }

  // Alles, was je Feld gespeichert oder berechnet wird
  function tileArrays(count) {
    const out = { unit: new Int32Array(count) };
    for (const key of [
      'tube',          // U-Bahn-Tunnel unter dem Feld
      'terrain', 'type', 'level', 'burning', 'variant',
      'part',          // Lage innerhalb eines großen Gebäudes
      'stage',         // Ausbaustufe eines einzelnen Gebäudes (0 = wie gebaut)
      'style',         // Bauart eines Zonengebäudes: Wohlstand * 8 + Entwurf * 2 + Farbe
      'work',          // Monate, die noch gebaut wird
      // abgeleitete Werte
      'powered', 'access', 'police', 'fire', 'school', 'hospital', 'active',
      'future',        // liegt das Feld in einem Zukunftsquartier?
      'line',          // Nummer der U-Bahn-Linie unter dem Feld
      'tier'           // Ausbaustufe der Großanlage
    ]) out[key] = new Uint8Array(count);
    for (const key of [
      'load',          // Auslastung eines Kraftwerks von 0 bis 1
      'riders',        // Fahrgäste je U-Bahn-Station
      'railRiders',    // Fahrgäste je Bahnhof
      'flow',          // Passagiere je Flughafen bzw. Container je Hafen
      'guests',        // Gäste je Messe, Kongresszentrum oder Hotel
      'earned',        // Einnahmen je Wirtschaftsbau
      'warmed',        // Menschen, die ein Rechenzentrum mitheizt
      'charging', 'pollution', 'crime', 'value', 'leisure', 'traffic', 'congestion', 'transit'
    ]) out[key] = new Float32Array(count);
    return out;
  }

  function create(seed, size = SIZE) {
    const s = {
      size,
      seed: seed >>> 0,
      rng: seed >>> 0,
      money: 20000,
      tax: 9,          // Wohnsteuer
      taxCom: 9,       // Gewerbesteuer
      taxInd: 9,       // Industriesteuer
      subsidies: SUBSIDIES.map(() => 0),
      services: SERVICES.map(() => 100),
      month: 0,
      disasters: true,
      sandbox: false,
      milestone: 0,
      policies: 0,     // eingeschaltete Umweltprogramme (Bitmuster)
      goals: 0,        // erreichte Umweltziele (Bitmuster)
      grace: 0,        // restliche Monate Schonfrist
      trade: 0,        // abgeschlossene Handelsverträge (Bitmuster)
      log: new Map(),  // Verlauf je Gebäude: Ecke -> { type, built, values }
      partners: Region.partnersFor(seed >>> 0),
      ties: Relations.create(),   // Beziehungen zu den Nachbarstädten
      people: Personas.create(),  // zehn Menschen, ihre Berichte und Gespräche
      perks: { price: {}, volume: {}, dirt: {}, demand: { res: 0, com: 0, ind: 0 }, mood: 0 },
      groups: new Map(),   // Großanlagen (je Feld stehen Einheit und Stufe in `unit` und `tier`)
      links: null,         // Fernanschlüsse an den Kartenrändern
      ...tileArrays(size * size),
      stats: {},
      budget: Object.fromEntries(BUDGET_KEYS.map((k) => [k, 0]))
    };
    generateTerrain(s);
    recompute(s);
    return s;
  }

  /* ---------- Bauen ---------- */
  const no = (reason, tiles = []) => ({ ok: false, cost: 0, reason, tiles });

  const inMap = (s, x, y) => x >= 0 && y >= 0 && x < s.size && y < s.size;

  // Ist eines der Felder rund um das Rechteck passend?
  function borders(s, x0, y0, n, test) {
    for (let k = 0; k < n; k++) {
      for (const [x, y] of [[x0 + k, y0 - 1], [x0 + k, y0 + n], [x0 - 1, y0 + k], [x0 + n, y0 + k]]) {
        if (inMap(s, x, y) && test(y * s.size + x)) return true;
      }
    }
    return false;
  }

  /*
   * Was würde passieren, wenn hier gebaut wird? Liefert auch alle betroffenen Felder.
   * Bei großen Gebäuden liegt (x, y) in ihrer Mitte.
   */
  function canBuild(s, x, y, tool) {
    if (!inMap(s, x, y)) return no('Außerhalb der Karte');
    const i = y * s.size + x;

    if (tool === UNTUBE) {
      if (!s.tube[i]) return no('Hier ist kein Tunnel', [[x, y]]);
      if (s.type[i] === T.SUBSTATION) return no('Erst die Station abreißen', [[x, y]]);
      return { ok: true, cost: BULLDOZE_COST, tiles: [[x, y]], anchor: i };
    }

    if (tool === BULLDOZE) {
      const type = s.type[i];
      if (type === T.NONE && s.terrain[i] !== TERRAIN.FOREST) return no('Nichts abzureißen', [[x, y]]);
      const a = sizeOf(type) > 1 ? anchorOf(s, i) : i;
      const tiles = footprint(s, a).map((j) => [j % s.size, (j / s.size) | 0]);
      return { ok: true, cost: BULLDOZE_COST * tiles.length, tiles, anchor: a };
    }

    const building = BUILDINGS[tool];
    if (!building) return no('Unbekanntes Werkzeug');
    const n = sizeOf(tool);
    const x0 = x - ((n - 1) >> 1), y0 = y - ((n - 1) >> 1);
    const tiles = [];
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) tiles.push([x0 + dx, y0 + dy]);

    if (!unlocked(s, tool)) return no(`Erst ab Stufe „${RANK_NAMES[building.rank - 1]}“`, tiles);

    if (tool === T.TUBE) {
      if (s.tube[i]) return no('Hier ist schon ein Tunnel', tiles);
      const cost = s.terrain[i] === TERRAIN.WATER ? TUBE_WATER_COST : building.cost;
      return { ok: true, cost, tiles, anchor: i };
    }
    if (tool === T.PLANT) {
      if (s.burning[i]) return no('Hier brennt es!', tiles);
      if (s.terrain[i] === TERRAIN.FOREST && s.type[i] === T.NONE) return no('Steht schon Wald', tiles);
      if (s.terrain[i] === TERRAIN.WATER) return no('Im Wasser wächst kein Wald', tiles);
      if (s.type[i] !== T.NONE && s.type[i] !== T.RUBBLE) return no('Feld ist belegt – erst abreißen', tiles);
      return { ok: true, cost: building.cost + (s.type[i] === T.RUBBLE ? CLEAR_COST : 0), tiles, anchor: i };
    }

    let cost = building.cost, becomes = tool;
    for (const [tx, ty] of tiles) {
      if (!inMap(s, tx, ty)) return no('Passt nicht auf die Karte', tiles.filter(([a, b]) => inMap(s, a, b)));
      const j = ty * s.size + tx;
      const type = s.type[j], terrain = s.terrain[j];
      if (s.burning[j]) return no('Hier brennt es!', tiles);
      if (type === tool) return no('Steht schon da', tiles);

      // Gleis über Straße (oder umgekehrt) ergibt einen Bahnübergang
      if ((tool === T.RAIL && isRoad(type) && type !== T.CROSSING) || (tool === T.ROAD && type === T.RAIL)) {
        becomes = T.CROSSING;
        cost = BUILDINGS[T.CROSSING].cost;
        continue;
      }
      if (tool === T.AVENUE && type === T.ROAD) {
        cost = building.cost - BUILDINGS[T.ROAD].cost;
        if (terrain === TERRAIN.WATER) cost += BRIDGE_COST;
        continue;
      }

      const replaceable = type === T.NONE || type === T.RUBBLE || (isZone(type) && s.level[j] === 0);
      if (!replaceable) return no(n > 1 ? `Braucht ${n} × ${n} freie Felder` : 'Feld ist belegt – erst abreißen', tiles);

      if (building.onWater) {
        if (terrain !== TERRAIN.WATER || type !== T.NONE) return no('Gehört ganz ins Wasser', tiles);
      } else if (terrain === TERRAIN.WATER) {
        if (tool === T.ROAD) cost = BRIDGE_COST;
        else if (tool === T.AVENUE) cost = BRIDGE_COST + building.cost;
        else if (tool === T.RAIL) cost = RAIL_BRIDGE_COST;
        else return no('Auf Wasser gehen nur Brücken', tiles);
      } else if (terrain === TERRAIN.FOREST || type === T.RUBBLE) cost += CLEAR_COST;
    }

    if (building.needsWater && !borders(s, x0, y0, n, (j) => s.terrain[j] === TERRAIN.WATER && s.type[j] === T.NONE)) {
      return no('Muss direkt am Wasser stehen', tiles);
    }
    if (building.needsRoad && !borders(s, x0, y0, n, (j) => isRoad(s.type[j]))) {
      return no('Muss direkt an einer Straße stehen', tiles);
    }
    if (building.near && !standsNear(s, x0, y0, n, building.near[0], building.near[1])) {
      return no(`Höchstens ${building.near[1]} Felder von einer ${BUILDINGS[building.near[0]].name} entfernt`, tiles);
    }
    // Die Station bringt ihren Tunnelabschnitt mit
    if (tool === T.SUBSTATION && !s.tube[y * s.size + x]) cost += BUILDINGS[T.TUBE].cost;
    return { ok: true, cost, tiles, becomes, anchor: y0 * s.size + x0 };
  }

  function clearTile(s, i, type) {
    s.type[i] = type;
    s.level[i] = 0;
    s.burning[i] = 0;
    s.part[i] = 0;
    s.style[i] = 0;
    s.work[i] = 0;
    s.stage[i] = 0;
  }

  // Steht ein Gebäude der Art `type` höchstens `radius` Felder neben dem Quadrat?
  function standsNear(s, x0, y0, n, type, radius, ok = () => true) {
    const cx = x0 + (n - 1) / 2, cy = y0 + (n - 1) / 2, size = sizeOf(type);
    for (let a = 0; a < s.type.length; a++) {
      if (s.type[a] !== type || s.part[a] || !ok(a)) continue;
      const gap = Math.hypot((a % s.size) + (size - 1) / 2 - cx, ((a / s.size) | 0) + (size - 1) / 2 - cy);
      if (gap <= radius + (n + size) / 2) return true;
    }
    return false;
  }

  // `cursors` sind die Felder unter der Maus; große Gebäude nutzen nur das erste
  function build(s, cursors, tool) {
    let built = 0, spent = 0, broke = false, reason = '', formed = '';
    const placed = [];
    const list = sizeOf(tool) > 1 ? cursors.slice(0, 1) : cursors;
    for (const [x, y] of list) {
      const check = canBuild(s, x, y, tool);
      if (!check.ok) { reason = reason || check.reason; continue; }
      // Abreißen geht auch ohne Geld, sonst könnte man sich nicht mehr retten
      if (tool !== BULLDOZE && check.cost > s.money) { broke = true; continue; }
      s.money -= check.cost;
      spent += check.cost;
      built++;
      if (tool === T.TUBE || tool === UNTUBE) { s.tube[check.anchor] = tool === T.TUBE ? 1 : 0; continue; }
      if (tool === T.PLANT) {
        clearTile(s, check.anchor, T.NONE);
        s.terrain[check.anchor] = TERRAIN.FOREST;
        continue;
      }
      if (tool === T.SUBSTATION) s.tube[check.anchor] = 1;
      s.log.delete(check.anchor);
      if (tool !== BULLDOZE) {
        if (metricKind(tool) && s.log.size < LOG_LIMIT) s.log.set(check.anchor, { type: tool, built: s.month, values: [] });
        if (COMPLEXES[tool]) placed.push(check.anchor);
      }
      const n = tool === BULLDOZE ? 0 : sizeOf(tool);
      check.tiles.forEach(([tx, ty], k) => {
        const j = ty * s.size + tx;
        if (s.terrain[j] === TERRAIN.FOREST) s.terrain[j] = TERRAIN.GRASS;
        clearTile(s, j, tool === BULLDOZE ? T.NONE : check.becomes);
        if (n > 1) {
          s.part[j] = Math.floor(k / n) * 8 + (k % n);
          if (BUILDINGS[tool].use || BUILDINGS[tool].power) s.work[j] = BUILD_MONTHS;
        }
      });
    }
    if (built) {
      const before = placed.length ? tiersBefore(s, tool, placed) : 0;
      recompute(s);
      // Ist gerade eine größere Einheit entstanden?
      for (const a of placed) {
        const group = s.groups.get(s.unit[a]);
        if (group && group.tier > before) formed = group.name;
      }
    }
    return { built, spent, broke, reason, formed };
  }

  // Höchste Ausbaustufe, die die Nachbarn der neuen Gebäude schon vorher hatten
  function tiersBefore(s, tool, placed) {
    const fresh = new Set(placed);
    let best = 0;
    for (const a of placed) {
      for (const i of footprint(s, a)) {
        for (const j of neighbors(s, i)) {
          if (s.type[j] === tool && !fresh.has(anchorOf(s, j))) best = Math.max(best, s.tier[j]);
        }
      }
    }
    return best;
  }

  /* ---------- Abgeleitete Werte ---------- */
  function forRadius(s, cx, cy, r, fn) {
    const n = s.size, limit = r + 0.5, reach = limit * limit;
    const x0 = Math.max(0, Math.ceil(cx - limit)), x1 = Math.min(n - 1, Math.floor(cx + limit));
    const y0 = Math.max(0, Math.ceil(cy - limit)), y1 = Math.min(n - 1, Math.floor(cy + limit));
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        // Diese Schleife läuft millionenfach: Math.hypot wäre hier viel langsamer
        const dx = x - cx, square = dx * dx + dy * dy;
        if (square <= reach) fn(y * n + x, Math.sqrt(square));
      }
    }
  }

  function neighbors(s, i) {
    const n = s.size, x = i % n, y = (i / n) | 0, out = [];
    if (x > 0) out.push(i - 1);
    if (x < n - 1) out.push(i + 1);
    if (y > 0) out.push(i - n);
    if (y < n - 1) out.push(i + n);
    return out;
  }

  // Strom überbrückt eine Lücke von einem Feld – genauso weit wie der Straßenanschluss reicht
  const REACH = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d > 0 && d <= 2) REACH.push([dx, dy]);
    }
  }

  function powerNeighbors(s, i) {
    const n = s.size, x = i % n, y = (i / n) | 0, out = [];
    for (const [dx, dy] of REACH) {
      const ax = x + dx, ay = y + dy;
      if (ax >= 0 && ay >= 0 && ax < n && ay < n) out.push(ay * n + ax);
    }
    return out;
  }

  // Alle Felder eines zusammenhängenden Netzes ab `start`
  function component(s, start, test, seen) {
    const net = [start];
    seen[start] = 1;
    for (let h = 0; h < net.length; h++) {
      for (const j of neighbors(s, net[h])) if (!seen[j] && test(j)) { seen[j] = 1; net.push(j); }
    }
    return net;
  }

  /* ---------- Großanlagen ---------- */
  function computeComplexes(s) {
    s.unit.fill(-1);
    s.tier.fill(0);
    s.groups.clear();
    for (let start = 0; start < s.type.length; start++) {
      const type = s.type[start];
      if (!COMPLEXES[type] || s.part[start] || s.unit[start] >= 0) continue;
      const members = [start];
      for (const i of footprint(s, start)) s.unit[i] = start;
      for (let h = 0; h < members.length; h++) {
        for (const i of footprint(s, members[h])) {
          for (const j of neighbors(s, i)) {
            if (s.type[j] !== type || s.unit[j] >= 0) continue;
            const other = anchorOf(s, j);
            for (const k of footprint(s, other)) s.unit[k] = start;
            members.push(other);
          }
        }
      }
      const levels = COMPLEXES[type];
      let tier = 0;
      while (tier < levels.length && members.length >= levels[tier][0]) tier++;
      members.sort((a, b) => a - b);
      // Das Haupthaus steht möglichst in der Mitte der Anlage
      const middle = (pick) => members.reduce((sum, a) => sum + pick(a), 0) / members.length;
      const mx = middle((a) => a % s.size), my = middle((a) => (a / s.size) | 0);
      const away = (a) => Math.abs((a % s.size) - mx) + Math.abs(((a / s.size) | 0) - my);
      const lead = members.reduce((best, a) => (away(a) < away(best) ? a : best));
      s.groups.set(start, { type, members, tier, lead, name: tier ? levels[tier - 1][1] : '' });
      for (const a of members) for (const i of footprint(s, a)) s.tier[i] = tier;
    }
  }

  /*
   * Wie sieht das Gebäude mit Ecke `a` in seiner Anlage aus? Auf den Seiten, an denen ein Teil
   * derselben Anlage bündig anschließt, laufen Hallen, Wege oder Bahnen weiter.
   */
  function unitLook(s, a) {
    const group = s.groups.get(s.unit[a]);
    if (!group || !group.tier) return { tier: 0, lead: false, east: false, west: false, north: false, south: false };
    const size = sizeOf(group.type), x = a % s.size, y = (a / s.size) | 0;
    const flush = (dx, dy) => group.members.includes((y + dy * size) * s.size + x + dx * size) &&
      x + dx * size >= 0 && x + dx * size < s.size;
    return {
      tier: group.tier, lead: group.lead === a,
      east: flush(1, 0), west: flush(-1, 0), north: flush(0, -1), south: flush(0, 1)
    };
  }

  const bonus = (s, i, key, fallback) => {
    const table = BONUS[s.type[i]];
    return table && table[key] ? table[key][s.tier[i]] : fallback;
  };
  const subsidyOf = (s, id) => s.subsidies[SUBSIDIES.findIndex((x) => x.id === id)];
  // 1 = voller Etat; 0,5 bis 1,5
  const serviceShare = (s, id) => {
    const k = SERVICES.findIndex((x) => x.id === id);
    return k < 0 ? 1 : s.services[k] / 100;
  };
  const upkeepOf = (s, i) => {
    const b = defOf(s, i);
    return b.upkeep * (s.tier[i] && HUBS.includes(s.type[i]) ? HUB_SAVING : 1) * (b.cover ? serviceShare(s, b.cover) : 1);
  };
  const ticketsOf = (s, i) => {
    const b = defOf(s, i);
    return b.tickets && s.active[i] ? Math.min(b.tickets[1], s.stats.pop * b.tickets[0]) * bonus(s, i, 'tickets', 1) : 0;
  };

  /* ---------- Fernanschlüsse ---------- */
  function sidesOf(s, i) {
    const n = s.size, x = i % n, y = (i / n) | 0, out = [];
    if (y === 0) out.push('north');
    if (x === n - 1) out.push('east');
    if (y === n - 1) out.push('south');
    if (x === 0) out.push('west');
    return out;
  }

  // Je Himmelsrichtung ein Randfeld, an dem das Netz die Karte verlässt
  function exitsOf(s, net) {
    const exits = new Map();
    for (const i of net) for (const side of sidesOf(s, i)) if (!exits.has(side)) exits.set(side, i);
    return exits;
  }

  // Bahnhofseinheiten, die an einem der Gleisfelder liegen
  function stationsAlong(s, net) {
    const found = new Set();
    for (const i of net) for (const j of neighbors(s, i)) if (s.type[j] === T.STATION) found.add(s.unit[j]);
    return found;
  }

  const isWater = (s, i) => s.terrain[i] === TERRAIN.WATER;

  // Führt das Gewässer ab `start` bis zum Kartenrand? `seen` merkt sich die schon abgesuchten Felder
  const reachesEdge = (s, start, seen) => exitsOf(s, component(s, start, (j) => isWater(s, j), seen)).size > 0;

  // Führt vom Wasser neben diesen Gebäuden ein Weg bis zum Kartenrand?
  function seaRouteFrom(s, tiles) {
    const seen = new Uint8Array(s.type.length);
    for (const i of tiles) {
      for (const j of neighbors(s, i)) {
        if (!seen[j] && isWater(s, j) && reachesEdge(s, j, seen)) return true;
      }
    }
    return false;
  }

  function computeLinks(s) {
    const sides = {};
    for (const side of Region.SIDES) {
      sides[side.id] = { road: -1, roadStub: false, rail: -1, railStub: false, units: new Set() };
    }
    const rail = new Map(); // Bahnhofseinheit -> { others, sides }
    const roadSeen = new Uint8Array(s.type.length), railSeen = new Uint8Array(s.type.length);

    for (let start = 0; start < s.type.length; start++) {
      if (!roadSeen[start] && isRoad(s.type[start])) {
        const net = component(s, start, (j) => isRoad(s.type[j]), roadSeen);
        const exits = exitsOf(s, net);
        if (!exits.size) continue;
        // Eine Straße ins Leere ist noch kein Anschluss: Gebäude müssen daran stehen
        const served = new Set();
        for (let h = 0; h < net.length && served.size < Region.MIN_SERVED; h++) {
          for (const j of powerNeighbors(s, net[h])) if (isZone(s.type[j]) && s.level[j]) served.add(j);
        }
        for (const [side, i] of exits) {
          if (served.size >= Region.MIN_SERVED) sides[side].road = i;
          else sides[side].roadStub = true;
        }
      }
    }
    for (let start = 0; start < s.type.length; start++) {
      if (railSeen[start] || !isRail(s.type[start])) continue;
      const net = component(s, start, (j) => isRail(s.type[j]), railSeen);
      const exits = exitsOf(s, net);
      const stations = stationsAlong(s, net);
      for (const [side, i] of exits) {
        if (!stations.size) { sides[side].railStub = true; continue; }
        sides[side].rail = i;
        for (const u of stations) sides[side].units.add(u);
      }
      for (const u of stations) {
        if (!rail.has(u)) rail.set(u, { others: new Set(), sides: new Set() });
        for (const other of stations) if (other !== u) rail.get(u).others.add(other);
        for (const side of exits.keys()) rail.get(u).sides.add(side);
      }
    }
    const sea = new Set();
    for (const [u, group] of s.groups) {
      if (group.type === T.HARBOR && seaRouteFrom(s, group.members.flatMap((a) => footprint(s, a)))) sea.add(u);
    }
    s.links = { sides, rail, sea };
  }

  const powerAt = (s, i) => !BUILDINGS[s.type[i]].use || s.powered[i] === 1;
  const groupRuns = (s, group) => group.members.some((a) => !s.burning[a] && powerAt(s, a));

  /*
   * Wie stark ist die Verbindung zu einem Handelspartner? 0 = keine.
   * `live` zählt nur Bahnhöfe, Häfen und Flughäfen, die gerade Strom haben.
   */
  function linkStrength(s, partner, live = true) {
    if (partner === 'sea' || partner === 'air') {
      let best = 0;
      for (const [u, group] of s.groups) {
        const fits = partner === 'sea' ? group.type === T.HARBOR && s.links.sea.has(u)
          : group.type === T.AIRPORT && group.tier > 0;
        if (!fits || (live && !groupRuns(s, group))) continue;
        best = Math.max(best, partner === 'sea' ? Region.FREIGHT[group.tier] : group.tier > 1 ? 1.5 : 1);
      }
      return best;
    }
    const found = s.partners.find((p) => p.id === partner);
    if (!found) return 0;
    const link = s.links.sides[found.side];
    let train = 0;
    if (link.rail >= 0) {
      for (const u of link.units) {
        const group = s.groups.get(u);
        if (!live || groupRuns(s, group)) train = Math.max(train, Region.FREIGHT[group.tier]);
      }
    }
    return (link.road >= 0 ? Region.ROAD_STRENGTH : 0) + train;
  }

  const offerBit = (id) => 1 << OFFERS.findIndex((o) => o.id === id);
  const hasDeal = (s, id) => (s.trade & offerBit(id)) !== 0;
  const mayTrade = (s) => s.sandbox || rank(s) >= TRADE_RANK;
  // Höchstmenge eines laufenden Vertrags; 0, wenn er ruht
  // Gemeinsame Vorhaben mit Nachbarstädten ändern Mengen und Preise
  const dealVolume = (s, offer, live = true) => (hasDeal(s, offer.id) && mayTrade(s)
    ? Math.round(offer.volume * (s.perks.volume[offer.id] || 1) * linkStrength(s, offer.partner, live)) : 0);
  const priceOf = (s, offer) => offer.price * (s.perks.price[offer.id] || 1);
  const book = (s, offer, units) => {
    s.stats.deals[offer.id] = { units, money: units * priceOf(s, offer) * (offer.kind === 'powerIn' || offer.kind === 'wasteOut' ? -1 : 1) };
  };

  function setDeal(s, id, on) {
    const offer = OFFERS.find((o) => o.id === id);
    if (!offer || (on && !mayTrade(s))) return false;
    if (!on && hasDeal(s, id)) Relations.dealEnded(s, offer);
    s.trade = on ? s.trade | offerBit(id) : s.trade & ~offerBit(id);
    recompute(s);
    return true;
  }

  // Wie viel Strom eine Zone aus dem Netz zieht, hängt von den Programmen ab
  const zoneFactor = (s) => (hasPolicy(s, 'heat') ? 1.15 : 1) * (hasPolicy(s, 'emobil') ? 1.1 : 1);
  const ROOF_SHARE = 0.3;
  // Städte aus früheren Spielfassungen bekommen Zeit, Umweltanlagen nachzurüsten
  const GRACE_MONTHS = 36;
  const ecoWeight = (s) => 1 - s.grace / GRACE_MONTHS;

  function powerUse(s, i) {
    const type = s.type[i];
    if (isZone(type)) {
      // Auf Stufe 6 liefern die Häuser selbst Strom: mehr Menschen ohne mehr Bedarf
      return (1 + Math.min(s.level[i], FUTURE_LEVEL - 1)) * zoneFactor(s) * (hasPolicy(s, 'solar') ? 1 - ROOF_SHARE : 1);
    }
    return s.part[i] ? 0 : (BUILDINGS[type] && defOf(s, i).use) || 0;
  }

  const powerOutput = (s, i) => ((!s.part[i] && !s.burning[i] && BUILDINGS[s.type[i]] && BUILDINGS[s.type[i]].power) || 0) *
    bonus(s, i, 'power', 1);

  // Eingekaufter Strom kommt über die Fernstraße oder das Gleis ins Netz
  function powerImports(s) {
    const found = new Map(); // Randfeld -> [Lieferungen]
    for (const offer of OFFERS) {
      if (offer.kind !== 'powerIn') continue;
      const power = dealVolume(s, offer, false);
      if (!power) continue;
      const link = s.links.sides[s.partners.find((p) => p.id === offer.partner).side];
      const at = link.road >= 0 ? link.road : link.rail;
      if (!found.has(at)) found.set(at, []);
      found.get(at).push({ at, power, co2: offer.co2, offer });
    }
    return found;
  }

  // Strom fließt über zusammenhängende Straßen, Zonen und Gebäude.
  // Jedes Netz wird von seinen Kraftwerken aus versorgt, bis die Leistung erschöpft ist.
  function computePower(s) {
    s.powered.fill(0);
    s.load.fill(0);
    let used = 0, clean = 0, dirty = 0, coal = 0, roofs = 0;
    const seen = new Uint8Array(s.type.length);
    let supply = 0, demand = 0, idlePlants = 0;
    for (let i = 0; i < s.type.length; i++) demand += powerUse(s, i);
    s.stats.deals = {};
    const imports = powerImports(s);
    const exports = OFFERS.filter((o) => o.kind === 'powerOut' && dealVolume(s, o, false));

    for (let start = 0; start < s.type.length; start++) {
      if (seen[start] || (!powerOutput(s, start) && !imports.has(start))) continue;

      const net = [start];
      seen[start] = 1;
      for (let h = 0; h < net.length; h++) {
        for (const j of powerNeighbors(s, net[h])) {
          if (!seen[j] && conducts(s.type[j]) && !s.burning[j]) { seen[j] = 1; net.push(j); }
        }
      }
      // Quellen sind eigene Kraftwerke und eingekaufte Lieferungen
      const plants = [];
      for (const i of net) {
        const power = powerOutput(s, i);
        if (power) plants.push({ at: i, power, co2: BUILDINGS[s.type[i]].co2, volatile: BUILDINGS[s.type[i]].volatile });
        if (imports.has(i)) plants.push(...imports.get(i));
      }
      const capacityOf = (list) => list.reduce((sum, p) => sum + p.power, 0);
      // Speicher holen aus Wind und Sonne bis zu 30 % mehr heraus
      const stores = net.filter((i) => s.type[i] === T.STORAGE && !s.burning[i]);
      const windy = capacityOf(plants.filter((p) => p.volatile));
      const stored = Math.min(stores.length * BUILDINGS[T.STORAGE].storage, windy * 0.3);
      for (const i of stores) s.load[i] = windy ? stored / (stores.length * BUILDINGS[T.STORAGE].storage) : 0;
      let capacity = capacityOf(plants) + stored;
      const total = capacity;
      supply += capacity;
      if (!net.some((i) => powerUse(s, i) > 0)) idlePlants += plants.filter((p) => !p.offer).length;

      // Breitensuche von allen Kraftwerken: nahe Felder bekommen zuerst Strom
      const queue = [...new Set(plants.map((p) => p.at))];
      const done = new Set(queue);
      for (let h = 0; h < queue.length; h++) {
        const i = queue[h];
        const use = powerUse(s, i);
        if (use <= capacity) {
          capacity -= use;
          s.powered[i] = 1;
          if (isZone(s.type[i]) && hasPolicy(s, 'solar')) roofs += (1 + s.level[i]) * zoneFactor(s) * ROOF_SHARE;
        }
        for (const j of powerNeighbors(s, i)) {
          if (!done.has(j) && conducts(s.type[j]) && !s.burning[j]) { done.add(j); queue.push(j); }
        }
      }

      // Abgerufen wird in der Reihenfolge des Ausstoßes: erst sauber, zuletzt Kohle
      let open = total - capacity;
      used += open;
      const fromStore = Math.min(open, stored);
      open -= fromStore;
      clean += fromStore;
      // Bei gleichem Ausstoß zuerst die eigenen Werke, eingekaufter Strom kostet extra
      const order = (p) => p.co2 * 10 + (p.offer ? 1 : 0);
      const groups = new Map();
      for (const plant of plants) {
        if (!groups.has(order(plant))) groups.set(order(plant), []);
        groups.get(order(plant)).push(plant);
      }
      let spare = 0; // ungenutzter sauberer Strom aus eigenen Werken
      const cleanPlants = [];
      for (const key of [...groups.keys()].sort((a, b) => a - b)) {
        const list = groups.get(key), available = capacityOf(list), co2 = list[0].co2;
        const taken = Math.min(open, available);
        open -= taken;
        if (co2 <= 0.1) clean += taken;
        if (co2 >= 1) coal += taken;
        dirty += taken * co2 * ((list[0].offer && s.perks.dirt[list[0].offer.id]) || 1);
        for (const plant of list) {
          if (plant.offer) book(s, plant.offer, Math.round((taken * plant.power) / available));
          else {
            s.load[plant.at] = taken / available;
            if (co2 <= 0.1) {
              spare += plant.power * (1 - taken / available);
              cleanPlants.push(plant);
            }
          }
        }
      }
      // Was übrig bleibt, lässt sich verkaufen
      const inNet = new Set(net);
      let sold = 0;
      for (const offer of exports) {
        const link = s.links.sides[s.partners.find((p) => p.id === offer.partner).side];
        if (s.stats.deals[offer.id] || ![link.road, link.rail].some((i) => i >= 0 && inNet.has(i))) continue;
        const units = Math.round(Math.min(dealVolume(s, offer, false), spare - sold));
        if (units <= 0) continue;
        sold += units;
        book(s, offer, units);
      }
      if (sold) for (const plant of cleanPlants) s.load[plant.at] += (1 - s.load[plant.at]) * Math.min(1, sold / spare);
    }
    // Große Gebäude gelten als Ganzes: es zählt, ob die Ecke mit dem Verbrauch versorgt ist
    for (let i = 0; i < s.type.length; i++) if (s.part[i]) s.powered[i] = s.powered[anchorOf(s, i)];
    s.stats.powerSupply = Math.round(supply);
    s.stats.powerDemand = Math.round(demand);
    s.stats.idlePlants = idlePlants;
    s.stats.powerUsed = used + roofs;
    s.stats.powerClean = clean + roofs;
    s.stats.powerDirt = dirty;
    s.stats.coalUsed = coal;
    s.stats.renewable = used + roofs > 0 ? (clean + roofs) / (used + roofs) : 1;
  }

  // Ein Bahnhof arbeitet, wenn seine Gleise einen anderen Bahnhof oder den Kartenrand erreichen
  function connectedStations(s) {
    const n = s.size, stations = [];
    for (let i = 0; i < s.type.length; i++) if (s.type[i] === T.STATION && !s.part[i]) stations.push(i);
    const touching = new Map(); // Gleisfeld -> Bahnhöfe daneben
    for (const a of stations) {
      for (const i of footprint(s, a)) {
        for (const j of neighbors(s, i)) {
          if (!isRail(s.type[j])) continue;
          if (!touching.has(j)) touching.set(j, new Set());
          touching.get(j).add(a);
        }
      }
    }
    const linked = new Set();
    const seen = new Uint8Array(s.type.length);
    for (const start of touching.keys()) {
      if (seen[start]) continue;
      const net = [start];
      seen[start] = 1;
      const found = new Set();
      let edge = false;
      for (let h = 0; h < net.length; h++) {
        const i = net[h], x = i % n, y = (i / n) | 0;
        if (x === 0 || y === 0 || x === n - 1 || y === n - 1) edge = true;
        if (touching.has(i)) for (const a of touching.get(i)) found.add(a);
        for (const j of neighbors(s, i)) {
          if (!seen[j] && isRail(s.type[j])) { seen[j] = 1; net.push(j); }
        }
      }
      if (edge || found.size > 1) for (const a of found) linked.add(a);
    }
    for (const group of s.groups.values()) {
      if (group.type === T.STATION && group.members.some((a) => linked.has(a))) {
        for (const a of group.members) linked.add(a);
      }
    }
    return linked;
  }

  /*
   * Zusammenhängende Tunnel bilden eine Linie. Eine Station fährt, wenn auf ihrer Linie eine
   * zweite Station mit Strom mindestens SUBWAY_SPACING Felder entfernt liegt.
   * Liefert je fahrender Station, wie stark sie den Verkehr entlastet.
   */
  function subwayNetworks(s) {
    const n = s.size;
    s.line.fill(0);
    const seen = new Uint8Array(s.type.length);
    const running = new Map();
    let number = 0, longest = 0;
    for (let start = 0; start < s.type.length; start++) {
      if (!s.tube[start] || seen[start]) continue;
      const net = [start];
      seen[start] = 1;
      for (let h = 0; h < net.length; h++) {
        for (const j of neighbors(s, net[h])) {
          if (s.tube[j] && !seen[j]) { seen[j] = 1; net.push(j); }
        }
      }
      const stations = net.filter((i) => s.type[i] === T.SUBSTATION);
      if (stations.length) {
        number = (number % 250) + 1;
        for (const i of net) s.line[i] = number;
      }
      const ready = stations.filter((i) => s.powered[i] && !s.burning[i]);
      const apart = (a, b) => Math.abs((a % n) - (b % n)) + Math.abs(((a / n) | 0) - ((b / n) | 0));
      const working = ready.filter((a) => ready.some((b) => apart(a, b) >= SUBWAY_SPACING));
      // Je mehr Ziele eine Linie verbindet, desto nützlicher ist jede Station
      const strength = Math.min(0.5, BUILDINGS[T.SUBSTATION].transit[0] + 0.04 * (working.length - 2));
      for (const i of working) running.set(i, strength);
      longest = Math.max(longest, working.length);
    }
    s.stats.lines = number;
    s.stats.longestLine = longest;
    s.stats.subwayStations = running.size;
    return running;
  }

  // Jeder Haushalt und Arbeitsplatz im Einzugsgebiet fährt von der nächsten Station ab
  function countRiders(s, running) {
    s.riders.fill(0);
    if (!running.size) return 0;
    const n = s.size, reach = BUILDINGS[T.SUBSTATION].transit[1];
    let total = 0;
    for (let i = 0; i < s.type.length; i++) {
      const type = s.type[i], level = s.level[i];
      if (!isZone(type) || !level) continue;
      let nearest = -1, best = reach + 0.5;
      for (const a of running.keys()) {
        const d = Math.hypot((a % n) - (i % n), ((a / n) | 0) - ((i / n) | 0));
        if (d <= best) { best = d; nearest = a; }
      }
      if (nearest < 0) continue;
      const people = type === T.RES ? RES_POP[level] * 0.35 : (type === T.COM ? COM_JOBS : IND_JOBS)[level] * 0.15;
      const count = people * (running.get(nearest) / 0.4) * (hasPolicy(s, 'fares') ? 1.5 : 1);
      s.riders[nearest] += count;
      total += count;
    }
    return total;
  }

  const nearUniversity = (s, a) => standsNear(s, a % s.size, (a / s.size) | 0, sizeOf(s.type[a]),
    BUILDINGS[s.type[a]].near[0], BUILDINGS[s.type[a]].near[1], (u) => s.powered[u] === 1 && !s.burning[u]);

  // Anteil je Wirtschaftsbau: das mit der höchsten Stufe zählt ganz, das nächste halb, dann ein Drittel …
  function sharedWeights(s) {
    const found = new Map();
    for (let a = 0; a < s.type.length; a++) {
      // Wer ohne Strom oder ohne Universität dasteht, nimmt keinem laufenden Bau den vollen Anteil
      if (!SHARED.includes(s.type[a]) || s.part[a] || !s.powered[a] || s.burning[a]) continue;
      if (s.type[a] === T.TECHPARK && !nearUniversity(s, a)) continue;
      if (!found.has(s.type[a])) found.set(s.type[a], []);
      found.get(s.type[a]).push(a);
    }
    const out = new Map();
    for (const list of found.values()) {
      list.sort((a, b) => s.stage[b] - s.stage[a] || a - b).forEach((a, k) => out.set(a, 1 / (k + 1)));
    }
    return out;
  }

  function computeMaps(s) {
    const n = s.size, len = n * n;
    const appeal = new Float32Array(len);
    const waterBonus = new Float32Array(len);
    const woodBonus = new Float32Array(len);
    const density = new Float32Array(len);
    const trips = new Float32Array(len);
    const modes = {};
    for (const mode of ['bus', 'rail', 'bike', 'subway']) modes[mode] = new Float32Array(len);
    const avenue = new Uint8Array(len);
    for (const key of ['access', 'police', 'fire', 'school', 'hospital', 'active', 'future']) s[key].fill(0);
    for (const key of ['pollution', 'leisure', 'traffic', 'congestion', 'transit', 'charging', 'warmed']) s[key].fill(0);
    const heated = new Uint8Array(len);
    let warmed = 0;

    const linked = connectedStations(s);
    const subway = subwayNetworks(s);
    const demand = { com: 0, ind: 0 };
    let stations = 0, university = false, campus = false, hydrogen = false, residents = 0, workers = 0;
    for (let i = 0; i < len; i++) {
      if (s.type[i] === T.RES) residents += RES_POP[s.level[i]];
      else if (s.type[i] === T.COM) workers += COM_JOBS[s.level[i]];
      else if (s.type[i] === T.IND) workers += IND_JOBS[s.level[i]];
    }

    // Müll und Abwasser: erst eine wachsende Stadt bekommt damit Probleme
    const capacity = { sewage: 0, recycle: 0, burn: 0, absorb: 0 };
    for (let i = 0; i < len; i++) {
      const b = BUILDINGS[s.type[i]];
      if (!b || s.part[i] || s.burning[i] || (b.use && !s.powered[i])) continue;
      for (const key in capacity) capacity[key] += b[key] || 0;
    }
    const load = residents + workers * 0.5;
    let wasteTaken = 0;
    for (const offer of OFFERS) {
      if (offer.kind !== 'wasteOut' && offer.kind !== 'wasteIn') continue;
      const volume = dealVolume(s, offer);
      if (!volume) continue;
      const open = offer.kind === 'wasteOut'
        // Erst ab einer gewissen Größe fällt Müll an, der Probleme macht
        ? (load > 600 ? load - capacity.recycle - capacity.burn : 0)
        : capacity.recycle - load - wasteTaken;
      const units = Math.round(clamp(open, 0, volume));
      book(s, offer, units);
      if (offer.kind === 'wasteOut') capacity.burn += units;
      else wasteTaken += units;
    }
    const pressure = clamp((load - 600) / 2400, 0, 1);
    const covered = (v) => (load > 0 ? Math.min(1, v / load) : 1);
    const handled = covered(capacity.recycle + capacity.burn);
    s.stats.sewageCover = covered(capacity.sewage);
    s.stats.recycleShare = covered(capacity.recycle);
    // `…Need` zeigt den Mangel sofort an, `…Problem` ist, was sich schon auswirkt
    s.stats.wasteNeed = (1 - handled) * pressure;
    s.stats.waterNeed = (1 - s.stats.sewageCover) * pressure;
    s.stats.wasteProblem = s.stats.wasteNeed * ecoWeight(s);
    s.stats.waterProblem = s.stats.waterNeed * ecoWeight(s);
    s.stats.farmAbsorb = capacity.absorb;
    // So viele Menschen werden tatsächlich versorgt – sie zahlen Gebühren
    s.stats.sewageServed = Math.min(load, capacity.sewage);
    s.stats.recycleServed = Math.min(load, capacity.recycle);
    s.stats.sewageUse = capacity.sewage ? Math.min(1, load / capacity.sewage) : 0;
    s.stats.recycleUse = capacity.recycle + capacity.burn
      ? Math.min(1, (load + wasteTaken) / (capacity.recycle + capacity.burn)) : 0;

    // Wie sauber arbeitet die Industrie?
    for (let i = 0; i < len; i++) {
      const type = s.type[i];
      if ((type !== T.CAMPUS && type !== T.HYDROGEN) || s.part[i] || s.burning[i] || !s.powered[i]) continue;
      if (type === T.CAMPUS) campus = true;
      else if (s.stats.renewable >= 0.8) hydrogen = true;
    }
    // Von den Technologieparks in Betrieb zählt der beste
    let cleanTech = 1;
    for (let i = 0; i < len; i++) {
      if (s.type[i] !== T.TECHPARK || s.part[i] || s.burning[i] || !s.powered[i] || !nearUniversity(s, i)) continue;
      cleanTech = Math.min(cleanTech, defOf(s, i).cleanTech);
    }
    const industryAir = (hasPolicy(s, 'rules') ? 0.55 : 1) * (campus ? 0.75 : 1) * (hydrogen ? 0.6 : 1) * cleanTech;
    const weights = sharedWeights(s);
    s.stats.industryFactor = industryAir;
    const greenRoofs = hasPolicy(s, 'green');

    for (let i = 0; i < len; i++) {
      const x = i % n, y = (i / n) | 0, type = s.type[i], level = s.level[i];

      if (isRoad(type)) {
        // Zonen brauchen eine Straße in höchstens 2 Feldern Abstand
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (Math.abs(dx) + Math.abs(dy) > 2) continue;
            const ax = x + dx, ay = y + dy;
            if (ax >= 0 && ay >= 0 && ax < n && ay < n) s.access[ay * n + ax] = 1;
          }
        }
        if (type === T.AVENUE) {
          forRadius(s, x, y, 2, (j) => { avenue[j] = 1; });
          forRadius(s, x, y, 2, (j, d) => { appeal[j] += 0.008 * (1 - d / 3); });
        }
      }

      if (s.terrain[i] === TERRAIN.WATER) forRadius(s, x, y, 3, (j, d) => { waterBonus[j] += 0.05 * (1 - d / 4); });
      if (s.terrain[i] === TERRAIN.FOREST) {
        forRadius(s, x, y, 2, (j, d) => {
          woodBonus[j] += 0.03 * (1 - d / 3);
          s.pollution[j] -= 0.015 * (1 - d / 3);
        });
      }

      if (isZone(type)) {
        if (!level) continue;
        if (greenRoofs) forRadius(s, x, y, 2, (j, d) => { s.pollution[j] -= 0.0025 * level * (1 - d / 3); });
        forRadius(s, x, y, 3, (j) => { density[j] += level; });
        const traffic = type === T.RES ? RES_POP[level] : type === T.COM ? COM_JOBS[level] * 1.5 : IND_JOBS[level];
        forRadius(s, x, y, 4, (j) => { trips[j] += traffic; });
        // Hightech-Industrie (ab Stufe 5) ist fast sauber
        if (type === T.IND) {
          const dirt = (level >= FUTURE_LEVEL ? 0.006 : level === 5 ? 0.012 : 0.04 * level) * industryAir;
          forRadius(s, x, y, 4, (j, d) => { s.pollution[j] += dirt * (1 - d / 5); });
        }
        continue;
      }

      const b = BUILDINGS[type] && defOf(s, i);
      if (!b || s.part[i]) continue;
      const half = (sizeOf(type) - 1) / 2;
      const cx = x + half, cy = y + half;
      const spread = (effect, apply) => {
        const r = effect[1] + half;
        forRadius(s, cx, cy, r, (j, d) => apply(j, effect[0], 1 - d / (r + 1), d));
      };

      // Ein Kohlekraftwerk in Bereitschaft qualmt viel weniger als unter Volllast
      if (type === T.COAL) {
        const dirt = 0.95 * (0.35 + 0.65 * s.load[i]);
        forRadius(s, x, y, 8, (j, d) => { s.pollution[j] += dirt * (1 - d / 9); });
      }

      // Alles mit Stromverbrauch wirkt nur, wenn es versorgt ist
      const running = !s.burning[i] && (!b.use || s.powered[i] === 1) && (type !== T.STATION || linked.has(i)) &&
        (type !== T.SUBSTATION || subway.has(i)) && (type !== T.TECHPARK || nearUniversity(s, i));
      if (!running) continue;
      for (const j of footprint(s, i)) s.active[j] = 1;

      if (b.noise) {
        const idle = (b.co2 !== undefined ? 0.35 + 0.65 * s.load[i] : 1) * bonus(s, i, 'noise', 1);
        spread(b.noise, (j, strength, falloff) => { s.pollution[j] += strength * falloff * idle; });
      }
      if (b.charging) {
        spread(b.charging, (j, strength, falloff) => {
          s.charging[j] = Math.max(s.charging[j], strength * Math.min(1, falloff * 3));
        });
      }
      if (b.leisure) {
        // Freizeit wirkt im ganzen Umkreis, erst am Rand wird sie schwächer
        spread(b.leisure, (j, strength, falloff) => { s.leisure[j] += strength * Math.min(1, falloff * 2.5); });
      }
      if (b.appeal) {
        const wider = bonus(s, i, 'appeal', 1);
        spread(b.appeal, (j, strength, falloff) => { appeal[j] += strength * wider * falloff; });
      }
      if (b.transit) {
        // Mehrere Haltestellen derselben Art helfen nicht doppelt: es zählt die beste
        const best = modes[b.mode];
        const effect = type === T.SUBSTATION ? [subway.get(i), b.transit[1]] : bonus(s, i, 'transit', b.transit);
        spread(effect, (j, strength, falloff) => {
          best[j] = Math.max(best[j], strength * Math.min(1, falloff * 3));
        });
      }
      if (type === T.PARK) spread([0.04, 4], (j, strength, falloff) => { s.pollution[j] -= strength * falloff; });
      if (type === T.CITYPARK) spread([0.12, 5], (j, strength, falloff) => { s.pollution[j] -= strength * falloff; });
      if (b.future) forRadius(s, cx, cy, b.future + half, (j) => { s.future[j] = 1; });
      if (b.cover) {
        const cover = s[b.cover];
        // Ein knapper oder üppiger Etat verkleinert oder vergrößert die Reichweite
        const reach = (b.radius + half + bonus(s, i, 'radius', 0)) * (0.5 + serviceShare(s, b.cover) * 0.5);
        forRadius(s, cx, cy, reach, (j) => { cover[j] = 1; });
      }
      if (b.heat) {
        // Abwärme: die Wohnungen im Umkreis, bis die Leistung vergeben ist
        let left = b.heat;
        forRadius(s, cx, cy, b.heatRadius + half, (j) => {
          const people = s.type[j] === T.RES ? RES_POP[s.level[j]] : 0;
          if (!people || heated[j] || people > left) return;
          heated[j] = 1;
          left -= people;
        });
        s.warmed[i] = b.heat - left;
        warmed += b.heat - left;
      }
      if (b.trips) forRadius(s, cx, cy, 5 + half, (j) => { trips[j] += b.trips / 2; });
      if (b.demand) {
        if (type !== T.STATION || ++stations <= 3) {
          const times = bonus(s, i, 'demand', 1), share = weights.get(i) || 1;
          demand.com += (b.demand.com || 0) * times * share;
          demand.ind += (b.demand.ind || 0) * times * share;
        }
      }
      demand.com += bonus(s, i, 'campusCom', 0);
      if (type === T.UNIVERSITY) university = true;
    }

    // Verkehr: Fahrten aus der Umgebung verteilen sich auf die Straßen
    const crowd = 1 + residents / 30000;
    const cheap = hasPolicy(s, 'fares') ? 1.25 : 1;
    const electric = hasPolicy(s, 'emobil');
    let carTrips = 0;
    for (let i = 0; i < len; i++) {
      s.transit[i] = Math.min(MAX_TRANSIT, (modes.bus[i] + modes.rail[i] + modes.bike[i] + modes.subway[i]) * cheap);
      s.leisure[i] = Math.min(1, s.leisure[i]);
      const type = s.type[i];
      if (!isRoad(type)) continue;
      let load = (trips[i] * crowd * (1 - s.transit[i])) / (ROAD_CAPACITY * BUILDINGS[type].lanes);
      if (type !== T.AVENUE && avenue[i]) load *= 0.7;
      s.traffic[i] = load;
    }
    // Autofahrten der Zonen: Grundlage für die CO₂-Bilanz
    for (let i = 0; i < len; i++) {
      const type = s.type[i], level = s.level[i];
      if (!isZone(type) || !level) continue;
      const own = type === T.RES ? RES_POP[level] : type === T.COM ? COM_JOBS[level] * 1.5 : IND_JOBS[level];
      carTrips += own * (1 - s.transit[i]) * (1 - s.charging[i] * 0.5);
    }
    s.stats.carTrips = carTrips;
    for (let i = 0; i < len; i++) {
      const jam = s.traffic[i] - 1;
      if (jam <= 0) continue;
      forRadius(s, i % n, (i / n) | 0, 2, (j) => { if (jam > s.congestion[j]) s.congestion[j] = jam; });
      const fumes = (Math.min(0.1, jam * 0.07) / 3) * (electric ? 0.35 : 1) * (1 - s.charging[i] * 0.5);
      forRadius(s, i % n, (i / n) | 0, 1, (j) => { s.pollution[j] += fumes; });
    }

    // Soziale Förderung beruhigt die Viertel
    const calm = 1 - subsidyOf(s, 'social') * SUBSIDIES.find((x) => x.id === 'social').calm;
    for (let i = 0; i < len; i++) {
      s.pollution[i] = clamp(s.pollution[i], 0, 1);
      const crime = clamp((density[i] - 34) / 190, 0, 0.7);
      s.crime[i] = (s.police[i] ? crime * 0.2 : crime) * calm;
      s.value[i] = clamp(
        0.33 +
        // Am verschmutzten Wasser wohnt niemand gern
        Math.min(0.25, waterBonus[i]) * (1 - 0.6 * s.stats.waterProblem) +
        (greenRoofs && isZone(s.type[i]) ? 0.04 : 0) +
        Math.min(0.4, appeal[i]) +
        Math.min(0.12, woodBonus[i]) +
        (s.school[i] ? 0.08 : 0) +
        (s.police[i] ? 0.05 : 0) +
        (s.hospital[i] ? 0.05 : 0) -
        s.pollution[i] * 0.6 -
        s.crime[i] * 0.35 -
        Math.min(0.16, s.congestion[i] * 0.2),
        0, 1);
    }

    s.stats.heatedShare = residents ? warmed / residents : 0;
    s.stats.heated = warmed;
    s.stats.baseCom = demand.com;
    s.stats.baseInd = demand.ind;
    s.stats.university = university;
    s.stats.hydrogen = hydrogen;
    s.stats.riders = Math.round(countRiders(s, subway));
  }

  function countCity(s) {
    let pop = 0, comJobs = 0, indJobs = 0, zones = 0, dark = 0, noRoad = 0, futurePop = 0;
    const sum = { homes: 0, pollution: 0, crime: 0, school: 0, hospital: 0, value: 0, leisure: 0, jam: 0, transit: 0 };
    for (let i = 0; i < s.type.length; i++) {
      const type = s.type[i], level = s.level[i];
      if (isZone(type)) {
        zones++;
        if (!s.powered[i]) dark++;
        if (!s.access[i]) noRoad++;
      }
      if (type === T.RES) {
        pop += RES_POP[level];
        if (level >= FUTURE_LEVEL) futurePop += RES_POP[level];
        if (level) {
          sum.homes++;
          sum.pollution += s.pollution[i];
          sum.crime += s.crime[i];
          sum.school += s.school[i];
          sum.hospital += s.hospital[i];
          sum.value += s.value[i];
          sum.leisure += s.leisure[i];
          sum.jam += Math.min(1, s.congestion[i]);
          sum.transit += s.transit[i];
        }
      } else if (type === T.COM) comJobs += COM_JOBS[level];
      else if (type === T.IND) indJobs += IND_JOBS[level];
    }
    const avg = (key, fallback = 0) => (sum.homes ? sum[key] / sum.homes : fallback);
    const st = s.stats;
    Object.assign(st, { pop, comJobs, indJobs, zones, dark, noRoad, futurePop });
    st.avgPollution = avg('pollution');
    st.avgCrime = avg('crime');
    st.schoolShare = avg('school');
    st.hospitalShare = avg('hospital');
    st.avgValue = avg('value', 0.4);
    st.avgLeisure = avg('leisure');
    st.avgJam = avg('jam');
    st.avgTransit = avg('transit');
    computeEco(s);
    computeTrade(s);
    countPassengers(s);
    computeBusiness(s);
    st.moods = moodFactors(s);
    st.happiness = Math.round(clamp(st.moods.reduce((sum, m) => sum + m.points, MOOD_BASE), 0, 100));
    updateDemand(s);
  }

  const MOOD_BASE = 49;
  // Woraus sich die Zufriedenheit zusammensetzt, in Punkten
  function moodFactors(s) {
    const st = s.stats;
    const factor = (id, name, points) => ({ id, name, points });
    return [
      // Eine saubere Stadt macht zufrieden, Müll und Abwasser nicht
      factor('eco', 'Umweltqualität (Öko-Index)', st.pop >= 100 ? (st.eco.score - 50) * 0.12 * ecoWeight(s) : 0),
      factor('waste', 'Müll', -st.wasteProblem * 7),
      factor('water', 'Abwasser', -st.waterProblem * 6),
      factor('school', 'Schulen', st.schoolShare * 7),
      factor('hospital', 'Krankenhäuser', st.hospitalShare * 7),
      factor('leisure', 'Freizeitangebot', st.avgLeisure * 14),
      factor('value', 'Wohnlage (Bodenwert)', (st.avgValue - 0.4) * 40),
      factor('pollution', 'Verschmutzung', -st.avgPollution * 70),
      factor('crime', 'Kriminalität', -st.avgCrime * 45),
      factor('jam', 'Stau', -st.avgJam * 28),
      factor('tax', 'Steuern', -(s.tax - 9) * 3),
      ...SUBSIDIES.filter((x) => x.mood).map((x) => factor(x.id, `Förderung ${x.name}`, x.mood * subsidyOf(s, x.id))),
      factor('partners', 'Städtefreundschaften', s.perks.mood),
      factor('power', 'Stromausfälle', -(st.zones ? (st.dark / st.zones) * 30 : 0))
    ];
  }

  // Sehenswürdigkeiten ziehen Gäste an, doppelte immer weniger; eine saubere Stadt noch mehr
  function attractionOf(s) {
    const seen = {};
    let points = 0;
    for (let stage = MAX_STAGE; stage >= 0; stage--) {
      for (let i = 0; i < s.type.length; i++) {
        const type = s.type[i];
        if (s.stage[i] !== stage || s.part[i] || !s.active[i] || !BUILDINGS[type]) continue;
        const draw = defOf(s, i).attraction || ATTRACTION[type];
        if (!draw) continue;
        seen[type] = (seen[type] || 0) + 1;
        points += draw / seen[type];
      }
    }
    return points * (0.5 + s.stats.eco.score / 100);
  }

  // Arbeitsplätze in der Hightech-Industrie (ab Stufe 5)
  function hightechJobs(s) {
    let jobs = 0;
    for (let i = 0; i < s.type.length; i++) {
      if (s.type[i] === T.IND && s.level[i] >= FUTURE_LEVEL - 1) jobs += IND_JOBS[s.level[i]];
    }
    return jobs;
  }

  // Waren und Gäste: was die Verträge einbringen und welche Nachfrage sie schaffen
  function computeTrade(s) {
    const st = s.stats;
    st.attraction = attractionOf(s);
    let hightech = hightechJobs(s);
    let goods = st.indJobs, extraCom = 0, extraInd = 0;
    st.exported = 0;
    st.visitors = { land: 0, sea: 0, air: 0 };
    // Die beste Abnehmerin wird zuerst beliefert
    for (const offer of [...OFFERS].sort((a, b) => b.price - a.price)) {
      if (offer.kind !== 'goods' && offer.kind !== 'hightech' && offer.kind !== 'visitors') continue;
      const volume = dealVolume(s, offer);
      if (!volume) continue;
      let units;
      if (offer.kind === 'visitors') {
        units = Math.round(Math.min(volume, st.attraction * 20 * offer.share));
        st.visitors[offer.partner === 'sea' ? 'sea' : offer.partner === 'air' ? 'air' : 'land'] += units;
        extraCom += units * 0.008;
      } else {
        units = Math.round(Math.min(volume, goods, offer.kind === 'hightech' ? hightech : Infinity));
        goods -= units;
        if (offer.kind === 'hightech') hightech -= units;
        st.exported += units;
        extraInd += units * 0.08;
      }
      book(s, offer, units);
    }
    st.boostCom = st.baseCom + extraCom;
    st.boostInd = st.baseInd + extraInd;
  }

  // Fahrgäste der Bahnhöfe, Passagiere der Flughäfen und Container der Häfen
  function countPassengers(s) {
    const n = s.size, st = s.stats;
    s.railRiders.fill(0);
    s.flow.fill(0);
    const running = { [T.STATION]: [], [T.AIRPORT]: [], [T.HARBOR]: [] };
    for (let i = 0; i < s.type.length; i++) {
      if (running[s.type[i]] && !s.part[i] && s.active[i]) running[s.type[i]].push(i);
    }
    const stations = running[T.STATION];
    if (stations.length) {
      for (let i = 0; i < s.type.length; i++) {
        const type = s.type[i], level = s.level[i];
        if (!isZone(type) || !level) continue;
        let nearest = -1, best = Infinity;
        for (const a of stations) {
          const d = Math.hypot((a % n) + 0.5 - (i % n), ((a / n) | 0) + 0.5 - ((i / n) | 0));
          if (d <= bonus(s, a, 'transit', [0, 0])[1] + 1 && d < best) { best = d; nearest = a; }
        }
        if (nearest >= 0) {
          s.railRiders[nearest] += type === T.RES ? RES_POP[level] * 0.2 : (type === T.COM ? COM_JOBS : IND_JOBS)[level] * 0.1;
        }
      }
      // Fernreisende und Gäste, die mit dem Zug kommen
      const far = stations.filter((a) => s.links.rail.get(s.unit[a])?.sides.size);
      for (const a of far) s.railRiders[a] += (st.pop * 0.01 + st.visitors.land * 0.5) / far.length;
    }
    for (const a of running[T.AIRPORT]) {
      const group = s.groups.get(s.unit[a]);
      s.flow[a] = Math.round(((st.pop * 0.02 + 150) * [1, 1.8, 2.5][group.tier]) / group.members.length +
        st.visitors.air / running[T.AIRPORT].length);
    }
    for (const a of running[T.HARBOR]) {
      const group = s.groups.get(s.unit[a]);
      let shipped = 0;
      for (const offer of OFFERS) {
        if (offer.partner === 'sea' && offer.kind === 'goods' && st.deals[offer.id]) shipped += st.deals[offer.id].units;
      }
      s.flow[a] = Math.round(((st.indJobs * 0.1 + shipped * 0.5) * [1, 1.3, 1.5][group.tier]) / running[T.HARBOR].length);
    }
  }

  /* ---------- Messe, Kongresse, Hotels, Technik ---------- */
  const longRail = (s) => [...s.groups].some(([u, group]) => group.type === T.STATION && groupRuns(s, group) &&
    Boolean(s.links.rail.get(u)?.sides.size));
  const intlAirport = (s) => [...s.groups.values()].some((g) => g.type === T.AIRPORT && g.tier > 0 && groupRuns(s, g));

  // Welche Messe läuft gerade? Wechselt jedes Vierteljahr, ohne den Spielzufall zu berühren
  function fairOf(s) {
    const [name, draw] = Upgrades.FAIRS[Region.mix(s.seed, 500 + Math.floor(s.month / 3)) % Upgrades.FAIRS.length];
    return { name, draw };
  }

  function computeBusiness(s) {
    s.guests.fill(0);
    s.earned.fill(0);
    const open = new Map([T.FAIRGROUND, T.CONGRESS, T.HOTEL, T.TECHPARK, T.DATACENTER].map((t) => [t, []]));
    for (let a = 0; a < s.type.length; a++) {
      if (open.has(s.type[a]) && !s.part[a] && s.active[a]) open.get(s.type[a]).push(a);
    }
    for (const list of open.values()) list.sort((a, b) => s.stage[b] - s.stage[a] || a - b);
    const fairs = open.get(T.FAIRGROUND), halls = open.get(T.CONGRESS), hotels = open.get(T.HOTEL);
    const busy = fairs.length + halls.length > 0;
    const rail = busy && longRail(s), air = busy && intlAirport(s);

    const beds = hotels.reduce((sum, a) => sum + defOf(s, a).beds, 0);
    const wanted = (list) => list.reduce((sum, a, k) => sum + defOf(s, a).bedNeed / (k + 1), 0);
    const events = wanted(fairs) + wanted(halls);
    // Auch Sehenswürdigkeiten füllen Betten
    const need = Math.round(events + s.stats.attraction * 2);
    const bedShare = events ? Math.min(1, beds / need) : 1;
    // Ohne Betten bleiben nur 40 %: Wer nicht übernachten kann, kommt seltener
    const support = 0.4 + 0.6 * bedShare;
    const reach = 1 + (rail ? 0.2 : 0) + (air ? 0.35 : 0);
    const fair = fairOf(s);
    let trust = 0;

    fairs.forEach((a, k) => {
      s.guests[a] = Math.round((defOf(s, a).guests * reach * support * fair.draw) / (k + 1));
      s.earned[a] = s.guests[a] * GUEST_VALUE.fair;
    });
    halls.forEach((a, k) => {
      s.guests[a] = Math.round((defOf(s, a).guests * (rail || air ? 1.15 : 1) * support) / (k + 1));
      s.earned[a] = s.guests[a] * GUEST_VALUE.congress;
      trust = Math.max(trust, defOf(s, a).trust * (0.5 + 0.5 * support));
    });
    const filled = beds ? Math.min(1, need / beds) : 0;
    for (const a of hotels) {
      s.guests[a] = Math.round(defOf(s, a).beds * filled);
      s.earned[a] = s.guests[a] * GUEST_VALUE.bed;
    }
    const parks = open.get(T.TECHPARK);
    const hightech = parks.length ? hightechJobs(s) : 0;
    parks.forEach((a, k) => {
      const [rate, cap] = defOf(s, a).royalty;
      s.earned[a] = Math.min(cap, hightech * rate) / (k + 1);
    });
    open.get(T.DATACENTER).forEach((a, k) => { s.earned[a] = defOf(s, a).revenue / (1 + 0.5 * k); });

    let total = 0;
    for (const list of open.values()) for (const a of list) total += s.earned[a];
    s.stats.business = { total, beds, need, bedShare, events: Math.round(events), rail, air, reach, fair: fair.name, trust };
  }

  // Nachfrage je Zonentyp von -1 (Überangebot) bis +1 (dringend gebraucht)
  function updateDemand(s) {
    const st = s.stats;
    const workers = st.pop * 0.5;
    const jobs = st.comJobs + st.indJobs;
    // Steuern wirken je Zone einzeln, Förderungen legen etwas drauf
    const taxEffect = (rate) => -(rate - 9) * 0.09;
    const support = (zone) => SUBSIDIES.reduce((sum, x) => sum + ((x.demand && x.demand[zone]) || 0) * subsidyOf(s, x.id),
      s.perks.demand[zone]);
    // In eine saubere Stadt ziehen die Leute lieber
    const mood = (st.happiness - 55) / 150 + (st.pop >= 100 ? ((st.eco.score - 50) / 500) * ecoWeight(s) : 0);

    const need = (target, have) => clamp((target - have) / (20 + have * 0.15), -1, 1);

    st.demandRes = clamp(need(jobs + 35, workers) + taxEffect(s.tax) + mood + support('res'), -1, 1);
    st.demandCom = clamp(need(st.pop * 0.23 + 4 + (st.boostCom || 0), st.comJobs) + taxEffect(s.taxCom) +
      support('com'), -1, 1);
    st.demandInd = clamp(need(workers * 0.62 + 24 + (st.boostInd || 0), st.indJobs) + taxEffect(s.taxInd) -
      (hasPolicy(s, 'rules') ? 0.12 : 0) + support('ind'), -1, 1);
  }

  /* ---------- Umwelt ---------- */
  // CO₂ je Monat nach Quellen, Senken und daraus der Öko-Index von 0 bis 100
  function computeEco(s) {
    const st = s.stats;
    let industry = 0, forest = 0, parks = 0, greens = 0, special = 0;
    for (let i = 0; i < s.type.length; i++) {
      const type = s.type[i], level = s.level[i];
      if (type === T.NONE) { if (s.terrain[i] === TERRAIN.FOREST && !s.burning[i]) forest += 0.7; }
      else if (type === T.PARK) parks += 0.6;
      else if (type === T.CITYPARK) parks += 0.6;
      else if (type === T.PLAYGROUND || type === T.ZOO) parks += 0.25;
      else if (type === T.IND) industry += IND_JOBS[level] * (level >= FUTURE_LEVEL ? 0.008 : level === 5 ? 0.02 : 0.09);
      else if (type === T.AIRPORT && !s.part[i] && s.active[i]) special += 120;
      else if (type === T.HARBOR && !s.part[i] && s.active[i]) special += 40;
      if (isZone(type) && level && hasPolicy(s, 'green')) greens += 0.12;
    }
    const sources = {
      power: st.powerDirt * 0.5,
      // Wärmepumpen und E-Autos sind umso klimafreundlicher, je sauberer der Strom ist
      heating: (st.pop * 0.04 - st.futurePop * FUTURE_HEAT_SAVING + (st.comJobs + st.indJobs) * 0.02) *
        (hasPolicy(s, 'heat') ? 0.55 - 0.4 * st.renewable : 1) * (1 - 0.6 * (st.heatedShare || 0)),
      traffic: st.carTrips * 0.03 * (hasPolicy(s, 'emobil') ? 0.6 - 0.4 * st.renewable : 1),
      industry: industry * st.industryFactor + special
    };
    const sinks = { forest, parks: parks + greens + (st.farmAbsorb || 0) };
    const emitted = sources.power + sources.heating + sources.traffic + sources.industry;
    const net = emitted - sinks.forest - sinks.parks;
    const perHead = Math.max(0, net) / Math.max(st.pop, 1000);

    const parts = {
      climate: 1 - clamp(perHead / 0.18, 0, 1),
      energy: st.renewable,
      air: 1 - clamp(st.avgPollution / 0.2, 0, 1),
      recycling: st.wasteNeed || st.pop >= 600 ? st.recycleShare : 1,
      water: st.waterNeed || st.pop >= 600 ? st.sewageCover : 1,
      mobility: st.pop < 600 ? 1 : clamp((st.avgTransit + (hasPolicy(s, 'emobil') ? 0.12 : 0)) / 0.45, 0, 1)
    };
    const score = Math.round(100 * ECO_PARTS.reduce((sum, p) => sum + parts[p.id] * p.weight, 0));
    st.eco = {
      sources, sinks, emitted, net, parts, score,
      grade: ECO_GRADES.find(([from]) => score >= from)[1],
      renewable: st.renewable, recycling: st.recycleShare, water: st.sewageCover
    };
  }

  function recompute(s) {
    computeComplexes(s);
    computeLinks(s);
    s.perks = Relations.effects(s, (id) => linkStrength(s, id, false) > 0);
    computePower(s);
    computeMaps(s);
    countCity(s);
  }

  /* ---------- Wachstum ---------- */
  const percent = (v) => `${Math.round(v * 100)} %`;

  // Was braucht die Zone auf Feld i, um auf Stufe `next` zu wachsen?
  function requirements(s, i, next) {
    const type = s.type[i], list = [];
    const need = (ok, text) => list.push({ ok: Boolean(ok), text });
    const minValue = (v) => need(s.value[i] >= v, `Bodenwert mindestens ${percent(v)}`);

    if (LEVEL_RANK[next] > 1) {
      need(s.sandbox || rank(s) >= LEVEL_RANK[next], `Stadtstufe „${RANK_NAMES[LEVEL_RANK[next] - 1]}“`);
    }
    if (type === T.RES) {
      if (next >= 2) minValue([0, 0, 0.34, 0.39, 0.46, 0.56, 0.62][next]);
      if (next >= 4) {
        need(s.school[i], 'Schule in Reichweite');
        const wish = next === 4 ? 0.25 : next === 5 ? 0.5 : 0.6;
        need(s.leisure[i] >= wish, `Freizeitangebot mindestens ${percent(wish)}`);
      }
      if (next >= 5) need(s.hospital[i], 'Krankenhaus in Reichweite');
      if (next >= FUTURE_LEVEL) need(s.transit[i] > 0.1, 'Bushaltestelle oder Bahnhof in der Nähe');
    } else if (type === T.COM) {
      if (next >= 2) minValue([0, 0, 0.32, 0.37, 0.43, 0.5, 0.56][next]);
      if (next >= 4) need(s.police[i], 'Polizei in Reichweite');
      if (next >= 5) need(s.transit[i] > 0.1, 'Bushaltestelle oder Bahnhof in der Nähe');
    } else if (type === T.IND) {
      if (next >= 4) need(s.fire[i], 'Feuerwehr in Reichweite');
      if (next >= 5) need(s.stats.university, 'Eine Universität in der Stadt');
    }
    if (next >= FUTURE_LEVEL) {
      need(s.future[i], 'Zukunftszentrum in Reichweite');
      need(s.stats.renewable >= FUTURE_RENEWABLE - 1e-6,
        `Mindestens ${percent(FUTURE_RENEWABLE)} Ökostrom in der Stadt (jetzt ${Math.floor(s.stats.renewable * 100 + 1e-6)} %)`);
    }
    return list;
  }

  const mayGrow = (s, i, next) => requirements(s, i, next).every((r) => r.ok);

  // Je höher der Bodenwert, desto feiner die Bauart
  const wealthFor = (value) => (value < 0.45 ? 0 : value < 0.62 ? 1 : 2);

  function setLevel(s, i, level) {
    const type = s.type[i], old = s.level[i], st = s.stats;
    s.level[i] = level;
    if (level > old) {
      s.work[i] = BUILD_MONTHS;
      s.style[i] = wealthFor(s.value[i]) * 8 + Math.floor(rand(s) * 4) * 2 + Math.floor(rand(s) * 2);
    } else {
      s.work[i] = 0;
    }
    if (type === T.RES) st.pop += RES_POP[level] - RES_POP[old];
    else if (type === T.COM) st.comJobs += COM_JOBS[level] - COM_JOBS[old];
    else st.indJobs += IND_JOBS[level] - IND_JOBS[old];
    updateDemand(s);
  }

  const GROWTH = [0.22, 0.09, 0.06, 0.05, 0.04, 0.035];

  function growZones(s) {
    const order = [];
    for (let i = 0; i < s.type.length; i++) if (isZone(s.type[i]) && !s.burning[i]) order.push(i);
    for (let k = order.length - 1; k > 0; k--) {
      const j = Math.floor(rand(s) * (k + 1));
      [order[k], order[j]] = [order[j], order[k]];
    }

    for (const i of order) {
      const type = s.type[i], level = s.level[i];
      const demand = type === T.RES ? s.stats.demandRes : type === T.COM ? s.stats.demandCom : s.stats.demandInd;

      if (!s.powered[i] || !s.access[i]) {
        if (level && rand(s) < 0.12) setLevel(s, i, level - 1);
        continue;
      }
      if (type === T.RES && s.pollution[i] > 0.45) {
        if (level && rand(s) < 0.08) setLevel(s, i, level - 1);
        continue;
      }
      if (demand < -0.25) {
        if (level && rand(s) < 0.04 * -demand) setLevel(s, i, level - 1);
        continue;
      }
      if (demand > 0.05 && level < MAX_LEVEL && !s.work[i] && mayGrow(s, i, level + 1)) {
        if (rand(s) < demand * GROWTH[level]) setLevel(s, i, level + 1);
      }
    }
  }

  /* ---------- Brände ---------- */
  function ignite(s, i) {
    if (s.burning[i]) return false;
    const type = s.type[i];
    if (isRoad(type) || isRail(type) || type === T.RUBBLE || sizeOf(type) > 1) return false;
    if (s.terrain[i] === TERRAIN.WATER) return false;
    if (type === T.NONE && s.terrain[i] !== TERRAIN.FOREST) return false;
    s.burning[i] = 1;
    return true;
  }

  function updateFires(s, events) {
    const burning = [];
    for (let i = 0; i < s.burning.length; i++) if (s.burning[i]) burning.push(i);

    for (const i of burning) {
      if (s.fire[i] && rand(s) < 0.75) { s.burning[i] = 0; continue; }
      if (!s.fire[i]) {
        for (const j of neighbors(s, i)) if (rand(s) < 0.07) ignite(s, j);
      }
      s.burning[i]++;
      if (s.burning[i] > 3) {
        if (s.type[i] !== T.NONE) clearTile(s, i, T.RUBBLE);
        else {
          s.burning[i] = 0;
          s.terrain[i] = TERRAIN.GRASS;
        }
      }
    }

    if (!s.disasters || s.stats.pop < 200 || burning.length || rand(s) > 0.016) return;
    const targets = [];
    for (let i = 0; i < s.type.length; i++) {
      if (s.level[i] > 0 && !(s.fire[i] && rand(s) < 0.7)) targets.push(i);
    }
    if (!targets.length) return;
    const i = targets[Math.floor(rand(s) * targets.length)];
    if (ignite(s, i)) {
      events.push({
        kind: 'alarm',
        text: s.fire[i] ? 'Feuer! Die Feuerwehr ist unterwegs.' : 'Feuer! Hier ist keine Feuerwehr in der Nähe.',
        x: i % s.size, y: (i / s.size) | 0
      });
    }
  }

  /* ---------- Haushalt und Monatsablauf ---------- */
  function computeBudget(s) {
    const st = s.stats;
    const taxes = st.pop * 0.28 * (s.tax / 9) + st.comJobs * 0.3 * (s.taxCom / 9) + st.indJobs * 0.3 * (s.taxInd / 9);
    let upkeep = 0, tickets = 0;
    for (let i = 0; i < s.type.length; i++) {
      const b = BUILDINGS[s.type[i]];
      if (!b || s.part[i]) continue;
      upkeep += upkeepOf(s, i);
      tickets += ticketsOf(s, i);
    }
    let trade = 0, imports = 0;
    for (const deal of Object.values(st.deals)) {
      if (deal.money > 0) trade += deal.money;
      else imports -= deal.money;
    }
    for (let i = 0; i < s.type.length; i++) if (s.tube[i]) upkeep += BUILDINGS[T.TUBE].upkeep;
    const admin = Math.max(0, st.pop - 1000) * 0.2;
    const fares = (st.riders || 0) * 0.1 * (hasPolicy(s, 'fares') ? 0.2 : 1);
    const fees = (st.sewageServed || 0) * 0.015 + (st.recycleServed || 0) * 0.012;
    const business = (st.business && st.business.total) || 0;
    // Der Klimafonds belohnt saubere Städte
    const fund = st.pop >= 500 ? st.pop * Math.max(0, st.eco.score - 60) * 0.0025 : 0;
    const programs = POLICIES.reduce((sum, p) => sum + (hasPolicy(s, p.id) ? policyCost(s, p) : 0), 0);
    const subsidies = SUBSIDIES.reduce((sum, x) => sum + subsidyCost(s, x, subsidyOf(s, x.id)), 0);
    return {
      income: Math.round(taxes + tickets + fares + fees + fund + trade + business),
      upkeep: Math.round(upkeep + admin + programs + imports + subsidies),
      tickets: Math.round(tickets), admin: Math.round(admin), fees: Math.round(fees),
      fares: Math.round(fares), fund: Math.round(fund), programs: Math.round(programs),
      trade: Math.round(trade), imports: Math.round(imports), subsidies: Math.round(subsidies),
      business: Math.round(business)
    };
  }

  // Programme kosten je Einwohner und Arbeitsplatz, mindestens aber eine Grundgebühr
  function policyCost(s, policy) {
    if (!policy.perHead) return 0;
    const people = s.stats.pop + (s.stats.comJobs + s.stats.indJobs) * 0.5;
    return Math.round(Math.max(8, people * policy.perHead));
  }
  // Eine Förderung kostet je Stufe so viel wie ein Programm mit demselben Satz
  const subsidyCost = (s, subsidy, level) => (level ? policyCost(s, subsidy) * level : 0);

  function setTax(s, zone, value) {
    const rate = clamp(Math.round(value), 0, MAX_TAX);
    const zones = zone === 'all' ? Object.keys(TAXES) : [zone];
    if (!Number.isFinite(rate) || zones.some((z) => !TAXES[z])) return false;
    for (const z of zones) s[TAXES[z]] = rate;
    recompute(s);
    return true;
  }

  function setSubsidy(s, id, level) {
    const k = SUBSIDIES.findIndex((x) => x.id === id);
    if (k < 0 || !SUBSIDY_LEVELS[level] || (level > s.subsidies[k] && !s.sandbox && rank(s) < SUBSIDIES[k].rank)) return false;
    s.subsidies[k] = level;
    recompute(s);
    return true;
  }

  function setService(s, id, percent) {
    const k = SERVICES.findIndex((x) => x.id === id);
    if (k < 0 || !SERVICE_STEPS.includes(percent)) return false;
    s.services[k] = percent;
    recompute(s);
    return true;
  }

  function setPolicy(s, id, on) {
    const policy = POLICIES.find((p) => p.id === id);
    if (!policy || (on && !s.sandbox && rank(s) < policy.rank)) return false;
    s.policies = on ? s.policies | policyBit(id) : s.policies & ~policyBit(id);
    recompute(s);
    return true;
  }

  const goalReached = (s, id) => (s.goals & (1 << GOALS.findIndex((g) => g.id === id))) !== 0;

  function checkGoals(s, events) {
    GOALS.forEach((goal, k) => {
      if (s.goals & (1 << k) || s.stats.pop < Math.max(goal.pop, 100) || !goal.test(s)) return;
      s.goals |= 1 << k;
      s.money += goal.reward;
      events.push({
        kind: 'goal', goal: goal.id,
        text: `Umweltziel erreicht: ${goal.name}! Prämie: ${goal.reward.toLocaleString('de-DE')} €`
      });
    });
  }

  // Was wird mit dieser Stadtstufe neu freigeschaltet?
  const newAt = (level) => Object.keys(BUILDINGS).map(Number)
    .filter((t) => (BUILDINGS[t].rank || 1) === level && BUILDINGS[t].cat && level > 1);

  function tick(s) {
    const events = [];
    s.month++;
    if (s.grace) s.grace--;
    for (let i = 0; i < s.work.length; i++) if (s.work[i]) s.work[i]--;
    recompute(s);
    growZones(s);
    updateFires(s, events);
    recompute(s);

    s.budget = computeBudget(s);
    const before = s.money;
    s.money += s.budget.income - s.budget.upkeep;
    if (before >= 0 && s.money < 0) {
      events.push({ kind: 'alarm', text: 'Die Stadtkasse ist leer! Erhöhe die Steuern oder spare Unterhalt.' });
    }

    while (s.milestone < MILESTONES.length && s.stats.pop >= MILESTONES[s.milestone].pop) {
      const m = MILESTONES[s.milestone++];
      s.money += m.bonus;
      events.push({
        kind: 'level', rank: rank(s), bonus: m.bonus, unlocks: newAt(rank(s)),
        text: `Neue Stadtstufe: ${m.name}! Förderung: ${m.bonus.toLocaleString('de-DE')} €`
      });
    }
    checkGoals(s, events);
    // Einmal im Jahr, im ersten Monat eines Quartals: Dann beginnt eine neue Messe
    if (s.month % 12 === 3) {
      const hall = s.type.findIndex((t, a) => t === T.FAIRGROUND && !s.part[a] && s.active[a]);
      if (hall >= 0) {
        events.push({
          kind: 'fair', x: hall % s.size, y: (hall / s.size) | 0,
          text: `🎪 Messezeit: „${s.stats.business.fair}“ öffnet die Tore.`
        });
      }
    }
    for (const news of Relations.month(s, neighbourView(s))) {
      events.push({ kind: 'diplomacy', partner: news.partner, type: news.type, up: news.up, text: news.text });
    }
    recordLog(s);
    return events;
  }

  /* ---------- Nachbarschaft ---------- */
  // Fährt ein Zug in diese Nachbarstadt?
  function railTo(s, id) {
    const side = s.partners.find((p) => p.id === id).side;
    const link = s.links.sides[side];
    return link.rail >= 0 && [...link.units].some((u) => groupRuns(s, s.groups.get(u)));
  }
  const neighbourView = (s) => ({
    mayTrade: mayTrade(s),
    strength: (id) => linkStrength(s, id),
    rail: (id) => railTo(s, id),
    eco: s.stats.eco.score,
    coal: s.stats.coalUsed >= 0.5,
    dirty: s.stats.avgPollution > 0.1,
    congress: (s.stats.business && s.stats.business.trust) || 0,
    pop: s.stats.pop
  });

  // Vorhaben und Besuche verändern Mengen, Preise oder Stimmung: danach neu rechnen
  const andRecompute = (s, result) => {
    if (result.ok) recompute(s);
    return result;
  };
  // Ohne Verbindung würde ein Vorhaben nur ruhen: erst anschließen, dann bezahlen
  const startProject = (s, id, project) => andRecompute(s, linkStrength(s, id, false) > 0
    ? Relations.startProject(s, id, project) : { ok: false, reason: 'Dafür braucht es eine Straße oder ein Gleis dorthin' });
  const visit = (s, id) => andRecompute(s, Relations.visit(s, id, linkStrength(s, id, false) > 0));
  const answerRequest = (s, id, accept) => andRecompute(s, Relations.answerRequest(s, id, accept));

  /* ---------- Gebäude ausbauen ---------- */
  const percentOf = (v) => `${Math.floor(v * 100 + 1e-6)} %`;

  // Eine Bedingung für den Ausbau des Gebäudes mit Ecke `a`: erfüllt oder nicht, und in Worten
  function checkNeed(s, a, need) {
    const st = s.stats, tiles = footprint(s, a);
    const item = (ok, text) => ({ ok: Boolean(ok), text });
    const count = (v) => v.toLocaleString('de-DE');
    if (need.beds) {
      const beds = (st.business && st.business.beds) || 0;
      return item(beds >= need.beds, `Mindestens ${count(need.beds)} Hotelbetten (jetzt ${count(beds)})`);
    }
    if (need.longDistance) {
      return item(longRail(s) || intlAirport(s), 'Fernanschluss: Bahnhof mit Gleis zum Kartenrand oder Internationaler Flughafen');
    }
    if (need.intlAirport) return item(intlAirport(s), 'Ein Internationaler Flughafen in Betrieb');
    if (need.building) return item(s.type.some((t, j) => t === need.building && s.active[j]), need.label);
    if (need.campus) {
      return item([...s.groups.values()].some((g) => g.type === T.UNIVERSITY && g.tier > 0 && groupRuns(s, g)),
        'Ein Universitätscampus (zwei Universitäten nebeneinander)');
    }
    if (need.neighbors) {
      const linked = s.partners.filter((p) => linkStrength(s, p.id) > 0).length;
      return item(linked >= need.neighbors, `Anschluss an ${need.neighbors} Nachbarstädte (jetzt ${linked})`);
    }
    if (need.eco) return item(st.eco.score >= need.eco, `Öko-Index mindestens ${need.eco} (jetzt ${st.eco.score})`);
    if (need.renewable) {
      return item(st.renewable >= need.renewable - 1e-6,
        `Mindestens ${percentOf(need.renewable)} Ökostrom (jetzt ${percentOf(st.renewable)})`);
    }
    if (need.value) {
      const value = tiles.reduce((sum, i) => sum + s.value[i], 0) / tiles.length;
      return item(value >= need.value - 1e-6,
        `Gute Lage: Bodenwert mindestens ${percentOf(need.value)} (hier ${percentOf(value)})`);
    }
    if (need.transit) {
      const transit = Math.max(...tiles.map((i) => s.transit[i]));
      return item(transit >= need.transit - 1e-6,
        `Nahverkehr am Standort mindestens ${percentOf(need.transit)} (hier ${percentOf(transit)})`);
    }
    if (need.near) {
      const n = sizeOf(s.type[a]);
      return item(need.near.some((name) => standsNear(s, a % s.size, (a / s.size) | 0, n, T[name], need.radius,
        (j) => s.active[j])), `${need.label} (höchstens ${need.radius} Felder)`);
    }
    return item(false, 'Unbekannte Bedingung');
  }

  // Was ist der nächste Ausbau des Gebäudes auf Feld i? null = dieses Gebäude lässt sich nicht ausbauen
  function upgradeOf(s, i) {
    const stages = STAGES[s.type[i]];
    if (!stages) return null;
    const a = anchorOf(s, i), stage = s.stage[a], next = stages[stage + 1];
    const out = { stage, count: stages.length, current: stages[stage], next: next || null };
    if (!next) return out;
    const checks = [];
    if (!s.active[a] || s.work[a]) checks.push({ ok: false, text: 'Das Gebäude ist fertig und in Betrieb' });
    if (next.rank && !s.sandbox) {
      checks.push({ ok: rank(s) >= next.rank, text: `Stadtstufe „${RANK_NAMES[next.rank - 1]}“` });
    }
    checks.push(...next.needs.map((need) => checkNeed(s, a, need)));
    const before = DEFS[s.type[a]][stage], after = DEFS[s.type[a]][stage + 1];
    return Object.assign(out, {
      cost: next.cost, checks, ready: checks.every((c) => c.ok), affordable: s.money >= next.cost,
      upkeep: [before.upkeep, after.upkeep], use: [before.use || 0, after.use || 0]
    });
  }

  function upgrade(s, i) {
    const offer = upgradeOf(s, i);
    const refuse = (reason) => ({ ok: false, reason });
    if (!offer || !offer.next) return refuse('Hier gibt es nichts auszubauen');
    const open = offer.checks.find((c) => !c.ok);
    if (open) return refuse(`Es fehlt: ${open.text}`);
    if (!offer.affordable) return refuse('Dafür reicht das Geld nicht');
    const a = anchorOf(s, i);
    s.money -= offer.cost;
    for (const j of footprint(s, a)) {
      s.stage[j] = offer.stage + 1;
      // Große Gebäude werden sichtbar umgebaut
      if (sizeOf(s.type[a]) > 1) s.work[j] = BUILD_MONTHS;
    }
    recompute(s);
    return { ok: true, name: offer.next.name };
  }

  /* ---------- Verlauf je Gebäude ---------- */
  // Welche Kennzahl wird bei einem Gebäude Monat für Monat festgehalten?
  function metricKind(type) {
    const b = BUILDINGS[type];
    if (!b) return null;
    if (b.power || b.storage) return 'load';
    if (type === T.FAIRGROUND || type === T.CONGRESS) return 'guests';
    if (type === T.HOTEL) return 'overnight';
    if (type === T.TECHPARK || type === T.DATACENTER) return 'revenue';
    if (type === T.STATION || type === T.SUBSTATION) return 'riders';
    if (type === T.AIRPORT) return 'passengers';
    if (type === T.HARBOR) return 'cargo';
    if (b.sewage || b.recycle || b.burn) return 'usage';
    if (b.tickets) return 'tickets';
    if (b.cover) return 'covered';
    if (b.transit) return 'served';
    return null;
  }

  // Einwohner (und auf Wunsch Beschäftigte) im Umkreis eines Gebäudes
  function peopleNear(s, a, radius, jobs = false) {
    const half = (sizeOf(s.type[a]) - 1) / 2;
    let count = 0;
    forRadius(s, (a % s.size) + half, ((a / s.size) | 0) + half, radius + half, (j) => {
      const type = s.type[j], level = s.level[j];
      if (type === T.RES) count += RES_POP[level];
      else if (jobs && type === T.COM) count += COM_JOBS[level];
      else if (jobs && type === T.IND) count += IND_JOBS[level];
    });
    return count;
  }

  function metricValue(s, a) {
    const type = s.type[a], b = BUILDINGS[type] && defOf(s, a);
    switch (metricKind(type)) {
      case 'guests':
      case 'overnight': return Math.round(s.guests[a]);
      case 'revenue': return Math.round(s.earned[a]);
      case 'load': return Math.round(s.load[a] * 100);
      case 'riders': return Math.round(type === T.STATION ? s.railRiders[a] : s.riders[a]);
      case 'passengers':
      case 'cargo': return Math.round(s.flow[a]);
      case 'usage': return s.active[a] ? Math.round((b.sewage ? s.stats.sewageUse : s.stats.recycleUse) * 100) : 0;
      case 'tickets': return Math.round(ticketsOf(s, a));
      case 'covered': return s.active[a] ? peopleNear(s, a, b.radius + bonus(s, a, 'radius', 0)) : 0;
      case 'served': return s.active[a] ? peopleNear(s, a, b.transit[1], true) : 0;
      default: return 0;
    }
  }

  function recordLog(s) {
    for (const [a, entry] of s.log) if (s.type[a] !== entry.type || s.part[a]) s.log.delete(a);
    for (let a = 0; a < s.type.length; a++) {
      if (s.part[a] || !metricKind(s.type[a])) continue;
      let entry = s.log.get(a);
      if (!entry) {
        if (s.log.size >= LOG_LIMIT) continue;
        // Gebäude aus früheren Spielständen: Baujahr unbekannt
        s.log.set(a, (entry = { type: s.type[a], built: -1, values: [] }));
      }
      entry.values.push(metricValue(s, a));
      if (entry.values.length > LOG_MONTHS) entry.values.shift();
    }
  }

  /* ---------- Land dazukaufen ---------- */
  // Was kostet der nächste Streifen, und ab wann gibt es ihn? null = die Karte ist ganz ausgebaut
  function landOffer(s) {
    const bought = SIZES.indexOf(s.size), next = LAND[bought];
    if (!next) return null;
    const size = SIZES[bought + 1];
    return {
      size, cost: next.cost, rank: next.rank, tiles: size * size - s.size * s.size,
      unlocked: s.sandbox || rank(s) >= next.rank, affordable: s.money >= next.cost
    };
  }

  function buyLand(s) {
    const offer = landOffer(s);
    const refuse = (reason) => ({ ok: false, reason });
    if (!offer) return refuse('Mehr Land gibt es nicht');
    if (!offer.unlocked) return refuse(`Erst ab Stufe „${RANK_NAMES[offer.rank - 1]}“`);
    if (!offer.affordable) return refuse('Dafür reicht das Geld nicht');
    s.money -= offer.cost;
    expand(s, LAND_STEP);
    return { ok: true };
  }

  /*
   * Die vier Ränder (Nord, Ost, Süd, West) eines Quadrats aus `len` × `len` Feldern, das auf einer
   * `n` breiten Karte bei (from, from) beginnt: `at(k)` ist das k-te Randfeld, `dx`/`dy` zeigen nach außen.
   */
  function edgesOf(n, from, len) {
    const far = from + len - 1;
    return [
      { at: (k) => from * n + from + k, dx: 0, dy: -1 },
      { at: (k) => (from + k) * n + far, dx: 1, dy: 0 },
      { at: (k) => far * n + from + k, dx: 0, dy: 1 },
      { at: (k) => (from + k) * n + from, dx: -1, dy: 0 }
    ];
  }

  // Wo verlassen Straßen und Gleise die Karte? Diese Strecken führen im neuen Land weiter
  function edgeRoutes(s) {
    const n = s.size, routes = [];
    const sides = edgesOf(n, 0, n);
    for (const fits of [isRoad, isRail]) {
      const seen = new Uint8Array(s.type.length);
      for (let start = 0; start < s.type.length; start++) {
        if (seen[start] || !fits(s.type[start])) continue;
        const net = new Set(component(s, start, (j) => fits(s.type[j]), seen));
        for (const { at, dx, dy } of sides) {
          const edge = [];
          for (let k = 0; k < n; k++) if (net.has(at(k))) edge.push(k);
          if (!edge.length) continue;
          // Strecken, die quer auf den Rand zulaufen; mehrere nebeneinander ergeben nur eine Fortsetzung
          const runs = [];
          for (const k of edge) {
            if (!net.has(at(k) - dy * n - dx)) continue;
            const run = runs[runs.length - 1];
            if (run && run[run.length - 1] === k - 1) run.push(k);
            else runs.push([k]);
          }
          const picks = runs.flatMap((run) => (run.length > 2 ? [run[run.length >> 1]] : run));
          // Verläuft das Netz nur am Rand entlang, reicht eine Stelle, damit der Anschluss bleibt
          if (!picks.length) picks.push(edge[edge.length >> 1]);
          for (const k of picks) {
            routes.push({ i: at(k), dx, dy, rail: fits === isRail, avenue: s.type[at(k)] === T.AVENUE });
          }
        }
      }
    }
    return routes;
  }

  // Feste Zufallszahl je Lage; die Verschiebung hält auch Orte links und über der ersten Karte positiv
  const spotHash = (seed, x, y) => Region.mix(seed, Region.mix(x + 1000, y + 1000));

  // Glattes Rauschen, das nur von der Karte und der Lage abhängt, nicht vom Spielzufall
  const landNoise = (seed, x, y, cell, salt) =>
    smoothNoise((i, j) => spotHash(seed + salt, i, j) / 4294967296, x / cell, y / cell);

  // Der neue Streifen: viel Wiese, etwas Wald; Fluss und Seen am alten Rand setzen sich fort
  function growLand(s, m) {
    const n = s.size, old = n - 2 * m;
    const origin = originOf(s);
    const river = riverOf(s.seed);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const cx = clamp(x, m, m + old - 1), cy = clamp(y, m, m + old - 1);
        const away = Math.max(Math.abs(x - cx), Math.abs(y - cy));
        if (!away) continue;
        const i = y * n + x, wx = x - origin, wy = y - origin;
        const across = river.vertical ? wx : wy, from = riverAt(river, river.vertical ? wy : wx);
        const spill = s.terrain[cy * n + cx] === TERRAIN.WATER && away <= 1 + Math.floor(landNoise(s.seed, wx, wy, 3, 2) * 3);
        if (spill || (across >= from && across < from + 3)) s.terrain[i] = TERRAIN.WATER;
        else if (landNoise(s.seed, wx, wy, 5, 1) > 0.72) s.terrain[i] = TERRAIN.FOREST;
        s.variant[i] = spotHash(s.seed, wx, wy) & 255;
      }
    }
    // Was bisher bis zum Rand reichte, muss weiter dorthin reichen: sonst verlöre ein Hafen seinen Seeweg.
    // Jedes abgesuchte Gewässer erreicht den Rand schon oder bekommt gleich einen Kanal dorthin.
    const checked = new Uint8Array(n * n);
    for (const { at, dx, dy } of edgesOf(n, m, old)) {
      for (let k = 0; k < old; k++) {
        const i = at(k);
        if (checked[i] || !isWater(s, i) || reachesEdge(s, i, checked)) continue;
        for (let step = 1; step <= m; step++) s.terrain[i + step * (dy * n + dx)] = TERRAIN.WATER;
      }
    }
  }

  function expand(s, m) {
    const old = s.size, n = old + 2 * m;
    const routes = edgeRoutes(s);
    const move = (i) => (((i / old) | 0) + m) * n + (i % old) + m;

    const grown = tileArrays(n * n);
    for (const key of ARRAYS_V7) {
      for (let i = 0; i < old * old; i++) grown[key][move(i)] = s[key][i];
    }
    Object.assign(s, grown);
    s.size = n;
    s.log = new Map([...s.log].map(([a, entry]) => [move(a), entry]));
    for (const person of s.people.list) if (person.home >= 0) person.home = move(person.home);
    growLand(s, m);

    for (const route of routes) {
      let j = move(route.i);
      for (let step = 0; step < m; step++) {
        j += route.dy * n + route.dx; // immer nach außen, also nie über den Kartenrand
        const there = s.type[j];
        const crossing = there === T.CROSSING || (route.rail ? isRoad(there) : there === T.RAIL);
        clearTile(s, j, crossing ? T.CROSSING : route.rail ? T.RAIL : route.avenue ? T.AVENUE : T.ROAD);
        if (s.terrain[j] === TERRAIN.FOREST) s.terrain[j] = TERRAIN.GRASS;
      }
    }
    recompute(s);
  }

  // Welcher Anteil des Festlands ist noch unbebaut?
  function freeShare(s) {
    let land = 0, free = 0;
    for (let i = 0; i < s.type.length; i++) {
      if (s.terrain[i] === TERRAIN.WATER) continue;
      land++;
      if (s.type[i] === T.NONE) free++;
    }
    return land ? free / land : 0;
  }

  /* ---------- Standort prüfen ---------- */
  // Nahverkehr in der Nähe, zum Umsteigen
  function transfersNear(s, tiles, reach = 3) {
    const n = s.size, found = { subway: -1, bus: -1 };
    for (let i = 0; i < s.type.length; i++) {
      const key = s.type[i] === T.SUBSTATION ? 'subway' : s.type[i] === T.BUS ? 'bus' : null;
      if (!key) continue;
      for (const j of tiles) {
        const d = Math.abs((i % n) - (j % n)) + Math.abs(((i / n) | 0) - ((j / n) | 0));
        if (d <= reach && (found[key] < 0 || d < found[key])) found[key] = d;
      }
    }
    return found;
  }

  /*
   * Was hätte ein Bahnhof, Hafen, Flughafen … an dieser Stelle? Prüft vor dem Bauen,
   * ob eine Großanlage entsteht und welche Anschlüsse es gäbe.
   */
  function sitePreview(s, x, y, tool) {
    if (!COMPLEXES[tool]) return null;
    const check = canBuild(s, x, y, tool);
    if (!check.ok) return null;
    const tiles = check.tiles.map(([a, b]) => b * s.size + a);
    const joined = new Set();
    for (const i of tiles) for (const j of neighbors(s, i)) if (s.type[j] === tool) joined.add(s.unit[j]);
    let members = 1, oldTier = 0;
    const all = tiles.slice();
    for (const u of joined) {
      const group = s.groups.get(u);
      members += group.members.length;
      oldTier = Math.max(oldTier, group.tier);
      for (const a of group.members) all.push(...footprint(s, a));
    }
    const levels = COMPLEXES[tool];
    let tier = 0;
    while (tier < levels.length && members >= levels[tier][0]) tier++;
    const result = {
      members, tier, name: tier ? levels[tier - 1][1] : '', upgrade: tier > oldTier,
      next: levels[tier] ? { count: levels[tier][0], name: levels[tier][1] } : null
    };

    if (tool === T.HARBOR) result.sea = seaRouteFrom(s, all);
    if (tool === T.STATION) {
      const seen = new Uint8Array(s.type.length), sides = new Set(), others = new Set();
      let track = false;
      for (const i of all) {
        for (const j of neighbors(s, i)) {
          if (!isRail(s.type[j])) continue;
          track = true;
          if (seen[j]) continue;
          const net = component(s, j, (k) => isRail(s.type[k]), seen);
          for (const side of exitsOf(s, net).keys()) sides.add(side);
          for (const u of stationsAlong(s, net)) if (!joined.has(u)) others.add(u);
        }
      }
      Object.assign(result, { track, sides: [...sides], others: others.size, transfers: transfersNear(s, tiles) });
      if (!track) {
        // Wie weit ist es zum nächsten Kartenrand?
        const xs = tiles.map((i) => i % s.size), ys = tiles.map((i) => (i / s.size) | 0);
        const ways = {
          north: Math.min(...ys), east: s.size - 1 - Math.max(...xs),
          south: s.size - 1 - Math.max(...ys), west: Math.min(...xs)
        };
        const side = Object.keys(ways).sort((a, b) => ways[a] - ways[b])[0];
        result.nearest = { side, distance: ways[side] };
      }
    }
    return result;
  }

  // Der wichtigste Ratschlag für den aktuellen Zustand
  function advice(s) {
    const st = s.stats;
    const has = (t) => s.type.includes(t);
    if (!has(T.ROAD) && !has(T.AVENUE)) return 'Baue zuerst eine Straße.';
    if (!st.powerSupply) return 'Deine Stadt braucht Strom: Baue ein Kraftwerk an eine Straße.';
    if (!has(T.RES)) return 'Weise Wohngebiete aus – höchstens 2 Felder von einer Straße entfernt.';
    if (!has(T.IND)) return 'Die Leute brauchen Arbeit: Weise Industrie aus (nicht direkt neben die Wohnungen).';
    if (st.idlePlants && st.dark) return 'Ein Kraftwerk versorgt niemanden. Verbinde es per Straße mit der Stadt.';
    if (st.powerDemand > st.powerSupply) return 'Der Strom reicht nicht. Baue ein weiteres Kraftwerk.';
    if (st.dark > Math.max(2, st.zones * 0.08)) return 'Einige Zonen sind nicht ans Stromnetz angeschlossen (Ansicht „Strom“).';
    if (st.noRoad > Math.max(2, st.zones * 0.08)) return 'Einige Zonen liegen zu weit von einer Straße entfernt.';
    if (s.money < 0) return 'Schulden! Prüfe Steuern und Unterhalt.';
    for (let i = 0; i < s.type.length; i++) {
      if (s.type[i] === T.STATION && !s.part[i] && !s.active[i] && s.powered[i]) {
        return 'Ein Bahnhof hat keine Verbindung: Lege Gleise zu einem zweiten Bahnhof oder zum Kartenrand.';
      }
    }
    for (const offer of OFFERS) {
      if (hasDeal(s, offer.id) && !linkStrength(s, offer.partner)) {
        return 'Ein Handelsvertrag ruht, weil die Verbindung fehlt. Der Knopf „Handel“ zeigt, wo es hakt.';
      }
    }
    const soon = s.grace ? ` Schonfrist: noch ${s.grace} Monate.` : '';
    if (st.waterNeed > 0.25) {
      return unlocked(s, T.SEWAGE) ? `Die Gewässer verschmutzen: Baue eine Kläranlage (Menü „Umwelt“).${soon}`
        : `Die Gewässer verschmutzen.${soon}`;
    }
    if (st.wasteNeed > 0.25) {
      return unlocked(s, T.RECYCLING) ? `Der Müll stapelt sich: Baue einen Recyclinghof (Menü „Umwelt“).${soon}`
        : `Der Müll stapelt sich.${soon}`;
    }
    if (st.avgPollution > 0.2) return 'Die Bewohner klagen über Dreck. Halte Industrie und Kohle fern von Wohnungen, Parks helfen.';
    if (st.pop > 300 && st.eco.sources.power > 0 && st.renewable < 0.5) {
      return 'Dein Strom ist schmutzig. Wind, Sonne und Wasserkraft werden zuerst genutzt, dann ruht die Kohle.';
    }
    for (let i = 0; i < s.type.length; i++) {
      if (s.type[i] === T.SUBSTATION && !s.active[i] && s.powered[i]) {
        return `Eine U-Bahn-Station fährt nicht: Verbinde sie per Tunnel mit einer zweiten, mindestens ${SUBWAY_SPACING} Felder entfernt.`;
      }
    }
    if (st.avgJam > 0.12) {
      return unlocked(s, T.BUS)
        ? 'Stau! Bushaltestellen, Alleen und Bahnhöfe entlasten die Straßen (Ansicht „Verkehr“).'
        : 'Die Straßen werden voll (Ansicht „Verkehr“). Verteile die Gebäude etwas weiter.';
    }
    if (st.avgCrime > 0.15) return 'Die Kriminalität steigt. Eine Polizeiwache hilft.';
    if (st.pop > 300 && st.schoolShare < 0.5) return 'Für große Wohnhäuser braucht es Schulen.';
    if (rank(s) >= 3 && st.avgLeisure < 0.35) return 'Den Leuten ist langweilig: Baue Angebote aus „Freizeit“ und „Unterhaltung“.';
    if (rank(s) >= 4 && st.hospitalShare < 0.4) return 'Ein Krankenhaus erlaubt die höchste Wohnstufe.';
    if (s.disasters && st.pop > 200 && !has(T.FIRE)) return 'Ohne Feuerwehr kann ein Brand viel zerstören.';
    if (s.tax > 12) return 'Hohe Steuern schrecken Zuzügler ab.';
    if (Math.max(s.taxCom, s.taxInd) > 12) return 'Hohe Gewerbe- und Industriesteuern bremsen neue Betriebe.';
    if (st.pop > 1000 && st.eco.score < 55) return 'Dein Öko-Index ist niedrig. Der Knopf „Umwelt“ oben zeigt, wo es hakt.';
    const more = landOffer(s);
    if (more && more.unlocked && st.pop > 2000 && freeShare(s) < 0.2) {
      return 'Das Bauland wird knapp: Unter „Land kaufen“ erweiterst du die Karte.';
    }
    if (has(T.FUTUREHUB) && st.renewable < FUTURE_RENEWABLE - 1e-6) {
      return `Das Zukunftsquartier wartet: Zonen erreichen Stufe 6 erst mit ${percent(FUTURE_RENEWABLE)} Ökostrom.`;
    }
    if (st.business && st.business.bedShare < 0.7) {
      return 'Für Messe und Kongresse fehlen Hotelbetten: Baue ein Hotel oder baue eines aus.';
    }
    for (let i = 0; i < s.type.length; i++) {
      if (s.type[i] === T.TECHPARK && !s.part[i] && !s.active[i] && s.powered[i]) {
        return 'Ein Technologiepark steht still: In seiner Nähe läuft keine Universität.';
      }
    }
    if (st.pop > 600 && !s.trade && mayTrade(s)) {
      return 'Handel lohnt sich: Führe eine Straße oder ein Gleis bis zum Kartenrand und öffne „Handel“.';
    }
    if (st.demandRes > 0.4) return 'Wohnraum ist gefragt.';
    if (st.demandInd > 0.4) return 'Die Industrie sucht Flächen.';
    if (st.demandCom > 0.4) return 'Geschäfte würden sich gern ansiedeln.';
    if (rank(s) >= BUILDINGS[T.FUTUREHUB].rank && !has(T.FUTUREHUB) && st.renewable >= FUTURE_RENEWABLE - 1e-6) {
      return 'Dein Ökostrom reicht für ein Zukunftsquartier: Baue ein Zukunftszentrum (Menü „Wirtschaft“).';
    }
    return 'Alles läuft. Klicke mit „Ansehen“ auf ein Gebäude, um zu sehen, was ihm zum Wachsen fehlt.';
  }

  /* ---------- Speichern ---------- */
  const ARRAYS_V1 = ['terrain', 'type', 'level', 'burning', 'variant'];
  const ARRAYS_V2 = [...ARRAYS_V1, 'part', 'style', 'work'];
  const ARRAYS = [...ARRAYS_V2, 'tube'];
  const ARRAYS_V7 = [...ARRAYS, 'stage'];
  // Format 7 und 8 nur, wenn die Stadt etwas davon nutzt: Sonst kann auch eine ältere, offene Seite den Stand lesen
  const versionOf = (s) => {
    const future = s.milestone > MILESTONES_V7 || s.level.some((v) => v >= FUTURE_LEVEL) ||
      s.type.some((t) => t > LAST_TYPE_V7);
    if (future) return 8;
    return s.stage.some((v) => v) || s.type.some((t) => t > LAST_TYPE_V6) ? 7 : 6;
  };

  // Gleiche Werte hintereinander werden zusammengefasst ("0*500"), damit der Stand klein bleibt
  function pack(values) {
    const out = [];
    for (let i = 0; i < values.length;) {
      let run = 1;
      while (i + run < values.length && values[i + run] === values[i]) run++;
      out.push(run > 2 ? `${values[i]}*${run}` : new Array(run).fill(values[i]).join(','));
      i += run;
    }
    return out.join(',');
  }

  function unpack(text, target, limit) {
    let at = 0;
    for (const token of String(text).split(',')) {
      const parts = token.split('*');
      const value = Number(parts[0]), run = parts.length > 1 ? Number(parts[1]) : 1;
      const valid = parts.length <= 2 && parts[0] !== '' && Number.isInteger(value) && value >= 0 && value <= limit &&
        Number.isInteger(run) && run >= 1 && at + run <= target.length;
      if (!valid) throw new Error('Spielstand ist beschädigt');
      target.fill(value, at, at + run);
      at += run;
    }
    if (at !== target.length) throw new Error('Spielstand ist beschädigt');
  }

  function serialize(s) {
    const version = versionOf(s);
    const out = {
      version, size: s.size, seed: s.seed, rng: s.rng, money: s.money, tax: s.tax,
      month: s.month, disasters: s.disasters, sandbox: s.sandbox, milestone: s.milestone, budget: s.budget,
      policies: s.policies, goals: s.goals, grace: s.grace, trade: s.trade,
      log: [...s.log].sort((a, b) => a[0] - b[0]).map(([a, entry]) => [a, entry.built, ...entry.values]),
      fiscal: { com: s.taxCom, ind: s.taxInd, subsidies: s.subsidies, services: s.services },
      ties: Relations.pack(s.ties),
      people: Personas.pack(s.people)
    };
    for (const key of version >= 7 ? ARRAYS_V7 : ARRAYS) out[key] = pack(s[key]);
    return JSON.stringify(out);
  }

  // Jedes Teilfeld muss zu einem vollständigen Gebäude gehören
  function checkFootprints(s) {
    const broken = () => { throw new Error('Spielstand ist beschädigt'); };
    for (let i = 0; i < s.type.length; i++) {
      const n = sizeOf(s.type[i]);
      const dx = s.part[i] & 7, dy = s.part[i] >> 3;
      if (dx >= n || dy >= n || i % s.size < dx || ((i / s.size) | 0) < dy) broken();
      const a = anchorOf(s, i);
      if (s.type[a] !== s.type[i] || s.part[a] !== 0) broken();
      if (toolOnly(s.type[i]) || (s.type[i] === T.SUBSTATION && !s.tube[i])) broken();
      if (s.stage[i] !== s.stage[a] || s.stage[i] > (STAGES[s.type[i]] ? STAGES[s.type[i]].length - 1 : 0)) broken();
      if (n > 1 && !s.part[i]) {
        if (i % s.size + n > s.size || ((i / s.size) | 0) + n > s.size) broken();
        footprint(s, i).forEach((j, k) => {
          if (s.type[j] !== s.type[i] || s.part[j] !== Math.floor(k / n) * 8 + (k % n)) broken();
        });
      }
    }
  }

  // Verlauf je Gebäude: [Ecke, Baumonat, Werte …]
  function readLog(s, rows) {
    const broken = () => { throw new Error('Spielstand ist beschädigt'); };
    if (!Array.isArray(rows) || rows.length > LOG_LIMIT) broken();
    for (const row of rows) {
      const fine = Array.isArray(row) && row.length >= 2 && row.length <= LOG_MONTHS + 2 &&
        row.every((v) => Number.isInteger(v) && v >= -1 && v <= 1e7) && row[0] >= 0 && row[0] < s.type.length;
      if (!fine) broken();
      const [a, built, ...values] = row;
      if (!s.part[a] && metricKind(s.type[a])) s.log.set(a, { type: s.type[a], built, values });
    }
  }

  // Steuern je Zone, Förderungen und Etats; neue Einträge am Ende der Listen sind anfangs aus bzw. voll
  function readFiscal(s, fiscal) {
    const broken = () => { throw new Error('Spielstand ist beschädigt'); };
    const rate = (v) => (Number.isInteger(v) && v >= 0 && v <= MAX_TAX ? v : broken());
    if (!fiscal || !Array.isArray(fiscal.subsidies) || !Array.isArray(fiscal.services)) broken();
    s.taxCom = rate(fiscal.com);
    s.taxInd = rate(fiscal.ind);
    fiscal.subsidies.slice(0, SUBSIDIES.length).forEach((v, k) => { s.subsidies[k] = SUBSIDY_LEVELS[v] ? v : broken(); });
    fiscal.services.slice(0, SERVICES.length).forEach((v, k) => { s.services[k] = SERVICE_STEPS.includes(v) ? v : broken(); });
  }

  // Welche Kartengrößen eine Format-Version haben darf
  const sizesOf = (version) => (version >= 6 ? SIZES : version === 5 ? SIZES.slice(1) : [SIZE]);

  function deserialize(json) {
    const d = JSON.parse(json);
    if (!d || ![1, 2, 3, 4, 5, 6, 7, 8].includes(d.version) || !sizesOf(d.version).includes(d.size)) {
      throw new Error('Unbekannter Spielstand');
    }
    const s = create(d.seed, d.size);
    const old = d.version === 1;
    const arrays = old ? ARRAYS_V1 : d.version === 2 ? ARRAYS_V2 : d.version < 7 ? ARRAYS : ARRAYS_V7;
    // Spielstände kommen auch aus dem Netz: unbekannte Werte würden das Spiel abstürzen lassen
    // Bis Format 7 gab es weniger Gebäudearten und keine sechste Zonenstufe
    const lastType = old ? T.RUBBLE : d.version === 2 ? LAST_TYPE_V2 : d.version < 7 ? LAST_TYPE_V6
      : d.version < 8 ? LAST_TYPE_V7 : LAST_TYPE;
    const lastLevel = old ? 3 : d.version < 8 ? FUTURE_LEVEL - 1 : MAX_LEVEL;
    const limits = {
      terrain: 2, type: lastType, level: lastLevel, burning: 10, variant: 255, part: 63, style: 23, work: BUILD_MONTHS,
      tube: 1, stage: MAX_STAGE
    };
    for (const key of arrays) unpack(d[key], s[key], limits[key]);
    checkFootprints(s);
    if (d.version >= 3) {
      const ranges = [['policies', 1 << POLICIES.length], ['goals', 1 << GOALS.length], ['grace', GRACE_MONTHS + 1]];
      if (d.version >= 4) ranges.push(['trade', 1 << OFFERS.length]);
      for (const [key, end] of ranges) {
        if (!Number.isInteger(d[key]) || d[key] < 0 || d[key] >= end) throw new Error('Spielstand ist beschädigt');
        s[key] = d[key];
      }
    } else {
      s.grace = GRACE_MONTHS;
    }

    for (const key of ['rng', 'money', 'tax', 'month', 'milestone']) {
      if (!Number.isFinite(d[key])) throw new Error('Spielstand ist beschädigt');
      s[key] = d[key];
    }
    s.tax = clamp(Math.round(s.tax), 0, MAX_TAX);
    // Früher gab es nur einen Steuersatz: Er galt für alle drei
    s.taxCom = s.taxInd = s.tax;
    s.milestone = clamp(Math.floor(s.milestone), 0, d.version < 8 ? MILESTONES_V7 : MILESTONES.length);
    if (d.version >= 4) readLog(s, d.log);
    if (d.version >= 6) {
      readFiscal(s, d.fiscal);
      s.ties = Relations.unpack(d.ties);
      s.people = Personas.unpack(d.people, s.type.length);
    }
    s.disasters = d.disasters === true;
    s.sandbox = d.sandbox === true;
    const budget = d.budget || {};
    s.budget = Object.fromEntries(BUDGET_KEYS.map((k) => [k, Number(budget[k]) || 0]));

    // Früher gab es 3 Ausbaustufen: auf die jetzigen 5 übertragen
    if (old) s.level.forEach((level, i) => { s.level[i] = [0, 1, 3, 4][level]; });
    recompute(s);
    if (old) {
      s.level.forEach((level, i) => {
        if (level) s.style[i] = wealthFor(s.value[i]) * 8 + (s.variant[i] % 8);
      });
    }
    return s;
  }

  const Sim = {
    SIZE, TERRAIN, T, BUILDINGS, CATEGORIES, BULLDOZE, BULLDOZE_COST, BRIDGE_COST, MAX_LEVEL,
    RES_POP, COM_JOBS, IND_JOBS, MILESTONES, RANK_NAMES, LEVEL_RANK, FUTURE_LEVEL, FUTURE_RENEWABLE,
    UNTUBE, POLICIES, GOALS, ECO_PARTS, SUBWAY_SPACING, GRACE_MONTHS,
    isZone, isRoad, isRail, sizeOf, anchorOf, footprint, rank, unlocked, newAt, requirements,
    create, canBuild, build, recompute, tick, advice, computeBudget, serialize, deserialize, ignite,
    hasPolicy, setPolicy, policyCost, goalReached,
    Region, COMPLEXES, TRADE_RANK, MOOD_BASE, hasDeal, setDeal, mayTrade, linkStrength, priceOf,
    SUBSIDIES, SUBSIDY_LEVELS, SERVICES, SERVICE_STEPS, MAX_TAX, setTax, setSubsidy, setService, subsidyCost,
    Relations, startProject, visit, answerRequest, railTo,
    LAND_STEP, MAX_SIZE, landOffer, buyLand, originOf, placeOf,
    upkeepOf, ticketsOf, bonus, unitLook, metricKind, metricValue, peopleNear, transfersNear, sitePreview,
    STAGES, Upgrades, defOf, nameOf, upgradeOf, upgrade
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
  else root.Sim = Sim;
})(typeof globalThis !== 'undefined' ? globalThis : this);
