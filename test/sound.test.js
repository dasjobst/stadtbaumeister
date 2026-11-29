/* Prüft die Stadtgeräusche: was wann zu hören ist, und dass der Ton das Spiel nie stört */
const assert = require('assert');
const Sim = require('../public/sim.js');
const Sound = require('../public/sound.js');
const { T, TERRAIN } = Sim;

let failed = 0;
function test(title, fn) {
  try { fn(); console.log(`ok    ${title}`); }
  catch (e) { failed++; console.log(`FEHLT ${title}\n      ${e.stack.split('\n').slice(0, 4).join('\n      ')}`); }
}

// Nachbau der Tonausgabe, der dieselben Werte ablehnt wie ein Browser
function fakeAudio() {
  const log = { sources: [], contexts: 0, resumed: 0, suspended: 0 };
  const finite = (v, what) => assert.ok(Number.isFinite(v), `${what}: ${v}`);
  const param = (start = 0) => {
    const p = {
      target: start,
      get value() { return p.target; },
      set value(v) { finite(v, 'value'); p.target = v; },
      setValueAtTime(v, t) { finite(v, 'setValueAtTime'); finite(t, 'Zeit'); assert.ok(t >= 0); p.target = v; },
      linearRampToValueAtTime(v, t) { finite(v, 'linear'); finite(t, 'Zeit'); assert.ok(t >= 0); p.target = v; },
      exponentialRampToValueAtTime(v, t) { finite(v, 'exponential'); finite(t, 'Zeit'); assert.ok(v > 0, `exponentiell auf ${v}`); },
      setTargetAtTime(v, t, c) { finite(v, 'setTargetAtTime'); finite(t, 'Zeit'); assert.ok(c > 0); p.target = v; }
    };
    return p;
  };
  const node = (extra = {}) => ({ connect: (to) => { assert.ok(to, 'Ziel fehlt'); return to; }, ...extra });
  const source = (extra) => {
    const s = node({
      ...extra, started: null, stopped: null,
      start(when = 0, offset = 0) { finite(when, 'start'); assert.ok(when >= 0 && offset >= 0); assert.strictEqual(s.started, null); s.started = when; log.sources.push(s); },
      stop(when) { finite(when, 'stop'); assert.ok(s.started !== null && when >= s.started); s.stopped = when; }
    });
    return s;
  };
  class Context {
    constructor() { log.contexts++; log.context = this; this.sampleRate = 8000; this.currentTime = 0; this.state = 'suspended'; this.destination = node(); this.gains = []; }
    resume() { log.resumed++; this.state = 'running'; return Promise.resolve(); }
    suspend() { log.suspended++; this.state = 'suspended'; return Promise.resolve(); }
    createGain() { const g = node({ gain: param(1) }); this.gains.push(g); return g; }
    createBiquadFilter() { return node({ type: 'lowpass', frequency: param(350), Q: param(1) }); }
    createDynamicsCompressor() { return node(); }
    createStereoPanner() { return node({ pan: param(0) }); }
    createOscillator() { return source({ type: 'sine', frequency: param(440) }); }
    createBufferSource() { return source({ buffer: null, loop: false }); }
    createBuffer(channels, length, rate) {
      assert.ok(channels === 1 && Number.isInteger(length) && length > 0);
      const data = new Float32Array(length);
      return { duration: length / rate, getChannelData: () => data };
    }
  }
  return { Context, log };
}

const memory = (start = {}) => {
  const data = { ...start };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
};
// Gleichbleibende Zufallsfolge
const sequence = () => { let a = 1; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; };

const emptyScene = () => Sound.mix(Sound.analyse(Sim.create(3), [-1]), {});
const loud = () => {
  const a = Object.fromEntries(Object.keys(Sound.analyse(Sim.create(3), [])).map((k) => [k, 1]));
  return Sound.mix(a, { zoom: 2 });
};

// Eine Stadt, in der jede Art von Ort einmal vorkommt
function town() {
  const s = Sim.create(11);
  Object.assign(s, { sandbox: true, disasters: false });
  s.terrain.fill(TERRAIN.GRASS);
  Sim.recompute(s);
  return s;
}
const set = (s, i, type, extra = {}) => {
  s.type[i] = type;
  s.active[i] = 1;
  for (const key in extra) s[key][i] = extra[key];
};
const tilesOf = (from, count) => Array.from({ length: count }, (_, k) => from + k);

test('Wiese, Wald, Wasser, Straßen und Häuser klingen jeweils anders', () => {
  const s = town();
  const area = tilesOf(0, 40);
  const hear = (env = {}) => Sound.mix(Sound.analyse(s, area), env);
  const meadow = hear();
  assert.strictEqual(meadow.layers.traffic, 0);
  assert.strictEqual(meadow.layers.water, 0);
  assert.ok(meadow.spots.bird > 0, 'auf der Wiese zwitschert es etwas');

  for (const i of area) s.terrain[i] = TERRAIN.FOREST;
  assert.ok(hear().spots.bird > meadow.spots.bird * 2, 'im Wald viel mehr');
  const night = hear({ night: true });
  assert.strictEqual(night.spots.bird, 0);
  assert.ok(night.spots.cricket > 0 && night.spots.owl > 0, 'nachts Grillen und Eulen');

  for (const i of area) s.terrain[i] = TERRAIN.WATER;
  assert.ok(hear().layers.water > 0.4);

  s.terrain.fill(TERRAIN.GRASS);
  for (const i of area.slice(0, 12)) set(s, i, T.ROAD, { traffic: 0.8 });
  for (const i of area.slice(12, 24)) set(s, i, T.COM, { level: 4 });
  for (const i of area.slice(24, 32)) set(s, i, T.IND, { level: 3 });
  const street = hear();
  for (const name of ['traffic', 'crowd', 'industry']) assert.ok(street.layers[name] > 0.3, name);
  assert.ok(street.spots.car > 0);
  const dark = hear({ night: true });
  for (const name of ['traffic', 'crowd', 'industry']) assert.ok(dark.layers[name] < street.layers[name], `${name} nachts leiser`);
  assert.ok(hear({ electric: true }).layers.traffic < street.layers.traffic, 'Elektroautos sind leiser');
  for (const i of area.slice(24, 32)) s.level[i] = 5;
  assert.ok(hear().layers.industry < street.layers.industry * 0.7, 'Hightech ist leise');
});

test('Besondere Orte hört man nur, wenn sie im Bild sind und in Betrieb', () => {
  const places = [
    [T.STADIUM, 'cheer'], [T.AIRPORT, 'plane'], [T.HARBOR, 'ship'], [T.STATION, 'train'],
    [T.PLAYGROUND, 'children'], [T.FUNPARK, 'carousel'], [T.ZOO, 'animal']
  ];
  for (const [type, spot] of places) {
    const s = town();
    set(s, 500, type);
    const seen = Sound.mix(Sound.analyse(s, [499, 500, ...tilesOf(0, 38)]), {});
    assert.ok(seen.spots[spot] > 0, `${spot} im Bild`);
    assert.strictEqual(Sound.mix(Sound.analyse(s, tilesOf(0, 40)), {}).spots[spot], 0, `${spot} außerhalb`);
    s.active[500] = 0;
    assert.strictEqual(Sound.mix(Sound.analyse(s, [500, ...tilesOf(0, 39)]), {}).spots[spot], 0, `${spot} außer Betrieb`);
  }
});

test('Brände, Baustellen und das Zukunftsquartier sind zu hören', () => {
  const s = town();
  assert.strictEqual(Sound.mix(Sound.analyse(s, tilesOf(0, 40)), {}).spots.siren, 0);
  s.burning[900] = 1;
  const far = Sound.mix(Sound.analyse(s, tilesOf(0, 40)), {}).spots.siren;
  const close = Sound.mix(Sound.analyse(s, [900, ...tilesOf(0, 39)]), {}).spots.siren;
  assert.ok(far > 0 && close > far, 'Sirene auch außerhalb, im Bild lauter');
  for (const i of tilesOf(0, 6)) set(s, i, T.RES, { level: 6, work: 2 });
  const quarter = Sound.mix(Sound.analyse(s, tilesOf(0, 40)), {});
  assert.ok(quarter.spots.hammer > 0 && quarter.spots.hum > 0);
});

test('Pause, offene Fenster und Abstand machen es leiser, alle Werte bleiben zwischen 0 und 1', () => {
  const full = loud();
  for (const value of Object.values(full.layers)) assert.ok(value >= 0 && value <= 1, String(value));
  for (const value of Object.values(full.spots)) assert.ok(value >= 0 && value <= 1, String(value));
  const a = Object.fromEntries(Object.keys(Sound.analyse(Sim.create(3), [])).map((k) => [k, 0.05]));
  const normal = Sound.mix(a, { zoom: 1.5 });
  assert.ok(Sound.mix(a, { zoom: 1.5, paused: true }).layers.traffic < normal.layers.traffic);
  assert.ok(Sound.mix(a, { zoom: 1.5, covered: true }).layers.traffic < normal.layers.traffic * 0.5);
  const high = Sound.mix(a, { zoom: 0.3 });
  assert.ok(high.layers.traffic < normal.layers.traffic && high.layers.wind > normal.layers.wind, 'von weit oben: mehr Wind');
});

test('Jeder Einzelklang hat eine Pause, und jedes Spielgeräusch gibt es wirklich', () => {
  const { Context } = fakeAudio();
  const names = Sound.create({ Context }).names();
  for (const spot of Object.keys(loud().spots)) {
    assert.ok(names.includes(spot), `Klang ${spot} fehlt`);
    assert.ok(Sound.REST[spot] > 0, `Pause für ${spot} fehlt`);
  }
  for (const signal of Sound.SIGNALS) assert.ok(names.includes(signal), `Signal ${signal} fehlt`);
});

test('Anfangs ist der Ton aus und rührt die Tonausgabe nicht an', () => {
  const { Context, log } = fakeAudio();
  const sound = Sound.create({ Context, storage: memory() });
  assert.strictEqual(sound.on, false);
  sound.wake();
  sound.update(loud(), 0.25);
  sound.play('build');
  sound.setHidden(true);
  assert.strictEqual(log.contexts, 0);
});

test('Eingeschaltet erklingen alle Klänge mit gültigen Werten', () => {
  const { Context, log } = fakeAudio();
  const warnings = [];
  const warn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    const sound = Sound.create({ Context, storage: memory(), random: sequence() });
    sound.setOn(true);
    assert.strictEqual(log.contexts, 1);
    assert.ok(log.resumed >= 1);
    const lasting = log.sources.length;
    for (const name of sound.names()) {
      log.context.currentTime += 20;
      const before = log.sources.length;
      assert.strictEqual(sound.play(name), true, `${name}: ${warnings.join(' / ')}`);
      assert.ok(log.sources.length > before, `${name} bleibt stumm`);
    }
    // Jeder Einzelklang endet wieder, nur die Dauergeräusche laufen weiter
    assert.ok(log.sources.slice(lasting).every((s) => s.stopped !== null), 'ein Klang endet nie');
    // Zufällige Varianten (etwa Bohrer oder Hammer) oft genug durchspielen
    for (let k = 0; k < 400; k++) {
      log.context.currentTime += 30;
      sound.update(loud(), 1);
    }
    sound.update(emptyScene(), 0.25);
  } finally { console.warn = warn; }
  assert.deepStrictEqual(warnings, []);
});

test('Gleiche Klänge folgen nicht zu dicht aufeinander', () => {
  const { Context, log } = fakeAudio();
  const sound = Sound.create({ Context, random: () => 0 });
  sound.setOn(true);
  log.context.currentTime = 100;
  assert.strictEqual(sound.play('build'), true);
  assert.strictEqual(sound.play('build'), false, 'sofort noch einmal');
  log.context.currentTime += 0.2;
  assert.strictEqual(sound.play('build'), true);
  const only = { layers: {}, spots: { ship: 1 } };
  const count = () => log.sources.length;
  let before = count();
  sound.update(only, 1);
  assert.ok(count() > before);
  before = count();
  log.context.currentTime += Sound.REST.ship - 1;
  sound.update(only, 1);
  assert.strictEqual(count(), before, 'noch in der Pause');
  log.context.currentTime += 2;
  sound.update(only, 1);
  assert.ok(count() > before);
});

test('Einstellung und Lautstärke werden gemerkt, kaputte Werte stören nicht', () => {
  const storage = memory();
  const first = Sound.create({ ...fakeAudio(), storage });
  first.setOn(true);
  first.setVolume(0.35);
  assert.strictEqual(first.setVolume(NaN), false);
  const again = Sound.create({ ...fakeAudio(), storage });
  assert.strictEqual(again.on, true);
  assert.strictEqual(again.volume, 0.35);
  for (const text of ['kein JSON', '{"on":"ja","volume":"laut"}', 'null', '7']) {
    const sound = Sound.create({ ...fakeAudio(), storage: memory({ [Sound.KEY]: text }) });
    assert.strictEqual(sound.on, false, text);
    assert.ok(sound.volume >= 0 && sound.volume <= 1, text);
  }
  const locked = { getItem() { throw new Error('gesperrt'); }, setItem() { throw new Error('gesperrt'); } };
  const sound = Sound.create({ ...fakeAudio(), storage: locked });
  sound.setOn(true);
  assert.strictEqual(sound.on, true);
});

test('Im Hintergrund ist Ruhe, danach geht es weiter', () => {
  const { Context, log } = fakeAudio();
  const sound = Sound.create({ Context });
  sound.setOn(true);
  sound.setHidden(true);
  assert.strictEqual(log.suspended, 1);
  const before = log.sources.length;
  sound.wake();
  assert.strictEqual(log.context.state, 'suspended', 'ein Tastendruck weckt nichts auf');
  assert.strictEqual(sound.play('build'), false);
  assert.strictEqual(log.sources.length, before);
  sound.setHidden(false);
  assert.strictEqual(log.context.state, 'running');
});

test('Nach einer Unterbrechung auf iPad oder iPhone weckt der nächste Tipp den Ton', () => {
  const { Context, log } = fakeAudio();
  const sound = Sound.create({ Context });
  sound.setOn(true);
  log.context.state = 'interrupted';
  sound.wake();
  assert.strictEqual(log.context.state, 'running');
  const resumed = log.resumed;
  sound.wake();
  assert.strictEqual(log.resumed, resumed, 'läuft er schon, passiert nichts');
  log.context.state = 'closed';
  sound.wake();
  assert.strictEqual(log.resumed, resumed);
});

test('Ausgeschaltet ruht die Tonausgabe und lässt sich wieder einschalten', () => {
  const { Context, log } = fakeAudio();
  const sound = Sound.create({ Context });
  sound.setOn(true);
  sound.setOn(false);
  assert.strictEqual(log.context.state, 'suspended');
  sound.wake();
  sound.setVolume(0.8);
  sound.setHidden(true);
  sound.setHidden(false);
  assert.strictEqual(log.context.state, 'suspended', 'nichts weckt den ausgeschalteten Ton');
  const before = log.sources.length;
  assert.strictEqual(sound.play('build'), false);
  assert.strictEqual(sound.update(loud(), 1), false);
  assert.strictEqual(log.sources.length, before);
  sound.setOn(true);
  assert.strictEqual(log.context.state, 'running');
  assert.strictEqual(log.contexts, 1, 'dieselbe Tonausgabe');
});

test('Ohne Tonausgabe oder bei Fehlern läuft das Spiel einfach weiter', () => {
  const silent = Sound.create({ Context: undefined });
  silent.setOn(true);
  silent.update(loud(), 0.25);
  silent.play('rank');
  assert.strictEqual(silent.available(), false);
  const warn = console.warn;
  console.warn = () => {};
  try {
    class Broken { constructor() { throw new Error('kein Tongerät'); } }
    const sound = Sound.create({ Context: Broken });
    assert.doesNotThrow(() => { sound.setOn(true); sound.wake(); sound.update(loud(), 0.25); sound.play('build'); sound.setHidden(true); sound.setVolume(1); });
    assert.strictEqual(sound.available(), false);
  } finally { console.warn = warn; }
});

test('Der Ton ändert nichts an der Stadt und würfelt nicht mit ihrem Zufall', () => {
  const s = town();
  for (const i of tilesOf(100, 30)) set(s, i, T.ROAD);
  const before = [s.rng, Sim.serialize(s)];
  const sound = Sound.create({ ...fakeAudio() });
  sound.setOn(true);
  for (let k = 0; k < 20; k++) sound.update(Sound.mix(Sound.analyse(s, tilesOf(90, 60)), { zoom: 1.5 }), 1);
  assert.deepStrictEqual([s.rng, Sim.serialize(s)], before);
});

process.exitCode = failed ? 1 : 0;
