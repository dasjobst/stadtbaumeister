/* Stadtbaumeister – Wirtschaftsbauten, Konzerthaus und die Ausbaustufen einzelner Gebäude
 *
 * Jeder Zeichner bekommt die Ausbaustufe (0, 1, 2). Gezeichnet wird von hinten (u + v klein)
 * nach vorn. Ein Gebäude mit n × n Feldern reicht in u und v von -n/2 bis n/2.
 */
(function (root) {
  'use strict';
  const { T } = root.Sim;
  const K = root.Art.kit;
  const {
    flat, raised, pick, between, rgb, hex, iso, poly, line, dot, ellipse, patch,
    box, wallRect, windows, block, curtain, gable, cylinder, chimney, tree, bush, hedge, car, label,
    parkingBays, castBox, glow, lot
  } = K;
  const { plot, meadow, paved, water, pathway, disc, ring, people, parasol, flag, flatRoof, hipRoof, dome, portico, steps, tier } =
    root.Art.parts;

  const FLAGS = ['#c8372d', '#2f68b0', '#e7b32c', '#3a8c52', '#f1efe8', '#7a4aa8', '#e8742c'];
  const WHITE = [238, 237, 232];
  const STONE = [230, 218, 192];
  const COPPER = [92, 148, 128];
  const GOLD = [214, 178, 84];

  /* ---------- Bausteine ---------- */
  function flagRow(u0, v0, u1, v1, count, height = 20) {
    for (let k = 0; k < count; k++) {
      const t = count > 1 ? k / (count - 1) : 0;
      flag(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t, height, FLAGS[k % FLAGS.length]);
    }
  }

  // Geschlossener Linienzug mit Rundungen: [x, y] oder [cx, cy, x, y] in Bildpunkten
  function shape(points, fill, stroke, width = 0.6) {
    const ctx = K.ctx;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (const p of points.slice(1)) {
      if (p.length === 4) ctx.quadraticCurveTo(p[0], p[1], p[2], p[3]);
      else ctx.lineTo(p[0], p[1]);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }

  // Tonnendach entlang u auf der Höhe `base`
  function barrel(u, v, w, d, base, rise, color, wall) {
    const u0 = u - w / 2, u1 = u + w / 2;
    const at = (end, k) => {
      const angle = (Math.PI * k) / 8;
      return iso(end, v - (Math.cos(angle) * d) / 2, base + Math.sin(angle) * rise);
    };
    castBox(u, v, w * 0.9, d * 0.8, rise * 0.7, base);
    for (let k = 0; k < 8; k++) {
      const light = 0.72 + 0.5 * Math.sin((Math.PI * (k + 2.5)) / 11);
      poly([at(u0, k), at(u1, k), at(u1, k + 1), at(u0, k + 1)], rgb(color, light));
    }
    poly(Array.from({ length: 9 }, (_, k) => at(u1, k)), rgb(wall, 0.68));
    for (let t = 0.15; t < 0.95; t += 0.2) {
      for (let k = 0; k < 8; k++) line(at(u0 + w * t, k), at(u0 + w * t, k + 1), 'rgba(255,255,255,.35)', 0.5);
    }
    K.occlude(u, v, w * 0.94, d * 0.8, base, base + rise * 0.8);
  }

  // Messehalle: Sockel mit Fensterband und Tonnendach
  function hall(u, v, w, d, h, rise, roof, powered) {
    box(u, v, w, d, h, WHITE);
    windows({ u, v, w, d, h }, { from: 2, to: h - 3, floors: 1, columns: 5, powered, wide: 0.86, tall: 0.72 });
    barrel(u, v, w, d, h, rise, roof, WHITE);
  }

  // Weltkugel auf der Höhe z
  function globe(u, v, z, r) {
    const [x, y] = iso(u, v, z);
    const g = K.ctx.createRadialGradient(x - r * 0.45, y - r * 0.5, 2, x, y, r * 1.2);
    g.addColorStop(0, '#d8f2fa');
    g.addColorStop(0.5, '#5fa9c8');
    g.addColorStop(1, '#27566e');
    K.ctx.beginPath();
    K.ctx.arc(x, y, r, 0, Math.PI * 2);
    K.ctx.fillStyle = g;
    K.ctx.fill();
    K.ctx.strokeStyle = 'rgba(236,244,246,.8)';
    K.ctx.lineWidth = 0.7;
    for (const f of [0.25, 0.65]) {
      K.ctx.beginPath();
      K.ctx.ellipse(x, y, r * f, r, 0, 0, Math.PI * 2);
      K.ctx.stroke();
    }
    for (const f of [-0.5, 0, 0.5]) {
      K.ctx.beginPath();
      K.ctx.ellipse(x, y + r * f, r * Math.sqrt(1 - f * f), r * 0.18, 0, 0, Math.PI);
      K.ctx.stroke();
    }
    K.castBlob(u, v, r * 0.9, z);
    K.occlude(u, v, (r / 45) * 1.2, (r / 45) * 1.2, z - r, z + r * 0.8);
  }

  // Schlanker Turm aus Streben mit Aussichtsring und Spitze
  function mast(u, v, height, color) {
    const [x, y] = iso(u, v);
    const top = y - height;
    castBox(u, v, 0.1, 0.1, height);
    line([x - 9, y], [x - 1.6, top], color, 1.6);
    line([x + 9, y], [x + 1.6, top], color, 1.2);
    for (let z = 10; z < height - 8; z += 11) {
      const a = 9 - (7.4 * z) / height, b = 9 - (7.4 * (z + 11)) / height;
      line([x - a, y - z], [x + b, y - z - 11], color, 0.6);
      line([x + a, y - z], [x - b, y - z - 11], color, 0.6);
    }
    ellipse(x, y - height * 0.72, 9, 3.6, '#e9edf0');
    ellipse(x, y - height * 0.72 - 2.4, 7, 2.8, '#5f8ea6');
    line([x, top], [x, top - 16], '#dfe3e6', 0.9);
    dot(x, top - 16, 1.6, '#ff5a48');
  }

  // Zeltdach: Spitze auf der Höhe `peak`, die Ränder hängen zwischen den Ecken durch
  function tent(u, v, w, d, eave, peak, color) {
    const corners = [[u - w / 2, v - d / 2], [u + w / 2, v - d / 2], [u + w / 2, v + d / 2], [u - w / 2, v + d / 2]];
    const top = iso(u, v, peak);
    for (const [a, b, light] of [[0, 1, 0.82], [0, 3, 1.04], [1, 2, 0.84], [3, 2, 1.1]]) {
      const p = iso(corners[a][0], corners[a][1], eave), q = iso(corners[b][0], corners[b][1], eave);
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 4];
      const sag = (from) => [(from[0] + top[0]) / 2, (from[1] + top[1]) / 2 + 5];
      shape([top, [...sag(top), p[0], p[1]], [mid[0], mid[1], q[0], q[1]], [...sag(q), top[0], top[1]]],
        rgb(color, light), 'rgba(120,128,136,.6)', 0.5);
    }
    line(top, [top[0], top[1] - 7], '#8c9298', 1);
  }

  // Segel aus Beton: Schalen, die vom Sockel aufsteigen
  function sail(u, v, z, width, height, light) {
    const [x, y] = iso(u, v, z);
    shape([[x - width / 2, y], [x - width * 0.42, y - height * 0.86, x + width * 0.28, y - height],
      [x + width * 0.2, y - height * 0.45, x + width / 2, y]], rgb(WHITE, light), 'rgba(120,128,136,.7)', 0.6);
    for (const f of [0.35, 0.65]) {
      K.ctx.beginPath();
      K.ctx.moveTo(x - width / 2 + width * f, y);
      K.ctx.quadraticCurveTo(x - width * 0.2 + width * f * 0.3, y - height * 0.7, x + width * 0.28, y - height);
      K.ctx.strokeStyle = 'rgba(150,156,160,.45)';
      K.ctx.lineWidth = 0.5;
      K.ctx.stroke();
    }
  }

  function fountain(u, v, r) {
    disc(u, v, r + 0.05, r + 0.05, '#cfc8b6');
    disc(u, v, r, r, '#4f90a6');
    const [x, y] = iso(u, v);
    for (let k = -2; k <= 2; k++) line([x, y - 1], [x + k * 2.2, y - 8 + Math.abs(k) * 1.6], 'rgba(220,242,250,.9)', 0.8);
  }

  const trees = (spots, size = 0.9) => { for (const [u, v] of spots) tree(u, v, size * between(0.85, 1.1)); };

  /* =================== Messe =================== */
  function fairHalls(powered) {
    paved(4, '#b9b3a4');
    flat();
    patch(-0.55, -1.9, -0.15, 1.9, '#cfc9ba');
    parkingBays(0.35, 0.95, 1.85, 1.45, 8);
    parkingBays(0.35, 1.5, 1.85, 1.92, 8);
    raised();
    hall(-1.2, -1.15, 1.25, 1.25, 20, 18, [150, 166, 178], powered);
    hall(0.75, -1.15, 1.85, 1.25, 20, 18, [150, 166, 178], powered);
    hall(-1.2, 0.35, 1.25, 1.05, 18, 15, [176, 164, 146], powered);
    curtain(0.5, 0.35, 1.2, 0.5, 26, [118, 170, 192], 0, powered);
    box(0.5, 0.35, 1.34, 0.62, 3, [232, 150, 56], { z: 26 });
    for (const u of [0.55, 0.9, 1.25, 1.6]) {
      if (K.random() < 0.8) car(u, 1.2, false);
      if (K.random() < 0.8) car(u + 0.1, 1.7, false);
    }
    flagRow(-1.75, 1.2, -0.7, 1.75, 7);
    for (const [u, v] of [[-0.3, 1.2], [-0.05, 1.55], [-0.42, 1.7]]) parasol(u, v, pick(FLAGS));
    people(-1.4, 1.05, 0.1, 1.9, 22);
    trees([[-1.85, 1.85], [1.88, 0.5], [1.85, -0.2]]);
    label(...iso(0.5, 0.65, 40), 'MESSE', hex('#a9561a'));
  }

  function worldFair(powered) {
    paved(4, '#c3bcac');
    flat();
    patch(-0.62, -1.9, -0.16, 1.9, '#d6d0c0');
    parkingBays(0.9, 1.5, 1.92, 1.92, 5);
    raised();
    hall(-1.3, -1.35, 1.1, 1.0, 24, 20, [128, 160, 182], powered);
    hall(0.05, -1.35, 1.1, 1.0, 24, 20, [128, 160, 182], powered);
    hall(1.38, -1.35, 1.0, 1.0, 24, 20, [128, 160, 182], powered);
    // gläserner Steg quer über die Hallen
    for (const u of [-1.2, 0.1, 1.3]) line(iso(u, -0.7), iso(u, -0.7, 15), '#7b828a', 1.4);
    curtain(0.05, -0.7, 3.5, 0.18, 7, [140, 190, 208], 15, powered);
    hall(-1.35, 0.15, 1.0, 1.0, 20, 17, [186, 170, 148], powered);
    curtain(0.45, -0.05, 0.95, 0.62, 44, [96, 156, 186], 0, powered);
    box(0.45, -0.05, 1.12, 0.76, 3.4, [236, 236, 232], { z: 44, roof: [204, 208, 212] });
    // Messeturm mit Leuchtschrift
    box(1.5, 0.25, 0.22, 0.22, 78, [226, 224, 216]);
    box(1.5, 0.25, 0.34, 0.34, 14, [222, 118, 44], { z: 78 });
    glow({ u: 1.5, v: 0.25, w: 0.34, d: 0.34, h: 14 }, 'L', 0.12, 0.88, 82, 88, '#ffd684');
    for (const u of [0.95, 1.3, 1.65]) if (K.random() < 0.85) car(u, 1.7, false);
    flagRow(-1.85, 1.05, -0.8, 1.85, 10, 24);
    flagRow(-0.05, 0.75, 0.9, 0.75, 6, 22);
    fountain(0.4, 1.35, 0.24);
    for (const [u, v] of [[-0.3, 0.9], [-0.4, 1.5], [1.35, 1.0], [1.7, 1.15]]) parasol(u, v, pick(FLAGS));
    people(-1.5, 0.9, 1.6, 1.9, 40);
    trees([[-1.88, 0.8], [1.9, -0.45]]);
    label(...iso(0.45, 0.35, 60), 'INTERNATIONALE MESSE', hex('#a9561a'));
  }

  function expo(powered) {
    meadow(4);
    flat();
    patch(-1.9, -1.9, 1.9, -0.9, '#c3bcac');
    disc(0.1, 0.3, 1.25, 1.25, '#d8d2c2');
    water(-1.8, 1.05, -0.75, 1.75);
    water(1.0, -0.6, 1.8, 0.15);
    pathway([[0.1, 1.95], [0.1, 0.3]], 0.34, '#e4ded0');
    pathway([[-1.95, 0.3], [0.1, 0.3], [1.95, 0.5]], 0.18, '#e4ded0');
    raised();
    tree(-1.85, -0.85, 0.9);
    // Länderpavillons hinten
    hall(-1.35, -1.4, 0.95, 0.8, 18, 17, [196, 108, 84], powered);
    curtain(-0.25, -1.45, 0.6, 0.6, 54, [96, 160, 150], 0, powered);
    cylinder(0.65, -1.45, 0.3, 22, [236, 232, 220]);
    dome(0.65, -1.45, 14, 22, GOLD);
    tent(1.45, -1.35, 0.75, 0.75, 14, 46, [236, 234, 226]);
    mast(-1.35, -0.35, 150, '#dfe3e6');
    tent(-1.35, 0.4, 0.7, 0.7, 13, 36, [214, 96, 74]);
    // die große Kugel als Wahrzeichen
    cylinder(0.1, 0.1, 0.34, 10, [222, 220, 212]);
    for (const [du, dv] of [[-0.2, 0.08], [0.2, -0.08], [0.06, 0.2]]) line(iso(0.1 + du, 0.1 + dv, 10), iso(0.1, 0.1, 30), '#aeb6be', 2);
    globe(0.1, 0.1, 54, 27);
    curtain(1.35, 0.7, 0.55, 0.55, 30, [150, 120, 180], 0, powered);
    box(1.35, 0.7, 0.68, 0.68, 3, WHITE, { z: 30 });
    tent(-0.55, 1.25, 0.6, 0.6, 12, 32, [238, 196, 76]);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      if (Math.sin(a) + Math.cos(a) > 0.1) flag(0.1 + Math.cos(a) * 1.18, 0.3 + Math.sin(a) * 1.18, 22, FLAGS[k % FLAGS.length]);
    }
    fountain(0.75, 1.45, 0.22);
    people(-0.9, 0.55, 1.1, 1.8, 46);
    trees([[-1.85, 0.8], [1.85, 0.4], [1.85, 1.3], [1.6, 1.85], [-1.85, 1.9], [-0.2, 1.85]]);
    label(...iso(0.1, 0.75, 38), 'WELTAUSSTELLUNG', hex('#1f5f7a'));
  }

  /* =================== Kongresse =================== */
  function congressBase(powered, stage) {
    paved(3, stage === 2 ? '#cbc5b5' : '#bdb7a8');
    flat();
    patch(-0.3, 0.5, 0.3, 1.45, '#d8d2c2');
    patch(-1.4, 0.75, -0.5, 1.4, '#6d9846');
    patch(0.5, 0.75, 1.4, 1.4, '#6d9846');
    raised();
    if (stage === 2) {
      curtain(-0.85, -0.85, 0.55, 0.55, 78, [86, 148, 180], 0, powered);
      box(-0.85, -0.85, 0.66, 0.66, 4, WHITE, { z: 78 });
      disc(-0.85, -0.85, 0.01, 0.01, '#ffffff');
      const [x, y] = iso(-0.85, -0.85, 83);
      ellipse(x, y, 11, 5, '#6a7078');
      label(x, y - 0.5, 'H', hex('#6a7078'));
    }
    if (stage > 0) curtain(0.7, -0.95, 1.1, 0.5, stage === 2 ? 38 : 34, [120, 170, 190], 0, powered);
    curtain(stage ? -0.1 : 0, -0.4, stage ? 1.5 : 2.1, 0.55, 22, [128, 176, 196], 0, powered);
    box(stage ? -0.1 : 0, -0.4, (stage ? 1.5 : 2.1) + 0.14, 0.7, 3, WHITE, { z: 22 });
    // der große Saal
    cylinder(0.55, 0.12, stage ? 0.52 : 0.45, stage ? 26 : 20, [232, 226, 212]);
    if (stage === 2) dome(0.55, 0.12, 25, 26, GOLD);
    else if (stage === 1) {
      // Kranz, auf dem die Kuppel ruht
      const [x, y] = iso(0.55, 0.12, 27);
      ellipse(x, y, 29, 13.6, '#5f7f94');
      dome(0.55, 0.12, 24, 28, [214, 220, 224]);
    } else {
      const [x, y] = iso(0.55, 0.12, 21);
      ellipse(x, y, 20, 9.6, '#c9ced2');
      ellipse(x, y - 1.4, 13, 6, '#e6e9ec');
    }
    curtain(-0.7, 0.22, 0.6, 0.4, 16, [150, 192, 206], 0, powered);
    box(-0.7, 0.22, 0.72, 0.52, 2.6, WHITE, { z: 16 });
    fountain(-0.95, 1.05, 0.2);
    flagRow(-0.42, 0.72, -0.42, 1.38, stage ? 5 : 3, 22);
    if (stage) flagRow(0.42, 0.72, 0.42, 1.38, 5, 22);
    if (stage === 2) {
      flagRow(0.62, 1.38, 1.38, 1.0, 5, 24);
      for (const u of [-0.16, 0.16]) car(u, 1.2, false, [30, 32, 38]);
    }
    people(-0.28, 0.6, 0.28, 1.4, 10 + stage * 6);
    trees([[1.25, 1.25], [0.78, 1.3], [-1.3, 1.3], [-1.32, -0.2], [1.33, -0.3]], 0.85);
    label(...iso(0, 0.62, 36), ['KONGRESS', 'KONGRESS INTERNATIONAL', 'GIPFELZENTRUM'][stage], hex('#2b5a74'));
  }

  /* =================== Hotels =================== */
  function cityHotel(powered) {
    paved(2, '#c2bba9');
    flat();
    patch(-0.9, 0.2, 0.9, 0.9, '#cdc6b4');
    patch(0.3, 0.35, 0.9, 0.9, '#6d9846');
    raised();
    const wall = [222, 170, 122], glazing = { floors: 4, columns: 6, powered, wide: 0.46, tall: 0.66, frame: [248, 240, 222] };
    block(-0.1, -0.5, 1.5, 0.66, 36, wall, glazing);
    hipRoof(-0.1, -0.5, 1.5, 0.66, 36, 14, [128, 70, 56]);
    block(-0.58, 0.06, 0.5, 0.46, 28, wall, { ...glazing, floors: 3, columns: 4 });
    hipRoof(-0.58, 0.06, 0.5, 0.46, 28, 11, [128, 70, 56]);
    wallRect({ u: -0.1, v: -0.5, w: 1.5, d: 0.66 }, 'L', 0.46, 0.8, 8, 11, '#a8322c');
    for (const [u, v] of [[0.42, 0.55], [0.72, 0.48], [0.62, 0.78]]) parasol(u, v, '#d8483c');
    car(-0.1, 0.75, true);
    people(0.3, 0.4, 0.85, 0.85, 6);
    trees([[0.86, -0.3], [-0.86, 0.72], [-0.34, 0.86]], 0.8);
    label(...iso(0.15, -0.1, 33), 'HOTEL', hex('#8a3a2c'));
  }

  function hotelTower(powered) {
    paved(2, '#c2bba9');
    flat();
    patch(0.14, 0.18, 0.92, 0.9, '#cfc8b6');
    patch(0.26, 0.42, 0.8, 0.76, '#4fb0cc');
    raised();
    const wall = [236, 232, 222];
    block(-0.34, -0.42, 0.74, 0.62, 96, wall, { floors: 13, columns: 6, powered, wide: 0.62, tall: 0.64 });
    box(-0.34, -0.42, 0.82, 0.7, 4, [206, 200, 188], { z: 96 });
    curtain(-0.34, -0.42, 0.5, 0.4, 10, [110, 164, 190], 100, powered);
    curtain(0.34, -0.36, 0.52, 0.5, 20, [120, 172, 192], 0, powered);
    flatRoof(0.34, -0.36, 0.52, 0.5, 20, [168, 162, 150], wall);
    block(-0.45, 0.14, 0.8, 0.36, 16, wall, { floors: 2, columns: 6, powered });
    flatRoof(-0.45, 0.14, 0.8, 0.36, 16, [168, 162, 150], wall);
    for (const [u, v] of [[0.3, 0.3], [0.68, 0.3], [0.86, 0.62]]) parasol(u, v, '#2f7fb4');
    car(-0.5, 0.68, true);
    car(-0.2, 0.68, true);
    people(0.2, 0.3, 0.9, 0.88, 7);
    trees([[0.86, -0.82], [-0.86, 0.84], [0.0, 0.88]], 0.75);
    label(...iso(-0.34, -0.1, 108), 'HOTEL', hex('#1f5f7a'));
  }

  function grandHotel(powered) {
    paved(2, '#d2ccbb');
    flat();
    patch(-0.92, 0.24, -0.28, 0.9, '#5f9a44');
    patch(0.28, 0.24, 0.92, 0.9, '#5f9a44');
    patch(-0.2, 0.05, 0.2, 0.94, '#a2343a');
    raised();
    const glazing = { floors: 5, columns: 7, powered, wide: 0.4, tall: 0.72, frame: [252, 248, 236] };
    block(0, -0.58, 1.5, 0.5, 52, STONE, glazing);
    hipRoof(0, -0.58, 1.5, 0.5, 52, 14, [78, 96, 108]);
    for (const u of [-0.72, 0.72]) {
      block(u, -0.42, 0.34, 0.5, 62, STONE, { ...glazing, floors: 6, columns: 3 });
      flatRoof(u, -0.42, 0.34, 0.5, 62, [150, 140, 118], STONE);
      dome(u, -0.42, 13, 63, COPPER);
      line(iso(u, -0.42, 76), iso(u, -0.42, 86), '#d9b650', 1);
    }
    block(0, -0.22, 0.72, 0.28, 40, STONE, { ...glazing, floors: 4, columns: 4 });
    flatRoof(0, -0.22, 0.72, 0.28, 40, [176, 164, 138], STONE);
    steps(0, 0.0, 0.6);
    portico(0, -0.04, 0.52, 18, STONE, 4);
    fountain(-0.6, 0.56, 0.17);
    hedge(0.36, 0.34, 0.84, 0.34, 6);
    hedge(0.36, 0.78, 0.84, 0.78, 6);
    for (const [u, v] of [[0.5, 0.56], [0.72, 0.56]]) parasol(u, v, '#d8b13c');
    flagRow(-0.28, 0.42, -0.28, 0.82, 3, 18);
    car(0.02, 0.78, false, [30, 32, 38]);
    people(-0.15, 0.2, 0.2, 0.9, 8);
    trees([[-0.9, 0.9], [0.9, 0.9], [-0.92, 0.2]], 0.7);
    label(...iso(0, -0.05, 52), 'GRAND HOTEL', hex('#8a6a1c'));
  }

  /* =================== Technik =================== */
  function lab(u, v, w, d, h, powered, roof = [104, 150, 82]) {
    curtain(u, v, w, d, h, [128, 180, 196], 0, powered);
    box(u, v, w + 0.08, d + 0.08, 2.6, WHITE, { z: h, roof });
  }

  function solarRoof(u, v, z) {
    for (let k = -1; k <= 1; k++) patch(u - 0.22, v + k * 0.12 - 0.04, u + 0.22, v + k * 0.12 + 0.04, '#24406a', z);
  }

  function techPark(powered, stage) {
    meadow(3);
    flat();
    pathway([[0, 1.45], [0.05, 0.4], [-0.2, -0.2]], 0.2, '#d5cbae');
    pathway([[-1.45, 0.45], [0, 0.4], [1.45, 0.55]], 0.14, '#d5cbae');
    water(-1.3, 0.75, -0.55, 1.25);
    raised();
    lab(-0.85, -0.85, 0.85, 0.6, stage ? 40 : 20, powered);
    solarRoof(-0.85, -0.85, stage ? 43 : 23);
    lab(0.55, -0.9, 1.15, 0.5, stage ? 28 : 18, powered);
    solarRoof(0.55, -0.9, stage ? 31 : 21);
    lab(-0.8, 0.0, 0.7, 0.46, stage ? 24 : 16, powered);
    if (stage) {
      // gläsernes Gewächshaus-Labor
      cylinder(0.55, -0.18, 0.34, 6, [214, 210, 200]);
      dome(0.55, -0.18, 17, 6, [128, 196, 190]);
      for (const u of [-0.42, 0.0]) line(iso(u, -0.86), iso(u, -0.86, 16), '#7b828a', 1.2);
      curtain(-0.2, -0.86, 0.5, 0.14, 6, [150, 196, 210], 16, powered);
    }
    lab(0.75, 0.38, 0.75, 0.5, stage ? 32 : 18, powered, [168, 172, 176]);
    solarRoof(0.75, 0.38, stage ? 35 : 21);
    // Messstationen und Antennen
    for (const [u, v, h] of [[1.25, -0.45, 36], [-1.28, -0.42, 28]]) {
      line(iso(u, v), iso(u, v, h), '#c9cdd1', 1);
      dot(...iso(u, v, h), 1.6, '#e8483b');
    }
    people(-0.25, 0.5, 0.35, 1.4, 8 + stage * 4);
    trees([[-1.25, 1.35], [-0.35, 1.3], [0.5, 1.15], [1.0, 1.3], [1.3, 0.95], [1.3, 0.05], [-1.3, 0.35]], 0.9);
    label(...iso(0.05, 0.65, 30), stage ? 'INNOVATION' : 'TECHNOLOGIEPARK', hex('#2f6a58'));
  }

  function futureLab(powered) {
    meadow(3);
    flat();
    disc(0, 0, 1.38, 1.38, '#cfd2cc');
    disc(0, 0, 0.78, 0.78, '#5f9a44');
    pathway([[0, 1.45], [0, 0.4]], 0.2, '#e4ded0');
    raised();
    trees([[-1.3, -1.3], [1.3, -1.3]], 0.85);
    // Ringgebäude: erst die hintere Hälfte, dann der Turm, dann vorn
    const glass = (dim) => (a) => rgb([112, 178, 200], dim + 0.18 * Math.sin(a * 5));
    const roof = () => '#eef0ee';
    tier(0, 0, 1.22, 1.22, 0, 20, glass(0.9), Math.PI * 0.75, Math.PI * 1.75);
    tier(0, 0, 1.22, 0.94, 20, 20, roof, Math.PI * 0.75, Math.PI * 1.75);
    for (const [u, v] of [[-0.45, -0.2], [-0.2, -0.45], [0.42, -0.1]]) tree(u, v, 0.75);
    curtain(0, 0, 0.34, 0.34, 70, [86, 168, 196], 0, powered);
    cylinder(0, 0, 0.3, 5, WHITE, { z: 70, shadow: false });
    cylinder(0, 0, 0.2, 5, [120, 196, 210], { z: 84, shadow: false });
    line(iso(0, 0, 75), iso(0, 0, 112), '#dfe3e6', 1.4);
    dot(...iso(0, 0, 112), 2, powered ? '#7ef0ff' : '#8a9096');
    for (const [u, v] of [[-0.1, 0.5], [0.5, 0.0]]) tree(u, v, 0.75);
    tier(0, 0, 1.22, 1.22, 0, 20, glass(0.82), -Math.PI * 0.25, Math.PI * 0.75);
    tier(0, 0, 1.22, 0.94, 20, 20, roof, -Math.PI * 0.25, Math.PI * 0.75);
    if (powered) {
      for (let k = 0; k < 14; k++) {
        const a = -Math.PI * 0.2 + (k / 14) * Math.PI * 0.9;
        const b = { u: Math.cos(a) * 1.22, v: Math.sin(a) * 1.22, w: 0.07, d: 0.01, h: 20 };
        glow(b, 'L', 0, 1, 7, 13, '#bfe0ff');
      }
    }
    people(-0.3, 1.0, 0.3, 1.45, 10);
    trees([[-1.3, 1.3], [1.3, 1.3], [0.75, 1.35]], 0.85);
    label(...iso(0.85, 0.85, 34), 'ZUKUNFTSLABOR', hex('#1f5f7a'));
  }

  /* =================== Rechenzentren =================== */
  function coolers(u, v, z, columns, rows) {
    for (let c = 0; c < columns; c++) {
      for (let r = 0; r < rows; r++) {
        const [x, y] = iso(u + c * 0.24, v + r * 0.2, z);
        ellipse(x, y, 5.2, 2.6, '#4b5258');
        ellipse(x, y - 0.6, 3.6, 1.8, '#9aa4ac');
        line([x - 3, y - 0.6], [x + 3, y - 0.6], '#3c4248', 0.7);
      }
    }
  }

  // Rote Fernwärmerohre auf Stützen
  function heatPipe(u0, v0, u1, v1) {
    for (let t = 0; t <= 1.001; t += 0.25) {
      const u = u0 + (u1 - u0) * t, v = v0 + (v1 - v0) * t;
      line(iso(u, v), iso(u, v, 5), '#7a7e82', 0.9);
    }
    line(iso(u0, v0, 6), iso(u1, v1, 6), '#c8452f', 2.2);
    line(iso(u0, v0, 6.8), iso(u1, v1, 6.8), 'rgba(255,190,170,.8)', 0.6);
  }

  function serverBlock(b, color, strip, powered) {
    box(b.u, b.v, b.w, b.d, b.h, color, { roof: [120, 126, 132] });
    for (let z = 6; z < b.h - 3; z += 7) {
      wallRect(b, 'L', 0.06, 0.94, z, z + 1.6, powered ? strip : '#3a4048');
      wallRect(b, 'R', 0.06, 0.94, z, z + 1.6, powered ? strip : '#30363e');
      if (powered) {
        glow(b, 'L', 0.06, 0.94, z, z + 1.6, strip);
        glow(b, 'R', 0.06, 0.94, z, z + 1.6, strip);
      }
    }
  }

  function dataCenter(powered, stage) {
    paved(2, '#a9a79e');
    flat();
    patch(-0.94, -0.94, 0.94, 0.94, '#9c9a92');
    raised();
    if (stage < 2) {
      const grey = [176, 182, 186], strip = '#58c27a';
      serverBlock({ u: -0.2, v: -0.55, w: 1.3, d: 0.55, h: 24 }, grey, strip, powered);
      coolers(-0.68, -0.66, 25.5, 5, 2);
      if (stage) {
        serverBlock({ u: -0.2, v: 0.12, w: 1.3, d: 0.46, h: 24 }, grey, strip, powered);
        coolers(-0.68, 0.02, 25.5, 5, 2);
      }
      box(0.68, -0.42, 0.3, 0.62, 18, [148, 154, 158]);
      coolers(0.62, -0.6, 19.5, 1, 3);
      heatPipe(0.84, -0.1, 0.84, 0.82);
      for (const v of [0.32, 0.54]) {
        box(0.52, v, 0.2, 0.14, 7, [110, 120, 112]);
        for (let k = 0; k < 3; k++) line(iso(0.46 + k * 0.06, v, 7), iso(0.46 + k * 0.06, v, 11), '#cfd4d8', 0.7);
      }
    } else {
      const dark = [52, 62, 82];
      serverBlock({ u: -0.32, v: -0.48, w: 0.98, d: 0.78, h: 48 }, dark, '#46c8ff', powered);
      coolers(-0.62, -0.68, 49.5, 3, 3);
      serverBlock({ u: -0.32, v: 0.22, w: 0.98, d: 0.4, h: 26 }, dark, '#a77cff', powered);
      coolers(-0.62, 0.12, 27.5, 3, 2);
      for (const v of [-0.62, -0.14]) {
        cylinder(0.56, v, 0.19, 30, [206, 208, 206]);
        const [x, y] = iso(0.56, v, 30);
        ellipse(x, y, 7, 3.4, '#5a626a');
        if (powered) K.emit({ x, y: y - 2, seed: K.random(), tone: 'steam', size: 0.8 });
      }
      heatPipe(0.84, -0.7, 0.84, 0.82);
      heatPipe(0.2, 0.62, 0.84, 0.62);
    }
    // Zaun
    for (let t = -0.94; t <= 0.95; t += 0.157) line(iso(t, 0.94), iso(t, 0.94, 5), '#6c737a', 0.7);
    line(iso(-0.94, 0.94, 5), iso(0.94, 0.94, 5), '#9aa2aa', 0.6);
    trees([[-0.82, 0.7], [-0.5, 0.76]], 0.65);
    label(...iso(-0.2, 0.72, 20), ['RECHENZENTRUM', 'GROSSRECHENZENTRUM', 'KI-RECHENZENTRUM'][stage],
      hex(stage === 2 ? '#24365a' : '#4a545c'));
  }

  /* =================== Konzert und Oper =================== */
  function concertHall(powered) {
    paved(2, '#c8c1af');
    flat();
    patch(-0.92, 0.42, -0.42, 0.92, '#6d9846');
    patch(0.42, 0.42, 0.92, 0.92, '#6d9846');
    patch(-0.28, 0.3, 0.28, 0.96, '#d8d2c2');
    raised();
    const brick = [182, 108, 82];
    box(-0.1, -0.55, 1.4, 0.6, 26, brick);
    windows({ u: -0.1, v: -0.55, w: 1.4, d: 0.6, h: 26 }, { from: 6, to: 22, floors: 1, columns: 9, powered, wide: 0.34, tall: 0.9 });
    barrel(-0.1, -0.55, 1.4, 0.6, 26, 18, COPPER, brick);
    curtain(-0.1, -0.1, 1.2, 0.3, 20, [150, 196, 210], 0, powered);
    box(-0.1, -0.1, 1.32, 0.42, 2.8, WHITE, { z: 20 });
    flagRow(-0.7, 0.34, -0.44, 0.34, 2, 18);
    people(-0.25, 0.35, 0.25, 0.92, 10);
    trees([[-0.68, 0.68], [0.68, 0.66], [0.82, -0.12]], 0.8);
    label(...iso(-0.1, 0.12, 31), 'KONZERTHAUS', hex('#7a3a28'));
  }

  function philharmonic(powered) {
    paved(2, '#cdc7b6');
    flat();
    disc(0, 0, 0.92, 0.92, '#d9d3c3');
    patch(-0.92, 0.55, -0.45, 0.92, '#6d9846');
    patch(0.45, 0.55, 0.92, 0.92, '#6d9846');
    raised();
    const gold = [216, 172, 84];
    box(-0.12, -0.38, 1.28, 0.8, 26, gold);
    windows({ u: -0.12, v: -0.38, w: 1.28, d: 0.8, h: 26 }, { from: 4, to: 22, floors: 2, columns: 8, powered, wide: 0.5, tall: 0.55 });
    tent(-0.5, -0.42, 0.56, 0.74, 26, 54, gold);
    tent(0.28, -0.38, 0.6, 0.82, 26, 66, [232, 192, 100]);
    curtain(-0.12, 0.14, 0.86, 0.22, 15, [150, 196, 210], 0, powered);
    box(-0.12, 0.14, 1.0, 0.36, 2.6, WHITE, { z: 15 });
    fountain(0.6, 0.38, 0.16);
    flagRow(-0.8, 0.38, -0.46, 0.38, 3, 20);
    people(-0.4, 0.38, 0.3, 0.94, 14);
    trees([[-0.72, 0.76], [0.74, 0.76], [0.84, -0.62]], 0.8);
    label(...iso(-0.12, 0.42, 30), 'PHILHARMONIE', hex('#8a6a1c'));
  }

  function opera(powered) {
    paved(2, '#d2ccbc');
    flat();
    water(-0.92, 0.5, -0.34, 0.9);
    water(0.34, 0.5, 0.92, 0.9);
    patch(-0.22, 0.3, 0.22, 0.96, '#a2343a');
    raised();
    box(0, -0.34, 1.62, 0.96, 9, STONE);
    sail(-0.52, -0.62, 9, 28, 44, 0.9);
    sail(0.02, -0.56, 9, 40, 66, 0.97);
    sail(0.5, -0.42, 9, 34, 52, 1.02);
    sail(-0.4, -0.2, 9, 30, 34, 1.06);
    sail(0.16, -0.04, 9, 26, 28, 1.1);
    curtain(0, 0.08, 1.1, 0.12, 12, [150, 196, 210], 9, powered);
    box(0, 0.08, 1.2, 0.22, 2.4, WHITE, { z: 21 });
    steps(0, 0.16, 0.9);
    flagRow(-0.32, 0.42, -0.32, 0.86, 3, 22);
    flagRow(0.32, 0.42, 0.32, 0.86, 3, 22);
    people(-0.18, 0.34, 0.2, 0.95, 14);
    trees([[-0.86, 0.16], [0.88, 0.12]], 0.75);
    label(...iso(0, 0.36, 36), 'OPERNHAUS', hex('#7d2a2c'));
  }

  /* =================== Ausbaustufen bestehender Gebäude =================== */
  function bigSchool(powered, stage) {
    lot('#b9ae93', 0.47);
    patch(0.04, 0.12, 0.45, 0.45, '#b2654a');
    poly([iso(0.08, 0.16), iso(0.41, 0.16), iso(0.41, 0.41), iso(0.08, 0.41)], null, 'rgba(255,255,255,.75)', 0.7);
    patch(-0.45, 0.33, -0.04, 0.45, '#729049');
    raised();
    const glazing = { floors: 3, columns: 7, powered, frame: [240, 234, 218], wide: 0.56, tall: 0.66 };
    if (stage === 1) {
      const wall = hex('#d5a65c'), roof = hex('#84432f');
      block(0.0, -0.27, 0.86, 0.28, 23, wall, glazing);
      gable(0.0, -0.27, 0.86, 0.28, 23, 9, roof, wall, 'u');
      block(-0.29, 0.04, 0.26, 0.34, 21, wall, { ...glazing, columns: 3 });
      gable(-0.29, 0.04, 0.26, 0.34, 21, 8, roof, wall, 'v');
      box(0.27, -0.02, 0.36, 0.24, 9, [214, 214, 208]);
      barrel(0.27, -0.02, 0.36, 0.24, 9, 8, [130, 150, 164], [214, 214, 208]);
      label(2, -40, 'GESAMTSCHULE', hex('#7a4d16'));
    } else {
      const wall = [232, 226, 212];
      block(0.04, -0.28, 0.8, 0.26, 26, wall, { ...glazing, floors: 4 });
      flatRoof(0.04, -0.28, 0.8, 0.26, 26, [104, 148, 80], wall);
      box(-0.3, -0.06, 0.18, 0.18, 40, hex('#b5694a'));
      hipRoof(-0.3, -0.06, 0.18, 0.18, 40, 12, [74, 90, 104]);
      const [x, y] = iso(-0.3, 0.03, 34);
      dot(x, y, 2.8, '#f6f1e2');
      line([x, y], [x, y - 2], '#33302a', 0.6);
      curtain(-0.28, 0.17, 0.3, 0.22, 17, [120, 176, 196], 0, powered);
      flatRoof(-0.28, 0.17, 0.3, 0.22, 17, [150, 150, 140], wall);
      curtain(0.28, -0.03, 0.34, 0.22, 20, [120, 176, 196], 0, powered);
      flatRoof(0.28, -0.03, 0.34, 0.22, 20, [104, 148, 80], wall);
      for (const t of [-0.14, 0, 0.14]) patch(0.04 + t - 0.05, -0.31, 0.04 + t + 0.05, -0.23, '#24406a', 28);
      label(3, -50, 'BILDUNGSCAMPUS', hex('#7a4d16'));
    }
    tree(-0.41, 0.4, 0.65);
    tree(0.43, 0.02, 0.6);
    bush(-0.1, 0.41);
    people(0.08, 0.16, 0.4, 0.4, 6);
  }

  function museumQuarter(powered) {
    paved(2, '#cdc8ba');
    flat();
    patch(-0.96, 0.5, -0.24, 0.96, '#6d9846');
    patch(0.05, 0.2, 0.92, 0.92, '#b9b4a6');
    raised();
    const white = [240, 238, 232];
    box(-0.22, -0.64, 1.36, 0.5, 34, white);
    windows({ u: -0.22, v: -0.64, w: 1.36, d: 0.5, h: 34 }, { from: 22, to: 30, floors: 1, columns: 12, powered, wide: 0.9, tall: 0.7 });
    flatRoof(-0.22, -0.64, 1.34, 0.48, 34, [188, 190, 190], white);
    curtain(-0.22, -0.66, 0.72, 0.3, 10, [140, 186, 204], 35.4, powered);
    // dunkler Neubau
    box(0.6, -0.42, 0.46, 0.7, 46, [64, 68, 78]);
    wallRect({ u: 0.6, v: -0.42, w: 0.46, d: 0.7, h: 46 }, 'L', 0.12, 0.88, 28, 38, powered ? '#ffd684' : '#7a8894');
    glow({ u: 0.6, v: -0.42, w: 0.46, d: 0.7, h: 46 }, 'L', 0.12, 0.88, 28, 38, '#ffe6ac');
    box(-0.66, 0.04, 0.5, 0.72, 28, [196, 150, 112]);
    flatRoof(-0.66, 0.04, 0.48, 0.7, 28, [150, 128, 108]);
    box(-0.04, -0.14, 0.62, 0.4, 20, white);
    portico(-0.04, 0.12, 0.56, 18, STONE, 5);
    glassPyramid(0.52, 0.54, 0.3, 32);
    box(-0.52, 0.76, 0.14, 0.14, 4, [150, 146, 138]);
    dome(-0.52, 0.76, 6, 7, [188, 110, 70]);
    flagRow(0.05, 0.5, 0.05, 0.86, 3, 22);
    trees([[-0.86, 0.82], [-0.3, 0.88]], 0.8);
    people(-0.2, 0.28, 0.2, 0.9, 14);
    label(...iso(-0.2, -0.22, 48), 'MUSEUMSQUARTIER', hex('#4a4a52'));
  }

  function glassPyramid(u, v, r, height) {
    const top = iso(u, v, height);
    castBox(u, v, r * 1.3, r * 1.3, height * 0.65);
    for (const [a, b, color] of [
      [[u - r, v - r], [u + r, v - r], 'rgba(150,196,214,.9)'], [[u - r, v - r], [u - r, v + r], 'rgba(196,230,240,.9)'],
      [[u + r, v - r], [u + r, v + r], 'rgba(88,134,156,.92)'], [[u - r, v + r], [u + r, v + r], 'rgba(140,190,210,.92)']
    ]) {
      poly([iso(a[0], a[1]), iso(b[0], b[1]), top], color, 'rgba(240,248,250,.85)', 0.7);
      for (const t of [0.33, 0.66]) {
        line(iso(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), top, 'rgba(240,248,250,.5)', 0.5);
      }
    }
  }

  function nationalMuseum(powered) {
    paved(2, '#d6d0bf');
    flat();
    patch(-0.2, 0.1, 0.2, 0.96, '#a2343a');
    patch(-0.92, 0.5, -0.34, 0.92, '#5f9a44');
    patch(0.34, 0.5, 0.92, 0.92, '#5f9a44');
    raised();
    const glazing = { floors: 2, columns: 9, powered, wide: 0.34, tall: 0.78, frame: [250, 244, 228] };
    block(0, -0.68, 1.76, 0.46, 34, STONE, glazing);
    hipRoof(0, -0.68, 1.76, 0.46, 34, 11, [92, 100, 108]);
    for (const u of [-0.7, 0.7]) {
      block(u, -0.24, 0.38, 0.56, 30, STONE, { ...glazing, columns: 4 });
      hipRoof(u, -0.24, 0.38, 0.56, 30, 9, [92, 100, 108]);
    }
    block(0, -0.38, 0.8, 0.62, 40, STONE, { ...glazing, columns: 5 });
    flatRoof(0, -0.38, 0.8, 0.62, 40, [180, 168, 142], STONE);
    cylinder(0, -0.42, 0.28, 14, STONE, { z: 41 });
    dome(0, -0.42, 20, 55, COPPER);
    cylinder(0, -0.42, 0.045, 7, GOLD, { z: 73, shadow: false });
    dot(...iso(0, -0.42, 83), 2.4, '#e6c25a');
    steps(0, 0.02, 0.86);
    portico(0, -0.04, 0.76, 28, STONE, 8);
    for (const u of [-0.5, 0.5]) wallRect({ u, v: -0.1, w: 0.1, d: 0.2, h: 30 }, 'L', 0.1, 0.9, 8, 26, '#8a2a2e');
    glassPyramid(-0.62, 0.56, 0.19, 18);
    fountain(0.62, 0.58, 0.18);
    flagRow(-0.28, 0.4, -0.28, 0.86, 3, 20);
    flagRow(0.28, 0.4, 0.28, 0.86, 3, 20);
    people(-0.18, 0.16, 0.2, 0.94, 14);
    trees([[-0.9, 0.9], [0.9, 0.9]], 0.75);
    label(...iso(0, 0.3, 52), 'NATIONALMUSEUM', hex('#4a4a52'));
  }

  function pitch() {
    patch(-0.62, -0.42, 0.62, 0.42, '#4f9c3a');
    for (let k = 0; k < 8; k++) if (k % 2) patch(-0.62 + k * 0.155, -0.42, -0.465 + k * 0.155, 0.42, '#5cae45');
    const white = 'rgba(255,255,255,.85)';
    poly([iso(-0.58, -0.38), iso(0.58, -0.38), iso(0.58, 0.38), iso(-0.58, 0.38)], null, white, 0.8);
    line(iso(0, -0.38), iso(0, 0.38), white, 0.8);
    ring(0, 0, 0.14, 0.14, white, 0.016);
  }

  // Schüssel mit Rängen; `shell` malt die vordere Außenwand
  function bowl(cu, cv, scale, seats, shell, height) {
    const back = [Math.PI * 0.75, Math.PI * 1.75], front = [-Math.PI * 0.25, Math.PI * 0.75];
    tier(cu, cv, 1.34 * scale, 0.84 * scale, 3, height, (a) => rgb(seats, 1 + 0.12 * Math.sin(a * 9)), ...back);
    for (let k = 0; k < 220; k++) {
      const a = between(back[0], back[1]), r = between(0.88, 1.3);
      const [x, y] = iso(cu + Math.cos(a) * r * scale, cv + Math.sin(a) * r * scale, 3 + ((r - 0.84) / 0.5) * (height - 3) + 1.4);
      K.ctx.fillStyle = pick(['#f2eee2', '#e7c34a', '#3c6cae', '#2d2d34', '#c9413a']);
      K.ctx.fillRect(x, y, 1.5, 1.5);
    }
    tier(cu, cv, 1.34 * scale, 0.88 * scale, height * 0.55, 3, (a) => rgb(seats, 0.85 + 0.1 * Math.sin(a * 9)), ...front);
    const point = (a, z, r) => iso(cu + Math.cos(a) * r * scale, cv + Math.sin(a) * r * scale, z);
    for (let a = front[0]; a < front[1] - 0.001; a += Math.PI / 14) {
      const b = Math.min(front[1], a + Math.PI / 14);
      shell(a, b, point, 0.72 + 0.3 * Math.max(0, Math.sin(a - 0.4)));
    }
  }

  function arena(powered) {
    paved(3, '#a8a499');
    flat();
    disc(0, 0, 1.12, 1.12, '#8a5a48');
    pitch();
    raised();
    people(-0.5, -0.32, 0.5, 0.32, 18);
    castBox(0, 0, 2.1, 2.1, 40);
    bowl(0, 0, 1, [56, 96, 166], (a, b, point, light) => {
      poly([point(a, 0, 1.42), point(b, 0, 1.42), point(b, 36, 1.46), point(a, 36, 1.46)], rgb([222, 226, 230], light),
        'rgba(70,80,92,.5)', 0.5);
      const band = Math.floor(a * 5) % 2 ? '#e0483c' : '#f2f2f0';
      poly([point(a, 16, 1.44), point(b, 16, 1.44), point(b, 27, 1.45), point(a, 27, 1.45)],
        powered ? band : 'rgba(60,70,82,.85)');
    }, 36);
    // Dachring ringsum
    const roof = (a) => rgb([236, 238, 240], 0.9 + 0.1 * Math.sin(a * 11));
    tier(0, 0, 1.52, 1.08, 46, 42, roof, Math.PI * 0.75, Math.PI * 1.75);
    for (let a = -Math.PI * 0.25; a < Math.PI * 0.75; a += Math.PI / 7) {
      line(iso(Math.cos(a) * 1.46, Math.sin(a) * 1.46, 36), iso(Math.cos(a) * 1.5, Math.sin(a) * 1.5, 46), '#9aa2aa', 1.4);
    }
    tier(0, 0, 1.52, 1.18, 46, 43, roof, -Math.PI * 0.25, Math.PI * 0.75);
    for (const [u, v] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) flag(u, v, 24, pick(FLAGS));
    people(0.2, 1.2, 1.4, 1.45, 16);
    label(...iso(0.95, 0.95, 54), 'ARENA', hex('#1f4f8a'));
  }

  function olympicPark(powered) {
    meadow(3);
    flat();
    water(-1.4, 0.72, -0.62, 1.38);
    disc(0.22, -0.1, 1.12, 1.12, '#c98a62');
    for (const r of [1.02, 0.96, 0.9]) ring(0.22, -0.1, r, r * 0.9, 'rgba(255,255,255,.7)', 0.012);
    pathway([[-1.45, 0.3], [-0.7, 0.9], [0.3, 1.3], [1.45, 1.2]], 0.14, '#e4ded0');
    flat();
    patch(-0.3, -0.45, 0.74, 0.25, '#4f9c3a');
    poly([iso(-0.26, -0.41), iso(0.7, -0.41), iso(0.7, 0.21), iso(-0.26, 0.21)], null, 'rgba(255,255,255,.85)', 0.8);
    raised();
    mast(-1.12, -1.12, 118, '#cfd4d8');
    people(-0.2, -0.35, 0.65, 0.15, 14);
    castBox(0.22, -0.1, 1.7, 1.7, 30);
    bowl(0.22, -0.1, 0.84, [70, 132, 120], (a, b, point, light) => {
      poly([point(a, 0, 1.38), point(b, 0, 1.38), point(b, 15, 1.38), point(a, 15, 1.38)], rgb([214, 212, 204], light),
        'rgba(80,80,76,.4)', 0.5);
      poly([point(a, 4, 1.39), point(b, 4, 1.39), point(b, 9, 1.39), point(a, 9, 1.39)],
        powered ? 'rgba(160,205,220,.9)' : 'rgba(60,70,82,.85)');
    }, 28);
    // Zeltdach an Masten, das sich über die Tribünen spannt
    for (const [u, v, h] of [[-0.9, 0.2, 58], [-0.72, -0.72, 66], [0.12, -1.2, 62], [1.12, -0.98, 54]]) {
      line(iso(u, v), iso(u, v, h), '#8c9298', 1.6);
    }
    tent(-0.66, -0.22, 0.62, 0.8, 34, 62, [226, 236, 240]);
    tent(-0.22, -0.82, 0.8, 0.62, 34, 68, [232, 240, 244]);
    tent(0.6, -0.9, 0.72, 0.56, 32, 56, [226, 236, 240]);
    flagRow(0.55, 1.1, 1.38, 0.55, 8, 24);
    // olympische Fackel
    cylinder(1.22, -0.22, 0.05, 26, [214, 210, 200]);
    const [x, y] = iso(1.22, -0.22, 28);
    dot(x, y - 2, 3.4, '#ff8c2a');
    dot(x, y - 4, 1.8, '#ffd24a');
    people(-0.3, 1.0, 1.3, 1.4, 22);
    trees([[-1.35, 0.2], [-1.3, -0.5], [-0.35, 1.32], [0.2, 1.1], [0.95, 1.35], [1.35, 0.95], [1.35, 0.2], [1.3, -1.3]], 0.85);
    label(...iso(0.9, 0.78, 34), 'OLYMPIAPARK', hex('#1f6a58'));
  }

  /* ---------- Welche Stufe sieht wie aus? ---------- */
  const staged = (...painters) => (powered, variant, look, stage = 0) => painters[stage](powered, stage);
  const asBuilt = {
    school: root.Art.civic[T.SCHOOL], museum: root.Art.civic[T.MUSEUM], stadium: root.Art.civic[T.STADIUM]
  };

  Object.assign(root.Art.civic, {
    [T.FAIRGROUND]: staged(fairHalls, worldFair, expo),
    [T.CONGRESS]: staged(congressBase, congressBase, congressBase),
    [T.HOTEL]: staged(cityHotel, hotelTower, grandHotel),
    [T.TECHPARK]: staged(techPark, techPark, futureLab),
    [T.DATACENTER]: staged(dataCenter, dataCenter, dataCenter),
    [T.CONCERTHALL]: staged(concertHall, philharmonic, opera),
    [T.SCHOOL]: staged((powered) => asBuilt.school(powered), bigSchool, bigSchool),
    [T.MUSEUM]: staged((powered) => asBuilt.museum(powered), museumQuarter, nationalMuseum),
    [T.STADIUM]: staged((powered) => asBuilt.stadium(powered), arena, olympicPark)
  });
})(window);
