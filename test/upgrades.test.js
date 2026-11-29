/* Prüft Ausbaustufen und Wirtschaftsbauten: Bedingungen, Wirkungen, Geld und Spielstände */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Sim = require('../public/sim.js');
const Report = require('../public/report.js');
const { T } = Sim;
const N = Sim.SIZE;

let failed = 0;
function test(title, fn) {
  try { fn(); console.log(`ok    ${title}`); }
  catch (e) { failed++; console.log(`FEHLT ${title}\n      ${e.stack.split('\n').slice(0, 4).join('\n      ')}`); }
}

const at = (x, y) => y * N + x;
function put(s, type, x, y) {
  const result = Sim.build(s, [[x, y]], type);
  assert.ok(result.built, `${Sim.BUILDINGS[type].name} bei ${x}/${y}: ${result.reason}`);
}
const months = (s, count) => { for (let k = 0; k < count; k++) Sim.tick(s); };
const ready = (s) => { s.work.fill(0); Sim.recompute(s); return s; };

// Leere Ebene mit Straßenkreuz bis zu allen vier Rändern und fünf Querstraßen
function plain() {
  const s = Sim.create(5);
  Object.assign(s, { sandbox: true, disasters: false, money: 1e8 });
  s.terrain.fill(0);
  Sim.recompute(s);
  for (let k = 0; k < N; k++) { Sim.build(s, [[28, k]], T.ROAD); Sim.build(s, [[k, 28]], T.ROAD); }
  for (const y of [8, 18, 38, 48]) for (let x = 2; x < 54; x++) Sim.build(s, [[x, y]], T.ROAD);
  return s;
}
// Eine Straße zählt erst als Anschluss, wenn bewohnte Häuser daran stehen
function villagers(s) {
  for (let x = 30; x < 36; x++) {
    Sim.build(s, [[x, 29]], T.RES);
    s.level[at(x, 29)] = 2;
  }
}
// Dazu reichlich sauberer Strom
function powered() {
  const s = plain();
  for (let k = 0; k < 8; k++) put(s, T.GEOTHERMAL, 2 + k * 3, 6);
  return s;
}

// Eine Stadt, in der sich jede Bedingung erfüllen lässt
function capital() {
  const s = powered();
  villagers(s);
  for (let x = 0; x <= 20; x++) Sim.build(s, [[x, 24]], T.RAIL);
  put(s, T.STATION, 14, 25);
  put(s, T.AIRPORT, 3, 15);
  put(s, T.AIRPORT, 7, 15);
  put(s, T.UNIVERSITY, 13, 16);
  put(s, T.UNIVERSITY, 16, 16);
  put(s, T.TECHPARK, 21, 16);
  put(s, T.FAIRGROUND, 33, 15);
  put(s, T.CONGRESS, 39, 16);
  for (const x of [42, 45, 48, 51]) put(s, T.HOTEL, x, 16);
  for (let x = 41; x < 55; x++) for (const y of [14, 15]) put(s, T.PARK, x, y);
  put(s, T.DATACENTER, 32, 6);
  put(s, T.CONCERTHALL, 35, 6);
  put(s, T.THEATER, 38, 6);
  put(s, T.MUSEUM, 41, 6);
  put(s, T.STADIUM, 45, 6);
  put(s, T.BUS, 45, 9);
  put(s, T.SCHOOL, 49, 7);
  put(s, T.FUTUREHUB, 45, 19);
  // Wald im Süden gleicht die Flughäfen aus, damit der Öko-Index hoch genug ist
  for (let y = 40; y < N; y++) {
    for (let x = 0; x < N; x++) if (s.type[at(x, y)] === T.NONE) s.terrain[at(x, y)] = Sim.TERRAIN.FOREST;
  }
  return ready(s);
}
const find = (s, type, nth = 0) => {
  const all = [];
  for (let a = 0; a < s.type.length; a++) if (s.type[a] === type && !s.part[a]) all.push(a);
  return all[nth];
};
function raise(s, a) {
  const result = Sim.upgrade(s, a);
  assert.ok(result.ok, `${Sim.nameOf(s, a)}: ${result.reason}`);
  ready(s);
}

test('Jede Ausbaustufe ist erreichbar, wenn die Stadt alles Nötige hat', () => {
  const s = capital();
  // Reihenfolge wie im Spiel: erst Betten, dann was sie braucht
  for (let n = 0; n < 4; n++) raise(s, find(s, T.HOTEL, n));
  for (const type of [T.DATACENTER, T.CONGRESS, T.FAIRGROUND, T.TECHPARK, T.CONCERTHALL, T.MUSEUM, T.STADIUM, T.SCHOOL,
    T.FUTUREHUB]) {
    const a = find(s, type);
    raise(s, a);
    raise(s, a);
    assert.strictEqual(s.stage[a], 2);
    assert.strictEqual(Sim.upgradeOf(s, a).next, null);
    assert.match(Sim.upgrade(s, a).reason, /nichts auszubauen/);
  }
  raise(s, find(s, T.HOTEL, 0));
  assert.deepStrictEqual(Object.keys(Sim.STAGES).map(Number).sort((a, b) => a - b),
    [T.SCHOOL, T.MUSEUM, T.STADIUM, T.FAIRGROUND, T.CONGRESS, T.HOTEL, T.TECHPARK, T.DATACENTER, T.CONCERTHALL,
      T.FUTUREHUB].sort((a, b) => a - b));
  // Auch alle Statistiken sind danach lesbar
  for (let a = 0; a < s.type.length; a++) {
    if (!Sim.STAGES[s.type[a]] || s.part[a]) continue;
    const text = JSON.stringify(Report.objectStats(s, a));
    assert.ok(!/undefined|NaN|\[object/.test(text), text.slice(0, 300));
  }
});

test('Ein Ausbau kostet Geld, ändert Werte und Namen und bleibt im Spielstand', () => {
  const s = ready(powered());
  s.sandbox = false;
  s.milestone = 3; // Stadt
  put(s, T.SCHOOL, 30, 7);
  const a = at(30, 7);
  const before = { money: s.money, upkeep: Sim.upkeepOf(s, a), covered: s.school.reduce((n, v) => n + v, 0) };
  const offer = Sim.upgradeOf(s, a);
  assert.strictEqual(offer.next.name, 'Gesamtschule');
  assert.ok(offer.ready && offer.affordable);
  assert.ok(Sim.upgrade(s, a).ok);
  assert.strictEqual(s.money, before.money - offer.cost);
  assert.ok(Sim.upkeepOf(s, a) > before.upkeep);
  assert.ok(s.school.reduce((n, v) => n + v, 0) > before.covered, 'Reichweite wächst');
  assert.strictEqual(Sim.nameOf(s, a), 'Gesamtschule');
  assert.strictEqual(Report.objectStats(s, a).title, 'Gesamtschule');
  const copy = Sim.deserialize(Sim.serialize(s));
  assert.strictEqual(copy.stage[a], 1);
  assert.strictEqual(Sim.serialize(copy), Sim.serialize(s));
});

test('Ohne Stadtstufe oder Geld wird nicht ausgebaut', () => {
  const s = ready(powered());
  s.sandbox = false;
  s.milestone = 3;
  put(s, T.SCHOOL, 30, 7);
  const a = at(30, 7);
  s.money = 100;
  assert.match(Sim.upgrade(s, a).reason, /Geld/);
  assert.strictEqual(s.money, 100);
  s.money = 1e6;
  s.milestone = 2;
  assert.match(Sim.upgrade(s, a).reason, /Stadtstufe „Stadt“/);
  assert.strictEqual(s.stage[a], 0);
  assert.strictEqual(Sim.upgradeOf(s, at(28, 7)), null, 'Straßen lassen sich nicht ausbauen');
});

test('Unfertige oder stromlose Gebäude und fehlende Voraussetzungen sperren den Ausbau', () => {
  const s = powered();
  put(s, T.MUSEUM, 41, 6);
  const a = at(41, 6);
  assert.match(Sim.upgrade(s, a).reason, /fertig und in Betrieb/);
  ready(s);
  raise(s, a);
  assert.match(Sim.upgrade(s, a).reason, /Fernanschluss/);
  const dark = plain();
  put(dark, T.HOTEL, 42, 16);
  ready(dark);
  assert.match(Sim.upgrade(dark, at(42, 16)).reason, /in Betrieb/);
});

test('Abriss setzt die Stufe zurück, ein Landkauf nimmt sie mit', () => {
  const s = ready(powered());
  put(s, T.HOTEL, 42, 16);
  ready(s);
  raise(s, at(42, 16));
  assert.ok(Sim.buyLand(s).ok);
  const moved = (y, x) => (y + 6) * s.size + x + 6;
  assert.strictEqual(s.stage[moved(16, 42)], 1);
  assert.strictEqual(Sim.deserialize(Sim.serialize(s)).stage[moved(17, 43)], 1);
  Sim.build(s, [[48, 22]], Sim.BULLDOZE);
  assert.ok(s.stage.every((v) => v === 0));
});

test('Format 7 nur, wenn die Stadt Neues nutzt; beschädigte Stufen werden abgelehnt', () => {
  const s = ready(powered());
  assert.strictEqual(JSON.parse(Sim.serialize(s)).version, 6);
  assert.strictEqual(JSON.parse(Sim.serialize(s)).stage, undefined);
  put(s, T.HOTEL, 42, 16);
  assert.strictEqual(JSON.parse(Sim.serialize(s)).version, 7);
  const reject = (change) => {
    const copy = Sim.deserialize(Sim.serialize(s));
    change(copy);
    assert.throws(() => Sim.deserialize(Sim.serialize(copy)), /beschädigt/);
  };
  reject((c) => { c.stage[at(28, 5)] = 1; });          // Straße mit Stufe
  reject((c) => { c.stage[at(42, 16)] = 1; });         // nur ein Teil des Hotels
  reject((c) => { for (const i of Sim.footprint(c, at(42, 16))) c.stage[i] = 3; });
  const old = { ...JSON.parse(Sim.serialize(s)), version: 6 };
  assert.throws(() => Sim.deserialize(JSON.stringify(old)), /beschädigt/, 'neue Gebäude gibt es erst ab Format 7');
});

test('Gespeichert und geladen geht es genau gleich weiter, auch mit Messen', () => {
  const s = capital();
  for (let n = 0; n < 4; n++) raise(s, find(s, T.HOTEL, n));
  raise(s, find(s, T.CONGRESS));
  s.sandbox = false;
  s.milestone = 6;
  for (let x = 10; x < 27; x++) for (const y of [29, 30, 37]) Sim.build(s, [[x, y]], x < 18 ? T.RES : T.IND);
  months(s, 6);
  const copy = Sim.deserialize(Sim.serialize(s));
  for (let k = 0; k < 30; k++) {
    Sim.tick(s);
    Sim.tick(copy);
  }
  assert.strictEqual(Sim.serialize(copy), Sim.serialize(s));
});

test('Die Messe braucht Hotelbetten und gewinnt durch Fernverkehr', () => {
  const s = powered();
  put(s, T.FAIRGROUND, 33, 15);
  ready(s);
  const a = find(s, T.FAIRGROUND);
  const alone = s.guests[a];
  assert.ok(alone > 1000);
  assert.ok(s.stats.business.bedShare < 0.01);
  const town = Sim.deserialize(Sim.serialize(s));
  villagers(town);
  Sim.build(town, [[20, 29]], T.IND);
  ready(town);
  assert.match(Sim.advice(town), /Hotelbetten/);
  for (const x of [42, 45]) put(s, T.HOTEL, x, 16);
  ready(s);
  const withBeds = s.guests[a];
  assert.ok(Math.abs(withBeds / alone - 2.5) < 0.05, `mit Betten das 2,5-Fache, nicht ${withBeds / alone}`);
  put(s, T.AIRPORT, 3, 15);
  put(s, T.AIRPORT, 7, 15);
  ready(s);
  assert.ok(s.guests[a] > withBeds * 1.3, 'Internationaler Flughafen bringt Gäste');
});

test('Einnahmen stehen als eigener Posten in der Abrechnung', () => {
  const s = capital();
  const budget = Sim.computeBudget(s);
  const sum = s.earned.reduce((n, v) => n + v, 0);
  assert.ok(sum > 500);
  assert.ok(Math.abs(budget.business - sum) <= 1);
  // Der Posten steckt in den Einnahmen: Ohne die Bauten fehlt genau er
  const closed = Sim.deserialize(Sim.serialize(s));
  for (let a = 0; a < closed.type.length; a++) if (Sim.BUILDINGS[closed.type[a]]?.cat === 'business') closed.burning[a] = 1;
  Sim.recompute(closed);
  assert.strictEqual(Sim.computeBudget(closed).business, 0);
  assert.ok(budget.income - Sim.computeBudget(closed).income >= budget.business - 2);
});

test('Gleiche Wirtschaftsbauten bringen jedes weitere Mal weniger', () => {
  const s = powered();
  put(s, T.DATACENTER, 32, 6);
  ready(s);
  const one = s.stats.business.total;
  put(s, T.DATACENTER, 35, 6);
  put(s, T.DATACENTER, 38, 6);
  ready(s);
  assert.strictEqual(Math.round(s.stats.business.total), Math.round(one * (1 + 1 / 1.5 + 1 / 2)));
});

test('Abwärme eines Rechenzentrums senkt den Heizausstoß, aber nur bis zu ihrer Leistung', () => {
  const s = powered();
  for (let x = 30; x < 52; x++) for (const y of [9, 10, 11]) { Sim.build(s, [[x, y]], T.RES); s.level[at(x, y)] = 5; }
  ready(s);
  const cold = s.stats.eco.sources.heating;
  put(s, T.DATACENTER, 40, 6);
  ready(s);
  const a = at(40, 6);
  assert.ok(s.warmed[a] > 1000 && s.warmed[a] <= 2500, `${s.warmed[a]} Menschen`);
  assert.ok(s.stats.eco.sources.heating < cold * 0.9);
});

test('Das KI-Rechenzentrum braucht Ökostrom', () => {
  const s = plain();
  for (const x of [3, 7, 11]) put(s, T.COAL, x, 7);
  put(s, T.DATACENTER, 32, 6);
  ready(s);
  raise(s, at(32, 6));
  assert.match(Sim.upgrade(s, at(32, 6)).reason, /Ökostrom/);
});

test('Ein Technologiepark braucht eine Universität in der Nähe und macht die Industrie sauberer', () => {
  const s = powered();
  assert.match(Sim.canBuild(s, 21, 16, T.TECHPARK).reason, /Universität/);
  put(s, T.UNIVERSITY, 13, 16);
  put(s, T.TECHPARK, 21, 16);
  ready(s);
  assert.strictEqual(s.stats.industryFactor, 0.9);
  assert.strictEqual(s.active[find(s, T.TECHPARK)], 1);
  Sim.build(s, [[13, 16]], Sim.BULLDOZE);
  ready(s);
  assert.strictEqual(s.stats.industryFactor, 1);
  assert.strictEqual(s.active[find(s, T.TECHPARK)], 0);
});

test('Ein stillstehender Technologiepark nimmt dem laufenden nichts weg', () => {
  const s = powered();
  const demand = () => ready(s).stats.baseInd;
  const none = demand();
  put(s, T.UNIVERSITY, 5, 16);
  put(s, T.TECHPARK, 12, 16);
  const alone = demand() - none;
  assert.ok(alone > 0);
  put(s, T.UNIVERSITY, 46, 16);
  put(s, T.TECHPARK, 39, 16);
  ready(s);
  const idle = find(s, T.TECHPARK, 1);
  // Der zweite ist höher ausgebaut und stünde damit an erster Stelle; dann fällt seine Universität weg
  for (const j of Sim.footprint(s, idle)) s.stage[j] = 1;
  Sim.build(s, [[46, 16]], Sim.BULLDOZE);
  assert.strictEqual(demand() - none, alone);
  assert.strictEqual(s.active[idle], 0);
});

test('Mit Kongresszentrum wächst das Vertrauen der Rathäuser schneller', () => {
  const run = (congress) => {
    const s = powered();
    villagers(s);
    for (const y of [27, 29]) for (let x = 20; x < 27; x++) put(s, T.PARK, x, y);
    if (congress) {
      put(s, T.CONGRESS, 39, 16);
      put(s, T.HOTEL, 42, 16);
    }
    ready(s);
    // Nur das erste Jahr: Später kommen Anliegen dazu, die ohne Antwort Vertrauen kosten
    months(s, 12);
    return s.ties.cities.reduce((sum, tie) => sum + tie.trust - 20, 0);
  };
  const without = run(false), withHall = run(true);
  assert.ok(without > 1, `Zuwachs ohne Kongresszentrum: ${without}`);
  assert.ok(Math.abs(withHall / without - 1.25) < 0.03, `Zuwachs ${without} ohne, ${withHall} mit`);
});

test('Einmal im Jahr wird die Messe gemeldet, ohne den Spielzufall zu verändern', () => {
  const s = powered();
  put(s, T.FAIRGROUND, 33, 15);
  ready(s);
  const names = new Set();
  let news = 0;
  for (let k = 0; k < 36; k++) {
    const events = Sim.tick(s);
    const announced = events.filter((e) => e.kind === 'fair').length;
    if (announced) assert.strictEqual(s.month % 3, 0, 'gemeldet wird, wenn die Messe beginnt');
    news += announced;
    names.add(s.stats.business.fair);
  }
  assert.strictEqual(news, 3);
  assert.ok(names.size >= 4, `Messen wechseln: ${[...names]}`);
  const rng = s.rng;
  Sim.recompute(s);
  assert.strictEqual(s.rng, rng);
});

test('Alte Städte ändern sich durch das Paket nicht', () => {
  for (const version of [1, 2, 3]) {
    const s = Sim.deserialize(fs.readFileSync(path.join(__dirname, 'fixtures', `stadt-v${version}.json`), 'utf8'));
    months(s, 12);
    assert.strictEqual(s.budget.business, 0);
    assert.strictEqual(JSON.parse(Sim.serialize(s)).version, 6);
  }
});

process.exitCode = failed ? 1 : 0;
