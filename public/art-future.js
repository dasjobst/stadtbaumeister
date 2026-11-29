/* Stadtbaumeister – das Zukunftsquartier: Zonen der Stufe 6 und das Zukunftszentrum
 *
 * Gezeichnet wird von hinten (u + v klein) nach vorn. Zonen sind ein Feld groß (u und v von
 * -0,5 bis 0,5), das Zukunftszentrum 2 × 2 Felder (von -1 bis 1).
 */
(function (root) {
  'use strict';
  const { T } = root.Sim;
  const K = root.Art.kit;
  const {
    flat, raised, pick, between, rgb, hex, iso, poly, line, dot, ellipse, patch,
    box, onWall, wallRect, block, curtain, cylinder, tree, bush, hedge, car, label, lot, speckle, glow
  } = K;
  const { paved, pathway, disc, ring, people, parasol, flag, flatRoof, dome, tier } = root.Art.parts;

  const WHITE = [240, 241, 237];
  const TIMBER = ['#c58f5a', '#b57f4d', '#d4a06a'].map(hex);
  const LEAF = ['#3f6c2c', '#5b8a3a', '#79a046', '#4d7c34'];
  const CYAN = 'rgba(120,236,232,.95)';
  const LIME = 'rgba(170,245,140,.95)';

  /* ---------- Bausteine ---------- */
  function ground(color, tints) {
    lot(color, 0.47);
    speckle(44, tints);
  }
  const garden = () => ground('#689844', ['#578637', '#7ca94f', '#90b45e']);
  const plaza = () => ground('#c9c7bc', ['#b9b7ac', '#d8d6cc']);

  // Begrünte Balkone: je Geschoss ein Band mit Büschen, versetzt von Etage zu Etage
  function plantedFloors(b, floors, ledge = '#e9e5da') {
    const z0 = b.z || 0;
    for (let f = 1; f < floors; f++) {
      const z = z0 + (b.h / floors) * f;
      for (const side of ['L', 'R']) {
        const t = ((f % 3) * 0.24 + between(0.02, 0.2)) % 0.62;
        wallRect(b, side, t, t + 0.36, z - 1.1, z + 0.3, side === 'L' ? ledge : '#b9b5aa');
        for (let k = 0; k < 5; k++) {
          const [x, y] = onWall(b, side, t + 0.03 + k * 0.074, z + 1.1);
          dot(x, y, between(1.4, 2.6), pick(LEAF));
        }
      }
    }
  }

  function roofGarden(u, v, w, d, z, trees = 3) {
    flatRoof(u, v, w, d, z, [112, 142, 84], WHITE);
    for (let k = 0; k < trees; k++) {
      const [x, y] = iso(u + between(-w / 3, w / 3), v + between(-d / 3, d / 3), z + 1.5);
      line([x, y], [x, y - 5], '#5a4330', 1);
      dot(x, y - 6.5, between(2.8, 3.8), pick(LEAF));
      dot(x - 1.2, y - 7.8, 1.8, '#86b052');
    }
  }

  function solarRoof(u, v, w, d, z) {
    flatRoof(u, v, w, d, z, [196, 202, 204], WHITE);
    const u0 = u - w / 2 + 0.03, u1 = u + w / 2 - 0.03;
    for (let at = v - d / 2 + 0.03; at + 0.07 <= v + d / 2 - 0.02; at += 0.1) {
      patch(u0, at, u1, at + 0.07, '#27427a', z + 2.2);
      line(iso(u0, at + 0.035, z + 2.4), iso(u1, at + 0.035, z + 2.4), 'rgba(170,205,245,.6)', 0.5);
    }
  }

  // Senkrechtes Windrad auf dem Dach
  function spinner(u, v, z, h = 11) {
    const [x, y] = iso(u, v, z);
    line([x, y], [x, y - h], '#8a949c', 0.9);
    for (const side of [-1, 1]) {
      K.ctx.beginPath();
      K.ctx.moveTo(x, y - h);
      K.ctx.quadraticCurveTo(x + side * 4.6, y - h * 0.6, x, y - h * 0.22);
      K.ctx.strokeStyle = '#f4f7f8';
      K.ctx.lineWidth = 1.2;
      K.ctx.stroke();
    }
  }

  // Leuchtband rund um ein Haus; nachts strahlt es
  function lightBand(b, z, color, powered) {
    for (const side of ['L', 'R']) {
      wallRect(b, side, 0, 1, z, z + 1.4, powered ? color : 'rgba(110,124,134,.8)');
      if (powered) glow(b, side, 0.02, 0.98, z, z + 1.4, color);
    }
  }

  // Verglaste Brücke zwischen zwei Türmen (entlang u)
  function skyBridge(u0, u1, v, z) {
    box((u0 + u1) / 2, v, u1 - u0, 0.09, 4.5, [150, 196, 214], { z, shadow: false, roof: WHITE });
    line(iso(u0, v + 0.045, z + 2.2), iso(u1, v + 0.045, z + 2.2), 'rgba(255,255,255,.8)', 0.5);
  }

  function drone(u, v, z) {
    const [x, y] = iso(u, v, z);
    line([x - 4, y], [x + 4, y], '#3c444c', 1);
    for (const dx of [-4, 4]) ellipse(x + dx, y - 1.2, 2.6, 0.9, 'rgba(220,232,240,.85)');
    dot(x, y + 1.2, 1.5, '#e8742c');
  }

  /* =================== Wohnen =================== */
  function forestTowers(powered = true) {
    garden();
    pathway([[-0.46, 0.34], [-0.1, 0.26], [0.2, 0.4], [0.46, 0.34]], 0.07, '#d8d2c0');
    raised();
    const wall = pick([hex('#d9d4c6'), hex('#8e9493'), hex('#c9b598')]);
    const tower = (u, v, w, h, floors) => {
      block(u, v, w, w * 0.94, h, wall, { floors, columns: 3, powered: true, wide: 0.68, tall: 0.62 });
      plantedFloors({ u, v, w, d: w * 0.94, h }, floors);
      roofGarden(u, v, w - 0.02, w * 0.94 - 0.02, h, 3);
    };
    tower(-0.27, -0.02, 0.31, 106 + Math.floor(between(0, 10)), 17);
    tower(0.24, -0.24, 0.27, 78 + Math.floor(between(0, 10)), 12);
    if (powered) lightBand({ u: 0.24, v: -0.24, w: 0.27, d: 0.254 }, 6, 'rgba(255,226,170,.95)', true);
    tree(-0.34, 0.24, 0.8);
    tree(0.36, 0.22, 0.65);
    bush(-0.1, 0.4);
    people(-0.3, 0.3, 0.3, 0.44, 4);
  }

  function timberTower(powered = true) {
    plaza();
    patch(-0.47, 0.24, 0.47, 0.47, '#6f9a48');
    raised();
    const wood = pick(TIMBER);
    const h = 100 + Math.floor(between(0, 14));
    block(0, -0.04, 0.72, 0.62, 9, [226, 220, 206], { floors: 1, columns: 5, powered, wide: 0.84, tall: 0.72 });
    block(-0.04, -0.07, 0.48, 0.44, h - 9, wood, { floors: 14, columns: 4, powered: true, wide: 0.56, tall: 0.6 }, { z: 9 });
    const b = { u: -0.04, v: -0.07, w: 0.48, d: 0.44 };
    for (let z = 22; z < h - 6; z += 13) {
      for (const side of ['L', 'R']) wallRect(b, side, 0, 1, z, z + 1.6, side === 'L' ? '#f1ecdf' : '#c8c2b2');
    }
    // Solarfassade auf der Sonnenseite
    for (let z = 16; z < h - 8; z += 6.5) wallRect(b, 'R', 0.62, 0.94, z, z + 4.4, '#2a4678');
    solarRoof(-0.04, -0.07, 0.46, 0.42, h);
    spinner(-0.18, -0.2, h + 3);
    spinner(0.06, -0.02, h + 3, 9);
    tree(0.36, -0.24, 0.8);
    tree(-0.34, 0.36, 0.7);
    bush(0.12, 0.38);
    people(-0.12, 0.28, 0.4, 0.44, 4);
  }

  function terraceHill() {
    garden();
    patch(-0.46, 0.34, 0.46, 0.46, '#d8d2c0');
    raised();
    const wall = pick([hex('#ece7da'), hex('#d8bfa2'), hex('#c9d2cf')]);
    let z = 0;
    for (const [w, d, h, floors] of [[0.82, 0.74, 24, 4], [0.64, 0.57, 22, 4], [0.48, 0.42, 22, 4], [0.32, 0.28, 20, 3]]) {
      const u = -(0.82 - w) / 2.6, v = -(0.74 - d) / 2.2 - 0.04;
      block(u, v, w, d, h, wall, { floors, columns: 6, powered: true, wide: 0.64, tall: 0.62 }, { z });
      z += h;
      roofGarden(u, v, w - 0.01, d - 0.01, z, 5);
    }
    solarRoof(-0.21, -0.25, 0.22, 0.18, z + 2);
    tree(0.4, 0.14, 0.6);
    for (const u of [-0.34, -0.06, 0.24]) tree(u, 0.42, 0.45);
  }

  function skyGardens(powered = true) {
    plaza();
    patch(-0.47, 0.18, -0.06, 0.46, '#6c9a46');
    patch(0.04, 0.26, 0.42, 0.44, '#58a4bc');
    raised();
    const glass = pick([[120, 168, 188], [110, 160, 146], [150, 160, 182]]);
    const b = { u: -0.04, v: -0.07, w: 0.44, d: 0.42 };
    let z = 0;
    for (const [k, h] of [27, 25, 25, 23].entries()) {
      curtain(b.u, b.v, b.w, b.d, h, glass, z, powered);
      z += h;
      if (k === 3) break;
      // offener Himmelsgarten zwischen den Blöcken
      flatRoof(b.u, b.v, b.w + 0.06, b.d + 0.06, z, [104, 138, 80], WHITE);
      box(b.u - 0.06, b.v - 0.06, 0.14, 0.12, 8, [214, 210, 200], { z: z + 1.4, shadow: false });
      for (const [du, dv] of [[0.14, 0.14], [-0.13, 0.15], [0.15, -0.1]]) {
        const [x, y] = iso(b.u + du, b.v + dv, z + 1.5);
        line([x, y], [x, y - 3.5], '#5a4330', 0.9);
        dot(x, y - 5, 3.2, pick(LEAF));
      }
      z += 9;
    }
    roofGarden(b.u, b.v, b.w - 0.02, b.d - 0.02, z, 4);
    tree(0.36, -0.24, 0.75);
    tree(-0.32, 0.32, 0.7);
    parasol(-0.1, 0.4, '#f0ece0');
  }

  /* =================== Gewerbe =================== */
  function spiralTower(powered) {
    plaza();
    patch(-0.47, 0.28, 0.47, 0.47, '#aeaca2');
    raised();
    const glass = pick([[86, 150, 176], [98, 130, 176], [72, 156, 146]]);
    block(0, -0.02, 0.7, 0.64, 9, WHITE, { floors: 1, columns: 5, powered, wide: 0.86, tall: 0.74 });
    let z = 9;
    for (let k = 0; k < 11; k++) {
      const turn = k * 0.62, w = 0.5 - k * 0.019;
      const u = -0.04 + Math.cos(turn) * 0.045, v = -0.07 + Math.sin(turn) * 0.045;
      curtain(u, v, w, w * 0.92, 10, glass, z, powered);
      z += 10;
      flatRoof(u, v, w + 0.035, w * 0.92 + 0.035, z, [214, 220, 222], WHITE);
      if (k % 3 === 2) lightBand({ u, v, w, d: w * 0.92 }, z - 3, CYAN, powered);
      z += 1.4;
    }
    line(iso(-0.04, -0.07, z), iso(-0.04, -0.07, z + 13), '#6a717b', 0.9);
    dot(...iso(-0.04, -0.07, z + 13), 1.1, powered ? '#6ff0e6' : '#6a717b');
    tree(0.4, 0.22, 0.55);
    tree(-0.38, 0.4, 0.55);
    people(-0.2, 0.32, 0.4, 0.45, 6);
  }

  function bridgeTowers(powered) {
    plaza();
    patch(-0.47, 0.22, 0.47, 0.34, '#6f9a48');
    raised();
    const glass = pick([[94, 136, 168], [128, 124, 160], [80, 142, 140]]);
    const h = 106 + Math.floor(between(0, 12));
    block(0, -0.05, 0.86, 0.52, 11, WHITE, { floors: 1, columns: 7, powered, wide: 0.84, tall: 0.72 });
    const tower = (u, height) => {
      curtain(u, -0.08, 0.28, 0.34, height - 11, glass, 11, powered);
      lightBand({ u, v: -0.08, w: 0.28, d: 0.34 }, height - 5, CYAN, powered);
      roofGarden(u, -0.08, 0.26, 0.32, height, 2);
    };
    tower(-0.24, h);
    skyBridge(-0.1, 0.1, -0.06, h * 0.42);
    skyBridge(-0.1, 0.1, -0.1, h * 0.7);
    tower(0.24, h - 20);
    for (const u of [-0.34, -0.08, 0.2, 0.4]) tree(u, 0.3, 0.5);
    parasol(-0.2, 0.43, '#e8e2d0');
    people(-0.05, 0.36, 0.42, 0.46, 6);
  }

  function lightTower(powered) {
    plaza();
    disc(0, 0.04, 0.45, 0.42, '#dedcd2');
    ring(0, 0.04, 0.4, 0.37, '#8fc4c0', 0.018);
    raised();
    const glass = pick([[110, 154, 190], [126, 142, 170], [96, 160, 164]]);
    let z = 0;
    for (const [w, h] of [[0.48, 48], [0.4, 36], [0.31, 28], [0.2, 18]]) {
      curtain(-0.05, -0.07, w, w * 0.92, h, glass, z, powered);
      z += h;
      flatRoof(-0.05, -0.07, w + 0.01, w * 0.92 + 0.01, z, [200, 210, 214], WHITE);
      lightBand({ u: -0.05, v: -0.07, w, d: w * 0.92 }, z - 4, 'rgba(255,214,120,.95)', powered);
      z += 1.4;
    }
    line(iso(-0.05, -0.07, z), iso(-0.05, -0.07, z + 14), '#8a929a', 1);
    dot(...iso(-0.05, -0.07, z + 14), 1.3, powered ? '#ffd678' : '#6a717b');
    tree(0.38, -0.2, 0.6);
    tree(-0.38, 0.34, 0.6);
    tree(0.3, 0.34, 0.5);
    people(-0.24, 0.26, 0.28, 0.42, 7);
  }

  function marketDome(powered) {
    plaza();
    patch(-0.47, 0.3, 0.47, 0.47, '#b3b0a4');
    raised();
    const h = 74 + Math.floor(between(0, 10));
    curtain(-0.22, -0.24, 0.3, 0.3, h, [104, 158, 180], 0, powered);
    roofGarden(-0.22, -0.24, 0.28, 0.28, h, 2);
    box(0.08, -0.03, 0.58, 0.54, 10, [226, 218, 200]);
    for (const side of ['L', 'R']) {
      wallRect({ u: 0.08, v: -0.03, w: 0.58, d: 0.54 }, side, 0.08, 0.92, 2, 8,
        powered ? 'rgba(255,220,150,.95)' : 'rgba(66,76,88,.85)');
    }
    const color = powered ? [150, 208, 206] : [112, 140, 146];
    dome(0.08, -0.03, 25, 10, color);
    const [x, y] = iso(0.08, -0.03, 10);
    for (let k = -3; k <= 3; k++) {
      K.ctx.beginPath();
      K.ctx.moveTo(x + (k / 3.2) * 24, y + (1 - Math.abs(k) / 4) * 10);
      K.ctx.quadraticCurveTo(x + (k / 3.4) * 24, y - 17, x, y - 25);
      K.ctx.strokeStyle = 'rgba(255,255,255,.65)';
      K.ctx.lineWidth = 0.6;
      K.ctx.stroke();
    }
    dot(x, y - 26, 2, '#f2f4f2');
    for (const [u, color2] of [[-0.34, '#d8634a'], [-0.16, '#e8b23c'], [0.02, '#4f9a7a']]) parasol(u, 0.38, color2);
    tree(0.4, 0.34, 0.6);
    people(-0.4, 0.3, 0.3, 0.45, 9);
  }

  /* =================== Industrie =================== */
  function roboticsWorks(powered) {
    plaza();
    patch(-0.47, 0.2, 0.47, 0.47, '#a9aca6');
    patch(-0.44, 0.3, 0.44, 0.34, '#e8c640');
    raised();
    const hall = (u, v, w, d, h) => {
      block(u, v, w, d, h, WHITE, { from: h - 8, floors: 1, columns: 8, powered, wide: 0.88, tall: 0.62 });
      lightBand({ u, v, w, d }, 3.5, CYAN, powered);
      solarRoof(u, v, w - 0.02, d - 0.02, h);
    };
    hall(-0.1, -0.24, 0.66, 0.34, 27);
    hall(0.28, 0.01, 0.26, 0.36, 18);
    // Roboterarme im Hof
    for (const u of [-0.3, -0.06]) {
      box(u, 0.12, 0.08, 0.08, 3, [90, 96, 104]);
      const a = iso(u, 0.12, 3), b = iso(u + 0.02, 0.1, 15), c = iso(u + 0.12, 0.16, 9);
      line(a, b, '#e8742c', 2);
      line(b, c, '#e8742c', 1.7);
      dot(b[0], b[1], 1.6, '#3c444c');
      dot(c[0], c[1], 1.3, '#3c444c');
    }
    car(0.04, 0.4, true, [240, 241, 237]);
    car(-0.28, 0.4, true, [92, 170, 190]);
    drone(-0.14, 0.04, 42);
    bush(0.4, 0.4);
  }

  function algaeLab(powered) {
    garden();
    patch(-0.46, -0.46, 0.46, 0.2, '#c6c4b8');
    raised();
    const tube = (u, v, h) => {
      cylinder(u, v, 0.07, 3, [160, 166, 170]);
      cylinder(u, v, 0.055, h, powered ? [104, 196, 112] : [86, 132, 94], { z: 3 });
      for (let z = 9; z < h; z += 7) {
        const [x, y] = iso(u, v, z + 3);
        ellipse(x, y, 4.4, 1.5, 'rgba(220,255,225,.42)');
      }
      cylinder(u, v, 0.065, 2.4, [226, 230, 228], { z: h + 3, shadow: false });
    };
    for (const [u, v, h] of [[-0.32, -0.32, 44], [-0.14, -0.34, 52], [0.04, -0.34, 46], [-0.32, -0.12, 38], [-0.14, -0.14, 42]]) {
      tube(u, v, h);
    }
    block(0.24, -0.14, 0.3, 0.46, 30, WHITE, { floors: 4, columns: 4, powered, wide: 0.82, tall: 0.55 });
    lightBand({ u: 0.24, v: -0.14, w: 0.3, d: 0.46 }, 26, LIME, powered);
    solarRoof(0.24, -0.14, 0.28, 0.44, 30);
    patch(-0.4, 0.06, 0.04, 0.2, '#4f9a62');
    for (let u = -0.36; u < 0.04; u += 0.08) line(iso(u, 0.07), iso(u, 0.19), 'rgba(210,255,220,.55)', 0.6);
    for (const u of [-0.34, -0.08, 0.18, 0.4]) tree(u, 0.38, 0.55);
  }

  function quantumCampus(powered) {
    garden();
    disc(0, -0.02, 0.45, 0.43, '#d4d1c6');
    disc(0, -0.02, 0.2, 0.19, '#4f94ac');
    raised();
    const wall = (a) => rgb([236, 238, 236], 0.9 + 0.12 * Math.sin(a * 5));
    const arc = (from, to) => {
      tier(0, -0.02, 0.42, 0.42, 0, 17, wall, from, to);
      tier(0, -0.02, 0.43, 0.43, 6, 11, () => (powered ? 'rgba(130,200,226,.95)' : 'rgba(70,84,96,.9)'), from, to);
      tier(0, -0.02, 0.43, 0.27, 17.5, 17.5, () => '#6f9a52', from, to);
    };
    arc(Math.PI * 0.75, Math.PI * 1.75);
    cylinder(0, -0.02, 0.09, 30, [214, 220, 224]);
    const [x, y] = iso(0, -0.02, 40);
    for (const r of [11, 7.5]) {
      K.ctx.beginPath();
      K.ctx.ellipse(x, y, r, r * 0.42, 0, 0, Math.PI * 2);
      K.ctx.strokeStyle = powered ? CYAN : 'rgba(130,142,150,.8)';
      K.ctx.lineWidth = 1.3;
      K.ctx.stroke();
    }
    dot(x, y, 3.6, powered ? '#b8fff8' : '#7c8a92');
    arc(-Math.PI * 0.25, Math.PI * 0.2);
    arc(Math.PI * 0.4, Math.PI * 0.75);
    for (const [u, v] of [[-0.4, 0.32], [0.4, -0.36], [0.36, 0.38]]) tree(u, v, 0.55);
    people(-0.14, 0.34, 0.2, 0.46, 4);
  }

  function circularWorks(powered) {
    plaza();
    patch(-0.47, 0.24, 0.47, 0.47, '#76a24c');
    raised();
    block(-0.08, -0.25, 0.68, 0.32, 22, WHITE, { from: 12, floors: 1, columns: 8, powered, wide: 0.86, tall: 0.6 });
    wallRect({ u: -0.08, v: -0.25, w: 0.68, d: 0.32 }, 'L', 0, 1, 3, 5.6, '#3c9a5c');
    roofGarden(-0.08, -0.25, 0.66, 0.3, 22, 6);
    spinner(0.18, -0.34, 25, 15);
    spinner(0.04, -0.36, 25, 13);
    for (const [u, v, h, color] of [[-0.28, 0.04, 17, [92, 150, 180]], [-0.06, 0.05, 13, [210, 182, 96]], [0.16, 0.06, 15, [110, 162, 108]]]) {
      cylinder(u, v, 0.085, h, color);
      cylinder(u, v, 0.09, 1.8, [236, 238, 236], { z: h, shadow: false });
    }
    line(iso(-0.28, 0.04, 15), iso(-0.06, 0.05, 11), '#6a747c', 1.4);
    line(iso(-0.06, 0.05, 11), iso(0.16, 0.06, 13), '#6a747c', 1.4);
    block(0.34, -0.02, 0.18, 0.34, 15, WHITE, { floors: 2, columns: 3, powered, wide: 0.78, tall: 0.55 });
    solarRoof(0.34, -0.02, 0.17, 0.33, 15);
    hedge(-0.45, 0.26, 0.1, 0.26);
    for (const u of [-0.3, -0.02, 0.28]) tree(u, 0.39, 0.55);
    car(0.14, 0.2, true, [236, 236, 232]);
  }

  const design = (name, paint) => ({ name, paint, rich: [0, 1, 2] });
  const FUTURE = {
    [T.RES]: [design('Waldtürme', forestTowers), design('Holzhochhaus', timberTower),
      design('Terrassenhügel', terraceHill), design('Himmelsgärten', skyGardens)],
    [T.COM]: [design('Spiralturm', spiralTower), design('Brückentürme', bridgeTowers),
      design('Lichtturm', lightTower), design('Markthallen-Kuppel', marketDome)],
    [T.IND]: [design('Robotikwerk', roboticsWorks), design('Algenlabor', algaeLab),
      design('Quantencampus', quantumCampus), design('Kreislaufwerk', circularWorks)]
  };
  for (const [type, list] of Object.entries(FUTURE)) root.ArtZones.DESIGNS[type][root.Sim.FUTURE_LEVEL - 1] = list;

  /* =================== Zukunftszentrum =================== */
  function hubGround() {
    paved(2, '#cfccc0');
    disc(0.05, 0.05, 0.86, 0.82, '#e2dfd4');
    ring(0.05, 0.05, 0.78, 0.74, '#7fbf9a', 0.04);
    pathway([[-0.96, 0.7], [-0.4, 0.55], [0.2, 0.8], [0.96, 0.68]], 0.09, '#b9d4c4');
  }

  // Gläserner Pavillon mit begrünter Kuppel
  function pavilion(u, v, powered) {
    cylinder(u, v, 0.4, 14, powered ? [150, 204, 212] : [104, 130, 138]);
    for (let a = -0.6; a < 2.2; a += 0.35) {
      line(iso(u + Math.cos(a) * 0.4, v + Math.sin(a) * 0.4, 0), iso(u + Math.cos(a) * 0.4, v + Math.sin(a) * 0.4, 14),
        'rgba(255,255,255,.7)', 0.7);
    }
    cylinder(u, v, 0.45, 2.2, WHITE, { z: 14, shadow: false });
    dome(u, v, 20, 16, [112, 158, 88]);
    const [x, y] = iso(u, v, 16);
    for (const k of [-0.55, 0, 0.55]) {
      K.ctx.beginPath();
      K.ctx.moveTo(x + k * 18, y + 5);
      K.ctx.quadraticCurveTo(x + k * 17, y - 15, x, y - 20);
      K.ctx.strokeStyle = 'rgba(255,255,255,.55)';
      K.ctx.lineWidth = 0.7;
      K.ctx.stroke();
    }
    dot(x, y - 21, 2.2, powered ? '#b8fff0' : '#8a9a94');
  }

  // Solarsegel auf schlanken Stützen
  function canopy(u, v, w, d, z) {
    for (const [du, dv] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
      line(iso(u + du * 0.8, v + dv * 0.8), iso(u + du * 0.8, v + dv * 0.8, z), '#9aa4ac', 1.2);
    }
    patch(u - w / 2, v - d / 2, u + w / 2, v + d / 2, '#2b4a80', z);
    for (let t = 0.2; t < 1; t += 0.2) {
      line(iso(u - w / 2 + w * t, v - d / 2, z), iso(u - w / 2 + w * t, v + d / 2, z), 'rgba(180,212,250,.6)', 0.5);
    }
    poly([iso(u - w / 2, v - d / 2, z), iso(u + w / 2, v - d / 2, z), iso(u + w / 2, v + d / 2, z),
      iso(u - w / 2, v + d / 2, z)], null, '#e8edf0', 1);
  }

  function hubFront(powered) {
    canopy(0.58, 0.42, 0.5, 0.34, 15);
    for (const [u, v] of [[-0.82, 0.3], [-0.55, 0.86], [0.84, -0.3], [0.86, 0.82]]) tree(u, v, 0.75);
    for (const u of [-0.22, 0, 0.22]) bush(u, 0.9);
    people(-0.5, 0.5, 0.5, 0.78, 14);
    car(0.55, 0.45, true, powered ? [120, 200, 190] : [140, 150, 150]);
  }

  function futureCenter(powered) {
    hubGround();
    raised();
    spinner(-0.74, -0.74, 0, 30);
    spinner(-0.4, -0.82, 0, 24);
    pavilion(-0.14, -0.16, powered);
    canopy(-0.66, 0.1, 0.34, 0.5, 13);
    hubFront(powered);
    label(...iso(0.78, 0.04, 26), 'ZUKUNFT', hex('#1f7a5a'));
  }

  function timberHall(u, v, h, powered) {
    curtain(u, v, 0.42, 0.4, h, [116, 172, 178], 0, powered);
    const b = { u, v, w: 0.42, d: 0.4 };
    for (let z = 12; z < h - 3; z += 12) flatRoof(u, v, 0.47, 0.45, z, TIMBER[0], [214, 168, 112]);
    plantedFloors({ ...b, h }, 6, '#d4a06a');
    solarRoof(u, v, 0.4, 0.38, h);
    spinner(u - 0.1, v - 0.1, h + 3, 13);
  }

  function climateCenter(powered) {
    hubGround();
    raised();
    spinner(-0.8, -0.4, 0, 28);
    timberHall(-0.46, -0.6, 76, powered);
    pavilion(0.2, -0.22, powered);
    skyBridge(-0.24, 0, -0.52, 28);
    canopy(-0.66, 0.18, 0.34, 0.5, 13);
    hubFront(powered);
    label(...iso(0.8, 0.06, 28), 'KLIMAQUARTIER', hex('#1f6a58'));
  }

  function futureForum(powered) {
    hubGround();
    flat();
    disc(-0.62, 0.34, 0.26, 0.24, '#58a4bc');
    raised();
    timberHall(-0.56, -0.62, 64, powered);
    // Aussichtsnadel mit schwebendem Ring
    cylinder(0.5, -0.66, 0.1, 118, [226, 232, 234]);
    for (const z of [40, 70]) cylinder(0.5, -0.66, 0.14, 3, [150, 196, 210], { z, shadow: false });
    pavilion(0.02, -0.12, powered);
    const [x, y] = iso(0.5, -0.66, 100);
    for (const [r, width, color] of [[26, 4.5, '#eef2f2'], [26, 1.3, powered ? CYAN : '#8c9aa2']]) {
      K.ctx.beginPath();
      K.ctx.ellipse(x, y, r, r * 0.42, 0, 0, Math.PI * 2);
      K.ctx.strokeStyle = color;
      K.ctx.lineWidth = width;
      K.ctx.stroke();
    }
    line(iso(0.5, -0.66, 118), iso(0.5, -0.66, 140), '#7c8890', 1.1);
    dot(...iso(0.5, -0.66, 140), 1.8, powered ? '#b8fff8' : '#7c8890');
    for (const [k, color] of ['#2f8a6a', '#2f68b0', '#e7b32c', '#f1efe8'].entries()) flag(0.9, -0.2 + k * 0.17, 22, color);
    hubFront(powered);
    label(...iso(0.78, 0.1, 30), 'ZUKUNFTSFORUM', hex('#1a5a6a'));
  }

  root.Art.civic[T.FUTUREHUB] = (powered, variant, look, stage = 0) =>
    [futureCenter, climateCenter, futureForum][stage](powered);
})(window);
