'use strict';
/*
 * Zeichnet jede Form von Straße, Gleis und Bahnübergang auf eine Attrappe der Zeichenfläche.
 * Ein einziger Zeichenfehler hält sonst das ganze Bild und die Spielschleife an.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Sim = require('../public/sim.js');

// Verhält sich bei den Radien wie eine echte Zeichenfläche, alles andere tut nichts
function fakeContext() {
  const radii = (name, values) => {
    if (values.some((r) => r < 0)) throw new Error(`${name} mit negativem Radius ${values.join(', ')}`);
  };
  const checks = {
    arc: (x, y, r) => radii('arc', [r]),
    ellipse: (x, y, rx, ry) => radii('ellipse', [rx, ry]),
    createRadialGradient: (x0, y0, r0, x1, y1, r1) => radii('createRadialGradient', [r0, r1])
  };
  const nothing = { addColorStop() {} };
  return new Proxy({}, {
    get(own, key) {
      if (key in own) return own[key];
      return (...args) => { if (checks[key]) checks[key](...args); return nothing; };
    },
    set(own, key, value) { own[key] = value; return true; }
  });
}

const window = { Sim };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'art.js'), 'utf8'), { window });
const paint = (what) => window.Art.paint({ ground: fakeContext(), solid: fakeContext(), shadows: [], emitters: [] }, what);

let failed = 0;
function test(name, run) {
  try {
    run();
    console.log(`ok    ${name}`);
  } catch (error) {
    failed++;
    console.log(`FEHLT ${name}\n      ${error.message}`);
  }
}

// `links` ist ein Bitmuster der vier Nachbarn; geprüft wird jede Kombination, an Land und als Brücke
function everyShape(check) {
  for (let links = 0; links < 16; links++) {
    for (const bridge of [false, true]) check(links, bridge);
  }
}

test('Straßen und Alleen lassen sich in jeder Form zeichnen, auch als Kurve', () => {
  const broken = [];
  everyShape((links, bridge) => {
    for (const avenue of [false, true]) {
      for (const wide of [false, true]) {
        for (const leafy of [false, true]) {
          try {
            paint({ kind: 'road', links, bridge, avenue, wide, leafy, variant: 1 });
          } catch (error) {
            broken.push(`${avenue ? 'Allee' : 'Straße'} ${links}: ${error.message}`);
          }
        }
      }
    }
  });
  assert.strictEqual(broken.length, 0, `${broken.length} Formen brechen ab, zuerst ${broken[0]}`);
});

test('Gleise und Bahnübergänge lassen sich in jeder Form zeichnen', () => {
  everyShape((links, bridge) => {
    paint({ kind: 'rail', links, bridge, variant: 0 });
    for (const railLinks of [3, 12]) paint({ kind: 'crossing', links, railLinks, bridge, variant: 0 });
  });
});

for (const file of ['art-zones.js', 'art-civic.js', 'art-eco.js', 'art-units.js', 'art-business.js', 'art-future.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8'), { window });
}

// Wie `paint`, merkt sich aber jeden Zeichenschritt
function trace(what) {
  const steps = [];
  const watched = () => {
    const context = fakeContext();
    return new Proxy(context, {
      get(own, key) {
        const found = own[key];
        return typeof found === 'function' ? (...args) => { steps.push(`${String(key)} ${args.join(' ')}`); return found(...args); } : found;
      }
    });
  };
  window.Art.paint({ ground: watched(), solid: watched(), shadows: [], emitters: [] }, what);
  return steps.join('\n');
}

test('Jedes Gebäude lässt sich in jeder Ausbaustufe zeichnen, mit und ohne Strom', () => {
  const broken = [];
  let drawn = 0;
  for (const type of Object.keys(Sim.BUILDINGS).map(Number)) {
    const building = Sim.BUILDINGS[type];
    if (!building.cat || building.toolOnly || Sim.isZone(type) || Sim.isRoad(type) || Sim.isRail(type)) continue;
    const stages = Sim.STAGES[type] ? Sim.STAGES[type].length : 1;
    for (let stage = 0; stage < stages; stage++) {
      for (const powered of [true, false]) {
        try {
          paint({ kind: 'civic', type, size: Sim.sizeOf(type), variant: 0, powered, look: null, stage });
          drawn++;
        } catch (error) {
          broken.push(`${building.name} Stufe ${stage + 1}: ${error.message}`);
        }
      }
    }
  }
  assert.strictEqual(broken.length, 0, `${broken.length} Zeichnungen brechen ab, zuerst ${broken[0]}`);
  assert.ok(drawn > 100, `nur ${drawn} Zeichnungen geprüft`);
});

test('Jedes Zonenhaus lässt sich auf jeder Stufe zeichnen, mit und ohne Strom', () => {
  const broken = [];
  const looks = new Set();
  for (const type of [Sim.T.RES, Sim.T.COM, Sim.T.IND]) {
    for (let level = 1; level <= Sim.MAX_LEVEL; level++) {
      const list = window.ArtZones.DESIGNS[type][level - 1];
      assert.strictEqual(list.length, 4, `Zone ${type}, Stufe ${level}`);
      list.forEach((entry, design) => {
        for (const powered of [true, false]) {
          for (const variant of [0, 1]) {
            try {
              paint({ kind: 'zone', type, level, design, variant, powered });
            } catch (error) {
              broken.push(`${entry.name} Stufe ${level}: ${error.message}`);
            }
          }
        }
        looks.add(trace({ kind: 'zone', type, level, design, variant: 0, powered: true }));
      });
      // Jede Bauart, die gespeichert sein kann, führt zu einem Entwurf
      for (let style = 0; style < 24; style++) assert.ok(window.ArtZones.resolve(type, level, style).name);
    }
    for (let level = 1; level <= Sim.MAX_LEVEL; level++) paint({ kind: 'site', type, level, size: 1, variant: 0 });
  }
  assert.strictEqual(broken.length, 0, `${broken.length} Zeichnungen brechen ab, zuerst ${broken[0]}`);
  assert.strictEqual(looks.size, 3 * Sim.MAX_LEVEL * 4, 'jeder Entwurf sieht anders aus');
});

test('Jede Ausbaustufe sieht anders aus als die davor', () => {
  for (const [type, stages] of Object.entries(Sim.STAGES)) {
    const looks = stages.map((_, stage) => trace({
      kind: 'civic', type: Number(type), size: Sim.sizeOf(Number(type)), variant: 0, powered: true, look: null, stage
    }));
    assert.strictEqual(new Set(looks).size, stages.length, Sim.BUILDINGS[type].name);
  }
});

process.exitCode = failed ? 1 : 0;
