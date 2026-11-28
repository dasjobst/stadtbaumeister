/* Stadtbaumeister – Großanlagen: Werden gleiche Gebäude zusammengelegt, bauen sie sich um.
 *
 * Eines wird zum Haupthaus (`look.lead`), die übrigen werden Flügel mit eigener Aufgabe.
 * Wo die Anlage weitergeht (`look.east`, `west`, `north`, `south`), laufen Hallen, Wege,
 * Startbahn oder Kai bis genau an die Grundstücksgrenze und treffen dort auf das Gegenstück.
 *
 * (0, 0) ist die Mitte des Grundstücks. u wächst nach Osten, v nach Süden.
 */
(function (root) {
  'use strict';
  const { T } = root.Sim;
  const K = root.Art.kit;
  const {
    flat, raised, pick, between, hex, iso, poly, line, dot, ellipse, patch,
    box, onWall, wallRect, block, curtain, gable, cylinder, chimney, tree, bush, car, speckle, parkingBays
  } = K;

  // Bis wohin reicht etwas auf einer Seite? Bis an die Grenze, wenn die Anlage dort weitergeht
  const span = (look, half, inner) => [look.west ? -half : -inner, look.east ? half : inner];

  // Boden über das ganze Grundstück; an offenen Seiten bleibt ein schmaler Rand
  function ground(look, half, color, speckles) {
    flat();
    const edge = half - 0.03;
    patch(look.west ? -half : -edge, look.north ? -half : -edge, look.east ? half : edge, look.south ? half : edge, color);
    if (speckles) speckle(30 * half * half * 4, speckles, edge - 0.04);
  }

  // Kuppel auf der Höhe z
  function dome(u, v, r, z, color) {
    const [x, y] = iso(u, v, z);
    const g = K.ctx.createRadialGradient(x - r * 0.4, y - r * 0.7, 1, x, y - r * 0.2, r * 1.3);
    g.addColorStop(0, K.rgb(color, 1.5));
    g.addColorStop(0.55, K.rgb(color, 1));
    g.addColorStop(1, K.rgb(color, 0.6));
    K.ctx.beginPath();
    K.ctx.ellipse(x, y, r, r, 0, Math.PI, 0);
    K.ctx.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI);
    K.ctx.fillStyle = g;
    K.ctx.fill();
  }

  function people(u0, v0, u1, v1, count) {
    for (let k = 0; k < count; k++) {
      const [x, y] = iso(between(u0, u1), between(v0, v1));
      K.ctx.fillStyle = pick(['#c4443a', '#2f5f9e', '#e0b23c', '#3d3d44', '#e8e4da', '#4f8a54']);
      K.ctx.fillRect(x - 0.7, y - 3.6, 1.5, 3);
      dot(x, y - 4.4, 0.9, '#d9ac86');
    }
  }

  function pool(u, v, ru, rv) {
    const [x, y] = iso(u, v);
    ellipse(x, y, (ru + 0.05) * 40, (rv + 0.05) * 20, '#e2dccb');
    ellipse(x, y, ru * 40, rv * 20, '#4f90a6');
  }

  function flag(u, v, color) {
    line(iso(u, v), iso(u, v, 20), '#c9cdd1', 0.9);
    const [x, y] = iso(u, v, 20);
    K.ctx.fillStyle = color;
    K.ctx.fillRect(x, y, 8, 5);
  }

  // Gläserner Übergang in der Höhe z, entweder entlang u oder entlang v
  function bridge(along, from, to, across, z) {
    if (to - from <= 0.001) return;
    const mid = (from + to) / 2, length = to - from;
    const [u, v, w, d] = along === 'u' ? [mid, across, length, 0.12] : [across, mid, 0.12, length];
    box(u, v, w, d, 1.2, [232, 234, 236], { z, shadow: false });
    box(u, v, w, d * (along === 'u' ? 0.86 : 1), 4.6, [122, 182, 208], { z: z + 1.2, shadow: false, roof: [214, 222, 228] });
  }

  /* =================== Hauptbahnhof und Fernbahnknoten =================== */
  // Eine durchgehende Glashalle über zwei Gleise; an offenen Enden mit Stirnbogen
  function trainHall(look, high) {
    const [u0, u1] = span(look, 1, 0.92);
    const parts = 9, from = -0.95, to = -0.14;
    const at = (k) => [from + ((to - from) * k) / parts, 16 + Math.sin((k / parts) * Math.PI) * high];
    for (const u of [u0, 0, u1]) for (const v of [from, to]) line(iso(u, v), iso(u, v, 16), '#59636d', 1.8);
    for (let k = 0; k < parts; k++) {
      const [v0, z0] = at(k), [v1, z1] = at(k + 1);
      const light = 150 + Math.round(Math.sin(((k + 0.5) / parts) * Math.PI) * 75);
      poly([iso(u0, v0, z0), iso(u1, v0, z0), iso(u1, v1, z1), iso(u0, v1, z1)],
        `rgba(${light - 42},${light},${light + 22},.58)`, 'rgba(60,74,88,.7)', 0.5);
    }
    const ribs = [-1, -0.5, 0, 0.5, 1].map((u) => Math.max(u0, Math.min(u1, u)));
    for (const u of new Set(ribs)) {
      for (let k = 0; k < parts; k++) {
        const [v0, z0] = at(k), [v1, z1] = at(k + 1);
        line(iso(u, v0, z0), iso(u, v1, z1), '#4c5862', 1.1);
      }
    }
    for (const [open, u] of [[!look.west, u0], [!look.east, u1]]) {
      if (!open) continue;
      for (let k = 0; k < parts; k++) {
        const [v0, z0] = at(k), [v1, z1] = at(k + 1);
        line(iso(u, v0, z0), iso(u, v1, z1), '#eef2f4', 2.4);
      }
    }
    line(iso(u0, (from + to) / 2, 16 + high), iso(u1, (from + to) / 2, 16 + high), '#f4f8fa', 1.4);
  }

  function clockFace(wall, z, r) {
    const [x, y] = onWall(wall, 'L', 0.5, z);
    dot(x, y, r, '#f8f4e6');
    line([x, y], [x, y - r * 0.75], '#2c2a26', 0.9);
    line([x, y], [x + r * 0.55, y + 1], '#2c2a26', 0.9);
  }

  function station(powered, look) {
    ground(look, 1, '#c9c1ae', ['#bdb5a2', '#d4ccba']);
    const [u0, u1] = span(look, 1, 0.95);
    patch(u0, -0.97, u1, -0.14, '#857d71');
    // zwei Gleise mit Schwellen
    for (const v of [-0.78, -0.38]) {
      for (let u = u0 + 0.04; u < u1; u += 0.09) line(iso(u, v - 0.09), iso(u, v + 0.09), '#5b5046', 1.1);
      for (const off of [-0.055, 0.055]) line(iso(u0, v + off), iso(u1, v + off), '#c3c7cb', 1);
    }
    raised();
    box((u0 + u1) / 2, -0.58, u1 - u0, 0.16, 2.6, [208, 202, 188], { shadow: false });
    people(u0 + 0.1, -0.62, u1 - 0.1, -0.54, 16);
    trainHall(look, look.tier > 1 ? 34 : 24);

    const brick = hex('#c8885e'), stone = [228, 216, 192], copper = [64, 112, 102];
    if (look.north) bridge('v', -1, 0, 0.72, 15);
    if (look.lead) {
      // Empfangsgebäude mit großem Bogenfenster und Uhrturm
      for (const side of [-1, 1]) {
        block(side * 0.58, 0.1, 0.46, 0.44, 24, brick, { floors: 2, columns: 3, powered, wide: 0.46, tall: 0.72, frame: [244, 234, 212] });
        gable(side * 0.58, 0.1, 0.46, 0.44, 24, 10, [76, 84, 96], brick, 'u');
      }
      curtain(0, 0.14, 0.74, 0.5, 30, [120, 172, 196], 0, powered);
      const [lx, ly] = onWall({ u: 0, v: 0.14, w: 0.74, d: 0.5 }, 'L', 0.5, 30);
      K.ctx.beginPath();
      K.ctx.ellipse(lx, ly, 14, 15, Math.atan(0.5), Math.PI, 0);
      K.ctx.fillStyle = '#a9d3e4';
      K.ctx.fill();
      K.ctx.strokeStyle = '#f2ead8';
      K.ctx.lineWidth = 2;
      K.ctx.stroke();
      box(0, 0.14, 0.78, 0.54, 2.4, stone, { z: 30, shadow: false });
      const tall = 42 + look.tier * 16;
      block(0.3, -0.02, 0.26, 0.26, tall, stone, { floors: 3 + look.tier * 2, columns: 2, powered, wide: 0.45, tall: 0.5 });
      clockFace({ u: 0.3, v: -0.02, w: 0.26, d: 0.26 }, tall - 7, 4.6);
      box(0.3, -0.02, 0.3, 0.3, 2.4, copper, { z: tall, shadow: false });
      poly([iso(0.15, 0.13, tall + 2), iso(0.45, 0.13, tall + 2), iso(0.3, -0.02, tall + 22)], '#47766b');
      poly([iso(0.45, 0.13, tall + 2), iso(0.45, -0.17, tall + 2), iso(0.3, -0.02, tall + 22)], '#335a52');
      line(iso(0.3, -0.02, tall + 22), iso(0.3, -0.02, tall + 30), '#c9a940', 1);
      // Vorplatz mit Brunnen, Fahnen und Taxistand
      patch(-0.62, 0.46, 0.62, 0.96, '#ddd5c2');
      pool(-0.18, 0.72, 0.15, 0.15);
      dot(...iso(-0.18, 0.72, 7), 1.6, '#d9eef4');
      for (const u of [-0.5, -0.4]) flag(u, 0.56, u < -0.45 ? '#2c6fb0' : '#c8402c');
      for (let u = 0.14; u < 0.62; u += 0.16) car(u, 0.82, true, [236, 190, 40]);
      for (const u of [-0.82, 0.82]) tree(u, 0.74, 0.9);
      people(-0.5, 0.5, 0.55, 0.9, 16);
    } else {
      // Flügel: Ladenarkaden und Busbahnhof
      const [a, b] = span(look, 1, 0.82);
      block((a + b) / 2, 0.1, b - a, 0.34, 16, stone, { floors: 2, columns: 8, powered, wide: 0.6, tall: 0.7, frame: [96, 84, 70] });
      box((a + b) / 2, 0.1, b - a, 0.38, 2, [96, 128, 140], { z: 16, shadow: false, roof: [150, 186, 198] });
      patch(-0.86, 0.38, 0.86, 0.96, '#77787c');
      for (const [u, color] of [[-0.46, [196, 58, 44]], [0.06, [226, 180, 40]], [0.58, [46, 110, 164]]]) {
        box(u, 0.74, 0.34, 0.12, 8, color, { z: 1 });
        box(u, 0.74, 0.3, 0.121, 3, [196, 220, 230], { z: 5, shadow: false });
      }
      for (let u = -0.7; u <= 0.71; u += 0.35) line(iso(u, 0.5), iso(u, 0.5, 11), '#59636d', 1);
      box(0, 0.5, 1.5, 0.14, 1.4, [96, 128, 140], { z: 11, shadow: false });
      people(-0.75, 0.52, 0.75, 0.62, 12);
    }
    // Durchgehendes Vordach, wo die Anlage nach links oder rechts weitergeht
    if (look.west) bridge('u', -1, -0.78, 0.36, 9);
    if (look.east) bridge('u', 0.78, 1, 0.36, 9);
    if (look.south) bridge('v', 0.3, 1, 0.72, 15);
  }

  /* =================== Containerhafen und Überseehafen =================== */
  const BOXES = [[164, 68, 47], [47, 99, 130], [189, 138, 34], [85, 122, 74], [125, 127, 132]];

  function stacks(u0, v0, cols, rows, high) {
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const count = high + Math.floor(between(0, 2.6));
        for (let level = 0; level < count; level++) {
          box(u0 + col * 0.25, v0 + row * 0.18, 0.22, 0.13, 6, pick(BOXES), { z: level * 6, shadow: level === 0 });
        }
      }
    }
  }

  // Containerbrücke: vier Beine und ein langer Ausleger übers Wasser
  function gantry(u, high, color) {
    for (const du of [-0.1, 0.1]) for (const v of [-0.02, 0.2]) line(iso(u + du, v), iso(u + du, v, high), color, 2);
    box(u, 0.09, 0.26, 0.26, 5, hex(color), { z: high, shadow: false });
    line(iso(u, -0.2, high + 7), iso(u, 0.76, high + 7), color, 2.6);
    line(iso(u, 0.09, high + 22), iso(u, 0.76, high + 7), '#59606a', 0.7);
    line(iso(u, 0.09, high + 22), iso(u, -0.2, high + 7), '#59606a', 0.7);
    line(iso(u, 0.09, high + 5), iso(u, 0.09, high + 22), color, 2);
    line(iso(u, 0.54, high + 7), iso(u, 0.54, 24), '#4a4e55', 0.6);
    box(u, 0.54, 0.16, 0.1, 5, pick(BOXES), { z: 19, shadow: false });
  }

  function harbor(powered, look) {
    ground(look, 1, '#97938a', ['#8c887f', '#a29e95']);
    const [u0, u1] = span(look, 1, 0.94);
    patch(u0, 0.24, u1, look.south ? 1 : 0.96, '#3f7790');
    line(iso(u0, 0.22), iso(u1, 0.22), '#e0b52e', 2);
    for (let u = u0 + 0.1; u < u1; u += 0.2) dot(...iso(u, 0.2, 1.5), 1, '#33363c');
    raised();
    if (look.lead) {
      // Hafenmeisterei mit Kontrollturm
      block(-0.5, -0.66, 0.78, 0.4, 20, [168, 150, 128], { floors: 2, columns: 7, powered, wide: 0.5, tall: 0.55 });
      gable(-0.5, -0.66, 0.78, 0.4, 20, 8, [92, 100, 108], [168, 150, 128], 'u');
      box(-0.64, -0.24, 0.16, 0.16, 52, [222, 218, 208]);
      curtain(-0.64, -0.24, 0.3, 0.3, 11, [86, 150, 176], 52, powered);
      box(-0.64, -0.24, 0.34, 0.34, 3, [236, 236, 232], { z: 63 });
      line(iso(-0.64, -0.24, 66), iso(-0.64, -0.24, 80), '#5b626b', 0.9);
      dot(...iso(-0.64, -0.24, 80), 1.4, '#d8483a');
      stacks(0.12, -0.78, 4, 3, look.tier);
    } else {
      stacks(-0.82, -0.8, 7, 3, 1 + look.tier);
      box(0.6, -0.14, 0.3, 0.12, 8, [226, 184, 36], { z: 1 });
      box(-0.4, -0.14, 0.3, 0.12, 8, [226, 224, 216], { z: 1 });
    }
    gantry(-0.34, 52 + look.tier * 6, '#d4503a');
    gantry(0.44, 52 + look.tier * 6, '#e0a21c');
    // Containerschiff am Kai
    const length = look.lead ? 1.46 : 1.18;
    box(0.04, 0.62, length, 0.3, 9, [48, 54, 68], { z: 0.5 });
    box(0.04, 0.62, length, 0.3, 2.6, [168, 56, 44], { z: 0.5, shadow: false });
    for (let u = -length / 2 + 0.2; u < length / 2 - 0.26; u += 0.24) {
      const high = 1 + Math.floor(between(0, 2.4)) + (look.tier > 1 ? 1 : 0);
      for (let level = 0; level < high; level++) box(u + 0.04, 0.62, 0.2, 0.22, 5, pick(BOXES), { z: 9.5 + level * 5, shadow: false });
    }
    box(length / 2 - 0.08, 0.62, 0.12, 0.22, 16, [232, 230, 222], { z: 9.5 });
    chimney(length / 2 - 0.06, 0.6, 32, { color: [190, 60, 44], radius: 0.035, smoke: powered ? 'grey' : null, puff: 0.7 });
    people(-0.8, -0.04, 0.8, 0.14, 8);
  }

  /* =================== Internationaler Flughafen und Drehkreuz =================== */
  function plane(u, v, color) {
    K.castBox(u, v, 0.62, 0.09, 5, 3);
    poly([iso(u - 0.02, v, 6), iso(u - 0.18, v - 0.36, 6), iso(u - 0.09, v - 0.36, 6), iso(u + 0.13, v, 6)], '#d4d8dd');
    line(iso(u - 0.3, v, 8), iso(u + 0.3, v, 8), '#9aa1a9', 6);
    line(iso(u - 0.3, v, 9), iso(u + 0.3, v, 9), '#f2f3f5', 4.6);
    line(iso(u - 0.23, v, 8.4), iso(u + 0.2, v, 8.4), `rgb(${color})`, 1.2);
    poly([iso(u - 0.3, v, 10), iso(u - 0.36, v, 21), iso(u - 0.27, v, 21), iso(u - 0.18, v, 10)], `rgb(${color})`);
    poly([iso(u - 0.02, v, 6), iso(u - 0.18, v + 0.36, 6), iso(u - 0.09, v + 0.36, 6), iso(u + 0.13, v, 6)], '#eef0f2');
  }

  // Startbahn: Die Striche liegen so, dass sie über die Grenze hinweg gleichmäßig weiterlaufen
  function runway(look, powered) {
    const [u0, u1] = span(look, 2, 1.95);
    patch(u0, 0.72, u1, 1.68, '#4c4f55');
    patch(u0, 0.76, u1, 0.78, '#e9e6d6');
    patch(u0, 1.62, u1, 1.64, '#e9e6d6');
    for (let u = -1.93; u < 1.9; u += 0.4) {
      if ((u < -1.5 && !look.west) || (u > 1.3 && !look.east)) continue;
      patch(u, 1.185, u + 0.22, 1.215, '#e9e6d6');
    }
    for (const [open, u] of [[!look.west, -1.9], [!look.east, 1.62]]) {
      if (open) for (let v = 0.82; v < 1.6; v += 0.13) patch(u, v, u + 0.26, v + 0.06, '#e9e6d6');
    }
    for (let u = -1.89; u < 1.95; u += 0.2) {
      for (const v of [0.68, 1.72]) dot(...iso(u, v), 0.9, powered ? '#ffe9a0' : '#6a6a6a');
    }
  }

  function airport(powered, look) {
    ground(look, 2, '#7a9a52', ['#6a8a45', '#8aaa5e']);
    runway(look, powered);
    const [a0, a1] = span(look, 2, 1.8);
    patch(a0, -0.3, a1, 0.52, '#8f9197');
    for (const u of [-1.25, 1.35]) patch(u - 0.15, 0.5, u + 0.15, 0.74, '#5d6066');
    line(iso(a0, 0.4), iso(a1, 0.4), '#e0b52e', 1.2);
    if (look.north) patch(1.62, -2, 1.9, -0.3, '#8f9197');
    if (look.south) patch(1.62, 0.5, 1.9, 2, '#8f9197');
    const glass = [104, 164, 196], roof = [238, 238, 234];
    const gate = (u, v0, v1) => {
      box(u, (v0 + v1) / 2, 0.1, v1 - v0, 5, [198, 202, 206], { z: 7, shadow: false });
      line(iso(u, v1 - 0.04), iso(u, v1 - 0.04, 7), '#6f747a', 1.2);
    };

    if (look.lead) {
      // Parkhaus hinten links
      for (let z = 0; z < 4; z++) box(-1.5, -1.62, 0.8, 0.56, 2.6, [188, 186, 178], { z: z * 6, shadow: z === 0 });
      for (let u = -1.8; u < -1.2; u += 0.17) car(u, -1.5, false);
      // Hauptterminal mit geschwungenem Dach
      curtain(0.42, -1.06, 2.3, 0.8, 30, glass, 0, powered);
      box(0.42, -1.06, 2.42, 0.92, 3, roof, { z: 30, roof: [208, 212, 214] });
      for (let k = 0; k < 5; k++) {
        const u = -0.52 + k * 0.47, lift = 10 + (k % 2) * 4;
        poly([iso(u - 0.22, -0.66, 33), iso(u, -0.66, 33 + lift), iso(u, -1.46, 33 + lift), iso(u - 0.22, -1.46, 33)], '#e4e7e8');
        poly([iso(u, -0.66, 33 + lift), iso(u + 0.22, -0.66, 33), iso(u + 0.22, -1.46, 33), iso(u, -1.46, 33 + lift)], '#b9c1c6');
        poly([iso(u - 0.22, -0.66, 33), iso(u, -0.66, 33 + lift), iso(u + 0.22, -0.66, 33)], '#7fb4cc');
      }
      for (const u of [-0.3, 0.5, 1.2]) gate(u, -0.62, -0.18);
      // hoher Kontrollturm
      const tall = 66 + look.tier * 16;
      box(-1.28, -0.5, 0.18, 0.18, tall, [216, 212, 202]);
      curtain(-1.28, -0.5, 0.4, 0.4, 13, [76, 142, 172], tall, powered);
      box(-1.28, -0.5, 0.48, 0.48, 3, roof, { z: tall + 13 });
      line(iso(-1.28, -0.5, tall + 16), iso(-1.28, -0.5, tall + 34), '#5b626b', 1);
      dot(...iso(-1.28, -0.5, tall + 34), 1.5, '#d8483a');
      plane(-0.55, 0.08, [40, 92, 160]);
      plane(0.34, 0.12, [180, 52, 44]);
      plane(1.18, 0.08, [30, 128, 96]);
      people(-0.5, -1.7, 1.5, -1.58, 18);
    } else {
      // Flügel: Frachtzentrum und ein Fluggaststeig mit Gates
      block(-1.4, -1.62, 0.86, 0.52, 20, [170, 178, 184], null);
      wallRect({ u: -1.4, v: -1.62, w: 0.86, d: 0.52 }, 'L', 0.06, 0.94, 0, 15, '#4d535b');
      gable(-1.4, -1.62, 0.86, 0.52, 20, 9, [120, 130, 140], [170, 178, 184], 'u');
      stacks(-0.7, -1.72, 3, 2, 1);
      curtain(0.1, -1.06, 2.9, 0.34, 17, glass, 0, powered);
      box(0.1, -1.06, 2.98, 0.42, 2.4, roof, { z: 17, roof: [206, 210, 212] });
      curtain(0.2, -0.56, 0.34, 0.68, 15, glass, 0, powered);
      box(0.2, -0.56, 0.4, 0.74, 2.4, roof, { z: 15 });
      for (const u of [-0.85, 1.15]) gate(u, -0.9, -0.24);
      plane(-0.85, 0.02, [214, 150, 30]);
      plane(-0.22, -0.34, [40, 92, 160]);
      plane(0.72, -0.34, [122, 60, 146]);
      plane(1.15, 0.12, [180, 52, 44]);
    }
    for (const [u, v] of [[-0.2, 0.34], [0.8, 0.34], [-1.5, 0.3]]) box(u, v, 0.14, 0.08, 3, [226, 184, 36], { shadow: false });
    // Gang zwischen den Terminals
    const [left, right] = look.lead ? [-0.78, 1.62] : [-1.36, 1.56];
    if (look.west) bridge('u', -2, left, -1.06, 8);
    if (look.east) bridge('u', right, 2, -1.06, 8);
    for (const [u, v] of [[1.82, -1.0], [-1.82, -0.1], [1.82, -1.7]]) tree(u, v, 0.9);
  }

  /* =================== Solarfeld =================== */
  function solarField(powered, variant, look) {
    ground(look, 1, '#9a9876', ['#8a8866', '#a9a786']);
    const [u0, u1] = span(look, 1, 0.9);
    raised();
    const rows = look.lead ? [-0.82, -0.56, -0.3, -0.04, 0.22] : [-0.82, -0.56, -0.3, -0.04, 0.22, 0.48, 0.74];
    for (const v of rows) {
      for (let a = u0; a < u1 - 0.05; a += 0.4) {
        const b = Math.min(u1, a + 0.37);
        line(iso(a + 0.05, v), iso(a + 0.05, v, 6), '#6d7379', 0.9);
        K.castBox((a + b) / 2, v, b - a, 0.12, 7);
        poly([iso(a, v - 0.08, 10), iso(b, v - 0.08, 10), iso(b, v + 0.11, 3), iso(a, v + 0.11, 3)], '#1f3b66', '#c6d6e6', 0.6);
        line(iso((a + b) / 2, v - 0.08, 10), iso((a + b) / 2, v + 0.11, 3), 'rgba(190,215,240,.6)', 0.4);
        line(iso(a, v + 0.015, 6.5), iso(b, v + 0.015, 6.5), 'rgba(190,215,240,.6)', 0.4);
      }
    }
    if (look.lead) {
      // Wechselrichterhaus mit Trafos
      block(-0.34, 0.66, 0.62, 0.3, 14, [226, 228, 222], { floors: 1, columns: 4, powered, wide: 0.4, tall: 0.5 });
      box(-0.34, 0.66, 0.66, 0.34, 2, [70, 120, 92], { z: 14, shadow: false });
      for (const u of [0.24, 0.46, 0.68]) {
        box(u, 0.68, 0.16, 0.18, 9, [112, 124, 132]);
        line(iso(u, 0.68, 9), iso(u, 0.68, 16), '#4c5862', 1);
      }
    }
    // Zaun nur außen um das ganze Feld
    const edge = 0.97;
    const fence = (a, b) => {
      for (let t = 0; t <= 1.001; t += 0.125) {
        const u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t;
        line(iso(u, v), iso(u, v, 4), '#5f6458', 0.8);
      }
      line(iso(a[0], a[1], 3.4), iso(b[0], b[1], 3.4), '#5f6458', 0.6);
    };
    if (!look.north) fence([-edge, -edge], [edge, -edge]);
    if (!look.south) fence([-edge, edge], [edge, edge]);
    if (!look.west) fence([-edge, -edge], [-edge, edge]);
    if (!look.east) fence([edge, -edge], [edge, edge]);
  }

  /* =================== Klinikum =================== */
  function redCross(wall, z) {
    wallRect(wall, 'L', 0.34, 0.66, z, z + 12, '#ffffff');
    wallRect(wall, 'L', 0.45, 0.55, z + 1.6, z + 10.4, '#d02b24');
    wallRect(wall, 'L', 0.37, 0.63, z + 4.6, z + 7.4, '#d02b24');
  }

  function helipad(u, v, z) {
    const [x, y] = iso(u, v, z);
    ellipse(x, y, 16, 8, '#585c63');
    ellipse(x, y, 13, 6.5, '#d8b034');
    ellipse(x, y, 10.6, 5.3, '#585c63');
    line([x - 4.6, y - 2.8], [x - 4.6, y + 2.8], '#ffffff', 1.5);
    line([x + 4.6, y - 2.8], [x + 4.6, y + 2.8], '#ffffff', 1.5);
    line([x - 4.6, y], [x + 4.6, y], '#ffffff', 1.5);
  }

  function hospital(powered, look) {
    ground(look, 1, '#cdc8bb', ['#c2bdb0', '#d8d3c6']);
    const white = [240, 238, 232], roof = [150, 160, 166];
    const glazing = { floors: 4, columns: 5, powered, wide: 0.7, tall: 0.55 };
    raised();
    if (look.north) bridge('v', -1, -0.78, -0.64, 16);
    block(0, -0.62, 1.8, 0.34, 34, white, { ...glazing, columns: 11 });
    box(0, -0.62, 1.82, 0.36, 1.6, [214, 210, 200], { z: 34, shadow: false, roof });
    block(-0.64, 0.02, 0.44, 0.84, 30, white, { ...glazing, floors: 4 });
    box(-0.64, 0.02, 0.46, 0.86, 1.6, [214, 210, 200], { z: 30, shadow: false, roof });
    if (look.lead) {
      // Bettenturm mit Hubschrauberdach
      block(0.18, -0.3, 0.62, 0.46, 78, [226, 234, 238], { floors: 10, columns: 5, powered, wide: 0.72, tall: 0.55 });
      box(0.18, -0.3, 0.66, 0.5, 2.4, white, { z: 78, shadow: false, roof });
      helipad(0.18, -0.3, 81);
      redCross({ u: 0.18, v: -0.3, w: 0.62, d: 0.46 }, 60);
      // überdachte Notaufnahme
      box(0.34, 0.2, 0.7, 0.34, 12, white);
      box(0.34, 0.44, 0.74, 0.16, 1.8, [200, 44, 36], { z: 10 });
      for (const u of [0.14, 0.48]) {
        box(u, 0.62, 0.24, 0.11, 7, [244, 244, 240], { z: 1 });
        wallRect({ u, v: 0.62, w: 0.24, d: 0.11 }, 'L', 0.05, 0.95, 3, 4.6, '#d02b24');
      }
      parkingBays(-0.3, 0.74, 0.9, 0.96, 6);
    } else {
      // Fachklinik mit Gründach und Patientengarten
      block(0.34, -0.14, 0.9, 0.34, 22, [214, 230, 232], { ...glazing, floors: 3, columns: 7 });
      box(0.34, -0.14, 0.92, 0.36, 2, [214, 210, 200], { z: 22, shadow: false, roof: [112, 150, 84] });
      for (let u = 0; u < 0.8; u += 0.19) bush(u, -0.14, 0.7);
      redCross({ u: -0.64, v: 0.02, w: 0.44, d: 0.84 }, 15);
      flat();
      patch(-0.32, 0.16, 0.9, 0.94, '#6f9847');
      line(iso(-0.28, 0.55), iso(0.86, 0.55), '#ddd5c2', 3);
      raised();
      pool(0.3, 0.74, 0.22, 0.14);
      for (const [u, v] of [[-0.18, 0.34], [0.14, 0.3], [0.66, 0.34], [-0.1, 0.8], [0.74, 0.78]]) tree(u, v, 0.85);
      people(-0.2, 0.4, 0.8, 0.9, 8);
    }
    if (look.west) bridge('u', -1, -0.9, -0.62, 16);
    if (look.east) bridge('u', 0.9, 1, -0.62, 16);
    if (look.south) bridge('v', 0.45, 1, -0.64, 16);
  }

  /* =================== Universitätscampus =================== */
  function university(powered, look) {
    ground(look, 1.5, '#649140', ['#548035', '#76a249', '#8bad56']);
    const paving = '#d5cbae';
    const [u0, u1] = span(look, 1.5, 1.42);
    patch(u0, 0.7, u1, 0.88, paving);
    patch(-0.12, look.north ? -1.5 : -0.3, 0.12, look.south ? 1.5 : 1.42, paving);
    const stone = [224, 212, 184], roof = [122, 88, 70];
    const glazing = { floors: 3, columns: 5, powered, wide: 0.42, tall: 0.72, frame: [248, 242, 226] };
    raised();
    // durchgehender Kolonnadenflügel an der Rückseite
    const [a, b] = span(look, 1.5, 1.28);
    block((a + b) / 2, -0.98, b - a, 0.42, 28, stone, { ...glazing, columns: 14 });
    gable((a + b) / 2, -0.98, b - a, 0.42, 28, 11, roof, stone, 'u');
    if (look.lead) {
      // Audimax mit Kuppel und der Uhrenturm des Campus
      block(0, -0.54, 0.96, 0.56, 38, stone, glazing);
      box(0, -0.54, 0.98, 0.58, 1.6, stone, { z: 38, shadow: false, roof: [170, 160, 140] });
      cylinder(0, -0.56, 0.27, 16, stone, { z: 39 });
      dome(0, -0.56, 23, 55, [96, 150, 132]);
      for (let u = -0.34; u <= 0.35; u += 0.136) line(iso(u, -0.22, 0), iso(u, -0.22, 26), '#efe4c8', 3);
      box(0, -0.24, 0.8, 0.1, 3.4, stone, { z: 26, shadow: false });
      box(-1.1, -0.44, 0.24, 0.24, 80, stone);
      block(-1.1, -0.44, 0.25, 0.25, 80, stone, { floors: 8, columns: 2, powered, wide: 0.4, tall: 0.5 });
      clockFace({ u: -1.1, v: -0.44, w: 0.25, d: 0.25 }, 72, 4.4);
      poly([iso(-1.24, -0.3, 80), iso(-0.96, -0.3, 80), iso(-1.1, -0.44, 104)], '#7a5846');
      poly([iso(-0.96, -0.3, 80), iso(-0.96, -0.58, 80), iso(-1.1, -0.44, 104)], '#5c4234');
      block(1.1, -0.12, 0.42, 0.86, 24, stone, glazing);
      gable(1.1, -0.12, 0.42, 0.86, 24, 10, roof, stone, 'v');
      pool(0, 0.8, 0.28, 0.28);
    } else {
      // Bibliothek aus Glas und ein runder Hörsaal
      curtain(-0.66, -0.2, 0.86, 0.72, 32, [108, 170, 196], 0, powered);
      box(-0.66, -0.2, 0.94, 0.8, 2.6, [236, 236, 232], { z: 32, roof: [200, 206, 208] });
      box(-0.66, -0.2, 0.5, 0.4, 6, [150, 196, 214], { z: 34.6, shadow: false });
      cylinder(0.78, -0.18, 0.4, 20, stone);
      dome(0.78, -0.18, 24, 20, [168, 92, 66]);
      for (const u of [-0.9, -0.55, 0.55, 0.9]) tree(u, 0.42, 0.95);
      people(-0.9, 0.45, 0.9, 0.66, 8);
    }
    for (const [u, v] of [[-0.55, 1.2], [0.55, 1.2], [-1.2, 1.05], [1.2, 1.05], [-0.95, 0.46], [0.95, 0.46]]) {
      tree(u, v, between(0.85, 1.1));
    }
    people(-0.3, 0.9, 0.3, 1.35, 12);
    people(-1.1, 0.72, 1.1, 0.86, 10);
  }

  /*
   * Ersetzt die Zeichner der Einzelgebäude: Gehört ein Gebäude zu einer Großanlage
   * (`look.tier` > 0), wird die umgebaute Fassung gemalt.
   */
  const rebuilt = {
    [T.STATION]: station, [T.HARBOR]: harbor, [T.AIRPORT]: airport,
    [T.HOSPITAL]: hospital, [T.UNIVERSITY]: university,
    [T.SOLAR]: (powered, look) => solarField(powered, 0, look)
  };
  for (const [type, painter] of Object.entries(rebuilt)) {
    const alone = root.Art.civic[type];
    root.Art.civic[type] = (powered, variant, look) => {
      if (look && look.tier) painter(powered, look);
      else alone(powered, variant);
    };
  }
})(window);
