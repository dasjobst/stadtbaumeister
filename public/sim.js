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
    MARKET: 29, CINEMA: 30, THEATER: 31, MUSEUM: 32, STADIUM: 33, FUNPARK: 34, TVTOWER: 35
  };
  const LAST_TYPE = T.TVTOWER;

  const CATEGORIES = [
    { id: 'zone', name: 'Zonen' },
    { id: 'traffic', name: 'Verkehr' },
    { id: 'utility', name: 'Strom' },
    { id: 'service', name: 'Dienste' },
    { id: 'leisure', name: 'Freizeit' },
    { id: 'fun', name: 'Unterhaltung' }
  ];

  /*
   * rank       Stadtstufe, ab der gebaut werden darf (1 = von Anfang an)
   * size       Kantenlänge in Feldern
   * use/power  Stromverbrauch bzw. -erzeugung
   * leisure    Freizeitangebot für Wohnungen im Umkreis: [Stärke, Reichweite]
   * appeal     hebt den Bodenwert: [Stärke, Reichweite]
   * noise      Lärm und Abgase: [Stärke, Reichweite]
   * transit    nimmt Verkehr von den Straßen: [Anteil, Reichweite]
   * tickets    Einnahmen je Einwohner und Monat, höchstens `cap`
   * demand     zusätzliche Nachfrage nach Arbeitsplätzen
   * trips      Verkehr, den das Gebäude anzieht
   */
  const BUILDINGS = {
    [T.RES]: { name: 'Wohngebiet', cat: 'zone', cost: 20, upkeep: 0 },
    [T.COM]: { name: 'Gewerbe', cat: 'zone', cost: 20, upkeep: 0 },
    [T.IND]: { name: 'Industrie', cat: 'zone', cost: 20, upkeep: 0 },

    [T.ROAD]: { name: 'Straße', cat: 'traffic', cost: 10, upkeep: 0.2, lanes: 1,
      desc: 'Erschließt Zonen und leitet Strom.' },
    [T.AVENUE]: { name: 'Allee', cat: 'traffic', rank: 3, cost: 30, upkeep: 0.6, lanes: 2.8,
      desc: 'Breite Straße, schluckt viel Verkehr. Lässt sich über eine Straße bauen.' },
    [T.BUS]: { name: 'Bushaltestelle', cat: 'traffic', rank: 2, cost: 150, upkeep: 8, transit: [0.25, 6], needsRoad: true,
      desc: 'Weniger Autos in der Umgebung. Muss an eine Straße.' },
    [T.RAIL]: { name: 'Gleis', cat: 'traffic', rank: 3, cost: 25, upkeep: 0.5,
      desc: 'Verbindet Bahnhöfe miteinander oder mit dem Kartenrand. Kreuzt Straßen.' },
    [T.CROSSING]: { name: 'Bahnübergang', cost: 25, upkeep: 0.7, lanes: 0.9 },
    [T.STATION]: { name: 'Bahnhof', cat: 'traffic', rank: 3, size: 2, cost: 1200, upkeep: 45, use: 6,
      transit: [0.45, 11], demand: { com: 25 }, needsRail: true,
      desc: 'Braucht Gleise zu einem zweiten Bahnhof oder zum Kartenrand. Weniger Stau, mehr Handel.' },
    [T.HARBOR]: { name: 'Hafen', cat: 'traffic', rank: 4, size: 2, cost: 3500, upkeep: 100, use: 12,
      demand: { ind: 70 }, noise: [0.12, 5], trips: 150, needsWater: true,
      desc: 'Muss ans Wasser. Zieht viel Industrie an.' },
    [T.AIRPORT]: { name: 'Flughafen', cat: 'traffic', rank: 5, size: 4, cost: 18000, upkeep: 420, use: 50,
      demand: { com: 110, ind: 80 }, noise: [0.4, 12], trips: 500, tickets: [0.03, 450],
      desc: 'Viel neue Nachfrage und Einnahmen, aber laut.' },

    [T.COAL]: { name: 'Kohlekraftwerk', cat: 'utility', cost: 3000, upkeep: 60, power: 300,
      desc: 'Viel Strom, viel Dreck.' },
    [T.WIND]: { name: 'Windrad', cat: 'utility', cost: 900, upkeep: 10, power: 55,
      desc: 'Sauber, aber schwach.' },
    [T.GAS]: { name: 'Gaskraftwerk', cat: 'utility', rank: 4, size: 2, cost: 8000, upkeep: 190, power: 1100,
      noise: [0.35, 6], desc: 'Sehr viel Strom bei mäßigem Dreck.' },
    [T.SOLAR]: { name: 'Solarpark', cat: 'utility', rank: 4, size: 2, cost: 3200, upkeep: 20, power: 170,
      desc: 'Sauber und günstig im Unterhalt.' },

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

    [T.RUBBLE]: { name: 'Trümmer', cost: 0, upkeep: 0 }
  };

  const BULLDOZE = 'bulldoze';
  const BULLDOZE_COST = 5;
  const BRIDGE_COST = 50;
  const RAIL_BRIDGE_COST = 80;
  const CLEAR_COST = 5;
  const MAX_LEVEL = 5;
  const BUILD_MONTHS = 2;
  const ROAD_CAPACITY = 1600;

  // Einwohner bzw. Arbeitsplätze je Ausbaustufe
  const RES_POP = [0, 8, 16, 28, 45, 72];
  const COM_JOBS = [0, 5, 9, 17, 27, 42];
  const IND_JOBS = [0, 7, 12, 20, 30, 36];

  // Stadtstufe, ab der eine Zone so hoch wachsen darf
  const LEVEL_RANK = [1, 1, 1, 2, 3, 4];

  // Stufe 1 ist die Siedlung ganz am Anfang; jede weitere wird ab `pop` Einwohnern erreicht
  const MILESTONES = [
    { pop: 100, name: 'Dorf', bonus: 1000 },
    { pop: 500, name: 'Kleinstadt', bonus: 2000 },
    { pop: 2000, name: 'Stadt', bonus: 5000 },
    { pop: 5000, name: 'Großstadt', bonus: 9000 },
    { pop: 12000, name: 'Metropole', bonus: 18000 },
    { pop: 25000, name: 'Weltstadt', bonus: 40000 }
  ];
  const RANK_NAMES = ['Siedlung', ...MILESTONES.map((m) => m.name)];

  const isZone = (t) => t === T.RES || t === T.COM || t === T.IND;
  const isRoad = (t) => t === T.ROAD || t === T.AVENUE || t === T.CROSSING;
  const isRail = (t) => t === T.RAIL || t === T.CROSSING;
  const conducts = (t) => t !== T.NONE && t !== T.RUBBLE;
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

  function valueNoise(s, size, cell) {
    const g = Math.ceil(size / cell) + 2;
    const pts = [];
    for (let i = 0; i < g * g; i++) pts.push(rand(s));
    const smooth = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const gx = x / cell, gy = y / cell;
      const x0 = Math.floor(gx), y0 = Math.floor(gy);
      const fx = smooth(gx - x0), fy = smooth(gy - y0);
      const p = (i, j) => pts[j * g + i];
      const a = p(x0, y0) + (p(x0 + 1, y0) - p(x0, y0)) * fx;
      const b = p(x0, y0 + 1) + (p(x0 + 1, y0 + 1) - p(x0, y0 + 1)) * fx;
      return a + (b - a) * fy;
    };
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
    for (let a = 0; a < n; a++) {
      const c = Math.round(base + Math.sin(a / 8 + phase) * 4 + Math.sin(a / 3.7) * 1.2);
      for (let w = 0; w < 3; w++) {
        const b = c + w;
        if (b < 0 || b >= n) continue;
        s.terrain[vertical ? a * n + b : b * n + a] = TERRAIN.WATER;
      }
    }
  }

  function create(seed, size = SIZE) {
    const n2 = size * size;
    const bytes = () => new Uint8Array(n2);
    const floats = () => new Float32Array(n2);
    const s = {
      size,
      seed: seed >>> 0,
      rng: seed >>> 0,
      money: 20000,
      tax: 9,
      month: 0,
      disasters: true,
      sandbox: false,
      milestone: 0,
      terrain: bytes(), type: bytes(), level: bytes(), burning: bytes(), variant: bytes(),
      part: bytes(),   // Lage innerhalb eines großen Gebäudes
      style: bytes(),  // Bauart eines Zonengebäudes: Wohlstand * 8 + Entwurf * 2 + Farbe
      work: bytes(),   // Monate, die noch gebaut wird
      // abgeleitete Werte
      powered: bytes(), access: bytes(), police: bytes(), fire: bytes(), school: bytes(),
      hospital: bytes(), active: bytes(),
      pollution: floats(), crime: floats(), value: floats(), leisure: floats(),
      traffic: floats(), congestion: floats(), transit: floats(),
      stats: {},
      budget: { income: 0, upkeep: 0, tickets: 0, admin: 0 }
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

      if (terrain === TERRAIN.WATER) {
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
    return { ok: true, cost, tiles, becomes, anchor: y0 * s.size + x0 };
  }

  function clearTile(s, i, type) {
    s.type[i] = type;
    s.level[i] = 0;
    s.burning[i] = 0;
    s.part[i] = 0;
    s.style[i] = 0;
    s.work[i] = 0;
  }

  // `cursors` sind die Felder unter der Maus; große Gebäude nutzen nur das erste
  function build(s, cursors, tool) {
    let built = 0, spent = 0, broke = false, reason = '';
    const list = sizeOf(tool) > 1 ? cursors.slice(0, 1) : cursors;
    for (const [x, y] of list) {
      const check = canBuild(s, x, y, tool);
      if (!check.ok) { reason = reason || check.reason; continue; }
      // Abreißen geht auch ohne Geld, sonst könnte man sich nicht mehr retten
      if (tool !== BULLDOZE && check.cost > s.money) { broke = true; continue; }
      s.money -= check.cost;
      spent += check.cost;
      built++;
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
    if (built) recompute(s);
    return { built, spent, broke, reason };
  }

  /* ---------- Abgeleitete Werte ---------- */
  function forRadius(s, cx, cy, r, fn) {
    const n = s.size, limit = r + 0.5;
    for (let y = Math.max(0, Math.ceil(cy - limit)); y <= Math.min(n - 1, Math.floor(cy + limit)); y++) {
      for (let x = Math.max(0, Math.ceil(cx - limit)); x <= Math.min(n - 1, Math.floor(cx + limit)); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= limit) fn(y * n + x, d);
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

  function powerUse(s, i) {
    const type = s.type[i];
    if (isZone(type)) return 1 + s.level[i];
    return s.part[i] ? 0 : (BUILDINGS[type] && BUILDINGS[type].use) || 0;
  }

  const powerOutput = (s, i) => (!s.part[i] && !s.burning[i] && BUILDINGS[s.type[i]] && BUILDINGS[s.type[i]].power) || 0;

  // Strom fließt über zusammenhängende Straßen, Zonen und Gebäude.
  // Jedes Netz wird von seinen Kraftwerken aus versorgt, bis die Leistung erschöpft ist.
  function computePower(s) {
    s.powered.fill(0);
    const seen = new Uint8Array(s.type.length);
    let supply = 0, demand = 0, idlePlants = 0;
    for (let i = 0; i < s.type.length; i++) demand += powerUse(s, i);

    for (let start = 0; start < s.type.length; start++) {
      if (seen[start] || !powerOutput(s, start)) continue;

      const net = [start];
      seen[start] = 1;
      for (let h = 0; h < net.length; h++) {
        for (const j of powerNeighbors(s, net[h])) {
          if (!seen[j] && conducts(s.type[j]) && !s.burning[j]) { seen[j] = 1; net.push(j); }
        }
      }
      const plants = net.filter((i) => powerOutput(s, i));
      let capacity = plants.reduce((sum, i) => sum + powerOutput(s, i), 0);
      supply += capacity;
      if (!net.some((i) => powerUse(s, i) > 0)) idlePlants += plants.length;

      // Breitensuche von allen Kraftwerken: nahe Felder bekommen zuerst Strom
      const queue = plants.slice();
      const done = new Set(queue);
      for (let h = 0; h < queue.length; h++) {
        const i = queue[h];
        const use = powerUse(s, i);
        if (use <= capacity) { capacity -= use; s.powered[i] = 1; }
        for (const j of powerNeighbors(s, i)) {
          if (!done.has(j) && conducts(s.type[j]) && !s.burning[j]) { done.add(j); queue.push(j); }
        }
      }
    }
    // Große Gebäude gelten als Ganzes: es zählt, ob die Ecke mit dem Verbrauch versorgt ist
    for (let i = 0; i < s.type.length; i++) if (s.part[i]) s.powered[i] = s.powered[anchorOf(s, i)];
    s.stats.powerSupply = supply;
    s.stats.powerDemand = demand;
    s.stats.idlePlants = idlePlants;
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
    return linked;
  }

  function computeMaps(s) {
    const n = s.size, len = n * n;
    const appeal = new Float32Array(len);
    const waterBonus = new Float32Array(len);
    const woodBonus = new Float32Array(len);
    const density = new Float32Array(len);
    const trips = new Float32Array(len);
    const bus = new Float32Array(len);
    const rail = new Float32Array(len);
    const avenue = new Uint8Array(len);
    for (const key of ['access', 'police', 'fire', 'school', 'hospital', 'active']) s[key].fill(0);
    for (const key of ['pollution', 'leisure', 'traffic', 'congestion', 'transit']) s[key].fill(0);

    const linked = connectedStations(s);
    const demand = { com: 0, ind: 0 };
    let stations = 0, university = false, residents = 0;
    for (let i = 0; i < len; i++) if (s.type[i] === T.RES) residents += RES_POP[s.level[i]];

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
        forRadius(s, x, y, 3, (j) => { density[j] += level; });
        const traffic = type === T.RES ? RES_POP[level] : type === T.COM ? COM_JOBS[level] * 1.5 : IND_JOBS[level];
        forRadius(s, x, y, 4, (j) => { trips[j] += traffic; });
        // Hightech-Industrie (Stufe 5) ist fast sauber
        if (type === T.IND) {
          const dirt = level === 5 ? 0.012 : 0.04 * level;
          forRadius(s, x, y, 4, (j, d) => { s.pollution[j] += dirt * (1 - d / 5); });
        }
        continue;
      }

      const b = BUILDINGS[type];
      if (!b || s.part[i]) continue;
      const half = (sizeOf(type) - 1) / 2;
      const cx = x + half, cy = y + half;
      const spread = (effect, apply) => {
        const r = effect[1] + half;
        forRadius(s, cx, cy, r, (j, d) => apply(j, effect[0], 1 - d / (r + 1), d));
      };

      if (type === T.COAL) forRadius(s, x, y, 8, (j, d) => { s.pollution[j] += 0.95 * (1 - d / 9); });

      // Alles mit Stromverbrauch wirkt nur, wenn es versorgt ist
      const running = !s.burning[i] && (!b.use || s.powered[i] === 1) && (type !== T.STATION || linked.has(i));
      if (!running) continue;
      for (const j of footprint(s, i)) s.active[j] = 1;

      if (b.noise) spread(b.noise, (j, strength, falloff) => { s.pollution[j] += strength * falloff; });
      if (b.leisure) {
        // Freizeit wirkt im ganzen Umkreis, erst am Rand wird sie schwächer
        spread(b.leisure, (j, strength, falloff) => { s.leisure[j] += strength * Math.min(1, falloff * 2.5); });
      }
      if (b.appeal) spread(b.appeal, (j, strength, falloff) => { appeal[j] += strength * falloff; });
      if (b.transit) {
        // Mehrere Haltestellen derselben Art helfen nicht doppelt: es zählt die beste
        const best = type === T.BUS ? bus : rail;
        spread(b.transit, (j, strength, falloff) => {
          best[j] = Math.max(best[j], strength * Math.min(1, falloff * 3));
        });
      }
      if (type === T.PARK) spread([0.04, 4], (j, strength, falloff) => { s.pollution[j] -= strength * falloff; });
      if (type === T.CITYPARK) spread([0.12, 5], (j, strength, falloff) => { s.pollution[j] -= strength * falloff; });
      if (b.cover) {
        const cover = s[b.cover];
        forRadius(s, cx, cy, b.radius + half, (j) => { cover[j] = 1; });
      }
      if (b.trips) forRadius(s, cx, cy, 5 + half, (j) => { trips[j] += b.trips / 2; });
      if (b.demand) {
        if (type !== T.STATION || ++stations <= 3) {
          demand.com += b.demand.com || 0;
          demand.ind += b.demand.ind || 0;
        }
      }
      if (type === T.UNIVERSITY) university = true;
    }

    // Verkehr: Fahrten aus der Umgebung verteilen sich auf die Straßen
    const crowd = 1 + residents / 30000;
    for (let i = 0; i < len; i++) {
      s.transit[i] = Math.min(0.65, bus[i] + rail[i]);
      s.leisure[i] = Math.min(1, s.leisure[i]);
      const type = s.type[i];
      if (!isRoad(type)) continue;
      let load = (trips[i] * crowd * (1 - s.transit[i])) / (ROAD_CAPACITY * BUILDINGS[type].lanes);
      if (type !== T.AVENUE && avenue[i]) load *= 0.7;
      s.traffic[i] = load;
    }
    for (let i = 0; i < len; i++) {
      const jam = s.traffic[i] - 1;
      if (jam <= 0) continue;
      forRadius(s, i % n, (i / n) | 0, 2, (j) => { if (jam > s.congestion[j]) s.congestion[j] = jam; });
      forRadius(s, i % n, (i / n) | 0, 1, (j) => { s.pollution[j] += Math.min(0.1, jam * 0.07) / 3; });
    }

    for (let i = 0; i < len; i++) {
      s.pollution[i] = clamp(s.pollution[i], 0, 1);
      const crime = clamp((density[i] - 34) / 190, 0, 0.7);
      s.crime[i] = s.police[i] ? crime * 0.2 : crime;
      s.value[i] = clamp(
        0.33 +
        Math.min(0.25, waterBonus[i]) +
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

    s.stats.boostCom = demand.com;
    s.stats.boostInd = demand.ind;
    s.stats.university = university;
  }

  function countCity(s) {
    let pop = 0, comJobs = 0, indJobs = 0, zones = 0, dark = 0, noRoad = 0;
    const sum = { homes: 0, pollution: 0, crime: 0, school: 0, hospital: 0, value: 0, leisure: 0, jam: 0 };
    for (let i = 0; i < s.type.length; i++) {
      const type = s.type[i], level = s.level[i];
      if (isZone(type)) {
        zones++;
        if (!s.powered[i]) dark++;
        if (!s.access[i]) noRoad++;
      }
      if (type === T.RES) {
        pop += RES_POP[level];
        if (level) {
          sum.homes++;
          sum.pollution += s.pollution[i];
          sum.crime += s.crime[i];
          sum.school += s.school[i];
          sum.hospital += s.hospital[i];
          sum.value += s.value[i];
          sum.leisure += s.leisure[i];
          sum.jam += Math.min(1, s.congestion[i]);
        }
      } else if (type === T.COM) comJobs += COM_JOBS[level];
      else if (type === T.IND) indJobs += IND_JOBS[level];
    }
    const avg = (key, fallback = 0) => (sum.homes ? sum[key] / sum.homes : fallback);
    const st = s.stats;
    Object.assign(st, { pop, comJobs, indJobs, zones, dark, noRoad });
    st.avgPollution = avg('pollution');
    st.avgCrime = avg('crime');
    st.schoolShare = avg('school');
    st.hospitalShare = avg('hospital');
    st.avgValue = avg('value', 0.4);
    st.avgLeisure = avg('leisure');
    st.avgJam = avg('jam');
    st.happiness = Math.round(clamp(
      49 +
      st.schoolShare * 7 +
      st.hospitalShare * 7 +
      st.avgLeisure * 14 +
      (st.avgValue - 0.4) * 40 -
      st.avgPollution * 70 -
      st.avgCrime * 45 -
      st.avgJam * 28 -
      (s.tax - 9) * 3 -
      (zones ? (dark / zones) * 30 : 0),
      0, 100));
    updateDemand(s);
  }

  // Nachfrage je Zonentyp von -1 (Überangebot) bis +1 (dringend gebraucht)
  function updateDemand(s) {
    const st = s.stats;
    const workers = st.pop * 0.5;
    const jobs = st.comJobs + st.indJobs;
    const taxEffect = -(s.tax - 9) * 0.09;
    const mood = (st.happiness - 55) / 150;

    const need = (target, have) => clamp((target - have) / (20 + have * 0.15), -1, 1);

    st.demandRes = clamp(need(jobs + 35, workers) + taxEffect + mood, -1, 1);
    st.demandCom = clamp(need(st.pop * 0.23 + 4 + (st.boostCom || 0), st.comJobs) + taxEffect, -1, 1);
    st.demandInd = clamp(need(workers * 0.62 + 24 + (st.boostInd || 0), st.indJobs) + taxEffect, -1, 1);
  }

  function recompute(s) {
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
      if (next >= 2) minValue([0, 0, 0.34, 0.39, 0.46, 0.56][next]);
      if (next >= 4) {
        need(s.school[i], 'Schule in Reichweite');
        const wish = next === 4 ? 0.25 : 0.5;
        need(s.leisure[i] >= wish, `Freizeitangebot mindestens ${percent(wish)}`);
      }
      if (next >= 5) need(s.hospital[i], 'Krankenhaus in Reichweite');
    } else if (type === T.COM) {
      if (next >= 2) minValue([0, 0, 0.32, 0.37, 0.43, 0.5][next]);
      if (next >= 4) need(s.police[i], 'Polizei in Reichweite');
      if (next >= 5) need(s.transit[i] > 0.1, 'Bushaltestelle oder Bahnhof in der Nähe');
    } else if (type === T.IND) {
      if (next >= 4) need(s.fire[i], 'Feuerwehr in Reichweite');
      if (next >= 5) need(s.stats.university, 'Eine Universität in der Stadt');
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

  const GROWTH = [0.22, 0.09, 0.06, 0.05, 0.04];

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
    const taxes = (st.pop * 0.28 + (st.comJobs + st.indJobs) * 0.3) * (s.tax / 9);
    let upkeep = 0, tickets = 0;
    for (let i = 0; i < s.type.length; i++) {
      const b = BUILDINGS[s.type[i]];
      if (!b || s.part[i]) continue;
      upkeep += b.upkeep;
      if (b.tickets && s.active[i]) tickets += Math.min(b.tickets[1], st.pop * b.tickets[0]);
    }
    const admin = Math.max(0, st.pop - 1000) * 0.2;
    return {
      income: Math.round(taxes + tickets), upkeep: Math.round(upkeep + admin),
      tickets: Math.round(tickets), admin: Math.round(admin)
    };
  }

  // Was wird mit dieser Stadtstufe neu freigeschaltet?
  const newAt = (level) => Object.keys(BUILDINGS).map(Number)
    .filter((t) => (BUILDINGS[t].rank || 1) === level && BUILDINGS[t].cat && level > 1);

  function tick(s) {
    const events = [];
    s.month++;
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
    return events;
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
    if (st.avgPollution > 0.2) return 'Die Bewohner klagen über Dreck. Halte Industrie und Kohle fern von Wohnungen, Parks helfen.';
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
    if (st.demandRes > 0.4) return 'Wohnraum ist gefragt.';
    if (st.demandInd > 0.4) return 'Die Industrie sucht Flächen.';
    if (st.demandCom > 0.4) return 'Geschäfte würden sich gern ansiedeln.';
    return 'Alles läuft. Klicke mit „Ansehen“ auf ein Gebäude, um zu sehen, was ihm zum Wachsen fehlt.';
  }

  /* ---------- Speichern ---------- */
  const ARRAYS_V1 = ['terrain', 'type', 'level', 'burning', 'variant'];
  const ARRAYS = [...ARRAYS_V1, 'part', 'style', 'work'];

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
    const out = {
      version: 2, size: s.size, seed: s.seed, rng: s.rng, money: s.money, tax: s.tax,
      month: s.month, disasters: s.disasters, sandbox: s.sandbox, milestone: s.milestone, budget: s.budget
    };
    for (const key of ARRAYS) out[key] = pack(s[key]);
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
      if (n > 1 && !s.part[i]) {
        if (i % s.size + n > s.size || ((i / s.size) | 0) + n > s.size) broken();
        footprint(s, i).forEach((j, k) => {
          if (s.type[j] !== s.type[i] || s.part[j] !== Math.floor(k / n) * 8 + (k % n)) broken();
        });
      }
    }
  }

  function deserialize(json) {
    const d = JSON.parse(json);
    if (!d || (d.version !== 1 && d.version !== 2) || d.size !== SIZE) throw new Error('Unbekannter Spielstand');
    const s = create(d.seed, d.size);
    const old = d.version === 1;
    // Spielstände kommen auch aus dem Netz: unbekannte Werte würden das Spiel abstürzen lassen
    const limits = {
      terrain: 2, type: old ? T.RUBBLE : LAST_TYPE, level: old ? 3 : MAX_LEVEL,
      burning: 10, variant: 255, part: 63, style: 23, work: BUILD_MONTHS
    };
    for (const key of old ? ARRAYS_V1 : ARRAYS) unpack(d[key], s[key], limits[key]);
    checkFootprints(s);

    for (const key of ['rng', 'money', 'tax', 'month', 'milestone']) {
      if (!Number.isFinite(d[key])) throw new Error('Spielstand ist beschädigt');
      s[key] = d[key];
    }
    s.tax = clamp(Math.round(s.tax), 0, 20);
    s.milestone = clamp(Math.floor(s.milestone), 0, MILESTONES.length);
    s.disasters = d.disasters === true;
    s.sandbox = d.sandbox === true;
    const budget = d.budget || {};
    s.budget = Object.fromEntries(['income', 'upkeep', 'tickets', 'admin'].map((k) => [k, Number(budget[k]) || 0]));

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
    RES_POP, COM_JOBS, IND_JOBS, MILESTONES, RANK_NAMES, LEVEL_RANK,
    isZone, isRoad, isRail, sizeOf, anchorOf, footprint, rank, unlocked, newAt, requirements,
    create, canBuild, build, recompute, tick, advice, computeBudget, serialize, deserialize, ignite
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
  else root.Sim = Sim;
})(typeof globalThis !== 'undefined' ? globalThis : this);
