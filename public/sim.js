/* Stadtbaumeister – Spiellogik (ohne Grafik, läuft auch in Node) */
(function (root) {
  'use strict';

  const SIZE = 56;

  const TERRAIN = { GRASS: 0, WATER: 1, FOREST: 2 };

  const T = {
    NONE: 0, ROAD: 1, RES: 2, COM: 3, IND: 4,
    COAL: 5, WIND: 6, POLICE: 7, FIRE: 8, SCHOOL: 9, PARK: 10, RUBBLE: 11
  };

  const BUILDINGS = {
    [T.ROAD]:   { name: 'Straße',       cost: 10,   upkeep: 0.2 },
    [T.RES]:    { name: 'Wohngebiet',   cost: 20,   upkeep: 0 },
    [T.COM]:    { name: 'Gewerbe',      cost: 20,   upkeep: 0 },
    [T.IND]:    { name: 'Industrie',    cost: 20,   upkeep: 0 },
    [T.COAL]:   { name: 'Kohlekraftwerk', cost: 3000, upkeep: 60, power: 300 },
    [T.WIND]:   { name: 'Windrad',      cost: 900,  upkeep: 10, power: 55 },
    [T.POLICE]: { name: 'Polizei',      cost: 600,  upkeep: 35, radius: 9 },
    [T.FIRE]:   { name: 'Feuerwehr',    cost: 600,  upkeep: 35, radius: 9 },
    [T.SCHOOL]: { name: 'Schule',       cost: 800,  upkeep: 45, radius: 9 },
    [T.PARK]:   { name: 'Park',         cost: 60,   upkeep: 1.5 },
    [T.RUBBLE]: { name: 'Trümmer',      cost: 0,    upkeep: 0 }
  };

  const BULLDOZE = 'bulldoze';
  const BULLDOZE_COST = 5;
  const BRIDGE_COST = 50;
  const CLEAR_COST = 5;

  // Einwohner bzw. Arbeitsplätze je Ausbaustufe
  const RES_POP = [0, 8, 22, 50];
  const COM_JOBS = [0, 5, 14, 30];
  const IND_JOBS = [0, 7, 18, 36];

  const MILESTONES = [
    { pop: 100,   name: 'Dorf',       bonus: 1000 },
    { pop: 500,   name: 'Kleinstadt', bonus: 2000 },
    { pop: 2000,  name: 'Stadt',      bonus: 5000 },
    { pop: 5000,  name: 'Großstadt',  bonus: 10000 },
    { pop: 12000, name: 'Metropole',  bonus: 25000 }
  ];

  const isZone = (t) => t === T.RES || t === T.COM || t === T.IND;
  const conducts = (t) => t !== T.NONE && t !== T.RUBBLE;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  /* ---------- Zufall (mit Startwert, damit Karten reproduzierbar sind) ---------- */
  function rand(s) {
    s.rng = (s.rng + 0x6D2B79F5) >>> 0;
    let t = s.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function valueNoise(s, size, cell) {
    const g = Math.ceil(size / cell) + 2;
    const pts = [];
    for (let i = 0; i < g * g; i++) pts.push(rand(s));
    const smooth = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const gx = x / cell, gy = y / cell;
      const x0 = Math.floor(gx), y0 = Math.floor(gy);
      const fx = smooth(gx - x0), fy = smooth(gy - y0);
      const p = (i, j) => pts[j * g + i];
      const a = p(x0, y0) + (p(x0 + 1, y0) - p(x0, y0)) * fx;
      const b = p(x0, y0 + 1) + (p(x0 + 1, y0 + 1) - p(x0, y0 + 1)) * fx;
      return a + (b - a) * fy;
    };
  }

  function generateTerrain(s) {
    const n = s.size;
    const lakes = valueNoise(s, n, 11);
    const woods = valueNoise(s, n, 7);
    const detail = valueNoise(s, n, 3);

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        if (lakes(x, y) * 0.8 + detail(x, y) * 0.2 > 0.76) s.terrain[i] = TERRAIN.WATER;
        else if (woods(x, y) * 0.75 + detail(x, y) * 0.25 > 0.66) s.terrain[i] = TERRAIN.FOREST;
        s.variant[i] = Math.floor(rand(s) * 256);
      }
    }

    // Ein Fluss quer durch die Karte
    const vertical = rand(s) < 0.5;
    const base = n * (rand(s) < 0.5 ? 0.22 : 0.76);
    const phase = rand(s) * 6.28;
    for (let a = 0; a < n; a++) {
      const c = Math.round(base + Math.sin(a / 8 + phase) * 4 + Math.sin(a / 3.7) * 1.2);
      for (let w = 0; w < 3; w++) {
        const b = c + w;
        if (b < 0 || b >= n) continue;
        s.terrain[vertical ? a * n + b : b * n + a] = TERRAIN.WATER;
      }
    }
  }

  function create(seed, size = SIZE) {
    const n2 = size * size;
    const s = {
      size,
      seed: seed >>> 0,
      rng: seed >>> 0,
      money: 20000,
      tax: 9,
      month: 0,
      disasters: true,
      milestone: 0,
      terrain: new Uint8Array(n2),
      type: new Uint8Array(n2),
      level: new Uint8Array(n2),
      burning: new Uint8Array(n2),
      variant: new Uint8Array(n2),
      // abgeleitete Werte
      powered: new Uint8Array(n2),
      access: new Uint8Array(n2),
      police: new Uint8Array(n2),
      fire: new Uint8Array(n2),
      school: new Uint8Array(n2),
      pollution: new Float32Array(n2),
      crime: new Float32Array(n2),
      value: new Float32Array(n2),
      stats: {},
      budget: { income: 0, upkeep: 0 }
    };
    generateTerrain(s);
    recompute(s);
    return s;
  }

  /* ---------- Bauen ---------- */
  function canBuild(s, x, y, tool) {
    if (x < 0 || y < 0 || x >= s.size || y >= s.size) return { ok: false, cost: 0, reason: 'Außerhalb der Karte' };
    const i = y * s.size + x;
    const type = s.type[i], terrain = s.terrain[i];

    if (tool === BULLDOZE) {
      if (type === T.NONE && terrain !== TERRAIN.FOREST) return { ok: false, cost: 0, reason: 'Nichts abzureißen' };
      return { ok: true, cost: BULLDOZE_COST };
    }
    if (s.burning[i]) return { ok: false, cost: 0, reason: 'Hier brennt es!' };
    if (type === tool) return { ok: false, cost: 0, reason: 'Steht schon da' };
    const replaceable = type === T.NONE || type === T.RUBBLE || (isZone(type) && s.level[i] === 0);
    if (!replaceable) return { ok: false, cost: 0, reason: 'Feld ist belegt – erst abreißen' };

    if (terrain === TERRAIN.WATER) {
      if (tool === T.ROAD) return { ok: true, cost: BRIDGE_COST };
      return { ok: false, cost: 0, reason: 'Auf Wasser kann nur eine Brücke gebaut werden' };
    }
    const extra = terrain === TERRAIN.FOREST || type === T.RUBBLE ? CLEAR_COST : 0;
    return { ok: true, cost: BUILDINGS[tool].cost + extra };
  }

  function build(s, tiles, tool) {
    let built = 0, spent = 0, broke = false, reason = '';
    for (const [x, y] of tiles) {
      const check = canBuild(s, x, y, tool);
      if (!check.ok) { reason = reason || check.reason; continue; }
      // Abreißen geht auch ohne Geld, sonst könnte man sich nicht mehr retten
      if (tool !== BULLDOZE && check.cost > s.money) { broke = true; continue; }
      const i = y * s.size + x;
      s.money -= check.cost;
      spent += check.cost;
      built++;
      if (s.terrain[i] === TERRAIN.FOREST) s.terrain[i] = TERRAIN.GRASS;
      s.type[i] = tool === BULLDOZE ? T.NONE : tool;
      s.level[i] = 0;
      s.burning[i] = 0;
    }
    if (built) recompute(s);
    return { built, spent, broke, reason };
  }

  /* ---------- Abgeleitete Werte ---------- */
  function forRadius(s, cx, cy, r, fn) {
    const n = s.size;
    for (let y = Math.max(0, cy - r); y <= Math.min(n - 1, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x <= Math.min(n - 1, cx + r); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r + 0.5) fn(y * n + x, d);
      }
    }
  }

  function neighbors(s, i) {
    const n = s.size, x = i % n, y = (i / n) | 0, out = [];
    if (x > 0) out.push(i - 1);
    if (x < n - 1) out.push(i + 1);
    if (y > 0) out.push(i - n);
    if (y < n - 1) out.push(i + n);
    return out;
  }

  // Strom überbrückt eine Lücke von einem Feld – genauso weit wie der Straßenanschluss reicht
  const REACH = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d > 0 && d <= 2) REACH.push([dx, dy]);
    }
  }

  function powerNeighbors(s, i) {
    const n = s.size, x = i % n, y = (i / n) | 0, out = [];
    for (const [dx, dy] of REACH) {
      const ax = x + dx, ay = y + dy;
      if (ax >= 0 && ay >= 0 && ax < n && ay < n) out.push(ay * n + ax);
    }
    return out;
  }

  function powerUse(type, level) {
    if (isZone(type)) return 1 + level;
    if (type === T.POLICE || type === T.FIRE || type === T.SCHOOL) return 4;
    return 0;
  }

  // Strom fließt über zusammenhängende Straßen, Zonen und Gebäude.
  // Jedes Netz wird von seinen Kraftwerken aus versorgt, bis die Leistung erschöpft ist.
  function computePower(s) {
    s.powered.fill(0);
    const seen = new Uint8Array(s.type.length);
    let supply = 0, demand = 0, idlePlants = 0;
    for (let i = 0; i < s.type.length; i++) demand += powerUse(s.type[i], s.level[i]);

    for (let start = 0; start < s.type.length; start++) {
      const b = BUILDINGS[s.type[start]];
      if (!b || !b.power || seen[start]) continue;

      const net = [start];
      seen[start] = 1;
      for (let h = 0; h < net.length; h++) {
        for (const j of powerNeighbors(s, net[h])) {
          if (!seen[j] && conducts(s.type[j]) && !s.burning[j]) { seen[j] = 1; net.push(j); }
        }
      }
      const plants = net.filter((i) => BUILDINGS[s.type[i]].power && !s.burning[i]);
      let capacity = plants.reduce((sum, i) => sum + BUILDINGS[s.type[i]].power, 0);
      supply += capacity;
      if (!net.some((i) => powerUse(s.type[i], s.level[i]) > 0)) idlePlants += plants.length;

      // Breitensuche von allen Kraftwerken: nahe Felder bekommen zuerst Strom
      const queue = plants.slice();
      const done = new Set(queue);
      for (let h = 0; h < queue.length; h++) {
        const i = queue[h];
        const use = powerUse(s.type[i], s.level[i]);
        if (use <= capacity) { capacity -= use; s.powered[i] = 1; }
        for (const j of powerNeighbors(s, i)) {
          if (!done.has(j) && conducts(s.type[j]) && !s.burning[j]) { done.add(j); queue.push(j); }
        }
      }
    }
    s.stats.powerSupply = supply;
    s.stats.powerDemand = demand;
    s.stats.idlePlants = idlePlants;
  }

  function computeMaps(s) {
    const n = s.size, len = n * n;
    const parkBonus = new Float32Array(len);
    const waterBonus = new Float32Array(len);
    const woodBonus = new Float32Array(len);
    const density = new Float32Array(len);
    s.access.fill(0); s.police.fill(0); s.fire.fill(0); s.school.fill(0);
    s.pollution.fill(0);

    for (let i = 0; i < len; i++) {
      const x = i % n, y = (i / n) | 0, type = s.type[i], level = s.level[i];

      if (type === T.ROAD) {
        // Zonen brauchen eine Straße in höchstens 2 Feldern Abstand
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (Math.abs(dx) + Math.abs(dy) > 2) continue;
            const ax = x + dx, ay = y + dy;
            if (ax >= 0 && ay >= 0 && ax < n && ay < n) s.access[ay * n + ax] = 1;
          }
        }
      }

      if (type === T.COAL) forRadius(s, x, y, 8, (j, d) => { s.pollution[j] += 0.95 * (1 - d / 9); });
      if (type === T.IND && level) forRadius(s, x, y, 4, (j, d) => { s.pollution[j] += 0.055 * level * (1 - d / 5); });

      if (type === T.PARK) {
        forRadius(s, x, y, 4, (j, d) => {
          parkBonus[j] += 0.2 * (1 - d / 5);
          s.pollution[j] -= 0.04 * (1 - d / 5);
        });
      }
      if (s.terrain[i] === TERRAIN.WATER) forRadius(s, x, y, 3, (j, d) => { waterBonus[j] += 0.05 * (1 - d / 4); });
      if (s.terrain[i] === TERRAIN.FOREST) {
        forRadius(s, x, y, 2, (j, d) => {
          woodBonus[j] += 0.03 * (1 - d / 3);
          s.pollution[j] -= 0.015 * (1 - d / 3);
        });
      }
      if (isZone(type) && level) forRadius(s, x, y, 3, (j) => { density[j] += level; });

      if (s.powered[i] && !s.burning[i]) {
        const cover = type === T.POLICE ? s.police : type === T.FIRE ? s.fire : type === T.SCHOOL ? s.school : null;
        if (cover) forRadius(s, x, y, BUILDINGS[type].radius, (j) => { cover[j] = 1; });
      }
    }

    for (let i = 0; i < len; i++) {
      s.pollution[i] = clamp(s.pollution[i], 0, 1);
      const crime = clamp((density[i] - 22) / 110, 0, 0.7);
      s.crime[i] = s.police[i] ? crime * 0.2 : crime;
      s.value[i] = clamp(
        0.32 +
        Math.min(0.25, waterBonus[i]) +
        Math.min(0.35, parkBonus[i]) +
        Math.min(0.12, woodBonus[i]) +
        (s.school[i] ? 0.1 : 0) +
        (s.police[i] ? 0.06 : 0) -
        s.pollution[i] * 0.6 -
        s.crime[i] * 0.35,
        0, 1);
    }
  }

  function countCity(s) {
    let pop = 0, comJobs = 0, indJobs = 0;
    let resTiles = 0, polluted = 0, crime = 0, school = 0, value = 0, dark = 0, zones = 0, noRoad = 0;
    for (let i = 0; i < s.type.length; i++) {
      const type = s.type[i], level = s.level[i];
      if (isZone(type)) {
        zones++;
        if (!s.powered[i]) dark++;
        if (!s.access[i]) noRoad++;
      }
      if (type === T.RES) {
        pop += RES_POP[level];
        if (level) {
          resTiles++;
          polluted += s.pollution[i];
          crime += s.crime[i];
          school += s.school[i];
          value += s.value[i];
        }
      } else if (type === T.COM) comJobs += COM_JOBS[level];
      else if (type === T.IND) indJobs += IND_JOBS[level];
    }
    const st = s.stats;
    st.pop = pop;
    st.comJobs = comJobs;
    st.indJobs = indJobs;
    st.zones = zones;
    st.dark = dark;
    st.noRoad = noRoad;
    st.avgPollution = resTiles ? polluted / resTiles : 0;
    st.avgCrime = resTiles ? crime / resTiles : 0;
    st.schoolShare = resTiles ? school / resTiles : 0;
    st.avgValue = resTiles ? value / resTiles : 0.4;
    st.happiness = Math.round(clamp(
      58 +
      st.schoolShare * 10 +
      (st.avgValue - 0.4) * 60 -
      st.avgPollution * 70 -
      st.avgCrime * 50 -
      (s.tax - 9) * 3 -
      (zones ? (dark / zones) * 30 : 0),
      0, 100));
    updateDemand(s);
  }

  // Nachfrage je Zonentyp von -1 (Überangebot) bis +1 (dringend gebraucht)
  function updateDemand(s) {
    const st = s.stats;
    const workers = st.pop * 0.5;
    const jobs = st.comJobs + st.indJobs;
    const taxEffect = -(s.tax - 9) * 0.09;
    const mood = (st.happiness - 55) / 150;

    const need = (target, have) => clamp((target - have) / (20 + have * 0.15), -1, 1);

    st.demandRes = clamp(need(jobs + 35, workers) + taxEffect + mood, -1, 1);
    st.demandCom = clamp(need(st.pop * 0.23 + 4, st.comJobs) + taxEffect, -1, 1);
    st.demandInd = clamp(need(workers * 0.62 + 24, st.indJobs) + taxEffect, -1, 1);
  }

  function recompute(s) {
    computePower(s);
    computeMaps(s);
    countCity(s);
  }

  /* ---------- Ein Monat vergeht ---------- */
  function wantedLevelOk(s, i, type, next) {
    if (next === 1) return true;
    if (type === T.RES) {
      if (next === 2) return s.value[i] >= 0.38;
      return s.value[i] >= 0.55 && s.school[i] === 1;
    }
    if (type === T.COM) {
      if (next === 2) return s.value[i] >= 0.34;
      return s.value[i] >= 0.5 && s.police[i] === 1;
    }
    if (next === 2) return true;
    return s.fire[i] === 1;
  }

  function setLevel(s, i, level) {
    const type = s.type[i], old = s.level[i], st = s.stats;
    s.level[i] = level;
    if (type === T.RES) st.pop += RES_POP[level] - RES_POP[old];
    else if (type === T.COM) st.comJobs += COM_JOBS[level] - COM_JOBS[old];
    else st.indJobs += IND_JOBS[level] - IND_JOBS[old];
    updateDemand(s);
  }

  function growZones(s) {
    const order = [];
    for (let i = 0; i < s.type.length; i++) if (isZone(s.type[i]) && !s.burning[i]) order.push(i);
    for (let k = order.length - 1; k > 0; k--) {
      const j = Math.floor(rand(s) * (k + 1));
      [order[k], order[j]] = [order[j], order[k]];
    }

    for (const i of order) {
      const type = s.type[i], level = s.level[i];
      const demand = type === T.RES ? s.stats.demandRes : type === T.COM ? s.stats.demandCom : s.stats.demandInd;

      if (!s.powered[i] || !s.access[i]) {
        if (level && rand(s) < 0.12) setLevel(s, i, level - 1);
        continue;
      }
      if (type === T.RES && s.pollution[i] > 0.45) {
        if (level && rand(s) < 0.08) setLevel(s, i, level - 1);
        continue;
      }
      if (demand < -0.25) {
        if (level && rand(s) < 0.04 * -demand) setLevel(s, i, level - 1);
        continue;
      }
      if (demand > 0.05 && level < 3 && wantedLevelOk(s, i, type, level + 1)) {
        const chance = demand * (level === 0 ? 0.22 : level === 1 ? 0.06 : 0.035);
        if (rand(s) < chance) setLevel(s, i, level + 1);
      }
    }
  }

  function ignite(s, i) {
    if (s.burning[i]) return false;
    if (s.type[i] === T.ROAD || s.type[i] === T.RUBBLE || s.terrain[i] === TERRAIN.WATER) return false;
    if (s.type[i] === T.NONE && s.terrain[i] !== TERRAIN.FOREST) return false;
    s.burning[i] = 1;
    return true;
  }

  function updateFires(s, events) {
    const burning = [];
    for (let i = 0; i < s.burning.length; i++) if (s.burning[i]) burning.push(i);

    for (const i of burning) {
      if (s.fire[i] && rand(s) < 0.75) { s.burning[i] = 0; continue; }
      if (!s.fire[i]) {
        for (const j of neighbors(s, i)) if (rand(s) < 0.07) ignite(s, j);
      }
      s.burning[i]++;
      if (s.burning[i] > 3) {
        s.burning[i] = 0;
        if (s.type[i] !== T.NONE) { s.type[i] = T.RUBBLE; s.level[i] = 0; }
        else s.terrain[i] = TERRAIN.GRASS;
      }
    }

    if (!s.disasters || s.stats.pop < 200 || burning.length || rand(s) > 0.016) return;
    const targets = [];
    for (let i = 0; i < s.type.length; i++) {
      if (s.level[i] > 0 && !(s.fire[i] && rand(s) < 0.7)) targets.push(i);
    }
    if (!targets.length) return;
    const i = targets[Math.floor(rand(s) * targets.length)];
    if (ignite(s, i)) {
      events.push({
        kind: 'alarm',
        text: s.fire[i] ? 'Feuer! Die Feuerwehr ist unterwegs.' : 'Feuer! Hier ist keine Feuerwehr in der Nähe.',
        x: i % s.size, y: (i / s.size) | 0
      });
    }
  }

  function computeBudget(s) {
    const st = s.stats;
    const income = (st.pop * 0.28 + (st.comJobs + st.indJobs) * 0.3) * (s.tax / 9);
    let upkeep = 0;
    for (let i = 0; i < s.type.length; i++) {
      const b = BUILDINGS[s.type[i]];
      if (b) upkeep += b.upkeep;
    }
    return { income: Math.round(income), upkeep: Math.round(upkeep) };
  }

  function tick(s) {
    const events = [];
    s.month++;
    recompute(s);
    growZones(s);
    updateFires(s, events);
    recompute(s);

    s.budget = computeBudget(s);
    const before = s.money;
    s.money += s.budget.income - s.budget.upkeep;
    if (before >= 0 && s.money < 0) {
      events.push({ kind: 'alarm', text: 'Die Stadtkasse ist leer! Erhöhe die Steuern oder spare Unterhalt.' });
    }

    while (s.milestone < MILESTONES.length && s.stats.pop >= MILESTONES[s.milestone].pop) {
      const m = MILESTONES[s.milestone++];
      s.money += m.bonus;
      events.push({ kind: 'good', text: `Glückwunsch! Deine Siedlung ist jetzt: ${m.name}. Förderung: ${m.bonus} €` });
    }
    return events;
  }

  // Der wichtigste Ratschlag für den aktuellen Zustand
  function advice(s) {
    const st = s.stats;
    const has = (t) => s.type.includes(t);
    if (!has(T.ROAD)) return 'Baue zuerst eine Straße.';
    if (!has(T.COAL) && !has(T.WIND)) return 'Deine Stadt braucht Strom: Baue ein Kraftwerk an eine Straße.';
    if (!has(T.RES)) return 'Weise Wohngebiete aus – höchstens 2 Felder von einer Straße entfernt.';
    if (!has(T.IND)) return 'Die Leute brauchen Arbeit: Weise Industrie aus (nicht direkt neben die Wohnungen).';
    if (st.idlePlants && st.dark) return 'Ein Kraftwerk versorgt niemanden. Verbinde es per Straße mit der Stadt.';
    if (st.powerDemand > st.powerSupply) return 'Der Strom reicht nicht. Baue ein weiteres Kraftwerk.';
    if (st.dark > Math.max(2, st.zones * 0.08)) return 'Einige Zonen sind nicht ans Stromnetz angeschlossen (Ansicht „Strom“).';
    if (st.noRoad > Math.max(2, st.zones * 0.08)) return 'Einige Zonen liegen zu weit von einer Straße entfernt.';
    if (s.money < 0) return 'Schulden! Prüfe Steuern und Unterhalt.';
    if (st.avgPollution > 0.2) return 'Die Bewohner klagen über Dreck. Halte Industrie und Kohle fern von Wohnungen, Parks helfen.';
    if (st.avgCrime > 0.15) return 'Die Kriminalität steigt. Eine Polizeiwache hilft.';
    if (st.pop > 300 && st.schoolShare < 0.5) return 'Für große Wohnhäuser braucht es Schulen und Parks.';
    if (s.disasters && st.pop > 200 && !has(T.FIRE)) return 'Ohne Feuerwehr kann ein Brand viel zerstören.';
    if (s.tax > 12) return 'Hohe Steuern schrecken Zuzügler ab.';
    if (st.demandRes > 0.4) return 'Wohnraum ist gefragt.';
    if (st.demandInd > 0.4) return 'Die Industrie sucht Flächen.';
    if (st.demandCom > 0.4) return 'Geschäfte würden sich gern ansiedeln.';
    return 'Alles läuft. Parks, Schulen und Wasserlage lassen Häuser höher wachsen.';
  }

  /* ---------- Speichern ---------- */
  const SAVED_ARRAYS = ['terrain', 'type', 'level', 'burning', 'variant'];

  function serialize(s) {
    const out = {
      version: 1, size: s.size, seed: s.seed, rng: s.rng, money: s.money, tax: s.tax,
      month: s.month, disasters: s.disasters, milestone: s.milestone, budget: s.budget
    };
    for (const key of SAVED_ARRAYS) out[key] = Array.from(s[key]).join(',');
    return JSON.stringify(out);
  }

  function deserialize(json) {
    const d = JSON.parse(json);
    if (!d || d.version !== 1 || d.size !== SIZE) throw new Error('Unbekannter Spielstand');
    const s = create(d.seed, d.size);
    // Spielstände kommen auch aus dem Netz: unbekannte Werte würden das Spiel abstürzen lassen
    const limits = { terrain: 2, type: T.RUBBLE, level: 3, burning: 10, variant: 255 };
    for (const key of SAVED_ARRAYS) {
      const values = String(d[key]).split(',').map(Number);
      const valid = values.length === s[key].length &&
        values.every((v) => Number.isInteger(v) && v >= 0 && v <= limits[key]);
      if (!valid) throw new Error('Spielstand ist beschädigt');
      s[key].set(values);
    }
    for (const key of ['rng', 'money', 'tax', 'month', 'milestone']) {
      if (!Number.isFinite(d[key])) throw new Error('Spielstand ist beschädigt');
      s[key] = d[key];
    }
    s.tax = clamp(Math.round(s.tax), 0, 20);
    s.disasters = d.disasters === true;
    const budget = d.budget || {};
    s.budget = { income: Number(budget.income) || 0, upkeep: Number(budget.upkeep) || 0 };
    recompute(s);
    return s;
  }

  const Sim = {
    SIZE, TERRAIN, T, BUILDINGS, BULLDOZE, BULLDOZE_COST, BRIDGE_COST,
    RES_POP, COM_JOBS, IND_JOBS, MILESTONES,
    isZone, create, canBuild, build, recompute, tick, advice, computeBudget,
    serialize, deserialize, ignite
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
  else root.Sim = Sim;
})(typeof globalThis !== 'undefined' ? globalThis : this);
