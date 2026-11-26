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
        for (let k = 0; k < h / 7; k++) {
          const t = Math.floor(random() * 5) * 0.2, level = 4.2 * Math.floor(random() * (h / 4.2 - 1));
          wallRect(b, side, t + 0.03, t + 0.17, z + level + 0.8, z + level + 3.6, rgb([240, 220, 160], dim, 0.75));
        }
      }
    }
  }

  // Satteldach; der First läuft entlang u oder v
  function gable(u, v, w, d, base, rise, color, wall, axis = 'u') {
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
    } else {
      const r0 = iso(u, v0 - o, base + rise), r1 = iso(u, v1 + o, base + rise);
      poly([iso(u0 - o, v0 - o, base), iso(u0 - o, v1 + o, base), r1, r0], rgb(color, 1.12));
      poly([iso(u0, v1, base), iso(u1, v1, base), iso(u, v1, base + rise)], rgb(wall, 0.97));
      const a = iso(u1 + o, v1 + o, base - 0.5), b = iso(u1 + o, v0 - o, base - 0.5);
      poly([a, b, r0, r1], rgb(color, 0.76));
      courses(a, b, r1, r0);
      line(r0, r1, rgb(color, 1.4), 0.8);
    }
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

  /* ---------- Wohnen ---------- */
  function cottage(u, v, w, d, axis) {
    const wall = pick(random() < 0.3 ? BRICK : PLASTER);
    const roof = pick(TILE_ROOF);
    const h = between(8, 10);
    box(u, v, w, d, h, wall);
    const b = { u, v, w, d, h };
    const doorSide = axis === 'u' ? 'L' : 'R';
    const otherSide = axis === 'u' ? 'R' : 'L';
    wallRect(b, doorSide, 0.42, 0.58, 0, 5.4, rgb(pick([[104, 66, 44], [58, 82, 96], [110, 40, 34]])));
    for (const t of [0.1, 0.68]) {
      wallRect(b, doorSide, t - 0.015, t + 0.235, 2.4, 6.6, '#f2efe6');
      wallRect(b, doorSide, t, t + 0.22, 2.9, 6.1, '#46607a');
    }
    wallRect(b, otherSide, 0.3, 0.7, 2.9, 6.3, rgb([58, 76, 96], otherSide === 'R' ? 0.85 : 1.1));
    gable(u, v, w, d, h, between(6.5, 8.5), roof, wall, axis);
    box(u + (axis === 'u' ? -w * 0.25 : -0.02), v + (axis === 'u' ? -0.02 : -d * 0.25), 0.045, 0.045, 7, pick(BRICK), { z: h + 2, shadow: false });
  }

  function houses() {
    lot('#6f9143', 0.47);
    speckle(60, ['#5f8238', '#82a350', '#97ab5c']);
    patch(-0.47, 0.04, 0.47, 0.11, '#b7ad99');          // Gartenweg
    patch(0.2, 0.11, 0.34, 0.47, '#9d9992');            // Einfahrt
    patch(-0.4, 0.34, -0.1, 0.44, '#8c6f4a');           // Beet
    speckle(14, ['#d96f6f', '#e8d35e', '#ffffff'], 0.4, 1.2);
    raised();
    hedge(-0.45, -0.45, 0.45, -0.45, 12);
    const aw = between(0.3, 0.36), ad = between(0.24, 0.28);
    cottage(-0.2, -0.2, aw, ad, 'u');
    tree(between(0.24, 0.34), between(-0.32, -0.2), between(0.75, 0.95));
    if (random() < 0.6) tree(-0.36, 0.2, between(0.6, 0.8));
    cottage(0.06, 0.24, between(0.22, 0.26), between(0.28, 0.32), 'v');
    if (random() < 0.7) car(0.27, 0.37, false);
    hedge(0.46, -0.4, 0.46, 0.02, 5);
  }

  function apartments(powered) {
    lot('#7a9150', 0.47);
    patch(-0.47, 0.2, 0.47, 0.47, '#aaa597');
    patch(-0.08, -0.05, 0.14, 0.47, '#bdb7a6');
    speckle(40, ['#66853f', '#8ea45a']);
    raised();
    const wall = pick(random() < 0.5 ? BRICK : PLASTER);
    const roof = pick(TILE_ROOF);
    const h = 23 + Math.floor(between(0, 7));
    const glazing = { floors: 4, columns: 4, powered, frame: [232, 228, 216] };
    // hinterer Flügel
    block(-0.04, -0.27, 0.78, 0.3, h, wall, glazing);
    if (random() < 0.6) gable(-0.04, -0.27, 0.78, 0.3, h, 8, roof, wall, 'u');
    else {
      box(-0.04, -0.27, 0.72, 0.25, 1.6, FLAT_ROOF, { z: h, shadow: false });
      box(0.14, -0.28, 0.13, 0.1, 4, CONCRETE[1], { z: h + 1.6 });
    }
    // seitlicher Flügel
    const side = h - Math.floor(between(3, 8));
    block(-0.3, 0.1, 0.26, 0.42, side, wall, { floors: 3, columns: 3, powered, frame: [232, 228, 216] });
    box(-0.3, 0.1, 0.22, 0.38, 1.4, FLAT_ROOF, { z: side, shadow: false });
    const b = { u: -0.04, v: -0.27, w: 0.78, d: 0.3 };
    for (let floor = 1; floor < 4; floor++) {
      for (const t of [0.5, 0.76]) wallRect(b, 'L', t, t + 0.17, floor * (h / 4) - 0.8, floor * (h / 4) + 1.6, 'rgba(240,238,230,.88)');
    }
    wallRect(b, 'L', 0.38, 0.47, 0, 6, '#4a3a30');
    tree(0.26, 0.04, 0.85);
    tree(0.34, 0.2, 0.65);
    hedge(-0.12, 0.45, -0.42, 0.45, 6);
    car(0.28, 0.36, true);
    if (random() < 0.6) car(0.28, 0.25, true);
  }

  function residentialTower(powered) {
    lot('#aca797', 0.47);
    patch(-0.45, 0.28, -0.1, 0.45, '#6f8c46');
    patch(0.3, -0.45, 0.45, 0.1, '#6f8c46');
    raised();
    const wall = pick([...PLASTER, ...CONCRETE, ...BRICK]);
    const h = 54 + Math.floor(between(0, 26));
    const floors = Math.round(h / 6);
    block(0, 0, 0.7, 0.66, 8, CONCRETE[1], { floors: 1, columns: 5, powered, wide: 0.82, tall: 0.7 });
    block(-0.05, -0.05, 0.56, 0.5, h - 8, wall, { floors, columns: 4, powered, wide: 0.52 }, { z: 8 });
    const b = { u: -0.05, v: -0.05, w: 0.56, d: 0.5 };
    const balcony = random() < 0.5 ? [236, 234, 226] : [110, 124, 132];
    for (let f = 1; f < floors; f++) {
      const z = 8 + f * ((h - 8) / floors);
      wallRect(b, 'L', 0.3, 0.7, z - 1.1, z + 1.2, rgb(balcony, 1, 0.92));
      line(onWall(b, 'R', 0, z), onWall(b, 'R', 1, z), 'rgba(0,0,0,.18)', 0.5);
    }
    box(-0.05, -0.05, 0.5, 0.44, 1.8, FLAT_ROOF, { z: h, shadow: false });
    box(-0.12, -0.1, 0.2, 0.18, 6, wall, { z: h + 1.8 });
    cylinder(0.08, 0.06, 0.05, 5, [150, 118, 90], { z: h + 3, shadow: false });
    if (random() < 0.5) line(iso(-0.12, -0.1, h + 8), iso(-0.12, -0.1, h + 19), '#59606a', 0.8);
    bush(-0.36, 0.36);
    tree(0.38, -0.3, 0.7);
    tree(-0.2, 0.4, 0.6);
  }

  /* ---------- Gewerbe ---------- */
  function shops(powered) {
    lot('#a9a496', 0.47);
    parkingBays(-0.45, 0.2, 0.45, 0.45, 6);
    raised();
    const wall = pick(random() < 0.5 ? BRICK : PLASTER);
    const accent = pick([[168, 48, 42], [38, 104, 148], [196, 128, 28], [52, 120, 80], [92, 62, 112]]);
    const h = 12 + Math.floor(between(0, 4));
    block(-0.03, -0.14, 0.76, 0.48, h, wall, null, { roof: FLAT_ROOF });
    const b = { u: -0.03, v: -0.14, w: 0.76, d: 0.48, h };
    for (let k = 0; k < 3; k++) {
      const t = 0.05 + k * 0.32;
      wallRect(b, 'L', t, t + 0.26, 0.8, 6.4, powered ? '#a9cbd6' : '#3b4752');
      wallRect(b, 'L', t + 0.11, t + 0.14, 0.8, 6.4, '#38424c');
    }
    wallRect(b, 'L', 0.04, 0.96, h - 3.6, h - 0.8, rgb(accent));
    for (let k = 0; k < 10; k++) {
      const t = 0.03 + k * 0.094;
      const a = onWall(b, 'L', t, 7.6), c = onWall(b, 'L', t + 0.094, 7.6);
      poly([a, c, [c[0] - 3.4, c[1] + 4.2], [a[0] - 3.4, a[1] + 4.2]], k % 2 ? '#eee9dc' : rgb(accent, 1.12));
    }
    windows(b, { from: 3, to: h - 3, floors: 1, columns: 0.1, powered });
    for (let k = 0; k < 3; k++) box(between(-0.3, 0.24), between(-0.3, 0.0), 0.1, 0.09, 2.6, [176, 180, 182], { z: h, shadow: false });
    for (let k = 0; k < 4; k++) if (random() < 0.55) car(-0.37 + k * 0.215, 0.33, false);
    bush(0.42, -0.1);
    bush(0.42, 0.04);
  }

  function offices(powered) {
    lot('#b2ada0', 0.47);
    patch(-0.45, 0.3, 0.45, 0.45, '#98948a');
    raised();
    const h = 30 + Math.floor(between(0, 12));
    if (random() < 0.5) {
      curtain(-0.03, -0.05, 0.62, 0.58, h, pick(GLASS), 0, powered);
      box(-0.03, -0.05, 0.54, 0.5, 2, [118, 122, 126], { z: h, shadow: false });
    } else {
      const wall = pick([...BRICK, ...CONCRETE]);
      block(-0.03, -0.05, 0.64, 0.58, h, wall, { from: 7, floors: Math.round((h - 8) / 6), columns: 5, powered, frame: [222, 216, 200] });
      windows({ u: -0.03, v: -0.05, w: 0.64, d: 0.58, h }, { from: 0, to: 7, floors: 1, columns: 4, powered, wide: 0.84, tall: 0.8 });
      box(-0.03, -0.05, 0.67, 0.61, 1.8, wall, { z: h, shadow: false, roof: FLAT_ROOF });
    }
    box(-0.12, -0.12, 0.2, 0.18, 5, [160, 164, 168], { z: h + 1.8 });
    box(0.12, 0.04, 0.12, 0.1, 3, [186, 188, 190], { z: h + 1.8, shadow: false });
    tree(-0.32, 0.38, 0.6);
    tree(0.4, -0.02, 0.6);
    bush(0.05, 0.38);
    bush(0.18, 0.38);
  }

  function skyscraper(powered) {
    lot('#b8b3a6', 0.47);
    patch(-0.47, 0.34, 0.47, 0.47, '#8f8b82');
    raised();
    const h = 78 + Math.floor(between(0, 28));
    const glass = pick(GLASS);
    const stone = pick(PLASTER);
    const lower = Math.round(h * 0.62), upper = Math.round(h * 0.28), crown = h - lower - upper;
    block(0, -0.02, 0.7, 0.64, 9, stone, { floors: 1, columns: 5, powered, wide: 0.85, tall: 0.75 });
    if (random() < 0.65) {
      curtain(-0.02, -0.04, 0.54, 0.5, lower - 9, glass, 9, powered);
      curtain(-0.04, -0.06, 0.4, 0.38, upper, glass, lower, powered);
      curtain(-0.05, -0.07, 0.24, 0.22, crown, glass, lower + upper, powered);
    } else {
      const glazing = (z, height) => ({ from: 1, to: height, floors: Math.round(height / 5), columns: 5, powered, wide: 0.55, tall: 0.75 });
      block(-0.02, -0.04, 0.54, 0.5, lower - 9, stone, glazing(9, lower - 9), { z: 9 });
      block(-0.04, -0.06, 0.4, 0.38, upper, stone, glazing(lower, upper), { z: lower });
      block(-0.05, -0.07, 0.24, 0.22, crown, stone, glazing(lower + upper, crown), { z: lower + upper });
    }
    line(iso(-0.05, -0.07, h), iso(-0.05, -0.07, h + 15), '#6a717b', 0.9);
    dot(...iso(-0.05, -0.07, h + 15), 1, '#d8483a');
    tree(0.4, 0.2, 0.55);
    tree(-0.4, 0.4, 0.55);
    bush(0.1, 0.42);
  }

  /* ---------- Industrie ---------- */
  const SHEDS = ['#a7aaa4', '#8e9aa2', '#b3a58c', '#9c8a7e'].map(hex);
  const CONTAINERS = ['#a4442f', '#2f6382', '#bd8a22', '#557a4a', '#7d7f84'].map(hex);

  function container(u, v, z = 0) {
    const color = pick(CONTAINERS);
    box(u, v, 0.2, 0.09, 5, color, { z });
    const b = { u, v, w: 0.2, d: 0.09 };
    for (let t = 0.12; t < 0.95; t += 0.14) line(onWall(b, 'L', t, z + 0.6), onWall(b, 'L', t, z + 4.4), 'rgba(0,0,0,.25)', 0.5);
  }

  function gates(b, count, powered) {
    for (let k = 0; k < count; k++) {
      const t = 0.08 + k * (0.9 / count);
      wallRect(b, 'L', t, t + 0.18, 0, 7, '#55585c');
      for (let z = 1.2; z < 7; z += 1.5) line(onWall(b, 'L', t, z), onWall(b, 'L', t + 0.18, z), 'rgba(220,220,220,.35)', 0.5);
    }
    windows({ ...b, z: 0 }, { from: b.h - 5, to: b.h - 1, floors: 1, columns: 6, powered, wide: 0.7, tall: 0.8 });
  }

  function industryYard() {
    lot('#918a7c', 0.47);
    speckle(90, ['#7c766a', '#a39c8d', '#6c675d']);
    patch(-0.47, 0.24, 0.47, 0.47, '#77746d');
    patch(-0.1, 0.3, 0.18, 0.42, 'rgba(40,36,30,.28)');
    raised();
  }

  function workshop(powered) {
    industryYard();
    const color = pick(SHEDS);
    chimney(-0.32, -0.3, 26, { smoke: powered ? 'grey' : null });
    block(0.02, -0.16, 0.6, 0.38, 12, color, null);
    const b = { u: 0.02, v: -0.16, w: 0.6, d: 0.38, h: 12 };
    gates(b, 3, powered);
    gable(0.02, -0.16, 0.6, 0.38, 12, 5, [112, 116, 118], color, 'u');
    container(-0.26, 0.2);
    if (random() < 0.6) container(-0.26, 0.2, 5);
    container(0.06, 0.2);
    for (let k = 0; k < 5; k++) box(0.28 + (k % 2) * 0.1, 0.1 + Math.floor(k / 2) * 0.09, 0.07, 0.07, 3.4, [150, 116, 76]);
    if (random() < 0.7) car(0.1, 0.38, true, [226, 190, 60]);
  }

  function sawtoothHall(u, v, w, d, h, color, powered) {
    block(u, v, w, d, h, color, null, { roof: [100, 102, 104] });
    gates({ u, v, w, d, h }, 3, powered);
    const teeth = 4, step = w / teeth;
    for (let k = 0; k < teeth; k++) {
      const a = u - w / 2 + k * step, b = a + step;
      poly([iso(a, v - d / 2, h), iso(a, v + d / 2, h), iso(b, v + d / 2, h + 7), iso(b, v - d / 2, h + 7)], rgb([134, 138, 140], 1.08));
      poly([iso(b, v + d / 2, h), iso(b, v - d / 2, h), iso(b, v - d / 2, h + 7), iso(b, v + d / 2, h + 7)], powered ? '#7f9dab' : '#414c56');
      poly([iso(a, v + d / 2, h), iso(b, v + d / 2, h), iso(b, v + d / 2, h + 7)], rgb(color, 0.95));
      line(iso(b, v - d / 2, h + 7), iso(b, v + d / 2, h + 7), 'rgba(255,255,255,.35)', 0.6);
    }
  }

  function factory(powered) {
    industryYard();
    const color = pick([...SHEDS, ...BRICK]);
    chimney(-0.34, -0.32, 42, { smoke: powered ? 'grey' : null, striped: random() < 0.5 });
    sawtoothHall(0.04, -0.14, 0.62, 0.42, 13, color, powered);
    cylinder(-0.3, 0.2, 0.1, 13, [188, 190, 186]);
    container(0.0, 0.22);
    container(0.24, 0.22);
    if (random() < 0.5) container(0.12, 0.22, 5);
    car(0.3, 0.39, true, [222, 222, 214]);
  }

  function plant(powered) {
    industryYard();
    chimney(-0.36, -0.36, 56, { smoke: powered ? 'dark' : null, striped: true, radius: 0.05 });
    chimney(-0.16, -0.38, 44, { smoke: powered ? 'grey' : null });
    sawtoothHall(0.12, -0.22, 0.56, 0.34, 17, pick([...SHEDS, ...BRICK]), powered);
    cylinder(-0.3, -0.06, 0.1, 25, [200, 200, 194]);
    cylinder(-0.3, 0.2, 0.1, 25, [186, 188, 184]);
    for (const v of [-0.06, 0.2]) {
      const [x, y] = iso(-0.3, v, 25);
      ellipse(x, y - 1.6, 3.4, 1.7, '#8e9296');
    }
    block(0.12, 0.12, 0.3, 0.2, 10, pick(CONCRETE), { floors: 1, columns: 4, powered });
    line(iso(-0.3, 0.2, 17), iso(0, 0.12, 9), '#6f757a', 2);
    line(iso(-0.3, -0.06, 19), iso(0.0, -0.18, 14), '#7d8388', 2);
    cylinder(0.38, 0.12, 0.07, 9, [158, 92, 70]);
    container(0.08, 0.36);
    container(0.31, 0.36);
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

  function windSite() {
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
  const ASPHALT = 0.29;
  const WALK = 0.41;

  function roadSurface(links, half, color) {
    ctx.fillStyle = color;
    const curve = CURVES[links];
    if (curve) {
      const [u, v, start] = curve;
      ctx.beginPath();
      ctx.arc(u, v, 0.5 + half, start, start + Math.PI / 2);
      ctx.arc(u, v, 0.5 - half, start + Math.PI / 2, start, true);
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

  function road(links, bridge, variant) {
    flat();
    const z = bridge ? 5 : 0;
    if (bridge) {
      for (const [u, v] of [[-0.2, 0.2], [0.2, -0.2]]) box(u, v, 0.12, 0.12, 5, [128, 122, 110]);
      box(0, 0, links & 3 ? 1.02 : 0.84, links & 12 ? 1.02 : 0.84, 2.2, [146, 140, 128], { z: 3 });
    }
    ctx.save();
    ctx.translate(0, -z);
    ctx.transform(HW, HH, -HW, HH, 0, 0); // ab hier wird in Kachel-Koordinaten gezeichnet
    roadSurface(links, WALK + 0.016, '#7d7a73');   // Randstreifen
    roadSurface(links, WALK, '#bab6ab');           // Gehweg
    roadSurface(links, ASPHALT + 0.018, '#d3cfc4'); // Bordstein
    roadSurface(links, ASPHALT, '#55575b');        // Fahrbahn
    for (let k = 0; k < 26; k++) {
      const a = between(-0.26, 0.26), b = between(-0.26, 0.26);
      ctx.fillStyle = random() < 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.13)';
      ctx.fillRect(a, b, 0.03, 0.02);
    }

    const arms = LINKS.filter(([bit]) => links & bit);
    ctx.strokeStyle = 'rgba(236,232,210,.88)';
    ctx.lineWidth = 0.028;
    ctx.setLineDash([0.13, 0.11]);
    ctx.beginPath();
    if (CURVES[links]) {
      const [u, v, start] = CURVES[links];
      ctx.arc(u, v, 0.5, start, start + Math.PI / 2);
    } else if (arms.length <= 2) {
      if (links & 3) { ctx.moveTo(links & 2 ? -0.5 : -0.1, 0); ctx.lineTo(links & 1 ? 0.5 : 0.1, 0); }
      if (links & 12) { ctx.moveTo(0, links & 8 ? -0.5 : -0.1); ctx.lineTo(0, links & 4 ? 0.5 : 0.1); }
    }
    ctx.stroke();
    ctx.setLineDash([]);

    if (arms.length >= 3) {
      // Zebrastreifen an jeder Einmündung
      ctx.fillStyle = 'rgba(238,236,226,.86)';
      for (const [, u, v] of arms) {
        for (let k = -3; k <= 3; k++) {
          const offset = k * 0.075;
          if (u) ctx.fillRect(u > 0 ? 0.33 : -0.47, offset - 0.022, 0.14, 0.044);
          else ctx.fillRect(offset - 0.022, v > 0 ? 0.33 : -0.47, 0.044, 0.14);
        }
      }
    } else if (variant % 4 === 0) {
      dot(0.1, 0.12, 0.045, '#45474a'); // Kanaldeckel
    }
    ctx.restore();

    if (bridge) {
      // Geländer an den Seiten ohne Anschluss
      const rails = [[1, [0.46, -0.46], [0.46, 0.46]], [2, [-0.46, -0.46], [-0.46, 0.46]], [4, [-0.46, 0.46], [0.46, 0.46]], [8, [-0.46, -0.46], [0.46, -0.46]]];
      for (const [bit, a, b] of rails) {
        if (links & bit) continue;
        for (let t = 0; t <= 1.001; t += 0.25) {
          const u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t;
          line(iso(u, v, z), iso(u, v, z + 5), '#8b9096', 0.8);
        }
        line(iso(a[0], a[1], z + 5), iso(b[0], b[1], z + 5), '#d4d8dc', 1.1);
      }
    }
  }

  /* ---------- Auswahl ---------- */
  const SERVICES = { [T.COAL]: coalPlant, [T.WIND]: windSite, [T.POLICE]: policeStation, [T.FIRE]: fireStation, [T.SCHOOL]: school };
  const ZONES = {
    [T.RES]: [houses, apartments, residentialTower],
    [T.COM]: [shops, offices, skyscraper],
    [T.IND]: [workshop, factory, plant]
  };

  /*
   * target: { ground, solid, shadows: [], emitters: [] }
   * what:   { kind, type, level, powered, links, bridge, variant }
   */
  function paint(target, what) {
    layers = target;
    const { kind, type, level, powered, variant } = what;
    random = seeded((variant + 1) * 7919 + (type || 0) * 131 + (level || 0) * 17);
    flat();
    if (kind === 'road') road(what.links, what.bridge, variant);
    else if (kind === 'forest') forest();
    else if (kind === 'park') park(variant);
    else if (kind === 'rubble') rubble();
    else if (kind === 'service') SERVICES[type](powered);
    else if (level === 0) emptyPlot(type);
    else ZONES[type][level - 1](powered);
  }

  root.Art = { paint };
})(window);
