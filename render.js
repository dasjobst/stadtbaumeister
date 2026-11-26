/* Stadtbaumeister – isometrische Darstellung auf dem Canvas */
(function (root) {
  'use strict';
  const Sim = root.Sim;
  const { T, TERRAIN } = Sim;

  const HW = 32; // halbe Kachelbreite
  const HH = 16; // halbe Kachelhöhe

  const ZONE_STYLE = {
    [T.RES]: { fill: 'rgba(72, 200, 90, .42)', line: '#2f8f3e', letter: 'W' },
    [T.COM]: { fill: 'rgba(70, 140, 240, .42)', line: '#2661b8', letter: 'G' },
    [T.IND]: { fill: 'rgba(240, 190, 40, .45)', line: '#a87d06', letter: 'I' }
  };

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
    return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
  }

  function createRenderer(canvas) {
    const screenCtx = canvas.getContext('2d');
    let ctx = screenCtx;     // zeigt beim Erzeugen eines Bildbausteins auf dessen Canvas
    let emitters = null;     // Schornsteine des Bausteins, der gerade entsteht
    const sprites = new Map();
    let spriteScale = 1;
    const cam = { x: 0, y: Sim.SIZE * HH, zoom: 0.85 };
    let width = 0, height = 0, dpr = 1;

    function resize() {
      dpr = window.devicePixelRatio || 1;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const toScreen = (wx, wy) => [(wx - cam.x) * cam.zoom + width / 2, (wy - cam.y) * cam.zoom + height / 2];
    const toWorld = (sx, sy) => [(sx - width / 2) / cam.zoom + cam.x, (sy - height / 2) / cam.zoom + cam.y];

    function tileAt(sx, sy) {
      const [wx, wy] = toWorld(sx, sy);
      const a = wx / HW, b = wy / HH;
      return [Math.floor((a + b) / 2), Math.floor((b - a) / 2)];
    }

    function centerOn(x, y) {
      cam.x = (x - y) * HW;
      cam.y = (x + y + 1) * HH;
    }

    /* ---------- Zeichen-Bausteine. (cx, cy) ist immer die Mitte der Kachel ---------- */
    function poly(points, fill, stroke) {
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      for (let k = 1; k < points.length; k++) ctx.lineTo(points[k][0], points[k][1]);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
    }

    function diamond(cx, cy, scale, fill, stroke) {
      poly([[cx, cy - HH * scale], [cx + HW * scale, cy], [cx, cy + HH * scale], [cx - HW * scale, cy]], fill, stroke);
    }

    // Punkt innerhalb einer Kachel: u und v laufen von -0.5 bis 0.5
    const iso = (cx, cy, u, v, z = 0) => [cx + (u - v) * HW, cy + (u + v) * HH - z];

    function box(cx, cy, u, v, w, d, h, color, z = 0) {
      const u0 = u - w / 2, u1 = u + w / 2, v0 = v - d / 2, v1 = v + d / 2;
      const top = z + h;
      poly([iso(cx, cy, u0, v1, z), iso(cx, cy, u1, v1, z), iso(cx, cy, u1, v1, top), iso(cx, cy, u0, v1, top)], shade(color, 0.78));
      poly([iso(cx, cy, u1, v1, z), iso(cx, cy, u1, v0, z), iso(cx, cy, u1, v0, top), iso(cx, cy, u1, v1, top)], shade(color, 0.6));
      poly([iso(cx, cy, u0, v0, top), iso(cx, cy, u1, v0, top), iso(cx, cy, u1, v1, top), iso(cx, cy, u0, v1, top)], shade(color, 1.05));
    }

    // Fensterreihen auf den beiden sichtbaren Seiten
    function windows(cx, cy, u, v, w, d, h, rows, color) {
      ctx.fillStyle = color;
      const u1 = u + w / 2, v1 = v + d / 2;
      for (let r = 0; r < rows; r++) {
        const z = 4 + r * ((h - 6) / rows);
        for (let k = 0; k < 3; k++) {
          const a = u - w / 2 + w * (0.12 + k * 0.3), b = a + w * 0.18;
          poly([iso(cx, cy, a, v1, z), iso(cx, cy, b, v1, z), iso(cx, cy, b, v1, z + 4), iso(cx, cy, a, v1, z + 4)], color);
          const e = v - d / 2 + d * (0.12 + k * 0.3), f = e + d * 0.18;
          poly([iso(cx, cy, u1, e, z), iso(cx, cy, u1, f, z), iso(cx, cy, u1, f, z + 4), iso(cx, cy, u1, e, z + 4)], color);
        }
      }
    }

    function gableRoof(cx, cy, u, v, w, d, base, rise, color) {
      const u0 = u - w / 2, u1 = u + w / 2, v0 = v - d / 2, v1 = v + d / 2;
      const r0 = iso(cx, cy, u0, v, base + rise), r1 = iso(cx, cy, u1, v, base + rise);
      poly([iso(cx, cy, u0, v0, base), iso(cx, cy, u1, v0, base), r1, r0], shade(color, 0.85));
      poly([iso(cx, cy, u1, v0, base), iso(cx, cy, u1, v1, base), r1], shade(color, 0.62));
      poly([iso(cx, cy, u0, v1, base), iso(cx, cy, u1, v1, base), r1, r0], shade(color, 1.08));
    }

    function tree(cx, cy, u, v, size) {
      const [x, y] = iso(cx, cy, u, v);
      ctx.fillStyle = '#6b4a2b';
      ctx.fillRect(x - 1, y - 5 * size, 2, 5 * size);
      poly([[x, y - 19 * size], [x + 6 * size, y - 4 * size], [x - 6 * size, y - 4 * size]], '#2f7a3a');
      poly([[x, y - 19 * size], [x + 6 * size, y - 4 * size], [x, y - 4 * size]], '#256530');
    }

    function smoke(x, y, time, seed, dark) {
      for (let k = 0; k < 3; k++) {
        const p = (time / 2600 + k / 3 + seed / 256) % 1;
        ctx.fillStyle = `rgba(${dark},${dark},${dark},${0.45 * (1 - p)})`;
        ctx.beginPath();
        ctx.arc(x + p * 14, y - p * 26, 2.5 + p * 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Der Rauch ist animiert und wird deshalb nur vorgemerkt
    function chimney(cx, cy, u, v, h, seed, dark, active) {
      box(cx, cy, u, v, 0.1, 0.1, h, '#a8665a');
      if (active) {
        const [x, y] = iso(cx, cy, u, v, h);
        emitters.push({ x: x - cx, y: y - cy, seed, dark });
      }
    }

    /* ---------- Bildbausteine: Unbewegtes wird nur einmal gezeichnet ---------- */
    const SPRITE_W = 72, SPRITE_H = 160, SPRITE_X = 36, SPRITE_Y = 134;

    function stamp(key, cx, cy, time, paint) {
      let sprite = sprites.get(key);
      if (!sprite) {
        const image = document.createElement('canvas');
        image.width = SPRITE_W * spriteScale;
        image.height = SPRITE_H * spriteScale;
        sprite = { image, emitters: [] };
        ctx = image.getContext('2d');
        ctx.setTransform(spriteScale, 0, 0, spriteScale, SPRITE_X * spriteScale, SPRITE_Y * spriteScale);
        ctx.lineWidth = 1;
        emitters = sprite.emitters;
        paint(0, 0);
        ctx = screenCtx;
        emitters = null;
        sprites.set(key, sprite);
      }
      ctx.drawImage(sprite.image, cx - SPRITE_X, cy - SPRITE_Y, SPRITE_W, SPRITE_H);
      for (const e of sprite.emitters) smoke(cx + e.x, cy + e.y, time, e.seed, e.dark);
    }

    // Wenige Spielarten reichen und halten die Zahl der Bausteine klein
    const look = (v) => (v & 15) * 17;

    function house(cx, cy, u, v, wall, roof) {
      box(cx, cy, u, v, 0.3, 0.26, 9, wall);
      gableRoof(cx, cy, u, v, 0.32, 0.28, 9, 8, roof);
    }

    /* ---------- Gebäude ---------- */
    function drawZone(cx, cy, type, level, v, powered) {
      const style = ZONE_STYLE[type];
      if (!level) {
        diamond(cx, cy, 0.92, style.fill, style.line);
        ctx.fillStyle = style.line;
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(style.letter, cx, cy + 1);
        return;
      }
      diamond(cx, cy, 0.94, type === T.RES ? '#8fbf6a' : '#b4b4ae');

      const lit = powered ? '#ffe9a0' : '#4a5260';
      if (type === T.RES) {
        const roofs = ['#c4503c', '#a8432f', '#7d5a8c', '#4f6f8f'];
        const walls = ['#f1e4c8', '#e9d3b0', '#f4efe4', '#d9c2a6'];
        if (level === 1) {
          house(cx, cy, -0.18, -0.16, walls[v % 4], roofs[(v >> 2) % 4]);
          tree(cx, cy, 0.28, -0.22, 0.65);
          house(cx, cy, 0.14, 0.18, walls[(v >> 4) % 4], roofs[(v >> 6) % 4]);
        } else if (level === 2) {
          const wall = ['#e0b48c', '#d8c3a0', '#c99a86', '#e6d9c3'][v % 4];
          box(cx, cy, -0.1, -0.12, 0.62, 0.38, 24, wall);
          windows(cx, cy, -0.1, -0.12, 0.62, 0.38, 24, 3, lit);
          box(cx, cy, 0.08, 0.22, 0.46, 0.28, 17, wall);
          windows(cx, cy, 0.08, 0.22, 0.46, 0.28, 17, 2, lit);
        } else {
          const wall = ['#e8dccb', '#c7d3d8', '#d9b8a0', '#cfc9bd'][v % 4];
          const h = 52 + (v % 14);
          box(cx, cy, 0, 0, 0.62, 0.62, h, wall);
          windows(cx, cy, 0, 0, 0.62, 0.62, h, 7, lit);
          box(cx, cy, 0, 0, 0.3, 0.3, 7, '#8d8f94', h);
        }
      } else if (type === T.COM) {
        const glass = ['#6f9fd8', '#57b3c4', '#8a8fd0', '#78a8b8'][v % 4];
        if (level === 1) {
          box(cx, cy, 0, 0, 0.66, 0.5, 12, '#e8e2d4');
          windows(cx, cy, 0, 0, 0.66, 0.5, 12, 1, lit);
          box(cx, cy, 0, 0, 0.7, 0.54, 3, ['#d9534f', '#3f8fd0', '#e69b2e', '#4aa564'][(v >> 3) % 4], 12);
        } else if (level === 2) {
          box(cx, cy, 0, 0, 0.66, 0.66, 32, glass);
          windows(cx, cy, 0, 0, 0.66, 0.66, 32, 4, lit);
        } else {
          const h = 66 + (v % 22);
          box(cx, cy, 0, 0, 0.64, 0.64, h * 0.7, glass);
          windows(cx, cy, 0, 0, 0.64, 0.64, h * 0.7, 7, lit);
          box(cx, cy, 0, 0, 0.44, 0.44, h * 0.3, glass, h * 0.7);
          windows(cx, cy, 0, 0, 0.44, 0.44, h * 0.3, 3, lit);
          const [x, y] = iso(cx, cy, 0, 0, h);
          ctx.fillStyle = '#555';
          ctx.fillRect(x - 0.7, y - 14, 1.4, 14);
        }
      } else {
        const hall = ['#b8a58a', '#9fa7a2', '#b59a8f', '#a9a596'][v % 4];
        if (level >= 2) chimney(cx, cy, -0.26, -0.26, 36, v, 90, powered);
        if (level >= 3) chimney(cx, cy, -0.04, -0.3, 44, v + 90, 90, powered);
        box(cx, cy, 0.04, -0.04, 0.6, 0.4, 10 + level * 4, hall);
        windows(cx, cy, 0.04, -0.04, 0.6, 0.4, 10 + level * 4, 1, lit);
        if (level === 1) chimney(cx, cy, -0.22, 0.24, 20, v, 130, powered);
        else box(cx, cy, 0.14, 0.28, 0.4, 0.22, 9, '#8f8a7c');
      }
    }

    function drawService(cx, cy, type) {
      diamond(cx, cy, 0.94, '#bcbab2');
      if (type === T.COAL) {
        chimney(cx, cy, -0.24, -0.22, 50, 0, 60, true);
        chimney(cx, cy, 0.02, -0.28, 50, 120, 60, true);
        box(cx, cy, 0.06, 0.08, 0.66, 0.46, 22, '#7d7f86');
        windows(cx, cy, 0.06, 0.08, 0.66, 0.46, 22, 2, '#ffd36b');
        box(cx, cy, -0.24, 0.3, 0.2, 0.16, 5, '#33322f');
      } else if (type === T.POLICE) {
        box(cx, cy, 0, 0, 0.64, 0.54, 20, '#4467b0');
        windows(cx, cy, 0, 0, 0.64, 0.54, 20, 2, '#e8f1ff');
        label(cx, cy - 34, 'POLIZEI', '#1d3a78');
      } else if (type === T.FIRE) {
        box(cx, cy, -0.18, -0.2, 0.2, 0.2, 36, '#c0392b');
        box(cx, cy, 0.04, 0.06, 0.62, 0.48, 18, '#d6483a');
        windows(cx, cy, 0.04, 0.06, 0.62, 0.48, 18, 1, '#f5e6d3');
        label(cx, cy - 42, 'FEUERWEHR', '#8f231a');
      } else if (type === T.SCHOOL) {
        box(cx, cy, 0, 0.02, 0.7, 0.44, 18, '#e3b04b');
        windows(cx, cy, 0, 0.02, 0.7, 0.44, 18, 2, '#fff7df');
        gableRoof(cx, cy, 0, 0.02, 0.72, 0.46, 18, 10, '#8c4b33');
        label(cx, cy - 36, 'SCHULE', '#6d4a0c');
      }
    }

    function drawWindmill(cx, cy, time, v) {
      poly([[cx - 2.5, cy + 2], [cx + 2.5, cy + 2], [cx + 1, cy - 46], [cx - 1, cy - 46]], '#f2f4f5', '#a9b0b5');
      const turn = time / 380 + v;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = turn + (k * Math.PI * 2) / 3;
        ctx.moveTo(cx, cy - 46);
        ctx.lineTo(cx + Math.cos(a) * 20, cy - 46 + Math.sin(a) * 20);
      }
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.lineCap = 'butt';
      ctx.fillStyle = '#667077';
      ctx.beginPath();
      ctx.arc(cx, cy - 46, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    function label(x, y, text, color) {
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(text).width + 6;
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      ctx.fillRect(x - w / 2, y - 6, w, 12);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y + 0.5);
    }

    function drawForest(cx, cy, v) {
      tree(cx, cy, -0.2, -0.22, 0.9 + (v % 3) * 0.1);
      tree(cx, cy, 0.24, -0.1, 0.8);
      tree(cx, cy, -0.12, 0.22, 0.75 + (v % 4) * 0.08);
      if (v % 2) tree(cx, cy, 0.18, 0.26, 0.7);
    }

    function drawPark(cx, cy, v) {
      diamond(cx, cy, 0.94, '#74c25c');
      if (v % 3 === 0) {
        ctx.fillStyle = '#6cc0e6';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 2, 13, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        poly([iso(cx, cy, -0.45, -0.05), iso(cx, cy, 0.45, -0.05), iso(cx, cy, 0.45, 0.07), iso(cx, cy, -0.45, 0.07)], '#e2d2a4');
      }
      tree(cx, cy, -0.25, -0.2, 0.85);
      tree(cx, cy, 0.25, -0.25, 0.7);
      tree(cx, cy, -0.22, 0.28, 0.65);
      tree(cx, cy, 0.28, 0.2, 0.8);
    }

    // Welche der vier Nachbarfelder sind Straße? (als Bitmuster)
    function roadLinks(s, i) {
      const n = s.size, x = i % n, y = (i / n) | 0;
      const road = (ax, ay) => ax >= 0 && ay >= 0 && ax < n && ay < n && s.type[ay * n + ax] === T.ROAD;
      return (road(x + 1, y) ? 1 : 0) | (road(x - 1, y) ? 2 : 0) | (road(x, y + 1) ? 4 : 0) | (road(x, y - 1) ? 8 : 0);
    }

    function drawRoad(cx, cy, links, bridge) {
      if (bridge) box(cx, cy, 0, 0, 0.92, 0.92, 3, '#a79c8a');
      const z = bridge ? 3 : 0;
      diamond(cx, cy - z, 1.02, bridge ? '#6f7075' : '#77777c');
      const arms = [[links & 1, 0.5, 0], [links & 2, -0.5, 0], [links & 4, 0, 0.5], [links & 8, 0, -0.5]];
      ctx.strokeStyle = '#e9e4c8';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (const [on, u, v] of arms) {
        if (!on) continue;
        const [ax, ay] = iso(cx, cy, 0, 0, z);
        const [bx, by] = iso(cx, cy, u, v, z);
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
    }

    const GRASS = ['#7db85a', '#79b356', '#82bd5f', '#76af55'];
    const WATER = [-2, -1, 0, 1, 2].map((k) => shade('#3f8fcf', 1 + k * 0.022));

    // Alle Bodenkacheln gleicher Farbe in einem Rutsch füllen
    function drawGround(s, time, visible) {
      const n = s.size;
      const batches = new Map();
      const glints = [];
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const cx = (x - y) * HW, cy = (x + y + 1) * HH;
          if (!visible(cx, cy)) continue;
          const i = y * n + x, v = s.variant[i];
          let color = GRASS[v % 4];
          if (s.terrain[i] === TERRAIN.WATER) {
            const wave = Math.sin(time / 900 + x * 0.7 + y * 0.4);
            color = WATER[Math.round(wave * 2) + 2];
            if (v % 5 === 0) glints.push(cx - 7 + wave * 4, cy + (v % 7) - 3);
          }
          let path = batches.get(color);
          if (!path) batches.set(color, (path = new Path2D()));
          path.moveTo(cx, cy - HH * 1.04);
          path.lineTo(cx + HW * 1.04, cy);
          path.lineTo(cx, cy + HH * 1.04);
          path.lineTo(cx - HW * 1.04, cy);
          path.closePath();
        }
      }
      for (const [color, path] of batches) {
        ctx.fillStyle = color;
        ctx.fill(path);
      }
      ctx.fillStyle = 'rgba(255,255,255,.3)';
      for (let k = 0; k < glints.length; k += 2) ctx.fillRect(glints[k], glints[k + 1], 10, 1);
    }

    function drawRubble(cx, cy, v) {
      diamond(cx, cy, 0.92, '#8d7f6d');
      for (let k = 0; k < 6; k++) {
        const u = (((v * (k + 3)) % 17) / 17 - 0.5) * 0.65;
        const w = (((v * (k + 7)) % 23) / 23 - 0.5) * 0.65;
        box(cx, cy, u, w, 0.14, 0.12, 2 + ((v + k) % 5), k % 2 ? '#6a625a' : '#928a80');
      }
    }

    function drawFlames(cx, cy, time, seed) {
      for (let k = 0; k < 5; k++) {
        const x = cx + (k - 2) * 8, y = cy + (k % 2) * 5;
        const h = 18 + Math.sin(time / 110 + k * 2 + seed) * 7;
        poly([[x - 6, y], [x, y - h], [x + 6, y]], '#f2641f');
        poly([[x - 3, y], [x, y - h * 0.55], [x + 3, y]], '#ffd23f');
      }
      smoke(cx, cy - 22, time, seed, 50);
    }

    function drawNoPower(cx, cy, time) {
      if (Math.floor(time / 550) % 2) return;
      const y = cy - 20;
      ctx.fillStyle = 'rgba(30,30,30,.75)';
      ctx.beginPath();
      ctx.arc(cx, y, 8, 0, Math.PI * 2);
      ctx.fill();
      poly([[cx + 2, y - 6], [cx - 4, y + 1], [cx, y + 1], [cx - 2, y + 6], [cx + 4, y - 1], [cx, y - 1]], '#ffd400');
    }

    function overlayColor(s, i, overlay) {
      const type = s.type[i];
      const heat = (v, rgb) => (v > 0.02 ? `rgba(${rgb},${Math.min(0.85, 0.12 + v * 0.75)})` : null);
      if (overlay === 'power') {
        if (type === T.NONE || type === T.RUBBLE || type === T.ROAD || type === T.PARK) return null;
        if (Sim.BUILDINGS[type].power) return 'rgba(255,255,255,.7)';
        return s.powered[i] ? 'rgba(60,220,90,.65)' : 'rgba(230,50,40,.75)';
      }
      if (s.terrain[i] === TERRAIN.WATER) return null;
      if (overlay === 'pollution') return heat(s.pollution[i], '120,60,20');
      if (overlay === 'crime') return heat(s.crime[i], '200,20,60');
      if (overlay === 'value') {
        const v = s.value[i];
        return `rgba(${Math.round(255 * (1 - v))},${Math.round(80 + 170 * v)},60,.6)`;
      }
      const cover = overlay === 'police' ? s.police : overlay === 'fire' ? s.fire : overlay === 'school' ? s.school : null;
      if (cover) return cover[i] ? 'rgba(90,150,255,.45)' : 'rgba(20,20,30,.3)';
      return null;
    }

    /* ---------- Gesamtbild ---------- */
    function draw(s, view, time) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#1d2b3a';
      ctx.fillRect(0, 0, width, height);
      ctx.translate(width / 2, height / 2);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);
      ctx.lineWidth = 1;

      // Beim Hineinzoomen die Bausteine schärfer neu erzeugen
      const wantedScale = Math.max(1, Math.min(3, Math.ceil(cam.zoom * dpr)));
      if (wantedScale !== spriteScale) {
        spriteScale = wantedScale;
        sprites.clear();
      }

      const n = s.size;
      const [left, top] = toWorld(0, 0);
      const [right, bottom] = toWorld(width, height);
      const visible = (cx, cy) => cx > left - HW && cx < right + HW && cy > top - HH && cy < bottom + 130;

      // Erdkante unter der Karte
      const L = [-n * HW, n * HH], B = [0, 2 * n * HH], R = [n * HW, n * HH];
      poly([L, B, [B[0], B[1] + 24], [L[0], L[1] + 24]], '#6e5136');
      poly([B, R, [R[0], R[1] + 24], [B[0], B[1] + 24]], '#573f2a');

      // Boden zuerst, damit er keine Gebäude überdeckt
      drawGround(s, time, visible);

      // Objekte von hinten nach vorne
      for (let sum = 0; sum <= 2 * (n - 1); sum++) {
        for (let x = Math.max(0, sum - n + 1); x <= Math.min(n - 1, sum); x++) {
          const y = sum - x, i = y * n + x;
          const cx = (x - y) * HW, cy = (sum + 1) * HH;
          if (!visible(cx, cy)) continue;
          const type = s.type[i], v = look(s.variant[i]);

          if (type === T.NONE) {
            if (s.terrain[i] === TERRAIN.FOREST) stamp(`forest:${v}`, cx, cy, time, (a, b) => drawForest(a, b, v));
          } else if (type === T.ROAD) {
            const links = roadLinks(s, i), bridge = s.terrain[i] === TERRAIN.WATER;
            stamp(`road:${links}:${bridge}`, cx, cy, time, (a, b) => drawRoad(a, b, links, bridge));
            const cars = view.cars.get(i);
            if (cars) {
              for (const car of cars) {
                box(cx, cy, car.u, car.v, car.alongU ? 0.16 : 0.09, car.alongU ? 0.09 : 0.16, 4, car.color, 1);
              }
            }
          } else if (Sim.isZone(type)) {
            const level = s.level[i], on = s.powered[i];
            stamp(`zone:${type}:${level}:${v}:${on}`, cx, cy, time, (a, b) => drawZone(a, b, type, level, v, on));
          } else if (type === T.PARK) stamp(`park:${v}`, cx, cy, time, (a, b) => drawPark(a, b, v));
          else if (type === T.RUBBLE) stamp(`rubble:${v}`, cx, cy, time, (a, b) => drawRubble(a, b, v));
          else if (type === T.WIND) {
            diamond(cx, cy, 0.94, '#8cbd68');
            drawWindmill(cx, cy, time, s.variant[i]);
          } else {
            stamp(`service:${type}`, cx, cy, time, (a, b) => drawService(a, b, type));
            if (type === T.POLICE) {
              box(cx, cy, 0, 0, 0.18, 0.18, 5, Math.floor(time / 450) % 2 ? '#7ec8ff' : '#2b5fd0', 20);
            }
          }

          if (s.burning[i]) drawFlames(cx, cy, time, s.variant[i]);
          const needsPower = Sim.isZone(type) || type === T.POLICE || type === T.FIRE || type === T.SCHOOL;
          if (needsPower && !s.powered[i] && !s.burning[i]) drawNoPower(cx, cy, time);
        }
      }

      if (view.overlay !== 'none') {
        for (let y = 0; y < n; y++) {
          for (let x = 0; x < n; x++) {
            const color = overlayColor(s, y * n + x, view.overlay);
            if (!color) continue;
            const cx = (x - y) * HW, cy = (x + y + 1) * HH;
            if (visible(cx, cy)) diamond(cx, cy, 0.96, color);
          }
        }
      }

      // Einzugsbereich beim Platzieren von Wachen und Schulen
      if (view.radius) {
        const { x, y, r } = view.radius;
        ctx.fillStyle = 'rgba(120,180,255,.2)';
        for (let ty = Math.max(0, y - r); ty <= Math.min(n - 1, y + r); ty++) {
          for (let tx = Math.max(0, x - r); tx <= Math.min(n - 1, x + r); tx++) {
            if (Math.hypot(tx - x, ty - y) <= r + 0.5) diamond((tx - ty) * HW, (tx + ty + 1) * HH, 1, ctx.fillStyle);
          }
        }
      }

      for (const cell of view.preview) {
        const cx = (cell.x - cell.y) * HW, cy = (cell.x + cell.y + 1) * HH;
        ctx.lineWidth = 1.5;
        diamond(cx, cy, 0.96,
          cell.ok ? 'rgba(255,255,255,.35)' : 'rgba(255,60,40,.4)',
          cell.ok ? '#ffffff' : '#ff3c28');
      }

      for (const marker of view.markers) {
        const cx = (marker.x - marker.y) * HW, cy = (marker.x + marker.y + 1) * HH;
        const pulse = 1.3 + Math.sin(time / 160) * 0.35;
        ctx.lineWidth = 2.5;
        diamond(cx, cy, pulse, null, '#ff5a1f');
      }
    }

    /* ---------- Übersichtskarte ---------- */
    function drawMinimap(s, mini, overlay) {
      const m = mini.getContext('2d');
      const n = s.size, scale = mini.width / (2 * n);
      m.setTransform(1, 0, 0, 1, 0, 0);
      m.clearRect(0, 0, mini.width, mini.height);
      const colors = {
        [T.ROAD]: '#55565c', [T.RES]: '#3fbf55', [T.COM]: '#3b82e6', [T.IND]: '#e8b012',
        [T.COAL]: '#26262a', [T.WIND]: '#ffffff', [T.POLICE]: '#1e3f99', [T.FIRE]: '#d8342a',
        [T.SCHOOL]: '#f08a1d', [T.PARK]: '#a6e67c', [T.RUBBLE]: '#7a6f62'
      };
      const ground = ['#6fa64f', '#3f8fcf', '#356f3a'];
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const i = y * n + x;
          m.fillStyle = s.burning[i] ? '#ff5a00' : colors[s.type[i]] || ground[s.terrain[i]];
          const px = (x - y + n) * scale, py = ((x + y) / 2) * scale;
          m.fillRect(px - scale, py, scale * 2, scale * 1.4);
          if (overlay !== 'none') {
            const color = overlayColor(s, i, overlay);
            if (color) { m.fillStyle = color; m.fillRect(px - scale, py, scale * 2, scale * 1.4); }
          }
        }
      }
      // sichtbarer Ausschnitt
      const k = scale / HW;
      const w = (width / cam.zoom) * k, h = (height / cam.zoom) * k;
      m.strokeStyle = '#ffffff';
      m.lineWidth = 1.5;
      m.strokeRect((cam.x + n * HW) * k - w / 2, cam.y * k - h / 2, w, h);
    }

    function minimapToWorld(mini, px, py) {
      const k = mini.width / (2 * Sim.SIZE) / HW;
      return [px / k - Sim.SIZE * HW, py / k];
    }

    return { cam, resize, draw, drawMinimap, minimapToWorld, tileAt, toWorld, toScreen, centerOn };
  }

  root.Renderer = { create: createRenderer };
})(window);
