/* Prüft die Spiellogik: alte Spielstände, große Gebäude, Verkehr und Ausbaustufen */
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
  const buildable = Object.keys(Sim.BUILDINGS).map(Number).filter((t) => Sim.BUILDINGS[t].cat);
  for (const type of buildable) {
    const s = meadow();
    for (let y = 10; y < 46; y++) s.terrain[at(19 + Sim.sizeOf(type) + 1, y)] = 0;
    const b = Sim.BUILDINGS[type];
    if (b.needsWater) for (let y = 18; y < 26; y++) s.terrain[at(20 - ((Sim.sizeOf(type) - 1) >> 1) - 1, y)] = 1;
    if (b.needsRoad) put(s, 20, 21, T.ROAD);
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

if (failed) process.exitCode = 1;
