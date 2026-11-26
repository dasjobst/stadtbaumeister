/* Stadtbaumeister – setzt Landschaft, Gebäude, Schatten und Bewegtes zum Bild zusammen */
(function (root) {
  'use strict';
  const { Sim, Art, Landscape } = root;
  const { T, TERRAIN } = Sim;

  const HW = 32; // halbe Kachelbreite
  const HH = 16; // halbe Kachelhöhe

  // Größen der Bildbausteine: Breite, Höhe, Lage der Kachelmitte
  const GROUND = { w: 76, h: 54, x: 38, y: 31 };
  const LOW = { w: 80, h: 104, x: 40, y: 80 };
  const TALL = { w: 80, h: 172, x: 40, y: 148 };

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

    function buildSprite(what) {
      const tall = (what.kind === 'zone' && what.level === 3) || (what.kind === 'service' && (what.type === T.COAL || what.type === T.WIND));
      const ground = drawingBoard('ground', GROUND);
      const solid = drawingBoard(tall ? 'tall' : 'low', tall ? TALL : LOW);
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

    // Welche der vier Nachbarfelder sind Straße? (als Bitmuster)
    function roadLinks(s, i) {
      const n = s.size, x = i % n, y = (i / n) | 0;
      const road = (ax, ay) => ax >= 0 && ay >= 0 && ax < n && ay < n && s.type[ay * n + ax] === T.ROAD;
      return (road(x + 1, y) ? 1 : 0) | (road(x - 1, y) ? 2 : 0) | (road(x, y + 1) ? 4 : 0) | (road(x, y - 1) ? 8 : 0);
    }

    // Was steht auf dieser Kachel?
    function spriteFor(s, i) {
      const type = s.type[i], variant = s.variant[i] & 7;
      if (type === T.NONE) {
        return s.terrain[i] === TERRAIN.FOREST ? sprite(`f${variant}`, { kind: 'forest', variant }) : null;
      }
      if (type === T.ROAD) {
        const links = roadLinks(s, i), bridge = s.terrain[i] === TERRAIN.WATER;
        const wear = s.variant[i] & 3;
        return sprite(`r${links}.${bridge ? 1 : 0}.${wear}`, { kind: 'road', links, bridge, variant: wear });
      }
      if (Sim.isZone(type)) {
        const level = s.level[i], powered = s.powered[i] === 1;
        const kind = level ? variant : 0;
        return sprite(`z${type}.${level}.${kind}.${powered ? 1 : 0}`, { kind: 'zone', type, level, variant: kind, powered });
      }
      if (type === T.PARK) return sprite(`p${variant}`, { kind: 'park', variant });
      if (type === T.RUBBLE) return sprite(`x${variant}`, { kind: 'rubble', variant });
      const powered = s.powered[i] === 1;
      return sprite(`s${type}.${powered ? 1 : 0}`, { kind: 'service', type, variant: 0, powered });
    }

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
        hash = (Math.imul(hash, 31) + s.type[i] * 64 + s.level[i] * 8 + s.terrain[i] * 2) | 0;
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
        place.e = (x - y) * HW;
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

      landscape.draw(ctx, s);
      drawGlints(s, time, visible);

      // Sichtbare Kacheln einsammeln, von hinten nach vorne
      items.length = 0;
      for (let sum = 0; sum <= 2 * (n - 1); sum++) {
        for (let x = Math.max(0, sum - n + 1); x <= Math.min(n - 1, sum); x++) {
          const y = sum - x, i = y * n + x;
          const cx = (x - y) * HW, cy = (sum + 1) * HH;
          if (!visible(cx, cy)) continue;
          const image = spriteFor(s, i);
          if (image || s.burning[i]) items.push({ i, cx, cy, image });
        }
      }

      // 1. alles Flache, 2. die Schatten, 3. alles, was in die Höhe ragt
      for (const { image, cx, cy } of items) if (image && image.ground) blit(image.ground, cx, cy);
      drawShadows(s);

      for (const { i, image, cx, cy } of items) {
        const type = s.type[i];
        if (image && image.solid) blit(image.solid, cx, cy);
        if (type === T.ROAD) {
          const cars = view.cars.get(i);
          if (cars) {
            const lift = s.terrain[i] === TERRAIN.WATER ? 5 : 0;
            for (const car of cars) drawCar(cx, cy - lift, car);
          }
        } else if (type === T.WIND) {
          drawRotor(cx, cy, time, s.variant[i]);
        } else if (type === T.POLICE && s.powered[i]) {
          // Blaulicht
          ctx.fillStyle = Math.floor(time / 450) % 2 ? '#8fd0ff' : '#2457c4';
          const [x, y] = iso(cx, cy, 0.2, -0.2, 29);
          ctx.fillRect(x - 3, y - 2, 6, 3);
        }
        if (image) {
          for (const e of image.emitters) smoke(cx + e.x, cy + e.y, time, e.seed + (s.variant[i] % 16) / 16, e.tone, e.size);
        }
        if (s.burning[i]) drawFlames(cx, cy, time, s.variant[i]);
        const needsPower = Sim.isZone(type) || type === T.POLICE || type === T.FIRE || type === T.SCHOOL;
        if (needsPower && !s.powered[i] && !s.burning[i]) drawNoPower(cx, cy, time);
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
        ctx.fillStyle = 'rgba(120,180,255,.22)';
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
      const ground = ['#6c8a42', '#39688a', '#46622f'];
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
