/* Stadtbaumeister – Zeichnungen für Gebäude, Straßen und Natur
 *
 * Alles wird in zwei Ebenen gezeichnet: `ground` (flach, liegt unter allen Schatten) und
 * `solid` (ragt in die Höhe). Schatten und Rauchquellen werden nur vorgemerkt.
 * Ursprung (0, 0) ist die Mitte der Kachel. u und v laufen innerhalb der Kachel von -0.5 bis 0.5.
 * Die Sonne steht links: die vordere linke Seite (v) ist hell, die rechte (u) liegt im Schatten.
 */
(function (root) {
  'use strict';
  const { T } = root.Sim;

  const HW = 32;
  const HH = 16;
  // Wie weit der Schatten je Pixel Höhe wandert (in Kachel-Einheiten)
  const SUN_U = 0.0045;
  const SUN_V = -0.0082;

  let ctx = null;      // aktuelle Zeichenfläche
  let layers = null;   // { ground, solid, shadows, emitters }
  let random = Math.random;

  const flat = () => { ctx = layers.ground; };
  const raised = () => { ctx = layers.solid; };

  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (list) => list[Math.floor(random() * list.length)];
  const between = (a, b) => a + random() * (b - a);

  /* ---------- Farben ---------- */
  function rgb(color, f = 1, alpha = 1) {
    const c = (i) => Math.max(0, Math.min(255, Math.round(color[i] * f)));
    return alpha === 1 ? `rgb(${c(0)},${c(1)},${c(2)})` : `rgba(${c(0)},${c(1)},${c(2)},${alpha})`;
  }
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  const BRICK = ['#a8644b', '#9b5a46', '#b5795a', '#8e6a58'].map(hex);
  const PLASTER = ['#e6dcc6', '#d9c9ac', '#eae5da', '#cdbba4', '#d5d3c9'].map(hex);
  const CONCRETE = ['#bdb9ae', '#a9a9a4', '#cbc4b5', '#b3ada3'].map(hex);
  const TILE_ROOF = ['#9a4a37', '#7f3f32', '#a65d3f', '#5b5f66', '#4c4a4e', '#6e4f41'].map(hex);
  const FLAT_ROOF = hex('#8a8883');
  const GLASS = ['#5f87a6', '#4f8d8e', '#6d7fa0', '#8a7a62', '#587a94'].map(hex);
  const LEAVES = ['#4d6b2c', '#5d7a30', '#6c8434', '#43602f', '#777c32'].map(hex);

  /* ---------- Grundformen ---------- */
  const iso = (u, v, z = 0) => [(u - v) * HW, (u + v) * HH - z];

  function poly(points, fill, stroke, lineWidth = 0.6) {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let k = 1; k < points.length; k++) ctx.lineTo(points[k][0], points[k][1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
  }

  function line(a, b, color, width = 0.6) {
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function dot(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function ellipse(x, y, rx, ry, color) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // Rechteck, das flach auf dem Boden liegt
  function patch(u0, v0, u1, v1, color, z = 0) {
    poly([iso(u0, v0, z), iso(u1, v0, z), iso(u1, v1, z), iso(u0, v1, z)], color);
  }

  function gradient(y0, y1, c0, c1) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, c0);
    g.addColorStop(1, c1);
    return g;
  }

  /* ---------- Schatten ---------- */
  function hull(points) {
    points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = (list) => {
      const out = [];
      for (const p of list) {
        while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
        out.push(p);
      }
      out.pop();
      return out;
    };
    return half(points).concat(half(points.slice().reverse()));
  }

  // Alle Umrisse laufen gleich herum, damit sich Schatten beim Füllen nicht aufheben
  function castBox(u, v, w, d, h, z = 0) {
    const points = [];
    for (const height of [z, z + h]) {
      for (const [du, dv] of [[-w, -d], [w, -d], [w, d], [-w, d]]) {
        points.push(iso(u + du / 2 + SUN_U * height, v + dv / 2 + SUN_V * height));
      }
    }
    layers.shadows.push({ polygon: hull(points) });
  }

  function castBlob(u, v, radius, height) {
    const [x, y] = iso(u + SUN_U * height, v + SUN_V * height);
    layers.shadows.push({ ellipse: [x, y, radius * 1.35, radius * 0.6] });
  }

  /* ---------- Verdeckung ---------- */
  // Alles Massive wird in Malreihenfolge gemerkt, damit Dachaufbauten und Nachtlichter
  // nur dort erscheinen, wo nichts davorsteht
  function occlude(u, v, w, d, z0, z1, roof = false) {
    if (ctx !== layers.solid) return;
    layers.solids.push({ u0: u - w / 2, u1: u + w / 2, v0: v - d / 2, v1: v + d / 2, z0, z1, roof });
  }

  // Der Blick fällt schräg ein: +t in u und v entspricht 32 t nach oben
  function hidden(from, u, v, z) {
    for (let m = from; m < layers.solids.length; m++) {
      const s = layers.solids[m];
      const low = Math.max(0.0005, s.u0 - u, s.v0 - v, (s.z0 - z) / 32);
      if (low < Math.min(s.u1 - u, s.v1 - v, (s.z1 - z) / 32)) return true;
    }
    return false;
  }

  /* ---------- Nachtlichter ---------- */
  const NIGHT_WARM = ['#ffd684', '#ffe6ac', '#ffc766', '#fff2cf'];
  const NIGHT_COOL = ['#d8ecff', '#fff4d6', '#bfe0ff'];
  const mix = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

  // Ein erleuchtetes Rechteck auf einer Wand; sichtbar nur im Nachtbild
  function glow(b, side, t0, t1, z0, z1, color) {
    const t = (t0 + t1) / 2, z = (z0 + z1) / 2;
    const u = side === 'L' ? b.u - b.w / 2 + b.w * t : b.u + b.w / 2;
    const v = side === 'L' ? b.v + b.d / 2 : b.v + b.d / 2 - b.d * t;
    layers.lights.push({
      points: [onWall(b, side, t0, z0), onWall(b, side, t1, z0), onWall(b, side, t1, z1), onWall(b, side, t0, z1)],
      u, v, z, from: layers.solids.length, color
    });
  }

  /* ---------- Solardächer und Gründächer ---------- */
  function slopePanels(a, b, r0, r1) {
    const at = (s, t) => {
      const low = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
      const high = [r0[0] + (r1[0] - r0[0]) * s, r0[1] + (r1[1] - r0[1]) * s];
      return [low[0] + (high[0] - low[0]) * t, low[1] + (high[1] - low[1]) * t];
    };
    poly([at(0.12, 0.14), at(0.88, 0.14), at(0.88, 0.8), at(0.12, 0.8)], '#233b63', '#c9d6e6', 0.5);
    for (let s = 0.31; s < 0.85; s += 0.19) line(at(s, 0.14), at(s, 0.8), 'rgba(185,212,240,.7)', 0.4);
    line(at(0.12, 0.47), at(0.88, 0.47), 'rgba(185,212,240,.7)', 0.4);
  }

  function decorateRoofs() {
    const { solar, green } = layers.deco;
    ctx = layers.solid;
    layers.solids.forEach((roof, index) => {
      if (!roof.roof) return;
      const w = roof.u1 - roof.u0, d = roof.v1 - roof.v0, top = roof.z1;
      const free = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1], [(u0 + u1) / 2, (v0 + v1) / 2]]
        .every(([u, v]) => !hidden(index + 1, u, v, top + 0.2));
      const inset = 0.022;
      const columns = Math.max(1, Math.round((w - inset * 2) / 0.085));
      const rows = Math.max(1, Math.round((d - inset * 2) / 0.085));
      const cw = (w - inset * 2) / columns, cd = (d - inset * 2) / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
          const u0 = roof.u0 + inset + c * cw, v0 = roof.v0 + inset + r * cd;
          const u1 = u0 + cw, v1 = v0 + cd;
          if (!free(u0, v0, u1, v1)) continue;
          const planted = green && (!solar || c < columns / 2);
          if (planted) {
            patch(u0, v0, u1, v1, mix(c + index, r) < 0.5 ? '#5f9043' : '#6d9c4c', top + 0.3);
            const [x, y] = iso((u0 + u1) / 2, (v0 + v1) / 2, top + 0.6);
            const k = mix(r * 3 + index, c);
            if (k < 0.35) dot(x + (k - 0.17) * 6, y - 0.6, 1.1, '#41702f');
            else if (k > 0.86) dot(x, y - 0.4, 0.7, k > 0.93 ? '#f0dc6a' : '#e7e2f2');
          } else {
            // Schräg aufgeständert: hinten etwas höher
            poly([iso(u0 + 0.008, v0 + cd * 0.2, top + 2.1), iso(u1 - 0.008, v0 + cd * 0.2, top + 2.1),
              iso(u1 - 0.008, v1 - cd * 0.18, top + 0.5), iso(u0 + 0.008, v1 - cd * 0.18, top + 0.5)],
            '#22395f', 'rgba(206,222,240,.9)', 0.4);
            line(iso((u0 + u1) / 2, v0 + cd * 0.2, top + 2.1), iso((u0 + u1) / 2, v1 - cd * 0.18, top + 0.5),
              'rgba(170,200,232,.65)', 0.35);
          }
        }
      }
    });
  }

  /* ---------- Quader und Fassaden ---------- */
  function box(u, v, w, d, h, color, options = {}) {
    const z = options.z || 0, top = z + h;
    const u0 = u - w / 2, u1 = u + w / 2, v0 = v - d / 2, v1 = v + d / 2;
    if (options.shadow !== false && ctx === layers.solid && h > 3) castBox(u, v, w, d, h, z);
    // weicher dunkler Saum, wo das Haus auf dem Boden steht
    if (z === 0 && h > 6) patch(u0 - 0.025, v0 - 0.025, u1 + 0.035, v1 + 0.035, 'rgba(20,24,20,.22)');
    const side = (a, b, f) => {
      const y0 = Math.min(a[1], b[1]) - top, y1 = Math.max(a[1], b[1]) - z;
      poly([[a[0], a[1] - z], [b[0], b[1] - z], [b[0], b[1] - top], [a[0], a[1] - top]],
        gradient(y0, y1, rgb(color, f * 1.06), rgb(color, f * 0.86)));
    };
    side(iso(u0, v1), iso(u1, v1), 0.97);
    side(iso(u1, v1), iso(u1, v0), 0.68);
    const roof = options.roof || color;
    poly([iso(u0, v0, top), iso(u1, v0, top), iso(u1, v1, top), iso(u0, v1, top)], rgb(roof, options.roof ? 1 : 1.12));
    // helle Dachkante
    ctx.beginPath();
    const a = iso(u0, v1, top), b = iso(u1, v1, top), c = iso(u1, v0, top);
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.strokeStyle = 'rgba(255,255,255,.28)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    occlude(u, v, w, d, z, top, options.deco !== false && w * d >= 0.045 && top >= 7);
  }

  // Punkt auf einer sichtbaren Wand: t läuft von links nach rechts über die Wand
  function onWall(b, side, t, z) {
    return side === 'L'
      ? iso(b.u - b.w / 2 + b.w * t, b.v + b.d / 2, z)
      : iso(b.u + b.w / 2, b.v + b.d / 2 - b.d * t, z);
  }

  function wallRect(b, side, t0, t1, z0, z1, color) {
    poly([onWall(b, side, t0, z0), onWall(b, side, t1, z0), onWall(b, side, t1, z1), onWall(b, side, t0, z1)], color);
  }

  // Fensterraster auf beiden sichtbaren Seiten
  function windows(b, { from = 2, to = b.h - 1, floors, columns, powered, frame, wide = 0.58, tall = 0.62 }) {
    const step = (to - from) / floors;
    for (const side of ['L', 'R']) {
      const count = Math.max(1, Math.round(columns * (side === 'L' ? b.w : b.d) / 0.6));
      const dim = side === 'L' ? 1 : 0.74;
      for (let f = 0; f < floors; f++) {
        for (let c = 0; c < count; c++) {
          const t0 = (c + (1 - wide) / 2) / count, t1 = t0 + wide / count;
          const z0 = (b.z || 0) + from + f * step + step * (1 - tall) / 2, z1 = z0 + step * tall;
          if (frame) wallRect(b, side, t0 - 0.025 / b.w / 2, t1 + 0.025 / b.w / 2, z0 - 0.5, z1 + 0.5, rgb(frame, dim));
          const r = random();
          let glass;
          if (!powered) glass = [46, 54, 64];
          else if (r < 0.14) glass = [236, 208, 140];      // Licht brennt
          else if (r < 0.38) glass = [150, 176, 190];      // Himmel spiegelt sich
          else glass = [66, 87, 106];
          wallRect(b, side, t0, t1, z0, z1, rgb(glass, dim));
          // Nachts brennt in etwa jedem zweiten Fenster Licht
          const night = (r * 7.131) % 1;
          if (powered && night < 0.46) glow(b, side, t0, t1, z0, z1, NIGHT_WARM[Math.floor(night * 31) % 4]);
        }
      }
    }
  }

  // Gebäude in einem Rutsch: Quader plus Fenster
  function block(u, v, w, d, h, color, glazing, options) {
    box(u, v, w, d, h, color, options);
    if (glazing) windows({ u, v, w, d, h, z: (options && options.z) || 0 }, glazing);
  }

  // Glasfassade: Spiegelung, Geschossbänder und Pfosten
  function curtain(u, v, w, d, h, color, z, powered) {
    box(u, v, w, d, h, color, { z, roof: [150, 156, 160] });
    const b = { u, v, w, d, h, z };
    for (const [side, dim] of [['L', 1], ['R', 0.7]]) {
      const left = onWall(b, side, 0, z), right = onWall(b, side, 1, z);
      const g = ctx.createLinearGradient(left[0], left[1] - h, right[0], right[1]);
      g.addColorStop(0, rgb(color, 1.45 * dim));
      g.addColorStop(0.45, rgb(color, 0.95 * dim));
      g.addColorStop(0.62, rgb(color, 1.25 * dim));
      g.addColorStop(1, rgb(color, 0.72 * dim));
      poly([left, right, onWall(b, side, 1, z + h), onWall(b, side, 0, z + h)], g);
      for (let level = 4; level < h; level += 4.2) {
        line(onWall(b, side, 0, z + level), onWall(b, side, 1, z + level), rgb([225, 235, 240], dim, 0.42), 0.55);
      }
      for (let t = 0.2; t < 0.99; t += 0.2) {
        line(onWall(b, side, t, z), onWall(b, side, t, z + h), rgb([25, 35, 48], 1, 0.32), 0.5);
      }
      if (powered) {
        for (let level = 0; level + 4.2 <= h; level += 4.2) {
          for (let column = 0; column < 5; column++) {
            const night = mix(level + u * 13 + v * 7, column + (side === 'L' ? 0 : 9));
            if (night < 0.4) {
              glow(b, side, column * 0.2 + 0.025, column * 0.2 + 0.175, z + level + 0.9, z + level + 3.5,
                NIGHT_COOL[Math.floor(night * 29) % 3]);
            }
          }
        }
      }
      if (powered) {
        for (let k = 0; k < h / 7; k++) {
          const t = Math.floor(random() * 5) * 0.2, level = 4.2 * Math.floor(random() * (h / 4.2 - 1));
          wallRect(b, side, t + 0.03, t + 0.17, z + level + 0.8, z + level + 3.6, rgb([240, 220, 160], dim, 0.75));
        }
      }
    }
  }

  // Satteldach; der First läuft entlang u oder v
  function gable(u, v, w, d, base, rise, color, wall, axis = 'u', options = {}) {
    const panels = layers.deco.solar && options.deco !== false && w * d >= 0.03;
    const o = 0.025; // Dachüberstand
    const u0 = u - w / 2, u1 = u + w / 2, v0 = v - d / 2, v1 = v + d / 2;
    castBox(u, v, w * 0.8, d * 0.8, rise * 0.7, base);
    const courses = (a, b, c, e) => {
      // Ziegelreihen zwischen Traufe (a–b) und First (c–e)
      for (let k = 1; k < 5; k++) {
        const t = k / 5;
        line([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t],
          [b[0] + (e[0] - b[0]) * t, b[1] + (e[1] - b[1]) * t], 'rgba(30,15,10,.22)', 0.5);
      }
    };
    if (axis === 'u') {
      const r0 = iso(u0 - o, v, base + rise), r1 = iso(u1 + o, v, base + rise);
      poly([iso(u0 - o, v0 - o, base), iso(u1 + o, v0 - o, base), r1, r0], rgb(color, 0.8));
      poly([iso(u1, v0, base), iso(u1, v1, base), iso(u1, v, base + rise)], rgb(wall, 0.68));
      const a = iso(u0 - o, v1 + o, base - 0.5), b = iso(u1 + o, v1 + o, base - 0.5);
      poly([a, b, r1, r0], rgb(color, 1.1));
      courses(a, b, r0, r1);
      line(r0, r1, rgb(color, 1.4), 0.8);
      if (panels) slopePanels(a, b, r0, r1);
    } else {
      const r0 = iso(u, v0 - o, base + rise), r1 = iso(u, v1 + o, base + rise);
      poly([iso(u0 - o, v0 - o, base), iso(u0 - o, v1 + o, base), r1, r0], rgb(color, 1.12));
      poly([iso(u0, v1, base), iso(u1, v1, base), iso(u, v1, base + rise)], rgb(wall, 0.97));
      const a = iso(u1 + o, v1 + o, base - 0.5), b = iso(u1 + o, v0 - o, base - 0.5);
      poly([a, b, r0, r1], rgb(color, 0.76));
      courses(a, b, r1, r0);
      line(r0, r1, rgb(color, 1.4), 0.8);
      if (panels) slopePanels(a, b, r1, r0);
    }
    occlude(u, v, w * 0.92, d * 0.92, base, base + rise * 0.72);
  }

  function cylinder(u, v, radius, h, color, options = {}) {
    const z = options.z || 0;
    const [x, y] = iso(u, v, z);
    const rx = radius * HW * 1.414, ry = radius * HH * 1.414;
    if (options.shadow !== false) castBox(u, v, radius * 1.5, radius * 1.5, h, z);
    const g = ctx.createLinearGradient(x - rx, 0, x + rx, 0);
    g.addColorStop(0, rgb(color, 0.95));
    g.addColorStop(0.3, rgb(color, 1.18));
    g.addColorStop(1, rgb(color, 0.55));
    ctx.beginPath();
    ctx.moveTo(x - rx, y - h);
    ctx.lineTo(x - rx, y);
    ctx.ellipse(x, y, rx, ry, 0, Math.PI, 0, true);
    ctx.lineTo(x + rx, y - h);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ellipse(x, y - h, rx, ry, rgb(color, 1.12));
    occlude(u, v, radius * 1.7, radius * 1.7, z, z + h);
  }

  function chimney(u, v, h, options = {}) {
    const radius = options.radius || 0.045;
    cylinder(u, v, radius, h, options.color || hex('#9a5b4b'));
    const [x, y] = iso(u, v, h);
    const rx = radius * HW * 1.414;
    if (options.striped) {
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = k % 2 ? '#e9e6df' : '#b23a2e';
        ctx.fillRect(x - rx, y + k * 4 + 1, rx * 2, 4);
      }
    }
    ellipse(x, y, rx * 0.65, rx * 0.3, '#2a2523');
    if (options.smoke) layers.emitters.push({ x, y: y - 2, seed: random(), tone: options.smoke, size: options.puff || 1 });
  }

  /* ---------- Natur ---------- */
  function leafTree(u, v, size, color) {
    const [x, y] = iso(u, v);
    occlude(u, v, 0.13 * size, 0.13 * size, 3 * size, 16 * size);
    castBlob(u, v, 6.5 * size, 11 * size);
    ellipse(x + 1, y + 0.5, 4 * size, 1.8 * size, 'rgba(15,25,10,.3)');
    line([x, y], [x, y - 7 * size], '#5a4330', 1.7 * size);
    const crown = [[-3.2, -8.5, 4.2], [3.4, -9, 4.4], [0.5, -7.6, 4.6], [0, -12.8, 4.8], [-1.8, -11.4, 3.8]];
    for (const [dx, dy, r] of crown) dot(x + (dx + 0.9) * size, y + (dy + 0.9) * size, r * size, rgb(color, 0.68));
    for (const [dx, dy, r] of crown) dot(x + dx * size, y + dy * size, r * size * 0.88, rgb(color, 1));
    for (let k = 0; k < 16; k++) {
      const a = random() * Math.PI * 2, r = Math.sqrt(random()) * 5.6;
      const lx = x + Math.cos(a) * r * size, ly = y + (-10.5 + Math.sin(a) * r * 0.8) * size;
      const light = lx - x + (ly - y + 10.5 * size) < 0;
      dot(lx, ly, 0.85 * size, rgb(color, light ? 1.38 : 0.78));
    }
  }

  function pineTree(u, v, size, color) {
    const [x, y] = iso(u, v);
    occlude(u, v, 0.11 * size, 0.11 * size, 3 * size, 17 * size);
    castBlob(u, v, 5 * size, 13 * size);
    ellipse(x + 1, y + 0.5, 3.5 * size, 1.5 * size, 'rgba(15,25,10,.3)');
    line([x, y], [x, y - 5 * size], '#4c3827', 1.5 * size);
    for (let k = 0; k < 4; k++) {
      const base = y - (3 + k * 3.6) * size, half = (6.2 - k * 1.15) * size, tip = base - 7 * size;
      poly([[x - half, base], [x, tip], [x, base + 1.4 * size]], rgb(color, 0.98 + k * 0.06));
      poly([[x, base + 1.4 * size], [x, tip], [x + half, base]], rgb(color, 0.66 + k * 0.04));
    }
  }

  function tree(u, v, size) {
    if (random() < 0.3) pineTree(u, v, size, pick([[52, 82, 50], [44, 72, 46], [64, 90, 52]]));
    else leafTree(u, v, size, pick(LEAVES));
  }

  function bush(u, v, size = 1) {
    const [x, y] = iso(u, v);
    const color = pick(LEAVES);
    dot(x + 0.8, y - 1.2 * size, 2.5 * size, rgb(color, 0.7));
    dot(x - 0.3, y - 2 * size, 2.2 * size, rgb(color, 1.05));
    dot(x - 1, y - 2.8 * size, 0.9 * size, rgb(color, 1.4));
  }

  // Eine Reihe von Büschen als Hecke
  function hedge(u0, v0, u1, v1, count) {
    for (let k = 0; k < count; k++) {
      const t = k / (count - 1);
      bush(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t, 0.8);
    }
  }

  const CAR_PAINT = ['#b8362b', '#e8e8e4', '#2e5c9e', '#c9a227', '#33373d', '#6e7d86', '#4c7f58'].map(hex);

  function car(u, v, alongU, color = pick(CAR_PAINT)) {
    const w = alongU ? 0.15 : 0.08, d = alongU ? 0.08 : 0.15;
    box(u, v, w, d, 2.6, color, { z: 0.8, shadow: false });
    box(u - (alongU ? 0.012 : 0), v - (alongU ? 0 : 0.012), w * (alongU ? 0.55 : 0.86), d * (alongU ? 0.86 : 0.55), 2,
      [70, 92, 108], { z: 3.4, shadow: false, roof: color });
  }

  function label(x, y, text, color) {
    ctx.font = 'bold 5.4px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 4.5;
    ctx.fillStyle = rgb(color, 1);
    ctx.fillRect(x - w / 2, y - 4, w, 7.8);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x, y + 0.1);
  }

  /* ---------- Grundstücke ---------- */
  function lot(color, margin = 0.47) {
    flat();
    patch(-margin, -margin, margin, margin, color);
  }

  // Feine Sprenkel, damit Flächen nicht wie lackiert wirken
  function speckle(count, colors, reach = 0.45, size = 0.9) {
    for (let k = 0; k < count; k++) {
      const [x, y] = iso(between(-reach, reach), between(-reach, reach));
      ctx.fillStyle = pick(colors);
      ctx.fillRect(x, y, size, size * 0.7);
    }
  }

  function parkingBays(u0, v0, u1, v1, count) {
    patch(u0, v0, u1, v1, '#6c6d6f');
    for (let k = 0; k <= count; k++) {
      const u = u0 + ((u1 - u0) * k) / count;
      line(iso(u, v0), iso(u, v1), 'rgba(235,235,225,.65)', 0.5);
    }
  }

  const ZONE_COLORS = {
    [T.RES]: { tint: 'rgba(86,170,70,.30)', line: '#3d8a34', letter: 'W' },
    [T.COM]: { tint: 'rgba(64,126,210,.30)', line: '#2d66b0', letter: 'G' },
    [T.IND]: { tint: 'rgba(215,168,32,.32)', line: '#9c7408', letter: 'I' }
  };

  // Ausgewiesen, aber noch unbebaut: abgesteckte Parzelle
  function emptyPlot(type) {
    const style = ZONE_COLORS[type];
    lot('#a5966f', 0.45);
    speckle(70, ['#8d7d58', '#b9aa83', '#7d8a52'], 0.43);
    patch(-0.45, -0.45, 0.45, 0.45, style.tint);
    ctx.setLineDash([3.2, 2.2]);
    poly([iso(-0.45, -0.45), iso(0.45, -0.45), iso(0.45, 0.45), iso(-0.45, 0.45)], null, style.line, 1.1);
    ctx.setLineDash([]);
    for (const [u, v] of [[-0.45, -0.45], [0.45, -0.45], [0.45, 0.45], [-0.45, 0.45]]) {
      const [x, y] = iso(u, v);
      ctx.fillStyle = '#efe6cd';
      ctx.fillRect(x - 0.7, y - 3.5, 1.4, 3.5);
    }
    const [x, y] = iso(0, 0);
    ellipse(x, y, 7.5, 5.5, 'rgba(255,255,255,.82)');
    ctx.fillStyle = style.line;
    ctx.font = 'bold 8.5px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(style.letter, x, y + 0.5);
  }

  /* ---------- Öffentliche Gebäude ---------- */
  function coalPlant() {
    lot('#8d877b', 0.48);
    speckle(90, ['#77726a', '#9d968a']);
    patch(-0.47, 0.2, 0.0, 0.47, '#625d55');
    raised();
    chimney(-0.38, -0.36, 60, { smoke: 'dark', striped: true, radius: 0.055, puff: 1.35 });

    // Kühlturm mit eingezogener Taille
    const [x, y] = iso(0.18, -0.24);
    castBox(0.18, -0.24, 0.3, 0.3, 40);
    const g = ctx.createLinearGradient(x - 15, 0, x + 15, 0);
    g.addColorStop(0, '#c4c0b6');
    g.addColorStop(0.3, '#dedad0');
    g.addColorStop(1, '#85827b');
    ctx.beginPath();
    ctx.moveTo(x - 14.5, y);
    ctx.bezierCurveTo(x - 8, y - 20, x - 7.5, y - 28, x - 10.5, y - 41);
    ctx.lineTo(x + 10.5, y - 41);
    ctx.bezierCurveTo(x + 7.5, y - 28, x + 8, y - 20, x + 14.5, y);
    ctx.ellipse(x, y, 14.5, 6.5, 0, 0, Math.PI, false);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ellipse(x, y - 41, 10.5, 4.6, '#a9a59c');
    ellipse(x, y - 41, 8.8, 3.6, '#55524d');
    layers.emitters.push({ x, y: y - 42, seed: 0.3, tone: 'steam', size: 2.3 });

    block(0.04, 0.12, 0.62, 0.34, 21, BRICK[1], { from: 6, floors: 2, columns: 6, powered: true, wide: 0.42, tall: 0.82, frame: [205, 196, 180] }, { roof: [96, 94, 92] });
    box(0.04, 0.12, 0.4, 0.14, 4, [140, 142, 144], { z: 21 });
    box(0.36, 0.34, 0.18, 0.18, 9, CONCRETE[0], { roof: FLAT_ROOF });
    // Kohlehalde
    for (const [u, v, r] of [[-0.3, 0.32, 10], [-0.17, 0.37, 7], [-0.36, 0.22, 6]]) {
      const [px, py] = iso(u, v);
      poly([[px - r, py], [px - r * 0.2, py - r * 0.75], [px, py + r * 0.3]], '#34312e');
      poly([[px, py + r * 0.3], [px - r * 0.2, py - r * 0.75], [px + r, py]], '#1f1d1b');
    }
    line(iso(-0.3, 0.3, 7), iso(-0.2, 0.14, 19), '#767b80', 2.4);
  }

  // Windrad eines Windparks: höher, mit roten Streifen und Schotterwegen zu den Nachbarn
  function parkTurbine(powered, look) {
    flat();
    for (const [open, u0, v0, u1, v1] of [
      [look.east, 0, -0.07, 0.5, 0.07], [look.west, -0.5, -0.07, 0, 0.07],
      [look.south, -0.07, 0, 0.07, 0.5], [look.north, -0.07, -0.5, 0.07, 0]
    ]) {
      if (open) patch(u0, v0, u1, v1, '#c8bd9f');
    }
    ellipse(0, 0, 16, 8, '#b8b2a2');
    ellipse(0, -0.8, 12, 6, '#d2ccbc');
    raised();
    castBox(0, 0, 0.07, 0.07, 70);
    const g = ctx.createLinearGradient(-3.4, 0, 3.4, 0);
    g.addColorStop(0, '#e9ecec');
    g.addColorStop(0.4, '#ffffff');
    g.addColorStop(1, '#a7afb4');
    poly([[-3.2, 0], [3.2, 0], [1.4, -70], [-1.4, -70]], g);
    for (const z of [50, 58]) poly([[-2, -z], [2, -z], [1.9, -z - 3.4], [-1.9, -z - 3.4]], '#d0432f');
    box(0, 0, 0.12, 0.07, 4.2, [236, 238, 240], { z: 68, shadow: false });
    // Im Haupthaus der Anlage steht das Umspannwerk
    if (look.lead) {
      box(-0.28, 0.28, 0.26, 0.2, 9, [214, 216, 208]);
      box(-0.28, 0.28, 0.28, 0.22, 1.6, [70, 120, 92], { z: 9, shadow: false });
      for (const u of [0.1, 0.26]) box(u, 0.32, 0.1, 0.1, 7, [112, 124, 132]);
    }
  }

  function windSite(powered, variant, look) {
    if (look && look.tier) {
      parkTurbine(powered, look);
      return;
    }
    flat();
    ellipse(0, 0, 14, 7, '#a49d8c');
    ellipse(0, -0.8, 11, 5.4, '#bcb6a6');
    raised();
    castBox(0, 0, 0.06, 0.06, 52);
    const g = ctx.createLinearGradient(-3, 0, 3, 0);
    g.addColorStop(0, '#e9ecec');
    g.addColorStop(0.4, '#ffffff');
    g.addColorStop(1, '#a7afb4');
    poly([[-2.7, 0], [2.7, 0], [1.2, -52], [-1.2, -52]], g);
    box(0, 0, 0.1, 0.06, 3.6, [236, 238, 240], { z: 50.5, shadow: false });
  }

  function policeStation(powered) {
    lot('#aaa699', 0.47);
    parkingBays(-0.45, 0.18, 0.2, 0.45, 3);
    patch(0.22, 0.18, 0.45, 0.45, '#76914e');
    raised();
    const wall = hex('#d6d3c9');
    block(-0.02, -0.17, 0.74, 0.42, 20, wall, { from: 2, floors: 3, columns: 5, powered, frame: [60, 82, 128] }, { roof: FLAT_ROOF });
    const b = { u: -0.02, v: -0.17, w: 0.74, d: 0.42 };
    wallRect(b, 'L', 0, 1, 13.4, 15.4, '#2b4c94');
    wallRect(b, 'L', 0.42, 0.58, 0, 7, '#33475f');
    box(0.2, -0.2, 0.18, 0.2, 7, wall, { z: 20 });
    line(iso(-0.28, -0.2, 20), iso(-0.28, -0.2, 34), '#5b626b', 0.8);
    label(0, -33, 'POLIZEI', hex('#1f3f86'));
    car(-0.3, 0.3, false, [238, 240, 244]);
    car(-0.09, 0.3, false, [38, 72, 142]);
    line(iso(0.34, 0.26), iso(0.34, 0.26, 20), '#c9cdd1', 0.9);
    const [fx, fy] = iso(0.34, 0.26, 20);
    ctx.fillStyle = '#1b1b1b'; ctx.fillRect(fx, fy, 9, 2);
    ctx.fillStyle = '#b32b24'; ctx.fillRect(fx, fy + 2, 9, 2);
    ctx.fillStyle = '#e2b62e'; ctx.fillRect(fx, fy + 4, 9, 2);
    bush(0.4, 0.4);
  }

  function fireTruck(u, v) {
    const red = hex('#c32a1f');
    box(u, v - 0.03, 0.11, 0.2, 4.6, red, { z: 1.4, shadow: false });
    box(u, v + 0.11, 0.11, 0.08, 6.2, red, { z: 1.4, shadow: false, roof: [232, 232, 228] });
    wallRect({ u, v: v + 0.11, w: 0.11, d: 0.08 }, 'L', 0.12, 0.88, 4.6, 6.8, '#8fb4c4');
    line(iso(u - 0.025, v - 0.12, 7.2), iso(u - 0.025, v + 0.06, 7.2), '#d9dde0', 0.9);
    line(iso(u + 0.025, v - 0.12, 7.2), iso(u + 0.025, v + 0.06, 7.2), '#d9dde0', 0.9);
  }

  function fireStation(powered) {
    lot('#a8a294', 0.47);
    patch(-0.45, 0.06, 0.45, 0.47, '#85827c');
    line(iso(-0.45, 0.45), iso(0.45, 0.45), '#d9b53a', 1.2);
    raised();
    const wall = hex('#a9483a');
    box(-0.3, -0.3, 0.2, 0.2, 40, wall);
    const tower = { u: -0.3, v: -0.3, w: 0.2, d: 0.2, h: 40 };
    windows(tower, { from: 20, to: 36, floors: 3, columns: 1, powered });
    box(-0.3, -0.3, 0.23, 0.23, 2.4, [222, 214, 196], { z: 40, shadow: false });
    block(0.05, -0.16, 0.66, 0.4, 17, wall, null, { roof: FLAT_ROOF });
    const b = { u: 0.05, v: -0.16, w: 0.66, d: 0.4 };
    for (const t of [0.06, 0.52]) {
      wallRect(b, 'L', t - 0.02, t + 0.42, 0, 11.6, '#e7ddc8');
      wallRect(b, 'L', t, t + 0.4, 0, 10.6, '#7e2018');
      for (let z = 2; z < 10; z += 2.2) line(onWall(b, 'L', t, z), onWall(b, 'L', t + 0.4, z), 'rgba(255,255,255,.3)', 0.5);
    }
    wallRect(b, 'L', 0, 1, 13, 15.6, '#e7ddc8');
    windows(b, { from: 12.6, to: 16, floors: 1, columns: 0.1, powered });
    fireTruck(0.2, 0.24);
    label(6, -33, 'FEUERWEHR', hex('#8f231a'));
  }

  function school(powered) {
    lot('#b9ae93', 0.47);
    patch(0.02, 0.1, 0.45, 0.45, '#b2654a');
    poly([iso(0.06, 0.14), iso(0.41, 0.14), iso(0.41, 0.41), iso(0.06, 0.41)], null, 'rgba(255,255,255,.75)', 0.7);
    line(iso(0.235, 0.14), iso(0.235, 0.41), 'rgba(255,255,255,.75)', 0.7);
    const [cx, cy] = iso(0.235, 0.275);
    ctx.beginPath(); ctx.ellipse(cx, cy, 5, 2.5, 0, 0, Math.PI * 2); ctx.stroke();
    patch(-0.45, 0.32, -0.04, 0.45, '#729049');
    raised();
    const wall = hex('#d5a65c'), roof = hex('#84432f');
    const glazing = { floors: 2, columns: 6, powered, frame: [240, 234, 218], wide: 0.6, tall: 0.68 };
    block(0.02, -0.22, 0.78, 0.3, 17, wall, glazing);
    gable(0.02, -0.22, 0.78, 0.3, 17, 9, roof, wall, 'u');
    block(-0.25, 0.06, 0.28, 0.3, 15, wall, { ...glazing, columns: 3 });
    gable(-0.25, 0.06, 0.28, 0.3, 15, 8, roof, wall, 'v');
    const [x, y] = onWall({ u: -0.25, v: 0.06, w: 0.28, d: 0.3 }, 'L', 0.5, 17);
    dot(x, y, 2.8, '#f6f1e2');
    line([x, y], [x, y - 2], '#33302a', 0.6);
    line([x, y], [x + 1.5, y + 0.6], '#33302a', 0.6);
    label(3, -39, 'SCHULE', hex('#7a4d16'));
    tree(-0.36, 0.38, 0.7);
    tree(0.42, -0.04, 0.75);
    bush(-0.1, 0.4);
  }

  function park(variant) {
    lot('#5f8a3c', 0.49);
    speckle(110, ['#527c33', '#719c47', '#85a852'], 0.47);
    const kind = variant % 3;
    // geschwungener Weg quer durch den Park
    ctx.beginPath();
    const a = iso(-0.5, 0.02), m = iso(-0.1, 0.2), n = iso(0.1, -0.2), z = iso(0.5, -0.02);
    ctx.moveTo(a[0], a[1]);
    ctx.bezierCurveTo(m[0], m[1], n[0], n[1], z[0], z[1]);
    ctx.strokeStyle = '#cdbb92';
    ctx.lineWidth = 4;
    ctx.stroke();
    if (kind === 0) {
      ellipse(2, 6, 15, 6.6, '#b6a57e');
      ellipse(2, 6, 13.2, 5.6, '#4f8394');
      ellipse(-1, 5, 7, 2.2, 'rgba(210,235,240,.4)');
    } else if (kind === 1) {
      ellipse(0, 0, 11, 5.6, '#c4bda9');
      ellipse(0, -0.6, 7, 3.4, '#66a0b3');
    } else {
      for (const [u, v] of [[0.22, 0.24], [-0.24, -0.2]]) {
        const [x, y] = iso(u, v);
        ellipse(x, y, 8, 3.8, '#7d5f3d');
        for (let k = 0; k < 22; k++) dot(x + between(-6, 6), y + between(-2.4, 2.4), 0.8, pick(['#d9605f', '#ead560', '#e6e2f0', '#c670b8']));
      }
    }
    raised();
    if (kind === 1) {
      cylinder(0, 0, 0.03, 5, [196, 190, 176], { shadow: false });
      for (let k = -2; k <= 2; k++) line([0, -5], [k * 2.4, -9 + Math.abs(k) * 1.6], 'rgba(215,240,250,.85)', 0.8);
    }
    const spots = [[-0.3, -0.3], [0.05, -0.36], [0.34, -0.26], [-0.34, 0.26], [0.34, 0.3], [-0.1, 0.38]];
    for (const [u, v] of spots) if (random() < 0.75) tree(u + between(-0.04, 0.04), v + between(-0.04, 0.04), between(0.6, 0.95));
    box(-0.2, 0.14, 0.12, 0.04, 2, [128, 90, 56]);
    bush(0.24, 0.02);
  }

  function rubble() {
    lot('#82776a', 0.46);
    speckle(130, ['#5f564c', '#9c9285', '#463e36', '#a57b5e']);
    raised();
    const wall = pick([...BRICK, ...CONCRETE]);
    box(-0.22, -0.22, 0.3, 0.05, between(6, 12), wall);
    box(-0.35, -0.08, 0.05, 0.24, between(3, 8), wall);
    for (let k = 0; k < 14; k++) {
      box(between(-0.32, 0.34), between(-0.2, 0.34), between(0.05, 0.14), between(0.04, 0.11), between(1, 4.5),
        pick([[96, 88, 80], [142, 132, 118], [128, 82, 62], [66, 58, 50]]), { shadow: false });
    }
    line(iso(-0.1, 0.2, 2), iso(0.2, -0.05, 9), '#4a3426', 1.6);
  }

  function forest() {
    flat();
    speckle(40, ['rgba(40,60,24,.5)', 'rgba(110,130,60,.5)'], 0.4);
    raised();
    const trees = [];
    for (const [u, v] of [[-0.28, -0.28], [0.08, -0.3], [-0.3, 0.06], [0.02, 0.0], [0.3, -0.06], [-0.08, 0.3], [0.28, 0.28]]) {
      if (random() < 0.82) trees.push([u + between(-0.08, 0.08), v + between(-0.08, 0.08), between(0.62, 1.12)]);
    }
    const conifers = random() < 0.4;
    trees.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    for (const [u, v, size] of trees) {
      if (conifers && random() < 0.75) pineTree(u, v, size, pick([[50, 80, 48], [40, 68, 44], [60, 86, 50]]));
      else tree(u, v, size);
    }
  }

  /* ---------- Straßen ---------- */
  const LINKS = [[1, 0.5, 0], [2, -0.5, 0], [4, 0, 0.5], [8, 0, -0.5]];
  // Zwei benachbarte Anschlüsse ergeben eine Kurve um die Ecke dazwischen
  const CURVES = { 5: [0.5, 0.5, Math.PI], 6: [-0.5, 0.5, -Math.PI / 2], 9: [0.5, -0.5, Math.PI / 2], 10: [-0.5, -0.5, 0] };
  const ROAD_SIZES = {
    street: { asphalt: 0.29, walk: 0.41 },
    avenue: { asphalt: 0.41, walk: 0.485 }
  };

  // Ab hier wird in Kachel-Koordinaten gezeichnet (restore nicht vergessen)
  function onGround(z = 0) {
    ctx.save();
    ctx.translate(0, -z);
    ctx.transform(HW, HH, -HW, HH, 0, 0);
  }

  function roadSurface(links, half, color) {
    ctx.fillStyle = color;
    const curve = CURVES[links];
    if (curve) {
      const [u, v, start] = curve;
      ctx.beginPath();
      ctx.arc(u, v, 0.5 + half, start, start + Math.PI / 2);
      // Die Gehwege der Allee sind breiter als die halbe Kachel; ein negativer Radius bricht das Zeichnen ab
      ctx.arc(u, v, Math.max(0, 0.5 - half), start + Math.PI / 2, start, true);
      ctx.closePath();
      ctx.fill();
      return;
    }
    ctx.fillRect(-half, -half, half * 2, half * 2);
    const reach = 0.515; // etwas über den Rand, damit keine Fugen entstehen
    if (links & 1) ctx.fillRect(0, -half, reach, half * 2);
    if (links & 2) ctx.fillRect(-reach, -half, reach, half * 2);
    if (links & 4) ctx.fillRect(-half, 0, half * 2, reach);
    if (links & 8) ctx.fillRect(-half, -reach, half * 2, reach);
  }

  // Linie entlang des Straßenverlaufs, um `offset` zur Seite versetzt
  function along(links, offset) {
    const arms = LINKS.filter(([bit]) => links & bit).length;
    ctx.beginPath();
    if (CURVES[links]) {
      const [u, v, start] = CURVES[links];
      ctx.arc(u, v, 0.5 + offset, start, start + Math.PI / 2);
    } else if (arms <= 2) {
      if (links & 3) { ctx.moveTo(links & 2 ? -0.5 : -0.1, offset); ctx.lineTo(links & 1 ? 0.5 : 0.1, offset); }
      if (links & 12) { ctx.moveTo(offset, links & 8 ? -0.5 : -0.1); ctx.lineTo(offset, links & 4 ? 0.5 : 0.1); }
    }
    ctx.stroke();
  }

  function bridgeDeck(links) {
    for (const [u, v] of [[-0.2, 0.2], [0.2, -0.2]]) box(u, v, 0.12, 0.12, 5, [128, 122, 110]);
    box(0, 0, links & 3 ? 1.02 : 0.84, links & 12 ? 1.02 : 0.84, 2.2, [146, 140, 128], { z: 3 });
  }

  // Geländer an den Seiten ohne Anschluss
  function railings(links, z) {
    const sides = [
      [1, [0.46, -0.46], [0.46, 0.46]], [2, [-0.46, -0.46], [-0.46, 0.46]],
      [4, [-0.46, 0.46], [0.46, 0.46]], [8, [-0.46, -0.46], [0.46, -0.46]]
    ];
    for (const [bit, a, b] of sides) {
      if (links & bit) continue;
      for (let t = 0; t <= 1.001; t += 0.25) {
        const u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t;
        line(iso(u, v, z), iso(u, v, z + 5), '#8b9096', 0.8);
      }
      line(iso(a[0], a[1], z + 5), iso(b[0], b[1], z + 5), '#d4d8dc', 1.1);
    }
  }

  function streetLamp(u, v, z) {
    const [x, y] = iso(u, v, z);
    line([x, y], [x, y - 12], '#4c545c', 0.9);
    line([x, y - 12], [x + 2.6, y - 12.6], '#4c545c', 0.8);
    dot(x + 3, y - 12.3, 1.1, '#e9edf0');
    layers.lamps.push({ x: x + 3, y: y - 12.3, ground: y + 1 });
  }

  function road(links, bridge, variant, avenue, wide, leafy) {
    flat();
    const z = bridge ? 5 : 0;
    const { asphalt, walk } = ROAD_SIZES[avenue ? 'avenue' : 'street'];
    if (bridge) bridgeDeck(links);
    onGround(z);
    roadSurface(links, walk + 0.016, '#7d7a73');      // Randstreifen
    roadSurface(links, walk, '#bab6ab');              // Gehweg
    roadSurface(links, asphalt + 0.018, '#d3cfc4');   // Bordstein
    roadSurface(links, asphalt, '#55575b');           // Fahrbahn
    for (let k = 0; k < 26; k++) {
      const a = between(-0.26, 0.26), b = between(-0.26, 0.26);
      ctx.fillStyle = random() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.13)';
      ctx.fillRect(a, b, 0.03, 0.02);
    }

    const arms = LINKS.filter(([bit]) => links & bit);
    ctx.strokeStyle = 'rgba(236,232,210,.88)';
    ctx.lineWidth = 0.028;
    ctx.setLineDash([0.13, 0.11]);
    if (avenue) {
      along(links, -0.24);
      along(links, 0.24);
      ctx.setLineDash([]);
      if (arms.length <= 2) {
        // begrünter Mittelstreifen
        for (const [width, color] of [[0.13, '#d3cfc4'], [0.095, '#648a3c']]) {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          along(links, 0);
        }
      }
    } else {
      along(links, 0);
      ctx.setLineDash([]);
    }

    if (arms.length >= 3 && !wide) {
      // Zebrastreifen an jeder Einmündung
      ctx.fillStyle = 'rgba(238,236,226,.86)';
      const stripes = avenue ? 5 : 3;
      for (const [, u, v] of arms) {
        for (let k = -stripes; k <= stripes; k++) {
          const offset = k * 0.073;
          if (u) ctx.fillRect(u > 0 ? 0.33 : -0.47, offset - 0.022, 0.14, 0.044);
          else ctx.fillRect(offset - 0.022, v > 0 ? 0.33 : -0.47, 0.044, 0.14);
        }
      }
    } else if (variant % 4 === 0 && !avenue) {
      dot(0.1, 0.12, 0.045, '#45474a'); // Kanaldeckel
    }
    ctx.restore();

    if (bridge) railings(links, z);
    const straight = links === 3 || links === 12;
    // Laternen und Bäume stehen auf der hinteren Seite, damit Autos davor vorbeifahren
    const far = avenue ? -0.45 : -0.355;
    const spot = (t) => (links === 3 ? [t, far] : [far, t]);
    if (straight && !wide && variant % 2 === 0) {
      raised();
      streetLamp(...spot(0.08), z);
    }
    if (avenue && !bridge && straight) {
      raised();
      for (const t of [-0.25, 0.25]) leafTree(links === 3 ? t : 0, links === 3 ? 0 : t, 0.55, pick(LEAVES));
    }
    if (leafy && !bridge && straight && !wide) {
      raised();
      for (const t of [-0.3, 0.34]) leafTree(...spot(t), 0.52, pick(LEAVES));
    }
  }

  // Schwellen und Schienen entlang des Verlaufs
  function track(links, ballast) {
    const shape = links || 3;
    // Ein einzelner Anschluss wird zur geraden Strecke
    const open = (shape & 3) && !(shape & 12) ? 3 : (shape & 12) && !(shape & 3) ? 12 : shape;
    if (ballast) {
      roadSurface(open, 0.25, '#7b7266');
      roadSurface(open, 0.2, '#8e857a');
    }
    const sleeper = (u, v, du, dv) => {
      ctx.strokeStyle = '#54402f';
      ctx.lineWidth = 0.055;
      ctx.beginPath();
      ctx.moveTo(u - du * 0.17, v - dv * 0.17);
      ctx.lineTo(u + du * 0.17, v + dv * 0.17);
      ctx.stroke();
    };
    const rails = (part) => {
      for (const offset of [-0.095, 0.095]) {
        ctx.strokeStyle = '#4a4e53';
        ctx.lineWidth = 0.045;
        along(part, offset);
        ctx.strokeStyle = '#cfd5da';
        ctx.lineWidth = 0.018;
        along(part, offset);
      }
    };
    if (CURVES[open]) {
      const [u, v, start] = CURVES[open];
      for (let k = 0; k < 6; k++) {
        const a = start + ((k + 0.5) / 6) * (Math.PI / 2);
        sleeper(u + Math.cos(a) * 0.5, v + Math.sin(a) * 0.5, Math.cos(a), Math.sin(a));
      }
      rails(open);
      return;
    }
    for (let t = -0.43; t < 0.5; t += 0.145) {
      const middle = Math.abs(t) < 0.2;
      if ((open & 3) && ((t > 0 ? open & 1 : open & 2) || middle)) sleeper(t, 0, 0, 1);
      if ((open & 12) && ((t > 0 ? open & 4 : open & 8) || middle)) sleeper(0, t, 1, 0);
    }
    // Bei Weichen und Kreuzungen jede Richtung einzeln
    if (open & 3) rails(open & 3);
    if (open & 12) rails(open & 12);
  }

  function railway(links, bridge) {
    flat();
    const z = bridge ? 5 : 0;
    if (bridge) bridgeDeck(links);
    onGround(z);
    track(links, true);
    ctx.restore();
    if (bridge) railings(links, z);
  }

  function crossing(links, railLinks, bridge, variant) {
    road(links, bridge, variant, false, true);
    flat();
    onGround(bridge ? 5 : 0);
    track(railLinks, false);
    ctx.restore();
    raised();
    // Schranken mit Andreaskreuz
    const alongU = Boolean(railLinks & 3);
    for (const side of [-1, 1]) {
      const u = alongU ? side * 0.4 : side * 0.3, v = alongU ? side * 0.3 : side * 0.4;
      const [x, y] = iso(u, v);
      line([x, y], [x, y - 11], '#d9dde0', 1);
      line([x - 3, y - 13], [x + 3, y - 8], '#c62f24', 1.4);
      line([x + 3, y - 13], [x - 3, y - 8], '#c62f24', 1.4);
    }
  }

  /* ---------- Baustelle ---------- */
  function crane(u, v, h, reach) {
    const [x, y] = iso(u, v);
    castBox(u, v, 0.05, 0.05, h);
    line([x - 1.4, y], [x - 1.4, y - h], '#d9a21c', 0.9);
    line([x + 1.4, y], [x + 1.4, y - h], '#d9a21c', 0.9);
    for (let z = 0; z < h - 4; z += 5) line([x - 1.4, y - z], [x + 1.4, y - z - 5], '#c8941a', 0.6);
    const tip = [x + 28 * reach, y - h - 3];
    line([x - 9 * reach, y - h + 2], tip, '#e2ac20', 1.6);
    line([x, y - h - 8], tip, '#8d6a14', 0.5);
    line([x, y - h - 8], [x - 9 * reach, y - h + 2], '#8d6a14', 0.5);
    line([x, y - h], [x, y - h - 8], '#d9a21c', 1.2);
    ctx.fillStyle = '#6b6f74';
    ctx.fillRect(x - 10 * reach, y - h, 4, 4);
    line([tip[0] - 7, tip[1] + 1], [tip[0] - 7, tip[1] + 16], '#555a60', 0.5);
    ctx.fillStyle = '#9a6e4a';
    ctx.fillRect(tip[0] - 10, tip[1] + 16, 6, 3);
  }

  // Rohbau mit Gerüst; je höher die Stufe, desto größer. `size` in Feldern.
  function site(level, size) {
    const half = size / 2;
    flat();
    patch(-half + 0.04, -half + 0.04, half - 0.04, half - 0.04, '#a08a66');
    speckle(70 * size, ['#8a7553', '#b8a37c', '#6f5d42'], half - 0.08);
    patch(-half * 0.2, half * 0.35, half * 0.7, half - 0.04, '#7d6a4c');
    raised();
    const width = (size - 1) + 0.56, depth = width * 0.8;
    const floors = size > 1 ? 3 : [1, 1, 2, 4, 6, 9, 12][level];
    const storey = 6;
    box(-0.06, -0.08, width + 0.04, depth + 0.04, 2, [150, 146, 136]);
    for (let f = 0; f < floors; f++) {
      const z = 2 + f * storey;
      for (const u of [-0.5, -0.17, 0.17, 0.5]) {
        for (const v of [-0.5, 0, 0.5]) {
          line(iso(u * width - 0.06, v * depth - 0.08, z), iso(u * width - 0.06, v * depth - 0.08, z + storey), '#8f8b82', 1.3);
        }
      }
      if (f < floors - 1) box(-0.06, -0.08, width, depth, 1.2, [184, 180, 170], { z: z + storey - 1.2 });
    }
    // Gerüst an der Vorderseite
    const top = 2 + floors * storey, front = depth / 2 - 0.03;
    for (let t = 0; t <= 1.001; t += 0.2) {
      const u = -0.06 - width / 2 + width * t;
      line(iso(u, front), iso(u, front, top), '#c79a4a', 0.7);
    }
    for (let z = storey; z <= top; z += storey) {
      line(iso(-0.06 - width / 2, front, z), iso(-0.06 + width / 2, front, z), '#d9ab55', 1);
    }
    // Material und Maschinen
    for (let k = 0; k < 3 * size; k++) {
      box(between(-half + 0.14, half - 0.14), between(half - 0.2, half - 0.08), 0.09, 0.07, between(2, 4),
        pick([[178, 120, 78], [150, 150, 150], [190, 160, 100]]), { shadow: false });
    }
    if (floors >= 2 || size > 1) {
      crane(-half + 0.16, half - 0.34, top + 20, size > 1 ? 1.3 : 0.9);
    } else {
      box(0.28, 0.22, 0.18, 0.1, 5, [218, 164, 40]);
      line(iso(0.28, 0.22, 6), iso(0.4, 0.34, 11), '#c8941f', 1.8);
      line(iso(0.4, 0.34, 11), iso(0.42, 0.38, 3), '#c8941f', 1.4);
    }
  }

  /* ---------- Auswahl ---------- */
  // Zeichner für einzelne Gebäude; art-civic.js ergänzt weitere
  const civic = {
    [T.COAL]: coalPlant, [T.WIND]: windSite, [T.POLICE]: policeStation,
    [T.FIRE]: fireStation, [T.SCHOOL]: school, [T.PARK]: (powered, variant) => park(variant)
  };

  /*
   * target: { ground, solid, shadows: [], emitters: [] }; Lichter und Laternen kommen dazu
   * what:   { kind, type, level, design, powered, links, railLinks, bridge, avenue, variant, size,
   *           solar, greenRoof, leafy, look, stage }
   */
  function paint(target, what) {
    layers = target;
    layers.solids = [];
    layers.lights = [];
    layers.lamps = [];
    layers.deco = { solar: Boolean(what.solar), green: Boolean(what.greenRoof) };
    const { kind, type, level, powered, variant } = what;
    random = seeded((variant + 1) * 7919 + (type || 0) * 131 + (level || 0) * 17 + (what.design || 0) * 53);
    flat();
    if (kind === 'road') road(what.links, what.bridge, variant, what.avenue, what.wide, what.leafy);
    else if (kind === 'rail') railway(what.links, what.bridge);
    else if (kind === 'crossing') crossing(what.links, what.railLinks, what.bridge, variant);
    else if (kind === 'forest') forest();
    else if (kind === 'rubble') rubble();
    else if (kind === 'site') site(level, what.size);
    else if (kind === 'civic') civic[type](powered, variant, what.look, what.stage || 0);
    else if (level === 0) emptyPlot(type);
    else root.ArtZones.design(type, level, what.design).paint(powered);
    if (kind === 'zone' && level && (layers.deco.solar || layers.deco.green)) decorateRoofs();
    layers.lights = layers.lights.filter((l) => !hidden(l.from, l.u, l.v, l.z));
  }

  // Werkzeugkasten für die anderen Zeichen-Dateien
  const kit = {
    HW, HH, BRICK, PLASTER, CONCRETE, TILE_ROOF, FLAT_ROOF, GLASS, LEAVES,
    flat, raised, pick, between, rgb, hex, iso, poly, line, dot, ellipse, patch, gradient, onGround,
    castBox, castBlob, box, onWall, wallRect, windows, block, curtain, gable, cylinder, chimney,
    leafTree, pineTree, tree, bush, hedge, car, label, lot, speckle, parkingBays, crane, track,
    occlude, glow, streetLamp,
    get ctx() { return ctx; },
    random: () => random(),
    emit(emitter) { layers.emitters.push(emitter); }
  };

  root.Art = { paint, kit, civic };
})(window);
