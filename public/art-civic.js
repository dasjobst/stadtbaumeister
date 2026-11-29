/* Stadtbaumeister – Verkehrs-, Freizeit- und Unterhaltungsbauten
 *
 * (0, 0) ist die Mitte des Grundstücks. Ein Gebäude mit n × n Feldern reicht in
 * u und v von -n/2 bis n/2.
 */
(function (root) {
  'use strict';
  const { T } = root.Sim;
  const K = root.Art.kit;
  const {
    BRICK, FLAT_ROOF, PLASTER,
    flat, raised, pick, between, rgb, hex, iso, poly, line, dot, ellipse, patch, onGround,
    box, onWall, wallRect, windows, block, curtain, gable, cylinder, chimney,
    leafTree, pineTree, tree, bush, hedge, car, label, speckle, parkingBays, crane, track
  } = K;

  // Das ganze Grundstück einfärben
  function plot(size, color, speckles) {
    flat();
    const h = size / 2 - 0.03;
    patch(-h, -h, h, h, color);
    if (speckles) speckle(40 * size * size, speckles, h - 0.03);
  }
  const meadow = (size) => plot(size, '#649140', ['#548035', '#76a249', '#8bad56']);
  const paved = (size, color = '#b4ae9f') => plot(size, color, ['#a29c8e', '#c0baab']);

  function water(u0, v0, u1, v1) {
    patch(u0 - 0.04, v0 - 0.04, u1 + 0.04, v1 + 0.04, '#cfc8b6');
    patch(u0, v0, u1, v1, '#3f7790');
    for (let k = 0; k < 10; k++) {
      const [x, y] = iso(between(u0 + 0.1, u1 - 0.1), between(v0 + 0.08, v1 - 0.08));
      line([x - 4, y], [x + 4, y], 'rgba(220,240,245,.35)', 0.7);
    }
  }

  // Weg als Linienzug in Kachel-Koordinaten
  function pathway(points, width = 0.1, color = '#cdbb92') {
    onGround();
    K.ctx.beginPath();
    K.ctx.moveTo(points[0][0], points[0][1]);
    for (let k = 1; k < points.length - 1; k++) {
      const [u, v] = points[k], [nu, nv] = points[k + 1];
      K.ctx.quadraticCurveTo(u, v, (u + nu) / 2, (v + nv) / 2);
    }
    const last = points[points.length - 1];
    K.ctx.lineTo(last[0], last[1]);
    K.ctx.strokeStyle = color;
    K.ctx.lineWidth = width;
    K.ctx.stroke();
    K.ctx.restore();
  }

  // Ovale Fläche, die flach auf dem Boden liegt
  function disc(u, v, ru, rv, color) {
    onGround();
    K.ctx.beginPath();
    K.ctx.ellipse(u, v, ru, rv, 0, 0, Math.PI * 2);
    K.ctx.fillStyle = color;
    K.ctx.fill();
    K.ctx.restore();
  }

  function ring(u, v, ru, rv, color, width) {
    onGround();
    K.ctx.beginPath();
    K.ctx.ellipse(u, v, ru, rv, 0, 0, Math.PI * 2);
    K.ctx.strokeStyle = color;
    K.ctx.lineWidth = width;
    K.ctx.stroke();
    K.ctx.restore();
  }

  function people(u0, v0, u1, v1, count) {
    for (let k = 0; k < count; k++) {
      const [x, y] = iso(between(u0, u1), between(v0, v1));
      K.ctx.fillStyle = pick(['#c4443a', '#2f5f9e', '#e0b23c', '#3d3d44', '#e8e4da', '#4f8a54']);
      K.ctx.fillRect(x - 0.7, y - 3.6, 1.5, 3);
      dot(x, y - 4.4, 0.9, '#d9ac86');
    }
  }

  function parasol(u, v, color) {
    const [x, y] = iso(u, v);
    line([x, y], [x, y - 6], '#5a5048', 0.7);
    ellipse(x, y - 6, 4.6, 2.4, color);
  }

  function flag(u, v, h, color) {
    line(iso(u, v), iso(u, v, h), '#c9cdd1', 0.7);
    const [x, y] = iso(u, v, h);
    poly([[x, y], [x + 8, y + 1.5], [x, y + 4.5]], color);
  }

  function flatRoof(u, v, w, d, z, color = FLAT_ROOF, rim = [214, 210, 200]) {
    box(u, v, w + 0.02, d + 0.02, 1.4, rim, { z, shadow: false, roof: color });
  }

  function hipRoof(u, v, w, d, z, rise, color) {
    const u0 = u - w / 2 - 0.02, u1 = u + w / 2 + 0.02, v0 = v - d / 2 - 0.02, v1 = v + d / 2 + 0.02;
    const top = iso(u, v, z + rise);
    K.castBox(u, v, w * 0.6, d * 0.6, rise * 0.7, z);
    poly([iso(u0, v0, z), iso(u1, v0, z), top], rgb(color, 0.9));
    poly([iso(u0, v0, z), iso(u0, v1, z), top], rgb(color, 1.2));
    poly([iso(u1, v0, z), iso(u1, v1, z), top], rgb(color, 0.7));
    poly([iso(u0, v1, z), iso(u1, v1, z), top], rgb(color, 1.05));
  }

  // Halbkugel auf der Höhe z
  function dome(u, v, r, z, color) {
    const [x, y] = iso(u, v, z);
    const g = K.ctx.createRadialGradient(x - r * 0.4, y - r * 0.7, 1, x, y - r * 0.2, r * 1.3);
    g.addColorStop(0, rgb(color, 1.5));
    g.addColorStop(0.55, rgb(color, 1));
    g.addColorStop(1, rgb(color, 0.6));
    K.ctx.beginPath();
    K.ctx.ellipse(x, y, r, r, 0, Math.PI, 0);
    K.ctx.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI);
    K.ctx.fillStyle = g;
    K.ctx.fill();
  }

  // Säulenreihe mit Giebeldreieck vor der linken Wand
  function portico(u, v, width, h, color, count = 6) {
    box(u, v, width + 0.06, 0.2, 2.4, color, { shadow: false });
    for (let k = 0; k < count; k++) {
      const cu = u - width / 2 + (width * k) / (count - 1);
      line(iso(cu, v + 0.07, 2), iso(cu, v + 0.07, h), rgb(color, 0.78), 2.6);
      line(iso(cu - 0.012, v + 0.07, 2), iso(cu - 0.012, v + 0.07, h), rgb(color, 1.18), 1.1);
    }
    box(u, v, width + 0.06, 0.2, 3, color, { z: h, shadow: false });
    poly([iso(u - width / 2 - 0.04, v + 0.1, h + 3), iso(u + width / 2 + 0.04, v + 0.1, h + 3), iso(u, v + 0.1, h + 14)],
      rgb(color, 1.06), rgb(color, 0.75), 1);
  }

  function steps(u, v, width) {
    for (let k = 0; k < 3; k++) box(u, v + k * 0.05, width - k * 0.04, 0.06, 2.4 - k * 0.8, [214, 208, 194], { shadow: false });
  }

  /* =================== Verkehr =================== */
  function busStop() {
    paved(1, '#a9a497');
    patch(-0.47, 0.1, 0.47, 0.47, '#5b5d61');
    line(iso(-0.45, 0.16), iso(0.45, 0.16), '#e5c134', 1.1);
    raised();
    tree(-0.3, -0.3, 0.8);
    bush(0.34, -0.3);
    // Wartehäuschen
    for (const u of [-0.2, 0.14]) line(iso(u, -0.06), iso(u, -0.06, 11), '#5b626b', 0.9);
    wallRect({ u: -0.03, v: -0.14, w: 0.34, d: 0.14 }, 'L', 0, 1, 1, 10, 'rgba(150,200,215,.65)');
    box(-0.03, -0.07, 0.4, 0.17, 1.6, [46, 106, 168], { z: 11 });
    box(-0.03, -0.09, 0.26, 0.05, 2.6, [126, 90, 58], { shadow: false });
    people(-0.15, -0.02, 0.1, 0.06, 3);
    box(0.06, 0.3, 0.4, 0.14, 9, [226, 178, 36], { z: 1.4 });
    const bus = { u: 0.06, v: 0.3, w: 0.4, d: 0.14 };
    for (let t = 0.06; t < 0.9; t += 0.16) wallRect(bus, 'L', t, t + 0.12, 5, 8.8, '#476478');
    for (const u of [-0.07, 0.18]) dot(...iso(u, 0.37, 1.4), 1.8, '#1d1e21');
    line(iso(0.32, -0.02), iso(0.32, -0.02, 14), '#5b626b', 0.8);
    dot(...iso(0.32, -0.02, 15), 3, '#e5c134');
    label(...iso(-0.03, -0.1, 19), 'BUS', hex('#2a5f99'));
  }

  function station(powered) {
    paved(2);
    flat();
    patch(-0.97, -0.88, 0.97, -0.4, '#8e8579');
    onGround();
    K.ctx.save();
    for (const v of [-0.68]) {
      K.ctx.save();
      K.ctx.translate(-0.5, v);
      track(3, false);
      K.ctx.restore();
      K.ctx.save();
      K.ctx.translate(0.5, v);
      track(3, false);
      K.ctx.restore();
    }
    K.ctx.restore();
    K.ctx.restore();
    raised();
    // Bahnsteig mit Dach
    box(0, -0.31, 1.84, 0.14, 3, [202, 196, 182], { shadow: false });
    for (let u = -0.8; u <= 0.81; u += 0.32) line(iso(u, -0.31, 3), iso(u, -0.31, 14), '#4f565e', 1);
    box(0, -0.31, 1.76, 0.18, 1.8, [94, 108, 122], { z: 14, shadow: false });
    // Empfangsgebäude
    const wall = hex('#c8885e');
    block(0, 0.14, 1.3, 0.46, 22, wall, { floors: 2, columns: 6, powered, wide: 0.46, tall: 0.74, frame: [244, 234, 212] });
    gable(0, 0.14, 1.3, 0.46, 22, 12, [76, 84, 96], wall, 'u');
    block(0, 0.2, 0.36, 0.42, 34, wall, { floors: 2, columns: 3, powered, wide: 0.55, tall: 0.5 });
    hipRoof(0, 0.2, 0.36, 0.42, 34, 15, [64, 108, 100]);
    const [x, y] = onWall({ u: 0, v: 0.2, w: 0.36, d: 0.42 }, 'L', 0.5, 29);
    dot(x, y, 4, '#f8f4e6');
    line([x, y], [x, y - 3], '#2c2a26', 0.8);
    line([x, y], [x + 2.2, y + 1], '#2c2a26', 0.8);
    label(...iso(0, 0.45, 15), 'BAHNHOF', hex('#37495e'));
    parkingBays(0.3, 0.62, 0.95, 0.88, 4);
    for (let u = 0.38; u < 0.9; u += 0.163) if (K.random() < 0.7) car(u, 0.75, false);
    for (const u of [-0.82, -0.56, -0.3]) tree(u, 0.72, 0.85);
    people(-0.8, -0.34, 0.8, -0.28, 14);
    people(-0.15, 0.55, 0.15, 0.9, 7);
  }

  function harbor(powered) {
    paved(2, '#9a968c');
    flat();
    water(-0.2, 0.2, 0.92, 0.9);
    line(iso(-0.24, 0.16), iso(0.96, 0.16), '#e0b52e', 1.6);
    raised();
    block(-0.54, -0.54, 0.76, 0.5, 18, [168, 150, 128], { floors: 1, columns: 8, powered, wide: 0.5, tall: 0.5 });
    gable(-0.54, -0.54, 0.76, 0.5, 18, 8, [92, 100, 108], [168, 150, 128], 'u');
    const colors = [[164, 68, 47], [47, 99, 130], [189, 138, 34], [85, 122, 74], [125, 127, 132]];
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const high = 1 + Math.floor(between(0, 3));
        for (let level = 0; level < high; level++) {
          box(0.2 + col * 0.27, -0.76 + row * 0.2, 0.22, 0.12, 6, pick(colors), { z: level * 6 });
        }
      }
    }
    // Verladekran an der Kaimauer
    for (const u of [-0.06, 0.36]) {
      line(iso(u, 0.02), iso(u, 0.02, 46), '#c8402c', 2.4);
      line(iso(u, 0.18), iso(u, 0.18, 46), '#c8402c', 2.4);
    }
    box(0.15, 0.1, 0.5, 0.2, 5, [200, 64, 44], { z: 46 });
    line(iso(0.15, -0.1, 52), iso(0.15, 0.62, 52), '#d4503a', 2.4);
    line(iso(0.15, 0.46, 52), iso(0.15, 0.46, 24), '#4a4e55', 0.6);
    // Frachter
    box(0.36, 0.56, 0.86, 0.26, 9, [52, 58, 70], { z: 0.5 });
    box(0.36, 0.56, 0.86, 0.26, 2.4, [168, 56, 44], { z: 0.5, shadow: false });
    for (const u of [0.14, 0.38]) for (let level = 0; level < 2; level++) box(u, 0.56, 0.2, 0.2, 5, pick(colors), { z: 9.5 + level * 5, shadow: false });
    box(0.68, 0.56, 0.14, 0.2, 14, [232, 230, 222], { z: 9.5 });
    chimney(0.7, 0.54, 30, { color: [190, 60, 44], radius: 0.035, smoke: powered ? 'grey' : null, puff: 0.7 });
    box(-0.66, 0.46, 0.3, 0.2, 12, [214, 208, 194]);
    flatRoof(-0.66, 0.46, 0.29, 0.19, 12);
    car(-0.5, 0.02, true, [226, 180, 40]);
    people(-0.8, -0.1, 0.0, 0.1, 6);
    label(...iso(-0.54, -0.28, 28), 'HAFEN', hex('#1f4d6b'));
  }

  function airport(powered) {
    plot(4, '#7a9a52', ['#6a8a45', '#8aaa5e']);
    flat();
    // Startbahn mit Markierungen
    patch(-1.95, 0.72, 1.95, 1.68, '#4c4f55');
    for (let u = -1.7; u < 1.7; u += 0.3) patch(u, 1.185, u + 0.17, 1.215, '#e9e6d6');
    for (const u of [-1.9, 1.62]) for (let v = 0.82; v < 1.6; v += 0.13) patch(u, v, u + 0.26, v + 0.06, '#e9e6d6');
    patch(-1.95, 0.76, 1.95, 0.78, '#e9e6d6');
    patch(-1.95, 1.62, 1.95, 1.64, '#e9e6d6');
    patch(-1.5, -0.24, 1.8, 0.52, '#8f9197');          // Vorfeld
    patch(-1.4, 0.5, -1.1, 0.74, '#5d6066');
    patch(1.2, 0.5, 1.5, 0.74, '#5d6066');
    line(iso(-1.25, 0.2), iso(1.6, 0.2), '#e0b52e', 1);
    for (let u = -1.9; u < 1.95; u += 0.22) {
      dot(...iso(u, 0.68), 0.9, powered ? '#ffe9a0' : '#6a6a6a');
      dot(...iso(u, 1.72), 0.9, powered ? '#ffe9a0' : '#6a6a6a');
    }
    parkingBays(-1.9, -1.9, -0.9, -1.4, 6);
    raised();
    for (let u = -1.8; u < -0.95; u += 0.17) if (K.random() < 0.75) car(u, -1.65, false);
    // Terminal mit geschwungenem Dach
    curtain(0.35, -0.9, 2.1, 0.66, 24, [112, 166, 192], 0, powered);
    box(0.35, -0.9, 2.2, 0.76, 3.4, [236, 236, 232], { z: 24, roof: [206, 210, 212] });
    for (let u = -0.5; u < 1.3; u += 0.44) box(u, -0.92, 0.3, 0.5, 3, [220, 224, 226], { z: 27.4, shadow: false });
    for (const u of [-0.25, 0.55]) {
      box(u, -0.4, 0.12, 0.44, 5, [196, 200, 204], { z: 7 });
      line(iso(u, -0.2), iso(u, -0.2, 7), '#6f747a', 1.2);
    }
    // Tower
    box(-1.28, -0.74, 0.2, 0.2, 64, [214, 210, 200]);
    curtain(-1.28, -0.74, 0.34, 0.34, 10, [86, 150, 176], 64, powered);
    box(-1.28, -0.74, 0.4, 0.4, 3, [232, 232, 228], { z: 74 });
    line(iso(-1.28, -0.74, 77), iso(-1.28, -0.74, 92), '#5b626b', 0.9);
    dot(...iso(-1.28, -0.74, 92), 1.3, '#d8483a');
    // Hangar
    block(1.5, -1.55, 0.66, 0.6, 20, [168, 176, 182], null);
    wallRect({ u: 1.5, v: -1.55, w: 0.66, d: 0.6 }, 'L', 0.08, 0.92, 0, 16, '#4d535b');
    gable(1.5, -1.55, 0.66, 0.6, 20, 10, [120, 130, 140], [168, 176, 182], 'u');
    parkedPlane(-0.6, 0.12, [40, 92, 160]);
    parkedPlane(0.9, 0.14, [180, 52, 44]);
    for (const [u, v] of [[-0.1, 0.34], [0.34, -0.1], [1.45, 0.34]]) box(u, v, 0.14, 0.08, 3, [226, 184, 36], { shadow: false });
    for (const [u, v] of [[-1.8, -0.2], [-1.8, 0.2], [-1.78, -1.0], [1.8, -0.6]]) tree(u, v, 0.9);
    label(...iso(0.35, -0.52, 39), 'FLUGHAFEN', hex('#2a4d72'));
  }

  function parkedPlane(u, v, color) {
    K.castBox(u, v, 0.7, 0.1, 5, 3);
    // Tragflächen, Rumpf, Leitwerk
    poly([iso(u - 0.02, v, 6), iso(u - 0.2, v - 0.42, 6), iso(u - 0.1, v - 0.42, 6), iso(u + 0.14, v, 6)], '#d4d8dd');
    line(iso(u - 0.34, v, 8), iso(u + 0.34, v, 8), '#9aa1a9', 6.4);
    line(iso(u - 0.34, v, 9), iso(u + 0.34, v, 9), '#f2f3f5', 5);
    line(iso(u - 0.26, v, 8.4), iso(u + 0.22, v, 8.4), rgb(color), 1.2);
    poly([iso(u - 0.34, v, 10), iso(u - 0.4, v, 22), iso(u - 0.3, v, 22), iso(u - 0.2, v, 10)], rgb(color));
    poly([iso(u - 0.02, v, 6), iso(u - 0.2, v + 0.42, 6), iso(u - 0.1, v + 0.42, 6), iso(u + 0.14, v, 6)], '#eef0f2');
  }

  /* =================== Strom =================== */
  function solarPark() {
    plot(2, '#8a8f62', ['#7a7f55', '#9ca072']);
    raised();
    for (let v = -0.76; v < 0.8; v += 0.31) {
      for (let u = -0.62; u < 0.7; u += 0.62) {
        const u0 = u - 0.26, u1 = u + 0.26;
        line(iso(u0 + 0.05, v), iso(u0 + 0.05, v, 6), '#6d7379', 0.9);
        line(iso(u1 - 0.05, v), iso(u1 - 0.05, v, 6), '#6d7379', 0.9);
        K.castBox(u, v, 0.52, 0.14, 7);
        poly([iso(u0, v - 0.09, 10), iso(u1, v - 0.09, 10), iso(u1, v + 0.11, 3), iso(u0, v + 0.11, 3)], '#27456f', '#c6d6e6', 0.6);
        for (let t = 0.2; t < 1; t += 0.2) {
          line(iso(u0 + 0.52 * t, v - 0.09, 10), iso(u0 + 0.52 * t, v + 0.11, 3), 'rgba(190,215,240,.6)', 0.4);
        }
        line(iso(u0, v + 0.01, 6.5), iso(u1, v + 0.01, 6.5), 'rgba(190,215,240,.6)', 0.4);
      }
    }
    box(0.8, 0.8, 0.2, 0.2, 9, [212, 214, 208]);
  }

  function gasPlant(powered) {
    paved(2, '#99958b');
    raised();
    for (const u of [-0.55, -0.15]) {
      chimney(u, -0.66, 74, { color: [196, 196, 190], radius: 0.085, striped: true, smoke: powered ? 'steam' : null, puff: 1.7 });
    }
    block(-0.3, -0.2, 1.0, 0.5, 30, [178, 184, 188], { from: 8, floors: 2, columns: 9, powered, wide: 0.4, tall: 0.75 });
    flatRoof(-0.3, -0.2, 0.98, 0.48, 30, [120, 128, 136]);
    for (const u of [-0.58, -0.3, -0.02]) box(u, -0.22, 0.18, 0.32, 5, [150, 160, 168], { z: 31.4 });
    for (const [u, v] of [[0.55, -0.55], [0.55, 0.02]]) {
      cylinder(u, v, 0.23, 20, [218, 216, 206]);
      dome(u, v, 14, 20, [200, 200, 192]);
    }
    for (const [a, b, z] of [[[-0.1, 0.12], [0.4, 0.14], 12], [[-0.1, 0.22], [0.5, 0.34], 8], [[0.55, -0.34], [0.55, -0.2], 14]]) {
      line(iso(a[0], a[1], z), iso(b[0], b[1], z), '#c9a73c', 2.2);
    }
    // Schaltanlage
    for (let u = -0.75; u < 0.2; u += 0.24) {
      line(iso(u, 0.6), iso(u, 0.6, 18), '#5f666d', 1);
      line(iso(u - 0.06, 0.6, 18), iso(u + 0.06, 0.6, 18), '#5f666d', 1);
      box(u, 0.74, 0.12, 0.1, 6, [112, 124, 132]);
    }
    line(iso(-0.75, 0.6, 18), iso(0.2, 0.6, 18), 'rgba(40,40,44,.6)', 0.6);
    truck(0.55, 0.7);
  }

  function truck(u, v) {
    box(u - 0.02, v, 0.22, 0.09, 5.4, [226, 224, 216], { z: 1.2, shadow: false });
    box(u + 0.12, v, 0.07, 0.09, 4.6, [196, 62, 44], { z: 1, shadow: false });
  }

  /* =================== Dienste =================== */
  function hospital(powered) {
    paved(2, '#c2bdb0');
    flat();
    patch(-0.95, 0.5, 0.2, 0.95, '#6f9847');
    parkingBays(0.26, 0.58, 0.95, 0.92, 4);
    pathway([[-0.1, 0.95], [-0.1, 0.4]], 0.16, '#d8d2c2');
    raised();
    const white = [240, 238, 232];
    const glazing = { floors: 5, columns: 6, powered, wide: 0.7, tall: 0.55 };
    block(0, -0.58, 1.8, 0.4, 42, white, { ...glazing, columns: 8 });
    flatRoof(0, -0.58, 1.78, 0.38, 42);
    block(-0.64, 0.0, 0.46, 0.7, 34, white, { ...glazing, floors: 4 });
    flatRoof(-0.64, 0.0, 0.44, 0.68, 34);
    block(-0.06, -0.1, 0.62, 0.5, 28, [214, 226, 230], { ...glazing, floors: 3 });
    flatRoof(-0.06, -0.1, 0.6, 0.48, 28);
    // Hubschrauber-Landeplatz auf dem Dach
    const [hx, hy] = iso(-0.06, -0.1, 29.8);
    ellipse(hx, hy, 17, 8.5, '#585c63');
    ellipse(hx, hy, 14, 7, '#d8b034');
    ellipse(hx, hy, 11.5, 5.7, '#585c63');
    line([hx - 5, hy - 3], [hx - 5, hy + 3], '#ffffff', 1.6);
    line([hx + 5, hy - 3], [hx + 5, hy + 3], '#ffffff', 1.6);
    line([hx - 5, hy], [hx + 5, hy], '#ffffff', 1.6);
    // rotes Kreuz
    const wing = { u: -0.64, v: 0.0, w: 0.46, d: 0.7 };
    wallRect(wing, 'L', 0.38, 0.62, 22, 33, '#ffffff');
    wallRect(wing, 'L', 0.46, 0.54, 23.5, 31.5, '#d02b24');
    wallRect(wing, 'L', 0.41, 0.59, 26, 29, '#d02b24');
    box(0.46, 0.02, 0.4, 0.34, 11, white);
    box(0.46, 0.24, 0.44, 0.12, 1.6, [200, 44, 36], { z: 9 });
    label(...iso(0.5, 0.2, 21), 'KLINIK', hex('#b22a24'));
    box(0.34, 0.44, 0.24, 0.1, 7, [244, 244, 240], { z: 1 });
    wallRect({ u: 0.34, v: 0.44, w: 0.24, d: 0.1 }, 'L', 0.05, 0.95, 3, 4.6, '#d02b24');
    for (let u = 0.34; u < 0.9; u += 0.17) if (K.random() < 0.8) car(u, 0.76, false);
    for (const u of [-0.78, -0.52, -0.28]) tree(u, 0.74, 0.85);
    tree(0.82, -0.1, 0.9);
    people(-0.2, 0.4, 0.1, 0.9, 5);
  }

  function university(powered) {
    meadow(3);
    pathway([[0, 1.45], [0, 0.3]], 0.26, '#d5cbae');
    pathway([[-1.45, 0.78], [0, 0.75], [1.45, 0.78]], 0.16, '#d5cbae');
    pathway([[-1.1, 1.4], [0, 0.78], [1.1, 1.4]], 0.1, '#d5cbae');
    disc(0, 0.78, 0.28, 0.28, '#d5cbae');
    disc(0, 0.78, 0.17, 0.17, '#4f90a6');
    raised();
    const stone = [224, 212, 184], roof = [122, 88, 70];
    const glazing = { floors: 3, columns: 5, powered, wide: 0.42, tall: 0.72, frame: [248, 242, 226] };
    block(0, -0.85, 2.5, 0.5, 30, stone, glazing);
    gable(0, -0.85, 2.5, 0.5, 30, 12, roof, stone, 'u');
    block(0, -0.62, 0.9, 0.66, 38, stone, glazing);
    flatRoof(0, -0.62, 0.9, 0.66, 38, [170, 160, 140], stone);
    cylinder(0, -0.68, 0.26, 16, stone, { z: 39 });
    dome(0, -0.68, 21, 55, [96, 150, 132]);
    cylinder(0, -0.68, 0.05, 8, stone, { z: 74, shadow: false });
    dome(0, -0.68, 4, 82, [200, 170, 70]);
    steps(0, -0.17, 0.78);
    portico(0, -0.24, 0.66, 28, stone, 6);
    for (const side of [-1, 1]) {
      block(side * 1.06, -0.06, 0.42, 1.0, 24, stone, glazing);
      gable(side * 1.06, -0.06, 0.42, 1.0, 24, 10, roof, stone, 'v');
    }
    for (const [u, v] of [[-0.55, 0.3], [0.55, 0.3], [-0.55, 1.2], [0.55, 1.2], [-1.25, 0.95], [1.25, 0.95], [-1.25, 1.3], [1.25, 0.62]]) {
      tree(u, v, between(0.85, 1.1));
    }
    hedge(-0.42, 0.5, -0.2, 0.5, 4);
    hedge(0.2, 0.5, 0.42, 0.5, 4);
    people(-0.3, 0.2, 0.3, 1.35, 14);
    people(-0.9, 0.55, 0.9, 0.9, 8);
  }

  /* =================== Freizeit =================== */
  function playground() {
    meadow(1);
    patch(-0.36, -0.2, 0.34, 0.38, '#d9c188');
    speckle(50, ['#c7ae74', '#ead49e'], 0.28);
    raised();
    hedge(-0.45, -0.45, 0.45, -0.45, 12);
    tree(-0.3, -0.32, 0.9);
    tree(0.34, -0.28, 0.7);
    // Rutsche
    box(-0.2, -0.04, 0.1, 0.1, 9, [60, 112, 168]);
    line(iso(-0.14, -0.04, 9), iso(0.06, -0.04, 1), '#e24b36', 3);
    for (let z = 2; z < 9; z += 2) line(iso(-0.27, -0.06, z), iso(-0.27, -0.01, z), '#c9cdd1', 0.8);
    // Schaukel
    for (const u of [-0.12, 0.24]) {
      line(iso(u, 0.18), iso(u, 0.23, 13), '#2f6b46', 1.1);
      line(iso(u, 0.28), iso(u, 0.23, 13), '#2f6b46', 1.1);
    }
    line(iso(-0.12, 0.23, 13), iso(0.24, 0.23, 13), '#2f6b46', 1.3);
    for (const u of [-0.02, 0.12]) {
      line(iso(u, 0.23, 13), iso(u, 0.23, 4), '#4a4e55', 0.5);
      box(u, 0.23, 0.06, 0.03, 1.2, [226, 160, 36], { z: 3, shadow: false });
    }
    dome(0.22, -0.04, 7, 0, [226, 160, 40]);
    people(-0.3, 0.0, 0.3, 0.38, 6);
    box(0.38, 0.28, 0.04, 0.14, 2.4, [128, 90, 56]);
    hedge(-0.45, 0.46, 0.45, 0.46, 12);
  }

  function sportsField() {
    meadow(2);
    disc(0, -0.08, 0.92, 0.74, '#b6593f');
    ring(0, -0.08, 0.86, 0.68, 'rgba(255,255,255,.7)', 0.014);
    ring(0, -0.08, 0.79, 0.61, 'rgba(255,255,255,.7)', 0.014);
    flat();
    for (let k = 0; k < 8; k++) patch(-0.56 + k * 0.14, -0.5, -0.42 + k * 0.14, 0.34, k % 2 ? '#4f9a3c' : '#5aa845');
    const white = 'rgba(255,255,255,.85)';
    poly([iso(-0.54, -0.47), iso(0.54, -0.47), iso(0.54, 0.31), iso(-0.54, 0.31)], null, white, 0.8);
    line(iso(0, -0.47), iso(0, 0.31), white, 0.8);
    ring(0, -0.08, 0.13, 0.13, white, 0.016);
    for (const side of [-1, 1]) {
      poly([iso(side * 0.54, -0.27), iso(side * 0.36, -0.27), iso(side * 0.36, 0.11), iso(side * 0.54, 0.11)], null, white, 0.7);
    }
    raised();
    for (const side of [-1, 1]) {
      const u = side * 0.56;
      line(iso(u, -0.16), iso(u, -0.16, 7), '#ffffff', 1);
      line(iso(u, 0.0), iso(u, 0.0, 7), '#ffffff', 1);
      line(iso(u, -0.16, 7), iso(u, 0.0, 7), '#ffffff', 1);
    }
    people(-0.45, -0.4, 0.45, 0.25, 14);
    // Tribüne und Vereinsheim
    for (let k = 0; k < 3; k++) box(-0.1, 0.72 + k * 0.07, 1.1, 0.08, 7 - k * 2.2, [196, 190, 176], { shadow: k === 0 });
    people(-0.6, 0.72, 0.4, 0.74, 10);
    box(0.7, 0.74, 0.34, 0.26, 11, [214, 190, 150]);
    gable(0.7, 0.74, 0.34, 0.26, 11, 7, [150, 66, 50], [214, 190, 150], 'u');
    for (const [u, v] of [[-0.86, -0.8], [0.86, -0.8], [-0.86, 0.74]]) tree(u, v, 0.95);
  }

  function lido() {
    paved(2, '#d6cdb4');
    flat();
    patch(-0.97, 0.42, 0.97, 0.97, '#6f9d46');
    const rim = '#f2eee2';
    patch(-0.84, -0.56, 0.3, 0.22, rim);
    patch(-0.8, -0.52, 0.26, 0.18, '#37a6cc');
    for (let v = -0.38; v < 0.15; v += 0.14) line(iso(-0.76, v), iso(0.22, v), 'rgba(255,255,255,.65)', 0.7);
    disc(0.6, 0.02, 0.27, 0.27, rim);
    disc(0.6, 0.02, 0.23, 0.23, '#62c4da');
    raised();
    block(-0.3, -0.8, 1.2, 0.24, 13, [236, 226, 200], { floors: 1, columns: 10, powered: true, wide: 0.5, tall: 0.5 });
    flatRoof(-0.3, -0.8, 1.18, 0.22, 13, [70, 138, 160]);
    // Sprungturm
    box(-0.9, -0.2, 0.08, 0.1, 22, [208, 210, 212]);
    box(-0.8, -0.2, 0.28, 0.1, 1.6, [224, 226, 228], { z: 20, shadow: false });
    // Wasserrutsche
    box(0.72, -0.6, 0.18, 0.18, 26, [214, 210, 200]);
    const start = iso(0.64, -0.55, 25);
    K.ctx.beginPath();
    K.ctx.moveTo(start[0], start[1]);
    const a = iso(0.3, -0.7, 22), b = iso(0.98, -0.2, 14), end = iso(0.58, -0.04, 3);
    K.ctx.bezierCurveTo(a[0], a[1], b[0], b[1], end[0], end[1]);
    K.ctx.strokeStyle = '#e8622c';
    K.ctx.lineWidth = 4.4;
    K.ctx.stroke();
    K.ctx.strokeStyle = '#ffa45e';
    K.ctx.lineWidth = 1.6;
    K.ctx.stroke();
    people(-0.75, -0.5, 0.2, 0.14, 12);
    people(-0.9, 0.25, 0.9, 0.9, 22);
    for (let k = 0; k < 11; k++) parasol(between(-0.85, 0.85), 0.52 + (k % 3) * 0.16, pick(['#e0524a', '#f0c040', '#4a86c8', '#efe9da']));
    for (const [u, v] of [[0.86, -0.86], [-0.9, 0.9], [0.9, 0.9]]) tree(u, v, 0.85);
  }

  function cityPark() {
    meadow(3);
    disc(0.25, -0.2, 0.74, 0.5, '#b9a97f');
    disc(0.25, -0.2, 0.68, 0.45, '#46798c');
    disc(0.05, -0.28, 0.34, 0.18, 'rgba(150,200,205,.35)');
    disc(0.52, -0.12, 0.12, 0.1, '#6a9742');
    pathway([[-1.45, 0.45], [-0.5, 0.4], [-0.55, -0.6], [0.4, -0.95], [1.1, -0.5], [1.0, 0.35], [0.2, 0.5], [-0.1, 1.45]], 0.13);
    pathway([[-1.2, -1.45], [-0.55, -0.6]], 0.1);
    pathway([[1.45, 0.9], [0.7, 0.8], [0.2, 0.5]], 0.1);
    for (const [u, v] of [[-0.95, 0.9], [0.62, 1.15]]) {
      disc(u, v, 0.25, 0.2, '#7d5f3d');
      for (let k = 0; k < 46; k++) {
        const [x, y] = iso(u + between(-0.2, 0.2), v + between(-0.15, 0.15));
        dot(x, y, 0.9, pick(['#d9605f', '#ead560', '#e6e2f0', '#c670b8', '#f09040']));
      }
    }
    raised();
    const spots = [
      [-1.25, -1.15], [-0.9, -1.25], [-0.5, -1.2], [0.05, -1.25], [0.9, -1.2], [1.25, -1.0], [1.28, -0.2], [1.22, 0.2],
      [-1.25, -0.6], [-1.2, -0.15], [-0.9, -0.35], [-1.25, 0.15], [-0.85, 0.05], [-0.95, -0.85],
      [-1.2, 1.25], [-0.55, 1.15], [-0.4, 0.8], [1.25, 1.25], [1.2, 0.6], [0.95, 1.0], [0.25, 1.2], [-1.3, 0.7]
    ];
    for (const [u, v] of spots.sort((a, b) => a[0] + a[1] - b[0] - b[1])) {
      tree(u + between(-0.07, 0.07), v + between(-0.07, 0.07), between(0.85, 1.25));
    }
    // Pavillon
    for (const [du, dv] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) {
      line(iso(-0.28 + du, 0.82 + dv), iso(-0.28 + du, 0.82 + dv, 13), '#eee8da', 1.4);
    }
    hipRoof(-0.28, 0.82, 0.38, 0.38, 13, 11, [150, 70, 54]);
    // Ruderboote
    for (const [u, v] of [[0.0, -0.1], [0.5, -0.38]]) box(u, v, 0.14, 0.06, 2, [170, 108, 62], { shadow: false });
    people(-0.6, 0.35, 0.9, 0.62, 10);
    people(-1.2, 0.3, -0.5, 0.55, 5);
  }

  function sailboat(u, v) {
    box(u, v, 0.24, 0.09, 3, [236, 236, 230], { z: 0.5, shadow: false });
    line(iso(u, v, 3), iso(u, v, 24), '#8a8d92', 0.7);
    const sail = pick(['#f6f4ea', '#f6f4ea', '#e8665a', '#f2c64c']);
    poly([iso(u, v, 23), iso(u - 0.11, v, 6), iso(u, v, 6)], sail);
    poly([iso(u + 0.012, v, 20), iso(u + 0.09, v, 6), iso(u + 0.012, v, 6)], '#e4e0d2');
  }

  function marina() {
    paved(2, '#c2b79c');
    flat();
    water(-0.9, -0.2, 0.92, 0.9);
    raised();
    box(-0.42, -0.58, 0.8, 0.42, 16, [238, 236, 228]);
    windows({ u: -0.42, v: -0.58, w: 0.8, d: 0.42 }, { floors: 2, columns: 6, powered: true, wide: 0.72, tall: 0.62 });
    gable(-0.42, -0.58, 0.8, 0.42, 16, 9, [52, 88, 128], [238, 236, 228], 'u');
    for (const [u, v] of [[0.3, -0.55], [0.52, -0.42], [0.72, -0.62], [0.34, -0.34]]) parasol(u, v, pick(['#3f6ea8', '#efe9da']));
    people(0.2, -0.65, 0.8, -0.3, 9);
    // Stege mit Booten
    for (const u of [-0.55, 0.02, 0.59]) {
      box(u, 0.34, 0.1, 1.0, 2, [152, 112, 74], { shadow: false });
      for (let v = -0.02; v < 0.8; v += 0.27) {
        for (const du of [-0.2, 0.2]) if (K.random() < 0.62) sailboat(u + du, v);
      }
    }
    flag(-0.9, -0.82, 28, '#c8402c');
    tree(0.86, -0.86, 0.9);
    tree(-0.9, -0.3, 0.7);
  }

  function zoo() {
    meadow(3);
    pathway([[0, 1.45], [0, 0.5], [-0.15, 0.0], [0, -0.7], [0, -1.45]], 0.2, '#d8c9a0');
    pathway([[-1.45, 0.05], [-0.15, 0.0], [1.45, 0.05]], 0.18, '#d8c9a0');
    flat();
    patch(-1.4, -1.4, -0.22, -0.18, '#c9a867');      // Savanne
    patch(0.22, -1.4, 1.4, -0.18, '#6f8f45');
    patch(-1.4, 0.26, -0.3, 1.28, '#8a8478');        // Felsen
    disc(0.82, -0.62, 0.38, 0.3, '#46798c');
    disc(0.8, 0.75, 0.52, 0.42, '#5c8a3e');
    disc(0.96, 0.86, 0.24, 0.18, '#4f8aa0');
    raised();
    const fence = (u0, v0, u1, v1) => {
      for (let k = 0; k <= 10; k++) {
        const u = u0 + ((u1 - u0) * k) / 10, v = v0 + ((v1 - v0) * k) / 10;
        line(iso(u, v), iso(u, v, 5), '#6a4c32', 0.8);
      }
      line(iso(u0, v0, 4.6), iso(u1, v1, 4.6), '#7d5a3c', 0.8);
    };
    fence(-1.4, -1.4, -0.22, -1.4);
    fence(-1.4, -1.4, -1.4, -0.18);
    const giraffe = (u, v) => {
      const [x, y] = iso(u, v);
      for (const dx of [-4, -1.6, 2, 4.4]) line([x + dx, y], [x + dx * 0.8, y - 7], '#c98f2c', 1.1);
      ellipse(x, y - 9, 6, 3.4, '#e0a838');
      line([x + 4, y - 10], [x + 9, y - 23], '#e0a838', 2.4);
      ellipse(x + 10.5, y - 23.6, 3, 1.7, '#e0a838');
      for (let k = 0; k < 8; k++) dot(x + between(-4.5, 4.5), y - 9 + between(-2, 2), 0.8, '#7a4a1c');
    };
    const elephant = (u, v, s) => {
      const [x, y] = iso(u, v);
      for (const dx of [-6, -2.5, 2.5, 6]) line([x + dx * s, y], [x + dx * s, y - 6 * s], '#7d8088', 3.2 * s);
      ellipse(x, y - 9 * s, 9 * s, 6 * s, '#91949c');
      dot(x + 8 * s, y - 12 * s, 4.4 * s, '#9da0a8');
      ellipse(x + 6.4 * s, y - 12 * s, 2.6 * s, 4 * s, '#83868e');
      line([x + 11 * s, y - 11 * s], [x + 13 * s, y - 2 * s], '#9da0a8', 2 * s);
    };
    tree(-1.2, -1.15, 1.2);
    giraffe(-0.82, -0.95);
    giraffe(-0.62, -0.5);
    tree(-1.18, -0.42, 0.9);
    elephant(0.6, -1.12, 1);
    elephant(1.1, -1.08, 0.65);
    for (let k = 0; k < 9; k++) {
      const [x, y] = iso(between(0.62, 1.05), between(-0.78, -0.48));
      line([x, y], [x, y - 4], '#e8769a', 0.7);
      ellipse(x, y - 5, 2.2, 1.5, '#f48fb0');
    }
    // Felsenanlage
    for (const [u, v, r] of [[-1.0, 0.55, 15], [-0.7, 0.8, 11], [-1.08, 0.95, 9]]) {
      const [x, y] = iso(u, v);
      poly([[x - r, y], [x - r * 0.35, y - r * 1.15], [x + r * 0.15, y - r * 0.7], [x, y + r * 0.3]], '#a8a094');
      poly([[x, y + r * 0.3], [x + r * 0.15, y - r * 0.7], [x + r * 0.5, y - r * 0.9], [x + r, y]], '#7a7369');
    }
    people(-0.8, 0.5, -0.5, 1.1, 4);
    tree(0.45, 0.55, 1.1);
    tree(1.22, 0.5, 0.95);
    tree(0.5, 1.15, 0.85);
    // Eingangstor
    for (const u of [-0.32, 0.32]) box(u, 1.3, 0.16, 0.14, 20, [190, 150, 100]);
    box(0, 1.3, 0.8, 0.12, 6, [128, 86, 52], { z: 18 });
    label(...iso(0, 1.36, 21), 'ZOO', hex('#2f6b3a'));
    people(-0.15, 0.2, 0.15, 1.2, 12);
    people(-1.2, -0.06, 1.2, 0.14, 10);
    box(0.5, 0.4, 0.24, 0.18, 8, [214, 180, 130]);
    hipRoof(0.5, 0.4, 0.24, 0.18, 8, 6, [160, 78, 52]);
  }

  /* =================== Unterhaltung =================== */
  function marketSquare(powered) {
    paved(2, '#bcae92');
    flat();
    for (let t = -0.95; t < 0.95; t += 0.16) {
      line(iso(t, -0.96), iso(t, 0.96), 'rgba(110,94,72,.25)', 0.5);
      line(iso(-0.96, t), iso(0.96, t), 'rgba(110,94,72,.25)', 0.5);
    }
    disc(0, 0, 0.3, 0.3, '#d8d0be');
    disc(0, 0, 0.23, 0.23, '#5b9bb0');
    raised();
    const awnings = [[196, 68, 52], [48, 116, 152], [214, 150, 40], [62, 122, 82], [116, 76, 132], [232, 226, 208]];
    const stalls = [[-0.66, -0.66], [-0.2, -0.7], [0.3, -0.68], [0.72, -0.62], [-0.7, -0.18], [0.7, -0.14], [-0.68, 0.32], [0.68, 0.34], [-0.62, 0.74], [-0.16, 0.7], [0.32, 0.72], [0.76, 0.74]];
    stalls.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    stalls.forEach(([u, v], index) => {
      if (index === 6) {
        cylinder(0, 0, 0.05, 15, [200, 192, 176]);
        dome(0, 0, 3.4, 15, [196, 166, 72]);
        for (let k = -3; k <= 3; k++) line([0, -13], [k * 3.4, -3 + Math.abs(k) * 0.8], 'rgba(215,240,250,.8)', 0.8);
      }
      const color = pick(awnings);
      box(u, v, 0.24, 0.17, 4, [146, 112, 76]);
      for (let k = 0; k < 8; k++) dot(...iso(u - 0.09 + k * 0.026, v + 0.09, 4.4), 1.2, pick(['#d3462f', '#e8b324', '#5c9a3a', '#e98a2c']));
      for (const du of [-0.12, 0.12]) line(iso(u + du, v + 0.07), iso(u + du, v + 0.07, 11), '#6a5440', 0.7);
      gable(u, v, 0.3, 0.22, 11, 5, color, color, 'u');
    });
    people(-0.8, -0.5, 0.8, 0.55, powered ? 34 : 12);
    for (const [u, v] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) tree(u, v, 0.8);
  }

  function cinema(powered) {
    paved(1, '#a8a396');
    raised();
    const wall = [86, 62, 108];
    box(0, -0.14, 0.78, 0.5, 28, wall);
    const b = { u: 0, v: -0.14, w: 0.78, d: 0.5 };
    flatRoof(0, -0.14, 0.76, 0.48, 28, [64, 58, 76], wall);
    wallRect(b, 'L', 0.14, 0.86, 0, 9, powered ? '#f4d78c' : '#3b3f4a');
    for (const t of [0.38, 0.62]) wallRect(b, 'L', t - 0.01, t + 0.01, 0, 9, '#41324a');
    for (let k = 0; k < 3; k++) {
      wallRect(b, 'L', 0.12 + k * 0.28, 0.32 + k * 0.28, 15, 25, '#efe6d0');
      wallRect(b, 'L', 0.135 + k * 0.28, 0.305 + k * 0.28, 16, 24, pick(['#b23a3a', '#2f6a98', '#d08c2c', '#3f7f5e']));
    }
    box(0, 0.15, 0.64, 0.16, 3.4, [210, 44, 60], { z: 10.4 });
    for (let t = 0.05; t < 1; t += 0.09) dot(...onWall({ u: 0, v: 0.15, w: 0.64, d: 0.16 }, 'L', t, 12), 0.9, powered ? '#fff3a8' : '#8a8a8a');
    box(0, -0.2, 0.4, 0.14, 8, [52, 40, 66], { z: 29.4 });
    label(...iso(0, -0.13, 40), 'KINO', hex('#b81f4c'));
    people(-0.3, 0.28, 0.3, 0.44, 8);
    bush(-0.42, 0.34);
    bush(0.42, 0.34);
  }

  function theater(powered) {
    paved(2, '#c6bda8');
    flat();
    patch(-0.28, 0.34, 0.28, 0.96, '#a23a38');
    patch(-0.96, 0.52, -0.42, 0.96, '#6c9645');
    patch(0.42, 0.52, 0.96, 0.96, '#6c9645');
    raised();
    const stone = [232, 218, 188], copper = [92, 148, 128];
    box(0, -0.62, 0.9, 0.5, 52, stone);
    windows({ u: 0, v: -0.62, w: 0.9, d: 0.5 }, { from: 34, to: 48, floors: 1, columns: 6, powered, wide: 0.36, tall: 0.8 });
    gable(0, -0.62, 0.9, 0.5, 52, 15, copper, stone, 'v');
    block(0, -0.14, 1.56, 0.66, 30, stone, { floors: 3, columns: 6, powered, wide: 0.42, tall: 0.68, frame: [250, 244, 228] });
    flatRoof(0, -0.14, 1.54, 0.64, 30, [188, 176, 150], stone);
    dome(0, -0.12, 25, 31, copper);
    cylinder(0, -0.12, 0.04, 7, [206, 176, 76], { z: 54, shadow: false });
    steps(0, 0.38, 1.0);
    portico(0, 0.3, 0.88, 26, stone, 6);
    const front = { u: 0, v: -0.14, w: 1.56, d: 0.66 };
    for (const t of [0.04, 0.86]) wallRect(front, 'L', t, t + 0.1, 8, 22, '#a8302e');
    for (const u of [-0.7, 0.7]) {
      for (const v of [0.6, 0.88]) {
        line(iso(u * 0.62, v), iso(u * 0.62, v, 12), '#4c4a44', 0.9);
        dot(...iso(u * 0.62, v, 13), 2, powered ? '#ffe9a0' : '#9a9a9a');
      }
      tree(u * 1.2, 0.78, 0.8);
    }
    people(-0.4, 0.55, 0.4, 0.92, 12);
    label(...iso(0, 0.42, 49), 'THEATER', hex('#7d2a2c'));
  }

  function museum(powered) {
    paved(2, '#cdc8ba');
    flat();
    patch(-0.96, 0.5, -0.16, 0.96, '#6d9846');
    patch(0.1, 0.22, 0.92, 0.92, '#b9b4a6');
    raised();
    const white = [240, 238, 232];
    box(-0.24, -0.58, 1.34, 0.56, 28, white);
    windows({ u: -0.24, v: -0.58, w: 1.34, d: 0.56 }, { from: 18, to: 24, floors: 1, columns: 12, powered, wide: 0.9, tall: 0.7 });
    flatRoof(-0.24, -0.58, 1.32, 0.54, 28, [188, 190, 190], white);
    curtain(-0.24, -0.62, 0.7, 0.32, 8, [140, 186, 204], 29.4, powered);
    box(-0.66, 0.04, 0.5, 0.74, 22, [196, 150, 112]);
    flatRoof(-0.66, 0.04, 0.48, 0.72, 22, [150, 128, 108]);
    wallRect({ u: -0.66, v: 0.04, w: 0.5, d: 0.74 }, 'L', 0.2, 0.8, 0, 12, '#3f4a56');
    box(0.58, -0.4, 0.42, 0.8, 36, white);
    wallRect({ u: 0.58, v: -0.4, w: 0.42, d: 0.8 }, 'L', 0.1, 0.34, 4, 32, '#8fb4c4');
    flatRoof(0.58, -0.4, 0.4, 0.78, 36, [188, 190, 190], white);
    // Glaspyramide
    const u = 0.5, v = 0.57, r = 0.28, top = iso(u, v, 28);
    K.castBox(u, v, 0.36, 0.36, 18);
    for (const [a, b, color] of [
      [[u - r, v - r], [u + r, v - r], 'rgba(150,196,214,.9)'], [[u - r, v - r], [u - r, v + r], 'rgba(196,230,240,.9)'],
      [[u + r, v - r], [u + r, v + r], 'rgba(88,134,156,.92)'], [[u - r, v + r], [u + r, v + r], 'rgba(140,190,210,.92)']
    ]) {
      poly([iso(a[0], a[1]), iso(b[0], b[1]), top], color, 'rgba(240,248,250,.85)', 0.7);
      for (const t of [0.33, 0.66]) {
        const p = iso(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
        line(p, top, 'rgba(240,248,250,.5)', 0.5);
      }
    }
    // Skulptur
    box(-0.5, 0.74, 0.14, 0.14, 4, [150, 146, 138]);
    dome(-0.5, 0.74, 5, 7, [188, 110, 70]);
    tree(-0.86, 0.82, 0.9);
    tree(-0.28, 0.86, 0.7);
    people(-0.2, 0.2, 0.15, 0.85, 8);
    label(...iso(-0.24, -0.28, 39), 'MUSEUM', hex('#4a4a52'));
  }

  // Ovaler Ring von Rängen; `from`–`to` ist der Winkelbereich
  function tier(cu, cv, outer, inner, z0, z1, color, from, to) {
    const point = (angle, r, z) => iso(cu + Math.cos(angle) * r, cv + Math.sin(angle) * r, z);
    for (let a = from; a < to - 0.001; a += Math.PI / 14) {
      const b = Math.min(to, a + Math.PI / 14);
      poly([point(a, inner, z0), point(b, inner, z0), point(b, outer, z1), point(a, outer, z1)], color(a));
    }
  }

  function stadium(powered) {
    paved(3, '#a8a499');
    flat();
    disc(0, 0, 1.08, 1.08, '#8a5a48');
    patch(-0.62, -0.42, 0.62, 0.42, '#4f9c3a');
    for (let k = 0; k < 8; k++) if (k % 2) patch(-0.62 + k * 0.155, -0.42, -0.465 + k * 0.155, 0.42, '#5cae45');
    const white = 'rgba(255,255,255,.85)';
    poly([iso(-0.58, -0.38), iso(0.58, -0.38), iso(0.58, 0.38), iso(-0.58, 0.38)], null, white, 0.8);
    line(iso(0, -0.38), iso(0, 0.38), white, 0.8);
    ring(0, 0, 0.14, 0.14, white, 0.016);
    raised();
    people(-0.5, -0.32, 0.5, 0.32, 18);
    K.castBox(0, 0, 2.1, 2.1, 34);
    const crowd = (base, dim) => (a) => rgb(base, dim + 0.12 * Math.sin(a * 9));
    // hintere Ränge: man blickt von innen darauf
    const back = [Math.PI * 0.75, Math.PI * 1.75];
    tier(0, 0, 1.38, 0.86, 3, 34, crowd([168, 58, 52], 1), ...back);
    tier(0, 0, 1.44, 1.38, 34, 40, () => '#e4e2da', ...back);
    for (let k = 0; k < 260; k++) {
      const a = between(back[0], back[1]), r = between(0.9, 1.34);
      const [x, y] = iso(Math.cos(a) * r, Math.sin(a) * r, 3 + ((r - 0.86) / 0.52) * 31 + 1.4);
      K.ctx.fillStyle = pick(['#f2eee2', '#e7c34a', '#3c6cae', '#2d2d34', '#c9413a']);
      K.ctx.fillRect(x, y, 1.5, 1.5);
    }
    // vordere Ränge: Außenwand
    const front = [-Math.PI * 0.25, Math.PI * 0.75];
    tier(0, 0, 1.38, 0.9, 20, 3, crowd([150, 52, 48], 0.85), ...front);
    const wall = (a) => rgb([214, 212, 204], 0.72 + 0.3 * Math.max(0, Math.sin(a - 0.4)));
    for (let a = front[0]; a < front[1] - 0.001; a += Math.PI / 14) {
      const b = Math.min(front[1], a + Math.PI / 14);
      const p = (angle, z) => iso(Math.cos(angle) * 1.4, Math.sin(angle) * 1.4, z);
      poly([p(a, 0), p(b, 0), p(b, 22), p(a, 22)], wall(a), 'rgba(80,80,76,.4)', 0.5);
      poly([p(a, 6), p(b, 6), p(b, 13), p(a, 13)], powered ? 'rgba(160,205,220,.85)' : 'rgba(60,70,82,.85)');
    }
    tier(0, 0, 1.44, 1.3, 22, 24, () => '#eeece4', ...front);
    // Flutlichtmasten
    for (const [u, v] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) {
      line(iso(u, v), iso(u, v, 66), '#8c9298', 2);
      const [x, y] = iso(u, v, 66);
      K.ctx.fillStyle = '#4a5058';
      K.ctx.fillRect(x - 8, y - 7, 16, 8);
      for (let k = 0; k < 8; k++) dot(x - 5.4 + (k % 4) * 3.6, y - 4.8 + Math.floor(k / 4) * 3.6, 1.2, powered ? '#fffbe0' : '#8a8f96');
    }
    label(...iso(0.95, 0.95, 30), 'STADION', hex('#a52f2a'));
  }

  function funPark(powered) {
    meadow(4);
    pathway([[0, 1.95], [0.1, 1.0], [-0.2, 0.2], [0.1, -0.7], [0.0, -1.95]], 0.3, '#ddc795');
    pathway([[-1.95, 0.35], [-0.2, 0.2], [1.95, 0.3]], 0.26, '#ddc795');
    disc(-0.1, 0.2, 0.42, 0.42, '#ddc795');
    disc(1.15, 1.2, 0.52, 0.42, '#46798c');
    flat();
    patch(-1.9, -1.9, -0.35, -0.2, '#c2b184');
    raised();
    // Achterbahn
    const curve = [];
    for (let k = 0; k <= 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const u = -1.12 + Math.cos(a) * 0.68 + Math.cos(a * 2) * 0.08;
      const v = -1.05 + Math.sin(a) * 0.72;
      const h = 22 + Math.sin(a * 2) * 12 + Math.cos(a * 3 + 1) * 9 + Math.max(0, -Math.cos(a - 0.6)) * 18;
      curve.push([u, v, h]);
    }
    for (let k = 0; k < 64; k += 3) {
      const [u, v, h] = curve[k];
      line(iso(u, v), iso(u, v, h), 'rgba(232,232,226,.9)', 0.9);
    }
    for (const [offset, color, width] of [[0, '#7a1f1a', 3.4], [1.6, '#e2432f', 2.2], [2.4, '#ffb199', 0.7]]) {
      K.ctx.beginPath();
      curve.forEach(([u, v, h], k) => {
        const [x, y] = iso(u, v, h + offset);
        if (k) K.ctx.lineTo(x, y); else K.ctx.moveTo(x, y);
      });
      K.ctx.strokeStyle = color;
      K.ctx.lineWidth = width;
      K.ctx.stroke();
    }
    for (let k = 0; k < 4; k++) {
      const [u, v, h] = curve[10 + k * 2];
      const [x, y] = iso(u, v, h + 5);
      K.ctx.fillStyle = k % 2 ? '#f2c230' : '#2f62b0';
      K.ctx.fillRect(x - 3, y - 2, 6, 4.4);
    }
    // Stützen des Riesenrads (das Rad selbst dreht sich und wird laufend gezeichnet)
    const [wx, wy] = iso(1.0, -1.0, 52);
    for (const dx of [-17, 17]) line([wx, wy], [wx + dx, wy + 52], '#6d747c', 2.4);
    box(1.0, -1.0, 0.42, 0.22, 4, [196, 70, 60]);
    // Karussell
    const [cx, cy] = iso(-1.15, 0.95);
    ellipse(cx, cy, 24, 12, '#c9a24a');
    for (let k = -3; k <= 3; k++) {
      line([cx + k * 6.4, cy - 2 + (3 - Math.abs(k)) * 2.4], [cx + k * 6.4, cy - 19], '#efe8d4', 1.2);
      dot(cx + k * 6.4, cy - 6 + (3 - Math.abs(k)) * 2.4, 2.2, pick(['#e0524a', '#4a86c8', '#f2f0e6']));
    }
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, b = ((k + 1) / 12) * Math.PI * 2;
      poly([[cx + Math.cos(a) * 27, cy - 19 + Math.sin(a) * 13.5], [cx + Math.cos(b) * 27, cy - 19 + Math.sin(b) * 13.5], [cx, cy - 37]],
        k % 2 ? '#e0453c' : '#f4efe0');
    }
    flag(-1.15, 0.95, 47, '#f2c230');
    // Zelte und Buden
    for (const [u, v, color] of [[0.75, 0.0, '#3a78c2'], [1.4, -0.1, '#e0912c'], [0.55, 0.75, '#c2418a'], [-0.6, 1.55, '#3f9a68'], [-1.65, 0.1, '#7a52b2']]) {
      box(u, v, 0.3, 0.3, 9, [236, 230, 214]);
      const top = iso(u, v, 24);
      poly([iso(u - 0.2, v + 0.2, 9), iso(u + 0.2, v + 0.2, 9), top], color);
      poly([iso(u + 0.2, v + 0.2, 9), iso(u + 0.2, v - 0.2, 9), top], rgb(K.hex(color), 0.7));
      poly([iso(u - 0.2, v - 0.2, 9), iso(u - 0.2, v + 0.2, 9), top], rgb(K.hex(color), 1.2));
    }
    // Freifallturm
    box(1.6, 0.7, 0.1, 0.1, 76, [220, 222, 226]);
    box(1.6, 0.7, 0.28, 0.28, 6, [226, 92, 40], { z: 46 });
    dome(1.6, 0.7, 6, 76, [242, 194, 48]);
    for (const [u, v] of [[-1.8, -0.02], [-1.75, 1.7], [-1.1, 1.75], [0.55, 1.75], [1.8, 1.75], [1.8, -1.8], [0.35, -1.7], [1.8, -0.55], [0.45, -0.35], [-1.75, 0.55]]) {
      tree(u, v, between(0.9, 1.15));
    }
    for (const u of [-0.42, 0.42]) box(u, 1.82, 0.18, 0.16, 22, [196, 66, 120]);
    box(0, 1.82, 1.02, 0.12, 6, [240, 190, 50], { z: 20 });
    label(...iso(0, 1.9, 24), 'FREIZEITPARK', hex('#b03a72'));
    people(-0.3, 0.0, 0.2, 1.8, powered ? 30 : 6);
    people(-1.7, 0.2, 1.7, 0.45, powered ? 30 : 6);
    people(0.0, -1.7, 0.2, -0.1, powered ? 12 : 3);
  }

  function tvTower(powered) {
    paved(2, '#bfbaac');
    flat();
    disc(0, 0, 0.8, 0.8, '#6c9645');
    disc(0, 0, 0.45, 0.45, '#cfc9b8');
    pathway([[0, 0.98], [0, 0.3]], 0.18, '#d8d2c2');
    raised();
    for (const [u, v] of [[-0.55, -0.45], [0.45, -0.55], [-0.6, 0.3]]) tree(u, v, 1);
    cylinder(0, 0, 0.27, 12, [214, 210, 200]);
    flatRoof(0, 0, 0.3, 0.3, 12);
    // schlanker, nach oben zulaufender Schaft
    const [x, y] = iso(0, 0, 12);
    const g = K.ctx.createLinearGradient(x - 9, 0, x + 9, 0);
    g.addColorStop(0, '#cfcbc0');
    g.addColorStop(0.35, '#eeeae0');
    g.addColorStop(1, '#8a867d');
    poly([[x - 9, y], [x + 9, y], [x + 3.4, y - 140], [x - 3.4, y - 140]], g);
    K.castBox(0, 0, 0.14, 0.14, 150);
    // Turmkorb
    cylinder(0, 0, 0.17, 6, [160, 166, 174], { z: 146, shadow: false });
    cylinder(0, 0, 0.26, 12, powered ? [122, 170, 196] : [78, 92, 108], { z: 152, shadow: false });
    cylinder(0, 0, 0.21, 4, [226, 226, 220], { z: 164, shadow: false });
    K.castBlob(0, 0, 14, 160);
    dome(0, 0, 8, 168, [180, 186, 192]);
    box(0, 0, 0.05, 0.05, 22, [214, 210, 200], { z: 172, shadow: false });
    for (let k = 0; k < 6; k++) line([x, y - 182 - k * 8], [x, y - 190 - k * 8], k % 2 ? '#f0eee6' : '#c4382c', 2.2 - k * 0.25);
    dot(x, y - 231, 1.6, '#ff5a48');
    tree(0.55, 0.4, 0.9);
    people(-0.2, 0.45, 0.2, 0.95, 8);
  }

  // Bausteine, die auch andere Zeichen-Dateien nutzen
  root.Art.parts = { plot, meadow, paved, water, pathway, disc, ring, people, parasol, flag, flatRoof, hipRoof, dome, portico, steps, tier };

  Object.assign(root.Art.civic, {
    [T.BUS]: busStop, [T.STATION]: station, [T.HARBOR]: harbor, [T.AIRPORT]: airport,
    [T.SOLAR]: solarPark, [T.GAS]: gasPlant, [T.HOSPITAL]: hospital, [T.UNIVERSITY]: university,
    [T.PLAYGROUND]: playground, [T.SPORTS]: sportsField, [T.POOL]: lido, [T.CITYPARK]: cityPark,
    [T.MARINA]: marina, [T.ZOO]: zoo, [T.MARKET]: marketSquare, [T.CINEMA]: cinema,
    [T.THEATER]: theater, [T.MUSEUM]: museum, [T.STADIUM]: stadium, [T.FUNPARK]: funPark,
    [T.TVTOWER]: tvTower
  });
})(window);
