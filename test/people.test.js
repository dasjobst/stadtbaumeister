// Die zehn Menschen, ihre Berichte, Anweisungen und Gespräche
const assert = require('assert');
const Sim = require('../public/sim.js');
const People = require('../public/people.js');
const Talk = require('../public/talk.js');
const Personas = require('../public/personas.js');
const { T, Relations } = Sim;

let failed = 0;
function test(title, fn) {
  try { fn(); console.log(`ok    ${title}`); } catch (e) { failed++; console.log(`FEHLT ${title}\n      ${e.stack.split('\n').slice(0, 6).join('\n      ')}`); }
}

const clean = (value) => assert.ok(!/undefined|NaN|\[object|\{[a-z]+\}|null/.test(value), value);

// Eine Stadt mit Wohn-, Gewerbe- und Industrieviertel; `months` Monate Leben darin
function town(months = 60, seed = 12345) {
  const s = Sim.create(seed);
  Object.assign(s, { sandbox: true, money: 1e7, disasters: false });
  const put = (x, y, t) => Sim.build(s, [[x, y]], t).built;
  for (let x = 10; x < 56; x++) for (let y = 14; y <= 42; y += 4) put(x, y, T.ROAD);
  for (let y = 14; y <= 42; y++) { put(10, y, T.ROAD); put(26, y, T.ROAD); put(40, y, T.ROAD); }
  const place = (t) => { for (let y = 13; y < 53; y++) for (let x = 3; x < 52; x++) if (put(x, y, t)) return true; return false; };
  [T.GAS, T.GAS, T.SCHOOL, T.POLICE].forEach(place);
  for (let y = 15; y < 42; y++) for (let x = 11; x < 50; x++) put(x, y, x < 28 ? T.RES : x < 40 ? T.COM : T.IND);
  const reports = [];
  for (let m = 0; m < months; m++) { Sim.tick(s); reports.push(...People.month(s)); }
  return { s, place, reports, run(n) { const out = []; for (let m = 0; m < n; m++) { Sim.tick(s); out.push(...People.month(s)); } return out; } };
}

test('Zehn Menschen mit eigener Biografie ziehen nach und nach an verschiedene Orte', () => {
  const { s, reports } = town(60);
  assert.strictEqual(Personas.PERSONAS.length, 10);
  for (const key of ['name', 'bio', 'job', 'family', 'wish', 'near']) {
    assert.strictEqual(new Set(Personas.PERSONAS.map((p) => p[key])).size, 10, key);
  }
  const homes = s.people.list.map((p) => p.home);
  assert.ok(homes.every((h) => h >= 0 && People.isHome(s, h)));
  assert.strictEqual(new Set(homes).size, 10);
  assert.strictEqual(reports.filter((r) => r.kind === 'arrival').length, 10);
  assert.ok(reports.filter((r) => r.kind === 'arrival').every((r, k, all) => !k || r.month > all[k - 1].month), 'einzeln');
  assert.ok(new Set(homes.map((h) => People.districtOf(s, h))).size >= 3, 'in verschiedenen Gegenden');
});

test('Auf einer leeren Karte wohnt niemand und niemand berichtet', () => {
  const s = Sim.create(3);
  for (let m = 0; m < 30; m++) { Sim.tick(s); assert.deepStrictEqual(People.month(s), []); }
  assert.ok(s.people.list.every((p) => p.home === -1));
});

test('Sie berichten laufend, abwechslungsreich, und ihr Leben geht weiter', () => {
  const t = town(150);
  const all = t.reports;
  assert.ok(all.length > 90, `${all.length} Berichte`);
  for (const r of all) clean(r.text);
  const late = all.slice(-30);
  assert.ok(new Set(late.map((r) => r.text)).size >= 27, 'kaum Wiederholungen');
  assert.strictEqual(new Set(all.map((r) => r.person)).size, 10);
  assert.ok(all.filter((r) => r.kind === 'life').length >= 30, 'Lebensereignisse');
  assert.ok(People.ageOf(t.s, 9) >= 15 + 10, 'Mila ist älter geworden');
  assert.ok(t.s.people.feed.length <= Personas.LIMITS.feed);
});

test('Die Menschen verbrauchen keinen Spielzufall und ändern nichts an der Stadt', () => {
  const a = town(40), b = town(0);
  for (let m = 0; m < 40; m++) Sim.tick(b.s);
  assert.strictEqual(a.s.rng, b.s.rng);
  assert.strictEqual(a.s.money, b.s.money);
  assert.deepStrictEqual(a.s.type, b.s.type);
  assert.deepStrictEqual(a.s.level, b.s.level);
});

test('Steuern und Neubauten kommen in den Berichten an', () => {
  const t = town(60);
  Sim.setTax(t.s, 'res', 15);
  assert.ok(t.run(14).some((r) => /Wohnsteuer ist von 9 auf 15 Prozent gestiegen/.test(r.text)));
  const home = t.s.people.list[0].home;
  let built = false;
  for (let d = 1; d < 8 && !built; d++) {
    for (let dy = -d; dy <= d && !built; dy++) {
      for (let dx = -d; dx <= d && !built; dx++) {
        const x = (home % 56) + dx, y = ((home / 56) | 0) + dy;
        const i = y * 56 + x;
        if (t.s.type[i] === T.RES) { Sim.build(t.s, [[x, y]], Sim.BULLDOZE); built = Sim.build(t.s, [[x, y]], T.POLICE).built > 0; }
      }
    }
  }
  assert.ok(built);
  assert.ok(t.run(30).some((r) => /Neu bei mir in der Nähe: /.test(r.text)));
});

test('Wer sein Haus verliert, zieht um', () => {
  const t = town(40);
  const old = t.s.people.list[2].home;
  Sim.build(t.s, [[old % 56, (old / 56) | 0]], Sim.BULLDOZE);
  const news = t.run(1);
  assert.ok(news.some((r) => r.person === 2 && r.kind === 'move'));
  assert.notStrictEqual(t.s.people.list[2].home, old);
  assert.ok(People.isHome(t.s, t.s.people.list[2].home));
});

test('Beim Landkauf ziehen die Menschen mit ihren Häusern mit', () => {
  const { s } = town(40);
  const before = s.people.list.map((p) => Sim.placeOf(s, p.home));
  s.money = 1e7;
  assert.ok(Sim.buyLand(s).ok);
  assert.deepStrictEqual(s.people.list.map((p) => Sim.placeOf(s, p.home)), before);
});

test('Anweisungen werden verstanden und wirken auf die Berichte', () => {
  const t = town(40);
  const prefs = t.s.people.list[3].prefs;
  assert.match(Talk.instruct(t.s, 3, 'Berichte bitte vor allem über Verkehr und Umwelt.')[0], /Verkehr und Umwelt/);
  assert.deepStrictEqual(prefs.focus, ['traffic', 'nature']);
  assert.match(Talk.instruct(t.s, 3, 'Melde dich öfter')[0], /oft/);
  assert.strictEqual(prefs.freq, 3);
  Talk.instruct(t.s, 3, 'Fass dich kurz und nenn mich Chefin.');
  assert.deepStrictEqual([prefs.brief, prefs.nick], [true, 'Chefin']);
  const news = t.run(60).filter((r) => r.person === 3 && r.kind !== 'life');
  assert.ok(news.length >= 6, `${news.length}`);
  assert.ok(news.every((r) => r.kind === 'alert' || r.text.startsWith('Hallo Chefin! ')), news.map((r) => r.text).join('\n'));
  Talk.instruct(t.s, 3, 'Melde dich nicht mehr.');
  assert.strictEqual(t.run(30).filter((r) => r.person === 3).length, 0);
  assert.strictEqual(Talk.instruct(t.s, 4, 'Nenn mich Chefin und berichte vor allem über Verkehr').length, 2);
  assert.deepStrictEqual([t.s.people.list[4].prefs.nick, t.s.people.list[4].prefs.focus], ['Chefin', ['traffic']]);
  Talk.instruct(t.s, 4, 'Bitte sprich mich mit Frau Dr. Yılmaz an. Danke.');
  assert.strictEqual(t.s.people.list[4].prefs.nick, 'Frau Dr. Yılmaz');
  for (let k = 0; k < 10; k++) assert.ok(People.happinessOf(t.s, k) >= Math.max(0, t.s.stats.happiness - 20));
  Talk.instruct(t.s, 3, 'Vergiss alle Anweisungen');
  assert.deepStrictEqual(prefs, { focus: [], freq: 2, brief: false, nick: '', watches: [], notes: [] });
});

test('Gewöhnliche Fragen sind keine Anweisungen', () => {
  const { s } = town(30);
  for (const question of ['Wie findest du die Steuern?', 'Erzähl mir von der Schule.', 'Was gibt es Neues beim Verkehr?',
    'Wie geht es dir?', 'Ist es bei dir oft laut?', 'Warum meldest du dich?', 'Bist du zufrieden?']) {
    assert.deepStrictEqual(Talk.instruct(s, 0, question), [], question);
  }
  assert.deepStrictEqual(s.people.list[0].prefs, { focus: [], freq: 2, brief: false, nick: '', watches: [], notes: [] });
});

test('Auf Wunsch melden sie einmal, wenn etwas eintritt', () => {
  const t = town(40);
  assert.match(Talk.instruct(t.s, 1, 'Sag mir Bescheid, wenn die Kasse unter 5.000 € fällt.')[0], /Kasse unter 5\.000 €/);
  Talk.instruct(t.s, 1, 'Warne mich, falls es brennt.');
  assert.strictEqual(t.s.people.list[1].prefs.watches.length, 2);
  assert.strictEqual(t.run(5).filter((r) => r.kind === 'alert').length, 0);
  t.s.money = 100;
  t.s.sandbox = false;
  const first = t.run(1).filter((r) => r.kind === 'alert');
  assert.strictEqual(first.length, 1);
  assert.match(first[0].text, /Kasse/);
  t.s.money = 100;
  assert.strictEqual(t.run(3).filter((r) => r.kind === 'alert').length, 0, 'nicht ständig wiederholt');
});

test('Der einfache Chat beantwortet Fragen passend zur Person und zur Stadt', () => {
  const { s } = town(60);
  const ask = (who, text) => Talk.localReply(s, who, text, []);
  for (let k = 0; k < 10; k++) {
    const persona = Personas.PERSONAS[k];
    assert.ok(ask(k, 'Wer bist du?').includes(persona.name));
    assert.strictEqual(ask(k, 'Erzähl mir von deiner Familie'), persona.family);
    assert.ok(ask(k, 'Wo wohnst du?').includes(People.districtOf(s, s.people.list[k].home)));
    for (const question of ['Hallo!', 'Wie geht es dir?', 'Was wünschst du dir?', 'Was gibt es Neues?', 'Wie ist der Verkehr?',
      'Was hältst du von den Steuern?', 'Wie steht es um die Umwelt?', 'Gibt es genug Arbeit?', 'Danke', 'Tschüss']) {
      const answer = ask(k, question);
      clean(answer);
      assert.ok(!/nicht verstanden/.test(answer), `${persona.name}: ${question}`);
    }
  }
  assert.match(ask(0, 'Quantenphysik?'), /nicht verstanden/);
  assert.match(ask(4, 'Was ist mit den Steuern?'), /Wohnsteuer liegt bei 9/);
});

test('Die Rathäuser antworten zu Beziehung, Vorhaben, Verträgen und Anliegen', () => {
  const { s } = town(30);
  assert.strictEqual(new Set(Relations.CITIES.map((id) => Relations.mayorOf(s, id).name)).size, 4);
  for (const id of Relations.CITIES) {
    const mayor = Relations.mayorOf(s, id);
    assert.ok(Talk.localReply(s, id, 'Wer sind Sie?', []).includes(mayor.name));
    for (const question of ['Hallo', 'Wie steht unsere Beziehung?', 'Welche gemeinsamen Vorhaben gibt es?', 'Was ist mit dem Handel?',
      'Habt ihr ein Anliegen?', 'Was ist euch wichtig?', 'Was ist bisher passiert?', 'Wie läuft es bei euch?']) {
      const answer = Talk.localReply(s, id, question, []);
      clean(answer);
      assert.ok(!/nicht verstanden/.test(answer), `${id}: ${question}`);
    }
  }
});

test('Gespräche, Anweisungen und Berichte bleiben gespeichert und gekürzt', () => {
  const t = town(60);
  const s = t.s;
  Talk.instruct(s, 5, 'Berichte künftig über Arbeit.');
  Talk.addNote(s, 5, 'Erzähl mir öfter von deinem Café.');
  Talk.addNote(s, 5, 'x'.repeat(999));
  for (let k = 0; k < 20; k++) {
    Talk.remember(s, 5, k % 2 ? 'them' : 'you', `Nachricht ${k} ${'y'.repeat(900)}`);
    Talk.remember(s, 'coast', 'you', 'Moin');
  }
  assert.strictEqual(Talk.history(s, 5).length, Personas.LIMITS.chat);
  assert.strictEqual(Talk.history(s, 5)[0].text.length, Personas.LIMITS.chatText);
  const text = Sim.serialize(s);
  const copy = Sim.deserialize(text);
  assert.strictEqual(Sim.serialize(copy), text);
  assert.deepStrictEqual(Talk.history(copy, 'coast'), Talk.history(s, 'coast'));
  assert.strictEqual(Talk.instructionsOf(copy, 5).length, 3);
  // Beide leben danach genauso weiter
  for (let m = 0; m < 24; m++) { Sim.tick(s); People.month(s); Sim.tick(copy); People.month(copy); }
  assert.strictEqual(Sim.serialize(copy), Sim.serialize(s));
  const data = JSON.parse(text);
  const change = (fn) => { const d = JSON.parse(text); fn(d.people); return JSON.stringify(d); };
  for (const bad of [change((p) => { p.p[0][0] = 999999; }), change((p) => { p.p[0][5][1] = 7; }), change((p) => { p.f = 'x'; }),
    change((p) => { p.p[0][6] = [[2, 0, 'x']]; }), JSON.stringify({ ...data, people: null })]) {
    assert.throws(() => Sim.deserialize(bad), /beschädigt/);
  }
});

test('Anweisungen lassen sich einzeln wieder löschen', () => {
  const { s } = town(30);
  Talk.instruct(s, 7, 'Fass dich kurz. Melde dich seltener.');
  Talk.addNote(s, 7, 'Sei humorvoll.');
  const all = Talk.instructionsOf(s, 7);
  assert.strictEqual(all.length, 3);
  all.find((x) => /kurz/.test(x.text)).remove();
  assert.strictEqual(Talk.instructionsOf(s, 7).length, 2);
});

test('Für die KI steht alles Nötige in begrenzter Länge bereit', () => {
  const { s } = town(100);
  Talk.addNote(s, 0, 'Sprich in Reimen.');
  for (const who of [0, 1, 4, 9, ...Relations.CITIES]) {
    const context = Talk.context(s, who);
    clean(context.profile);
    clean(context.situation);
    assert.ok(context.profile.length <= 2500, `${who}: Profil ${context.profile.length}`);
    assert.ok(context.situation.length <= 5000, `${who}: Lage ${context.situation.length}`);
  }
  assert.deepStrictEqual(Talk.context(s, 0).instructions, ['Sprich in Reimen.']);
});

if (failed) process.exitCode = 1;
