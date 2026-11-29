/* Prüft Gebäudestatistiken, Handelsübersicht und die Stimmen aus der Stadt */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Sim = require('../public/sim.js');
const Report = require('../public/report.js');
const { T } = Sim;

let failed = 0;
function test(title, fn) {
  try { fn(); console.log(`ok    ${title}`); }
  catch (e) { failed++; console.log(`FEHLT ${title}\n      ${e.stack.split('\n').slice(0, 4).join('\n      ')}`); }
}
const load = (version) => Sim.deserialize(fs.readFileSync(path.join(__dirname, 'fixtures', `stadt-v${version}.json`), 'utf8'));
// Keine halb ausgefüllten Texte
const clean = (value) => assert.ok(!/undefined|NaN|\[object|\{[a-z]+\}|null/.test(JSON.stringify(value).replace(/"[a-z]+":null/g, '')),
  JSON.stringify(value).slice(0, 400));

test('Jedes Gebäude hat eine lesbare Statistik, auch frisch gebaut und ohne Strom', () => {
  const buildable = Object.keys(Sim.BUILDINGS).map(Number)
    .filter((t) => Sim.BUILDINGS[t].cat && !Sim.BUILDINGS[t].toolOnly && !Sim.isZone(t) && !Sim.isRoad(t) && !Sim.isRail(t));
  for (const type of buildable) {
    const s = Sim.create(5);
    s.sandbox = true;
    s.money = 1e6;
    s.terrain.fill(0);
    const b = Sim.BUILDINGS[type];
    if (b.onWater) for (let y = 18; y < 26; y++) for (let x = 18; x < 26; x++) s.terrain[y * 56 + x] = 1;
    if (b.needsWater) for (let y = 18; y < 26; y++) s.terrain[y * 56 + 20 - ((Sim.sizeOf(type) - 1) >> 1) - 1] = 1;
    if (b.needsRoad) Sim.build(s, [[20, 20 - ((Sim.sizeOf(type) - 1) >> 1) + Sim.sizeOf(type)]], T.ROAD);
    if (b.near) Sim.build(s, [[30, 20]], b.near[0]);
    assert.ok(Sim.build(s, [[20, 20]], type).built, b.name);
    const a = Sim.anchorOf(s, 20 * 56 + 20);
    for (let k = 0; k < 3; k++) {
      const stats = Report.objectStats(s, a);
      assert.ok(stats.rows.length >= 1, b.name);
      clean(stats);
      Sim.tick(s);
    }
    if (Sim.metricKind(type)) assert.ok(Report.objectStats(s, a).series.values.length === 3, `${b.name}: Verlauf`);
  }
});

test('Die Objektliste fasst alle Gebäude einer Art zusammen', () => {
  const s = load(3);
  const groups = Report.cityObjects(s);
  clean(groups);
  const wind = groups.find((g) => g.type === T.WIND);
  assert.strictEqual(wind.items.length, s.type.filter((t) => t === T.WIND).length);
  assert.match(wind.summary, /im Schnitt \d+ %/);
  const total = groups.reduce((sum, g) => sum + g.items.length, 0);
  let expected = 0;
  s.type.forEach((t, i) => { if (!s.part[i] && Sim.metricKind(t)) expected++; });
  assert.strictEqual(total, expected);
});

test('Die Handelsübersicht nennt alle sechs Partner mit Verbindung und Angeboten', () => {
  const s = load(3);
  const overview = Report.tradeOverview(s);
  clean(overview);
  assert.strictEqual(overview.length, 6);
  assert.strictEqual(overview.reduce((sum, p) => sum + p.offers.length, 0), Sim.Region.OFFERS.length);
  for (const partner of overview) {
    assert.ok(partner.status.length, partner.name);
    for (const offer of partner.offers) {
      if (!offer.on && !offer.volume) assert.strictEqual(offer.available, false, offer.name);
    }
  }
  // Ein laufender Vertrag ohne Verbindung sagt das und lässt sich abschalten
  s.sandbox = true;
  const closed = overview.find((p) => p.id === 'air').offers[0];
  Sim.setDeal(s, closed.id, true);
  const again = Report.tradeOverview(s).find((p) => p.id === 'air').offers[0];
  assert.match(again.status, /Ruht/);
  assert.strictEqual(again.available, true);
});

test('Stimmen passen zur Stadt, sind vielfältig und verändern den Spielverlauf nicht', () => {
  for (const version of [1, 2, 3]) {
    const s = load(version);
    const before = Sim.serialize(s);
    const result = Report.voices(s, 6);
    clean(result);
    assert.strictEqual(result.voices.length, 6);
    assert.strictEqual(new Set(result.voices.map((v) => `${v.x},${v.y}`)).size, 6, 'jede Stimme aus einem anderen Haus');
    assert.ok(new Set(result.voices.map((v) => v.topic)).size >= 3, 'mehrere Themen');
    for (const voice of result.voices) assert.strictEqual(s.type[voice.y * 56 + voice.x], T.RES);
    assert.ok(result.concerns.every((c) => c.share > 0 && c.share <= 1));
    assert.deepStrictEqual(Report.voices(s, 6), result, 'gleicher Monat, gleiche Stimmen');
    assert.strictEqual(Sim.serialize(s), before);
  }
});

test('Hohe Steuern hört man, und unzufriedene Städte klagen mehr', () => {
  const s = load(3);
  const mood = () => Report.voices(s, 8).voices.filter((v) => v.mood === 'bad').length;
  const normal = mood();
  s.tax = 20;
  Sim.recompute(s);
  assert.ok(mood() >= normal);
  assert.ok(mood() >= 5, `nur ${mood()} Klagen`);
  assert.ok(Report.voices(s, 8).concerns.some((c) => c.topic === 'tax'));
});

test('Eine leere Karte hat keine Stimmen, ein bewohntes Haus eine eigene', () => {
  assert.deepStrictEqual(Report.voices(Sim.create(3)).voices, []);
  const s = load(3);
  const home = s.type.findIndex((t, i) => t === T.RES && s.level[i] > 0);
  const voice = Report.homeVoice(s, home);
  clean(voice);
  assert.ok(voice.name && voice.text);
  assert.strictEqual(Report.homeVoice(s, s.type.indexOf(T.ROAD)), null);
});

test('Nach einem Landkauf wohnen in jedem Haus noch dieselben Leute', () => {
  const s = load(3);
  s.sandbox = true;
  s.money = 1e6;
  Sim.tick(s);
  const homes = (city) => [...city.type.keys()].filter((i) => city.type[i] === T.RES && city.level[i] > 0);
  const who = (i) => { const v = Report.homeVoice(s, i); return `${v.name}, ${v.age}`; };
  const before = homes(s).map(who);
  assert.ok(before.length > 10);
  while (Sim.landOffer(s)) {
    assert.ok(Sim.buyLand(s).ok);
    assert.deepStrictEqual(homes(s).map(who), before, `bei Größe ${s.size}`);
  }
});

test('Nach dem Zusammenlegen nennen Titel, Beschreibung und Rolle die neue Anlage', () => {
  const s = Sim.create(5);
  s.sandbox = true;
  s.money = 1e6;
  s.terrain.fill(0);
  Sim.build(s, [[20, 20]], T.STATION);
  const a = 20 * 56 + 20;
  assert.strictEqual(Report.objectStats(s, a).title, 'Bahnhof');
  assert.strictEqual(Report.objectStats(s, a).complex.about, '');
  Sim.build(s, [[22, 20]], T.STATION);
  const merged = Report.objectStats(s, a);
  assert.strictEqual(merged.title, 'Hauptbahnhof');
  assert.match(merged.complex.about, /Glashalle/);
  assert.deepStrictEqual(merged.rows[0], ['Rolle', 'Haupthaus']);
  assert.deepStrictEqual(Report.objectStats(s, a + 2).rows[0], ['Rolle', 'Flügel']);
  // Jede Ausbaustufe hat Name, Wirkung und Beschreibung
  for (const levels of Object.values(Sim.COMPLEXES)) {
    for (const level of levels) assert.ok(level.length === 4 && level.every(Boolean), level[1]);
  }
});

if (failed) process.exitCode = 1;
