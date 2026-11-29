/* Prüft das Zukunftsquartier (Zonenstufe 6) und die Stadtstufen nach der Weltstadt */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Sim = require('../public/sim.js');
const Report = require('../public/report.js');
const People = require('../public/people.js');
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
const zonesAt = (s, type, level) => {
  const out = [];
  for (let i = 0; i < s.type.length; i++) if (s.type[i] === type && s.level[i] === level) out.push(i);
  return out;
};

// Ebene mit Straßenkreuz und fünf Querstraßen; `plants` liefert den Strom
function plain(plant = T.GEOTHERMAL) {
  const s = Sim.create(5);
  Object.assign(s, { sandbox: true, disasters: false, money: 1e8 });
  s.terrain.fill(0);
  Sim.recompute(s);
  for (let k = 0; k < N; k++) { Sim.build(s, [[28, k]], T.ROAD); Sim.build(s, [[k, 28]], T.ROAD); }
  for (const y of [8, 18, 38, 48]) for (let x = 2; x < 54; x++) Sim.build(s, [[x, y]], T.ROAD);
  for (let k = 0; k < 8; k++) put(s, plant, 2 + k * 3, 6);
  return s;
}

// Werkbänke im Westen und Osten, Wohnhäuser als Arbeitskräfte, Universität und Feuerwachen
function works({ hub = true, plant } = {}) {
  const s = plain(plant);
  put(s, T.UNIVERSITY, 13, 16);
  for (const x of [32, 36, 4, 8]) put(s, T.FIRE, x, 36);
  for (let x = 30; x < 40; x++) { Sim.build(s, [[x, 39]], T.IND); s.level[at(x, 39)] = 5; }
  for (let x = 2; x < 12; x++) { Sim.build(s, [[x, 39]], T.IND); s.level[at(x, 39)] = 5; }
  for (let x = 2; x < 54; x++) {
    for (const y of [47, 49]) { Sim.build(s, [[x, y]], T.RES); s.level[at(x, y)] = 5; }
  }
  if (hub) put(s, T.FUTUREHUB, 35, 41 - 2);
  return s;
}

// Wie `works`, aber das Zukunftszentrum steht gegenüber der östlichen Werke
function quarter(options = {}) {
  const s = works({ ...options, hub: false });
  if (options.hub !== false) put(s, T.FUTUREHUB, 34, 36);
  return ready(s);
}

test('Ohne Zukunftszentrum wächst keine Zone auf Stufe 6', () => {
  const s = quarter({ hub: false });
  months(s, 60);
  assert.strictEqual(zonesAt(s, T.IND, 6).length, 0);
  assert.ok(Math.max(...s.level) <= 5);
  assert.strictEqual(JSON.parse(Sim.serialize(s)).version, 6);
  const need = Sim.requirements(s, at(33, 39), 6).find((r) => /Zukunftszentrum/.test(r.text));
  assert.strictEqual(need.ok, false);
});

test('Im Zukunftsquartier wachsen Zonen auf Stufe 6, außerhalb nicht', () => {
  const s = quarter();
  months(s, 60);
  const grown = zonesAt(s, T.IND, 6);
  assert.ok(grown.length >= 4, `nur ${grown.length}`);
  for (const i of grown) assert.ok(s.future[i] && i % N >= 24, `Feld ${i % N}/${(i / N) | 0}`);
  for (let x = 2; x < 12; x++) assert.strictEqual(s.future[at(x, 39)], 0);
  for (const i of grown) assert.ok(Sim.requirements(s, i, 6).every((r) => r.ok));
});

test('Mit zu wenig Ökostrom wächst nichts auf Stufe 6, und der Hinweis sagt warum', () => {
  const s = quarter({ plant: T.GAS });
  assert.ok(s.stats.renewable < Sim.FUTURE_RENEWABLE);
  months(s, 36);
  assert.strictEqual(zonesAt(s, T.IND, 6).length, 0);
  assert.match(Sim.requirements(s, at(33, 39), 6).find((r) => /Ökostrom/.test(r.text)).text, /80 % Ökostrom.*jetzt \d+ %/);
});

test('Das Zukunftsquartier gibt es erst ab der Weltstadt', () => {
  const s = ready(plain());
  s.sandbox = false;
  s.milestone = 5;
  assert.match(Sim.canBuild(s, 34, 36, T.FUTUREHUB).reason, /Weltstadt/);
  put(s, T.IND, 34, 39);
  s.level[at(34, 39)] = 5;
  assert.strictEqual(Sim.requirements(s, at(34, 39), 6).find((r) => /Weltstadt/.test(r.text)).ok, false);
  s.milestone = 6;
  assert.ok(Sim.canBuild(s, 34, 36, T.FUTUREHUB).ok);
  assert.ok(Sim.newAt(7).includes(T.FUTUREHUB));
});

test('Ausgebaut reicht das Zukunftszentrum weiter; dafür braucht es die neuen Stadtstufen', () => {
  const s = quarter();
  const hub = at(34, 36);
  const covered = () => s.future.reduce((n, v) => n + v, 0);
  const sizes = [covered()];
  s.sandbox = false;
  s.milestone = 6;
  assert.match(Sim.upgrade(s, hub).reason, /Megastadt/);
  s.milestone = 7;
  const second = Sim.upgrade(s, hub);
  assert.ok(second.ok, second.reason);
  ready(s);
  sizes.push(covered());
  assert.match(Sim.upgrade(s, hub).reason, /Zukunftsmetropole/);
  s.sandbox = true;
  assert.match(Sim.upgrade(s, hub).reason, /Öko-Index mindestens 75/);
  // Viel Wald und keine Einwohner ohne Entsorgung heben den Öko-Index
  for (const i of zonesAt(s, T.RES, 5)) s.level[i] = 0;
  for (let i = 0; i < s.type.length; i++) if (s.type[i] === T.NONE) s.terrain[i] = Sim.TERRAIN.FOREST;
  ready(s);
  const third = Sim.upgrade(s, hub);
  assert.ok(third.ok, third.reason);
  ready(s);
  sizes.push(covered());
  assert.ok(sizes[0] > 150 && sizes[1] > sizes[0] * 1.5 && sizes[2] > sizes[1] * 1.3, sizes.join(' < '));
  assert.strictEqual(Sim.nameOf(s, hub), 'Zukunftsforum');
});

test('Ohne Strom gibt es kein Quartier', () => {
  const s = quarter();
  s.burning[at(34, 36)] = 1;
  Sim.recompute(s);
  assert.strictEqual(s.future.reduce((n, v) => n + v, 0), 0);
});

test('Stufe 6: mehr Menschen und Arbeit, kein Strom mehr, sauberer', () => {
  const s = quarter();
  const read = () => {
    Sim.recompute(s);
    const smoke = s.pollution[at(33, 40)];
    return { pop: s.stats.pop, jobs: s.stats.indJobs, demand: s.stats.powerDemand, industry: s.stats.eco.sources.industry, smoke };
  };
  const five = read();
  for (const i of zonesAt(s, T.IND, 5)) s.level[i] = 6;
  const six = read();
  assert.strictEqual(six.jobs, (five.jobs / Sim.IND_JOBS[5]) * Sim.IND_JOBS[6]);
  assert.strictEqual(six.demand, five.demand, 'Strombedarf bleibt');
  assert.ok(six.industry < five.industry * 0.65, `CO₂ ${five.industry} → ${six.industry}`);
  assert.ok(six.smoke < five.smoke);
  const heating = () => { Sim.recompute(s); return s.stats.eco.sources.heating; };
  const before = { heat: heating(), pop: s.stats.pop };
  for (const i of zonesAt(s, T.RES, 5)) s.level[i] = 6;
  const after = { heat: heating(), pop: s.stats.pop };
  assert.ok(after.pop > before.pop * 1.4);
  assert.ok(after.heat < before.heat, 'Passivhäuser: weniger Heiz-CO₂ trotz mehr Menschen');
});

test('Industrie der Stufe 6 zählt weiter als Hightech', () => {
  const s = quarter();
  put(s, T.TECHPARK, 21, 16);
  ready(s);
  const royalty = () => { Sim.recompute(s); return s.stats.business.total; };
  const five = royalty();
  assert.ok(five > 0);
  for (const i of zonesAt(s, T.IND, 5)) s.level[i] = 6;
  assert.ok(royalty() >= five);
});

// Hier stürzte Version 1.8.0 ab: Städte mit diesem Vertrag ließen sich nicht mehr laden
test('Jeder Handelsvertrag läuft, auch der Hightech-Export, und die Stadt lädt wieder', () => {
  const s = quarter();
  put(s, T.AIRPORT, 3, 15);
  put(s, T.AIRPORT, 7, 15);
  ready(s);
  for (const offer of Sim.Region.OFFERS) assert.ok(Sim.setDeal(s, offer.id, true), offer.id);
  assert.ok(s.stats.deals.hightech && s.stats.deals.hightech.units > 0, JSON.stringify(s.stats.deals.hightech));
  months(s, 24);
  for (const i of zonesAt(s, T.IND, 5)) s.level[i] = 6;
  Sim.recompute(s);
  assert.ok(s.stats.exported > 0);
  const text = Sim.serialize(s);
  assert.strictEqual(Sim.serialize(Sim.deserialize(text)), text);
});

test('Das Fenster des Zukunftszentrums zählt die Häuser im Quartier', () => {
  const s = quarter();
  months(s, 48);
  const rows = Object.fromEntries(Report.objectStats(s, at(34, 36)).rows);
  assert.strictEqual(rows.Reichweite, '8 Felder');
  const [top, all] = rows['Gebäude auf Stufe 6'].match(/\d+/g).map(Number);
  assert.ok(top > 0 && all >= top && top <= zonesAt(s, T.IND, 6).length + zonesAt(s, T.RES, 6).length);
  assert.match(rows['Ökostrom'], /\d+ % \(nötig: 80 %\)/);
});

test('Nach der Weltstadt kommen Megastadt und Zukunftsmetropole', () => {
  assert.deepStrictEqual(Sim.RANK_NAMES.slice(6), ['Weltstadt', 'Megastadt', 'Zukunftsmetropole']);
  const s = plain();
  s.milestone = 6;
  const fill = (count) => {
    let left = count;
    for (let y = 19; y < 56 && left; y++) {
      for (let x = 0; x < N && left; x++) {
        if (s.type[at(x, y)] !== T.NONE) continue;
        s.type[at(x, y)] = T.RES;
        s.level[at(x, y)] = 6;
        left--;
      }
    }
  };
  fill(600);
  let money = s.money;
  const first = Sim.tick(s).filter((e) => e.kind === 'level');
  assert.ok(s.stats.pop >= 45000 && s.stats.pop < 65000, `${s.stats.pop}`);
  assert.deepStrictEqual(first.map((e) => [e.rank, e.bonus]), [[8, 70000]]);
  assert.ok(s.money > money);
  fill(500);
  money = s.money;
  const second = Sim.tick(s).filter((e) => e.kind === 'level');
  assert.deepStrictEqual(second.map((e) => [e.rank, e.bonus]), [[9, 120000]]);
  assert.strictEqual(Sim.rank(s), 9);
});

test('Format 8 nur, wenn die Stadt etwas Neues nutzt; es kommt vollständig zurück', () => {
  const version = (s) => JSON.parse(Sim.serialize(s)).version;
  const plainCity = ready(plain());
  assert.strictEqual(version(plainCity), 6);
  plainCity.milestone = 6;
  assert.strictEqual(version(plainCity), 6, 'Weltstadt allein');
  plainCity.milestone = 7;
  assert.strictEqual(version(plainCity), 8, 'Megastadt');

  const s = quarter();
  assert.strictEqual(version(s), 8, 'Zukunftszentrum');
  months(s, 36);
  assert.ok(zonesAt(s, T.IND, 6).length);
  const text = Sim.serialize(s);
  const copy = Sim.deserialize(text);
  assert.strictEqual(Sim.serialize(copy), text);
  assert.deepStrictEqual([...copy.level], [...s.level]);
  assert.deepStrictEqual([...copy.future], [...s.future]);

  // Nach einem Abriss bleiben die Häuser stehen, und die Stadt bleibt im neuen Format
  Sim.build(s, [[34, 36]], Sim.BULLDOZE);
  assert.strictEqual(version(s), 8);
});

test('Falsche Formate werden abgelehnt', () => {
  const s = quarter();
  months(s, 36);
  const data = JSON.parse(Sim.serialize(s));
  assert.throws(() => Sim.deserialize(JSON.stringify({ ...data, version: 7 })), /beschädigt|Unbekannt/);
  assert.throws(() => Sim.deserialize(JSON.stringify({ ...data, version: 9 })), /Unbekannt/);
  const tooHigh = ready(plain());
  tooHigh.level[at(30, 30)] = 7;
  tooHigh.type[at(30, 30)] = T.RES;
  assert.throws(() => Sim.deserialize(Sim.serialize(tooHigh)), /beschädigt/);
  // Ein alter Stand mit zu hoher Stadtstufe wird wie bisher gekappt
  const old = JSON.parse(Sim.serialize(ready(plain())));
  assert.strictEqual(old.version, 6);
  assert.strictEqual(Sim.deserialize(JSON.stringify({ ...old, milestone: 99 })).milestone, 6);
});

test('Landkauf nimmt das Zukunftsquartier mit', () => {
  const s = quarter();
  months(s, 36);
  const count = () => [zonesAt(s, T.IND, 6).length, s.future.reduce((n, v) => n + v, 0)];
  const before = count();
  assert.ok(Sim.buyLand(s).ok);
  assert.deepStrictEqual(count(), before);
});

test('Das Quartier entwickelt sich bei gleichem Start gleich, auch mit Einwohnerberichten', () => {
  const run = () => {
    const s = quarter();
    for (let k = 0; k < 30; k++) { Sim.tick(s); People.month(s); }
    return Sim.serialize(s);
  };
  assert.strictEqual(run(), run());
});

test('Alte Städte ändern sich durch Paket 2 nicht', () => {
  for (const version of [1, 2, 3]) {
    const s = Sim.deserialize(fs.readFileSync(path.join(__dirname, 'fixtures', `stadt-v${version}.json`), 'utf8'));
    months(s, 12);
    assert.ok(Math.max(...s.level) <= 5);
    assert.strictEqual(JSON.parse(Sim.serialize(s)).version, 6);
  }
});

process.exitCode = failed ? 1 : 0;
