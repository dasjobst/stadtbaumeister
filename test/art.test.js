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

process.exitCode = failed ? 1 : 0;
