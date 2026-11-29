/* Prüft die Spiellogik: alte Spielstände, große Gebäude, Verkehr, Ausbaustufen, U-Bahn und Umwelt */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Sim = require('../public/sim.js');
const { T } = Sim;
const N = Sim.SIZE;

let failed = 0;
function test(title, fn) {
  try { fn(); console.log(`ok    ${title}`); }
  catch (e) { failed++; console.log(`FEHLT ${title}\n      ${e.stack.split('\n').slice(0, 4).join('\n      ')}`); }
}

// Eine Stadt mit einer freien Wiese in der Mitte
function meadow({ sandbox = true } = {}) {
  const s = Sim.create(5);
  s.sandbox = sandbox;
  s.disasters = false;
  s.money = 1e6;
  for (let y = 10; y < 46; y++) for (let x = 10; x < 46; x++) s.terrain[y * N + x] = 0;
  Sim.recompute(s);
  return s;
}
const at = (x, y) => y * N + x;
const put = (s, x, y, tool) => Sim.build(s, [[x, y]], tool);
const line = (s, tool, x0, x1, y) => { for (let x = x0; x <= x1; x++) put(s, x, y, tool); };

test('Spielstand der ersten Version wird übernommen', () => {
  const v1 = fs.readFileSync(path.join(__dirname, 'fixtures', 'stadt-v1.json'), 'utf8');
  const old = JSON.parse(v1);
  const s = Sim.deserialize(v1);
  const oldTypes = old.type.split(',').map(Number), oldLevels = old.level.split(',').map(Number);
  assert.deepStrictEqual(Array.from(s.type), oldTypes);
  assert.deepStrictEqual(Array.from(s.level), oldLevels.map((l) => [0, 1, 3, 4][l]));
  assert.strictEqual(s.money, old.money);
  assert.strictEqual(s.month, old.month);
  assert.strictEqual(s.milestone, old.milestone);
  assert.ok(s.stats.pop > 3000, `Einwohner ${s.stats.pop}`);
  const before = s.stats.pop;
  for (let k = 0; k < 12; k++) Sim.tick(s);
  assert.ok(s.stats.pop > before * 0.85, `nach einem Jahr nur noch ${s.stats.pop} von ${before}`);
});

test('Speichern und Laden ergibt denselben Verlauf', () => {
  const a = Sim.deserialize(fs.readFileSync(path.join(__dirname, 'fixtures', 'stadt-v1.json'), 'utf8'));
  a.sandbox = true;
  put(a, 48, 48, T.STADIUM);
  const text = Sim.serialize(a);
  assert.ok(text.length < 45000, `Spielstand ist ${text.length} Zeichen groß`);
  const b = Sim.deserialize(text);
  for (let k = 0; k < 48; k++) { Sim.tick(a); Sim.tick(b); }
  assert.strictEqual(Sim.serialize(a), Sim.serialize(b));
  // Laden verändert nichts, weder nach einem Monatswechsel noch bei einer neuen Stadt
  for (const s of [a, Sim.create(7)]) assert.strictEqual(Sim.serialize(Sim.deserialize(Sim.serialize(s))), Sim.serialize(s));
});

test('Großes Gebäude: belegt alle Felder, kostet einmal, wird als Ganzes abgerissen', () => {
  const s = meadow();
  const money = s.money;
  assert.strictEqual(put(s, 20, 20, T.STADIUM).built, 1);
  assert.strictEqual(money - s.money, Sim.BUILDINGS[T.STADIUM].cost);
  assert.strictEqual(s.type.filter((t) => t === T.STADIUM).length, 9);
  assert.strictEqual(Sim.computeBudget(s).upkeep, Sim.BUILDINGS[T.STADIUM].upkeep);
  assert.strictEqual(Sim.canBuild(s, 22, 20, T.ZOO).ok, false);
  const gone = put(s, 21, 21, Sim.BULLDOZE);
  assert.strictEqual(gone.spent, 9 * Sim.BULLDOZE_COST);
  assert.strictEqual(s.type.filter((t) => t === T.STADIUM).length, 0);
  assert.strictEqual(s.part.reduce((a, b) => a + b, 0), 0);
});

test('Große Gebäude passen nicht über den Rand und nicht auf belegte Felder', () => {
  const s = meadow();
  assert.strictEqual(Sim.canBuild(s, 0, 0, T.FUNPARK).ok, false);
  assert.strictEqual(Sim.canBuild(s, N - 1, 20, T.STADIUM).ok, false);
  put(s, 22, 22, T.ROAD);
  assert.match(Sim.canBuild(s, 21, 21, T.STADIUM).reason, /freie Felder/);
});

test('Freischaltung nach Stadtstufe, freies Bauen hebt sie auf', () => {
  const s = meadow({ sandbox: false });
  assert.match(Sim.canBuild(s, 20, 20, T.STADIUM).reason, /Stadt/);
  assert.ok(Sim.canBuild(s, 20, 20, T.PLAYGROUND).ok);
  s.milestone = 3;
  assert.ok(Sim.canBuild(s, 20, 20, T.STADIUM).ok);
  assert.strictEqual(Sim.canBuild(s, 20, 20, T.AIRPORT).ok, false);
  s.sandbox = true;
  assert.ok(Sim.canBuild(s, 20, 20, T.AIRPORT).ok);
});

test('Hafen und Yachthafen brauchen Wasser, die Bushaltestelle eine Straße', () => {
  const s = meadow();
  assert.match(Sim.canBuild(s, 20, 20, T.HARBOR).reason, /Wasser/);
  for (let y = 10; y < 46; y++) s.terrain[at(30, y)] = 1;
  assert.ok(Sim.canBuild(s, 28, 20, T.HARBOR).ok);
  assert.match(Sim.canBuild(s, 20, 20, T.BUS).reason, /Straße/);
  put(s, 20, 21, T.ROAD);
  assert.ok(Sim.canBuild(s, 20, 20, T.BUS).ok);
});

test('Gleis über Straße wird zum Bahnübergang, Allee ersetzt Straße', () => {
  const s = meadow();
  line(s, T.ROAD, 15, 25, 20);
  for (let y = 15; y <= 25; y++) put(s, 20, y, T.RAIL);
  assert.strictEqual(s.type[at(20, 20)], T.CROSSING);
  const money = s.money;
  put(s, 16, 20, T.AVENUE);
  assert.strictEqual(s.type[at(16, 20)], T.AVENUE);
  assert.strictEqual(money - s.money, 20);
  assert.ok(s.access[at(20, 18)], 'Übergang zählt als Straße');
});

test('Bahnhof arbeitet nur mit Verbindung zu einem zweiten Bahnhof oder zum Kartenrand', () => {
  const s = meadow();
  put(s, 15, 16, T.WIND);
  line(s, T.ROAD, 15, 30, 18);
  put(s, 20, 16, T.STATION);
  const first = at(20, 16);
  assert.strictEqual(s.active[first], 0, 'ohne Gleis');
  line(s, T.RAIL, 20, 28, 15);
  assert.strictEqual(s.active[first], 0, 'Gleis endet im Nichts');
  put(s, 28, 16, T.STATION);
  assert.strictEqual(s.powered[at(28, 16)], 1);
  assert.strictEqual(s.active[first], 1);
  assert.ok(s.transit[at(20, 20)] > 0.3);
  put(s, 28, 16, Sim.BULLDOZE);
  assert.strictEqual(s.active[first], 0);
  for (let x = 29; x < N; x++) { s.terrain[at(x, 15)] = 0; put(s, x, 15, T.RAIL); }
  assert.strictEqual(s.active[first], 1, 'Anschluss an den Kartenrand');
});

test('Dichte Viertel erzeugen Stau; Allee, Bus und Bahn entlasten', () => {
  const s = meadow();
  for (const y of [20, 25, 30]) line(s, T.ROAD, 14, 34, y);
  for (let y = 18; y <= 32; y++) {
    if (y % 5 === 0) continue;
    for (let x = 14; x <= 34; x++) { s.type[at(x, y)] = T.RES; s.level[at(x, y)] = 5; }
  }
  // viel Strom am westlichen Rand der Siedlung
  for (const y of [19, 24, 29]) put(s, 11, y, T.GAS);
  Sim.recompute(s);
  assert.strictEqual(s.stats.dark, 0);
  const jam = s.congestion[at(24, 25)], stuck = s.stats.avgJam;
  assert.ok(jam > 0.3, `Stau nur ${jam.toFixed(2)}`);
  for (const x of [18, 23, 28]) {
    s.type[at(x, 24)] = 0; s.level[at(x, 24)] = 0;
    assert.ok(put(s, x, 24, T.BUS).built);
  }
  const withBus = s.congestion[at(24, 25)];
  assert.ok(withBus < jam, 'Bus hilft');
  for (let x = 14; x <= 34; x++) put(s, x, 25, T.AVENUE);
  assert.ok(s.congestion[at(24, 25)] < withBus * 0.7, 'Allee hilft deutlich');
  assert.ok(s.stats.avgJam < stuck - 0.2, 'weniger Haushalte stehen im Stau');
});

test('Höhere Stufen verlangen Dienste und Freizeit', () => {
  const s = meadow();
  const i = at(20, 20);
  s.type[i] = T.RES; s.level[i] = 3;
  Sim.recompute(s);
  const open = Sim.requirements(s, i, 4).filter((r) => !r.ok).map((r) => r.text);
  assert.ok(open.includes('Schule in Reichweite'));
  assert.ok(open.some((t) => t.startsWith('Freizeitangebot')));
  put(s, 14, 20, T.WIND);
  line(s, T.ROAD, 14, 26, 21);
  put(s, 18, 19, T.SCHOOL);
  put(s, 23, 18, T.CITYPARK);
  assert.deepStrictEqual(Sim.requirements(s, i, 4).filter((r) => !r.ok), []);
});

test('Gebäude, die Strom brauchen, wirken nur mit Strom', () => {
  const s = meadow();
  put(s, 20, 20, T.CINEMA);
  assert.strictEqual(s.leisure[at(22, 22)], 0);
  assert.strictEqual(Sim.computeBudget(s).tickets, 0);
  put(s, 22, 20, T.WIND);
  assert.ok(s.leisure[at(22, 22)] > 0.2);
});

test('Jedes Gebäude lässt sich bauen, speichern und wieder laden', () => {
  const buildable = Object.keys(Sim.BUILDINGS).map(Number)
    .filter((t) => Sim.BUILDINGS[t].cat && !Sim.BUILDINGS[t].toolOnly);
  for (const type of buildable) {
    const s = meadow();
    for (let y = 10; y < 46; y++) s.terrain[at(19 + Sim.sizeOf(type) + 1, y)] = 0;
    const b = Sim.BUILDINGS[type];
    if (b.onWater) for (let y = 18; y < 26; y++) for (let x = 18; x < 26; x++) s.terrain[at(x, y)] = 1;
    if (b.needsWater) for (let y = 18; y < 26; y++) s.terrain[at(20 - ((Sim.sizeOf(type) - 1) >> 1) - 1, y)] = 1;
    // Die Straße liegt direkt unter dem Grundstück, so groß es auch ist
    if (b.needsRoad) put(s, 20, 20 - ((Sim.sizeOf(type) - 1) >> 1) + Sim.sizeOf(type), T.ROAD);
    if (b.near) put(s, 30, 20, b.near[0]);
    const result = put(s, 20, 20, type);
    assert.strictEqual(result.built, 1, `${b.name}: ${result.reason}`);
    assert.strictEqual(Sim.serialize(Sim.deserialize(Sim.serialize(s))), Sim.serialize(s), b.name);
    Sim.tick(s);
  }
});

test('Beschädigte große Gebäude werden abgelehnt', () => {
  const s = meadow();
  put(s, 20, 20, T.STADIUM);
  const broken = Sim.deserialize(Sim.serialize(s));
  broken.part[at(20, 20)] = 0;
  assert.throws(() => Sim.deserialize(Sim.serialize(broken)), /beschädigt/);
  const text = JSON.parse(Sim.serialize(s));
  for (const bad of ['0*999999999', '99,0*3135', '0*3135', '']) {
    assert.throws(() => Sim.deserialize(JSON.stringify({ ...text, type: bad })), /beschädigt/, bad);
  }
});

/* ---------- U-Bahn ---------- */
// Straße mit Strom
function subwayTown() {
  const s = meadow();
  put(s, 14, 21, T.WIND);
  put(s, 15, 21, T.WIND);
  line(s, T.ROAD, 14, 34, 22);
  return s;
}
const zones = (s, type, level, x0, x1, rows) => {
  for (let x = x0; x <= x1; x++) for (const y of rows) { s.type[at(x, y)] = type; s.level[at(x, y)] = level; }
};
// Großes Gaskraftwerk westlich der Siedlung
const bigPower = (s) => { put(s, 11, 21, T.GAS); line(s, T.ROAD, 13, 13, 22); s.work.fill(0); };

test('U-Bahn fährt erst mit Tunnel zwischen zwei Stationen mit genug Abstand', () => {
  const s = subwayTown();
  assert.match(Sim.canBuild(s, 20, 17, T.SUBSTATION).reason, /Straße/);
  const money = s.money;
  assert.ok(put(s, 18, 21, T.SUBSTATION).built);
  assert.strictEqual(money - s.money, Sim.BUILDINGS[T.SUBSTATION].cost + Sim.BUILDINGS[T.TUBE].cost);
  assert.strictEqual(s.tube[at(18, 21)], 1, 'die Station bringt ihren Tunnel mit');
  assert.strictEqual(s.active[at(18, 21)], 0, 'eine Station allein fährt nicht');
  put(s, 21, 21, T.SUBSTATION);
  for (let x = 19; x <= 20; x++) put(s, x, 21, T.TUBE);
  assert.strictEqual(s.active[at(18, 21)], 0, 'zu dicht beieinander');
  put(s, 28, 21, T.SUBSTATION);
  assert.strictEqual(s.active[at(28, 21)], 0, 'noch ohne Verbindung');
  for (let x = 22; x <= 27; x++) assert.ok(put(s, x, 21, T.TUBE).built);
  assert.ok(s.active[at(28, 21)] && s.active[at(18, 21)]);
  assert.strictEqual(s.stats.longestLine, 3);
  assert.ok(s.transit[at(28, 18)] >= 0.3);
  assert.strictEqual(s.line[at(24, 21)], s.line[at(18, 21)]);
  // Eine Lücke im Tunnel trennt die Linie
  assert.ok(put(s, 24, 21, Sim.UNTUBE).built);
  assert.strictEqual(s.active[at(28, 21)], 0);
});

test('Tunnel laufen unter Häusern und Wasser; Abriss einer Station lässt den Tunnel liegen', () => {
  const s = subwayTown();
  put(s, 20, 25, T.CITYPARK);
  assert.ok(put(s, 20, 25, T.TUBE).built);
  assert.strictEqual(s.type[at(20, 25)], T.CITYPARK);
  s.terrain[at(30, 30)] = 1;
  const money = s.money;
  assert.ok(put(s, 30, 30, T.TUBE).built);
  assert.strictEqual(money - s.money, 150);
  assert.match(Sim.canBuild(s, 30, 30, T.TUBE).reason, /schon/);
  put(s, 18, 21, T.SUBSTATION);
  assert.match(Sim.canBuild(s, 18, 21, Sim.UNTUBE).reason, /Station/);
  put(s, 18, 21, Sim.BULLDOZE);
  assert.strictEqual(s.type[at(18, 21)], T.NONE);
  assert.strictEqual(s.tube[at(18, 21)], 1);
  assert.ok(Sim.canBuild(s, 18, 21, Sim.UNTUBE).ok);
});

test('U-Bahn zählt Fahrgäste, bringt Fahrgeld und entlastet die Straßen', () => {
  const s = subwayTown();
  bigPower(s);
  zones(s, T.RES, 3, 17, 31, [20, 23]);
  Sim.recompute(s);
  const trips = s.stats.carTrips;
  for (const x of [18, 30]) {
    s.type[at(x, 23)] = 0;
    s.level[at(x, 23)] = 0;
    assert.ok(put(s, x, 23, T.SUBSTATION).built);
  }
  for (let x = 19; x <= 29; x++) put(s, x, 23, T.TUBE);
  assert.ok(s.stats.riders > 100, `Fahrgäste ${s.stats.riders}`);
  assert.ok(s.riders[at(18, 23)] > 0 && s.riders[at(30, 23)] > 0);
  const fares = Sim.computeBudget(s).fares;
  assert.ok(fares > 0);
  assert.ok(s.stats.carTrips < trips * 0.8, 'deutlich weniger Autofahrten');
  Sim.setPolicy(s, 'fares', true);
  assert.ok(Sim.computeBudget(s).fares < fares * 0.5);
});

/* ---------- Umwelt ---------- */
test('Sauberer Strom wird zuerst genutzt, Kohle springt nur ein, wenn er nicht reicht', () => {
  const s = meadow();
  line(s, T.ROAD, 14, 34, 22);
  put(s, 14, 21, T.COAL);
  put(s, 16, 21, T.WIND);
  zones(s, T.RES, 3, 18, 24, [21]);
  Sim.recompute(s);
  assert.strictEqual(s.load[at(14, 21)], 0, 'Kohle ruht');
  assert.strictEqual(s.stats.renewable, 1);
  assert.strictEqual(s.stats.eco.sources.power, 0);
  const calm = s.pollution[at(14, 24)];
  zones(s, T.RES, 5, 18, 33, [20, 23]);
  Sim.recompute(s);
  assert.ok(s.load[at(14, 21)] > 0.2, `jetzt hilft die Kohle (${s.load[at(14, 21)]})`);
  assert.ok(s.stats.renewable < 0.6);
  assert.ok(s.stats.eco.sources.power > 15);
  assert.ok(s.pollution[at(14, 24)] > calm + 0.05, 'unter Last qualmt sie stärker');
});

test('Batteriespeicher holen bis zu 30 % mehr aus Wind und Sonne', () => {
  const s = meadow();
  line(s, T.ROAD, 14, 34, 22);
  // einzeln stehend, sonst bilden sie einen Windpark
  for (let x = 14; x < 34; x += 2) put(s, x, 21, T.WIND);
  assert.strictEqual(s.stats.powerSupply, 550);
  put(s, 15, 21, T.STORAGE);
  assert.strictEqual(s.stats.powerSupply, 700);
  put(s, 17, 21, T.STORAGE);
  assert.strictEqual(s.stats.powerSupply, 715, 'mehr als 30 % geht nicht');
});

test('Umweltprogramme wirken, kosten Geld und brauchen die passende Stadtstufe', () => {
  const s = meadow();
  line(s, T.ROAD, 14, 34, 22);
  bigPower(s);
  zones(s, T.RES, 4, 16, 33, [20, 21, 23]);
  Sim.recompute(s);
  const base = { demand: s.stats.powerDemand, ...s.stats.eco.sources, pollution: s.pollution[at(20, 20)] };
  s.sandbox = false;
  assert.strictEqual(Sim.setPolicy(s, 'emobil', true), false, 'noch gesperrt');
  s.sandbox = true;
  Sim.setPolicy(s, 'solar', true);
  assert.ok(s.stats.powerDemand < base.demand * 0.75);
  Sim.setPolicy(s, 'solar', false);
  Sim.setPolicy(s, 'heat', true);
  assert.ok(s.stats.powerDemand > base.demand * 1.1);
  const dirtyHeat = s.stats.eco.sources.heating;
  assert.ok(dirtyHeat < base.heating * 0.6);
  Sim.setPolicy(s, 'emobil', true);
  const dirtyTraffic = s.stats.eco.sources.traffic;
  assert.ok(dirtyTraffic < base.traffic * 0.65);
  // Mit Ökostrom bringen Wärmepumpen und E-Autos noch viel mehr
  const gas = s.type.indexOf(Sim.T.GAS);
  put(s, gas % N, (gas / N) | 0, Sim.BULLDOZE);
  for (const y of [18, 25, 27]) {
    line(s, T.ROAD, 13, 34, y);
    for (let x = 14; x <= 33; x++) put(s, x, y === 18 ? 17 : y + 1, T.WIND);
  }
  line(s, T.ROAD, 13, 13, 19);
  line(s, T.ROAD, 13, 13, 24);
  line(s, T.ROAD, 13, 13, 26);
  assert.strictEqual(s.stats.renewable, 1);
  assert.ok(s.stats.eco.sources.heating < dirtyHeat * 0.4, `Heizen ${s.stats.eco.sources.heating} statt ${dirtyHeat}`);
  assert.ok(s.stats.eco.sources.traffic < dirtyTraffic * 0.45);
  Sim.setPolicy(s, 'green', true);
  assert.ok(s.pollution[at(20, 20)] <= base.pollution);
  assert.ok(Sim.computeBudget(s).programs > 50);
  assert.strictEqual(Sim.setPolicy(s, 'gibtsnicht', true), false);
});

test('Wachsende Städte brauchen Kläranlage und Recycling', () => {
  const s = meadow();
  line(s, T.ROAD, 14, 34, 22);
  bigPower(s);
  zones(s, T.RES, 5, 16, 33, [20, 21, 23, 24]);
  s.tax = 0; // hält die Zufriedenheit der engen Testsiedlung im messbaren Bereich
  Sim.recompute(s);
  assert.ok(s.stats.pop > 3000, `Einwohner ${s.stats.pop}`);
  assert.ok(s.stats.wasteProblem > 0.9 && s.stats.waterProblem > 0.9);
  const before = { happy: s.stats.happiness, score: s.stats.eco.score };
  assert.strictEqual(Sim.computeBudget(s).fees, 0);
  line(s, T.ROAD, 13, 13, 19);
  line(s, T.ROAD, 13, 13, 20);
  line(s, T.ROAD, 13, 13, 21);
  line(s, T.ROAD, 14, 34, 19);
  for (const [x, type] of [[18, T.SEWAGE], [24, T.RECYCLING], [28, T.RECYCLING]]) {
    assert.ok(put(s, x, 17, type).built);
  }
  s.work.fill(0);
  Sim.recompute(s);
  assert.strictEqual(s.stats.waterProblem, 0, `Abwasser ${s.stats.sewageCover}`);
  assert.strictEqual(s.stats.wasteProblem, 0, `Müll ${s.stats.recycleShare}`);
  assert.ok(s.stats.happiness > before.happy + 8, `${before.happy} -> ${s.stats.happiness}`);
  // Die Gebühren tragen den Unterhalt: Wer vorsorgt, steht auch in der Kasse besser da
  const upkeep = Sim.BUILDINGS[T.SEWAGE].upkeep + 2 * Sim.BUILDINGS[T.RECYCLING].upkeep;
  assert.ok(Sim.computeBudget(s).fees > upkeep * 1.5, `Gebühren ${Sim.computeBudget(s).fees}, Unterhalt ${upkeep}`);
  assert.ok(s.stats.eco.score > before.score + 15);
});

test('Aufforsten pflanzt Wald, der CO₂ bindet', () => {
  const s = meadow();
  const sink = s.stats.eco.sinks.forest;
  const money = s.money;
  assert.strictEqual(Sim.build(s, [[20, 20], [21, 20]], T.PLANT).built, 2);
  assert.strictEqual(money - s.money, 50);
  assert.strictEqual(s.terrain[at(20, 20)], 2);
  assert.strictEqual(s.type[at(20, 20)], T.NONE);
  assert.ok(s.stats.eco.sinks.forest > sink);
  assert.match(Sim.canBuild(s, 20, 20, T.PLANT).reason, /Wald/);
  s.terrain[at(25, 25)] = 1;
  assert.match(Sim.canBuild(s, 25, 25, T.PLANT).reason, /Wasser/);
});

test('Offshore-Windpark steht nur im Wasser und braucht Anschluss ans Netz', () => {
  const s = meadow();
  for (let y = 24; y < 40; y++) for (let x = 14; x < 34; x++) s.terrain[at(x, y)] = 1;
  assert.match(Sim.canBuild(s, 20, 20, T.OFFSHORE).reason, /Wasser/);
  line(s, T.ROAD, 14, 30, 23);
  zones(s, T.RES, 2, 14, 20, [22]);
  assert.ok(put(s, 18, 24, T.OFFSHORE).built);
  s.work.fill(0);
  Sim.recompute(s);
  assert.ok(s.powered[at(16, 22)], 'direkt an der Küste liefert er Strom');
  put(s, 28, 32, T.OFFSHORE);
  assert.strictEqual(s.stats.idlePlants, 1, 'weit draußen ohne Anschluss');
});

test('Umweltziele werden genau einmal belohnt', () => {
  const s = subwayTown();
  bigPower(s);
  s.sandbox = false;
  s.milestone = 6;
  zones(s, T.RES, 3, 16, 32, [23]);
  zones(s, T.IND, 3, 33, 33, [23]);
  for (const x of [17, 23, 29]) assert.ok(put(s, x, 21, T.SUBSTATION).built);
  for (let x = 18; x <= 28; x++) if (!s.tube[at(x, 21)]) put(s, x, 21, T.TUBE);
  const money = s.money;
  const first = Sim.tick(s).filter((e) => e.kind === 'goal').map((e) => e.goal);
  assert.ok(first.includes('subway'), first.join());
  assert.ok(Sim.goalReached(s, 'subway'));
  assert.ok(s.money > money + 2500);
  const again = Sim.tick(s).filter((e) => e.kind === 'goal' && e.goal === 'subway');
  assert.deepStrictEqual(again, []);
});

test('„Saubere Luft“ gibt es nicht, solange Kohle läuft', () => {
  const s = meadow();
  line(s, T.ROAD, 14, 34, 22);
  put(s, 14, 21, T.COAL);
  zones(s, T.RES, 3, 26, 33, [20, 21, 23, 24]);
  Sim.recompute(s);
  assert.ok(s.stats.pop >= 500 && s.stats.avgPollution <= 0.05, `${s.stats.pop} Einw., Dreck ${s.stats.avgPollution}`);
  const air = (events) => events.some((e) => e.goal === 'air');
  assert.strictEqual(air(Sim.tick(s)), false, 'das Kohlekraftwerk läuft noch');
  for (let x = 15; x <= 25; x++) put(s, x, 21, T.WIND);
  assert.strictEqual(s.load[at(14, 21)], 0);
  assert.strictEqual(air(Sim.tick(s)), true);
});

/* ---------- Spielstände ---------- */
test('Spielstand der zweiten Version wird übernommen, mit Schonfrist', () => {
  const v2 = fs.readFileSync(path.join(__dirname, 'fixtures', 'stadt-v2.json'), 'utf8');
  const old = JSON.parse(v2);
  const s = Sim.deserialize(v2);
  assert.strictEqual(JSON.parse(Sim.serialize(s)).type, old.type);
  assert.strictEqual(s.money, old.money);
  assert.strictEqual(s.grace, Sim.GRACE_MONTHS);
  assert.ok(s.stats.wasteNeed > 0.5, 'der Mangel wird angezeigt');
  assert.strictEqual(s.stats.wasteProblem, 0, 'wirkt aber noch nicht');
  const pop = s.stats.pop;
  s.disasters = false;
  for (let k = 0; k < 12; k++) Sim.tick(s);
  assert.ok(s.stats.pop > pop * 0.9);
  for (let k = 0; k < 30; k++) Sim.tick(s);
  assert.strictEqual(s.grace, 0);
  assert.ok(s.stats.wasteProblem > 0.5);
});

test('Tunnel, Programme und Ziele bleiben beim Speichern erhalten; Unsinn wird abgelehnt', () => {
  const s = subwayTown();
  put(s, 18, 21, T.SUBSTATION);
  put(s, 30, 30, T.TUBE);
  Sim.setPolicy(s, 'solar', true);
  Sim.setPolicy(s, 'rules', true);
  s.goals = 5;
  const text = Sim.serialize(s);
  const copy = Sim.deserialize(text);
  assert.strictEqual(Sim.serialize(copy), text);
  assert.strictEqual(copy.tube[at(30, 30)], 1);
  assert.ok(Sim.hasPolicy(copy, 'solar') && Sim.hasPolicy(copy, 'rules') && !Sim.hasPolicy(copy, 'heat'));
  const data = JSON.parse(text);
  for (const [key, bad] of [['policies', 64], ['goals', -1], ['goals', 1.5], ['grace', 99], ['tube', '2,0*3135']]) {
    assert.throws(() => Sim.deserialize(JSON.stringify({ ...data, [key]: bad })), /beschädigt/, `${key}=${bad}`);
  }
  // Werkzeuge dürfen nie als Gebäude auf der Karte stehen, Stationen nie ohne Tunnel
  for (const type of [T.TUBE, T.PLANT]) {
    const broken = Sim.deserialize(text);
    broken.type[at(40, 40)] = type;
    assert.throws(() => Sim.deserialize(Sim.serialize(broken)), /beschädigt/);
  }
  const headless = Sim.deserialize(text);
  headless.tube[at(18, 21)] = 0;
  assert.throws(() => Sim.deserialize(Sim.serialize(headless)), /beschädigt/);
});

/* ---------- Großanlagen, Fernanschlüsse und Handel ---------- */
const sideOf = (s, id) => s.partners.find((p) => p.id === id).side;
// Gerade Strecke vom Rand der Teststadt bis zum Kartenrand in der gewünschten Himmelsrichtung
function toEdge(s, tool, side, x, y) {
  const [dx, dy] = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }[side];
  for (; x >= 0 && y >= 0 && x < N && y < N; x += dx, y += dy) {
    const i = at(x, y);
    if (s.terrain[i] !== 1) s.terrain[i] = 0;
    if (!Sim.isRoad(s.type[i]) && !Sim.isRail(s.type[i])) {
      if (s.type[i] !== T.NONE) put(s, x, y, Sim.BULLDOZE);
      put(s, x, y, tool);
    }
  }
}
// Straße von der Stadt zur Nachbarstadt: Norden/Süden bei x = 24, sonst am Ende der Hauptstraße
const roadTo = (s, partner) => {
  const side = sideOf(s, partner);
  const [x, y] = { north: [24, 28], south: [24, 28], east: [40, 28], west: [13, 28] }[side];
  toEdge(s, T.ROAD, side, x, y);
  return side;
};
// Eine kleine Stadt mit Strom in der Mitte der Wiese
function tradeTown(zone = T.IND, level = 3) {
  const s = meadow();
  line(s, T.ROAD, 13, 40, 28);
  bigPower(s);
  for (let y = 23; y <= 28; y++) put(s, 13, y, T.ROAD);
  zones(s, zone, level, 16, 22, [26, 27, 29]);
  zones(s, zone, level, 26, 38, [26, 27, 29]);
  Sim.recompute(s);
  return s;
}
// Bahnstrecke unterhalb der Stadt bis zum Kartenrand der gewünschten Richtung
function railTo(s, partner) {
  const side = sideOf(s, partner);
  line(s, T.RAIL, 18, 30, 33);
  const [x, y] = { north: [30, 33], south: [30, 33], east: [30, 33], west: [18, 33] }[side];
  if (side === 'north') { line(s, T.RAIL, 30, 42, 33); toEdge(s, T.RAIL, side, 42, 32); } else toEdge(s, T.RAIL, side, x, y);
  return side;
}

test('Nachbarstädte hängen nur vom Startwert der Karte ab', () => {
  const names = (seed) => Sim.create(seed).partners.map((p) => `${p.side}:${p.id}:${p.name}`);
  assert.deepStrictEqual(names(5), names(5));
  assert.deepStrictEqual(Sim.create(5).partners.map((p) => p.id).sort(), ['coast', 'industry', 'metro', 'resort']);
  assert.ok(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => names(seed).join())).size > 4, 'Karten unterscheiden sich');
});

test('Anschluss braucht eine Straße bis zum Rand, an der die Stadt hängt', () => {
  const lonely = meadow();
  const side = sideOf(lonely, 'metro');
  toEdge(lonely, T.ROAD, side, 24, 24);
  assert.strictEqual(Sim.linkStrength(lonely, 'metro'), 0, 'eine einsame Straße genügt nicht');
  assert.strictEqual(lonely.links.sides[side].roadStub, true);
  const s = tradeTown();
  assert.strictEqual(Sim.linkStrength(s, 'metro'), 0);
  roadTo(s, 'metro');
  assert.strictEqual(Sim.linkStrength(s, 'metro'), Sim.Region.ROAD_STRENGTH);
});

test('Die Bahn zählt erst über einen Bahnhof mit Strom, dann zählt sie mehr als die Straße', () => {
  const s = tradeTown();
  const side = railTo(s, 'metro');
  assert.strictEqual(Sim.linkStrength(s, 'metro'), 0);
  assert.strictEqual(s.links.sides[side].railStub, true, 'Gleis ohne Bahnhof');
  put(s, 20, 31, T.STATION);
  s.work.fill(0);
  Sim.recompute(s);
  assert.ok(s.active[at(20, 31)], 'Bahnhof fährt');
  assert.strictEqual(Sim.linkStrength(s, 'metro'), 1);
  assert.ok(s.railRiders[at(20, 31)] > 0, 'der Bahnhof hat Fahrgäste');
});

test('Aneinandergebaute Bahnhöfe werden zum Hauptbahnhof', () => {
  const s = tradeTown(T.RES);
  const side = railTo(s, 'metro');
  assert.strictEqual(put(s, 20, 31, T.STATION).formed, '');
  const preview = Sim.sitePreview(s, 22, 31, T.STATION);
  assert.strictEqual(preview.name, 'Hauptbahnhof');
  assert.strictEqual(preview.upgrade, true);
  assert.strictEqual(preview.track, true);
  assert.ok(preview.sides.includes(side));
  const single = s.stats.boostCom;
  assert.strictEqual(put(s, 22, 31, T.STATION).formed, 'Hauptbahnhof');
  assert.strictEqual(s.tier[at(20, 31)], 1);
  assert.strictEqual(s.tier[at(23, 32)], 1);
  assert.ok(s.stats.boostCom > single * 2, 'mehr als zwei einzelne Bahnhöfe');
  assert.strictEqual(Sim.linkStrength(s, 'metro'), 1.5);
  assert.ok(Math.abs(Sim.upkeepOf(s, at(20, 31)) - 45 * 0.9) < 1e-9);
  // Ein dritter Bahnhof macht daraus einen Fernbahnknoten, Abriss nimmt die Stufe wieder
  assert.strictEqual(put(s, 24, 31, T.STATION).formed, 'Fernbahnknoten');
  put(s, 24, 31, Sim.BULLDOZE);
  put(s, 22, 31, Sim.BULLDOZE);
  assert.strictEqual(s.tier[at(20, 31)], 0);
  assert.strictEqual(Sim.upkeepOf(s, at(20, 31)), 45);
});

test('Die Standortprüfung nennt Gleisanschluss oder den nächsten Kartenrand', () => {
  const s = meadow();
  const preview = Sim.sitePreview(s, 12, 30, T.STATION);
  assert.strictEqual(preview.track, false);
  assert.deepStrictEqual(preview.nearest, { side: 'west', distance: 12 });
  assert.strictEqual(Sim.sitePreview(s, 20, 20, T.PARK), null);
});

test('Nur was sich berührt, wird zusammen; vier Windräder sind ein Windpark', () => {
  const s = meadow();
  put(s, 20, 20, T.STATION);
  put(s, 24, 20, T.STATION);
  assert.strictEqual(s.groups.size, 2);
  line(s, T.ROAD, 14, 34, 30);
  for (let x = 14; x < 17; x++) put(s, x, 29, T.WIND);
  assert.strictEqual(s.stats.powerSupply, 165);
  assert.strictEqual(put(s, 17, 29, T.WIND).formed, 'Windpark');
  assert.strictEqual(s.stats.powerSupply, 242);
});

test('Zwei Flughäfen werden international und öffnen den Flugverkehr', () => {
  const s = tradeTown(T.RES, 4);
  put(s, 18, 35, T.AIRPORT);
  line(s, T.ROAD, 13, 40, 32);
  for (let y = 28; y <= 32; y++) put(s, 13, y, T.ROAD);
  s.work.fill(0);
  Sim.recompute(s);
  const first = Sim.anchorOf(s, at(18, 35));
  assert.ok(s.active[first], 'Flughafen hat Strom');
  assert.strictEqual(Sim.linkStrength(s, 'air'), 0, 'ein Regionalflughafen genügt nicht');
  const one = Sim.ticketsOf(s, first);
  assert.strictEqual(put(s, 22, 35, T.AIRPORT).formed, 'Internationaler Flughafen');
  s.work.fill(0);
  Sim.recompute(s);
  assert.strictEqual(Sim.linkStrength(s, 'air'), 1);
  assert.ok(Sim.ticketsOf(s, first) > one * 1.2);
  assert.ok(s.flow[first] > 0, 'Passagiere');
});

test('Seehandel braucht einen Hafen mit Wasserweg bis zum Kartenrand', () => {
  const s = tradeTown();
  for (let y = 30; y <= 45; y++) for (let x = 10; x <= 45; x++) s.terrain[at(x, y)] = 0;
  for (let x = 20; x <= 26; x++) s.terrain[at(x, 33)] = 1;
  assert.ok(put(s, 22, 31, T.HARBOR).built);
  assert.strictEqual(Sim.linkStrength(s, 'sea', false), 0, 'nur ein Teich');
  for (let y = 33; y < N; y++) s.terrain[at(26, y)] = 1;
  Sim.recompute(s);
  assert.strictEqual(Sim.linkStrength(s, 'sea', false), 1);
});

test('Warenexport bringt Geld und Nachfrage, aber nie mehr, als die Industrie herstellt', () => {
  const s = tradeTown();
  const before = { demand: s.stats.boostInd, income: Sim.computeBudget(s).income };
  assert.strictEqual(Sim.setDeal(s, 'goodsMetro', true), true);
  assert.strictEqual(s.stats.deals.goodsMetro, undefined, 'ohne Anschluss ruht der Vertrag');
  roadTo(s, 'metro');
  const deal = s.stats.deals.goodsMetro;
  assert.strictEqual(deal.units, Math.min(Math.round(600 * 0.4), s.stats.indJobs));
  assert.ok(Math.abs(deal.money - deal.units * 0.12) < 1e-9);
  assert.strictEqual(Sim.computeBudget(s).trade, Math.round(deal.money));
  assert.ok(Sim.computeBudget(s).income > before.income);
  assert.ok(s.stats.boostInd > before.demand);
  Sim.setDeal(s, 'goodsMetro', false);
  assert.strictEqual(Sim.computeBudget(s).trade, 0);
});

test('Zugekaufter Strom versorgt die Stadt, kostet nach Verbrauch und kommt nach eigenem Ökostrom', () => {
  const s = meadow();
  line(s, T.ROAD, 13, 40, 28);
  zones(s, T.RES, 2, 18, 22, [26, 27, 29]);
  Sim.recompute(s);
  roadTo(s, 'coast');
  assert.ok(s.stats.dark > 0);
  Sim.setDeal(s, 'greenIn', true);
  assert.strictEqual(s.stats.dark, 0, 'der Strom kommt über die Fernstraße');
  const full = s.stats.deals.greenIn;
  assert.ok(Math.abs(full.units - s.stats.powerDemand) <= 1, `${full.units} / ${s.stats.powerDemand}`);
  assert.ok(full.money < 0);
  assert.strictEqual(Sim.computeBudget(s).imports, Math.round(-full.money));
  assert.strictEqual(s.stats.renewable, 1);
  for (let x = 28; x < 32; x++) put(s, x, 27, T.WIND);
  assert.ok(s.stats.deals.greenIn.units < full.units, 'eigene Windräder zuerst');
});

test('Gekaufter Kohlestrom zählt in der CO₂-Bilanz', () => {
  const s = tradeTown(T.RES, 2);
  put(s, 11, 21, Sim.BULLDOZE);
  roadTo(s, 'industry');
  Sim.setDeal(s, 'coalIn', true);
  assert.ok(s.stats.coalUsed > 0);
  assert.ok(s.stats.eco.sources.power > 0);
  assert.ok(s.stats.renewable < 0.1);
});

test('Verkauft wird nur übriger Ökostrom, und nur dafür zu bauen lohnt sich nicht', () => {
  const s = tradeTown(T.RES, 1);
  roadTo(s, 'industry');
  Sim.setDeal(s, 'greenOut', true);
  assert.strictEqual(s.stats.deals.greenOut, undefined, 'Gasstrom ist nicht grün');
  for (let x = 28; x < 40; x += 2) put(s, x, 30, T.WIND);
  const deal = s.stats.deals.greenOut;
  assert.ok(deal && deal.units > 0);
  const best = Math.max(...Sim.Region.OFFERS.filter((o) => o.kind === 'powerOut').map((o) => o.price));
  // günstigster Unterhalt je Stromeinheit, auch als Großanlage und mit Batteriespeichern
  const cost = (type, gain) => {
    const b = Sim.BUILDINGS[type], storage = Sim.BUILDINGS[T.STORAGE];
    const plain = b.upkeep / (b.power * gain);
    if (!b.volatile) return plain;
    const stored = b.power * gain * 0.3;
    return Math.min(plain, (b.upkeep + (storage.upkeep * stored) / storage.storage) / (b.power * gain + stored));
  };
  for (const [type, gain] of [[T.WIND, 1.1], [T.SOLAR, 1.15], [T.OFFSHORE, 1], [T.HYDRO, 1], [T.GEOTHERMAL, 1]]) {
    assert.ok(best < cost(type, gain), `${Sim.BUILDINGS[type].name}: ${cost(type, gain).toFixed(3)} € je Einheit`);
  }
});

test('Müll lässt sich abgeben, fremder Müll nur mit freien Anlagen annehmen', () => {
  const s = tradeTown(T.RES, 4);
  assert.ok(s.stats.wasteNeed > 0);
  roadTo(s, 'industry');
  const need = s.stats.wasteNeed;
  Sim.setDeal(s, 'wasteOut', true);
  assert.ok(s.stats.wasteNeed < need);
  assert.ok(s.stats.deals.wasteOut.money < 0);
  roadTo(s, 'metro');
  Sim.setDeal(s, 'wasteIn', true);
  assert.strictEqual(s.stats.deals.wasteIn.units, 0, 'ohne freie Anlage nimmt niemand Müll an');
});

test('Gäste kommen nur zu Sehenswürdigkeiten', () => {
  const s = tradeTown(T.RES, 3);
  roadTo(s, 'resort');
  Sim.setDeal(s, 'visitors', true);
  assert.strictEqual(s.stats.deals.visitors.units, 0);
  assert.ok(put(s, 30, 31, T.CINEMA).built);
  line(s, T.ROAD, 28, 32, 32);
  for (let y = 29; y <= 31; y++) put(s, 28, y, T.ROAD);
  s.work.fill(0);
  Sim.recompute(s);
  assert.ok(s.stats.deals.visitors.units > 0);
});

test('Verträge gibt es erst ab dem Dorf', () => {
  const s = tradeTown();
  s.sandbox = false;
  s.milestone = 0;
  assert.strictEqual(Sim.setDeal(s, 'goodsMetro', true), false);
  s.milestone = 1;
  assert.strictEqual(Sim.setDeal(s, 'goodsMetro', true), true);
});

test('Gebäude führen einen Verlauf über höchstens 24 Monate', () => {
  const s = tradeTown(T.RES, 3);
  s.month = 40;
  assert.ok(put(s, 24, 27, T.SCHOOL).built);
  const school = at(24, 27);
  assert.strictEqual(s.log.get(school).built, 40);
  for (let k = 0; k < 30; k++) Sim.tick(s);
  const entry = s.log.get(school);
  assert.strictEqual(entry.values.length, 24);
  assert.ok(entry.values[23] > 0, 'Einwohner in Reichweite');
  assert.deepStrictEqual(Sim.deserialize(Sim.serialize(s)).log.get(school), entry);
  put(s, 24, 27, Sim.BULLDOZE);
  assert.strictEqual(s.log.has(school), false);
});

test('Spielstand der dritten Version wird übernommen, ohne neue Schonfrist', () => {
  const text = fs.readFileSync(path.join(__dirname, 'fixtures', 'stadt-v3.json'), 'utf8');
  const old = JSON.parse(text);
  const s = Sim.deserialize(text);
  for (const key of ['money', 'grace', 'policies', 'goals', 'month']) assert.strictEqual(s[key], old[key], key);
  assert.strictEqual(s.trade, 0);
  const pop = s.stats.pop;
  assert.ok(pop > 5000, `Einwohner ${pop}`);
  for (let k = 0; k < 24; k++) Sim.tick(s);
  assert.ok(s.stats.pop > pop * 0.97, `${pop} -> ${s.stats.pop}`);
  assert.ok(s.money > old.money * 0.9);
});

test('Verträge bleiben gespeichert; kaputte Angaben werden abgelehnt', () => {
  const s = tradeTown();
  Sim.setDeal(s, 'goodsMetro', true);
  Sim.setDeal(s, 'cruise', true);
  const text = Sim.serialize(s);
  assert.strictEqual(Sim.deserialize(text).trade, s.trade);
  assert.strictEqual(Sim.serialize(Sim.deserialize(text)), text);
  for (const change of [{ trade: -1 }, { trade: 1 << 13 }, { log: 'x' }, { log: [[1.5, 0]] }, { log: [[-3, 0]] },
    { log: [[5, 0, ...new Array(40).fill(1)]] }, { log: new Array(500).fill([1, 0]) }]) {
    assert.throws(() => Sim.deserialize(JSON.stringify({ ...JSON.parse(text), ...change })), /beschädigt/,
      JSON.stringify(change).slice(0, 60));
  }
});

test('Die Zufriedenheit setzt sich genau aus den genannten Gründen zusammen', () => {
  const s = Sim.deserialize(fs.readFileSync(path.join(__dirname, 'fixtures', 'stadt-v3.json'), 'utf8'));
  const sum = s.stats.moods.reduce((a, m) => a + m.points, Sim.MOOD_BASE);
  assert.strictEqual(s.stats.happiness, Math.round(Math.max(0, Math.min(100, sum))));
});

test('Auch mit vollem Gebäudeverlauf passt der Spielstand in den Online-Speicher', () => {
  // Schlimmster Fall: größte und sehr bunte Karte, 400 Gebäude mit je 24 großen Werten
  const s = meadow();
  while (Sim.landOffer(s)) assert.ok(Sim.buyLand(s).ok);
  assert.strictEqual(s.size, Sim.MAX_SIZE);
  for (let i = 0; i < s.type.length; i++) {
    s.type[i] = i % 2 ? T.WIND : T.RES;
    s.level[i] = i % 2 ? 0 : 1 + (i % 5);
    s.style[i] = i % 2 ? 0 : i % 23;
    s.variant[i] = (i * 97) % 256;
    s.terrain[i] = i % 3 === 0 ? 2 : 0;
  }
  for (let a = 1; s.log.size < 400; a += 2) {
    s.log.set(a, { type: T.WIND, built: 12000, values: new Array(24).fill(99999) });
  }
  // Alle Gespräche, Berichte, Anweisungen und die Chronik der Nachbarstädte bis zum Anschlag
  const { LIMITS } = require('../public/personas.js');
  const long = (n) => '„Ä'.repeat(n / 2);
  const chat = () => Array.from({ length: LIMITS.chat }, () => [1, 99999, long(LIMITS.chatText)]);
  for (const person of s.people.list) {
    person.chat = chat();
    person.prefs.notes = new Array(LIMITS.notes).fill(long(LIMITS.noteText));
    person.prefs.nick = long(LIMITS.nick);
    person.seen = [6, 20, 999999, 'pollution'];
  }
  s.people.mayors = s.people.mayors.map(chat);
  s.people.feed = Array.from({ length: LIMITS.feed }, (_, k) => [k + 1, 99999, 9, 'arrival', long(LIMITS.feedText)]);
  s.ties.log = new Array(30).fill([99999, 3, long(160)]);
  const text = Sim.serialize(s);
  const limit = Number(/const MAX_SAVE = ([\d_]+)/.exec(
    fs.readFileSync(path.join(__dirname, '..', 'netlify', 'functions', 'city.mts'), 'utf8'))[1].replace(/_/g, ''));
  assert.ok(text.length < limit, `${text.length} Zeichen, erlaubt ${limit}`);
  assert.strictEqual(Sim.deserialize(text).log.size, 400);
});

test('In einer Großanlage steht das Haupthaus in der Mitte, die Flügel kennen ihre Nachbarn', () => {
  const s = meadow();
  put(s, 20, 20, T.STATION);
  const none = { tier: 0, lead: false, east: false, west: false, north: false, south: false };
  assert.deepStrictEqual(Sim.unitLook(s, at(20, 20)), none);
  put(s, 22, 20, T.STATION);
  put(s, 24, 20, T.STATION);
  assert.deepStrictEqual([20, 22, 24].map((x) => Sim.unitLook(s, at(x, 20))), [
    { tier: 2, lead: false, east: true, west: false, north: false, south: false },
    { tier: 2, lead: true, east: true, west: true, north: false, south: false },
    { tier: 2, lead: false, east: false, west: true, north: false, south: false }
  ]);
  // Übereinander gebaut; versetzt anstoßende Gebäude gehören dazu, bekommen aber keinen Übergang
  put(s, 30, 30, T.HOSPITAL);
  put(s, 30, 32, T.HOSPITAL);
  assert.strictEqual(Sim.unitLook(s, at(30, 30)).south, true);
  assert.strictEqual(Sim.unitLook(s, at(30, 32)).north, true);
  put(s, 14, 36, T.HOSPITAL);
  put(s, 16, 37, T.HOSPITAL);
  const shifted = Sim.unitLook(s, at(14, 36));
  assert.strictEqual(shifted.tier, 1);
  assert.strictEqual(shifted.east || shifted.south, false);
  // Genau ein Haupthaus je Anlage
  for (const group of s.groups.values()) {
    assert.strictEqual(group.members.filter((a) => Sim.unitLook(s, a).lead).length, group.tier ? 1 : 0);
  }
  // Nach dem Abriss sieht der Rest wieder wie ein einzelnes Gebäude aus
  put(s, 20, 20, Sim.BULLDOZE);
  put(s, 24, 20, Sim.BULLDOZE);
  assert.deepStrictEqual(Sim.unitLook(s, at(22, 20)), none);
});

/* ---------- Land dazukaufen ---------- */
const SAVED = ['terrain', 'type', 'level', 'burning', 'variant', 'part', 'style', 'work', 'tube'];
// Das Feld i der alten Karte liegt nach dem Kauf um LAND_STEP versetzt
const moved = (i, old) => {
  const m = Sim.LAND_STEP;
  return (((i / old) | 0) + m) * (old + 2 * m) + (i % old) + m;
};
const fixture = (version) => Sim.deserialize(fs.readFileSync(path.join(__dirname, 'fixtures', `stadt-v${version}.json`), 'utf8'));

test('Gekauftes Land: Die Karte wächst, die Stadt bleibt Feld für Feld erhalten', () => {
  const s = fixture(3);
  s.sandbox = true;
  s.money = 1e6;
  Sim.tick(s);
  const before = Object.fromEntries(SAVED.map((k) => [k, s[k].slice()]));
  const old = { pop: s.stats.pop, happy: s.stats.happiness, power: s.stats.powerDemand, log: [...s.log], money: s.money };
  const result = Sim.buyLand(s);
  assert.strictEqual(result.ok, true);
  assert.strictEqual(s.size, 68);
  assert.strictEqual(s.type.length, 68 * 68);
  assert.strictEqual(old.money - s.money, 30000);
  for (const key of SAVED) {
    for (let i = 0; i < 56 * 56; i++) assert.strictEqual(s[key][moved(i, 56)], before[key][i], `${key} ${i}`);
  }
  assert.strictEqual(s.stats.pop, old.pop);
  assert.strictEqual(s.stats.powerDemand, old.power);
  assert.ok(Math.abs(s.stats.happiness - old.happy) <= 3, `${old.happy} -> ${s.stats.happiness}`);
  assert.deepStrictEqual([...s.log], old.log.map(([a, entry]) => [moved(a, 56), entry]));
  for (let k = 0; k < 12; k++) Sim.tick(s);
  assert.ok(s.stats.pop >= old.pop * 0.97);
});

test('Jede Lage behält beim Landkauf ihre Nummer, und kein Feld teilt sie mit einem anderen', () => {
  const s = Sim.create(5);
  s.sandbox = true;
  s.money = 1e6;
  let places = Array.from({ length: s.type.length }, (_, i) => Sim.placeOf(s, i));
  assert.ok(places.every((place, i) => place === i), 'auf der ersten Karte ist es der Index');
  while (Sim.landOffer(s)) {
    const old = s.size;
    Sim.buyLand(s);
    places.forEach((place, i) => assert.strictEqual(Sim.placeOf(s, moved(i, old)), place));
    places = Array.from({ length: s.type.length }, (_, i) => Sim.placeOf(s, i));
    assert.strictEqual(new Set(places).size, places.length, `bei Größe ${s.size}`);
  }
});

test('Land gibt es zweimal, ab Stadt bzw. Großstadt, und nur gegen Geld', () => {
  const s = Sim.create(5);
  s.money = 1e6;
  assert.match(Sim.buyLand(s).reason, /„Stadt“/);
  s.milestone = 3;
  s.money = 100;
  assert.match(Sim.buyLand(s).reason, /Geld/);
  assert.strictEqual(s.size, 56);
  s.money = 1e6;
  assert.strictEqual(Sim.buyLand(s).ok, true);
  assert.match(Sim.buyLand(s).reason, /Großstadt/);
  s.milestone = 4;
  assert.strictEqual(Sim.buyLand(s).ok, true);
  assert.strictEqual(s.size, 80);
  assert.strictEqual(Sim.landOffer(s), null);
  assert.match(Sim.buyLand(s).reason, /nicht/);
});

test('Straßen und Gleise zu den Nachbarstädten bleiben beim Landkauf angeschlossen', () => {
  const s = tradeTown(T.IND);
  const bySide = {};
  for (const partner of ['metro', 'coast']) bySide[partner] = roadTo(s, partner);
  railTo(s, 'metro');
  put(s, 20, 31, T.STATION);
  s.work.fill(0);
  Sim.recompute(s);
  Sim.setDeal(s, 'goodsMetro', true);
  const before = s.partners.map((p) => Sim.linkStrength(s, p.id));
  assert.ok(before.filter((v) => v > 0).length >= 2, `Anschlüsse vorher: ${before}`);
  const goods = s.stats.deals.goodsMetro.units;
  while (Sim.landOffer(s)) {
    assert.ok(Sim.buyLand(s).ok);
    assert.deepStrictEqual(s.partners.map((p) => Sim.linkStrength(s, p.id)), before, `bei Größe ${s.size}`);
    assert.strictEqual(s.stats.deals.goodsMetro.units, goods);
  }
});

test('Eine Straße entlang des Randes wird nur an einer Stelle verlängert, eine Querstraße genau einmal', () => {
  const s = meadow();
  for (let y = 0; y < N; y++) { s.terrain[at(0, y)] = 0; put(s, 0, y, T.ROAD); }
  for (let x = 20; x < N; x++) { s.terrain[at(x, 30)] = 0; put(s, x, 30, T.AVENUE); }
  Sim.buyLand(s);
  const m = Sim.LAND_STEP, n = s.size;
  const column = (x) => Array.from({ length: n }, (_, y) => s.type[y * n + x]).filter((t) => Sim.isRoad(t)).length;
  const row = (y) => Array.from({ length: m }, (_, k) => s.type[y * n + n - 1 - k]).filter((t) => t === T.AVENUE).length;
  assert.strictEqual(column(m - 1), 1, 'eine Fortsetzung nach Westen');
  assert.strictEqual(column(0), 1, 'bis zum neuen Rand');
  assert.strictEqual(row(30 + m), m, 'die Allee läuft nach Osten weiter');
  assert.strictEqual(column(n - 1), 1);
});

test('Fluss und Seen am Rand laufen im neuen Land weiter, Häfen behalten den Seeweg', () => {
  for (const seed of [1, 2, 5, 23, 42, 77, 123, 555, 2024, 12345]) {
    const s = Sim.create(seed);
    s.sandbox = true;
    s.money = 1e6;
    const reachesEdge = (start) => {
      const seen = new Set([start]), queue = [start], n = s.size;
      for (let h = 0; h < queue.length; h++) {
        const i = queue[h], x = i % n, y = (i / n) | 0;
        if (x === 0 || y === 0 || x === n - 1 || y === n - 1) return true;
        for (const j of [x > 0 ? i - 1 : i, x < n - 1 ? i + 1 : i, y > 0 ? i - n : i, y < n - 1 ? i + n : i]) {
          if (!seen.has(j) && s.terrain[j] === 1) { seen.add(j); queue.push(j); }
        }
      }
      return false;
    };
    const open = [];
    for (let i = 0; i < 56 * 56; i++) if (s.terrain[i] === 1 && reachesEdge(i)) open.push(i);
    assert.ok(open.length > 100, 'ein Fluss');
    Sim.buyLand(s);
    for (const i of open) assert.ok(reachesEdge(moved(i, 56)), `Karte ${seed}, Feld ${i}`);
    // Das neue Land ist zum Bauen da
    let ring = 0, water = 0, woods = 0;
    for (let y = 0; y < s.size; y++) {
      for (let x = 0; x < s.size; x++) {
        if (x >= 6 && x < 62 && y >= 6 && y < 62) continue;
        ring++;
        if (s.terrain[y * s.size + x] === 1) water++;
        else if (s.terrain[y * s.size + x] === 2) woods++;
      }
    }
    assert.ok(water / ring < 0.3, `Karte ${seed}: ${Math.round((water / ring) * 100)} % Wasser`);
    assert.ok(woods / ring < 0.2, `Karte ${seed}: ${Math.round((woods / ring) * 100)} % Wald`);
  }
});

test('Vergrößerte Karten lassen sich speichern und laufen nach dem Laden genauso weiter', () => {
  const s = fixture(3);
  s.sandbox = true;
  s.money = 1e6;
  Sim.buyLand(s);
  const text = Sim.serialize(s);
  assert.strictEqual(JSON.parse(text).version, 6);
  const copy = Sim.deserialize(text);
  assert.strictEqual(copy.size, 68);
  assert.strictEqual(Sim.serialize(copy), text);
  for (let k = 0; k < 24; k++) { Sim.tick(s); Sim.tick(copy); }
  assert.strictEqual(Sim.serialize(copy), Sim.serialize(s));
  for (const change of [{ size: 56 }, { size: 70 }, { size: 92 }, { version: 4 }, { version: 7 }, { size: 4096 }]) {
    assert.throws(() => Sim.deserialize(JSON.stringify({ ...JSON.parse(text), ...change })), /Unbekannt|beschädigt/,
      JSON.stringify(change));
  }
});

/* ---------- Steuern und Förderungen ---------- */
const budgetOf = (s) => Sim.computeBudget(s);

test('Wohn-, Gewerbe- und Industriesteuer wirken einzeln auf Einnahmen und Nachfrage', () => {
  const s = fixture(3);
  const before = { ...budgetOf(s), res: s.stats.demandRes, com: s.stats.demandCom, ind: s.stats.demandInd, happy: s.stats.happiness };
  assert.ok(s.stats.comJobs > 0 && s.stats.indJobs > 0);
  assert.ok(Sim.setTax(s, 'ind', 14));
  assert.deepStrictEqual([s.tax, s.taxCom, s.taxInd], [9, 9, 14]);
  assert.ok(budgetOf(s).income > before.income);
  assert.ok(s.stats.demandInd < before.ind || before.ind === -1);
  assert.strictEqual(s.stats.demandRes, before.res);
  assert.strictEqual(s.stats.demandCom, before.com);
  assert.strictEqual(s.stats.happiness, before.happy, 'nur die Wohnsteuer drückt die Stimmung');
  Sim.setTax(s, 'all', 25);
  assert.deepStrictEqual([s.tax, s.taxCom, s.taxInd], [20, 20, 20]);
  assert.ok(s.stats.happiness < before.happy);
  assert.strictEqual(Sim.setTax(s, 'kirche', 5), false);
});

test('Förderungen kosten je Stufe Geld und wirken auf Nachfrage, Stimmung und Kriminalität', () => {
  const s = fixture(3);
  s.sandbox = true;
  Sim.recompute(s);
  const before = { upkeep: budgetOf(s).upkeep, res: s.stats.demandRes, happy: s.moodSum, crime: s.stats.avgCrime };
  const mood = () => s.stats.moods.reduce((sum, m) => sum + m.points, 0);
  const startMood = mood();
  assert.ok(Sim.setSubsidy(s, 'housing', 2));
  const one = budgetOf(s);
  assert.ok(one.subsidies > 0 && one.upkeep > before.upkeep);
  assert.ok(s.stats.demandRes > before.res || before.res === 1);
  Sim.setSubsidy(s, 'culture', 3);
  assert.ok(Math.abs(mood() - startMood - 6) < 1e-9);
  const crime = s.stats.avgCrime;
  Sim.setSubsidy(s, 'social', 3);
  assert.ok(crime === 0 || s.stats.avgCrime < crime);
  for (const id of ['housing', 'culture', 'social']) assert.ok(Sim.setSubsidy(s, id, 0));
  assert.strictEqual(budgetOf(s).subsidies, 0);
  assert.strictEqual(Sim.setSubsidy(s, 'culture', 4), false);
});

test('Förderungen gibt es erst ab dem Dorf, abschalten geht immer', () => {
  const s = Sim.create(5);
  assert.strictEqual(Sim.setSubsidy(s, 'culture', 1), false);
  s.subsidies[3] = 2;
  assert.ok(Sim.setSubsidy(s, 'culture', 0));
});

test('Der Etat eines Dienstes ändert Unterhalt und Reichweite', () => {
  const s = meadow();
  for (let x = 10; x <= 40; x++) put(s, x, 30, T.ROAD);
  put(s, 10, 28, T.GAS);
  put(s, 25, 28, T.SCHOOL);
  s.work.fill(0);
  Sim.recompute(s);
  const covered = () => s.school.reduce((sum, v) => sum + v, 0);
  const full = { area: covered(), upkeep: budgetOf(s).upkeep };
  assert.ok(full.area > 0);
  assert.ok(Sim.setService(s, 'school', 50));
  assert.ok(covered() < full.area && budgetOf(s).upkeep < full.upkeep);
  Sim.setService(s, 'school', 150);
  assert.ok(covered() > full.area && budgetOf(s).upkeep > full.upkeep);
  Sim.setService(s, 'school', 100);
  assert.deepStrictEqual({ area: covered(), upkeep: budgetOf(s).upkeep }, full);
  assert.strictEqual(Sim.setService(s, 'school', 60), false);
});

test('Steuern, Förderungen und Etats bleiben gespeichert; alte Stände übernehmen den einen Steuersatz', () => {
  const s = fixture(3);
  s.sandbox = true;
  Sim.setTax(s, 'res', 7);
  Sim.setTax(s, 'com', 11);
  Sim.setSubsidy(s, 'social', 2);
  Sim.setService(s, 'fire', 125);
  const copy = Sim.deserialize(Sim.serialize(s));
  assert.deepStrictEqual([copy.tax, copy.taxCom, copy.taxInd, copy.subsidies, copy.services],
    [7, 11, 9, [0, 0, 0, 0, 2], [100, 125, 100, 100]]);
  const old = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'stadt-v3.json'), 'utf8'));
  const loaded = Sim.deserialize(JSON.stringify({ ...old, tax: 13 }));
  assert.deepStrictEqual([loaded.tax, loaded.taxCom, loaded.taxInd], [13, 13, 13]);
  for (const bad of [{ com: 21, ind: 9, subsidies: [], services: [] }, { com: 9, ind: 9, subsidies: [4], services: [] },
    { com: 9, ind: 9, subsidies: [], services: [60] }, null]) {
    assert.throws(() => Sim.deserialize(JSON.stringify({ ...JSON.parse(Sim.serialize(s)), fiscal: bad })), /beschädigt/,
      JSON.stringify(bad));
  }
});

/* ---------- Nachbarschaft ---------- */
const { Relations } = Sim;

test('Vertrauen wächst durch Anschluss und Verträge und prägt jede Beziehung anders', () => {
  const s = tradeTown(T.IND);
  roadTo(s, 'metro');
  railTo(s, 'metro');
  put(s, 20, 31, T.STATION);
  s.work.fill(0);
  Sim.recompute(s);
  assert.ok(Sim.setDeal(s, 'goodsMetro', true));
  const start = Relations.tieOf(s, 'metro').trust;
  const other = Relations.tieOf(s, 'resort').trust;
  const news = [];
  for (let k = 0; k < 72; k++) news.push(...Sim.tick(s).filter((e) => e.kind === 'diplomacy'));
  const tie = Relations.tieOf(s, 'metro');
  assert.ok(tie.trust > start + 25, `Vertrauen ${tie.trust}`);
  assert.ok(Relations.tieOf(s, 'resort').trust <= other + 0.001, 'ohne Verbindung kein Zuwachs');
  assert.ok(news.some((e) => e.partner === 'metro' && e.type === 'level' && e.up));
  assert.match(Relations.character(s, 'metro').name, /Wirtschaft|Verkehr/);
  assert.ok(Relations.character(s, 'metro').change.length > 10);
  assert.match(Relations.character(s, 'resort').name, /ohne eigene Prägung/);
});

test('Die Nachbarschaft verbraucht keinen Spielzufall', () => {
  const a = tradeTown(T.IND), b = tradeTown(T.IND);
  b.ties.cities.forEach((t) => { t.trust = 80; });
  for (let k = 0; k < 40; k++) { Sim.tick(a); Sim.tick(b); }
  assert.strictEqual(a.rng, b.rng);
  assert.strictEqual(a.money, b.money);
});

test('Gemeinsame Vorhaben brauchen Vertrauen und Geld und wirken nur mit Verbindung', () => {
  const s = tradeTown(T.IND);
  roadTo(s, 'metro');
  Sim.setDeal(s, 'goodsMetro', true);
  s.money = 1e6;
  assert.match(Sim.startProject(s, 'resort', 'trails').reason, /Straße oder ein Gleis/);
  assert.match(Sim.startProject(s, 'metro', 'fair').reason, /Vertrauen 70/);
  Relations.tieOf(s, 'metro').trust = 95;
  const offer = Sim.Region.OFFERS.find((o) => o.id === 'goodsMetro');
  const price = Sim.priceOf(s, offer);
  s.money = 100;
  assert.match(Sim.startProject(s, 'metro', 'fair').reason, /Geld/);
  s.money = 1e6;
  assert.ok(Sim.startProject(s, 'metro', 'fair').ok);
  assert.strictEqual(s.money, 1e6 - 15000);
  assert.ok(Math.abs(Sim.priceOf(s, offer) - price * 1.2) < 1e-9);
  assert.match(Sim.startProject(s, 'metro', 'fair').reason, /Läuft schon/);
  assert.ok(Sim.startProject(s, 'metro', 'pass').ok);
  assert.strictEqual(s.stats.moods.find((m) => m.id === 'partners').points, 3);
  // Ohne Verbindung ruht die Wirkung
  for (let i = 0; i < s.type.length; i++) if (Sim.isRoad(s.type[i]) || Sim.isRail(s.type[i])) s.type[i] = T.NONE;
  Sim.recompute(s);
  assert.strictEqual(Sim.priceOf(s, offer), price);
  assert.strictEqual(s.stats.moods.find((m) => m.id === 'partners').points, 0);
});

test('Anliegen, Delegationen und gekündigte Verträge verändern das Vertrauen', () => {
  const s = tradeTown(T.IND);
  roadTo(s, 'metro');
  Sim.setDeal(s, 'goodsMetro', true);
  s.money = 1e6;
  const trust = () => Relations.tieOf(s, 'metro').trust;
  let waited = 0;
  while (!Relations.requestOf(s, 'metro') && waited++ < 200) { Relations.tieOf(s, 'metro').trust = 40; Sim.tick(s); }
  const request = Relations.requestOf(s, 'metro');
  assert.ok(request && request.cost > 0 && request.monthsLeft > 0, 'irgendwann kommt ein Anliegen');
  let before = trust(), money = s.money;
  assert.ok(Sim.answerRequest(s, 'metro', true).ok);
  assert.ok(trust() > before && s.money === money - request.cost);
  assert.strictEqual(Sim.answerRequest(s, 'metro', true).ok, false);
  before = trust();
  assert.ok(Sim.visit(s, 'metro').ok);
  assert.ok(trust() > before);
  assert.match(Sim.visit(s, 'metro').reason, /Monaten/);
  assert.match(Sim.visit(s, 'resort').reason, /Verbindung/);
  for (let k = 0; k < 8; k++) Sim.tick(s);
  before = trust();
  Sim.setDeal(s, 'goodsMetro', false);
  assert.ok(Math.abs(before - trust() - 8) < 0.001);
  assert.ok(Relations.logOf(s, 'metro').some((row) => /gekündigt/.test(row.text)));
});

test('Beziehungen bleiben gespeichert; kaputte Angaben werden abgelehnt', () => {
  const s = tradeTown(T.IND);
  roadTo(s, 'metro');
  Sim.setDeal(s, 'goodsMetro', true);
  s.money = 1e6;
  Relations.tieOf(s, 'metro').trust = 91;
  Sim.startProject(s, 'metro', 'pass');
  for (let k = 0; k < 30; k++) Sim.tick(s);
  const text = Sim.serialize(s);
  const copy = Sim.deserialize(text);
  assert.strictEqual(Sim.serialize(copy), text);
  for (let k = 0; k < 24; k++) { Sim.tick(s); Sim.tick(copy); }
  assert.strictEqual(Sim.serialize(copy), Sim.serialize(s));
  const data = JSON.parse(text);
  for (const bad of [null, { c: [], r: [], l: [] }, { ...data.ties, c: data.ties.c.map((row) => row.slice(1)) },
    { ...data.ties, c: data.ties.c.map((row) => [999999, ...row.slice(1)]) }, { ...data.ties, l: [[1, 9, 'x']] }]) {
    assert.throws(() => Sim.deserialize(JSON.stringify({ ...data, ties: bad })), /beschädigt/, JSON.stringify(bad).slice(0, 60));
  }
});

if (failed) process.exitCode = 1;
