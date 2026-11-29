/* Stadtbaumeister – Stadtgeräusche
 *
 * Alle Klänge entstehen im Browser (Web Audio), es gibt keine Audiodateien. Dauergeräusche
 * (Wind, Verkehr, Stimmen, Industrie, Wasser) und einzelne Klänge (Vögel, Züge, Jubel …)
 * richten sich danach, was gerade im Bild ist. Der Zufall hier hat mit dem Spielstand
 * nichts zu tun. Ein Fehler beim Ton darf das Spiel nie anhalten.
 *
 * `analyse` und `mix` rechnen ohne Ton und laufen auch in Node.
 */
(function (root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js');
  const { T, TERRAIN } = Sim;

  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

  /* ---------- Was ist im Bild? ---------- */
  const NATURE = { [T.PARK]: 1, [T.CITYPARK]: 1, [T.PLAYGROUND]: 0.5, [T.ZOO]: 0.8, [T.CAMPUS]: 0.3 };
  const CROWDS = { [T.MARKET]: 3, [T.FUNPARK]: 2, [T.FAIRGROUND]: 1, [T.CINEMA]: 1, [T.SPORTS]: 0.6, [T.POOL]: 1 };
  // Besondere Orte: Sie sind schon zu hören, wenn nur wenig davon im Bild ist
  const PLACES = {
    stadium: [T.STADIUM], station: [T.STATION], harbor: [T.HARBOR, T.MARINA], airport: [T.AIRPORT],
    play: [T.PLAYGROUND, T.POOL], fair: [T.FUNPARK], zoo: [T.ZOO]
  };

  // `tiles` sind die Felder an gleichmäßig verteilten Bildpunkten; -1 steht für „außerhalb der Karte“
  function analyse(s, tiles) {
    const out = {
      road: 0, jam: 0, water: 0, nature: 0, industry: 0, crowd: 0, homes: 0, rail: 0, building: 0, future: 0, turbines: 0,
      stadium: 0, station: 0, harbor: 0, airport: 0, play: 0, fair: 0, zoo: 0, fires: 0, firesNear: 0
    };
    const count = tiles.length || 1;
    for (const i of tiles) {
      if (i < 0) continue;
      const type = s.type[i], level = s.level[i];
      if (s.burning[i]) out.firesNear++;
      if (type === T.NONE) {
        if (s.terrain[i] === TERRAIN.WATER) out.water++;
        else if (s.terrain[i] === TERRAIN.FOREST) out.nature++;
        else out.nature += 0.06;
        continue;
      }
      if (s.work[i] && (level || !Sim.isZone(type))) out.building++;
      if (Sim.isRoad(type)) {
        out.road += clamp(0.25 + s.traffic[i] * 0.75);
        out.jam += clamp(s.congestion[i]);
      }
      if (Sim.isRail(type)) out.rail++;
      if (NATURE[type]) out.nature += NATURE[type];
      if (type === T.RES && level) {
        out.homes++;
        if (level >= Sim.FUTURE_LEVEL) out.future++;
      }
      if (type === T.COM && level) {
        out.crowd += 0.3 + level * 0.14;
        if (level >= Sim.FUTURE_LEVEL) out.future++;
      }
      // Hightech- und Zukunftsindustrie ist leise
      if (type === T.IND && level) {
        out.industry += level >= 5 ? 0.12 : 0.4 + level * 0.15;
        if (level >= Sim.FUTURE_LEVEL) out.future++;
      }
      if ((type === T.COAL || type === T.GAS || type === T.WTE) && s.load[Sim.anchorOf(s, i)] > 0) out.industry += 1;
      if (type === T.WIND || type === T.OFFSHORE) out.turbines++;
      if (s.active[i]) {
        if (CROWDS[type]) out.crowd += CROWDS[type];
        for (const key in PLACES) if (PLACES[key].includes(type)) out[key]++;
      }
    }
    for (const key of Object.keys(out)) if (key !== 'fires' && key !== 'firesNear') out[key] /= count;
    for (let i = 0; i < s.burning.length; i++) if (s.burning[i]) out.fires++;
    return out;
  }

  /*
   * Wie laut ist jedes Dauergeräusch (0 bis 1), und wie oft je Sekunde erklingt jeder Einzelklang?
   * `env`: night · zoom (Kamera) · paused (Spiel steht) · covered (ein Fenster liegt davor) · electric
   */
  function mix(a, env = {}) {
    const near = clamp(((env.zoom || 0.85) - 0.3) / 1.2);
    const closeness = 0.45 + 0.55 * near;
    const night = Boolean(env.night);
    // Ein kleiner Anteil im Bild genügt schon für einen deutlichen Eindruck
    const share = (v, full) => Math.sqrt(clamp(v / full));
    const layers = {
      wind: clamp(0.16 + 0.3 * (1 - near) + share(a.turbines, 0.04) * 0.2),
      traffic: share(a.road, 0.3) * closeness * (night ? 0.45 : 1) * (env.electric ? 0.6 : 1),
      crowd: share(a.crowd, 0.35) * closeness * (night ? 0.3 : 1),
      industry: share(a.industry, 0.35) * closeness * (night ? 0.75 : 1),
      water: share(a.water, 0.35) * closeness
    };
    const there = (v, full = 0.012) => share(v, full);
    const spots = {
      bird: night ? 0 : share(a.nature, 0.45) * 0.9 * closeness,
      owl: night ? share(a.nature, 0.45) * 0.05 : 0,
      cricket: night ? share(a.nature, 0.45) * 0.9 * closeness : 0,
      car: share(a.road, 0.3) * (night ? 0.12 : 0.4) * closeness,
      horn: share(a.jam, 0.05) * (night ? 0.03 : 0.12),
      bikebell: night ? 0 : share(a.homes, 0.3) * 0.03 * near,
      children: night ? 0 : there(a.play) * 0.25 * closeness,
      train: Math.max(there(a.station) * 0.09, share(a.rail, 0.06) * 0.04),
      ship: there(a.harbor) * 0.05,
      gull: night ? 0 : there(a.harbor) * 0.18,
      plane: there(a.airport) * 0.07,
      cheer: there(a.stadium) * 0.1,
      carousel: there(a.fair) * 0.06,
      animal: night ? 0 : there(a.zoo) * 0.1,
      hammer: night ? 0 : share(a.building, 0.04) * 0.7 * closeness,
      hum: share(a.future, 0.15) * 0.12 * closeness,
      siren: a.fires ? (a.firesNear ? 0.22 : 0.08) : 0
    };
    const calm = env.covered ? 0.35 : env.paused ? 0.6 : 1;
    for (const key in layers) layers[key] *= calm;
    for (const key in spots) spots[key] *= env.covered ? 0.25 : env.paused ? 0.5 : 1;
    return { layers, spots };
  }

  // Wie viele Sekunden mindestens zwischen zwei gleichen Einzelklängen liegen
  const REST = {
    bird: 0.5, cricket: 0.4, owl: 7, car: 1.4, horn: 5, bikebell: 8, children: 2.5, train: 9, ship: 14, gull: 3,
    plane: 11, cheer: 8, carousel: 9, animal: 5, hammer: 0.9, hum: 5, siren: 4
  };
  // Rückmeldungen zu dem, was im Spiel passiert
  const SIGNALS = ['build', 'bulldoze', 'upgrade', 'rank', 'goal', 'fair', 'alarm', 'deny'];
  const LAYER_PEAK = { wind: 0.22, traffic: 0.3, crowd: 0.2, industry: 0.22, water: 0.2 };
  const KEY = 'stadtbaumeister.sound';
  const SILENT = 0.0001;

  /* ---------- Ton ausgeben ---------- */
  function create(options = {}) {
    const Context = 'Context' in options ? options.Context : root.AudioContext || root.webkitAudioContext;
    const storage = options.storage || null;
    const random = options.random || Math.random;
    const settings = { on: false, volume: 0.6 };
    try {
      const saved = JSON.parse((storage && storage.getItem(KEY)) || 'null');
      if (saved) {
        settings.on = saved.on === true;
        if (Number.isFinite(saved.volume)) settings.volume = clamp(saved.volume);
      }
    } catch (e) { /* unlesbar: Grundeinstellung */ }

    let ctx = null, master = null, buffers = null, layers = null;
    let broken = false, hidden = false;
    const lastPlayed = {};

    const remember = () => {
      try { if (storage) storage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* gesperrt */ }
    };
    // Fehler beim Ton schalten nur den Ton ab
    const safely = (fn) => (...args) => {
      if (broken) return false;
      try { return fn(...args); } catch (error) {
        broken = true;
        if (root.console) root.console.warn('Ton abgeschaltet:', error);
        return false;
      }
    };
    const between = (a, b) => a + random() * (b - a);

    /* ----- Rauschen als Rohstoff ----- */
    function makeNoise(kind, seconds) {
      const rate = ctx.sampleRate, length = Math.floor(rate * seconds), fade = Math.floor(rate * 0.25);
      const raw = new Float32Array(length + fade);
      let brown = 0, a = 0, b = 0, c = 0;
      for (let k = 0; k < raw.length; k++) {
        const white = random() * 2 - 1;
        if (kind === 'brown') {
          brown = (brown + 0.02 * white) / 1.02;
          raw[k] = brown * 3.5;
        } else if (kind === 'pink') {
          a = 0.99765 * a + white * 0.099046;
          b = 0.963 * b + white * 0.2965164;
          c = 0.57 * c + white * 1.0526913;
          raw[k] = (a + b + c + white * 0.1848) * 0.18;
        } else raw[k] = white;
      }
      const buffer = ctx.createBuffer(1, length, rate);
      const data = buffer.getChannelData(0);
      for (let k = 0; k < length; k++) data[k] = raw[k];
      // Anfang und Ende ineinanderblenden, damit die Schleife nicht knackt
      for (let k = 0; k < fade; k++) {
        const t = k / fade;
        data[k] = raw[k] * t + raw[length + k] * (1 - t);
      }
      return buffer;
    }

    function loop(kind) {
      const source = ctx.createBufferSource();
      source.buffer = buffers[kind];
      source.loop = true;
      source.start(0, random() * source.buffer.duration);
      return source;
    }

    function filter(type, frequency, q = 0.7) {
      const node = ctx.createBiquadFilter();
      node.type = type;
      node.frequency.value = frequency;
      node.Q.value = q;
      return node;
    }

    function gainNode(value) {
      const node = ctx.createGain();
      node.gain.value = value;
      return node;
    }

    const chain = (...nodes) => {
      for (let k = 1; k < nodes.length; k++) nodes[k - 1].connect(nodes[k]);
      return nodes[nodes.length - 1];
    };

    // Langsames Schwanken, damit Dauergeräusche lebendig klingen
    function wobble(param, speed, depth) {
      const oscillator = ctx.createOscillator();
      oscillator.frequency.value = speed;
      chain(oscillator, gainNode(depth), param);
      oscillator.start(0);
    }

    function buildLayers() {
      buffers = { white: makeNoise('white', 3), pink: makeNoise('pink', 5), brown: makeNoise('brown', 6) };
      layers = {};
      const layer = (name, ...parts) => {
        const level = gainNode(0);
        for (const [source, ...through] of parts) chain(source, ...through, level);
        level.connect(master);
        layers[name] = level;
      };

      const gust = filter('lowpass', 420);
      wobble(gust.frequency, 0.07, 180);
      layer('wind', [loop('brown'), gust]);

      const flow = gainNode(0.8);
      wobble(flow.gain, 0.23, 0.18);
      layer('traffic', [loop('brown'), filter('lowpass', 260), flow], [loop('pink'), filter('bandpass', 900, 0.6), gainNode(0.12)]);

      // Stimmengewirr: drei schmale Bänder, die unabhängig voneinander an- und abschwellen
      const voices = [[420, 3.1, 0.4], [760, 4.3, 0.35], [1250, 5.7, 0.2]].map(([frequency, speed, weight]) => {
        const swell = gainNode(weight);
        wobble(swell.gain, speed, weight * 0.8);
        wobble(swell.gain, speed * 0.37, weight * 0.4);
        return [loop('pink'), filter('bandpass', frequency, 4), swell];
      });
      layer('crowd', ...voices);

      const hum = ctx.createOscillator();
      hum.type = 'sawtooth';
      hum.frequency.value = 55;
      hum.start(0);
      const machines = gainNode(0.7);
      wobble(machines.gain, 1.7, 0.2);
      layer('industry', [hum, filter('lowpass', 180), gainNode(0.28)], [loop('brown'), filter('bandpass', 180, 1.2), machines]);

      const ripple = gainNode(0.6);
      wobble(ripple.gain, 0.31, 0.28);
      const splash = gainNode(0.12);
      wobble(splash.gain, 1.3, 0.1);
      layer('water', [loop('pink'), filter('lowpass', 900), ripple], [loop('white'), filter('bandpass', 2400, 1.5), splash]);
    }

    function ensure() {
      if (!Context) return false;
      if (!ctx) {
        ctx = new Context();
        master = gainNode(0);
        const limiter = ctx.createDynamicsCompressor();
        chain(master, limiter, ctx.destination);
        buildLayers();
      }
      // Safari auf iPad und iPhone kennt nach Anruf oder Bildschirmsperre auch „interrupted“
      if (ctx.state !== 'running' && ctx.state !== 'closed' && settings.on && !hidden && ctx.resume) {
        const resumed = ctx.resume();
        if (resumed && resumed.catch) resumed.catch(() => {});
      }
      master.gain.setTargetAtTime(settings.on ? settings.volume : 0, ctx.currentTime, 0.05);
      return true;
    }

    /* ----- Bausteine für Einzelklänge ----- */
    // Hüllkurve: leise beginnen, auf `peak` steigen, ausklingen
    function envelope(at, length, peak, attack, pan) {
      const node = gainNode(0);
      node.gain.setValueAtTime(SILENT, at);
      node.gain.linearRampToValueAtTime(Math.max(SILENT, peak), at + Math.min(attack, length * 0.6));
      node.gain.exponentialRampToValueAtTime(SILENT, at + length);
      if (pan && ctx.createStereoPanner) {
        const side = ctx.createStereoPanner();
        side.pan.value = clamp(pan, -1, 1);
        chain(node, side, master);
      } else node.connect(master);
      return node;
    }

    function tone(at, frequency, length, { type = 'sine', peak = 0.2, attack = 0.02, to, pan, through } = {}) {
      const oscillator = ctx.createOscillator();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, at);
      if (to) oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
      const out = envelope(at, length, peak, attack, pan);
      if (through) chain(oscillator, filter(...through), out);
      else oscillator.connect(out);
      oscillator.start(at);
      oscillator.stop(at + length + 0.05);
      return oscillator;
    }

    function noise(at, length, { kind = 'white', band = 'bandpass', frequency = 1000, q = 1, to, peak = 0.2, attack = 0.02, pan } = {}) {
      const source = ctx.createBufferSource();
      source.buffer = buffers[kind];
      source.loop = true;
      const shaped = filter(band, frequency, q);
      shaped.frequency.setValueAtTime(frequency, at);
      if (to) shaped.frequency.exponentialRampToValueAtTime(to, at + length);
      chain(source, shaped, envelope(at, length, peak, attack, pan));
      source.start(at, random() * source.buffer.duration * 0.5);
      source.stop(at + length + 0.05);
    }

    const notes = (at, list, step, length, style) =>
      list.forEach((frequency, k) => tone(at + k * step, frequency, length, style));

    /* ----- Einzelklänge ----- */
    const SPOTS = {
      bird(at, pan) {
        const base = between(2200, 4200), count = 2 + Math.floor(random() * 4), gap = between(0.09, 0.16);
        const rising = random() < 0.5 ? 1.35 : 0.75;
        for (let k = 0; k < count; k++) {
          tone(at + k * gap, base * between(0.92, 1.1), gap * 0.75, { peak: between(0.03, 0.07), attack: 0.012, to: base * rising, pan });
        }
      },
      owl(at, pan) {
        tone(at, 430, 0.35, { peak: 0.08, attack: 0.08, to: 400, pan });
        tone(at + 0.55, 400, 0.7, { peak: 0.1, attack: 0.1, to: 360, pan });
      },
      cricket(at, pan) {
        const pitch = between(4300, 4900);
        for (let k = 0; k < 7; k++) tone(at + k * 0.045, pitch, 0.028, { peak: 0.025, attack: 0.006, pan });
      },
      car(at, pan) {
        noise(at, between(1.6, 2.6), { kind: 'pink', frequency: between(260, 420), to: 160, q: 0.8, peak: 0.16, attack: 0.9, pan });
      },
      horn(at, pan) {
        for (const start of random() < 0.5 ? [0] : [0, 0.28]) {
          for (const frequency of [392, 494]) {
            tone(at + start, frequency, 0.2, { type: 'square', peak: 0.025, pan, through: ['lowpass', 1500] });
          }
        }
      },
      bikebell(at, pan) {
        for (const start of [0, 0.16]) {
          tone(at + start, 2100, 0.28, { peak: 0.05, attack: 0.004, pan });
          tone(at + start, 3180, 0.18, { peak: 0.025, attack: 0.004, pan });
        }
      },
      children(at, pan) {
        for (let k = 0; k < 4; k++) {
          const pitch = between(620, 1100);
          tone(at + k * between(0.14, 0.24), pitch, 0.18, { type: 'triangle', peak: 0.035, attack: 0.03, to: pitch * between(0.8, 1.4), pan });
        }
      },
      train(at, pan) {
        for (const frequency of [311, 370]) {
          tone(at, frequency, 0.9, { type: 'sawtooth', peak: 0.045, attack: 0.08, pan, through: ['lowpass', 1200] });
        }
        noise(at + 0.5, 3.4, { kind: 'brown', band: 'lowpass', frequency: 420, peak: 0.28, attack: 1.2, pan });
        // Räder über Schienenstöße
        for (let k = 0; k < 8; k++) {
          const start = at + 1 + k * 0.28;
          noise(start, 0.07, { frequency: 700, q: 3, peak: 0.09, attack: 0.005, pan });
          noise(start + 0.09, 0.07, { frequency: 560, q: 3, peak: 0.07, attack: 0.005, pan });
        }
      },
      ship(at, pan) {
        for (const frequency of [98, 123]) {
          tone(at, frequency, 2.4, { type: 'sawtooth', peak: 0.11, attack: 0.3, pan, through: ['lowpass', 520] });
        }
      },
      gull(at, pan) {
        for (let k = 0; k < 3; k++) {
          tone(at + k * 0.34, 1500 - k * 90, 0.26, { type: 'triangle', peak: 0.05, attack: 0.04, to: 950, pan });
        }
      },
      plane(at, pan) {
        noise(at, 6.5, { kind: 'pink', band: 'lowpass', frequency: 1500, to: 240, peak: 0.24, attack: 2.4, pan });
        tone(at, 210, 6, { type: 'sawtooth', peak: 0.025, attack: 2.2, to: 120, pan, through: ['lowpass', 700] });
      },
      cheer(at, pan) {
        const length = between(2, 3.4);
        for (const [frequency, peak] of [[620, 0.16], [1100, 0.11], [1900, 0.05]]) {
          noise(at, length, { kind: 'pink', frequency, to: frequency * 1.18, q: 1.6, peak, attack: 0.5, pan });
        }
      },
      carousel(at, pan) {
        notes(at, [523, 659, 784, 659, 698, 880, 784, 659], 0.22, 0.2, { type: 'triangle', peak: 0.04, attack: 0.02, pan });
      },
      animal(at, pan) {
        const pitch = between(160, 520);
        tone(at, pitch, 0.7, { type: 'sawtooth', peak: 0.05, attack: 0.12, to: pitch * between(0.6, 1.5), pan, through: ['bandpass', pitch * 3, 2] });
      },
      hammer(at, pan) {
        if (random() < 0.25) {
          // Bohrer
          tone(at, 130, 0.5, { type: 'square', peak: 0.03, attack: 0.03, to: 190, pan, through: ['lowpass', 900] });
          noise(at, 0.5, { frequency: 1800, q: 2, peak: 0.04, attack: 0.05, pan });
          return;
        }
        for (let k = 0; k < 3; k++) {
          noise(at + k * 0.24, 0.07, { frequency: 2300, q: 5, peak: 0.12, attack: 0.004, pan });
          tone(at + k * 0.24, 820, 0.06, { type: 'triangle', peak: 0.05, attack: 0.004, pan });
        }
      },
      // leises Summen elektrischer Fahrzeuge und Drohnen im Zukunftsquartier
      hum(at, pan) {
        const pitch = between(330, 520);
        for (const factor of [1, 1.5]) tone(at, pitch * factor, 1.8, { peak: 0.022, attack: 0.7, to: pitch * factor * 1.25, pan });
      },
      siren(at, pan) {
        for (let k = 0; k < 6; k++) {
          tone(at + k * 0.42, k % 2 ? 585 : 440, 0.4, { type: 'square', peak: 0.04, attack: 0.03, pan, through: ['lowpass', 1600] });
        }
      },

      /* Rückmeldungen */
      build(at) {
        tone(at, 190, 0.14, { type: 'triangle', peak: 0.2, attack: 0.005, to: 110 });
        noise(at, 0.1, { frequency: 1400, q: 1.5, peak: 0.08, attack: 0.004 });
      },
      bulldoze(at) {
        noise(at, 0.5, { kind: 'brown', band: 'lowpass', frequency: 700, to: 180, peak: 0.35, attack: 0.02 });
        for (let k = 0; k < 4; k++) noise(at + between(0.02, 0.3), 0.06, { frequency: between(900, 2400), q: 3, peak: 0.09, attack: 0.004 });
      },
      upgrade(at) {
        notes(at, [523, 659, 784, 1047], 0.09, 0.4, { type: 'triangle', peak: 0.14, attack: 0.01 });
      },
      rank(at) {
        notes(at, [392, 523, 659, 784], 0.17, 0.35, { type: 'sawtooth', peak: 0.08, attack: 0.02, through: ['lowpass', 2200] });
        for (const frequency of [523, 659, 784, 1047]) {
          tone(at + 0.72, frequency, 1.5, { type: 'sawtooth', peak: 0.06, attack: 0.04, through: ['lowpass', 2200] });
        }
        SPOTS.cheer(at + 0.8, 0);
      },
      goal(at) {
        notes(at, [659, 880, 1319], 0.13, 0.7, { peak: 0.13, attack: 0.008 });
      },
      fair(at) {
        notes(at, [784, 659, 784, 988], 0.16, 0.28, { type: 'triangle', peak: 0.11, attack: 0.01 });
      },
      alarm(at) {
        SPOTS.siren(at, 0);
        tone(at, 880, 0.16, { type: 'square', peak: 0.06, through: ['lowpass', 2000] });
      },
      deny(at) {
        notes(at, [220, 165], 0.12, 0.16, { type: 'square', peak: 0.05, attack: 0.008, through: ['lowpass', 900] });
      }
    };

    const audible = () => settings.on && !hidden && ctx !== null;

    const api = {
      available: () => Boolean(Context) && !broken,
      get on() { return settings.on; },
      get volume() { return settings.volume; },
      // Browser erlauben Ton erst nach einem Klick oder Tastendruck: dann hier aufrufen
      wake: safely(() => (settings.on ? ensure() : false)),
      setOn: safely((on) => {
        settings.on = Boolean(on);
        remember();
        if (settings.on || ctx) ensure();
        // Ausgeschaltet soll auch nichts weiterrechnen (Akku)
        if (!settings.on && ctx && ctx.suspend) {
          const done = ctx.suspend();
          if (done && done.catch) done.catch(() => {});
        }
        return true;
      }),
      setVolume: safely((volume) => {
        if (!Number.isFinite(volume)) return false;
        settings.volume = clamp(volume);
        remember();
        if (ctx) ensure();
        return true;
      }),
      // Im Hintergrund ist Ruhe
      setHidden: safely((away) => {
        hidden = Boolean(away);
        if (!ctx) return false;
        const done = hidden ? ctx.suspend && ctx.suspend() : settings.on && ctx.resume && ctx.resume();
        if (done && done.catch) done.catch(() => {});
        return true;
      }),
      // `scene` ist das Ergebnis von `mix`; `seconds` die Zeit seit dem letzten Aufruf
      update: safely((scene, seconds) => {
        if (!audible()) return false;
        const now = ctx.currentTime;
        for (const name in layers) layers[name].gain.setTargetAtTime(clamp(scene.layers[name] || 0) * LAYER_PEAK[name], now, 0.5);
        for (const name in scene.spots) {
          const rate = scene.spots[name];
          if (!(rate > 0) || now - (lastPlayed[name] ?? -Infinity) < REST[name]) continue;
          if (random() < rate * Math.min(1, seconds)) {
            lastPlayed[name] = now;
            SPOTS[name](now + between(0.02, 0.2), between(-0.7, 0.7));
          }
        }
        return true;
      }),
      play: safely((name) => {
        if (!audible() || !SPOTS[name]) return false;
        const now = ctx.currentTime, key = `signal ${name}`;
        // Beim Bauen mit gezogener Maus nicht hundertfach
        if (now - (lastPlayed[key] ?? -Infinity) < 0.12) return false;
        lastPlayed[key] = now;
        SPOTS[name](now + 0.01, 0);
        return true;
      }),
      names: () => Object.keys(SPOTS)
    };
    return api;
  }

  root.Sound = { analyse, mix, create, SIGNALS, REST, KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Sound;
})(typeof globalThis !== 'undefined' ? globalThis : this);
