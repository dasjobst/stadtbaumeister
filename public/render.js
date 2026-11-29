/* Stadtbaumeister – setzt Landschaft, Gebäude, Schatten und Bewegtes zum Bild zusammen */
(function (root) {
  'use strict';
  const { Sim, Art, ArtZones, ArtEco, Landscape } = root;
  const { T, TERRAIN } = Sim;

  const HW = 32; // halbe Kachelbreite
  const HH = 16; // halbe Kachelhöhe

  // Größen der Bildbausteine: Breite, Höhe, Lage der Kachelmitte
  const GROUND = { w: 76, h: 54, x: 38, y: 31 };
  const LOW = { w: 80, h: 108, x: 40, y: 84 };
  const TALL = { w: 80, h: 180, x: 40, y: 156 };

  // Nachts werden die Bausteine abgedunkelt und die gemerkten Lichter darübergelegt
  const NIGHT_SHADE = 'rgba(12,22,52,.62)';
  const MAX_PAGES = 16;
  const LINE_COLORS = ['#2f8ff0', '#e8483b', '#35b56a', '#f2b61e', '#a45ad8', '#12b5c4', '#f27a1a', '#e45a9c'];

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const landscape = Landscape.create(HW, HH);
    const sprites = new Map();
    let spriteScale = 1;
    let scaleCap = 3;
    let lastOverflow = -Infinity;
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

    // Rücken alle Felder um `d` in beide Richtungen, bleibt der Blick so auf derselben Stelle
    function shiftTiles(d) {
      cam.y += 2 * d * HH;
    }

    /* ---------- Bildbausteine: Unbewegtes wird nur einmal gezeichnet ---------- */
    // Alle Bausteine liegen zusammen auf wenigen großen Seiten. So kann die Grafikkarte
    // Tausende davon in einem Durchgang zeichnen, statt ständig das Bild zu wechseln.
    const PAGE = 2048;
    const pages = [];
    let shelf = { page: 0, x: 0, y: 0, height: 0 };

    function resetPages() {
      sprites.clear();
      pages.length = Math.min(pages.length, 4); // überzählige Seiten wieder freigeben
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
    const HEIGHTS = { [T.STATION]: 124, [T.HOSPITAL]: 124, [T.HARBOR]: 124, [T.TVTOWER]: 245, [T.FUNPARK]: 120, [T.AIRPORT]: 120, [T.UNIVERSITY]: 120, [T.GAS]: 125,
      [T.FAIRGROUND]: 200, [T.CONGRESS]: 130, [T.HOTEL]: 150, [T.TECHPARK]: 130, [T.CONCERTHALL]: 120, [T.STADIUM]: 150, [T.FUTUREHUB]: 180 };
    const groundSize = (n) => (n === 1 ? GROUND : { w: n * 64 + 16, h: n * 32 + 28, x: n * 32 + 8, y: n * 16 + 14 });
    function solidSize(what) {
      const n = what.size || 1;
      if (n === 1) {
        const tall = (what.kind === 'zone' && what.level >= 4) || (what.kind === 'site' && what.level >= 4) ||
          (what.kind === 'civic' && (what.type === T.COAL || what.type === T.WIND || what.type === T.VFARM));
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

      if (what.night) {
        darken(ground);
        darken(solid);
        lightUp(ground.context, solid.context, target);
      }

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

    function darken({ board, context }) {
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalCompositeOperation = 'source-atop';
      context.fillStyle = NIGHT_SHADE;
      context.fillRect(0, 0, board.width, board.height);
      context.restore();
    }

    function lightUp(ground, solid, { lights, lamps }) {
      const halo = (context, x, y, rx, ry, color) => {
        context.save();
        context.translate(x, y);
        context.scale(1, ry / rx);
        const g = context.createRadialGradient(0, 0, 0, 0, 0, rx);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(255,200,110,0)');
        context.fillStyle = g;
        context.fillRect(-rx, -rx, rx * 2, rx * 2);
        context.restore();
      };
      for (const lamp of lamps) {
        halo(ground, lamp.x, lamp.ground, 17, 9, 'rgba(255,206,120,.55)');
        halo(solid, lamp.x, lamp.y, 5, 5, 'rgba(255,226,160,.9)');
        solid.fillStyle = '#fff4d2';
        solid.fillRect(lamp.x - 0.9, lamp.y - 0.7, 1.8, 1.5);
      }
      for (const light of lights) {
        solid.beginPath();
        light.points.forEach(([x, y], k) => (k ? solid.lineTo(x, y) : solid.moveTo(x, y)));
        solid.closePath();
        solid.fillStyle = light.color;
        solid.fill();
      }
    }

    function sprite(key, what, night) {
      const full = night ? `${key}~n` : key;
      let found = sprites.get(full);
      if (!found) sprites.set(full, (found = buildSprite(night ? { ...what, night } : what)));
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
    function spriteFor(s, i, night = false) {
      const type = s.type[i], variant = s.variant[i] & 7;
      if (type === T.NONE) {
        return s.terrain[i] === TERRAIN.FOREST ? sprite(`f${variant}`, { kind: 'forest', variant }, night) : null;
      }
      const bridge = s.terrain[i] === TERRAIN.WATER, wet = bridge ? 1 : 0;
      if (type === T.ROAD || type === T.AVENUE) {
        const joined = links(s, i, Sim.isRoad), avenue = type === T.AVENUE;
        const wear = s.variant[i] & 3;
        // Mehrspurig nebeneinander gebaute Straßen bekommen keine Zebrastreifen auf jedem Feld
        const wide = inBlock(s, i);
        // Mit Stadtgrün oder in guter Lage säumen Bäume die Straße
        const leafy = leafyRoad(s, i);
        return sprite(`r${joined}.${wet}.${wear}.${type}.${wide ? 1 : 0}.${leafy ? 1 : 0}`,
          { kind: 'road', links: joined, bridge, avenue, wide, leafy, variant: wear }, night);
      }
      if (type === T.RAIL) {
        // Nur wo das Gleis endet, führt es in den Bahnhof; vorbeiführende Strecken bleiben gerade
        let joined = links(s, i, Sim.isRail);
        if ([1, 2, 4, 8].filter((bit) => joined & bit).length < 2) joined = links(s, i, toRail);
        return sprite(`t${joined}.${wet}`, { kind: 'rail', links: joined, bridge, variant: 0 }, night);
      }
      if (type === T.CROSSING) {
        let rails = links(s, i, toRail), road = links(s, i, Sim.isRoad);
        if (!rails) rails = road & 3 ? 12 : 3;
        else rails = rails & 3 && !(road & 3 && !(road & 12)) ? 3 : 12;
        if (!road) road = rails === 3 ? 12 : 3;
        else road = rails === 3 ? (road & 12) || 12 : (road & 3) || 3;
        return sprite(`c${road}.${rails}.${wet}`, { kind: 'crossing', links: road, railLinks: rails, bridge, variant: 0 }, night);
      }
      if (Sim.isZone(type)) {
        const level = s.level[i], powered = s.powered[i] === 1;
        if (!level) return sprite(`e${type}`, { kind: 'zone', type, level: 0, variant: 0 }, night);
        if (s.work[i]) {
          return sprite(`b${level}.${variant & 3}`, { kind: 'site', level, size: 1, variant: variant & 3 }, night);
        }
        const look = ArtZones.resolve(type, level, s.style[i]);
        // Förderprogramme sieht man auf den Dächern – nach und nach, nicht auf allen.
        // Häuser im Zukunftsquartier haben Dachgärten und Solarflächen schon dabei
        const retrofit = level < Sim.FUTURE_LEVEL;
        const solar = retrofit && Sim.hasPolicy(s, 'solar') && s.variant[i] % 5 !== 0;
        const greenRoof = retrofit && Sim.hasPolicy(s, 'green') && s.variant[i] % 4 !== 1;
        return sprite(`z${type}.${level}.${look.design}.${look.color}.${powered ? 1 : 0}.${solar ? 1 : 0}${greenRoof ? 1 : 0}`,
          { kind: 'zone', type, level, design: look.design, variant: look.color, powered, solar, greenRoof }, night);
      }
      if (type === T.RUBBLE) return sprite(`x${variant}`, { kind: 'rubble', variant }, night);
      const size = Sim.sizeOf(type);
      if (size > 1 && s.part[i] !== size - 1) return null;
      if (s.work[i] && type !== T.OFFSHORE) return sprite(`B${size}`, { kind: 'site', level: 3, size, variant: 0 }, night);
      const powered = s.powered[i] === 1;
      const look = type === T.PARK ? variant : 0;
      // Zusammengelegte Gebäude bauen sich um: Haupthaus oder Flügel, mit Übergängen zu den Nachbarn
    const unit = s.tier[i] ? Sim.unitLook(s, Sim.anchorOf(s, i)) : null;
    const shape = unit
      ? `${unit.tier}${unit.lead ? 'h' : 'f'}${['east', 'west', 'north', 'south'].map((side) => (unit[side] ? 1 : 0)).join('')}`
      : '';
    const stage = s.stage[i];
    return sprite(`k${type}.${look}.${powered ? 1 : 0}.${shape}.${stage}`,
      { kind: 'civic', type, size, variant: look, powered, look: unit, stage }, night);
    }

    const leafyRoad = (s, i) => s.terrain[i] !== TERRAIN.WATER && s.type[i] === T.ROAD &&
      s.variant[i] % 3 !== 2 && (Sim.hasPolicy(s, 'green') || s.value[i] > 0.66);

    // Waagerechter Versatz vom Zeichenfeld zur Mitte des Grundstücks
    const centerShift = (s, i) => (s.part[i] || Sim.sizeOf(s.type[i]) > 1 ? -(Sim.sizeOf(s.type[i]) - 1) * HW : 0);

    /* ---------- Schatten ---------- */
    // Alle Schatten liegen in einem eigenen Bild. Es wird nur neu gezeichnet, wenn sich
    // an der Stadt etwas ändert. Deckend gemalt, dunkeln Überlappungen nicht doppelt ab.
    const SHADE_SCALE = 0.6;
    const SHADE_TOP = 60;
    let shadeLeft = 0;
    const shade = document.createElement('canvas');
    let shadeKey = null;

    // Wächst die Karte, braucht das Schattenbild mehr Platz
    function fitShade(n) {
      const left = n * HW + 60;
      if (left === shadeLeft) return;
      shadeLeft = left;
      shade.width = Math.ceil((left * 2 + 40) * SHADE_SCALE);
      shade.height = Math.ceil((n * HH * 2 + SHADE_TOP * 2) * SHADE_SCALE);
      shadeKey = null;
    }

    function updateShadows(s) {
      fitShade(s.size);
      let hash = (s.seed | 0) ^ (s.policies << 20);
      for (let i = 0; i < s.type.length; i++) {
        // Ändert sich eine Großanlage, ändern sich auch die Umrisse ihrer Gebäude
        const unit = s.tier[i] ? s.tier[i] * 2 + (s.groups.get(s.unit[i]).lead === s.unit[i] ? 1 : 0) +
          s.groups.get(s.unit[i]).members.length * 8 : 0;
        const state = s.type[i] * 256 + s.level[i] * 32 + s.terrain[i] * 8 + (s.work[i] ? 4 : 0) + (leafyRoad(s, i) ? 2 : 0) +
          unit * 16384;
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
      c.setTransform(SHADE_SCALE, 0, 0, SHADE_SCALE, shadeLeft * SHADE_SCALE, SHADE_TOP * SHADE_SCALE);
      c.fillStyle = '#0e1a2a';
      c.fill(all, 'nonzero');
    }

    function drawShadows(s, strength) {
      if (strength <= 0) return;
      updateShadows(s);
      ctx.globalAlpha = strength;
      ctx.drawImage(shade, -shadeLeft, -SHADE_TOP, shade.width / SHADE_SCALE, shade.height / SHADE_SCALE);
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
      const color = {
        steam: '244,246,248', grey: '150,150,152', dark: '84,80,78', smog: '150,128,92', cloud: '12,24,44'
      }[tone];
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

    function smoke(x, y, time, seed, tone, size, faint = 1) {
      const image = puff(tone);
      for (let k = 0; k < 6; k++) {
        const age = (time / 4200 + k / 6 + seed) % 1;
        const radius = (3.4 + age * 9) * size;
        const drift = age * age * 20 * size + Math.sin(age * 9 + seed * 12) * 1.6;
        ctx.globalAlpha = Math.min(1, age * 9) * (1 - age * age) * faint;
        ctx.drawImage(image, x + drift - radius, y - age * 26 * size - radius, radius * 2, radius * 2);
      }
      ctx.globalAlpha = 1;
    }

    function drawRotor(hubX, hubY, time, seed, night, scale = 1) {
      // Große Räder drehen sich gemächlicher
      const turn = time / (520 * scale) + seed;
      for (let k = 0; k < 3; k++) {
        const a = turn + (k * Math.PI * 2) / 3;
        const dx = Math.cos(a), dy = Math.sin(a);
        poly([
          [hubX - dy * 1.5, hubY + dx * 1.5],
          [hubX + (dx * 9 - dy * 2.4) * scale, hubY + (dy * 9 + dx * 2.4) * scale],
          [hubX + dx * 25 * scale, hubY + dy * 25 * scale],
          [hubX + (dx * 4 + dy * 1.1) * scale, hubY + (dy * 4 - dx * 1.1) * scale]
        ], night ? '#6c7690' : '#f4f6f7', 'rgba(90,102,110,.7)');
      }
      ctx.fillStyle = '#7b858c';
      ctx.beginPath();
      ctx.arc(hubX, hubY, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Scheinwerfer vorne, Rücklichter hinten
    function carLights(cx, cy, car) {
      const f = car.forward || 1;
      const end = (way) => iso(cx, cy, car.u + (car.alongU ? way * 0.085 : 0), car.v + (car.alongU ? 0 : way * 0.085), 2.2);
      const [x, y] = end(f);
      ctx.fillStyle = 'rgba(255,232,160,.22)';
      ctx.beginPath();
      ctx.ellipse(...end(f * 2.1), 5, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(x - 1, y - 1, 2, 1.8);
      const [bx, by] = end(-f);
      ctx.fillStyle = '#ff4436';
      ctx.fillRect(bx - 0.8, by - 0.8, 1.6, 1.5);
    }

    function drawWalker(cx, cy, walker, night) {
      const [x, y] = iso(cx, cy, walker.u, walker.v);
      ctx.globalAlpha = night ? 0.55 : 1;
      if (walker.bike) {
        ctx.strokeStyle = '#1f2328';
        ctx.lineWidth = 0.55;
        for (const dx of [-1.9, 1.9]) {
          ctx.beginPath();
          ctx.arc(x + dx, y - 1.2, 1.35, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.lineWidth = 1;
      }
      const lift = walker.bike ? 1.4 : walker.step;
      ctx.fillStyle = walker.color;
      ctx.fillRect(x - 0.85, y - 4.2 - lift, 1.7, 2.7);
      ctx.fillStyle = '#d9ac86';
      ctx.fillRect(x - 0.7, y - 5.8 - lift, 1.4, 1.5);
      if (!walker.bike) {
        ctx.fillStyle = '#3a3f46';
        ctx.fillRect(x - 0.8, y - 1.7, 0.7, 1.7);
        ctx.fillRect(x + 0.2, y - 1.7 - walker.step, 0.7, 1.7);
      }
      ctx.globalAlpha = 1;
    }

    // Liegengebliebene Müllsäcke an der Grundstücksecke
    function drawWaste(cx, cy, variant) {
      for (let k = 0; k < 2 + (variant % 3); k++) {
        const [x, y] = iso(cx, cy, 0.4 - (k % 2) * 0.07, 0.24 + k * 0.065);
        ctx.fillStyle = k % 3 === 2 ? '#6e5c3c' : '#23262a';
        ctx.beginPath();
        ctx.ellipse(x, y - 1.8, 2.6, 2.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(x - 0.5, y - 4.8, 1, 1.4);
        ctx.fillStyle = 'rgba(255,255,255,.28)';
        ctx.fillRect(x - 1.4, y - 3, 1, 0.9);
      }
    }

    /* ---------- Himmel und Luft ---------- */
    // Braune Dunstschwaden, wo die Luft schlecht ist
    function drawSmog(s, time, visible) {
      const image = puff('smog');
      const n = s.size;
      for (let by = 0; by < n; by += 3) {
        for (let bx = 0; bx < n; bx += 3) {
          let sum = 0;
          for (let dy = 0; dy < 3 && by + dy < n; dy++) {
            for (let dx = 0; dx < 3 && bx + dx < n; dx++) sum += s.pollution[(by + dy) * n + bx + dx];
          }
          const haze = sum / 9 - 0.2;
          if (haze <= 0) continue;
          const x = bx + 1.5, y = by + 1.5;
          const cx = (x - y) * HW + Math.sin(time / 3800 + bx) * 12, cy = (x + y) * HH - 26;
          if (!visible(cx, cy)) continue;
          ctx.globalAlpha = Math.min(0.42, haze * 0.8);
          ctx.drawImage(image, cx - 120, cy - 56, 240, 112);
        }
      }
      ctx.globalAlpha = 1;
    }

    function drawCloudShadows(s, time, strength) {
      const image = puff('cloud');
      const span = s.size * HW * 2 + 1200;
      ctx.globalAlpha = 0.13 * strength;
      for (let k = 0; k < 6; k++) {
        const x = ((time * (0.011 + (k % 3) * 0.003) + k * 790) % span) - span / 2;
        const y = ((k * 463) % (s.size * HH * 2)) + Math.sin(time / 21000 + k * 2) * 90;
        const w = 520 + (k % 3) * 150;
        ctx.drawImage(image, x - w / 2, y - w * 0.2, w, w * 0.4);
        ctx.drawImage(image, x - w * 0.1, y - w * 0.26, w * 0.55, w * 0.26);
      }
      ctx.globalAlpha = 1;
    }

    // Je sauberer die Stadt, desto mehr Vogelschwärme
    function drawBirds(s, time) {
      const flocks = s.stats.eco ? Math.max(0, Math.min(4, Math.floor((s.stats.eco.score - 35) / 14))) : 0;
      const span = s.size * HW * 2 + 600;
      ctx.strokeStyle = 'rgba(30,38,48,.8)';
      ctx.lineWidth = 1;
      for (let f = 0; f < flocks; f++) {
        const heading = f % 2 ? -1 : 1;
        const x = heading * (((time * (0.034 + f * 0.006) + f * 1100) % span) - span / 2);
        const y = ((f * 631 + 200) % (s.size * HH * 2)) + Math.sin(time / 2400 + f) * 40 - 120;
        for (let b = 0; b < 5; b++) {
          const bx = x - heading * (b % 3) * 14 - heading * b * 3, by = y + (b - 2) * 7;
          const flap = Math.sin(time / 130 + b * 1.7 + f) * 2.2;
          ctx.beginPath();
          ctx.moveTo(bx - 3.5, by - flap);
          ctx.lineTo(bx, by);
          ctx.lineTo(bx + 3.5, by - flap);
          ctx.stroke();
        }
      }
    }

    /* ---------- Untergrund ---------- */
    const center = (n, i) => {
      const x = i % n, y = (i / n) | 0;
      return [(x - y) * HW, (x + y + 1) * HH];
    };
    const lineColor = (line) => (line ? LINE_COLORS[(line - 1) % LINE_COLORS.length] : '#a7b2bd');

    function drawUnderground(s, view, time) {
      const n = s.size, reach = Sim.BUILDINGS[T.SUBSTATION].transit[1];
      ctx.fillStyle = 'rgba(14,20,30,.74)';
      ctx.fillRect(...toWorld(0, 0), width / cam.zoom + 2, height / cam.zoom + 2);

      // Einzugsgebiete fahrender Stationen
      for (let i = 0; i < s.type.length; i++) {
        if (s.type[i] !== T.SUBSTATION || !s.active[i]) continue;
        const [cx, cy] = center(n, i);
        ctx.fillStyle = 'rgba(90,180,255,.07)';
        ctx.strokeStyle = 'rgba(150,210,255,.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, reach * HW * 1.414, reach * HH * 1.414, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Röhren: erst alle dunklen Ränder, dann alle Farben, damit sie sauber ineinanderlaufen
      ctx.lineCap = 'round';
      for (const [extra, colored] of [[5, false], [0, true]]) {
        for (let i = 0; i < s.tube.length; i++) {
          if (!s.tube[i]) continue;
          const [cx, cy] = center(n, i);
          const x = i % n, y = (i / n) | 0;
          ctx.strokeStyle = colored ? lineColor(s.line[i]) : '#070b12';
          ctx.lineWidth = 9 + extra;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + 0.01, cy);
          for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
            const ax = x + dx, ay = y + dy;
            if (ax < 0 || ay < 0 || ax >= n || ay >= n || !s.tube[ay * n + ax]) continue;
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + (dx - dy) * HW * 0.5, cy + (dx + dy) * HH * 0.5);
          }
          ctx.stroke();
        }
      }

      // Züge
      for (const train of view.metro) {
        ctx.strokeStyle = '#ffffff';
        for (const [from, to] of train.cars) {
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.moveTo((from[0] - from[1]) * HW, (from[0] + from[1] + 1) * HH);
          ctx.lineTo((to[0] - to[1]) * HW, (to[0] + to[1] + 1) * HH);
          ctx.stroke();
        }
      }
      ctx.lineCap = 'butt';

      ctx.font = 'bold 13px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < s.type.length; i++) {
        if (s.type[i] !== T.SUBSTATION) continue;
        const [cx, cy] = center(n, i);
        const works = s.active[i] === 1;
        const pulse = works ? 0 : Math.sin(time / 220) * 2;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx, cy, 11 + pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = works ? lineColor(s.line[i]) : '#e8483b';
        ctx.stroke();
        ctx.fillStyle = '#14202e';
        ctx.fillText(works ? 'U' : '!', cx, cy + 0.5);
        if (works) {
          ctx.fillStyle = '#eef5ff';
          ctx.fillText(`U${s.line[i]}`, cx, cy - 20);
        }
      }
      ctx.lineWidth = 1;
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
      if (overlay === 'rail') return railColor(s, i);
      const heat = (v, rgb) => (v > 0.02 ? `rgba(${rgb},${Math.min(0.85, 0.12 + v * 0.75)})` : null);
      if (overlay === 'transit') {
        if (!Sim.isZone(type)) return null;
        const v = Math.min(1, s.transit[i] / 0.6);
        return `hsla(${Math.round(v * 130)},75%,48%,.75)`;
      }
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

    /* ---------- Bahnnetz und Nachbarstädte ---------- */
    // Gleisfelder, deren Netz zu einem Bahnhof und weiter (zum Rand oder zum nächsten) führt.
    // Einmal je Bild auffrischen; gerechnet wird nur, wenn sich am Netz etwas geändert hat
    let railKey = '', railGood = new Set();
    function refreshRails(s) {
      let hash = s.type.length;
      for (let i = 0; i < s.type.length; i++) {
        if (Sim.isRail(s.type[i]) || s.type[i] === T.STATION) hash = (Math.imul(hash, 31) + i * 64 + s.type[i] + s.active[i] * 40) | 0;
      }
      const key = `${s.seed}.${hash}`;
      if (key === railKey) return;
      railKey = key;
      railGood = new Set();
      const n = s.size, seen = new Set();
      const around = (i) => [i % n > 0 ? i - 1 : -1, i % n < n - 1 ? i + 1 : -1, i - n, i + n].filter((j) => j >= 0 && j < n * n);
      for (let start = 0; start < n * n; start++) {
        if (!Sim.isRail(s.type[start]) || seen.has(start)) continue;
        const net = [start], stations = new Set();
        let edge = false;
        seen.add(start);
        for (let h = 0; h < net.length; h++) {
          const i = net[h], x = i % n, y = (i / n) | 0;
          if (x === 0 || y === 0 || x === n - 1 || y === n - 1) edge = true;
          for (const j of around(i)) {
            if (s.type[j] === T.STATION && s.active[j]) stations.add(s.unit[j]);
            if (Sim.isRail(s.type[j]) && !seen.has(j)) { seen.add(j); net.push(j); }
          }
        }
        if (stations.size && (edge || stations.size > 1)) for (const i of net) railGood.add(i);
      }
    }

    function railColor(s, i) {
      const type = s.type[i];
      if (Sim.isRail(type)) return railGood.has(i) ? 'rgba(60,220,110,.75)' : 'rgba(245,165,40,.8)';
      if (type === T.STATION) return s.active[i] ? 'rgba(80,150,255,.7)' : 'rgba(235,60,45,.75)';
      return null;
    }

    const ARROWS = { north: '↗', east: '↘', south: '↙', west: '↖' };

    function tag(x, y, text, k, fill, ink = '#ffffff') {
      ctx.font = `bold ${12 * k}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(text).width + 14 * k, h = 20 * k;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - h / 2, w, h, 5 * k);
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.fillText(text, x, y + 0.5 * k);
    }

    // Wegweiser zu den Nachbarstädten: dort, wo Straße oder Gleis die Karte verlassen
    function drawSigns(s, wide) {
      if (!s.links) return;
      const k = 1 / Math.max(0.55, cam.zoom), mid = s.size >> 1, last = s.size - 1;
      const middle = { north: mid, east: mid * s.size + last, south: last * s.size + mid, west: mid * s.size };
      for (const partner of s.partners) {
        const link = s.links.sides[partner.side];
        const at = link.rail >= 0 ? link.rail : link.road;
        const [cx, cy] = center(s.size, at >= 0 ? at : middle[partner.side]);
        const how = [link.road >= 0 ? 'Straße' : '', link.rail >= 0 ? 'Bahn' : ''].filter(Boolean).join(' + ');
        const text = `${ARROWS[partner.side]} ${partner.name}${how ? ` · ${how}` : wide ? ' · kein Anschluss' : ''}`;
        ctx.globalAlpha = how || wide ? 1 : 0.62;
        ctx.strokeStyle = 'rgba(20,28,38,.8)';
        ctx.lineWidth = 2 * k;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cy - 26 * k);
        ctx.stroke();
        tag(cx, cy - 34 * k, text, k, how ? 'rgba(22,108,66,.94)' : 'rgba(28,40,56,.9)');
      }
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
    }

    // Der Name einer Großanlage steht einmal über allen ihren Gebäuden
    function drawUnitNames(s, visible) {
      if (cam.zoom <= 0.42) return;
      const k = 1 / Math.max(0.7, cam.zoom);
      for (const group of s.groups.values()) {
        if (!group.tier) continue;
        const half = (Sim.sizeOf(group.type) - 1) / 2;
        let x = 0, y = 0;
        for (const a of group.members) {
          x += (a % s.size) + half;
          y += ((a / s.size) | 0) + half;
        }
        x /= group.members.length;
        y /= group.members.length;
        const lift = { [T.AIRPORT]: 118, [T.STATION]: 108, [T.WIND]: 112, [T.SOLAR]: 40, [T.HOSPITAL]: 112,
          [T.UNIVERSITY]: 128, [T.HARBOR]: 96 }[group.type] || 80;
        const cx = (x - y) * HW, cy = (x + y + 1) * HH - lift;
        if (visible(cx, cy)) tag(cx, cy, `★ ${group.name}`, k, 'rgba(224,168,46,.95)', '#231a06');
      }
    }

    /* ---------- Riesenrad, Züge, Schiffe, Flugzeug ---------- */
    function drawFerrisWheel(cx, cy, time, turning, night) {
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
        if (night && turning) {
          ctx.fillStyle = Math.floor(time / 380 + k) % 2 ? '#fff3b0' : '#ff9ad2';
          for (const part of [1, 0.62]) {
            ctx.fillRect(hx + Math.cos(a) * radius * 0.86 * part - 1.2, hy + Math.sin(a) * radius * part - 1.2, 2.4, 2.4);
          }
        }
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

    function drawBoat(cx, cy, boat, night) {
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
        ctx.fillStyle = night ? '#ffdf93' : '#f2f1ea';
        ctx.fillRect(x - 4, y - 7, 8, 5);
      }
      if (night) {
        ctx.fillStyle = '#ffe7a8';
        ctx.fillRect(x - 1, y - 22, 2, 2);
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

      // Bausteine feiner zeichnen als nötig: das glättet Kanten. Weit herausgezoomt reicht einfach
      const sharpness = cam.zoom * dpr;
      const wantedScale = sharpness < 0.55 ? 1 : Math.max(2, Math.min(3, Math.ceil(sharpness * 1.4)));
      // Voller Speicher: neu anfangen. Füllt er sich gleich wieder, wird gröber gezeichnet
      const full = shelf.page >= MAX_PAGES;
      if (full) {
        if (performance.now() - lastOverflow < 5000) scaleCap = Math.max(1, spriteScale - 1);
        lastOverflow = performance.now();
      } else if (performance.now() - lastOverflow > 60000) scaleCap = 3;
      const scale = Math.min(scaleCap, wantedScale);
      if (scale !== spriteScale || full) {
        spriteScale = scale;
        resetPages();
      }
      if (view.railHint || view.overlay === 'rail') refreshRails(s);
      const underground = view.underground;
      const night = Boolean(view.light.night) && !underground;

      const n = s.size;
      const [left, top] = toWorld(0, 0);
      const [right, bottom] = toWorld(width, height);
      const visible = (cx, cy) => cx > left - 76 && cx < right + 44 && cy > top - 30 && cy < bottom + 150;
      // Große Gebäude ragen weiter ins Bild
      const nearby = (cx, cy) => cx > left - 280 && cx < right + 280 && cy > top - 150 && cy < bottom + 290;

      // Ungeklärtes Abwasser färbt Flüsse und Seen trüb
      landscape.draw(ctx, s, Math.round((s.stats.waterProblem || 0) * 3) / 3);
      if (night) {
        ctx.fillStyle = NIGHT_SHADE;
        ctx.fillRect(left - 2, top - 2, right - left + 4, bottom - top + 4);
      }
      drawGlints(s, time, visible);

      // Sichtbare Kacheln einsammeln, von hinten nach vorne
      items.length = 0;
      for (let sum = 0; sum <= 2 * (n - 1); sum++) {
        for (let x = Math.max(0, sum - n + 1); x <= Math.min(n - 1, sum); x++) {
          const y = sum - x, i = y * n + x;
          const cx = (x - y) * HW, cy = (sum + 1) * HH;
          const large = Sim.sizeOf(s.type[i]) > 1;
          if (!(large ? nearby(cx, cy) : visible(cx, cy))) continue;
          const image = spriteFor(s, i, night);
          const boats = view.boats.get(i);
          if (image || boats || s.burning[i]) items.push({ i, cx, cy, mx: cx + (large ? centerShift(s, i) : 0), image, boats });
        }
      }

      // Vor der Dämmerung schon einige Nachtbilder erzeugen, damit der Wechsel nicht ruckelt
      if (view.light.prepareNight) {
        const start = performance.now();
        for (const { i } of items) {
          spriteFor(s, i, true);
          if (performance.now() - start > 5) break;
        }
      }

      // 1. alles Flache, 2. die Schatten, 3. alles, was in die Höhe ragt
      for (const { image, mx, cy } of items) if (image && image.ground) blit(image.ground, mx, cy);
      drawShadows(s, night ? 0.1 : view.light.shadow);

      const detailed = cam.zoom > 0.55;
      const littered = s.stats.wasteProblem > 0.15 ? s.stats.wasteProblem : 0;
      for (const { i, image, cx, mx, cy, boats } of items) {
        const type = s.type[i];
        if (boats) for (const boat of boats) drawBoat(cx, cy, boat, night);
        if (image && image.solid) blit(image.solid, mx, cy);
        const lift = s.terrain[i] === TERRAIN.WATER ? 5 : 0;
        const wagons = view.trains.get(i);
        if (wagons) for (const wagon of wagons) drawWagon(cx, cy - lift, wagon);
        if (Sim.isRoad(type)) {
          const walkers = detailed && view.walkers.get(i);
          if (walkers) for (const walker of walkers) drawWalker(cx, cy - lift, walker, night);
          const cars = view.cars.get(i);
          if (cars) {
            for (const car of cars) {
              drawCar(cx, cy - lift, car);
              if (night) {
                ctx.fillStyle = 'rgba(12,22,52,.45)';
                ctx.beginPath();
                ctx.ellipse(...iso(cx, cy - lift, car.u, car.v, 3), 5.6, 3.2, 0, 0, Math.PI * 2);
                ctx.fill();
                carLights(cx, cy - lift, car);
              }
            }
          }
        }
        if (littered && image && (type === T.RES || type === T.COM) && s.level[i] && s.variant[i] % 10 < littered * 7) {
          drawWaste(cx, cy, s.variant[i]);
        }
        const running = image && !s.work[i];
        if (running && type === T.WIND) {
          // Im Windpark stehen höhere Anlagen mit längeren Flügeln
        if (s.tier[i]) drawRotor(cx + 1.5, cy - 70.5, time, s.variant[i], night, 1.24);
        else drawRotor(cx + 1.5, cy - 52.5, time, s.variant[i], night);
        } else if (image && type === T.OFFSHORE) {
          ArtEco.OFFSHORE_HUBS.forEach(([u, v, h], k) => {
            const [x, y] = iso(mx, cy, u, v, h);
            drawRotor(x + 1, y, time, s.variant[i] + k * 2.1, night);
          });
        } else if (running && type === T.POLICE && s.powered[i]) {
          // Blaulicht
          ctx.fillStyle = Math.floor(time / 450) % 2 ? '#8fd0ff' : '#2457c4';
          const [x, y] = iso(cx, cy, 0.2, -0.2, 29);
          ctx.fillRect(x - 3, y - 2, 6, 3);
        } else if (running && night && type === T.STADIUM && s.powered[i]) {
          // Flutlicht über dem Rasen
          const [x, y] = iso(mx, cy, 0, 0, 14);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.translate(x, y);
          ctx.scale(1, 0.55);
          const beam = ctx.createRadialGradient(0, 0, 4, 0, 0, 74);
          beam.addColorStop(0, 'rgba(190,215,190,.5)');
          beam.addColorStop(0.55, 'rgba(170,200,220,.22)');
          beam.addColorStop(1, 'rgba(170,200,220,0)');
          ctx.fillStyle = beam;
          ctx.fillRect(-74, -74, 148, 148);
          ctx.restore();
        } else if (running && type === T.FUNPARK) {
          drawFerrisWheel(mx, cy, time, s.powered[i] === 1, night);
        } else if (running && type === T.TVTOWER && s.powered[i] && Math.floor(time / 700) % 2) {
          ctx.fillStyle = '#ff5a48';
          ctx.beginPath();
          ctx.arc(mx, cy - 231, 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
        if (image && image.emitters.length) {
          // Kraftwerke in Bereitschaft stoßen nichts aus
          const plant = Sim.BUILDINGS[type] && Sim.BUILDINGS[type].co2 !== undefined;
          const output = plant ? s.load[Sim.anchorOf(s, i)] : 1;
          if (output > 0.02) {
            const faint = (night ? 0.45 : 1) * (0.45 + 0.55 * output);
            for (const e of image.emitters) {
              smoke(mx + e.x, cy + e.y, time, e.seed + (s.variant[i] % 16) / 16, e.tone, e.size, faint);
            }
          }
        }
        if (s.burning[i]) drawFlames(cx, cy, time, s.variant[i]);
        const b = Sim.BUILDINGS[type];
        const needsPower = Sim.isZone(type) || Boolean(b && b.use && image);
        if (needsPower && !s.powered[i] && !s.burning[i]) drawNoPower(mx, cy, time);
      }

      for (const plane of view.planes) drawPlane(plane);

      if (!underground && view.overlay === 'none') {
        drawSmog(s, time, nearby);
        if (!night) {
          drawBirds(s, time);
          drawCloudShadows(s, time, 1);
        }
      }
      // Abend- und Morgenstimmung färben das ganze Bild
      const tint = view.light.tint;
      if (tint && !underground && view.overlay === 'none') {
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = tint.alpha;
        ctx.fillStyle = tint.color;
        ctx.fillRect(left - 2, top - 2, right - left + 4, bottom - top + 4);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
      if (underground) drawUnderground(s, view, time);
      // Beim Setzen einer Station schimmern die vorhandenen Tunnel durch
      if (view.tubeHint) {
        ctx.globalAlpha = 0.55;
        for (let i = 0; i < s.tube.length; i++) {
          if (s.tube[i]) diamond(...center(n, i), 0.5, lineColor(s.line[i]));
        }
        ctx.globalAlpha = 1;
      }

      if (view.overlay !== 'none' && !underground) {
        for (let y = 0; y < n; y++) {
          for (let x = 0; x < n; x++) {
            const color = overlayColor(s, y * n + x, view.overlay);
            if (!color) continue;
            const cx = (x - y) * HW, cy = (x + y + 1) * HH;
            if (visible(cx, cy)) diamond(cx, cy, 0.96, color);
          }
        }
      }

      // Beim Bahnbau schimmert das Netz durch
      if (view.railHint && view.overlay !== 'rail') {
        ctx.globalAlpha = 0.6;
        for (let i = 0; i < s.type.length; i++) {
          const color = railColor(s, i);
          if (color) diamond(...center(n, i), 0.55, color);
        }
        ctx.globalAlpha = 1;
      }
      if (!underground) {
        drawUnitNames(s, nearby);
        drawSigns(s, view.overlay === 'rail' || view.railHint);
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

      // Wohnhäuser der Menschen: ein Schild mit Namen
      for (const pin of view.pins || []) {
        const cx = (pin.x - pin.y) * HW, cy = (pin.x + pin.y + 1) * HH;
        const k = 1 / Math.max(0.55, cam.zoom);
        ctx.strokeStyle = 'rgba(20,28,38,.85)';
        ctx.lineWidth = 2 * k;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cy - 46 * k);
        ctx.stroke();
        tag(cx, cy - 54 * k, pin.text, k, 'rgba(224,168,46,.96)', '#231a06');
      }
      ctx.lineWidth = 1;

      for (const marker of view.markers) {
        const cx = (marker.x - marker.y) * HW, cy = (marker.x + marker.y + 1) * HH;
        const pulse = 1.3 + Math.sin(time / 160) * 0.35;
        ctx.lineWidth = 2.5;
        diamond(cx, cy, pulse, null, '#ff5a1f');
      }
    }

    /* ---------- Übersichtskarte ---------- */
    const CATEGORY_COLORS = {
      traffic: '#8d8f96', subway: '#1560b8', utility: '#26262a', eco: '#35c4a0', service: '#2f5fd0',
      leisure: '#a6e67c', fun: '#e064c8', business: '#b69cff'
    };
    const MAP_COLORS = {
      [T.ROAD]: '#55565c', [T.AVENUE]: '#3c3d44', [T.CROSSING]: '#55565c', [T.RAIL]: '#7a5a42',
      [T.RES]: '#3fbf55', [T.COM]: '#3b82e6', [T.IND]: '#e8b012', [T.WIND]: '#ffffff',
      [T.FIRE]: '#d8342a', [T.SCHOOL]: '#f08a1d', [T.HOSPITAL]: '#ff9a94', [T.RUBBLE]: '#7a6f62'
    };

    function drawMinimap(s, mini, overlay, underground) {
      if (overlay === 'rail') refreshRails(s);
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
          if (underground) {
            m.fillStyle = s.tube[i] ? lineColor(s.line[i]) : 'rgba(10,16,26,.7)';
            m.fillRect(px - scale, py, scale * 2, scale * 1.4);
          } else if (overlay !== 'none') {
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

    function minimapToWorld(mini, px, py, size) {
      const k = mini.width / (2 * size) / HW;
      return [px / k - size * HW, py / k];
    }

    const memory = () => ({ sprites: sprites.size, pages: pages.length, used: shelf.page + 1, scale: spriteScale });

    return { cam, resize, draw, drawMinimap, minimapToWorld, tileAt, toWorld, toScreen, centerOn, shiftTiles, memory };
  }

  root.Renderer = { create: createRenderer };
})(window);
