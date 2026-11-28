/* Stadtbaumeister – Landschaft als zusammenhängendes Bild statt einzelner Kacheln
 *
 * Gezeichnet wird in Kartenkoordinaten (ein Quadrat). Erst beim Anzeigen wird das Bild
 * isometrisch verzerrt. So entstehen geschwungene Ufer und fließende Übergänge zwischen
 * Wiese, Wald und Wasser. Die Farben werden grob berechnet (schnell), weich vergrößert
 * und mit einer feinen Körnung versehen.
 */
(function (root) {
  'use strict';
  const { TERRAIN } = root.Sim;

  const RES = 16;     // berechnete Farbpunkte je Kachel
  const DETAIL = 2;   // so oft wird fürs fertige Bild vergrößert

  const GRASS_DARK = [91, 116, 55];
  const GRASS = [112, 136, 63];
  const GRASS_LIGHT = [133, 149, 73];
  const DRY = [153, 143, 88];
  const FOREST_FLOOR = [70, 91, 46];
  const SAND = [180, 163, 119];
  const WET_SAND = [128, 120, 88];
  const SHALLOW = [86, 134, 135];
  const WATER = [54, 103, 128];
  const DEEP = [36, 74, 108];
  const CURRENT = [70, 120, 140];
  const FOAM = [190, 214, 206];
  const MURK = [112, 101, 62]; // so sieht Wasser mit ungeklärtem Abwasser aus

  // So weit ist die erste Karte nach Landkäufen vom Rand weggerückt
  const originOf = (s) => (s.size - root.Sim.SIZE) / 2;

  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  // Wiederholbares Rauschen aus einer kleinen Zufallstabelle
  const GRID = 256;
  const table = new Float32Array(GRID * GRID);
  {
    let a = 12345;
    for (let i = 0; i < table.length; i++) {
      a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
      table[i] = a / 4294967296;
    }
  }
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const x0 = xi & 255, x1 = (xi + 1) & 255, y0 = (yi & 255) << 8, y1 = ((yi + 1) & 255) << 8;
    const top = table[y0 | x0] + (table[y0 | x1] - table[y0 | x0]) * fx;
    const bottom = table[y1 | x0] + (table[y1 | x1] - table[y1 | x0]) * fx;
    return top + (bottom - top) * fy;
  }

  // Helle und dunkle Pünktchen, die sich nahtlos wiederholen
  function grainTile() {
    const tile = document.createElement('canvas');
    tile.width = tile.height = GRID;
    const context = tile.getContext('2d');
    const image = context.createImageData(GRID, GRID);
    for (let i = 0; i < table.length; i++) {
      const strength = table[i] - 0.5;
      const k = i * 4;
      image.data[k] = image.data[k + 1] = image.data[k + 2] = strength > 0 ? 255 : 0;
      image.data[k + 3] = Math.abs(strength) * 34;
    }
    context.putImageData(image, 0, 0);
    return tile;
  }

  function create(HW, HH) {
    const base = document.createElement('canvas');     // grobe Farben
    const canvas = document.createElement('canvas');   // fertiges Bild
    let grain = null;
    let known = null;   // Gelände, das im Bild steht
    let city = null;
    let dirt = 0;       // wie trüb das Wasser gerade ist
    let water = null, wide = null, woods = null;

    function fields(s) {
      const n = s.size;
      water = new Float32Array(n * n);
      woods = new Float32Array(n * n);
      wide = new Float32Array(n * n);
      for (let i = 0; i < n * n; i++) {
        water[i] = s.terrain[i] === TERRAIN.WATER ? 1 : 0;
        woods[i] = s.terrain[i] === TERRAIN.FOREST ? 1 : 0;
      }
      // Wie weit ist rundum Wasser? Daraus ergibt sich die Tiefe
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          let sum = 0, count = 0;
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const ax = Math.min(n - 1, Math.max(0, x + dx)), ay = Math.min(n - 1, Math.max(0, y + dy));
              sum += water[ay * n + ax];
              count++;
            }
          }
          wide[y * n + x] = sum / count;
        }
      }
    }

    // Wert zwischen den Kachelmitten weich überblenden
    function sample(field, n, tx, ty) {
      const x = tx - 0.5, y = ty - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y);
      const fx = x - x0, fy = y - y0;
      const ax = x0 < 0 ? 0 : x0, bx = x0 + 1 > n - 1 ? n - 1 : x0 + 1;
      const ay = (y0 < 0 ? 0 : y0) * n, by = (y0 + 1 > n - 1 ? n - 1 : y0 + 1) * n;
      const top = field[ay + ax] + (field[ay + bx] - field[ay + ax]) * fx;
      const bottom = field[by + ax] + (field[by + bx] - field[by + ax]) * fx;
      return top + (bottom - top) * fy;
    }

    function paintRegion(s, left, top, right, bottom) {
      const n = s.size;
      const context = base.getContext('2d');
      const width = right - left, height = bottom - top;
      const image = context.createImageData(width, height);
      const data = image.data;
      const shift = (s.seed % 997) * 0.37;
      const origin = originOf(s);
      const color = [0, 0, 0];
      const blend = (target, amount) => {
        color[0] += (target[0] - color[0]) * amount;
        color[1] += (target[1] - color[1]) * amount;
        color[2] += (target[2] - color[2]) * amount;
      };

      // Die großflächigen Farbwechsel ändern sich so langsam, dass jeder vierte Punkt reicht
      let broad = 0, dry = 0, broadAt = -1;
      for (let py = top; py < bottom; py++) {
        const ty = (py + 0.5) / RES, wy = ty - origin;
        broadAt = -1;
        for (let px = left; px < right; px++) {
          const tx = (px + 0.5) / RES, wx = tx - origin;
          const ripple = noise(wx * 2.1 + shift, wy * 2.1) - 0.5;
          const rough1 = sample(water, n, tx, ty) + ripple * 0.34;
          // Die feine Zackung braucht es nur in Ufernähe
          const wet = rough1 > 0.28 && rough1 < 0.62 ? rough1 + (noise(wx * 6.3, wy * 6.3 + shift) - 0.5) * 0.1 : rough1;

          if (wet > 0.5) {
            const depth = sample(wide, n, tx, ty);
            color[0] = SHALLOW[0]; color[1] = SHALLOW[1]; color[2] = SHALLOW[2];
            blend(WATER, smooth(0.5, 0.82, wet));
            blend(DEEP, smooth(0.45, 0.92, depth));
            blend(CURRENT, smooth(0.62, 0.9, noise(wx * 1.3 + 40, wy * 3.4)) * 0.35);
            if (wet < 0.545) blend(FOAM, 0.55);             // Uferschaum
            if (dirt) blend(MURK, dirt * (0.55 + noise(wx * 0.9, wy * 0.9 + shift) * 0.35));
          } else {
            if (broadAt !== px >> 2) {
              broadAt = px >> 2;
              broad = noise(wx * 0.19 + shift, wy * 0.19);
              dry = noise(wx * 0.37 + 71, wy * 0.37 + shift);
            }
            const medium = noise(wx * 0.75, wy * 0.75 + shift);
            const tone = broad * 0.65 + medium * 0.35;
            color[0] = GRASS[0]; color[1] = GRASS[1]; color[2] = GRASS[2];
            blend(GRASS_DARK, smooth(0.52, 0.28, tone));
            blend(GRASS_LIGHT, smooth(0.5, 0.74, tone));
            blend(DRY, smooth(0.66, 0.88, dry) * 0.75);
            const tuft = noise(wx * 5.2, wy * 5.2);
            const light = 0.93 + tuft * 0.14;
            color[0] *= light; color[1] *= light; color[2] *= light;
            const wooded = sample(woods, n, tx, ty) + ripple * 0.45;
            blend(FOREST_FLOOR, smooth(0.3, 0.72, wooded) * 0.88);
            if (wet > 0.34) {
              blend(SAND, smooth(0.34, 0.41, wet));
              blend(WET_SAND, smooth(0.455, 0.5, wet));
            }
          }

          const k = ((py - top) * width + (px - left)) * 4;
          data[k] = color[0];
          data[k + 1] = color[1];
          data[k + 2] = color[2];
          data[k + 3] = 255;
        }
      }
      context.putImageData(image, left, top);
      enlarge(left, top, width, height);
      decorate(s, left, top, width, height);
    }

    // Blumen, Grasbüschel und Steine; sie liegen flach auf dem Boden
    function decorate(s, left, top, width, height) {
      const n = s.size, unit = RES * DETAIL, origin = originOf(s);
      const context = canvas.getContext('2d');
      context.save();
      context.beginPath();
      context.rect(left * DETAIL, top * DETAIL, width * DETAIL, height * DETAIL);
      context.clip();
      const first = (v) => Math.max(0, Math.floor(v / RES) - 1);
      const last = (v) => Math.min(n - 1, Math.ceil(v / RES) + 1);
      for (let y = first(top); y <= last(top + height); y++) {
        for (let x = first(left); x <= last(left + width); x++) {
          if (s.terrain[y * n + x] !== TERRAIN.GRASS || sample(water, n, x + 0.5, y + 0.5) > 0.12) continue;
          // Fester Zufall je Feld, damit sich beim Nachzeichnen nichts verschiebt
          let a = (Math.imul((y - origin) * root.Sim.SIZE + (x - origin) + 1, 2654435761) ^ s.seed) >>> 0;
          const next = () => {
            a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
            return a / 4294967296;
          };
          const at = () => [(x + 0.1 + next() * 0.8) * unit, (y + 0.1 + next() * 0.8) * unit];
          context.lineWidth = 1.1;
          for (let k = 0; k < 4; k++) {
            const [px, py] = at();
            context.strokeStyle = next() < 0.5 ? 'rgba(52,78,30,.55)' : 'rgba(168,184,96,.55)';
            context.beginPath();
            context.moveTo(px - 2, py - 2);
            context.lineTo(px, py + 1);
            context.lineTo(px - 0.5, py - 3.5);
            context.moveTo(px, py + 1);
            context.lineTo(px + 2.5, py - 1.5);
            context.stroke();
          }
          const kind = next();
          if (kind < 0.16) {
            const color = ['#f3ecd2', '#f0d658', '#d98a9c', '#b9a4e0'][Math.floor(next() * 4)];
            const [cx, cy] = at();
            context.fillStyle = color;
            for (let k = 0; k < 9; k++) context.fillRect(cx + (next() - 0.5) * 13, cy + (next() - 0.5) * 13, 1.7, 1.7);
          } else if (kind > 0.93) {
            const [cx, cy] = at();
            for (let k = 0; k < 3; k++) {
              const px = cx + (next() - 0.5) * 9, py = cy + (next() - 0.5) * 9, r = 1.4 + next() * 2;
              context.fillStyle = 'rgba(40,48,30,.4)';
              context.beginPath();
              context.ellipse(px + 1, py + 1, r, r * 0.85, 0, 0, Math.PI * 2);
              context.fill();
              context.fillStyle = '#a7a596';
              context.beginPath();
              context.ellipse(px, py, r, r * 0.85, 0, 0, Math.PI * 2);
              context.fill();
            }
          }
        }
      }
      context.restore();
    }

    function enlarge(left, top, width, height) {
      const context = canvas.getContext('2d');
      const x = left * DETAIL, y = top * DETAIL, w = width * DETAIL, h = height * DETAIL;
      context.drawImage(base, left, top, width, height, x, y, w, h);
      if (!grain) grain = context.createPattern(grainTile(), 'repeat');
      context.fillStyle = grain;
      context.fillRect(x, y, w, h);
    }

    // Beim ersten Mal alles zeichnen, danach nur geänderte Stellen (etwa gerodeten Wald)
    function update(s, murk) {
      const n = s.size;
      const recolor = murk !== dirt;
      dirt = murk;
      const grown = known && known.length !== s.terrain.length;
      if (s !== city || !known || recolor || grown) {
        const sameLand = !recolor && !grown && known && s.terrain.every((v, i) => v === known[i]) && city &&
          city.seed === s.seed;
        city = s;
        if (!sameLand) {
          base.width = base.height = n * RES;
          canvas.width = canvas.height = n * RES * DETAIL;
          grain = null;
          fields(s);
          paintRegion(s, 0, 0, n * RES, n * RES);
          known = s.terrain.slice();
        }
        return;
      }
      let minX = n, minY = n, maxX = -1, maxY = -1;
      for (let i = 0; i < known.length; i++) {
        if (known[i] === s.terrain[i]) continue;
        const x = i % n, y = (i / n) | 0;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        known[i] = s.terrain[i];
      }
      if (maxX < 0) return;
      fields(s);
      paintRegion(s,
        Math.max(0, (minX - 3) * RES), Math.max(0, (minY - 3) * RES),
        Math.min(n * RES, (maxX + 4) * RES), Math.min(n * RES, (maxY + 4) * RES));
    }

    // Seitenwände der Erdscholle unter der Karte
    function drawCliffs(ctx, s) {
      const n = s.size;
      const strip = (a, b, from, to, color) => {
        ctx.beginPath();
        ctx.moveTo(a[0], a[1] + from);
        ctx.lineTo(b[0], b[1] + from);
        ctx.lineTo(b[0], b[1] + to);
        ctx.lineTo(a[0], a[1] + to);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      };
      const corner = (x, y) => [(x - y) * HW, (x + y) * HH];
      const sides = [
        { tile: (k) => (n - 1) * n + k, a: (k) => corner(k, n), b: (k) => corner(k + 1, n), colors: ['#7a5a3c', '#5f4630', '#473a31', '#4b7f94'] },
        { tile: (k) => k * n + n - 1, a: (k) => corner(n, k + 1), b: (k) => corner(n, k), colors: ['#5d442d', '#473424', '#352b25', '#356074'] }
      ];
      for (const side of sides) {
        for (let k = 0; k < n; k++) {
          const a = side.a(k), b = side.b(k);
          strip(a, b, 0, 13, side.colors[0]);
          strip(a, b, 13, 24, side.colors[1]);
          strip(a, b, 24, 34, side.colors[2]);
          if (s.terrain[side.tile(k)] === TERRAIN.WATER) strip(a, b, 0, 9, side.colors[3]);
          else strip(a, b, 0, 2.5, '#5c7436');
        }
      }
    }

    function draw(ctx, s, murk = 0) {
      update(s, murk);
      drawCliffs(ctx, s);
      ctx.save();
      const unit = RES * DETAIL;
      ctx.transform(HW / unit, HH / unit, -HW / unit, HH / unit, 0, 0);
      ctx.drawImage(canvas, 0, 0);
      ctx.restore();
    }

    return { draw };
  }

  root.Landscape = { create };
})(window);
