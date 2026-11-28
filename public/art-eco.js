/* Stadtbaumeister – U-Bahn, saubere Energie und Umwelttechnik
 *
 * Wie in art-civic.js: (0, 0) ist die Mitte des Grundstücks, ein Gebäude mit n × n
 * Feldern reicht in u und v von -n/2 bis n/2.
 */
(function (root) {
  'use strict';
  const { T } = root.Sim;
  const K = root.Art.kit;
  const {
    flat, raised, pick, between, rgb, hex, iso, poly, line, dot, ellipse, patch, onGround,
    box, onWall, wallRect, windows, block, cylinder, gable, chimney,
    tree, leafTree, bush, car, label, speckle, glow
  } = K;

  // Das ganze Grundstück einfärben
  function plot(size, color, speckles) {
    flat();
    const h = size / 2 - 0.03;
    patch(-h, -h, h, h, color);
    if (speckles) speckle(40 * size * size, speckles, h - 0.03);
  }
  const lawn = (size) => plot(size, '#6d9a46', ['#5d8a3a', '#80ac55', '#92ba62']);
  const stone = (size, color = '#c3beb0') => plot(size, color, ['#b3ad9f', '#d0cbbd']);
  const gravel = (size) => plot(size, '#a8a497', ['#95917f', '#bab6a8', '#8c897c']);

  function disc(u, v, r, color, z = 0) {
    const [x, y] = iso(u, v, z);
    ellipse(x, y, r * 45.25, r * 22.6, color);
  }

  function path(points, width, color) {
    onGround();
    const c = K.ctx;
    c.beginPath();
    c.moveTo(points[0][0], points[0][1]);
    for (const [u, v] of points.slice(1)) c.lineTo(u, v);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineJoin = 'round';
    c.stroke();
    c.restore();
  }

  function people(u0, v0, u1, v1, count) {
    for (let k = 0; k < count; k++) {
      const [x, y] = iso(between(u0, u1), between(v0, v1));
      K.ctx.fillStyle = pick(['#c4443a', '#2f5f9e', '#e0b23c', '#3d3d44', '#e8e4da', '#4f8a54']);
      K.ctx.fillRect(x - 0.7, y - 3.6, 1.5, 3);
      dot(x, y - 4.4, 0.9, '#d9ac86');
    }
  }

  // Fahrrad in Seitenansicht
  function bicycle(u, v, color) {
    const [x, y] = iso(u, v);
    const c = K.ctx;
    c.strokeStyle = '#25282c';
    c.lineWidth = 0.55;
    for (const dx of [-2.2, 2.2]) {
      c.beginPath();
      c.arc(x + dx, y - 1.7, 1.6, 0, Math.PI * 2);
      c.stroke();
    }
    line([x - 2.2, y - 1.7], [x - 0.4, y - 3.9], color, 0.8);
    line([x - 0.4, y - 3.9], [x + 2.2, y - 1.7], color, 0.8);
    line([x - 0.4, y - 3.9], [x + 1.5, y - 4.3], color, 0.8);
    line([x - 2.2, y - 1.7], [x + 0.2, y - 1.7], color, 0.6);
  }

  // Dach mit Photovoltaik; vorne tiefer als hinten
  function panelRoof(u, v, w, d, z, tilt = 3) {
    const u0 = u - w / 2, u1 = u + w / 2, v0 = v - d / 2, v1 = v + d / 2;
    poly([iso(u0, v0, z + tilt), iso(u1, v0, z + tilt), iso(u1, v1, z), iso(u0, v1, z)], '#223a62', '#cfdcec', 0.7);
    for (let k = 1; k < 6; k++) {
      const a = u0 + (w * k) / 6;
      line(iso(a, v0, z + tilt), iso(a, v1, z), 'rgba(180,208,240,.7)', 0.4);
    }
    line(iso(u0, v, z + tilt / 2), iso(u1, v, z + tilt / 2), 'rgba(180,208,240,.7)', 0.4);
    K.occlude(u, v, w, d, z, z + tilt);
    K.castBox(u, v, w, d, 1.5, z);
  }

  // Flaches Gründach
  function greenRoof(u, v, w, d, z) {
    box(u, v, w + 0.02, d + 0.02, 1.4, [226, 222, 212], { z, shadow: false, roof: [104, 150, 76] });
    for (let k = 0; k < w * d * 90; k++) {
      const [x, y] = iso(u + between(-w / 2.2, w / 2.2), v + between(-d / 2.2, d / 2.2), z + 1.8);
      dot(x, y, between(0.6, 1.3), pick(['#55853a', '#7fae55', '#436f30', '#98bc62']));
    }
  }

  function dome(u, v, r, z, color, rib = 'rgba(255,255,255,.3)') {
    const [x, y] = iso(u, v, z);
    const g = K.ctx.createRadialGradient(x - r * 0.45, y - r * 0.6, 1, x, y - r * 0.15, r * 1.25);
    g.addColorStop(0, rgb(color, 1.55));
    g.addColorStop(0.55, rgb(color, 1));
    g.addColorStop(1, rgb(color, 0.58));
    K.ctx.beginPath();
    K.ctx.ellipse(x, y, r, r * 0.82, 0, Math.PI, 0);
    K.ctx.ellipse(x, y, r, r * 0.45, 0, 0, Math.PI);
    K.ctx.fillStyle = g;
    K.ctx.fill();
    for (const k of [-0.55, 0, 0.55]) {
      K.ctx.beginPath();
      K.ctx.moveTo(x + k * r, y + r * 0.45 * Math.sqrt(1 - k * k));
      K.ctx.quadraticCurveTo(x + k * r * 0.85, y - r * 0.7, x, y - r * 0.82);
      K.ctx.strokeStyle = rib;
      K.ctx.lineWidth = 0.6;
      K.ctx.stroke();
    }
  }

  function pipe(points, color, width = 2) {
    for (let k = 1; k < points.length; k++) {
      line(iso(...points[k - 1]), iso(...points[k]), rgb(color, 0.72), width + 0.9);
      line(iso(...points[k - 1]), iso(...points[k]), rgb(color, 1.12), width * 0.6);
    }
  }

  function reeds(u, v, count, spread) {
    for (let k = 0; k < count; k++) {
      const [x, y] = iso(u + between(-spread, spread), v + between(-spread, spread));
      line([x, y], [x + between(-1.2, 1.2), y - between(3, 6)], pick(['#7a9a42', '#98ad55', '#5f8236']), 0.6);
    }
  }

  // Drei Pfeile im Kreis
  function recycleSign(x, y, r) {
    dot(x, y, r + 1.2, '#ffffff');
    const c = K.ctx;
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3 - Math.PI / 2;
      c.beginPath();
      c.arc(x, y, r * 0.72, a + 0.2, a + 1.7);
      c.strokeStyle = '#2f8a4b';
      c.lineWidth = 1.4;
      c.stroke();
      const end = a + 1.7, px = x + Math.cos(end) * r * 0.72, py = y + Math.sin(end) * r * 0.72;
      poly([[px + Math.cos(end) * 2, py + Math.sin(end) * 2], [px - Math.cos(end) * 2, py - Math.sin(end) * 2],
        [px - Math.sin(end) * 2.4, py + Math.cos(end) * 2.4]], '#2f8a4b');
    }
  }

  /* =================== Verkehr und U-Bahn =================== */
  function bikeStation() {
    stone(1, '#c9c2ae');
    path([[-0.47, 0.34], [0.47, 0.34]], 0.17, '#b4584a');
    for (let u = -0.36; u < 0.4; u += 0.18) path([[u, 0.34], [u + 0.07, 0.34]], 0.012, '#f2ece0');
    patch(-0.47, -0.47, 0.47, -0.3, '#6d9a46');
    raised();
    tree(-0.34, -0.38, 0.72);
    tree(0.36, -0.36, 0.62);
    for (const u of [-0.28, 0.28]) for (const v of [-0.22, 0.02]) line(iso(u, v), iso(u, v, 9), '#8a6a48', 1.1);
    for (let k = 0; k < 6; k++) bicycle(-0.22 + k * 0.088, -0.1 + (k % 2) * 0.025, pick(['#2f7fc4', '#d9483b', '#2f8a4b', '#e0a82e']));
    greenRoof(0, -0.1, 0.62, 0.3, 9);
    for (let k = 0; k < 4; k++) bicycle(-0.2 + k * 0.13, 0.14, pick(['#2f7fc4', '#2f8a4b']));
    people(-0.3, 0.2, 0.35, 0.26, 3);
    line(iso(0.38, 0.12), iso(0.38, 0.12, 14), '#5b626b', 0.9);
    label(...iso(0.38, 0.12, 17), 'RAD', hex('#2f7a4a'));
    K.streetLamp(-0.42, 0.16, 0);
  }

  function chargingPark() {
    plot(1, '#5c6064', ['#52565a', '#676b6f']);
    patch(-0.47, -0.47, 0.47, -0.34, '#6d9a46');
    for (let u = -0.4; u <= 0.41; u += 0.2) {
      line(iso(u, -0.24), iso(u, 0.12), 'rgba(120,230,150,.9)', 0.9);
    }
    raised();
    bush(-0.38, -0.4);
    bush(0.1, -0.41);
    tree(0.38, -0.39, 0.55);
    for (let k = 0; k < 4; k++) {
      const u = -0.3 + k * 0.2;
      box(u + 0.07, -0.23, 0.035, 0.035, 6.5, [236, 240, 242], { shadow: false });
      dot(...iso(u + 0.075, -0.21, 5.6), 0.9, '#35e07a');
      glow({ u: u + 0.07, v: -0.23, w: 0.035, d: 0.035 }, 'L', 0, 1, 4.4, 6.2, '#5cffa0');
      if (K.random() < 0.82) car(u, -0.07, false, pick([[236, 240, 242], [52, 168, 160], [44, 96, 180], [236, 240, 242]]));
    }
    for (const u of [-0.42, 0.42]) line(iso(u, -0.2), iso(u, -0.2, 13), '#7d868e', 1.2);
    panelRoof(0, -0.11, 0.9, 0.3, 12, 4);
    for (const u of [-0.2, 0.2]) car(u, 0.31, true, [236, 240, 242]);
    line(iso(0.38, 0.38), iso(0.38, 0.38, 14), '#5b626b', 0.9);
    label(...iso(0.38, 0.38, 17), 'E ⚡', hex('#1f8a55'));
    K.streetLamp(-0.42, 0.34, 0);
  }

  function subwayEntrance(powered) {
    stone(1, '#cbc5b5');
    for (let t = -0.34; t < 0.4; t += 0.17) line(iso(t, -0.44), iso(t, 0.44), 'rgba(120,112,96,.25)', 0.5);
    // Treppe in die Tiefe
    patch(-0.27, -0.12, 0.17, 0.2, '#2b2f36');
    for (let k = 0; k < 6; k++) {
      patch(-0.25 + k * 0.07, -0.1, -0.2 + k * 0.07, 0.18, powered ? `rgba(255,222,150,${0.55 - k * 0.09})` : 'rgba(150,150,150,.2)');
    }
    raised();
    tree(-0.36, -0.34, 0.75);
    tree(0.36, -0.36, 0.65);
    for (const [u, v] of [[-0.29, -0.14], [0.19, -0.14], [-0.29, 0.22]]) {
      line(iso(u, v), iso(u, v, 11), '#505a64', 0.9);
    }
    line(iso(0.19, 0.22), iso(0.19, 0.22, 7), '#505a64', 0.9);
    // Rückwand und gläsernes, nach vorne abfallendes Dach
    poly([iso(-0.29, -0.14, 0), iso(0.19, -0.14, 0), iso(0.19, -0.14, 11), iso(-0.29, -0.14, 11)], 'rgba(150,210,225,.45)', '#d8e6ea', 0.6);
    poly([iso(-0.33, -0.17, 13), iso(0.23, -0.17, 13), iso(0.23, 0.2, 9), iso(-0.33, 0.2, 9)], 'rgba(165,222,235,.55)', '#eef6f8', 0.9);
    for (let u = -0.19; u < 0.2; u += 0.14) line(iso(u, -0.17, 13), iso(u, 0.2, 9), 'rgba(240,250,252,.75)', 0.6);
    K.occlude(-0.05, 0, 0.5, 0.34, 9, 12);
    if (powered) glow({ u: -0.05, v: -0.14, w: 0.48, d: 0.001 }, 'L', 0.04, 0.96, 1.5, 9, '#ffe2a0');
    for (let k = 0; k < 5; k++) line(iso(0.19, -0.12 + k * 0.08, 0), iso(0.19, -0.12 + k * 0.08, 5), '#7b858e', 0.7);
    line(iso(0.19, -0.12, 5), iso(0.19, 0.2, 5), '#d5dce2', 1);
    // Blaues U
    line(iso(0.32, 0.18), iso(0.32, 0.18, 16), '#59636d', 1.2);
    const [x, y] = iso(0.32, 0.18, 22);
    K.ctx.fillStyle = '#1560b8';
    K.ctx.fillRect(x - 6, y - 6, 12, 12);
    K.ctx.fillStyle = '#ffffff';
    K.ctx.font = 'bold 10px "Segoe UI", sans-serif';
    K.ctx.textAlign = 'center';
    K.ctx.textBaseline = 'middle';
    K.ctx.fillText('U', x, y + 0.4);
    if (powered) glow({ u: 0.32, v: 0.18, w: 0.12, d: 0.001 }, 'L', 0, 1, 18, 27, 'rgba(90,170,255,.75)');
    for (let k = 0; k < 4; k++) bicycle(-0.32 + k * 0.11, 0.36, pick(['#2f7fc4', '#d9483b', '#2f8a4b']));
    people(-0.4, 0.24, 0.1, 0.3, 4);
    people(0.22, -0.1, 0.4, 0.3, 3);
    K.streetLamp(0.4, -0.12, 0);
  }

  /* =================== Saubere Energie =================== */
  // Naben der drei Windräder; render.js zeichnet die drehenden Rotoren darauf
  const OFFSHORE_HUBS = [[-0.48, -0.5, 50], [0.5, -0.4, 46], [-0.1, 0.48, 44]];

  function offshoreWind() {
    flat();
    for (const [u, v] of OFFSHORE_HUBS) {
      disc(u, v, 0.2, 'rgba(210,236,244,.35)');
      disc(u, v, 0.11, 'rgba(235,248,252,.65)');
    }
    raised();
    for (const [u, v, h] of OFFSHORE_HUBS) {
      K.castBox(u, v, 0.05, 0.05, h);
      cylinder(u, v, 0.055, 9, [232, 180, 44], { shadow: false });
      cylinder(u, v, 0.085, 1.6, [120, 126, 132], { z: 9, shadow: false });
      const [x, y] = iso(u, v, 10);
      const top = y - (h - 10);
      const g = K.ctx.createLinearGradient(x - 3, 0, x + 3, 0);
      g.addColorStop(0, '#e6eaec');
      g.addColorStop(0.4, '#ffffff');
      g.addColorStop(1, '#a4adb3');
      poly([[x - 2.2, y], [x + 2.2, y], [x + 1, top], [x - 1, top]], g);
      box(u, v, 0.1, 0.06, 3.4, [238, 240, 242], { z: h - 1.5, shadow: false });
    }
    box(0.46, 0.4, 0.2, 0.08, 3, [214, 92, 40], { z: 0.5, shadow: false });
    box(0.43, 0.4, 0.07, 0.07, 3.6, [238, 238, 232], { z: 3.5, shadow: false });
  }

  function hydroPlant(powered) {
    stone(2, '#a9a798');
    flat();
    patch(-0.97, -0.34, 0.97, 0.3, '#2f6f86');
    patch(-0.97, -0.34, -0.12, 0.3, '#25596f');
    // Gischt unterhalb des Wehrs
    for (let k = 0; k < 90; k++) {
      const [x, y] = iso(between(0.02, 0.42), between(-0.3, 0.26));
      dot(x, y, between(0.5, 1.7), 'rgba(235,248,252,.8)');
    }
    raised();
    for (let u = -0.7; u < 0.8; u += 0.36) tree(u, -0.7, between(0.7, 0.95));
    // Wehr mit Überläufen
    for (let v = -0.3; v <= 0.31; v += 0.15) box(-0.06, v, 0.09, 0.045, 13, [206, 202, 190], { shadow: false });
    box(-0.1, -0.02, 0.07, 0.68, 8, [190, 186, 174]);
    for (let v = -0.225; v < 0.25; v += 0.15) {
      poly([iso(-0.05, v - 0.05, 8), iso(-0.05, v + 0.05, 8), iso(0.12, v + 0.05, 1), iso(0.12, v - 0.05, 1)], 'rgba(190,228,242,.85)');
      line(iso(-0.05, v, 8), iso(0.12, v, 1), 'rgba(255,255,255,.85)', 1);
    }
    box(-0.06, -0.01, 0.12, 0.7, 2, [150, 148, 138], { z: 13, shadow: false });
    // Maschinenhaus mit Glasfront und Gründach
    const house = { u: 0.04, v: 0.58, w: 1.1, d: 0.4, h: 17 };
    block(house.u, house.v, house.w, house.d, house.h, [232, 228, 218],
      { floors: 1, columns: 6, powered, wide: 0.8, tall: 0.62, frame: [86, 98, 108] }, { deco: false });
    greenRoof(house.u, house.v, house.w, house.d, house.h);
    label(...iso(0.04, 0.8, 13), 'WASSERKRAFT', hex('#1d5f80'));
    for (const u of [0.55, 0.75]) cylinder(u, -0.55, 0.07, 9, [170, 180, 186]);
    pipe([[0.55, -0.55, 9], [0.55, -0.36, 9], [0.55, -0.36, 2]], [72, 132, 170], 2.4);
    bush(-0.75, 0.62);
    bush(-0.62, 0.74);
    people(0.7, 0.55, 0.9, 0.85, 3);
  }

  function geothermal(powered) {
    lawn(2);
    path([[-0.97, 0.62], [0.97, 0.62]], 0.16, '#cfc9b8');
    patch(-0.82, -0.82, 0.82, 0.48, '#bdb8a8');
    raised();
    tree(-0.84, -0.84, 0.7);
    // Kühlreihe mit Ventilatoren
    for (let k = 0; k < 4; k++) {
      const u = -0.54 + k * 0.34;
      box(u, -0.52, 0.28, 0.3, 11, [212, 218, 222]);
      disc(u, -0.52, 0.1, '#58626c', 11.2);
      disc(u, -0.52, 0.065, '#9aa6b0', 11.4);
      if (powered && k % 2 === 0) {
        const [x, y] = iso(u, -0.52, 13);
        K.emit({ x, y, seed: k * 0.23, tone: 'steam', size: 0.75 });
      }
    }
    block(-0.34, 0.06, 0.8, 0.44, 19, [236, 232, 222],
      { floors: 2, columns: 6, powered, wide: 0.62, tall: 0.6, frame: [176, 106, 60] }, { deco: false });
    panelRoof(-0.34, 0.06, 0.74, 0.38, 19.5, 3);
    // Bohrköpfe und isolierte Rohrschleifen
    for (const [u, v] of [[0.42, -0.08], [0.68, 0.24]]) {
      cylinder(u, v, 0.09, 5, [178, 96, 56]);
      cylinder(u, v, 0.04, 11, [196, 202, 208]);
    }
    pipe([[0.42, -0.08, 8], [0.42, -0.3, 8], [-0.2, -0.3, 8], [-0.2, -0.38, 8]], [214, 220, 224], 2.6);
    pipe([[0.68, 0.24, 6], [0.68, -0.36, 6], [0.5, -0.36, 6]], [214, 120, 60], 2.4);
    pipe([[0.42, -0.08, 5], [0.16, 0.06, 5]], [214, 120, 60], 2.2);
    label(...iso(-0.34, 0.31, 14), 'ERDWÄRME', hex('#9a4a22'));
    for (const u of [-0.7, -0.4, 0.5, 0.8]) tree(u, 0.82, 0.6);
    people(-0.1, 0.56, 0.3, 0.66, 3);
  }

  function biogas(powered) {
    lawn(2);
    patch(-0.86, -0.86, 0.86, 0.5, '#a9a08a');
    patch(0.1, 0.56, 0.92, 0.92, '#c2a64f');
    for (let v = 0.6; v < 0.92; v += 0.07) line(iso(0.12, v), iso(0.9, v), '#d8bd62', 1.1);
    raised();
    for (const [u, v, r] of [[-0.44, -0.46, 21], [0.3, -0.5, 18], [-0.5, 0.12, 15]]) {
      cylinder(u, v, r / 45, 7, [158, 160, 150]);
      dome(u, v, r, 7, [96, 142, 84]);
      K.occlude(u, v, r / 30, r / 30, 7, 7 + r * 0.7);
    }
    pipe([[-0.44, -0.2, 6], [0.16, -0.2, 6], [0.3, -0.32, 6]], [226, 190, 60], 1.8);
    block(0.4, 0.02, 0.5, 0.34, 12, [204, 150, 96], { floors: 1, columns: 3, powered, wide: 0.5, tall: 0.55 });
    gable(0.4, 0.02, 0.5, 0.34, 12, 7, [88, 104, 76], [204, 150, 96], 'u', { deco: false });
    chimney(0.68, -0.14, 25, { radius: 0.03, color: hex('#b9c0c4'), smoke: powered ? 'steam' : null, puff: 0.45 });
    for (let k = 0; k < 7; k++) {
      const [x, y] = iso(-0.72 + (k % 4) * 0.16, 0.6 + Math.floor(k / 4) * 0.16, 2);
      dot(x, y, 3.4, '#c9a845');
      dot(x - 0.8, y - 0.9, 2, '#dcc05e');
    }
    box(-0.06, 0.34, 0.2, 0.1, 5, [60, 120, 66], { shadow: false });
    label(...iso(0.4, 0.22, 20), 'BIOGAS', hex('#3f6e2c'));
  }

  function batteryStorage(powered) {
    gravel(1);
    raised();
    for (const [k, v] of [-0.28, -0.04, 0.2].entries()) {
      const b = { u: -0.03, v, w: 0.66, d: 0.15, h: 9 };
      box(b.u, b.v, b.w, b.d, b.h, [232, 236, 238], { deco: false });
      wallRect(b, 'L', 0, 1, 1.4, 3, '#28a869');
      for (let t = 0.07; t < 0.9; t += 0.15) {
        wallRect(b, 'L', t, t + 0.09, 4.2, 7.6, '#8f9ba4');
        line(onWall(b, 'L', t + 0.045, 4.2), onWall(b, 'L', t + 0.045, 7.6), '#5d6870', 0.5);
      }
      const [x, y] = onWall(b, 'R', 0.5, 6);
      dot(x, y, 1.2, powered ? '#46f08a' : '#555a60');
      if (powered) glow(b, 'R', 0.3, 0.7, 5, 7, '#6dffb0');
      box(-0.18 + k * 0.1, v, 0.12, 0.09, 1.6, [150, 160, 168], { z: 9, shadow: false });
    }
    const [x, y] = iso(0.36, 0.32, 12);
    dot(x, y, 5.6, '#ffffff');
    poly([[x + 1.2, y - 4.4], [x - 2.8, y + 0.6], [x, y + 0.6], [x - 1.2, y + 4.4], [x + 2.8, y - 0.8], [x, y - 0.8]], '#1f9a5c');
    line(iso(0.36, 0.32), iso(0.36, 0.32, 7), '#6a737b', 1);
    for (let t = -0.44; t <= 0.45; t += 0.11) line(iso(t, 0.44), iso(t, 0.44, 4), '#7d858c', 0.5);
    line(iso(-0.44, 0.44, 4), iso(0.44, 0.44, 4), '#9aa2a9', 0.6);
  }

  /* =================== Wasser, Müll, Forschung =================== */
  function clarifier(u, v, r) {
    disc(u, v, r + 0.045, '#cfcabb');
    disc(u, v, r, '#2f7390');
    disc(u, v, r * 0.72, '#3d8aa6');
    disc(u, v, r * 0.4, '#58a4bb');
    disc(u, v, r * 0.14, '#c9c5b6');
  }

  function sewagePlant(powered) {
    lawn(2);
    patch(-0.92, -0.92, 0.92, 0.5, '#b6b1a1');
    clarifier(-0.46, -0.48, 0.38);
    clarifier(0.42, -0.5, 0.34);
    // Belebungsbecken mit Luftblasen
    for (const v of [-0.02, 0.24]) {
      patch(-0.86, v - 0.12, 0.14, v + 0.1, '#d3cebf');
      patch(-0.83, v - 0.095, 0.11, v + 0.075, '#4c7d74');
      for (let k = 0; k < 36; k++) {
        const [x, y] = iso(between(-0.8, 0.08), between(v - 0.07, v + 0.05));
        dot(x, y, between(0.4, 1.1), 'rgba(220,240,232,.75)');
      }
    }
    // Schilfbeet als letzte Reinigungsstufe
    patch(-0.9, 0.56, 0.0, 0.92, '#47705a');
    raised();
    for (const [u, v] of [[-0.46, -0.48], [0.42, -0.5]]) {
      line(iso(u, v, 3), iso(u + 0.34, v - 0.04, 3), '#e6e2d4', 2);
      cylinder(u, v, 0.035, 5, [196, 192, 180], { shadow: false });
    }
    block(0.55, 0.2, 0.52, 0.46, 15, [234, 232, 224],
      { floors: 2, columns: 4, powered, wide: 0.6, tall: 0.6, frame: [60, 120, 150] }, { deco: false });
    panelRoof(0.55, 0.2, 0.48, 0.42, 15.5, 3);
    pipe([[0.12, -0.02, 3], [0.32, -0.02, 3], [0.32, 0.2, 3]], [72, 140, 176], 2);
    reeds(-0.45, 0.74, 120, 0.17);
    reeds(-0.68, 0.72, 50, 0.12);
    for (const u of [0.24, 0.52, 0.8]) tree(u, 0.76, 0.62);
    label(...iso(0.55, 0.46, 12), 'KLÄRWERK', hex('#1d6784'));
  }

  function container(u, v, color) {
    box(u, v, 0.2, 0.13, 7, color, { shadow: false, roof: color.map((c) => c * 0.7), deco: false });
    const b = { u, v, w: 0.2, d: 0.13 };
    wallRect(b, 'L', 0.18, 0.82, 4.4, 5.6, 'rgba(255,255,255,.75)');
  }

  function recyclingYard(powered) {
    stone(2, '#aca798');
    patch(-0.97, 0.7, 0.97, 0.97, '#6d9a46');
    path([[-0.97, 0.56], [0.97, 0.56]], 0.015, '#e8c93f');
    raised();
    for (let u = -0.75; u < 0.9; u += 0.4) tree(u, 0.85, 0.6);
    const hall = { u: -0.28, v: -0.52, w: 1.2, d: 0.62, h: 17 };
    block(hall.u, hall.v, hall.w, hall.d, hall.h, [206, 214, 196],
      { from: 9, floors: 1, columns: 7, powered, wide: 0.72, tall: 0.7 }, { deco: false });
    for (const t of [0.08, 0.4, 0.72]) wallRect(hall, 'L', t, t + 0.2, 0, 8, '#3c4a3e');
    greenRoof(hall.u, hall.v, hall.w, hall.d, hall.h);
    // Förderband zur Sortierung
    line(iso(0.38, -0.5, 14), iso(0.72, -0.2, 3), '#5e666c', 3.2);
    line(iso(0.38, -0.5, 14), iso(0.72, -0.2, 3), '#d9a62c', 1.2);
    // Sammelcontainer
    const colors = [[46, 110, 196], [232, 190, 40], [60, 134, 72], [140, 96, 60], [120, 128, 134]];
    for (let k = 0; k < 5; k++) container(-0.7 + k * 0.27, 0.02, colors[k]);
    // Gepresste Ballen
    for (let k = 0; k < 16; k++) {
      const u = -0.76 + (k % 6) * 0.14, v = 0.3 + Math.floor(k / 6) * 0.1;
      box(u, v, 0.11, 0.08, 4 + (k % 3), pick([[188, 168, 120], [150, 176, 196], [178, 184, 188], [206, 196, 150]]), { shadow: false, deco: false });
    }
    box(0.5, 0.26, 0.26, 0.12, 7, [46, 140, 96], { z: 1.2, shadow: false, deco: false });
    box(0.68, 0.26, 0.09, 0.12, 6, [236, 238, 232], { z: 1.2, shadow: false, deco: false });
    recycleSign(...iso(-0.28, -0.2, 14), 7);
    people(0.1, 0.4, 0.4, 0.5, 3);
  }

  function wasteEnergy(powered) {
    stone(2, '#a8a396');
    patch(-0.97, 0.66, 0.97, 0.97, '#6d9a46');
    raised();
    chimney(0.66, -0.62, 66, { radius: 0.055, color: hex('#dfe3e6'), smoke: powered ? 'steam' : null, puff: 0.95 });
    block(-0.2, -0.34, 1.02, 0.72, 29, [196, 204, 210], null, { deco: false });
    const main = { u: -0.2, v: -0.34, w: 1.02, d: 0.72 };
    for (let t = 0.04; t < 0.99; t += 0.075) {
      line(onWall(main, 'L', t, 2), onWall(main, 'L', t + 0.03, 27), 'rgba(90,106,120,.6)', 1.4);
    }
    wallRect(main, 'L', 0.34, 0.66, 8, 22, powered ? '#8fc4d6' : '#45525e');
    if (powered) glow(main, 'L', 0.35, 0.65, 8.5, 21.5, '#ffdca0');
    greenRoof(-0.2, -0.34, 1.02, 0.72, 29);
    block(0.5, 0.0, 0.34, 0.44, 16, [112, 126, 138], { floors: 2, columns: 3, powered, wide: 0.6, tall: 0.55 });
    box(-0.34, 0.2, 0.5, 0.2, 9, [160, 168, 174]);
    for (const t of [0.1, 0.55]) wallRect({ u: -0.34, v: 0.2, w: 0.5, d: 0.2 }, 'L', t, t + 0.32, 0, 7, '#363e46');
    for (const [u, v] of [[-0.46, 0.44], [0.2, 0.5]]) {
      box(u, v, 0.22, 0.11, 6, [60, 134, 72], { z: 1.2, shadow: false, deco: false });
      box(u + 0.15, v, 0.08, 0.11, 5, [236, 238, 232], { z: 1.2, shadow: false, deco: false });
    }
    for (const u of [-0.8, -0.5, 0.5, 0.8]) tree(u, 0.82, 0.62);
    label(...iso(0.5, 0.24, 22), 'WÄRME', hex('#8a4b1f'));
  }

  function verticalFarm(powered) {
    stone(1, '#c6c1b2');
    patch(-0.47, 0.34, 0.47, 0.47, '#6d9a46');
    raised();
    bush(-0.36, 0.4);
    const w = 0.52, d = 0.44, floors = 9, storey = 7.2;
    box(0, -0.06, w + 0.08, d + 0.08, 4, [216, 212, 202], { deco: false });
    for (let f = 0; f < floors; f++) {
      const z = 4 + f * storey;
      const b = { u: 0, v: -0.06, w, d, z };
      box(0, -0.06, w, d, storey - 1.4, [150, 196, 190], { z, shadow: f === 0, deco: false });
      for (const side of ['L', 'R']) {
        wallRect(b, side, 0.03, 0.97, z + 0.8, z + storey - 2, side === 'L' ? '#b8e4da' : '#7fb2aa');
        for (let t = 0.1; t < 0.95; t += 0.09) {
          const [x, y] = onWall(b, side, t, z + 2);
          dot(x, y, between(1.1, 2), pick(['#3f8a3a', '#61a84a', '#2f7030', '#86bd52']));
        }
        if (powered) glow(b, side, 0.05, 0.95, z + 1.2, z + storey - 2.4, f % 3 ? 'rgba(220,130,240,.6)' : 'rgba(255,170,220,.6)');
      }
      box(0, -0.06, w + 0.03, d + 0.03, 1.4, [240, 242, 238], { z: z + storey - 1.4, shadow: false, deco: false });
    }
    K.castBox(0, -0.06, w, d, floors * storey, 4);
    const top = 4 + floors * storey;
    panelRoof(0, -0.06, w - 0.04, d - 0.04, top + 1, 4);
    people(-0.3, 0.22, 0.3, 0.3, 4);
    tree(0.38, 0.38, 0.6);
  }

  function campus(powered) {
    lawn(2);
    path([[-0.97, 0.36], [0.0, 0.3], [0.97, 0.52]], 0.15, '#d6d0bf');
    path([[0.02, -0.97], [0.0, 0.3]], 0.12, '#d6d0bf');
    disc(0.5, 0.72, 0.2, '#cfc8b4');
    disc(0.5, 0.72, 0.165, '#4793ad');
    raised();
    tree(-0.86, -0.86, 0.75);
    const timber = [190, 140, 92];
    const glazing = { floors: 3, columns: 6, powered, wide: 0.72, tall: 0.62, frame: [112, 78, 50] };
    block(-0.5, -0.42, 0.74, 0.62, 25, timber, glazing, { deco: false });
    greenRoof(-0.5, -0.42, 0.74, 0.62, 25);
    block(0.46, -0.5, 0.66, 0.46, 33, [226, 232, 232], { ...glazing, floors: 4, frame: [90, 120, 130] }, { deco: false });
    panelRoof(0.46, -0.5, 0.62, 0.42, 33.6, 3.5);
    block(0.52, 0.04, 0.54, 0.36, 15, timber, { ...glazing, floors: 2, columns: 4 }, { deco: false });
    greenRoof(0.52, 0.04, 0.54, 0.36, 15);
    // Solarbaum und kleines Windrad
    for (const [u, v] of [[-0.62, 0.62], [-0.34, 0.74]]) {
      line(iso(u, v), iso(u, v, 12), '#7b858c', 1.4);
      panelRoof(u, v, 0.2, 0.2, 12, 3);
    }
    const [x, y] = iso(-0.8, 0.14, 0);
    line([x, y], [x, y - 24], '#e8ecee', 1.4);
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3 + 0.4;
      line([x, y - 24], [x + Math.cos(a) * 9, y - 24 + Math.sin(a) * 9], '#f4f6f7', 1.6);
    }
    for (const [u, v] of [[-0.14, 0.64], [0.14, 0.82], [0.84, 0.4], [-0.82, 0.84]]) tree(u, v, 0.68);
    people(-0.5, 0.28, 0.5, 0.42, 7);
    label(...iso(-0.5, -0.1, 20), 'UMWELT-CAMPUS', hex('#2f6e47'));
  }

  function hydrogenWorks(powered) {
    gravel(2);
    patch(-0.97, 0.7, 0.97, 0.97, '#6d9a46');
    raised();
    const wall = [230, 236, 240];
    block(-0.4, -0.46, 0.92, 0.5, 19, wall, { floors: 2, columns: 7, powered, wide: 0.55, tall: 0.55, frame: [44, 110, 170] }, { deco: false });
    panelRoof(-0.4, -0.46, 0.86, 0.44, 19.5, 3);
    // Kugeltanks auf Stützen
    for (const [u, v] of [[0.52, -0.5], [0.6, 0.04]]) {
      for (const du of [-0.13, 0.13]) line(iso(u + du, v + 0.08), iso(u + du * 0.6, v, 12), '#6b747c', 1.4);
      const [x, y] = iso(u, v, 16);
      const g = K.ctx.createRadialGradient(x - 5, y - 6, 1, x, y, 15);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.6, '#dbe3e9');
      g.addColorStop(1, '#8d9aa5');
      K.castBlob(u, v, 14, 16);
      dot(x, y, 13.5, g);
      ellipse(x, y + 1, 13.5, 3.4, 'rgba(50,130,200,.75)');
    }
    for (let k = 0; k < 3; k++) {
      const v = 0.04 + k * 0.17;
      line(iso(-0.72, v, 6), iso(-0.12, v, 6), '#8996a0', 10);
      line(iso(-0.72, v, 7), iso(-0.12, v, 7), '#e9eef1', 6.5);
      line(iso(-0.62, v, 7), iso(-0.5, v, 7), '#2f7fc4', 6.5);
    }
    pipe([[-0.1, 0.21, 6], [0.16, 0.21, 6], [0.16, -0.5, 6], [0.4, -0.5, 6]], [52, 128, 196], 2.4);
    pipe([[0.16, 0.04, 6], [0.46, 0.04, 6]], [52, 128, 196], 2.2);
    if (powered) {
      const [x, y] = iso(-0.7, -0.5, 24);
      K.emit({ x, y, seed: 0.4, tone: 'steam', size: 0.6 });
    }
    label(...iso(0.5, 0.42, 14), 'H₂', hex('#1f66ac'));
    for (const u of [-0.75, -0.45, 0.35, 0.7]) tree(u, 0.84, 0.58);
  }

  Object.assign(root.Art.civic, {
    [T.BIKE]: bikeStation,
    [T.ECHARGE]: chargingPark,
    [T.SUBSTATION]: subwayEntrance,
    [T.OFFSHORE]: offshoreWind,
    [T.HYDRO]: hydroPlant,
    [T.GEOTHERMAL]: geothermal,
    [T.BIOGAS]: biogas,
    [T.STORAGE]: batteryStorage,
    [T.SEWAGE]: sewagePlant,
    [T.RECYCLING]: recyclingYard,
    [T.WTE]: wasteEnergy,
    [T.VFARM]: verticalFarm,
    [T.CAMPUS]: campus,
    [T.HYDROGEN]: hydrogenWorks
  });

  root.ArtEco = { OFFSHORE_HUBS };
})(window);
