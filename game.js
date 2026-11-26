/* Stadtbaumeister – Oberfläche, Eingaben und Spielschleife */
(function () {
  'use strict';
  const { T } = Sim;
  const SAVE_KEY = 'stadtbaumeister.v1';
  const MONTH_MS = [0, 2000, 800, 280];
  const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

  const TOOLS = [
    { id: 'hand', name: 'Ansehen', color: '#cfd8e0', key: 'Esc' },
    { id: T.ROAD, color: '#77777c', key: '1', shape: 'line' },
    { id: T.RES, color: '#43c25b', key: '2', shape: 'area' },
    { id: T.COM, color: '#4a90f0', key: '3', shape: 'area' },
    { id: T.IND, color: '#e8b012', key: '4', shape: 'area' },
    { id: T.COAL, color: '#4b4d55', key: '5' },
    { id: T.WIND, color: '#ffffff', key: '6' },
    { id: T.POLICE, color: '#2d52a8', key: '7' },
    { id: T.FIRE, color: '#d6483a', key: '8' },
    { id: T.SCHOOL, color: '#e3a03a', key: '9' },
    { id: T.PARK, color: '#9be070', key: '0', shape: 'area' },
    { id: Sim.BULLDOZE, name: 'Abriss', color: '#a0522d', key: 'X', shape: 'area' }
  ];

  const $ = (id) => document.getElementById(id);
  const canvas = $('map');
  const minimap = $('minimap');
  const renderer = Renderer.create(canvas);
  const cam = renderer.cam;

  let state = null;
  let tool = TOOLS[0];
  let speed = 1;
  let monthClock = 0;
  let lastFrame = 0;
  let hover = null;        // Kachel unter dem Mauszeiger
  let drag = null;         // laufende Maus- oder Fingergeste
  let selected = null;     // angeklickte Kachel (Info-Fenster)
  let marker = null;       // Brandmarkierung
  const pointers = new Map();
  const keys = new Set();
  const view = { overlay: 'none', preview: [], markers: [], radius: null, cars: new Map() };

  const euro = (v) => `${Math.round(v).toLocaleString('de-DE')} €`;
  const inMap = (x, y) => x >= 0 && y >= 0 && x < Sim.SIZE && y < Sim.SIZE;

  /* ---------- Speichern und Laden ---------- */
  function save() {
    try { localStorage.setItem(SAVE_KEY, Sim.serialize(state)); } catch (e) { /* Speicher gesperrt */ }
  }

  function load() {
    try {
      const json = localStorage.getItem(SAVE_KEY);
      return json ? Sim.deserialize(json) : null;
    } catch (e) {
      console.warn('Spielstand konnte nicht geladen werden:', e);
      return null;
    }
  }

  function newCity() {
    state = Sim.create(Math.floor(Math.random() * 4294967295));
    state.disasters = $('disasters').checked;
    cars.length = 0;
    selected = null;
    marker = null;
    $('info').hidden = true;
    $('toasts').textContent = '';
    cam.zoom = window.innerWidth < 760 ? 0.6 : 0.85;
    centerOnLand();
    setSpeed(1);
    updateHud();
  }

  // Kamera auf die Mitte; die Karte ist dort fast immer bebaubar
  function centerOnLand() {
    renderer.centerOn(Sim.SIZE / 2, Sim.SIZE / 2);
  }

  /* ---------- Anzeige ---------- */
  function updateHud() {
    const st = state.stats;
    $('date').textContent = `${MONTHS[state.month % 12]} ${1900 + Math.floor(state.month / 12)}`;
    $('money').textContent = euro(state.money);
    $('money').classList.toggle('bad', state.money < 0);
    const budget = Sim.computeBudget(state);
    const diff = budget.income - budget.upkeep;
    $('balance').textContent = `${diff >= 0 ? '+' : ''}${euro(diff)} / Monat`;
    $('balance').className = diff < 0 ? 'bad' : diff > 0 ? 'good' : '';
    $('pop').textContent = st.pop.toLocaleString('de-DE');
    $('rank').textContent = state.milestone ? Sim.MILESTONES[state.milestone - 1].name : 'Baugrund';
    $('happy').textContent = st.pop ? `${st.happiness} %` : '–';
    $('power').textContent = `${st.powerDemand} / ${st.powerSupply}`;
    $('power').classList.toggle('bad', st.powerDemand > st.powerSupply);
    for (const [id, value] of [['dRes', st.demandRes], ['dCom', st.demandCom], ['dInd', st.demandInd]]) {
      const bar = $(id);
      const size = Math.abs(value) * 50;
      bar.style.height = `${size}%`;
      bar.style.bottom = value >= 0 ? '50%' : `${50 - size}%`;
    }
    $('tax').value = state.tax;
    $('taxValue').textContent = `${state.tax} %`;
    $('advice').textContent = `💡 ${Sim.advice(state)}`;
    if (selected) showInfo(selected[0], selected[1]);
    document.documentElement.style.setProperty('--top', `${$('topbar').offsetHeight + 16}px`);
  }

  function toast(text, kind = '', onClick) {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    el.addEventListener('click', () => { if (onClick) onClick(); el.remove(); });
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), kind === 'good' || kind === 'alarm' ? 8000 : 3000);
  }

  let lastNotice = 0;
  function notice(text) {
    if (performance.now() - lastNotice < 1200) return;
    lastNotice = performance.now();
    toast(text);
  }

  function showInfo(x, y) {
    const i = y * Sim.SIZE + x;
    const type = state.type[i], level = state.level[i];
    const terrain = ['Wiese', 'Wasser', 'Wald'][state.terrain[i]];
    const title = type === T.NONE ? terrain : type === T.ROAD && state.terrain[i] === 1 ? 'Brücke' : Sim.BUILDINGS[type].name;
    const rows = [];
    let hint = '';
    if (Sim.isZone(type)) {
      rows.push(['Ausbaustufe', `${level} von 3`]);
      if (type === T.RES) rows.push(['Einwohner', Sim.RES_POP[level]]);
      else rows.push(['Arbeitsplätze', (type === T.COM ? Sim.COM_JOBS : Sim.IND_JOBS)[level]]);
      const demand = type === T.RES ? state.stats.demandRes : type === T.COM ? state.stats.demandCom : state.stats.demandInd;
      if (!state.powered[i]) hint = 'Kein Strom.';
      else if (!state.access[i]) hint = 'Keine Straße in der Nähe.';
      else if (type === T.RES && state.pollution[i] > 0.45) hint = 'Zu schmutzig zum Wohnen.';
      else if (level < 3 && demand <= 0.05) hint = 'Zurzeit keine Nachfrage.';
      else if (level === 1 && type === T.RES && state.value[i] < 0.38) hint = 'Zum Wachsen fehlt Bodenwert (Parks, Wasser, weniger Schmutz).';
      else if (level === 1 && type === T.COM && state.value[i] < 0.34) hint = 'Zum Wachsen fehlt Bodenwert.';
      else if (level === 2 && type === T.RES && (state.value[i] < 0.55 || !state.school[i])) hint = 'Für Stufe 3 braucht es eine Schule und hohen Bodenwert.';
      else if (level === 2 && type === T.COM && (state.value[i] < 0.5 || !state.police[i])) hint = 'Für Stufe 3 braucht es Polizeischutz und guten Bodenwert.';
      else if (level === 2 && type === T.IND && !state.fire[i]) hint = 'Für Stufe 3 braucht es eine Feuerwehr.';
    } else if (type !== T.NONE && type !== T.RUBBLE) {
      const b = Sim.BUILDINGS[type];
      rows.push(['Unterhalt', `${b.upkeep.toLocaleString('de-DE')} € / Monat`]);
      if (b.power) rows.push(['Leistung', b.power]);
      if (b.radius) {
        rows.push(['Reichweite', `${b.radius} Felder`]);
        if (!state.powered[i]) hint = 'Ohne Strom außer Betrieb.';
      }
    }
    if (state.terrain[i] !== 1) {
      rows.push(['Bodenwert', `${Math.round(state.value[i] * 100)} %`]);
      rows.push(['Verschmutzung', `${Math.round(state.pollution[i] * 100)} %`]);
      rows.push(['Kriminalität', `${Math.round(state.crime[i] * 100)} %`]);
    }
    $('info').innerHTML =
      `<h2>${title}</h2><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` +
      (hint ? `<p class="hint">${hint}</p>` : '');
    $('info').hidden = false;
  }

  /* ---------- Werkzeuge ---------- */
  function buildToolbar() {
    for (const t of TOOLS) {
      const building = Sim.BUILDINGS[t.id];
      if (building) t.name = building.name;
      const cost = building ? euro(building.cost) : t.id === Sim.BULLDOZE ? euro(Sim.BULLDOZE_COST) : '';
      const button = document.createElement('button');
      button.innerHTML =
        `<span class="swatch" style="background:${t.color}"></span>` +
        `<span class="name">${t.name}${cost ? `<span class="cost">${cost}</span>` : ''}</span><kbd>${t.key}</kbd>`;
      button.addEventListener('click', () => selectTool(t));
      t.button = button;
      $('tools').appendChild(button);
    }
  }

  function selectTool(t) {
    tool = t;
    drag = null;
    for (const other of TOOLS) other.button.classList.toggle('active', other === t);
    if (t.id !== 'hand') { selected = null; $('info').hidden = true; }
    canvas.style.cursor = t.id === 'hand' ? 'grab' : 'crosshair';
    refreshPreview();
  }

  // Welche Kacheln trifft die aktuelle Geste?
  function shapeTiles(from, to) {
    if (!to) return [];
    if (!from || !tool.shape) return inMap(to[0], to[1]) ? [to] : [];
    const clampTile = (v) => Math.max(0, Math.min(Sim.SIZE - 1, v));
    const [x0, y0] = from.map(clampTile);
    const [x1, y1] = to.map(clampTile);
    const tiles = [];
    if (tool.shape === 'line') {
      // L-förmig: erst entlang der längeren Seite
      const xFirst = Math.abs(x1 - x0) >= Math.abs(y1 - y0);
      const cornerX = xFirst ? x1 : x0, cornerY = xFirst ? y0 : y1;
      const walk = (ax, ay, bx, by) => {
        const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
        for (let k = 0; k <= steps; k++) {
          const x = ax + Math.sign(bx - ax) * k, y = ay + Math.sign(by - ay) * k;
          if (!tiles.some((t) => t[0] === x && t[1] === y)) tiles.push([x, y]);
        }
      };
      walk(x0, y0, cornerX, cornerY);
      walk(cornerX, cornerY, x1, y1);
    } else {
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) {
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) tiles.push([x, y]);
      }
    }
    return tiles;
  }

  function refreshPreview(clientX, clientY) {
    view.preview = [];
    view.radius = null;
    const tip = $('cursorTip');
    if (tool.id === 'hand' || !hover || (drag && drag.mode === 'pan')) { tip.hidden = true; return; }

    const tiles = shapeTiles(drag && drag.mode === 'build' ? drag.from : null, hover);
    let total = 0, count = 0, reason = '';
    for (const [x, y] of tiles) {
      const check = Sim.canBuild(state, x, y, tool.id);
      view.preview.push({ x, y, ok: check.ok });
      if (check.ok) { total += check.cost; count++; } else reason = check.reason;
    }
    const building = Sim.BUILDINGS[tool.id];
    if (building && building.radius && tiles.length) view.radius = { x: hover[0], y: hover[1], r: building.radius };

    if (clientX !== undefined) { tip.dataset.x = clientX; tip.dataset.y = clientY; }
    if (!tiles.length) { tip.hidden = true; return; }
    tip.textContent = count
      ? `${euro(total)}${count > 1 ? ` · ${count} Felder` : ''}${total > state.money && tool.id !== Sim.BULLDOZE ? ' · zu teuer' : ''}`
      : reason;
    tip.style.left = `${Number(tip.dataset.x || 0) + 16}px`;
    tip.style.top = `${Number(tip.dataset.y || 0) + 16}px`;
    tip.hidden = false;
  }

  function applyBuild(tiles) {
    const result = Sim.build(state, tiles, tool.id);
    if (result.broke) notice('Dafür reicht das Geld nicht.');
    else if (!result.built && result.reason) notice(result.reason);
    if (result.built) { updateHud(); save(); }
  }

  /* ---------- Maus und Finger ---------- */
  const tileUnder = (e) => renderer.tileAt(e.clientX, e.clientY);

  function pinchInfo() {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  }

  function zoomAt(sx, sy, factor) {
    const [wx, wy] = renderer.toWorld(sx, sy);
    cam.zoom = Math.max(0.3, Math.min(2.5, cam.zoom * factor));
    const [nx, ny] = renderer.toWorld(sx, sy);
    cam.x += wx - nx;
    cam.y += wy - ny;
    clampCamera();
  }

  function clampCamera() {
    const half = Sim.SIZE * 32;
    cam.x = Math.max(-half, Math.min(half, cam.x));
    cam.y = Math.max(0, Math.min(Sim.SIZE * 32, cam.y));
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) { drag = { mode: 'pinch', ...pinchInfo() }; refreshPreview(); return; }
    if (pointers.size > 2) return;

    hover = tileUnder(e);
    if (e.button === 2 || e.button === 1 || tool.id === 'hand') {
      drag = { mode: 'pan', x: e.clientX, y: e.clientY, moved: 0, button: e.button };
    } else if (e.button === 0) {
      drag = { mode: 'build', from: hover };
    }
    refreshPreview(e.clientX, e.clientY);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    hover = tileUnder(e);
    if (drag && drag.mode === 'pinch') {
      if (pointers.size < 2) return;
      const now = pinchInfo();
      cam.x -= (now.x - drag.x) / cam.zoom;
      cam.y -= (now.y - drag.y) / cam.zoom;
      zoomAt(now.x, now.y, now.d / drag.d);
      Object.assign(drag, now);
      return;
    }
    if (drag && drag.mode === 'pan') {
      cam.x -= (e.clientX - drag.x) / cam.zoom;
      cam.y -= (e.clientY - drag.y) / cam.zoom;
      drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y);
      drag.x = e.clientX;
      drag.y = e.clientY;
      clampCamera();
    }
    refreshPreview(e.clientX, e.clientY);
  });

  function endPointer(e, cancelled) {
    if (!pointers.delete(e.pointerId)) return;
    const done = drag;
    if (done && done.mode === 'pinch') {
      if (!pointers.size) drag = null;
      return;
    }
    drag = null;
    if (!done || cancelled) { refreshPreview(); return; }
    hover = tileUnder(e);
    if (done.mode === 'build') {
      applyBuild(shapeTiles(done.from, hover));
    } else if (done.mode === 'pan' && done.moved < 6 && done.button === 0) {
      if (inMap(hover[0], hover[1])) { selected = hover; showInfo(hover[0], hover[1]); }
      else { selected = null; $('info').hidden = true; }
    }
    if (e.pointerType === 'touch') hover = null;
    refreshPreview(e.clientX, e.clientY);
  }

  canvas.addEventListener('pointerup', (e) => endPointer(e, false));
  canvas.addEventListener('pointercancel', (e) => endPointer(e, true));
  canvas.addEventListener('pointerleave', () => { if (!drag) { hover = null; refreshPreview(); } });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, Math.pow(1.0015, -e.deltaY));
  }, { passive: false });

  function minimapJump(e) {
    const rect = minimap.getBoundingClientRect();
    const [x, y] = renderer.minimapToWorld(
      minimap,
      (e.clientX - rect.left) * (minimap.width / rect.width),
      (e.clientY - rect.top) * (minimap.height / rect.height));
    cam.x = x;
    cam.y = y;
    clampCamera();
  }
  minimap.addEventListener('pointerdown', (e) => { minimap.setPointerCapture(e.pointerId); minimapJump(e); });
  minimap.addEventListener('pointermove', (e) => { if (e.buttons) minimapJump(e); });

  /* ---------- Tastatur ---------- */
  const PAN_KEYS = {
    arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
    arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1]
  };

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !$('dialog').hidden) return;
    if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
    const key = e.key.toLowerCase();
    if (PAN_KEYS[key]) { keys.add(key); e.preventDefault(); return; }
    if (e.code === 'Space') { e.preventDefault(); setSpeed(speed ? 0 : 1); return; }
    const found = TOOLS.find((t) => t.key.toLowerCase() === (key === 'escape' ? 'esc' : key));
    if (found) selectTool(found);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  /* ---------- Bedienelemente ---------- */
  function setSpeed(value) {
    speed = value;
    for (const button of document.querySelectorAll('[data-speed]')) {
      button.classList.toggle('active', Number(button.dataset.speed) === value);
    }
  }
  for (const button of document.querySelectorAll('[data-speed]')) {
    button.addEventListener('click', () => { setSpeed(Number(button.dataset.speed)); button.blur(); });
  }

  $('tax').addEventListener('input', (e) => {
    state.tax = Number(e.target.value);
    Sim.recompute(state);
    updateHud();
  });
  $('tax').addEventListener('change', (e) => { save(); e.target.blur(); });
  $('overlay').addEventListener('change', (e) => { view.overlay = e.target.value; e.target.blur(); });

  function openDialog(canContinue) {
    keys.clear();
    $('dialog').hidden = false;
    $('continueButton').hidden = !canContinue;
    $('newButton').classList.toggle('primary', !canContinue);
    $('newButton').dataset.armed = canContinue ? '' : 'yes';
    $('newWarning').hidden = true;
    $('disasters').checked = state.disasters;
  }
  $('menuButton').addEventListener('click', () => openDialog(true));
  $('continueButton').addEventListener('click', () => { $('dialog').hidden = true; });
  $('disasters').addEventListener('change', (e) => { state.disasters = e.target.checked; save(); });
  $('newButton').addEventListener('click', () => {
    // Zweiter Klick nötig, wenn dabei eine Stadt verloren ginge
    if (!$('newButton').dataset.armed) {
      $('newButton').dataset.armed = 'yes';
      $('newWarning').hidden = false;
      return;
    }
    newCity();
    save();
    $('dialog').hidden = true;
    selectTool(TOOLS[1]);
  });

  /* ---------- Verkehr (nur Optik) ---------- */
  const cars = [];
  const CAR_COLORS = ['#e8483b', '#f4f4f2', '#2f6fd6', '#f2c318', '#33363d', '#3fae6a'];
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const isRoad = (x, y) => inMap(x, y) && state.type[y * Sim.SIZE + x] === T.ROAD;

  function nextDir(car) {
    const options = DIRS.filter(([dx, dy]) => isRoad(car.x + dx, car.y + dy));
    const forward = options.filter(([dx, dy]) => !(dx === -car.dx && dy === -car.dy));
    const list = forward.length ? forward : options;
    return list[Math.floor(Math.random() * list.length)];
  }

  function updateCars(dt) {
    const roads = [];
    for (let i = 0; i < state.type.length; i++) if (state.type[i] === T.ROAD) roads.push(i);
    const wanted = Math.min(110, Math.floor(state.stats.pop / 25), roads.length);
    while (cars.length < wanted) {
      const i = roads[Math.floor(Math.random() * roads.length)];
      cars.push({
        x: i % Sim.SIZE, y: (i / Sim.SIZE) | 0, dx: 0, dy: 0, t: 1,
        color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]
      });
    }
    cars.length = Math.min(cars.length, wanted);
    view.cars.clear();

    for (let k = cars.length - 1; k >= 0; k--) {
      const car = cars[k];
      if (speed) car.t += dt * 0.0016;
      if (car.t >= 1) {
        car.x += car.dx;
        car.y += car.dy;
        car.t = 0;
        const dir = isRoad(car.x, car.y) ? nextDir(car) : null;
        if (!dir) { cars.splice(k, 1); continue; }
        [car.dx, car.dy] = dir;
      }
      // Zeichnen auf der Kachel, auf der sich das Auto gerade befindet; Rechtsverkehr
      const second = car.t >= 0.5;
      const tx = car.x + (second ? car.dx : 0), ty = car.y + (second ? car.dy : 0);
      if (!isRoad(tx, ty)) continue;
      const along = second ? car.t - 1 : car.t;
      const i = ty * Sim.SIZE + tx;
      if (!view.cars.has(i)) view.cars.set(i, []);
      view.cars.get(i).push({
        u: car.dx * along - car.dy * 0.17,
        v: car.dy * along + car.dx * 0.17,
        alongU: car.dx !== 0,
        color: car.color
      });
    }
  }

  /* ---------- Spielschleife ---------- */
  function step() {
    const events = Sim.tick(state);
    for (const event of events) {
      if (event.x === undefined) toast(event.text, event.kind);
      else {
        marker = { x: event.x, y: event.y, until: performance.now() + 9000 };
        toast(`${event.text} (zum Ansehen klicken)`, event.kind, () => renderer.centerOn(event.x, event.y));
      }
    }
    updateHud();
    if (state.month % 3 === 0) save();
  }

  let miniClock = 0;
  function frame(time) {
    const dt = Math.min(100, time - lastFrame);
    lastFrame = time;

    if (speed && $('dialog').hidden) {
      monthClock += dt;
      if (monthClock >= MONTH_MS[speed]) { monthClock = 0; step(); }
    }

    for (const key of keys) {
      cam.x += (PAN_KEYS[key][0] * dt * 0.7) / cam.zoom;
      cam.y += (PAN_KEYS[key][1] * dt * 0.7) / cam.zoom;
    }
    if (keys.size) clampCamera();

    updateCars(dt);
    view.markers = marker && time < marker.until ? [marker] : [];
    renderer.draw(state, view, time);
    if (time - miniClock > 200) { miniClock = time; renderer.drawMinimap(state, minimap, view.overlay); }
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => { renderer.resize(); updateHud(); });
  window.addEventListener('beforeunload', save);

  buildToolbar();
  const saved = load();
  renderer.resize();
  if (saved) {
    state = saved;
    centerOnLand();
    setSpeed(1);
    updateHud();
  } else {
    newCity();
  }
  selectTool(TOOLS[0]);
  openDialog(Boolean(saved));
  requestAnimationFrame((t) => { lastFrame = t; requestAnimationFrame(frame); });
})();
