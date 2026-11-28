/* Stadtbaumeister – setzt Landschaft, Gebäude, Schatten und Bewegtes zum Bild zusammen */
(function (root) {
  'use strict';
  const { Sim, Art, ArtZones, Landscape } = root;
  const { T, TERRAIN } = Sim;

  const HW = 32; // halbe Kachelbreite
  const HH = 16; // halbe Kachelhöhe

  // Größen der Bildbausteine: Breite, Höhe, Lage der Kachelmitte
  const GROUND = { w: 76, h: 54, x: 38, y: 31 };
  const LOW = { w: 80, h: 108, x: 40, y: 84 };
  const TALL = { w: 80, h: 180, x: 40, y: 156 };

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const landscape = Landscape.create(HW, HH);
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

    /* ---------- Bildbausteine: Unbewegtes wird nur einmal gezeichnet ---------- */
    // Alle Bausteine liegen zusammen auf wenigen großen Seiten. So kann die Grafikkarte
    // Tausende davon in einem Durchgang zeichnen, statt ständig das Bild zu wechseln.
    const PAGE = 2048;
    const pages = [];
    let shelf = { page: 0, x: 0, y: 0, height: 0 };

    function resetPages() {
      sprites.clear();
      for (const page of pages) page.getContext('2d').clearRect(0, 0, PAGE, PAGE);
      shelf = { page: 0, x: 0, y: 0, height: 0 };
    }

    function reserve(w, h) {
      if (shelf.x + w > PAGE) shelf = { page: shelf.page, x: 0, y: shelf.y + shelf.height, height: 0 };
      if (shelf.y + h > PAGE) shelf = { page: shelf.page + 1, x: 0, y: 0, height: 0 };
      if (!pages[shelf.page]) {
        const page = document.createElement('canvas');
        page.width = page.height = PAGE;
        pages[shelf.page] = page;
      }
      const spot = { page: pages[shelf.page], x: shelf.x, y: shelf.y };
      shelf.x += w + 2;
      shelf.height = Math.max(shelf.height, h + 2);
      return spot;
    }

    const scratch = {};
    function drawingBoard(name, size) {
      const board = scratch[name] || (scratch[name] = document.createElement('canvas'));
      board.width = size.w * spriteScale;   // leert die Fläche und setzt alle Einstellungen zurück
      board.height = size.h * spriteScale;
      const context = board.getContext('2d', { willReadFrequently: true });
      context.setTransform(spriteScale, 0, 0, spriteScale, size.x * spriteScale, size.y * spriteScale);
      return { board, context, size };
    }

    // Nur den bemalten Ausschnitt übernehmen
    function pack({ board, context, size }) {
      const { width: w, height: h } = board;
      const alpha = context.getImageData(0, 0, w, h).data;
      let left = w, top = h, right = -1, bottom = -1;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!alpha[(y * w + x) * 4 + 3]) continue;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          bottom = y;
        }
      }
      if (right < 0) return null;
      const sw = right - left + 1, sh = bottom - top + 1;
      const spot = reserve(sw, sh);
      spot.page.getContext('2d').drawImage(board, left, top, sw, sh, spot.x, spot.y, sw, sh);
      return {
        page: spot.page, sx: spot.x, sy: spot.y, sw, sh,
        dx: left / spriteScale - size.x, dy: top / spriteScale - size.y,
        dw: sw / spriteScale, dh: sh / spriteScale
      };
    }

    // Größen für Gebäude mit n × n Feldern; `extra` ist die Höhe über dem Grundstück
    const HEIGHTS = { [T.TVTOWER]: 245, [T.FUNPARK]: 120, [T.AIRPORT]: 120, [T.UNIVERSITY]: 120, [T.GAS]: 125 };
    const groundSize = (n) => (n === 1 ? GROUND : { w: n * 64 + 16, h: n * 32 + 28, x: n * 32 + 8, y: n * 16 + 14 });
    function solidSize(what) {
      const n = what.size || 1;
      if (n === 1) {
        const tall = (what.kind === 'zone' && what.level >= 4) || (what.kind === 'site' && what.level >= 4) ||
          (what.kind === 'civic' && (what.type === T.COAL || what.type === T.WIND));
        return tall ? TALL : LOW;
      }
      const above = (HEIGHTS[what.type] || 100) + n * 16;
      return { w: n * 64 + 24, h: above + n * 16 + 16, x: n * 32 + 12, y: above };
    }

    function buildSprite(what) {
      const size = solidSize(what);
      const flatSize = groundSize(what.size || 1);
      const ground = drawingBoard(`g${flatSize.w}`, flatSize);
      const solid = drawingBoard(`s${size.w}x${size.h}`, size);
      const target = { ground: ground.context, solid: solid.context, shadows: [], emitters: [] };
      Art.paint(target, what);

      const shadow = new Path2D();
      for (const part of target.shadows) {
        if (part.ellipse) {
          const [x, y, rx, ry] = part.ellipse;
          shadow.moveTo(x + rx, y);
          shadow.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        } else {
          part.polygon.forEach(([x, y], k) => (k ? shadow.lineTo(x, y) : shadow.moveTo(x, y)));
        }
        shadow.closePath();
      }
      return {
        ground: pack(ground),
        solid: pack(solid),
        shadow: target.shadows.length ? shadow : null,
        emitters: target.emitters
      };
    }

    function sprite(key, what) {
      let found = sprites.get(key);
      if (!found) sprites.set(key, (found = buildSprite(what)));
      return found;
    }

    const blit = (p, cx, cy) => ctx.drawImage(p.page, p.sx, p.sy, p.sw, p.sh, cx + p.dx, cy + p.dy, p.dw, p.dh);

    // Welche der vier Nachbarfelder passen? (als Bitmuster)
    function links(s, i, test) {
      const n = s.size, x = i % n, y = (i / n) | 0;
      const fits = (ax, ay) => ax >= 0 && ay >= 0 && ax < n && ay < n && test(s.type[ay * n + ax]);
      return (fits(x + 1, y) ? 1 : 0) | (fits(x - 1, y) ? 2 : 0) | (fits(x, y + 1) ? 4 : 0) | (fits(x, y - 1) ? 8 : 0);
    }
    const toRail = (t) => Sim.isRail(t) || t === T.STATION;

    // Gehört das Feld zu einem 2 × 2 großen Straßenstück?
    function inBlock(s, i) {
      const n = s.size, x = i % n, y = (i / n) | 0;
      const road = (ax, ay) => ax >= 0 && ay >= 0 && ax < n && ay < n && Sim.isRoad(s.type[ay * n + ax]);
      return [-1, 1].some((dx) => [-1, 1].some((dy) => road(x + dx, y) && road(x, y + dy) && road(x + dx, y + dy)));
    }

    /*
     * Was wird beim Zeichnen von Kachel i gemalt? Große Gebäude werden nur einmal gezeichnet:
     * beim Feld rechts oben, weil dann die Reihenfolge zu allen Nachbarn stimmt.
     */
    function spriteFor(s, i) {
      const type = s.type[i], variant = s.variant[i] & 7;
      if (type === T.NONE) {
        return s.terrain[i] === TERRAIN.FOREST ? sprite(`f${variant}`, { kind: 'forest', variant }) : null;
      }
      const bridge = s.terrain[i] === TERRAIN.WATER, wet = bridge ? 1 : 0;
      if (type === T.ROAD || type === T.AVENUE) {
        const joined = links(s, i, Sim.isRoad), avenue = type === T.AVENUE;
        const wear = s.variant[i] & 3;
        // Mehrspurig nebeneinander gebaute Straßen bekommen keine Zebrastreifen auf jedem Feld
        const wide = inBlock(s, i);
        return sprite(`r${joined}.${wet}.${wear}.${type}.${wide ? 1 : 0}`,
          { kind: 'road', links: joined, bridge, avenue, wide, variant: wear });
      }
      if (type === T.RAIL) {
        // Nur wo das Gleis endet, führt es in den Bahnhof; vorbeiführende Strecken bleiben gerade
        let joined = links(s, i, Sim.isRail);
        if ([1, 2, 4, 8].filter((bit) => joined & bit).length < 2) joined = links(s, i, toRail);
        return sprite(`t${joined}.${wet}`, { kind: 'rail', links: joined, bridge, variant: 0 });
      }
      if (type === T.CROSSING) {
        let rails = links(s, i, toRail), road = links(s, i, Sim.isRoad);
        if (!rails) rails = road & 3 ? 12 : 3;
        else rails = rails & 3 && !(road & 3 && !(road & 12)) ? 3 : 12;
        if (!road) road = rails === 3 ? 12 : 3;
        else road = rails === 3 ? (road & 12) || 12 : (road & 3) || 3;
        return sprite(`c${road}.${rails}.${wet}`, { kind: 'crossing', links: road, railLinks: rails, bridge, variant: 0 });
      }
      if (Sim.isZone(type)) {
        const level = s.level[i], powered = s.powered[i] === 1;
        if (!level) return sprite(`e${type}`, { kind: 'zone', type, level: 0, variant: 0 });
        if (s.work[i]) {
          return sprite(`b${level}.${variant & 3}`, { kind: 'site', level, size: 1, variant: variant & 3 });
        }
        const look = ArtZones.resolve(type, level, s.style[i]);
        return sprite(`z${type}.${level}.${look.design}.${look.color}.${powered ? 1 : 0}`,
          { kind: 'zone', type, level, design: look.design, variant: look.color, powered });
      }
      if (type === T.RUBBLE) return sprite(`x${variant}`, { kind: 'rubble', variant });
      const size = Sim.sizeOf(type);
      if (size > 1 && s.part[i] !== size - 1) return null;
      if (s.work[i]) return sprite(`B${size}`, { kind: 'site', level: 3, size, variant: 0 });
      const powered = s.powered[i] === 1;
      const look = type === T.PARK ? variant : 0;
      return sprite(`k${type}.${look}.${powered ? 1 : 0}`, { kind: 'civic', type, size, variant: look, powered });
    }

    // Waagerechter Versatz vom Zeichenfeld zur Mitte des Grundstücks
    const centerShift = (s, i) => (s.part[i] || Sim.sizeOf(s.type[i]) > 1 ? -(Sim.sizeOf(s.type[i]) - 1) * HW : 0);

    /* ---------- Schatten ---------- */
    // Alle Schatten liegen in einem eigenen Bild. Es wird nur neu gezeichnet, wenn sich
    // an der Stadt etwas ändert. Deckend gemalt, dunkeln Überlappungen nicht doppelt ab.
    const SHADE_SCALE = 0.6;
    const SHADE_LEFT = Sim.SIZE * HW + 60;
    const SHADE_TOP = 60;
    const shade = document.createElement('canvas');
    shade.width = Math.ceil((SHADE_LEFT * 2 + 40) * SHADE_SCALE);
    shade.height = Math.ceil((Sim.SIZE * HH * 2 + SHADE_TOP * 2) * SHADE_SCALE);
    let shadeKey = null;

    function updateShadows(s) {
      let hash = s.seed | 0;
      for (let i = 0; i < s.type.length; i++) {
        const state = s.type[i] * 256 + s.level[i] * 32 + s.terrain[i] * 8 + (s.work[i] ? 4 : 0);
        hash = (Math.imul(hash, 31) + state + s.style[i] * 65536) | 0;
      }
      if (hash === shadeKey) return;
      shadeKey = hash;

      const all = new Path2D();
      const place = new DOMMatrix();
      const n = s.size;
      for (let i = 0; i < n * n; i++) {
        const image = spriteFor(s, i);
        if (!image || !image.shadow) continue;
        const x = i % n, y = (i / n) | 0;
        place.e = (x - y) * HW + centerShift(s, i);
        place.f = (x + y + 1) * HH;
        all.addPath(image.shadow, place);
      }
      const c = shade.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, shade.width, shade.height);
      c.setTransform(SHADE_SCALE, 0, 0, SHADE_SCALE, SHADE_LEFT * SHADE_SCALE, SHADE_TOP * SHADE_SCALE);
      c.fillStyle = '#0e1a2a';
      c.fill(all, 'nonzero');
    }

    function drawShadows(s) {
      updateShadows(s);
      ctx.globalAlpha = 0.28;
      ctx.drawImage(shade, -SHADE_LEFT, -SHADE_TOP, shade.width / SHADE_SCALE, shade.height / SHADE_SCALE);
      ctx.globalAlpha = 1;
    }

    /* ---------- Bewegtes ---------- */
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

    const iso = (cx, cy, u, v, z = 0) => [cx + (u - v) * HW, cy + (u + v) * HH - z];

    // Eine weiche Rauchwolke je Farbton, die beliebig oft wiederverwendet wird
    const puffs = {};
    function puff(tone) {
      if (puffs[tone]) return puffs[tone];
      const color = { steam: '244,246,248', grey: '150,150,152', dark: '84,80,78' }[tone];
      const image = document.createElement('canvas');
      image.width = image.height = 64;
      const c = image.getContext('2d');
      const g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
      g.addColorStop(0, `rgba(${color},.95)`);
      g.addColorStop(0.55, `rgba(${color},.55)`);
      g.addColorStop(1, `rgba(${color},0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
      return (puffs[tone] = image);
    }

    function smoke(x, y, time, seed, tone, size) {
      const image = puff(tone);
      for (let k = 0; k < 6; k++) {
        const age = (time / 4200 + k / 6 + seed) % 1;
        const radius = (3.4 + age * 9) * size;
        const drift = age * age * 20 * size + Math.sin(age * 9 + seed * 12) * 1.6;
        ctx.globalAlpha = Math.min(1, age * 9) * (1 - age * age);
        ctx.drawImage(image, x + drift - radius, y - age * 26 * size - radius, radius * 2, radius * 2);
      }
      ctx.globalAlpha = 1;
    }

    function drawRotor(cx, cy, time, seed) {
      const hubX = cx + 1.5, hubY = cy - 52.5;
      const turn = time / 520 + seed;
      for (let k = 0; k < 3; k++) {
        const a = turn + (k * Math.PI * 2) / 3;
        const dx = Math.cos(a), dy = Math.sin(a);
        poly([
          [hubX - dy * 1.5, hubY + dx * 1.5], [hubX + dx * 9 - dy * 2.4, hubY + dy * 9 + dx * 2.4],
          [hubX + dx * 25, hubY + dy * 25], [hubX + dx * 4 + dy * 1.1, hubY + dy * 4 - dx * 1.1]
        ], '#f4f6f7', 'rgba(90,102,110,.7)');
      }
      ctx.fillStyle = '#7b858c';
      ctx.beginPath();
      ctx.arc(hubX, hubY, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawCar(cx, cy, car) {
      const length = 0.15, side = 0.075;
      const slab = (w, d, z, h, top, left, right) => {
        const wu = car.alongU ? w : d, wv = car.alongU ? d : w;
        const u0 = car.u - wu / 2, u1 = car.u + wu / 2, v0 = car.v - wv / 2, v1 = car.v + wv / 2;
        poly([iso(cx, cy, u0, v1, z), iso(cx, cy, u1, v1, z), iso(cx, cy, u1, v1, z + h), iso(cx, cy, u0, v1, z + h)], left);
        poly([iso(cx, cy, u1, v1, z), iso(cx, cy, u1, v0, z), iso(cx, cy, u1, v0, z + h), iso(cx, cy, u1, v1, z + h)], right);
        poly([iso(cx, cy, u0, v0, z + h), iso(cx, cy, u1, v0, z + h), iso(cx, cy, u1, v1, z + h), iso(cx, cy, u0, v1, z + h)], top);
      };
      carShadow(cx, cy, car);
      slab(length, side, 0.9, 2.2, car.color, car.color, 'rgba(30,30,34,.85)');
      slab(length * 0.52, side * 0.88, 3.1, 1.9, car.color, '#5d7787', '#3d515f');
    }

    function carShadow(cx, cy, car) {
      const [x, y] = iso(cx, cy, car.u + 0.03, car.v - 0.03);
      ctx.fillStyle = 'rgba(10,15,20,.32)';
      ctx.beginPath();
      ctx.ellipse(x, y, 5.4, 2.6, (car.alongU ? 1 : -1) * 0.46, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawFlames(cx, cy, time, seed) {
      const glow = ctx.createRadialGradient(cx, cy - 8, 2, cx, cy - 8, 34);
      glow.addColorStop(0, 'rgba(255,150,40,.55)');
      glow.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - 34, cy - 42, 68, 68);
      for (let k = 0; k < 6; k++) {
        const x = cx + (k - 2.5) * 7, y = cy + (k % 3) * 3.5 - 2;
        const h = 17 + Math.sin(time / 105 + k * 2.1 + seed) * 6 + Math.sin(time / 57 + k) * 3;
        const sway = Math.sin(time / 160 + k + seed) * 3;
        for (const [scale, color] of [[1, '#e2481a'], [0.68, '#f98c1f'], [0.38, '#ffdc57']]) {
          ctx.beginPath();
          ctx.moveTo(x - 5.5 * scale, y);
          ctx.quadraticCurveTo(x - 4.5 * scale, y - h * 0.5 * scale, x + sway * scale, y - h * scale);
          ctx.quadraticCurveTo(x + 4.5 * scale, y - h * 0.45 * scale, x + 5.5 * scale, y);
          ctx.closePath();
          ctx.fillStyle = color;
          ctx.fill();
        }
      }
      smoke(cx, cy - 22, time, seed / 256, 'dark', 1.3);
    }

    function drawNoPower(cx, cy, time) {
      if (Math.floor(time / 550) % 2) return;
      const y = cy - 20;
      ctx.fillStyle = 'rgba(25,25,28,.78)';
      ctx.beginPath();
      ctx.arc(cx, y, 8, 0, Math.PI * 2);
      ctx.fill();
      poly([[cx + 2, y - 6], [cx - 4, y + 1], [cx, y + 1], [cx - 2, y + 6], [cx + 4, y - 1], [cx, y - 1]], '#ffd400');
    }

    // Wandernde Lichtreflexe auf dem Wasser
    function drawGlints(s, time, visible) {
      const groups = [new Path2D(), new Path2D(), new Path2D()];
      const n = s.size;
      for (let i = 0; i < n * n; i++) {
        if (s.terrain[i] !== TERRAIN.WATER || s.type[i] !== T.NONE) continue;
        const v = s.variant[i];
        if (v % 3) continue;
        const x = i % n, y = (i / n) | 0;
        const cx = (x - y) * HW, cy = (x + y + 1) * HH;
        if (!visible(cx, cy)) continue;
        const wave = Math.sin(time / 800 + v);
        if (wave < 0) continue;
        const path = groups[Math.min(2, Math.floor(wave * 3))];
        const px = cx + ((v % 17) - 8) + wave * 3, py = cy + ((v % 7) - 3);
        path.moveTo(px - 5, py);
        path.quadraticCurveTo(px, py - 1.6, px + 5, py);
      }
      ctx.lineWidth = 0.9;
      groups.forEach((path, k) => {
        ctx.strokeStyle = `rgba(220,240,245,${0.12 + k * 0.13})`;
        ctx.stroke(path);
      });
    }

    const OVERLAY_COVER = { police: 'police', fire: 'fire', school: 'school', hospital: 'hospital' };

    function overlayColor(s, i, overlay) {
      const type = s.type[i];
      const heat = (v, rgb) => (v > 0.02 ? `rgba(${rgb},${Math.min(0.85, 0.12 + v * 0.75)})` : null);
      if (overlay === 'power') {
        const b = Sim.BUILDINGS[type];
        if (b && b.power) return 'rgba(255,255,255,.7)';
        if (!Sim.isZone(type) && !(b && b.use)) return null;
        return s.powered[i] ? 'rgba(60,220,90,.65)' : 'rgba(230,50,40,.75)';
      }
      if (overlay === 'traffic') {
        if (!Sim.isRoad(type)) return null;
        const load = Math.min(1.6, s.traffic[i]);
        return `hsla(${Math.max(0, 120 - load * 90)},85%,48%,.85)`;
      }
      if (s.terrain[i] === TERRAIN.WATER) return null;
      if (overlay === 'pollution') return heat(s.pollution[i], '120,60,20');
      if (overlay === 'crime') return heat(s.crime[i], '200,20,60');
      if (overlay === 'leisure') return `rgba(190,70,220,${0.08 + s.leisure[i] * 0.6})`;
      if (overlay === 'value') {
        const v = s.value[i];
        return `rgba(${Math.round(255 * (1 - v))},${Math.round(80 + 170 * v)},60,.6)`;
      }
      const cover = OVERLAY_COVER[overlay];
      if (cover) return s[cover][i] ? 'rgba(90,150,255,.45)' : 'rgba(20,20,30,.3)';
      return null;
    }

    /* ---------- Riesenrad, Züge, Schiffe, Flugzeug ---------- */
    function drawFerrisWheel(cx, cy, time, turning) {
      const [hx, hy] = iso(cx, cy, 1.0, -1.0, 52);
      const angle = turning ? time / 2600 : 0.3;
      const radius = 38;
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#e8ebee';
      ctx.beginPath();
      ctx.ellipse(hx, hy, radius * 0.86, radius, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = '#aeb6be';
      ctx.beginPath();
      for (let k = 0; k < 12; k++) {
        const a = angle + (k * Math.PI) / 6;
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + Math.cos(a) * radius * 0.86, hy + Math.sin(a) * radius);
      }
      ctx.stroke();
      for (let k = 0; k < 12; k++) {
        const a = angle + (k * Math.PI) / 6;
        ctx.fillStyle = ['#e2483a', '#f2c230', '#2f7fc4', '#3fa264'][k % 4];
        ctx.fillRect(hx + Math.cos(a) * radius * 0.86 - 3, hy + Math.sin(a) * radius - 1, 6, 5);
      }
      ctx.fillStyle = '#5b636c';
      ctx.beginPath();
      ctx.arc(hx, hy, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1;
    }

    function drawWagon(cx, cy, wagon) {
      const length = 0.4, side = 0.17;
      const wu = wagon.alongU ? length : side, wv = wagon.alongU ? side : length;
      const u0 = wagon.u - wu / 2, u1 = wagon.u + wu / 2, v0 = wagon.v - wv / 2, v1 = wagon.v + wv / 2;
      const slab = (z0, z1, left, right, top) => {
        poly([iso(cx, cy, u0, v1, z0), iso(cx, cy, u1, v1, z0), iso(cx, cy, u1, v1, z1), iso(cx, cy, u0, v1, z1)], left);
        poly([iso(cx, cy, u1, v1, z0), iso(cx, cy, u1, v0, z0), iso(cx, cy, u1, v0, z1), iso(cx, cy, u1, v1, z1)], right);
        if (top) poly([iso(cx, cy, u0, v0, z1), iso(cx, cy, u1, v0, z1), iso(cx, cy, u1, v1, z1), iso(cx, cy, u0, v1, z1)], top);
      };
      slab(1, 4, '#3a3d42', '#2c2f33');
      slab(4, 6, wagon.head ? '#c5372c' : '#e9ebec', wagon.head ? '#8f261e' : '#b9bdc0');
      slab(6, 9, '#4d6b80', '#38505f');
      slab(9, 11, wagon.head ? '#c5372c' : '#e9ebec', wagon.head ? '#8f261e' : '#b9bdc0', wagon.head ? '#d9564a' : '#d3d7da');
    }

    function drawBoat(cx, cy, boat) {
      const x = cx + boat.dx, y = cy + boat.dy, dir = boat.heading;
      const hx = Math.cos(dir), hy = Math.sin(dir) * 0.5;
      ctx.strokeStyle = 'rgba(225,242,248,.55)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x - hx * 9 - hy * 3, y - hy * 9 + hx * 1.5);
      ctx.lineTo(x - hx * 24 - hy * 12, y - hy * 24 + hx * 6);
      ctx.moveTo(x - hx * 9 + hy * 3, y - hy * 9 - hx * 1.5);
      ctx.lineTo(x - hx * 24 + hy * 12, y - hy * 24 - hx * 6);
      ctx.stroke();
      poly([[x + hx * 11, y + hy * 11], [x + hy * 8, y - hx * 4], [x - hx * 9 + hy * 5, y - hy * 9 - hx * 2.5],
        [x - hx * 9 - hy * 5, y - hy * 9 + hx * 2.5], [x - hy * 8, y + hx * 4]], boat.hull);
      if (boat.sail) {
        poly([[x, y - 20], [x - 8, y - 3], [x, y - 3]], '#f6f4ea');
        poly([[x + 1, y - 17], [x + 7, y - 3], [x + 1, y - 3]], '#d9d5c8');
      } else {
        ctx.fillStyle = '#f2f1ea';
        ctx.fillRect(x - 4, y - 7, 8, 5);
      }
      ctx.lineWidth = 1;
    }

    function drawPlane(plane) {
      const { x, y, height: up, angle } = plane;
      const point = (f, r, z = 0) => [
        x + Math.cos(angle) * f - Math.sin(angle) * r,
        y - up + (Math.sin(angle) * f + Math.cos(angle) * r) * 0.5 - z
      ];
      // Schatten am Boden
      ctx.fillStyle = 'rgba(14,26,42,.22)';
      ctx.beginPath();
      ctx.ellipse(x + up * 0.45, y + 6, 26, 8, Math.atan(Math.tan(angle) * 0.5), 0, Math.PI * 2);
      ctx.fill();
      poly([point(6, 0), point(-8, -30), point(-14, -30), point(-6, 0)], '#d3d8de');
      ctx.strokeStyle = '#f3f4f6';
      ctx.lineCap = 'round';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(...point(-22, 0));
      ctx.lineTo(...point(22, 0));
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.lineWidth = 1;
      poly([point(6, 0), point(-8, 30), point(-14, 30), point(-6, 0)], '#eceff2');
      poly([point(-18, 0), point(-25, 0, 13), point(-20, 0, 13), point(-11, 0)], '#2c5f9e');
    }

    /* ---------- Gesamtbild ---------- */
    const items = [];

    function draw(s, view, time) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#24333f';
      ctx.fillRect(0, 0, width, height);
      ctx.translate(width / 2, height / 2);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);
      ctx.lineWidth = 1;

      // Beim Hineinzoomen die Bausteine schärfer neu erzeugen
      const wantedScale = Math.max(1, Math.min(3, Math.ceil(cam.zoom * dpr)));
      if (wantedScale !== spriteScale) {
        spriteScale = wantedScale;
        resetPages();
      }

      const n = s.size;
      const [left, top] = toWorld(0, 0);
      const [right, bottom] = toWorld(width, height);
      const visible = (cx, cy) => cx > left - 76 && cx < right + 44 && cy > top - 30 && cy < bottom + 150;
      // Große Gebäude ragen weiter ins Bild
      const nearby = (cx, cy) => cx > left - 280 && cx < right + 280 && cy > top - 150 && cy < bottom + 290;

      landscape.draw(ctx, s);
      drawGlints(s, time, visible);

      // Sichtbare Kacheln einsammeln, von hinten nach vorne
      items.length = 0;
      for (let sum = 0; sum <= 2 * (n - 1); sum++) {
        for (let x = Math.max(0, sum - n + 1); x <= Math.min(n - 1, sum); x++) {
          const y = sum - x, i = y * n + x;
          const cx = (x - y) * HW, cy = (sum + 1) * HH;
          const large = Sim.sizeOf(s.type[i]) > 1;
          if (!(large ? nearby(cx, cy) : visible(cx, cy))) continue;
          const image = spriteFor(s, i);
          const boats = view.boats.get(i);
          if (image || boats || s.burning[i]) items.push({ i, cx, cy, mx: cx + (large ? centerShift(s, i) : 0), image, boats });
        }
      }

      // 1. alles Flache, 2. die Schatten, 3. alles, was in die Höhe ragt
      for (const { image, mx, cy } of items) if (image && image.ground) blit(image.ground, mx, cy);
      drawShadows(s);

      for (const { i, image, cx, mx, cy, boats } of items) {
        const type = s.type[i];
        if (boats) for (const boat of boats) drawBoat(cx, cy, boat);
        if (image && image.solid) blit(image.solid, mx, cy);
        const lift = s.terrain[i] === TERRAIN.WATER ? 5 : 0;
        const wagons = view.trains.get(i);
        if (wagons) for (const wagon of wagons) drawWagon(cx, cy - lift, wagon);
        if (Sim.isRoad(type)) {
          const cars = view.cars.get(i);
          if (cars) for (const car of cars) drawCar(cx, cy - lift, car);
        }
        const running = image && !s.work[i];
        if (running && type === T.WIND) {
          drawRotor(cx, cy, time, s.variant[i]);
        } else if (running && type === T.POLICE && s.powered[i]) {
          // Blaulicht
          ctx.fillStyle = Math.floor(time / 450) % 2 ? '#8fd0ff' : '#2457c4';
          const [x, y] = iso(cx, cy, 0.2, -0.2, 29);
          ctx.fillRect(x - 3, y - 2, 6, 3);
        } else if (running && type === T.FUNPARK) {
          drawFerrisWheel(mx, cy, time, s.powered[i] === 1);
        } else if (running && type === T.TVTOWER && s.powered[i] && Math.floor(time / 700) % 2) {
          ctx.fillStyle = '#ff5a48';
          ctx.beginPath();
          ctx.arc(mx, cy - 231, 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
        if (image) {
          for (const e of image.emitters) smoke(mx + e.x, cy + e.y, time, e.seed + (s.variant[i] % 16) / 16, e.tone, e.size);
        }
        if (s.burning[i]) drawFlames(cx, cy, time, s.variant[i]);
        const b = Sim.BUILDINGS[type];
        const needsPower = Sim.isZone(type) || Boolean(b && b.use && image);
        if (needsPower && !s.powered[i] && !s.burning[i]) drawNoPower(mx, cy, time);
      }

      if (view.plane) drawPlane(view.plane);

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

      // Einzugsbereich beim Platzieren von Gebäuden mit Reichweite
      if (view.radius) {
        const { x, y, r } = view.radius;
        ctx.fillStyle = 'rgba(120,180,255,.22)';
        for (let ty = Math.max(0, Math.ceil(y - r - 0.5)); ty <= Math.min(n - 1, y + r + 0.5); ty++) {
          for (let tx = Math.max(0, Math.ceil(x - r - 0.5)); tx <= Math.min(n - 1, x + r + 0.5); tx++) {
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
    const CATEGORY_COLORS = { traffic: '#8d8f96', utility: '#26262a', service: '#2f5fd0', leisure: '#a6e67c', fun: '#e064c8' };
    const MAP_COLORS = {
      [T.ROAD]: '#55565c', [T.AVENUE]: '#3c3d44', [T.CROSSING]: '#55565c', [T.RAIL]: '#7a5a42',
      [T.RES]: '#3fbf55', [T.COM]: '#3b82e6', [T.IND]: '#e8b012', [T.WIND]: '#ffffff',
      [T.FIRE]: '#d8342a', [T.SCHOOL]: '#f08a1d', [T.HOSPITAL]: '#ff9a94', [T.RUBBLE]: '#7a6f62'
    };

    function drawMinimap(s, mini, overlay) {
      const m = mini.getContext('2d');
      const n = s.size, scale = mini.width / (2 * n);
      m.setTransform(1, 0, 0, 1, 0, 0);
      m.clearRect(0, 0, mini.width, mini.height);
      const ground = ['#6c8a42', '#39688a', '#46622f'];
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const i = y * n + x;
          const type = s.type[i], b = Sim.BUILDINGS[type];
          m.fillStyle = s.burning[i] ? '#ff5a00' : MAP_COLORS[type] || (b && CATEGORY_COLORS[b.cat]) || ground[s.terrain[i]];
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
