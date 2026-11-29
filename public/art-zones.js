/* Stadtbaumeister – die Bauarten der Wohn-, Gewerbe- und Industriegebäude
 *
 * Je Zone gibt es hier 5 Ausbaustufen mit jeweils 4 Entwürfen (Stufe 6 steht in art-future.js). `rich` sagt, in welcher
 * Wohlstandslage (0 einfach, 1 mittel, 2 gehoben) ein Entwurf vorkommt.
 */
(function (root) {
  'use strict';
  const { T } = root.Sim;
  const K = root.Art.kit;
  const {
    BRICK, PLASTER, CONCRETE, TILE_ROOF, FLAT_ROOF, GLASS,
    flat, raised, pick, between, rgb, hex, iso, poly, line, dot, ellipse, patch, onGround,
    box, onWall, wallRect, windows, block, curtain, gable, cylinder, chimney,
    leafTree, tree, bush, hedge, car, label, lot, speckle, parkingBays, crane
  } = K;

  /* ---------- Gemeinsame Bausteine ---------- */
  const WHITE_FRAME = [232, 228, 216];

  function garden(color = '#6f9143') {
    lot(color, 0.47);
    speckle(50, ['#5f8238', '#82a350', '#97ab5c']);
  }

  function paving(color = '#aaa597') {
    lot(color, 0.47);
    speckle(40, ['#9a9588', '#b7b2a4'], 0.45);
  }

  // Zeltdach über quadratischen Häusern
  function hipRoof(u, v, w, d, z, rise, color) {
    const u0 = u - w / 2 - 0.02, u1 = u + w / 2 + 0.02, v0 = v - d / 2 - 0.02, v1 = v + d / 2 + 0.02;
    const top = iso(u, v, z + rise);
    K.castBox(u, v, w * 0.6, d * 0.6, rise * 0.7, z);
    K.occlude(u, v, w * 0.8, d * 0.8, z, z + rise * 0.7);
    poly([iso(u0, v0, z), iso(u1, v0, z), top], rgb(color, 0.9));
    poly([iso(u0, v0, z), iso(u0, v1, z), top], rgb(color, 1.2));
    poly([iso(u1, v0, z), iso(u1, v1, z), top], rgb(color, 0.7));
    poly([iso(u0, v1, z), iso(u1, v1, z), top], rgb(color, 1.05));
  }

  function flatRoof(u, v, w, d, z, color = FLAT_ROOF, rim = [214, 210, 200]) {
    box(u, v, w + 0.02, d + 0.02, 1.4, rim, { z, shadow: false, roof: color });
  }

  function roofUnits(u, v, w, d, z, count) {
    for (let k = 0; k < count; k++) {
      box(u + between(-w / 3, w / 3), v + between(-d / 3, d / 3), 0.09, 0.08, between(2, 4), [172, 176, 178], { z, shadow: false });
    }
  }

  function solar(u0, v0, u1, v1, z) {
    patch(u0, v0, u1, v1, '#2c4670', z);
    for (let t = 0.25; t < 1; t += 0.25) {
      line(iso(u0 + (u1 - u0) * t, v0, z), iso(u0 + (u1 - u0) * t, v1, z), 'rgba(190,215,240,.55)', 0.4);
    }
    line(iso(u0, (v0 + v1) / 2, z), iso(u1, (v0 + v1) / 2, z), 'rgba(190,215,240,.55)', 0.4);
  }

  function parasol(u, v, color) {
    const [x, y] = iso(u, v);
    line([x, y], [x, y - 6], '#5a5048', 0.7);
    ellipse(x, y - 6, 4.6, 2.4, color);
    ellipse(x - 1, y - 6.7, 2.4, 1.2, 'rgba(255,255,255,.35)');
  }

  function flag(u, v, h, color) {
    line(iso(u, v), iso(u, v, h), '#c9cdd1', 0.7);
    const [x, y] = iso(u, v, h);
    poly([[x, y], [x + 7, y + 1.5], [x, y + 4]], color);
  }

  function pool(u0, v0, u1, v1) {
    patch(u0 - 0.025, v0 - 0.025, u1 + 0.025, v1 + 0.025, '#e4ded0');
    patch(u0, v0, u1, v1, '#4fb3cf');
    line(iso(u0 + 0.03, (v0 + v1) / 2), iso(u1 - 0.03, (v0 + v1) / 2), 'rgba(255,255,255,.5)', 0.5);
  }

  function truck(u, v, alongU, color) {
    const cab = alongU ? [u + 0.12, v] : [u, v + 0.12];
    box(u - (alongU ? 0.02 : 0), v - (alongU ? 0 : 0.02), alongU ? 0.22 : 0.09, alongU ? 0.09 : 0.22, 5.4,
      [226, 224, 216], { z: 1.2, shadow: false });
    box(cab[0], cab[1], alongU ? 0.07 : 0.09, alongU ? 0.09 : 0.07, 4.6, color, { z: 1, shadow: false });
  }

  // Zeile von Fenstern und einer Tür im Erdgeschoss
  function shopfront(b, powered, accent) {
    for (let k = 0; k < 3; k++) {
      const t = 0.05 + k * 0.32;
      wallRect(b, 'L', t, t + 0.26, 0.8, 6.4, powered ? '#a9cbd6' : '#3b4752');
      wallRect(b, 'L', t + 0.11, t + 0.14, 0.8, 6.4, '#38424c');
      if (powered) K.glow(b, 'L', t + 0.01, t + 0.25, 1, 6.2, '#ffe3a1');
    }
    if (accent) wallRect(b, 'L', 0.03, 0.97, 7.2, 9.4, rgb(accent));
  }

  function awning(b, accent, z = 7.4) {
    for (let k = 0; k < 10; k++) {
      const t = 0.03 + k * 0.094;
      const a = onWall(b, 'L', t, z), c = onWall(b, 'L', t + 0.094, z);
      poly([a, c, [c[0] - 3.2, c[1] + 4], [a[0] - 3.2, a[1] + 4]], k % 2 ? '#eee9dc' : rgb(accent, 1.12));
    }
  }

  const ACCENTS = [[168, 48, 42], [38, 104, 148], [196, 128, 28], [52, 120, 80], [92, 62, 112]];

  /* =================== Wohnen =================== */
  function cottage(u, v, w, d, axis, wall = pick(K.random() < 0.3 ? BRICK : PLASTER), roof = pick(TILE_ROOF), h = between(8, 10)) {
    box(u, v, w, d, h, wall);
    const b = { u, v, w, d, h };
    const doorSide = axis === 'u' ? 'L' : 'R';
    const otherSide = axis === 'u' ? 'R' : 'L';
    wallRect(b, doorSide, 0.42, 0.58, 0, 5.4, rgb(pick([[104, 66, 44], [58, 82, 96], [110, 40, 34]])));
    for (const t of [0.1, 0.68]) {
      wallRect(b, doorSide, t - 0.015, t + 0.235, 2.4, 6.6, '#f2efe6');
      wallRect(b, doorSide, t, t + 0.22, 2.9, 6.1, '#46607a');
    }
    const lit = K.random() < 0.5 ? 0.1 : 0.68;
    if (K.random() < 0.75) K.glow(b, doorSide, lit, lit + 0.22, 2.9, 6.1, '#ffd684');
    wallRect(b, otherSide, 0.3, 0.7, 2.9, 6.3, rgb([58, 76, 96], otherSide === 'R' ? 0.85 : 1.1));
    gable(u, v, w, d, h, between(6.5, 8.5), roof, wall, axis);
    box(u + (axis === 'u' ? -w * 0.25 : -0.02), v + (axis === 'u' ? -0.02 : -d * 0.25), 0.045, 0.045, 7, pick(BRICK), { z: h + 2, shadow: false });
  }

  // Stufe 1
  function familyHouses() {
    garden();
    patch(-0.47, 0.04, 0.47, 0.11, '#b7ad99');
    patch(0.2, 0.11, 0.34, 0.47, '#9d9992');
    patch(-0.4, 0.34, -0.1, 0.44, '#8c6f4a');
    speckle(14, ['#d96f6f', '#e8d35e', '#ffffff'], 0.4, 1.2);
    raised();
    hedge(-0.45, -0.45, 0.45, -0.45, 12);
    cottage(-0.2, -0.2, between(0.3, 0.36), between(0.24, 0.28), 'u');
    tree(between(0.24, 0.34), between(-0.32, -0.2), between(0.75, 0.95));
    if (K.random() < 0.6) tree(-0.36, 0.2, between(0.6, 0.8));
    cottage(0.06, 0.24, between(0.22, 0.26), between(0.28, 0.32), 'v');
    if (K.random() < 0.7) car(0.27, 0.37, false);
    hedge(0.46, -0.4, 0.46, 0.02, 5);
  }

  function farmhouse() {
    garden('#7d9047');
    patch(-0.45, 0.08, 0.1, 0.45, '#8f7448');
    for (let v = 0.12; v < 0.44; v += 0.055) line(iso(-0.43, v), iso(0.08, v), '#b79d57', 1.3);
    patch(0.14, 0.06, 0.45, 0.45, '#a59576');
    raised();
    cottage(0.18, -0.2, 0.32, 0.24, 'u', hex('#ded2b6'), hex('#7f3f32'), 9);
    box(-0.24, -0.2, 0.34, 0.28, 11, [150, 66, 48]);
    wallRect({ u: -0.24, v: -0.2, w: 0.34, d: 0.28 }, 'L', 0.32, 0.68, 0, 8, '#e8dfc8');
    gable(-0.24, -0.2, 0.34, 0.28, 11, 10, [96, 74, 62], [150, 66, 48], 'u');
    cylinder(-0.38, 0.01, 0.045, 17, [178, 174, 162]);
    box(0.28, 0.26, 0.14, 0.09, 4, [58, 112, 52]);
    box(0.31, 0.26, 0.06, 0.09, 3, [64, 82, 92], { z: 4, shadow: false });
    tree(0.4, 0.04, 0.9);
    for (const u of [-0.3, -0.12]) dot(...iso(u, 0.04, 2), 2.6, '#c9a64a');
  }

  function bungalow() {
    garden();
    patch(0.1, 0.0, 0.42, 0.47, '#a29d93');
    patch(-0.4, 0.1, -0.05, 0.4, '#7ba348');
    raised();
    const wall = pick([hex('#e9e2d2'), hex('#cdbfa8'), hex('#b9c2bd')]);
    block(-0.14, -0.18, 0.54, 0.32, 8, wall, { floors: 1, columns: 3, powered: true, frame: WHITE_FRAME });
    hipRoof(-0.14, -0.18, 0.54, 0.32, 8, 7, pick(TILE_ROOF));
    box(0.27, -0.16, 0.22, 0.24, 7, wall);
    flatRoof(0.27, -0.16, 0.22, 0.24, 7);
    wallRect({ u: 0.27, v: -0.16, w: 0.22, d: 0.24 }, 'L', 0.12, 0.88, 0, 5.6, '#7f858a');
    car(0.27, 0.18, false);
    tree(-0.36, 0.3, 0.85);
    bush(-0.1, 0.36);
    bush(0.0, 0.36);
    hedge(-0.46, -0.4, -0.46, 0.2, 7);
  }

  function villa() {
    garden('#5f9040');
    patch(0.0, 0.2, 0.12, 0.47, '#d4cbb4');
    pool(0.16, 0.08, 0.4, 0.34);
    raised();
    hedge(-0.45, -0.46, 0.46, -0.46, 14);
    const wall = pick([hex('#f1ebdd'), hex('#e8d8b8'), hex('#f3f1ea')]);
    block(-0.13, -0.14, 0.48, 0.34, 15, wall, { floors: 2, columns: 4, powered: true, frame: [250, 248, 240] });
    hipRoof(-0.13, -0.14, 0.48, 0.34, 15, 9, pick([hex('#8e4a38'), hex('#4f545c')]));
    box(0.2, -0.22, 0.2, 0.22, 8, wall);
    flatRoof(0.2, -0.22, 0.2, 0.22, 8, [150, 118, 96]);
    for (const t of [-0.2, -0.06]) line(iso(t, 0.05), iso(t, 0.05, 9), '#f4f1e6', 1.6);
    box(-0.13, 0.05, 0.22, 0.08, 1.4, wall, { z: 9, shadow: false });
    tree(-0.34, 0.26, 1);
    tree(0.4, -0.06, 0.8);
    parasol(0.38, 0.42, '#e5e0cf');
    hedge(-0.46, 0.46, -0.06, 0.46, 6);
    car(-0.24, 0.36, true, [32, 36, 42]);
  }

  // Stufe 2
  function terracedHouses() {
    garden();
    patch(-0.47, 0.2, 0.47, 0.28, '#bab4a5');
    raised();
    tree(-0.34, -0.36, 0.7);
    tree(0.3, -0.38, 0.8);
    const walls = [hex('#e6d3b0'), hex('#c9876b'), hex('#d8dcd2'), hex('#e3b96f'), hex('#a8bcc4')];
    const start = Math.floor(K.random() * 5);
    for (let k = 0; k < 4; k++) {
      const u = -0.33 + k * 0.22;
      const wall = walls[(start + k) % 5], h = 13 + (k % 2);
      box(u, -0.08, 0.2, 0.3, h, wall);
      const b = { u, v: -0.08, w: 0.2, d: 0.3 };
      wallRect(b, 'L', 0.55, 0.85, 0, 5.2, '#5a4436');
      wallRect(b, 'L', 0.14, 0.44, 2.2, 5.6, '#46607a');
      for (const t of [0.14, 0.56]) wallRect(b, 'L', t, t + 0.3, 7.6, 11, '#46607a');
      if ((k + start) % 3) K.glow(b, 'L', k % 2 ? 0.14 : 0.56, k % 2 ? 0.44 : 0.86, 7.6, 11, '#ffd684');
      if ((k + start) % 2) K.glow(b, 'L', 0.14, 0.44, 2.2, 5.6, '#ffe6ac');
      gable(u, -0.08, 0.2, 0.3, h, 8, pick(TILE_ROOF), wall, 'v');
      bush(u - 0.05, 0.12, 0.7);
    }
    hedge(-0.45, 0.45, 0.45, 0.45, 14);
    car(-0.2, 0.37, true);
  }

  function duplex() {
    garden();
    patch(-0.06, -0.47, 0.06, 0.47, '#bdb6a4');
    raised();
    const roof = pick(TILE_ROOF);
    cottage(-0.02, -0.24, 0.62, 0.3, 'u', pick(PLASTER), roof, 13);
    cottage(-0.05, 0.2, 0.58, 0.28, 'u', pick(BRICK), pick(TILE_ROOF), 13);
    tree(0.38, -0.3, 0.8);
    tree(0.38, 0.08, 0.65);
    car(0.36, 0.34, false);
    hedge(-0.46, -0.46, -0.46, 0.4, 10);
  }

  function townVillas() {
    garden('#689244');
    patch(-0.47, -0.04, 0.47, 0.06, '#cbc3ad');
    patch(-0.04, -0.47, 0.06, 0.47, '#cbc3ad');
    raised();
    tree(0.26, -0.28, 1);
    for (const [u, v] of [[-0.24, -0.24], [-0.24, 0.24], [0.25, 0.24]]) {
      const wall = pick([hex('#efe6d2'), hex('#e2c9a0'), hex('#f0eee6'), hex('#d9b9a0')]);
      block(u, v, 0.32, 0.3, 16, wall, { floors: 3, columns: 3, powered: true, frame: WHITE_FRAME });
      hipRoof(u, v, 0.32, 0.3, 16, 8, pick(TILE_ROOF));
    }
    bush(0.4, -0.06);
    bush(0.1, -0.4);
  }

  function courtHouses() {
    paving();
    patch(-0.1, -0.05, 0.36, 0.38, '#73944a');
    raised();
    const wall = pick([...PLASTER, ...BRICK]), roof = pick(TILE_ROOF);
    const glazing = { floors: 2, columns: 4, powered: true, frame: WHITE_FRAME };
    block(0.02, -0.28, 0.76, 0.26, 14, wall, glazing);
    gable(0.02, -0.28, 0.76, 0.26, 14, 7, roof, wall, 'u');
    block(-0.28, 0.08, 0.24, 0.42, 14, wall, glazing);
    gable(-0.28, 0.08, 0.24, 0.42, 14, 7, roof, wall, 'v');
    tree(0.12, 0.14, 1);
    parasol(0.3, 0.26, '#c65a44');
    hedge(-0.05, 0.43, 0.42, 0.43, 7);
  }

  // Stufe 3
  function apartments() {
    lot('#7a9150', 0.47);
    patch(-0.47, 0.2, 0.47, 0.47, '#aaa597');
    patch(-0.08, -0.05, 0.14, 0.47, '#bdb7a6');
    speckle(40, ['#66853f', '#8ea45a']);
    raised();
    const wall = pick(K.random() < 0.5 ? BRICK : PLASTER);
    const roof = pick(TILE_ROOF);
    const h = 23 + Math.floor(between(0, 7));
    block(-0.04, -0.27, 0.78, 0.3, h, wall, { floors: 4, columns: 4, powered: true, frame: WHITE_FRAME });
    if (K.random() < 0.6) gable(-0.04, -0.27, 0.78, 0.3, h, 8, roof, wall, 'u');
    else {
      flatRoof(-0.04, -0.27, 0.76, 0.28, h);
      box(0.14, -0.28, 0.13, 0.1, 4, CONCRETE[1], { z: h + 1.4 });
    }
    const side = h - Math.floor(between(3, 8));
    block(-0.3, 0.1, 0.26, 0.42, side, wall, { floors: 3, columns: 3, powered: true, frame: WHITE_FRAME });
    flatRoof(-0.3, 0.1, 0.24, 0.4, side);
    const b = { u: -0.04, v: -0.27, w: 0.78, d: 0.3 };
    for (let floor = 1; floor < 4; floor++) {
      for (const t of [0.5, 0.76]) wallRect(b, 'L', t, t + 0.17, floor * (h / 4) - 0.8, floor * (h / 4) + 1.6, 'rgba(240,238,230,.88)');
    }
    wallRect(b, 'L', 0.38, 0.47, 0, 6, '#4a3a30');
    tree(0.26, 0.04, 0.85);
    tree(0.34, 0.2, 0.65);
    hedge(-0.12, 0.45, -0.42, 0.45, 6);
    car(0.28, 0.36, true);
    if (K.random() < 0.6) car(0.28, 0.25, true);
  }

  function oldTownBlock() {
    paving('#a39c8e');
    patch(-0.2, -0.2, 0.2, 0.2, '#6d8b47');
    raised();
    const wall = pick([hex('#d8b98c'), hex('#c98f72'), hex('#e0d3b4'), hex('#b9a58f')]);
    const roof = hex('#4c4a52');
    const wing = (u, v, w, d, axis) => {
      block(u, v, w, d, 25, wall, { from: 7, floors: 3, columns: 4, powered: true, frame: [244, 236, 214], wide: 0.46, tall: 0.7 });
      const b = { u, v, w, d, h: 25 };
      windows(b, { from: 0, to: 7, floors: 1, columns: 3, powered: true, wide: 0.7, tall: 0.7 });
      for (const z of [7, 24]) {
        line(onWall(b, 'L', 0, z), onWall(b, 'L', 1, z), '#f1e8d0', 1);
        line(onWall(b, 'R', 0, z), onWall(b, 'R', 1, z), '#cfc4a8', 1);
      }
      gable(u, v, w, d, 25, 9, roof, wall, axis);
    };
    wing(0, -0.3, 0.84, 0.24, 'u');
    wing(-0.3, 0.06, 0.24, 0.46, 'v');
    tree(0.02, 0.02, 0.8);
    wing(0.29, 0.1, 0.24, 0.4, 'v');
  }

  function rowBlocks() {
    garden();
    patch(-0.47, -0.2, 0.47, -0.12, '#bdb6a4');
    patch(-0.47, 0.18, 0.47, 0.26, '#bdb6a4');
    raised();
    const wall = pick(PLASTER), roof = pick(TILE_ROOF);
    for (const v of [-0.34, 0.03, 0.38]) {
      block(-0.03, v, 0.76, 0.17, 20, wall, { floors: 3, columns: 6, powered: true, frame: WHITE_FRAME });
      const b = { u: -0.03, v, w: 0.76, d: 0.17 };
      for (const t of [0.12, 0.45, 0.78]) wallRect(b, 'L', t, t + 0.08, 0, 19, rgb(pick(ACCENTS), 1.15, 0.75));
      gable(-0.03, v, 0.76, 0.17, 20, 5, roof, wall, 'u');
    }
    for (const v of [-0.16, 0.2]) tree(0.42, v, 0.6);
  }

  function cubeHouses() {
    garden('#6d9048');
    patch(-0.47, 0.22, 0.47, 0.47, '#b3ae9f');
    raised();
    const white = [236, 234, 228], accent = pick([[176, 104, 72], [86, 100, 112], [150, 128, 96]]);
    const cube = (u, v, w, h) => {
      block(u, v, w, w, h, white, { floors: Math.round(h / 7), columns: 3, powered: true, wide: 0.7, tall: 0.6, frame: [70, 76, 84] });
      wallRect({ u, v, w, d: w }, 'L', 0.62, 0.9, 0, h, rgb(accent, 1, 0.9));
      flatRoof(u, v, w, w, h, [168, 150, 120]);
      bush(u - w / 4, v, 0.5);
      box(u + w / 5, v - w / 5, w * 0.4, w * 0.4, 5, white, { z: h + 1.4 });
    };
    cube(-0.24, -0.24, 0.34, 22);
    cube(0.23, -0.2, 0.34, 28);
    cube(-0.22, 0.2, 0.34, 18);
    tree(0.26, 0.16, 0.8);
    car(0.18, 0.36, true);
  }

  // Stufe 4
  function slabBlock() {
    paving();
    patch(-0.47, 0.06, 0.47, 0.47, '#728f49');
    patch(-0.47, 0.34, 0.47, 0.42, '#bdb6a4');
    raised();
    const wall = pick([hex('#d9d5ca'), hex('#cbc6b6'), hex('#bfc7cb')]), accent = pick(ACCENTS);
    const h = 44 + Math.floor(between(0, 8));
    block(-0.02, -0.2, 0.86, 0.3, h, wall, { floors: 8, columns: 6, powered: true, wide: 0.6, tall: 0.58 });
    const b = { u: -0.02, v: -0.2, w: 0.86, d: 0.3 };
    for (const t of [0.17, 0.5, 0.83]) wallRect(b, 'L', t - 0.025, t + 0.025, 0, h, rgb(accent, 1.1));
    flatRoof(-0.02, -0.2, 0.84, 0.28, h);
    for (const u of [-0.26, 0.2]) box(u, -0.22, 0.12, 0.14, 5, wall, { z: h + 1.4 });
    tree(-0.3, 0.2, 0.9);
    tree(0.1, 0.18, 0.75);
    tree(0.36, 0.24, 0.85);
    for (let u = -0.34; u < 0.4; u += 0.18) if (K.random() < 0.6) car(u, 0.02, false);
  }

  function brickCourt() {
    paving('#a59e90');
    patch(-0.22, -0.2, 0.22, 0.24, '#6d8b47');
    raised();
    const wall = pick(BRICK);
    const wing = (u, v, w, d, h) => {
      block(u, v, w, d, h, wall, { floors: Math.round(h / 6), columns: 5, powered: true, frame: [226, 214, 196] });
      flatRoof(u, v, w - 0.02, d - 0.02, h, [92, 90, 90], wall);
    };
    wing(0, -0.3, 0.84, 0.24, 40);
    wing(-0.31, 0.06, 0.22, 0.46, 36);
    tree(-0.04, 0.04, 0.85);
    wing(0.31, 0.1, 0.22, 0.4, 32);
    box(0.31, 0.1, 0.14, 0.18, 5, [214, 208, 196], { z: 33.4 });
    tree(0.02, 0.38, 0.6);
  }

  function pointBlocks() {
    garden('#718f49');
    patch(-0.47, 0.24, 0.47, 0.47, '#aaa597');
    raised();
    const wall = pick([...PLASTER, ...CONCRETE]), accent = pick([[150, 90, 66], [74, 96, 118], [112, 120, 96]]);
    const tower = (u, v, h) => {
      block(u, v, 0.34, 0.34, h, wall, { floors: Math.round(h / 6), columns: 4, powered: true, wide: 0.55 });
      wallRect({ u, v, w: 0.34, d: 0.34 }, 'L', 0.38, 0.62, 0, h, rgb(accent, 1, 0.85));
      flatRoof(u, v, 0.32, 0.32, h);
      box(u, v - 0.02, 0.14, 0.14, 5, accent, { z: h + 1.4 });
    };
    tower(-0.2, -0.24, 52);
    tower(0.22, 0.08, 40);
    tree(-0.3, 0.14, 1);
    tree(-0.08, 0.24, 0.7);
    tree(0.34, -0.32, 0.85);
    car(0.0, 0.36, true);
    car(0.28, 0.38, true);
  }

  function terraceBlock() {
    paving('#b4ae9e');
    patch(-0.47, 0.3, 0.47, 0.47, '#6f9143');
    raised();
    const wall = pick([hex('#ecE8dc'), hex('#d8c6a6'), hex('#c9d0c8')]);
    // gestufte Terrassen mit Grün
    const steps = [[0.84, 0.62, 0, 16], [0.7, 0.46, 16, 12], [0.54, 0.32, 28, 12], [0.36, 0.2, 40, 10]];
    for (const [w, d, z, h] of steps) {
      const v = -0.42 + d / 2;
      block(-0.02, v, w, d, h, wall, { from: 1.5, floors: 2, columns: 6, powered: true, wide: 0.72, tall: 0.62 }, { z });
      flatRoof(-0.02, v, w - 0.02, d - 0.02, z + h, [176, 160, 132], wall);
      for (let t = -w / 2 + 0.06; t < w / 2 - 0.04; t += 0.12) {
        const [x, y] = iso(-0.02 + t, v + d / 2 - 0.035, z + h + 1.4);
        dot(x, y - 1.6, between(1.8, 2.8), pick(['#4f7a34', '#689246', '#7ea04c']));
      }
    }
    for (const u of [-0.3, 0.05, 0.36]) tree(u, 0.38, 0.65);
  }

  // Stufe 5
  function residentialTower() {
    lot('#aca797', 0.47);
    patch(-0.45, 0.28, -0.1, 0.45, '#6f8c46');
    patch(0.3, -0.45, 0.45, 0.1, '#6f8c46');
    raised();
    const wall = pick([...PLASTER, ...CONCRETE, ...BRICK]);
    const h = 62 + Math.floor(between(0, 22));
    const floors = Math.round(h / 6);
    block(0, 0, 0.7, 0.66, 8, CONCRETE[1], { floors: 1, columns: 5, powered: true, wide: 0.82, tall: 0.7 });
    block(-0.05, -0.05, 0.56, 0.5, h - 8, wall, { floors, columns: 4, powered: true, wide: 0.52 }, { z: 8 });
    const b = { u: -0.05, v: -0.05, w: 0.56, d: 0.5 };
    const balcony = K.random() < 0.5 ? [236, 234, 226] : [110, 124, 132];
    for (let f = 1; f < floors; f++) {
      const z = 8 + f * ((h - 8) / floors);
      wallRect(b, 'L', 0.3, 0.7, z - 1.1, z + 1.2, rgb(balcony, 1, 0.92));
      line(onWall(b, 'R', 0, z), onWall(b, 'R', 1, z), 'rgba(0,0,0,.18)', 0.5);
    }
    flatRoof(-0.05, -0.05, 0.52, 0.46, h);
    box(-0.12, -0.1, 0.2, 0.18, 6, wall, { z: h + 1.4 });
    cylinder(0.08, 0.06, 0.05, 5, [150, 118, 90], { z: h + 3, shadow: false });
    if (K.random() < 0.5) line(iso(-0.12, -0.1, h + 8), iso(-0.12, -0.1, h + 19), '#59606a', 0.8);
    bush(-0.36, 0.36);
    tree(0.38, -0.3, 0.7);
    tree(-0.2, 0.4, 0.6);
  }

  function twinTowers() {
    paving('#b2ac9c');
    patch(-0.47, 0.22, 0.47, 0.47, '#6f9143');
    raised();
    const wall = pick([hex('#e4ded0'), hex('#b98366'), hex('#a9b4bc')]);
    const h = 74 + Math.floor(between(0, 12));
    block(0, -0.04, 0.86, 0.5, 10, CONCRETE[2], { floors: 1, columns: 7, powered: true, wide: 0.8, tall: 0.7 });
    const tower = (u, height) => {
      block(u, -0.08, 0.32, 0.34, height - 10, wall,
        { from: 1, floors: Math.round((height - 10) / 5.4), columns: 4, powered: true, wide: 0.6, tall: 0.62 }, { z: 10 });
      flatRoof(u, -0.08, 0.3, 0.32, height);
      box(u, -0.1, 0.13, 0.13, 5, [150, 156, 162], { z: height + 1.4 });
    };
    tower(-0.23, h);
    box(0, -0.12, 0.16, 0.1, 5, [120, 160, 180], { z: h * 0.55 });
    tower(0.23, h - 14);
    for (const u of [-0.3, -0.04, 0.24]) tree(u, 0.36, 0.65);
  }

  function glassResidence() {
    paving('#bcb6a8');
    patch(-0.44, 0.2, 0.0, 0.45, '#6a9444');
    pool(0.14, 0.24, 0.4, 0.42);
    raised();
    const color = pick([[98, 142, 168], [88, 150, 140], [142, 132, 112]]);
    const h = 84 + Math.floor(between(0, 14));
    block(0, -0.05, 0.68, 0.6, 7, [226, 222, 212], { floors: 1, columns: 5, powered: true, wide: 0.82, tall: 0.7 });
    curtain(-0.03, -0.09, 0.46, 0.42, h - 7, color, 7, true);
    for (let z = 14; z < h - 4; z += 8.4) flatRoof(-0.03, -0.09, 0.5, 0.46, z, [232, 230, 224], [244, 242, 236]);
    flatRoof(-0.03, -0.09, 0.44, 0.4, h, [120, 150, 100], [244, 242, 236]);
    box(-0.09, -0.15, 0.2, 0.18, 6, [236, 234, 228], { z: h + 1.4 });
    tree(-0.34, 0.3, 0.7);
    parasol(0.43, 0.22, '#e8e2d0');
    bush(-0.12, 0.38);
  }

  function gardenTower() {
    garden('#6a9246');
    patch(-0.47, 0.26, 0.47, 0.4, '#cbc3ad');
    raised();
    const wall = pick([hex('#d6d0c0'), hex('#8d8f90'), hex('#c4ab8c')]);
    const h = 78 + Math.floor(between(0, 14));
    block(-0.04, -0.07, 0.52, 0.48, h, wall, { floors: 13, columns: 4, powered: true, wide: 0.66, tall: 0.62 });
    // Balkone mit Pflanzen: der „senkrechte Wald“
    const b = { u: -0.04, v: -0.07, w: 0.52, d: 0.48 };
    for (let f = 1; f < 13; f++) {
      const z = (h / 13) * f;
      for (const side of ['L', 'R']) {
        const t = ((f % 2) * 0.35 + between(0.05, 0.4)) % 0.7;
        wallRect(b, side, t, t + 0.3, z - 1, z + 0.4, side === 'L' ? '#e9e5da' : '#b9b5aa');
        for (let k = 0; k < 4; k++) {
          const [x, y] = onWall(b, side, t + 0.04 + k * 0.075, z + 1.2);
          dot(x, y, between(1.5, 2.6), pick(['#3f6c2c', '#5b8a3a', '#79a046', '#4d7c34']));
        }
      }
    }
    flatRoof(-0.04, -0.07, 0.5, 0.46, h, [116, 140, 90]);
    for (const [u, v] of [[-0.18, -0.2], [0.08, -0.16], [-0.1, 0.04]]) {
      const [x, y] = iso(u, v, h + 1.4);
      line([x, y], [x, y - 6], '#5a4330', 1);
      dot(x, y - 8, 4, '#4f7c34');
      dot(x - 1.4, y - 9.4, 2.2, '#72a046');
    }
    tree(0.34, -0.28, 0.9);
    tree(-0.34, 0.36, 0.75);
    tree(0.3, 0.2, 0.65);
  }

  /* =================== Gewerbe =================== */
  // Stufe 1
  function cornerShops(powered) {
    paving('#a9a496');
    parkingBays(-0.45, 0.2, 0.45, 0.45, 6);
    raised();
    const wall = pick(K.random() < 0.5 ? BRICK : PLASTER), accent = pick(ACCENTS);
    const h = 12 + Math.floor(between(0, 4));
    block(-0.03, -0.14, 0.76, 0.48, h, wall, null, { roof: FLAT_ROOF });
    const b = { u: -0.03, v: -0.14, w: 0.76, d: 0.48, h };
    shopfront(b, powered);
    wallRect(b, 'L', 0.04, 0.96, h - 3.6, h - 0.8, rgb(accent));
    awning(b, accent, 7.6);
    windows(b, { from: 3, to: h - 3, floors: 1, columns: 0.1, powered });
    roofUnits(-0.03, -0.14, 0.7, 0.44, h, 3);
    for (let k = 0; k < 4; k++) if (K.random() < 0.55) car(-0.37 + k * 0.215, 0.33, false);
    bush(0.42, -0.1);
    bush(0.42, 0.04);
  }

  function cafe(powered) {
    paving('#c2b8a2');
    for (let u = -0.45; u < 0.45; u += 0.11) line(iso(u, 0.06), iso(u, 0.46), 'rgba(120,108,88,.35)', 0.5);
    raised();
    const wall = pick([hex('#e9d9b8'), hex('#c98c6e'), hex('#d9e0d4')]), accent = pick(ACCENTS);
    block(-0.08, -0.22, 0.56, 0.34, 17, wall, { from: 10, floors: 1, columns: 5, powered, frame: WHITE_FRAME });
    const b = { u: -0.08, v: -0.22, w: 0.56, d: 0.34, h: 17 };
    shopfront(b, powered);
    awning(b, accent);
    hipRoof(-0.08, -0.22, 0.56, 0.34, 17, 8, pick(TILE_ROOF));
    tree(0.34, -0.3, 0.9);
    for (const [u, v] of [[-0.28, 0.16], [0.0, 0.2], [0.28, 0.12], [-0.12, 0.36], [0.18, 0.36]]) {
      box(u, v, 0.055, 0.055, 2.4, [120, 90, 62], { shadow: false });
      parasol(u, v, pick(['#c4503e', '#e6dcc0', '#3f7f8c', '#d99a3a']));
    }
    for (const u of [-0.42, 0.42]) bush(u, 0.42);
  }

  function gasStation(powered) {
    paving('#8f8d87');
    patch(-0.44, 0.0, 0.44, 0.42, '#77767a');
    raised();
    const accent = pick(ACCENTS);
    block(-0.2, -0.28, 0.46, 0.24, 10, [232, 230, 224], null, { roof: FLAT_ROOF });
    shopfront({ u: -0.2, v: -0.28, w: 0.46, d: 0.24 }, powered, accent);
    for (const u of [-0.2, 0.08]) {
      box(u, 0.2, 0.05, 0.14, 4, accent, { shadow: false });
      box(u, 0.2, 0.04, 0.06, 2, [226, 226, 222], { z: 4, shadow: false });
    }
    car(-0.06, 0.2, false);
    for (const [u, v] of [[-0.3, 0.1], [0.2, 0.1], [-0.3, 0.3], [0.2, 0.3]]) line(iso(u, v), iso(u, v, 13), '#d9dcde', 1.2);
    box(-0.05, 0.2, 0.62, 0.34, 3, [238, 236, 230], { z: 13, roof: accent });
    box(0.34, -0.24, 0.05, 0.05, 20, [190, 192, 196]);
    box(0.34, -0.24, 0.13, 0.05, 8, accent, { z: 20, shadow: false });
    bush(0.42, 0.42);
    bush(0.42, 0.3);
  }

  function marketStalls() {
    paving('#b5a98f');
    raised();
    tree(-0.34, -0.34, 0.85);
    tree(0.34, -0.36, 0.75);
    for (const [u, v] of [[-0.04, -0.26], [-0.28, 0.0], [0.24, -0.02], [-0.04, 0.2], [-0.3, 0.3], [0.28, 0.28]]) {
      const color = pick(ACCENTS);
      box(u, v, 0.18, 0.13, 3.6, [150, 118, 80]);
      for (let k = 0; k < 7; k++) {
        dot(...iso(u - 0.07 + k * 0.023, v + 0.07, 4), 1.1, pick(['#d3462f', '#e8b324', '#5c9a3a', '#e98a2c']));
      }
      for (const du of [-0.09, 0.09]) line(iso(u + du, v + 0.05), iso(u + du, v + 0.05, 9), '#6a5440', 0.6);
      gable(u, v, 0.22, 0.17, 9, 4, color, color, 'u');
    }
  }

  // Stufe 2
  function supermarket(powered) {
    paving('#a5a29a');
    parkingBays(-0.45, 0.08, 0.45, 0.27, 7);
    parkingBays(-0.45, 0.3, 0.45, 0.46, 7);
    raised();
    const accent = pick([[178, 40, 38], [34, 104, 66], [36, 78, 150], [214, 134, 22]]);
    block(0, -0.22, 0.86, 0.42, 15, [224, 220, 210], null, { roof: [150, 152, 150] });
    const b = { u: 0, v: -0.22, w: 0.86, d: 0.42, h: 15 };
    wallRect(b, 'L', 0, 1, 9.4, 14, rgb(accent));
    wallRect(b, 'L', 0.28, 0.72, 0, 8, powered ? '#b4d4de' : '#3b4752');
    for (const t of [0.4, 0.5, 0.6]) wallRect(b, 'L', t, t + 0.012, 0, 8, '#41505c');
    roofUnits(0, -0.22, 0.76, 0.34, 15, 6);
    for (const v of [0.175, 0.38]) {
      for (let u = -0.38; u < 0.42; u += 0.129) if (K.random() < 0.6) car(u, v, false);
    }
    label(...iso(0, 0.0, 20), 'MARKT', accent);
  }

  function restaurant(powered) {
    garden('#789248');
    patch(-0.46, 0.02, 0.2, 0.46, '#b3a182');
    raised();
    const wall = hex('#efe4cc');
    block(-0.06, -0.24, 0.62, 0.32, 18, wall, { floors: 2, columns: 5, powered, frame: [92, 62, 42] });
    const b = { u: -0.06, v: -0.24, w: 0.62, d: 0.32 };
    for (const t of [0.02, 0.34, 0.66, 0.98]) wallRect(b, 'L', t - 0.012, t + 0.012, 0, 18, '#6b4a30');
    wallRect(b, 'L', 0, 1, 8.6, 9.8, '#6b4a30');
    gable(-0.06, -0.24, 0.62, 0.32, 18, 13, pick([hex('#8a3f30'), hex('#6a4836')]), wall, 'u');
    chimney(0.14, -0.3, 33, { radius: 0.025, smoke: powered ? 'steam' : null, puff: 0.5 });
    tree(0.36, -0.16, 1.15);
    for (const [u, v] of [[-0.32, 0.14], [-0.12, 0.2], [0.08, 0.12], [-0.26, 0.34], [-0.02, 0.36]]) {
      box(u, v, 0.09, 0.05, 2.4, [136, 98, 62], { shadow: false });
      for (const dv of [-0.05, 0.05]) box(u, v + dv, 0.09, 0.018, 1.4, [112, 80, 50], { shadow: false });
    }
    tree(0.34, 0.32, 0.9);
    hedge(-0.46, 0.46, 0.2, 0.46, 10);
  }

  function businessHouses(powered) {
    paving('#b4afa1');
    patch(-0.47, 0.28, 0.47, 0.47, '#98948a');
    raised();
    const house = (u, w, h) => {
      const wall = pick([...PLASTER, ...BRICK]);
      block(u, -0.08, w, 0.48, h, wall, { from: 9, floors: Math.round((h - 9) / 6), columns: 4, powered, frame: WHITE_FRAME });
      const b = { u, v: -0.08, w, d: 0.48 };
      shopfront(b, powered, pick(ACCENTS));
      if (K.random() < 0.5) gable(u, -0.08, w, 0.48, h, 7, pick(TILE_ROOF), wall, 'v');
      else flatRoof(u, -0.08, w - 0.02, 0.46, h);
    };
    house(-0.29, 0.28, 22);
    house(0, 0.28, 27);
    house(0.29, 0.28, 20);
    for (const u of [-0.3, 0.0, 0.3]) bush(u, 0.34, 0.8);
    car(-0.16, 0.41, true);
  }

  function carDealer(powered) {
    paving('#9d9b95');
    raised();
    const accent = pick(ACCENTS);
    block(-0.1, -0.2, 0.62, 0.42, 7, [226, 224, 218], null, { shadow: false });
    curtain(-0.1, -0.2, 0.6, 0.4, 10, [142, 186, 204], 7, powered);
    box(-0.1, -0.2, 0.66, 0.46, 3, [240, 240, 236], { z: 17, roof: [158, 160, 162] });
    box(0.3, -0.26, 0.2, 0.28, 14, accent);
    for (const [u, v] of [[-0.34, 0.18], [-0.14, 0.18], [0.06, 0.18], [0.26, 0.18], [-0.34, 0.36], [-0.14, 0.36], [0.06, 0.36], [0.26, 0.36]]) {
      car(u, v, false);
    }
    for (const u of [-0.45, 0.0, 0.44]) flag(u, 0.46, 17, rgb(accent));
    label(...iso(-0.1, 0.02, 23), 'AUTOHAUS', accent);
  }

  // Stufe 3
  function offices(powered) {
    paving('#b2ada0');
    patch(-0.45, 0.3, 0.45, 0.45, '#98948a');
    raised();
    const h = 32 + Math.floor(between(0, 10));
    if (K.random() < 0.5) {
      curtain(-0.03, -0.05, 0.62, 0.58, h, pick(GLASS), 0, powered);
      box(-0.03, -0.05, 0.54, 0.5, 2, [118, 122, 126], { z: h, shadow: false });
    } else {
      const wall = pick([...BRICK, ...CONCRETE]);
      block(-0.03, -0.05, 0.64, 0.58, h, wall, { from: 7, floors: Math.round((h - 8) / 6), columns: 5, powered, frame: [222, 216, 200] });
      windows({ u: -0.03, v: -0.05, w: 0.64, d: 0.58, h }, { from: 0, to: 7, floors: 1, columns: 4, powered, wide: 0.84, tall: 0.8 });
      flatRoof(-0.03, -0.05, 0.65, 0.59, h, FLAT_ROOF, wall);
    }
    box(-0.12, -0.12, 0.2, 0.18, 5, [160, 164, 168], { z: h + 1.8 });
    box(0.12, 0.04, 0.12, 0.1, 3, [186, 188, 190], { z: h + 1.8, shadow: false });
    tree(-0.32, 0.38, 0.6);
    tree(0.4, -0.02, 0.6);
    bush(0.05, 0.38);
    bush(0.18, 0.38);
  }

  function departmentStore(powered) {
    paving('#bdb5a4');
    raised();
    const wall = pick([hex('#dcccaa'), hex('#cdbfa4'), hex('#d8b79a')]), accent = pick(ACCENTS);
    block(-0.02, -0.06, 0.76, 0.66, 34, wall, { from: 10, floors: 4, columns: 6, powered, wide: 0.66, tall: 0.78, frame: [246, 240, 224] });
    const b = { u: -0.02, v: -0.06, w: 0.76, d: 0.66 };
    for (const side of ['L', 'R']) {
      for (let t = 0.04; t < 0.9; t += 0.19) wallRect(b, side, t, t + 0.15, 0.8, 7.6, powered ? (side === 'L' ? '#b6d2da' : '#8aa8b2') : '#3b4752');
      for (let t = 0; t <= 1.001; t += 0.2) line(onWall(b, side, t, 9), onWall(b, side, t, 34), 'rgba(250,244,228,.85)', 1.1);
      for (const z of [9, 33]) line(onWall(b, side, 0, z), onWall(b, side, 1, z), 'rgba(250,244,228,.95)', 1.3);
    }
    awning(b, accent, 9);
    flatRoof(-0.02, -0.06, 0.78, 0.68, 34, FLAT_ROOF, wall);
    cylinder(-0.14, -0.18, 0.13, 7, [190, 206, 214], { z: 35.4, shadow: false });
    hipRoof(-0.14, -0.18, 0.2, 0.2, 42.4, 7, [112, 150, 160]);
    roofUnits(0.14, 0.04, 0.3, 0.3, 35.4, 3);
    for (const u of [-0.34, -0.1, 0.16]) bush(u, 0.4, 0.8);
    flag(0.34, 0.38, 22, rgb(accent));
  }

  function hotel(powered) {
    paving('#bcb6a6');
    patch(-0.12, 0.2, 0.16, 0.47, '#8f3b34');
    patch(-0.46, 0.26, -0.18, 0.45, '#6f9143');
    raised();
    const wall = pick([hex('#efe7d4'), hex('#e3c19c'), hex('#d5dbe0')]);
    const h = 44 + Math.floor(between(0, 6));
    block(-0.02, -0.18, 0.76, 0.4, h, wall, { from: 9, floors: 6, columns: 6, powered, wide: 0.5, tall: 0.66, frame: WHITE_FRAME });
    const b = { u: -0.02, v: -0.18, w: 0.76, d: 0.4 };
    for (let f = 1; f < 6; f++) {
      const z = 9 + (f * (h - 10)) / 6;
      line(onWall(b, 'L', 0.03, z), onWall(b, 'L', 0.97, z), 'rgba(90,70,56,.75)', 1);
    }
    wallRect(b, 'L', 0.4, 0.62, 0, 7.6, powered ? '#f2d99a' : '#3b4752');
    flatRoof(-0.02, -0.18, 0.74, 0.38, h);
    box(0.0, 0.07, 0.3, 0.14, 1.8, [150, 40, 40], { z: 8.4 });
    label(...iso(-0.02, -0.04, h + 8), 'HOTEL', hex('#7a2230'));
    for (const u of [-0.34, -0.26]) flag(u, 0.16, 20, '#3a6bb0');
    car(0.28, 0.32, true, [30, 34, 40]);
    tree(-0.36, 0.36, 0.7);
    bush(0.42, 0.16);
  }

  function parkingGarage() {
    paving('#8f8c85');
    raised();
    const concrete = [196, 192, 182];
    for (let level = 0; level < 4; level++) {
      const z = level * 8;
      box(-0.03, -0.08, 0.7, 0.62, 5, [62, 66, 72], { z: z, shadow: level === 0 });
      box(-0.03, -0.08, 0.78, 0.7, 3, concrete, { z: z + 5 });
      for (let u = -0.34; u <= 0.3; u += 0.16) line(iso(u, 0.26, z), iso(u, 0.26, z + 5), rgb(concrete, 0.9), 1.4);
    }
    for (const [u, v] of [[-0.26, -0.24], [-0.04, -0.24], [0.18, -0.24], [-0.26, 0.06], [0.04, 0.06]]) {
      box(u, v, 0.08, 0.15, 3, pick([[184, 54, 43], [232, 232, 228], [46, 92, 158], [201, 162, 39], [51, 55, 61]]), { z: 32.6, shadow: false });
    }
    box(0.26, 0.16, 0.14, 0.14, 40, [120, 130, 140]);
    label(...iso(0.26, 0.16, 46), 'P', hex('#1d5fb4'));
    car(-0.1, 0.4, true);
    bush(0.42, 0.4);
  }

  // Stufe 4
  function officeSlabs(powered) {
    paving('#b6b1a4');
    patch(-0.47, 0.28, 0.47, 0.47, '#9b968a');
    raised();
    const glass = pick(GLASS);
    curtain(-0.18, -0.12, 0.38, 0.54, 54 + between(0, 8), glass, 0, powered);
    curtain(0.24, 0.02, 0.32, 0.4, 36 + between(0, 8), pick(GLASS), 0, powered);
    box(-0.18, -0.12, 0.26, 0.4, 3, [130, 134, 140], { z: 62, shadow: false });
    for (const u of [-0.36, -0.14, 0.08, 0.34]) tree(u, 0.37, 0.58);
  }

  function mall(powered) {
    paving('#aaa69c');
    parkingBays(-0.45, 0.31, 0.45, 0.46, 7);
    raised();
    const wall = pick([hex('#d8cfba'), hex('#c8a98a'), hex('#cfd4d6')]), accent = pick(ACCENTS);
    block(0, -0.12, 0.86, 0.66, 22, wall, { from: 11, floors: 1, columns: 7, powered, wide: 0.75, tall: 0.55 });
    const b = { u: 0, v: -0.12, w: 0.86, d: 0.66 };
    shopfront(b, powered, accent);
    curtain(0.02, 0.22, 0.3, 0.1, 18, [150, 196, 214], 0, powered);
    flatRoof(0, -0.12, 0.84, 0.64, 22, [162, 160, 154], wall);
    // Glaskuppeln
    for (const [u, v, r] of [[-0.2, -0.2, 11], [0.18, -0.06, 8]]) {
      const [x, y] = iso(u, v, 23.4);
      const g = K.ctx.createLinearGradient(x - r, y - r, x + r, y);
      g.addColorStop(0, '#d9f0f6');
      g.addColorStop(1, '#4f7f94');
      K.ctx.beginPath();
      K.ctx.ellipse(x, y, r * 1.3, r * 0.9, 0, Math.PI, 0);
      K.ctx.ellipse(x, y, r * 1.3, r * 0.55, 0, 0, Math.PI);
      K.ctx.fillStyle = g;
      K.ctx.fill();
      for (const t of [-0.6, 0, 0.6]) line([x + t * r * 1.3, y + (t ? 2 : 5)], [x + t * r * 0.4, y - r * 0.85], 'rgba(255,255,255,.65)', 0.5);
    }
    roofUnits(0.2, -0.3, 0.3, 0.16, 23.4, 4);
    for (let u = -0.38; u < 0.42; u += 0.129) if (K.random() < 0.65) car(u, 0.385, false);
    label(...iso(-0.26, 0.2, 29), 'CENTER', accent);
  }

  function hotelTower(powered) {
    paving('#c0baaa');
    patch(-0.46, 0.2, -0.1, 0.46, '#6f9143');
    raised();
    const wall = pick([hex('#e9e1cf'), hex('#d8b494'), hex('#c3cdd4')]);
    const h = 58 + Math.floor(between(0, 10));
    block(0.02, -0.06, 0.74, 0.6, 12, wall, { floors: 2, columns: 6, powered, wide: 0.74, tall: 0.62 });
    block(-0.08, -0.14, 0.44, 0.38, h - 12, wall, { from: 1, floors: 9, columns: 5, powered, wide: 0.52, tall: 0.62, frame: WHITE_FRAME }, { z: 12 });
    flatRoof(-0.08, -0.14, 0.42, 0.36, h, [190, 178, 150]);
    patch(-0.22, -0.16, 0.04, -0.04, '#55b7d2', h + 1.5);
    pool(0.14, 0.02, 0.32, 0.18);
    box(-0.2, -0.26, 0.14, 0.1, 5, wall, { z: h + 1.4 });
    label(...iso(-0.08, -0.14, h + 13), 'HOTEL', hex('#243f6e'));
    tree(-0.34, 0.34, 0.75);
    car(0.14, 0.36, true, [28, 30, 36]);
    car(0.36, 0.36, true);
  }

  function brickOffices(powered) {
    paving('#afa89a');
    raised();
    const wall = pick(BRICK);
    block(-0.03, -0.07, 0.72, 0.62, 12, [188, 176, 156], { floors: 1, columns: 6, powered, wide: 0.72, tall: 0.72 });
    block(-0.05, -0.09, 0.64, 0.54, 34, wall, { from: 1, floors: 6, columns: 6, powered, wide: 0.5, tall: 0.66, frame: [228, 218, 198] }, { z: 12 });
    flatRoof(-0.05, -0.09, 0.66, 0.56, 46, FLAT_ROOF, [214, 204, 184]);
    curtain(-0.07, -0.11, 0.46, 0.38, 14, pick(GLASS), 47.4, powered);
    flatRoof(-0.07, -0.11, 0.46, 0.38, 61.4);
    roofUnits(-0.07, -0.11, 0.4, 0.32, 62.8, 3);
    for (const u of [-0.34, -0.12, 0.1, 0.32]) bush(u, 0.38, 0.8);
  }

  // Stufe 5
  function skyscraper(powered) {
    lot('#b8b3a6', 0.47);
    patch(-0.47, 0.34, 0.47, 0.47, '#8f8b82');
    raised();
    const h = 86 + Math.floor(between(0, 22));
    const glass = pick(GLASS);
    const lower = Math.round(h * 0.62), upper = Math.round(h * 0.28), crown = h - lower - upper;
    block(0, -0.02, 0.7, 0.64, 9, pick(PLASTER), { floors: 1, columns: 5, powered, wide: 0.85, tall: 0.75 });
    curtain(-0.02, -0.04, 0.54, 0.5, lower - 9, glass, 9, powered);
    curtain(-0.04, -0.06, 0.4, 0.38, upper, glass, lower, powered);
    curtain(-0.05, -0.07, 0.24, 0.22, crown, glass, lower + upper, powered);
    line(iso(-0.05, -0.07, h), iso(-0.05, -0.07, h + 15), '#6a717b', 0.9);
    dot(...iso(-0.05, -0.07, h + 15), 1, '#d8483a');
    tree(0.4, 0.2, 0.55);
    tree(-0.4, 0.4, 0.55);
    bush(0.1, 0.42);
  }

  function roundTower(powered) {
    paving('#bdb8aa');
    patch(-0.46, 0.24, 0.46, 0.46, '#98948a');
    raised();
    const glass = pick([[96, 146, 176], [84, 150, 146], [124, 134, 170]]);
    const h = 96 + Math.floor(between(0, 18));
    cylinder(-0.02, -0.04, 0.27, 8, [214, 210, 200]);
    cylinder(-0.02, -0.04, 0.22, h - 8, glass, { z: 8 });
    const [x, y] = iso(-0.02, -0.04);
    const rx = 0.22 * 32 * 1.414, ry = 0.22 * 16 * 1.414;
    for (let z = 13; z < h - 2; z += 4.6) {
      K.ctx.beginPath();
      K.ctx.ellipse(x, y - z, rx, ry, 0, 0, Math.PI);
      K.ctx.strokeStyle = 'rgba(228,238,244,.5)';
      K.ctx.lineWidth = 0.6;
      K.ctx.stroke();
    }
    for (let k = -2; k <= 2; k++) {
      const dx = (k / 2.4) * rx, dy = ry * Math.sqrt(Math.max(0, 1 - (dx * dx) / (rx * rx)));
      line([x + dx, y + dy - 8], [x + dx, y + dy - h], 'rgba(20,34,48,.35)', 0.5);
    }
    if (powered) for (let k = 0; k < 14; k++) {
      K.ctx.fillStyle = 'rgba(242,220,160,.75)';
      K.ctx.fillRect(x + between(-rx * 0.85, rx * 0.75), y - between(14, h - 6), 2.6, 2);
    }
    cylinder(-0.02, -0.04, 0.13, 7, [172, 180, 188], { z: h, shadow: false });
    line(iso(-0.02, -0.04, h + 7), iso(-0.02, -0.04, h + 20), '#6a717b', 0.9);
    for (const u of [-0.36, 0.0, 0.34]) tree(u, 0.38, 0.6);
  }

  function artDecoTower(powered) {
    paving('#b9b2a0');
    raised();
    const stone = pick([hex('#d6c7a8'), hex('#c9b99c'), hex('#b9a48c')]);
    const part = (w, z, h) => {
      block(-0.03, -0.05, w, w * 0.92, h, stone,
        { from: 1, floors: Math.max(1, Math.round(h / 5)), columns: 6, powered, wide: 0.4, tall: 0.72 }, { z });
      const b = { u: -0.03, v: -0.05, w, d: w * 0.92 };
      for (const side of ['L', 'R']) {
        for (let t = 0; t <= 1.001; t += 0.25) {
          line(onWall(b, side, t, z), onWall(b, side, t, z + h + 1.5), side === 'L' ? 'rgba(250,240,214,.8)' : 'rgba(180,166,134,.8)', 0.9);
        }
      }
      flatRoof(-0.03, -0.05, w, w * 0.92, z + h, [150, 136, 110], stone);
    };
    part(0.74, 0, 22);
    part(0.56, 23.4, 36);
    part(0.4, 60.8, 24);
    part(0.26, 86.2, 12);
    hipRoof(-0.03, -0.05, 0.24, 0.22, 99.6, 16, [206, 166, 62]);
    line(iso(-0.03, -0.05, 114), iso(-0.03, -0.05, 127), '#c7a23c', 1);
    for (const u of [-0.34, 0.3]) tree(u, 0.4, 0.6);
  }

  function diagridTower(powered) {
    paving('#c2bdb0');
    patch(-0.46, 0.2, 0.46, 0.46, '#b0aa9c');
    raised();
    const glass = pick([[92, 124, 150], [70, 132, 132], [112, 108, 140]]);
    const h = 100 + Math.floor(between(0, 14));
    const b = { u: -0.03, v: -0.07, w: 0.5, d: 0.46 };
    curtain(b.u, b.v, b.w, b.d, h, glass, 0, powered);
    for (const [side, color] of [['L', 'rgba(236,244,250,.85)'], ['R', 'rgba(180,196,210,.75)']]) {
      for (let z = 0; z < h - 1; z += 18) {
        const top = Math.min(h, z + 18);
        line(onWall(b, side, 0, z), onWall(b, side, 1, top), color, 1);
        line(onWall(b, side, 1, z), onWall(b, side, 0, top), color, 1);
      }
    }
    // schräge Dachkrone
    const u0 = b.u - b.w / 2, u1 = b.u + b.w / 2, v0 = b.v - b.d / 2, v1 = b.v + b.d / 2;
    poly([iso(u0, v1, h), iso(u1, v1, h), iso(u1, v0, h + 16)], rgb(glass, 1.25));
    poly([iso(u0, v1, h), iso(u0, v0, h + 16), iso(u1, v0, h + 16)], rgb(glass, 1.55));
    poly([iso(u1, v1, h), iso(u1, v0, h), iso(u1, v0, h + 16)], rgb(glass, 0.7));
    for (const u of [-0.34, -0.08, 0.2, 0.4]) tree(u, 0.34, 0.55);
    parasol(-0.2, 0.44, '#e6e0cc');
  }

  /* =================== Industrie =================== */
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

  function yard(color = '#918a7c') {
    lot(color, 0.47);
    speckle(80, ['#7c766a', '#a39c8d', '#6c675d']);
    patch(-0.47, 0.24, 0.47, 0.47, '#77746d');
    patch(-0.1, 0.3, 0.18, 0.42, 'rgba(40,36,30,.28)');
    raised();
  }

  function hall(u, v, w, d, h, color, roof, powered, doors = 3) {
    block(u, v, w, d, h, color, null);
    gates({ u, v, w, d, h }, doors, powered);
    gable(u, v, w, d, h, Math.max(4, d * 12), roof, color, 'u');
  }

  // Stufe 1
  function workshop(powered) {
    yard();
    const color = pick(SHEDS);
    chimney(-0.32, -0.3, 26, { smoke: powered ? 'grey' : null });
    hall(0.02, -0.16, 0.6, 0.38, 12, color, [112, 116, 118], powered);
    container(-0.26, 0.2);
    if (K.random() < 0.6) container(-0.26, 0.2, 5);
    container(0.06, 0.2);
    for (let k = 0; k < 5; k++) box(0.28 + (k % 2) * 0.1, 0.1 + Math.floor(k / 2) * 0.09, 0.07, 0.07, 3.4, [150, 116, 76]);
    if (K.random() < 0.7) car(0.1, 0.38, true, [226, 190, 60]);
  }

  function logPile(u, v, rows) {
    for (let row = 0; row < rows; row++) {
      for (let k = 0; k < rows - row; k++) {
        const dv = (k - (rows - row - 1) / 2) * 0.055;
        line(iso(u - 0.13, v + dv, 2 + row * 3.2), iso(u + 0.13, v + dv, 2 + row * 3.2), '#8a6440', 3.2);
        dot(...iso(u + 0.13, v + dv, 2 + row * 3.2), 1.6, '#d6b483');
      }
    }
  }

  function sawmill(powered) {
    yard('#9c8d70');
    hall(-0.1, -0.22, 0.58, 0.32, 11, [150, 112, 76], [98, 70, 52], powered, 2);
    chimney(0.28, -0.32, 24, { smoke: powered ? 'grey' : null, radius: 0.03 });
    logPile(-0.24, 0.1, 4);
    logPile(0.14, 0.1, 3);
    logPile(-0.18, 0.33, 3);
    for (let k = 0; k < 4; k++) box(0.26, 0.26, 0.22, 0.12, 1.4, [206, 170, 116], { z: k * 2, shadow: k === 0 });
    tree(0.4, -0.12, 0.9);
    truck(0.12, 0.4, true, [150, 66, 44]);
  }

  function depot(powered) {
    yard('#8b877e');
    hall(-0.18, -0.24, 0.46, 0.3, 11, pick(SHEDS), [128, 132, 136], powered, 2);
    for (const [u, v, z] of [[0.28, -0.3, 0], [0.28, -0.18, 0], [0.28, -0.24, 5], [-0.3, 0.06, 0], [-0.3, 0.18, 0], [-0.04, 0.06, 0], [-0.04, 0.06, 5], [-0.04, 0.18, 0], [0.24, 0.1, 0]]) {
      container(u, v, z);
    }
    truck(-0.2, 0.37, true, pick(ACCENTS));
    truck(0.22, 0.37, true, pick(ACCENTS));
  }

  function feedMill(powered) {
    yard('#a2957a');
    hall(0.14, -0.2, 0.46, 0.3, 12, [176, 150, 112], [110, 86, 64], powered, 2);
    for (const [u, v, h] of [[-0.3, -0.28, 30], [-0.3, -0.07, 26]]) {
      cylinder(u, v, 0.1, h, [206, 204, 192]);
      const [x, y] = iso(u, v, h);
      poly([[x - 4.5, y], [x, y - 6], [x + 4.5, y]], '#8e9296');
    }
    line(iso(-0.3, -0.18, 33), iso(0.02, -0.2, 20), '#767b80', 1.6);
    patch(-0.45, 0.06, -0.02, 0.22, '#c2a24e');
    for (let k = 0; k < 7; k++) dot(...iso(0.08 + (k % 4) * 0.09, 0.12 + Math.floor(k / 4) * 0.1, 2.4), 3, pick(['#d4b04e', '#c09a3c']));
    truck(-0.18, 0.38, true, [60, 120, 66]);
    box(0.3, 0.38, 0.13, 0.09, 4, [196, 62, 44]);
  }

  // Stufe 2
  function warehouse(powered) {
    yard('#8e8a81');
    const color = pick(SHEDS);
    block(-0.02, -0.18, 0.82, 0.4, 16, color, null, { roof: [150, 152, 154] });
    const b = { u: -0.02, v: -0.18, w: 0.82, d: 0.4, h: 16 };
    gates(b, 5, powered);
    wallRect(b, 'L', 0, 1, 12.4, 14.4, rgb(pick(ACCENTS)));
    for (let u = -0.36; u < 0.36; u += 0.18) box(u, -0.18, 0.1, 0.28, 1.6, [176, 190, 198], { z: 16, shadow: false });
    for (let u = -0.32; u < 0.4; u += 0.23) if (K.random() < 0.75) truck(u, 0.17, false, pick(ACCENTS));
    container(-0.3, 0.4);
    container(-0.06, 0.4);
  }

  function brickWorks(powered) {
    yard('#968a78');
    const wall = pick(BRICK);
    block(-0.06, -0.18, 0.66, 0.4, 20, wall, { floors: 2, columns: 7, powered, wide: 0.5, tall: 0.72, frame: [218, 206, 186] });
    gable(-0.06, -0.18, 0.66, 0.4, 20, 9, [84, 80, 80], wall, 'u');
    chimney(0.34, -0.3, 44, { smoke: powered ? 'grey' : null, color: wall });
    // Wasserturm auf Stützen
    for (const [du, dv] of [[-0.06, -0.06], [0.06, -0.06], [-0.06, 0.06], [0.06, 0.06]]) {
      line(iso(-0.28 + du, 0.18 + dv), iso(-0.28 + du, 0.18 + dv, 16), '#5c5048', 0.9);
    }
    cylinder(-0.28, 0.18, 0.1, 9, [142, 112, 86], { z: 16 });
    hipRoof(-0.28, 0.18, 0.16, 0.16, 25, 5, [96, 76, 62]);
    box(0.06, 0.2, 0.26, 0.18, 9, wall);
    flatRoof(0.06, 0.2, 0.26, 0.18, 9);
    truck(0.28, 0.39, true, [70, 86, 110]);
    container(-0.1, 0.4);
  }

  function greenhouses(powered) {
    yard('#a09479');
    patch(-0.47, -0.47, 0.47, 0.24, '#8a7a58');
    for (const v of [-0.32, -0.06, 0.2]) {
      block(-0.06, v, 0.72, 0.2, 6, [190, 222, 214], null, { shadow: false });
      const b = { u: -0.06, v, w: 0.72, d: 0.2 };
      for (let t = 0.08; t < 1; t += 0.12) line(onWall(b, 'L', t, 0), onWall(b, 'L', t, 6), '#f2f6f4', 0.6);
      gable(-0.06, v, 0.72, 0.2, 6, 6, [168, 214, 214], [194, 226, 218], 'u', { deco: false });
      for (let u = -0.36; u < 0.3; u += 0.1) line(iso(u, v + 0.11, 6), iso(u, v, 12), 'rgba(255,255,255,.7)', 0.6);
    }
    box(0.36, -0.2, 0.15, 0.2, 10, [204, 190, 164]);
    chimney(0.38, -0.36, 20, { smoke: powered ? 'steam' : null, radius: 0.025, puff: 0.7 });
    for (let k = 0; k < 8; k++) bush(-0.4 + k * 0.1, 0.4, 0.7);
    truck(0.3, 0.1, false, [60, 120, 66]);
  }

  function recycling(powered) {
    yard('#8c857a');
    hall(-0.22, -0.24, 0.4, 0.3, 14, [128, 150, 128], [92, 108, 92], powered, 2);
    for (const [u, v, color] of [[0.2, -0.28, ['#7f8890', '#a5adb4', '#5f676e']], [0.26, 0.06, ['#4f7a58', '#6f9a70', '#a8c0a0']], [-0.26, 0.14, ['#8a6a48', '#b08c60', '#62482e']]]) {
      for (let k = 0; k < 40; k++) {
        const r = Math.sqrt(K.random()) * 12, a = K.random() * Math.PI * 2;
        const [x, y] = iso(u, v);
        dot(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.45 - (12 - r) * 0.7, between(1.4, 3), pick(color));
      }
    }
    line(iso(0.04, -0.02), iso(0.1, -0.1, 22), '#d0a02c', 2);
    line(iso(0.1, -0.1, 22), iso(0.22, -0.24, 14), '#d0a02c', 1.6);
    box(0.04, -0.02, 0.12, 0.12, 5, [208, 160, 44]);
    truck(0.0, 0.38, true, [66, 122, 76]);
    container(0.34, 0.36);
  }

  // Stufe 3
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
      K.occlude((a + b) / 2, v, step, d, h, h + 5);
    }
  }

  function factory(powered) {
    yard();
    const color = pick([...SHEDS, ...BRICK]);
    chimney(-0.34, -0.32, 44, { smoke: powered ? 'grey' : null, striped: K.random() < 0.5 });
    sawtoothHall(0.04, -0.14, 0.62, 0.42, 13, color, powered);
    cylinder(-0.3, 0.2, 0.1, 13, [188, 190, 186]);
    container(0.0, 0.22);
    container(0.24, 0.22);
    if (K.random() < 0.5) container(0.12, 0.22, 5);
    car(0.3, 0.39, true, [222, 222, 214]);
  }

  function brewery(powered) {
    yard('#a3957c');
    const wall = hex('#a9603f');
    block(-0.14, -0.2, 0.56, 0.38, 24, wall, { floors: 3, columns: 5, powered, wide: 0.46, tall: 0.7, frame: [230, 216, 192] });
    gable(-0.14, -0.2, 0.56, 0.38, 24, 10, [70, 66, 70], wall, 'u');
    chimney(0.3, -0.34, 48, { smoke: powered ? 'steam' : null, color: wall });
    for (const [u, v] of [[0.28, -0.12], [0.28, 0.1]]) {
      cylinder(u, v, 0.095, 18, [184, 118, 68]);
      const [x, y] = iso(u, v, 18);
      ellipse(x, y - 1.5, 4, 2, '#e0a468');
    }
    for (let k = 0; k < 9; k++) {
      const u = -0.34 + (k % 5) * 0.09, v = 0.14 + Math.floor(k / 5) * 0.08;
      cylinder(u, v, 0.032, 4, [142, 96, 54], { shadow: false });
    }
    truck(0.1, 0.38, true, [132, 40, 36]);
    label(...iso(-0.14, 0.02, 31), 'BRAUEREI', hex('#6e3218'));
  }

  function cementWorks(powered) {
    yard('#a8a498');
    for (const [u, v] of [[-0.3, -0.28], [-0.1, -0.3], [-0.3, -0.07]]) {
      cylinder(u, v, 0.095, 36, [198, 194, 182]);
      const [x, y] = iso(u, v, 36);
      ellipse(x, y - 1.6, 3.2, 1.6, '#908d84');
    }
    box(0.22, -0.24, 0.2, 0.2, 44, [166, 160, 146]);
    windows({ u: 0.22, v: -0.24, w: 0.2, d: 0.2 }, { from: 8, to: 42, floors: 5, columns: 2, powered });
    line(iso(-0.1, -0.2, 38), iso(0.18, -0.24, 44), '#6f7378', 2.2);
    chimney(0.4, -0.34, 52, { smoke: powered ? 'steam' : null, color: [170, 166, 154] });
    line(iso(-0.24, 0.12, 3), iso(0.16, -0.16, 30), '#70757a', 2.6);
    for (const [u, v, r] of [[-0.28, 0.16, 13], [0.02, 0.2, 10]]) {
      const [x, y] = iso(u, v);
      poly([[x - r, y], [x, y - r * 0.8], [x, y + r * 0.35]], '#b9b3a0');
      poly([[x, y + r * 0.35], [x, y - r * 0.8], [x + r, y]], '#8c8776');
    }
    box(0.28, 0.14, 0.22, 0.18, 8, [188, 182, 168]);
    truck(0.2, 0.39, true, [214, 150, 36]);
  }

  function carWorks(powered) {
    yard('#928f87');
    const accent = pick(ACCENTS);
    for (const v of [-0.3, -0.04]) {
      block(-0.12, v, 0.64, 0.22, 14, [218, 216, 208], null);
      gates({ u: -0.12, v, w: 0.64, d: 0.22, h: 14 }, 4, powered);
      gable(-0.12, v, 0.64, 0.22, 14, 4, [150, 156, 162], [218, 216, 208], 'u');
      wallRect({ u: -0.12, v, w: 0.64, d: 0.22 }, 'L', 0, 1, 10.4, 12, rgb(accent));
    }
    block(0.32, -0.16, 0.2, 0.46, 26, [200, 204, 208], { floors: 4, columns: 4, powered });
    flatRoof(0.32, -0.16, 0.19, 0.45, 26);
    chimney(-0.38, -0.42, 32, { smoke: powered ? 'steam' : null, radius: 0.03 });
    for (const v of [0.22, 0.38]) for (let u = -0.38; u < 0.42; u += 0.13) if (K.random() < 0.85) car(u, v, false);
  }

  // Stufe 4
  function chemicalPlant(powered) {
    yard();
    chimney(-0.36, -0.36, 58, { smoke: powered ? 'dark' : null, striped: true, radius: 0.05 });
    chimney(-0.16, -0.38, 46, { smoke: powered ? 'grey' : null });
    sawtoothHall(0.12, -0.22, 0.56, 0.34, 17, pick([...SHEDS, ...BRICK]), powered);
    for (const v of [-0.06, 0.2]) {
      cylinder(-0.3, v, 0.1, 25, [196, 196, 190]);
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

  function refinery(powered) {
    yard('#8a857b');
    for (const [u, v, h] of [[-0.3, -0.3, 54], [-0.12, -0.34, 42], [-0.3, -0.1, 34]]) {
      cylinder(u, v, 0.05, h, [190, 192, 188]);
      for (let z = 10; z < h; z += 11) {
        const [x, y] = iso(u, v, z);
        ellipse(x, y, 4.6, 2.2, 'rgba(90,96,102,.85)');
      }
    }
    // Fackel
    line(iso(0.36, -0.36), iso(0.36, -0.36, 56), '#777c82', 2);
    if (powered) {
      const [x, y] = iso(0.36, -0.36, 57);
      poly([[x - 3, y], [x + 1, y - 11], [x + 4, y]], '#f27a1e');
      poly([[x - 1.4, y], [x + 1, y - 6], [x + 2.6, y]], '#ffd84a');
      K.emit({ x: x + 1, y: y - 10, seed: 0.4, tone: 'grey', size: 0.8 });
    }
    for (const [u, v] of [[0.22, -0.14], [0.22, 0.18], [-0.12, 0.18]]) {
      cylinder(u, v, 0.14, 11, [214, 210, 198]);
    }
    for (const [a, b, z] of [[[-0.3, -0.2], [0.14, -0.14], 18], [[-0.3, -0.1], [-0.12, 0.1], 22], [[0.22, 0.04], [0.22, -0.04], 12]]) {
      line(iso(a[0], a[1], z), iso(b[0], b[1], 11), '#c2b06a', 1.5);
    }
    for (let u = -0.42; u < 0.4; u += 0.1) line(iso(u, 0.36), iso(u, 0.36, 7), '#6c7076', 0.8);
    line(iso(-0.44, 0.36, 7), iso(0.42, 0.36, 7), '#9aa0a6', 2);
    truck(0.1, 0.43, true, [196, 54, 40]);
  }

  function steelWorks(powered) {
    yard('#807870');
    const wall = [104, 92, 86];
    chimney(-0.34, -0.36, 62, { smoke: powered ? 'dark' : null, radius: 0.055, color: [112, 90, 80] });
    chimney(-0.14, -0.38, 52, { smoke: powered ? 'dark' : null, radius: 0.045, color: [112, 90, 80] });
    block(0.08, -0.14, 0.66, 0.42, 24, wall, null);
    const b = { u: 0.08, v: -0.14, w: 0.66, d: 0.42, h: 24 };
    gates(b, 3, powered);
    if (powered) wallRect(b, 'L', 0.4, 0.57, 0, 7, '#ff9a2e');
    gable(0.08, -0.14, 0.66, 0.42, 24, 9, [76, 66, 62], wall, 'u');
    box(0.08, -0.14, 0.5, 0.08, 6, [90, 80, 76], { z: 31, shadow: false });
    cylinder(-0.32, 0.0, 0.11, 32, [128, 104, 88]);
    hipRoof(-0.32, 0.0, 0.18, 0.18, 32, 8, [92, 76, 66]);
    line(iso(-0.32, 0.0, 26), iso(-0.16, -0.14, 20), '#5c5450', 3);
    for (let k = 0; k < 6; k++) {
      cylinder(-0.26 + (k % 3) * 0.13, 0.2 + Math.floor(k / 3) * 0.12, 0.045, 5, [146, 150, 156], { shadow: false });
    }
    truck(0.24, 0.3, true, [70, 80, 96]);
  }

  function logisticsHub(powered) {
    yard('#8d8a83');
    const accent = pick(ACCENTS);
    block(-0.16, -0.24, 0.58, 0.36, 20, [214, 214, 208], null, { roof: [146, 150, 154] });
    const b = { u: -0.16, v: -0.24, w: 0.58, d: 0.36, h: 20 };
    gates(b, 4, powered);
    wallRect(b, 'L', 0, 1, 13, 17, rgb(accent));
    for (let row = 0; row < 3; row++) {
      for (let level = 0; level < 2 + (row % 2); level++) {
        container(0.28, -0.32 + row * 0.12, level * 5);
        if (row < 2) container(-0.3 + row * 0.24, 0.14, level * 5);
      }
    }
    // Portalkran über den Containern
    for (const [u, v] of [[0.14, -0.38], [0.42, -0.38], [0.14, 0.0], [0.42, 0.0]]) line(iso(u, v), iso(u, v, 30), '#d9a21c', 1.2);
    for (const v of [-0.38, 0.0]) line(iso(0.14, v, 30), iso(0.42, v, 30), '#e2ac20', 2);
    line(iso(0.28, -0.38, 30), iso(0.28, 0.0, 30), '#e2ac20', 2.4);
    for (let u = -0.34; u < 0.4; u += 0.23) truck(u, 0.37, false, pick(ACCENTS));
  }

  // Stufe 5: Hightech – hell, grün und fast ohne Dreck
  function techCampus(powered) {
    garden('#6d9648');
    patch(-0.47, 0.18, 0.47, 0.28, '#d6d1c2');
    patch(0.06, 0.32, 0.4, 0.45, '#5aa6bc');
    raised();
    const white = [238, 240, 238];
    const wing = (u, v, w, d, h) => {
      curtain(u, v, w, d, h, [104, 168, 190], 0, powered);
      for (let z = 7; z < h; z += 7) flatRoof(u, v, w + 0.01, d + 0.01, z, white, white);
      flatRoof(u, v, w + 0.02, d + 0.02, h, white, white);
      solar(u - w / 2 + 0.04, v - d / 2 + 0.03, u + w / 2 - 0.04, v + d / 2 - 0.03, h + 1.5);
    };
    wing(-0.04, -0.3, 0.78, 0.22, 28);
    wing(-0.31, 0.01, 0.22, 0.34, 20);
    tree(0.04, -0.02, 0.85);
    tree(0.32, 0.04, 0.7);
    for (const u of [-0.34, -0.14]) tree(u, 0.39, 0.65);
  }

  function researchLab(powered) {
    paving('#c9c6ba');
    patch(-0.47, 0.22, 0.47, 0.47, '#6f9a4a');
    raised();
    const white = [236, 238, 236];
    block(-0.08, -0.2, 0.66, 0.34, 20, white, { floors: 3, columns: 7, powered, wide: 0.8, tall: 0.48 });
    flatRoof(-0.08, -0.2, 0.64, 0.32, 20, [188, 192, 192], white);
    solar(-0.36, -0.32, 0.04, -0.1, 21.5);
    // Kuppel
    const [x, y] = iso(0.26, 0.04);
    box(0.26, 0.04, 0.24, 0.24, 8, white);
    const g = K.ctx.createRadialGradient(x - 4, y - 18, 1, x, y - 12, 13);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#8fa8b4');
    K.ctx.beginPath();
    K.ctx.ellipse(x, y - 9, 11, 11, 0, Math.PI, 0);
    K.ctx.ellipse(x, y - 9, 11, 5, 0, 0, Math.PI);
    K.ctx.fillStyle = g;
    K.ctx.fill();
    const [dx, dy] = iso(0.1, -0.2, 28);
    line([dx, dy + 7], [dx, dy], '#8d949a', 1);
    ellipse(dx, dy - 2, 6, 3.4, '#dfe4e8');
    box(-0.22, 0.08, 0.28, 0.2, 10, [210, 218, 220]);
    flatRoof(-0.22, 0.08, 0.27, 0.19, 10, [126, 152, 100], white);
    for (const u of [-0.34, -0.08, 0.18, 0.4]) tree(u, 0.36, 0.55);
    car(-0.02, 0.18, true, [236, 236, 232]);
  }

  function chipFactory(powered) {
    paving('#c4c2b8');
    parkingBays(-0.45, 0.3, 0.45, 0.46, 7);
    raised();
    const white = [240, 241, 238], accent = pick([[36, 120, 190], [20, 150, 130], [110, 82, 170]]);
    const part = (u, v, w, d, h) => {
      block(u, v, w, d, h, white, { from: h - 8, floors: 1, columns: 8, powered, wide: 0.86, tall: 0.6 });
      wallRect({ u, v, w, d }, 'L', 0, 1, 3, 5.4, rgb(accent));
      flatRoof(u, v, w - 0.01, d - 0.01, h, [196, 200, 200], white);
    };
    part(-0.1, -0.24, 0.66, 0.36, 24);
    for (let u = -0.36; u < 0.14; u += 0.16) solar(u, -0.38, u + 0.12, -0.12, 25.5);
    part(0.3, -0.02, 0.24, 0.4, 17);
    roofUnits(0.3, -0.02, 0.2, 0.34, 18.4, 5);
    part(-0.2, 0.08, 0.42, 0.2, 13);
    for (let u = -0.38; u < 0.42; u += 0.129) if (K.random() < 0.6) car(u, 0.385, false);
    bush(0.08, 0.16);
    bush(0.08, 0.04);
  }

  function biotechDomes(powered) {
    garden('#78a04e');
    patch(-0.47, 0.26, 0.47, 0.36, '#d6d1c2');
    patch(-0.05, -0.47, 0.05, 0.3, '#d6d1c2');
    raised();
    const dome = (u, v, r) => {
      const [x, y] = iso(u, v);
      K.castBlob(u, v, r * 1.1, r);
      const g = K.ctx.createRadialGradient(x - r * 0.4, y - r * 0.8, 1, x, y - r * 0.2, r * 1.3);
      g.addColorStop(0, '#e9faf4');
      g.addColorStop(0.6, powered ? '#8fd0bc' : '#6d9288');
      g.addColorStop(1, '#3f7a6c');
      K.ctx.beginPath();
      K.ctx.ellipse(x, y, r * 1.25, r * 1.05, 0, Math.PI, 0);
      K.ctx.ellipse(x, y, r * 1.25, r * 0.55, 0, 0, Math.PI);
      K.ctx.fillStyle = g;
      K.ctx.fill();
      for (let k = -3; k <= 3; k++) {
        K.ctx.beginPath();
        K.ctx.moveTo(x + (k / 3.2) * r * 1.2, y + (1 - Math.abs(k) / 4) * r * 0.5);
        K.ctx.quadraticCurveTo(x + (k / 3.4) * r * 1.2, y - r * 0.75, x, y - r * 1.04);
        K.ctx.strokeStyle = 'rgba(255,255,255,.55)';
        K.ctx.lineWidth = 0.5;
        K.ctx.stroke();
      }
    };
    dome(-0.24, -0.22, 14);
    dome(0.24, -0.16, 11);
    dome(-0.24, 0.12, 9);
    block(0.24, 0.12, 0.26, 0.16, 12, [236, 238, 236], { floors: 2, columns: 4, powered, wide: 0.8, tall: 0.55 });
    flatRoof(0.24, 0.12, 0.25, 0.15, 12, [130, 156, 104], [236, 238, 236]);
    for (const u of [-0.34, -0.12, 0.14, 0.38]) tree(u, 0.43, 0.5);
  }

  /* =================== Verzeichnis =================== */
  const D = (name, paint, rich = [0, 1, 2]) => ({ name, paint, rich });
  const DESIGNS = {
    [T.RES]: [
      [D('Einfamilienhäuser', familyHouses), D('Bauernhof', farmhouse, [0]), D('Bungalow', bungalow, [0, 1]), D('Villa mit Pool', villa, [2])],
      [D('Reihenhäuser', terracedHouses), D('Doppelhäuser', duplex), D('Stadtvillen', townVillas, [1, 2]), D('Wohnhof', courtHouses)],
      [D('Wohnhäuser', apartments), D('Altbau-Karree', oldTownBlock), D('Zeilenbauten', rowBlocks, [0, 1]), D('Moderne Stadthäuser', cubeHouses, [1, 2])],
      [D('Wohnscheibe', slabBlock, [0, 1]), D('Klinker-Karree', brickCourt), D('Punkthäuser', pointBlocks), D('Terrassenhaus', terraceBlock, [1, 2])],
      [D('Wohnhochhaus', residentialTower, [0, 1]), D('Zwillingstürme', twinTowers), D('Glasresidenz', glassResidence, [2]), D('Grüner Wohnturm', gardenTower, [1, 2])]
    ],
    [T.COM]: [
      [D('Ladenzeile', cornerShops), D('Café', cafe, [1, 2]), D('Tankstelle', gasStation, [0, 1]), D('Marktstände', marketStalls, [0])],
      [D('Supermarkt', supermarket, [0, 1]), D('Gasthaus', restaurant), D('Geschäftshäuser', businessHouses), D('Autohaus', carDealer, [1, 2])],
      [D('Bürohaus', offices), D('Kaufhaus', departmentStore), D('Hotel', hotel, [1, 2]), D('Parkhaus', parkingGarage, [0, 1])],
      [D('Bürotürme', officeSlabs), D('Einkaufszentrum', mall), D('Hotelturm', hotelTower, [1, 2]), D('Kontorhaus', brickOffices)],
      [D('Wolkenkratzer', skyscraper), D('Rundturm', roundTower), D('Art-déco-Turm', artDecoTower, [1, 2]), D('Diagrid-Turm', diagridTower)]
    ],
    [T.IND]: [
      [D('Werkstatt', workshop), D('Sägewerk', sawmill), D('Lagerplatz', depot), D('Landhandel', feedMill)],
      [D('Lagerhalle', warehouse), D('Ziegelfabrik', brickWorks), D('Gärtnerei', greenhouses), D('Recyclinghof', recycling)],
      [D('Fabrik', factory), D('Brauerei', brewery), D('Zementwerk', cementWorks), D('Autowerk', carWorks)],
      [D('Chemiewerk', chemicalPlant), D('Raffinerie', refinery), D('Stahlwerk', steelWorks), D('Logistikzentrum', logisticsHub)],
      [D('Technologiepark', techCampus), D('Forschungslabor', researchLab), D('Chipfabrik', chipFactory), D('Biotech-Kuppeln', biotechDomes)]
    ]
  };

  // Welcher Entwurf gehört zu diesem gespeicherten Baustil?
  function resolve(type, level, style) {
    const list = DESIGNS[type][level - 1];
    const wealth = Math.min(2, style >> 3);
    const fitting = list.map((d, index) => ({ ...d, index })).filter((d) => d.rich.includes(wealth));
    const chosen = fitting[((style >> 1) & 3) % fitting.length];
    return { design: chosen.index, color: style & 1, name: chosen.name };
  }

  const design = (type, level, index) => DESIGNS[type][level - 1][index];

  root.ArtZones = { design, resolve, DESIGNS };
})(window);
