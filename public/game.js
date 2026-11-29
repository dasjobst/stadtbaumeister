/* Stadtbaumeister – Oberfläche, Eingaben und Spielschleife */
(function () {
  'use strict';
  const { T } = Sim;
  const SAVE_KEY = 'stadtbaumeister.v1';
  const BACKUP_KEY = `${SAVE_KEY}.unlesbar`;
  const MONTH_MS = [0, 2000, 800, 280];
  const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

  const CATEGORY_COLORS = {
    zone: '#43c25b', traffic: '#8d8f96', subway: '#2f8ff0', utility: '#e8c13a', eco: '#2fc29a',
    service: '#4a7fd8', leisure: '#8fd864', fun: '#d862bd', business: '#9a78e8'
  };
  // Reihenfolge im Menü
  const MENU = {
    zone: [T.RES, T.COM, T.IND],
    traffic: [T.ROAD, T.AVENUE, T.BUS, T.BIKE, T.ECHARGE, T.RAIL, T.STATION, T.HARBOR, T.AIRPORT],
    subway: [T.SUBSTATION, T.TUBE, Sim.UNTUBE],
    utility: [T.WIND, T.SOLAR, T.HYDRO, T.OFFSHORE, T.BIOGAS, T.STORAGE, T.GEOTHERMAL, T.COAL, T.GAS],
    eco: [T.PLANT, T.SEWAGE, T.RECYCLING, T.WTE, T.CAMPUS, T.VFARM, T.HYDROGEN],
    service: [T.POLICE, T.FIRE, T.SCHOOL, T.HOSPITAL, T.UNIVERSITY],
    leisure: [T.PARK, T.PLAYGROUND, T.SPORTS, T.POOL, T.CITYPARK, T.MARINA, T.ZOO],
    fun: [T.MARKET, T.CINEMA, T.THEATER, T.CONCERTHALL, T.MUSEUM, T.STADIUM, T.FUNPARK, T.TVTOWER],
    business: [T.HOTEL, T.DATACENTER, T.FAIRGROUND, T.CONGRESS, T.TECHPARK, T.FUTUREHUB]
  };
  const SHAPES = {
    [T.ROAD]: 'line', [T.AVENUE]: 'line', [T.RAIL]: 'line',
    [T.RES]: 'area', [T.COM]: 'area', [T.IND]: 'area', [T.PARK]: 'area',
    [T.TUBE]: 'line', [T.PLANT]: 'area', [Sim.UNTUBE]: 'line'
  };
  const SHORTCUTS = {
    [T.ROAD]: '1', [T.RES]: '2', [T.COM]: '3', [T.IND]: '4', [T.COAL]: '5',
    [T.WIND]: '6', [T.POLICE]: '7', [T.FIRE]: '8', [T.SCHOOL]: '9', [T.PARK]: '0'
  };
  const ZONE_COLORS = { [T.RES]: '#43c25b', [T.COM]: '#4a90f0', [T.IND]: '#e8b012' };
  const ZONE_HELP = {
    [T.RES]: 'Hier ziehen Menschen ein. Höchstens 2 Felder von einer Straße.',
    [T.COM]: 'Läden, Büros und Hotels.',
    [T.IND]: 'Arbeitsplätze, aber Dreck – nicht neben Wohnungen.'
  };

  const BASIC_TOOLS = [
    { id: 'hand', name: 'Ansehen', color: '#cfd8e0', key: 'Esc' },
    { id: Sim.BULLDOZE, name: 'Abriss', color: '#a0522d', key: 'X', shape: 'area' }
  ];
  const TOOLS = [...BASIC_TOOLS];
  for (const [category, types] of Object.entries(MENU)) {
    for (const type of types) {
      if (type === Sim.UNTUBE) {
        TOOLS.push({ id: type, category, name: 'Tunnel zuschütten', color: '#a0522d', shape: SHAPES[type] });
        continue;
      }
      TOOLS.push({
        id: type, category, name: Sim.BUILDINGS[type].name,
        color: ZONE_COLORS[type] || CATEGORY_COLORS[category],
        key: SHORTCUTS[type], shape: SHAPES[type]
      });
    }
  }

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
  const view = {
    overlay: 'none', preview: [], markers: [], radius: null, underground: false, tubeHint: false, railHint: false,
    light: { night: false, tint: null, shadow: 0.28 },
    cars: new Map(), walkers: new Map(), trains: new Map(), metro: [], boats: new Map(), planes: []
  };

  // Beim Tunnelbau (und in der Ansicht „Untergrund“) wird die Stadt durchsichtig
  const digging = () => tool.id === T.TUBE || tool.id === Sim.UNTUBE;
  function updateViewMode() {
    view.underground = view.overlay === 'tunnel' || digging();
    view.tubeHint = !view.underground && tool.id === T.SUBSTATION;
    // Beim Bahnbau sieht man, welche Strecken wohin führen
    view.railHint = !view.underground && (tool.id === T.RAIL || tool.id === T.STATION);
  }
  // Im Untergrund schüttet der Abriss Tunnel zu, statt oben etwas abzureißen
  const activeTool = () => (tool.id === Sim.BULLDOZE && view.underground ? Sim.UNTUBE : tool.id);
  const vehicles = Vehicles.create();
  let panels = null;       // Fenster für Politik und Gespräche
  let homePins = null;     // gerade gezeigte Wohnhäuser: { people, until }

  const euro = (v) => `${Math.round(v).toLocaleString('de-DE')} €`;
  const inMap = (x, y) => x >= 0 && y >= 0 && x < state.size && y < state.size;

  /* ---------- Speichern und Laden ---------- */
  // Manche Browser sperren localStorage; dann läuft das Spiel ohne Speichern weiter
  const storage = {
    getItem(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    setItem(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* gesperrt */ } },
    removeItem(key) { try { localStorage.removeItem(key); } catch (e) { /* gesperrt */ } }
  };

  // Ließ sich der gespeicherte Stand nicht laden, wird nichts überschrieben, weder hier noch online, und nichts
  // von selbst abgeglichen. Das gilt, bis der Spieler einen Online-Stand lädt oder eine neue Stadt beginnt
  let unreadable = false;

  function save() {
    const text = Sim.serialize(state);
    if (!unreadable) storage.setItem(SAVE_KEY, text);
    return text;
  }

  function load() {
    let json = null;
    try {
      json = localStorage.getItem(SAVE_KEY);
      return json ? Sim.deserialize(json) : null;
    } catch (e) {
      console.warn('Spielstand konnte nicht geladen werden:', e);
      if (json) {
        unreadable = true;
        // Zur Sicherheit zusätzlich eine Kopie, die auch eine neue Stadt nicht anrührt
        storage.setItem(BACKUP_KEY, json);
      }
      return null;
    }
  }

  // Alles vergessen, was auf bestimmte Felder zeigt: andere Stadt oder Landkauf
  function forgetTiles() {
    vehicles.reset();
    selected = null;
    marker = null;
    homePins = null;
    drag = null;
    $('info').hidden = true;
  }

  // Alles vergessen, was sich auf die bisherige Stadt bezog
  function resetView() {
    forgetTiles();
    freshCategories.clear();
    if (panels) panels.reset();
  }



  function newCity() {
    state = Sim.create(Math.floor(Math.random() * 4294967295));
    state.disasters = $('disasters').checked;
    state.sandbox = $('sandbox').checked;
    resetView();
    $('toasts').textContent = '';
    cam.zoom = window.innerWidth < 760 ? 0.6 : 0.85;
    centerOnLand();
    setSpeed(1);
    updateHud();
  }

  // Kamera auf die Mitte; die Karte ist dort fast immer bebaubar
  function centerOnLand() {
    renderer.centerOn(state.size / 2, state.size / 2);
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
    const taxes = budget.income - budget.tickets - budget.fares - budget.fees - budget.fund - budget.trade - budget.business;
    $('balance').title = `Steuern ${euro(taxes)} · ` +
      `Förderungen ${euro(budget.subsidies)} · ` +
      `Handel ${euro(budget.trade)} · Einkauf ${euro(budget.imports)} · ` +
      `Eintritt ${euro(budget.tickets)} · Fahrgeld ${euro(budget.fares)} · Gebühren ${euro(budget.fees)} · ` +
      `Klimafonds ${euro(budget.fund)} · Messe, Hotels, Technik ${euro(budget.business)} · ` +
      `Unterhalt ${euro(budget.upkeep - budget.admin - budget.programs - budget.imports - budget.subsidies)} · Verwaltung ${euro(budget.admin)} · ` +
      `Umweltprogramme ${euro(budget.programs)}`;
    const rated = st.pop >= 100;
    $('ecoGrade').textContent = rated ? st.eco.grade : '–';
    $('ecoScore').textContent = rated ? `${st.eco.score} von 100` : 'ab 100 Einw.';
    $('ecoButton').dataset.grade = rated ? st.eco.grade : '';
    $('pop').textContent = st.pop.toLocaleString('de-DE');
    const rank = Sim.rank(state), next = Sim.MILESTONES[state.milestone];
    const previous = state.milestone ? Sim.MILESTONES[state.milestone - 1].pop : 0;
    $('rank').textContent = `${rank}. ${Sim.RANK_NAMES[rank - 1]}${state.sandbox ? ' · freies Bauen' : ''}`;
    $('rankBar').style.width = next
      ? `${Math.max(0, Math.min(100, ((st.pop - previous) / (next.pop - previous)) * 100))}%`
      : '100%';
    $('rankNext').textContent = next ? `nächste: ${next.name} ab ${next.pop.toLocaleString('de-DE')}` : 'höchste Stufe';
    if (categoryButtons.size) refreshToolbar();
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
    const mixed = state.taxCom !== state.tax || state.taxInd !== state.tax;
    $('taxValue').textContent = mixed ? `${state.tax}/${state.taxCom}/${state.taxInd} %` : `${state.tax} %`;
    $('tax').title = 'Verschiebt alle drei Steuern gemeinsam. Einzeln unter „Steuern & Förderung“.';
    if (panels) panels.badge();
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

  const SVG = 'http://www.w3.org/2000/svg';

  // Kleine Säulen für die letzten Monate; der jüngste Monat steht rechts
  function chart(parent, series) {
    const width = 224, height = 46, slots = 24;
    const top = series.unit === '%' ? 100 : Math.max(1, ...series.values);
    const box = element(parent, 'figure', undefined, 'chart');
    element(box, 'figcaption', `${series.label}: ${series.text}`);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `${series.label}, Verlauf über ${series.values.length} Monate`);
    const step = width / slots;
    series.values.forEach((value, k) => {
      const bar = document.createElementNS(SVG, 'rect');
      const h = Math.max(1, (value / top) * (height - 2));
      bar.setAttribute('x', ((slots - series.values.length + k) * step + 1).toFixed(1));
      bar.setAttribute('y', (height - h).toFixed(1));
      bar.setAttribute('width', (step - 2).toFixed(1));
      bar.setAttribute('height', h.toFixed(1));
      const tip = document.createElementNS(SVG, 'title');
      const ago = series.values.length - 1 - k;
      tip.textContent = `${ago ? `vor ${ago} ${ago === 1 ? 'Monat' : 'Monaten'}` : 'zuletzt'}: ${Report.format(value, series.unit)}`;
      bar.appendChild(tip);
      svg.appendChild(bar);
    });
    box.appendChild(svg);
    const span = series.values.length === 1 ? '1 Monat' : `${series.values.length} Monate`;
    element(box, 'small', `${span}${series.unit === '%' ? '' : ` · Höchstwert ${Report.format(Math.max(...series.values), series.unit)}`}`);
  }

  function definitions(parent, rows) {
    if (!rows.length) return;
    const list = element(parent, 'dl');
    for (const [key, value] of rows) {
      element(list, 'dt', key);
      element(list, 'dd', String(value));
    }
  }

  function showInfo(x, y) {
    let i = y * state.size + x;
    if (Sim.sizeOf(state.type[i]) > 1) i = Sim.anchorOf(state, i);
    const type = state.type[i], level = state.level[i];
    const terrain = ['Wiese', 'Wasser', 'Wald'][state.terrain[i]];
    const b = Sim.BUILDINGS[type] && Sim.defOf(state, i);
    let title = type === T.NONE ? terrain : b.name;
    if (type === T.ROAD && state.terrain[i] === 1) title = 'Brücke';
    let subtitle = '', hint = '', report = null;
    const rows = [], checks = [];

    if (Sim.isZone(type)) {
      subtitle = `${b.name} · Stufe ${level} von ${Sim.MAX_LEVEL}${level >= Sim.FUTURE_LEVEL ? ' · Zukunftsquartier' : ''}`;
      if (level) title = ArtZones.resolve(type, level, state.style[i]).name;
      if (type === T.RES) rows.push(['Einwohner', Sim.RES_POP[level]]);
      else rows.push(['Arbeitsplätze', (type === T.COM ? Sim.COM_JOBS : Sim.IND_JOBS)[level]]);
      const demand = type === T.RES ? state.stats.demandRes : type === T.COM ? state.stats.demandCom : state.stats.demandInd;
      if (!state.powered[i]) hint = 'Kein Strom.';
      else if (!state.access[i]) hint = 'Keine Straße in der Nähe.';
      else if (type === T.RES && state.pollution[i] > 0.45) hint = 'Zu schmutzig zum Wohnen.';
      else if (state.work[i]) hint = 'Hier wird gerade gebaut.';
      if (level < Sim.MAX_LEVEL) {
        checks.push(...Sim.requirements(state, i, level + 1));
        checks.push({ ok: demand > 0.05, text: 'Nachfrage vorhanden' });
        if (!hint && checks.every((c) => c.ok)) hint = 'Alles erfüllt – das Gebäude wächst mit der Zeit.';
      }
    } else if (type !== T.NONE && type !== T.RUBBLE) {
      if (!Sim.isRoad(type) && !Sim.isRail(type)) report = Report.objectStats(state, i);
      else rows.push(['Unterhalt', `${b.upkeep.toLocaleString('de-DE')} € / Monat`]);
      if (report) title = report.title;
      // Eine Großanlage hat ihre eigene Beschreibung
      const stage = state.stage[i] ? Sim.STAGES[type][state.stage[i]].text : '';
      subtitle = (report && report.complex && report.complex.about) || stage || b.desc || '';
      if (state.work[i]) hint = 'Wird gerade gebaut.';
      else if (b.use && !state.powered[i]) hint = 'Ohne Strom außer Betrieb.';
      else if (type === T.STATION && !state.active[i]) hint = 'Keine Verbindung: Gleise zu einem zweiten Bahnhof oder zum Kartenrand legen.';
      else if (type === T.SUBSTATION && !state.active[i]) {
        hint = `Fährt noch nicht: per Tunnel mit einer zweiten Station verbinden, mindestens ${Sim.SUBWAY_SPACING} Felder entfernt.`;
      } else if (type === T.TECHPARK && !state.active[i]) {
        hint = `Steht still: Höchstens ${b.near[1]} Felder entfernt muss eine Universität laufen.`;
      } else if (b.co2 !== undefined && !state.load[i]) hint = 'In Bereitschaft: Gerade reicht anderer, sauberer Strom.';
    }
    // Lage-Werte stehen bei Gebäuden mit Statistik unter einer eigenen Überschrift
    if (state.tube[i]) rows.push(['U-Bahn-Tunnel', state.line[i] ? `Linie U${state.line[i]}` : 'noch ohne Station']);
    if (Sim.isZone(type)) rows.push(['Wege ohne Auto', `${Math.round(state.transit[i] * 100)} %`]);
    if (Sim.isRoad(type)) rows.push(['Verkehr', `${Math.round(state.traffic[i] * 100)} % Auslastung`]);
    if (state.terrain[i] !== 1) {
      rows.push(['Bodenwert', `${Math.round(state.value[i] * 100)} %`]);
      rows.push(['Verschmutzung', `${Math.round(state.pollution[i] * 100)} %`]);
      rows.push(['Kriminalität', `${Math.round(state.crime[i] * 100)} %`]);
      if (type === T.RES) rows.push(['Freizeitangebot', `${Math.round(state.leisure[i] * 100)} %`]);
    }

    const box = $('info');
    // Das Fenster wird jeden Monat neu gefüllt; wer gescrollt hat, bleibt an der Stelle
    const at = `${x},${y}`, scrolled = box.dataset.at === at ? box.scrollTop : 0;
    box.dataset.at = at;
    box.textContent = '';
    element(box, 'h2', title);
    if (subtitle) element(box, 'p', subtitle, 'sub');
    if (report) {
      if (hint) element(box, 'p', hint, 'hint');
      const unit = report.complex;
      if (unit && unit.name) {
        element(box, 'p', `★ Großanlage aus ${unit.members} × ${b.name}. ${unit.bonus}`, 'unit');
      }
      if (unit && unit.next) {
        element(box, 'p', `Noch ${unit.next.missing} × ${b.name} direkt daneben: ${unit.next.name}. ${unit.next.bonus}`, 'next');
      }
      upgradeSection(box, i);
      definitions(box, report.rows);
      if (report.series) chart(box, report.series);
      element(box, 'h3', 'Standort');
      definitions(box, rows);
    } else {
      definitions(box, rows);
    }
    if (checks.length) {
      element(box, 'h3', `Für Stufe ${level + 1}`);
      const ul = element(box, 'ul', undefined, 'checks');
      for (const check of checks) element(ul, 'li', `${check.ok ? '✓' : '✗'} ${check.text}`, check.ok ? 'ok' : 'open');
    }
    if (hint && !report) element(box, 'p', hint, 'hint');
    const voice = Report.homeVoice(state, i);
    if (voice) {
      const quote = element(box, 'blockquote', undefined, `mood-${voice.mood}`);
      element(quote, 'p', `„${voice.text}“`);
      element(quote, 'cite', `${voice.name}, ${voice.age}, wohnt hier`);
    }
    box.hidden = false;
    box.scrollTop = scrolled;
  }

  /* ---------- Ausbauen ---------- */
  // Teure Ausbauten brauchen einen zweiten Klick. Das Fenster wird jeden Monat neu gefüllt,
  // darum wird die Rückfrage hier gemerkt und nicht im Knopf
  const ASK_AGAIN = 20000;
  let armed = null; // { key, until }

  function upgradeSection(box, i) {
    const offer = Sim.upgradeOf(state, i);
    if (!offer) return;
    const section = element(box, 'section', undefined, 'upgrade');
    if (!offer.next) {
      element(section, 'p', `★ Voll ausgebaut: ${offer.current.name}`, 'unit');
      return;
    }
    element(section, 'h3', `Ausbau: ${offer.next.name}`);
    element(section, 'p', offer.next.text, 'sub');
    const change = ([before, after], suffix = '') => `${before.toLocaleString('de-DE')} → ${after.toLocaleString('de-DE')}${suffix}`;
    definitions(section, [['Unterhalt im Monat', change(offer.upkeep, ' €')], ['Stromverbrauch', change(offer.use)]]);
    if (offer.checks.length) {
      const list = element(section, 'ul', undefined, 'checks');
      for (const check of offer.checks) element(list, 'li', `${check.ok ? '✓' : '✗'} ${check.text}`, check.ok ? 'ok' : 'open');
    }
    // Die Nummer des Feldes samt Stufe: So gilt die Rückfrage nur für genau diesen Ausbau
    const key = `${state.seed}:${Sim.placeOf(state, i)}:${offer.stage}`;
    const asked = Boolean(armed && armed.key === key && performance.now() < armed.until);
    const button = element(section, 'button', asked ? `Wirklich für ${euro(offer.cost)} ausbauen?` : `Ausbauen für ${euro(offer.cost)}`,
      asked ? 'primary asked' : 'primary');
    button.type = 'button';
    button.disabled = !offer.ready || !offer.affordable;
    if (offer.ready && !offer.affordable) element(section, 'p', 'Dafür reicht das Geld noch nicht.', 'hint');
    button.addEventListener('click', () => {
      const at = selected;
      if (offer.cost >= ASK_AGAIN && !asked) {
        armed = { key, until: performance.now() + 8000 };
        if (at) showInfo(at[0], at[1]);
        return;
      }
      armed = null;
      const result = Sim.upgrade(state, i);
      if (!result.ok) { notice(result.reason); return; }
      toast(`🏗️ Ausbau läuft: ${result.name}`, 'good');
      sound.play('upgrade');
      save();
      playerChanged();
      updateHud();
    });
  }

  /* ---------- Werkzeuge ---------- */
  let openCategory = null;
  const freshCategories = new Set(); // hier gibt es seit der letzten Stufe Neues
  const categoryButtons = new Map();

  function makeButton(className, parts) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    for (const [tag, text, name] of parts) {
      const el = document.createElement(tag);
      if (text) el.textContent = text;
      if (name) el.className = name;
      button.appendChild(el);
    }
    return button;
  }

  function toolButton(t) {
    const building = Sim.BUILDINGS[t.id];
    const button = makeButton('tool', [['span', '', 'swatch'], ['span', '', 'name'], ['kbd', t.key || '']]);
    button.querySelector('.swatch').style.background = t.color;
    const name = button.querySelector('.name');
    name.textContent = t.name;
    const cost = building ? building.cost : t.id === Sim.BULLDOZE || t.id === Sim.UNTUBE ? Sim.BULLDOZE_COST : null;
    if (cost !== null) {
      const small = document.createElement('span');
      small.className = 'cost';
      name.appendChild(small);
    }
    button.addEventListener('click', () => {
      selectTool(t);
      // Auf dem Handy verdeckt die Auswahl die Karte
      if (window.innerWidth < 760) showCategory(null);
    });
    t.button = button;
    return button;
  }

  function buildToolbar() {
    for (const t of BASIC_TOOLS) $('tools').appendChild(toolButton(t));
    for (const category of Sim.CATEGORIES) {
      const button = makeButton('category', [['span', '', 'swatch'], ['span', category.name, 'name'], ['i', '', 'dot'], ['span', '›', 'arrow']]);
      button.querySelector('.swatch').style.background = CATEGORY_COLORS[category.id];
      button.addEventListener('click', () => showCategory(openCategory === category.id ? null : category.id));
      categoryButtons.set(category.id, button);
      $('tools').appendChild(button);
    }
    for (const t of TOOLS) if (!t.button) toolButton(t);
    for (const [id, name, icon, open] of [
      ['talkButton', 'Gespräche', '✉', () => panels.openTalk()],
      ['politicsButton', 'Steuern & Förderung', '€', () => panels.openPolitics()],
      ['tradeButton', 'Handel', '⇄', () => showTrade()],
      ['cityButton', 'Stadtbericht', '☰', () => showCity()],
      ['landButton', 'Land kaufen', '⊞', () => showLand()]
    ]) {
      const button = makeButton('panelButton', [['span', icon, 'icon'], ['span', name, 'name']]);
      button.id = id;
      button.addEventListener('click', () => { button.blur(); open(); });
      if (id === 'talkButton') {
        const count = element(button, 'i', '', 'badge');
        count.id = 'talkBadge';
        count.hidden = true;
      }
      $('tools').appendChild(button);
    }
  }

  function showCategory(id) {
    openCategory = id;
    const flyout = $('flyout');
    flyout.textContent = '';
    flyout.hidden = !id;
    if (id) {
      freshCategories.delete(id);
      for (const t of TOOLS) if (t.category === id) flyout.appendChild(t.button);
      const text = document.createElement('p');
      text.id = 'toolText';
      flyout.appendChild(text);
    }
    refreshToolbar();
  }

  // Preise, Sperren und Markierungen auf den neuesten Stand bringen
  function refreshToolbar() {
    for (const t of TOOLS) {
      t.button.classList.toggle('active', t === tool);
      const building = Sim.BUILDINGS[t.id];
      const locked = Boolean(building) && !Sim.unlocked(state, t.id);
      t.button.classList.toggle('locked', locked);
      const cost = t.button.querySelector('.cost');
      if (!cost) continue;
      if (locked) cost.textContent = `🔒 ab ${Sim.RANK_NAMES[building.rank - 1]}`;
      else {
        const size = building && building.size ? ` · ${building.size} × ${building.size}` : '';
        cost.textContent = `${euro(building ? building.cost : Sim.BULLDOZE_COST)}${size}`;
      }
    }
    for (const [id, button] of categoryButtons) {
      button.classList.toggle('open', openCategory === id);
      button.classList.toggle('active', tool.category === id);
      button.classList.toggle('fresh', freshCategories.has(id));
    }
    const text = $('toolText');
    if (text) {
      const b = tool.category === openCategory && Sim.BUILDINGS[tool.id];
      const undo = tool.id === Sim.UNTUBE && openCategory === 'subway';
      text.textContent = b ? b.desc || ZONE_HELP[tool.id] || '' : undo ? 'Entfernt Tunnel. Taste U zeigt den Untergrund.' : '';
    }
  }

  function selectTool(t) {
    tool = t;
    drag = null;
    if (t.id !== 'hand') { selected = null; $('info').hidden = true; }
    canvas.style.cursor = t.id === 'hand' ? 'grab' : 'crosshair';
    updateViewMode();
    refreshToolbar();
    refreshPreview();
  }

  // Welche Kacheln trifft die aktuelle Geste?
  function shapeTiles(from, to) {
    if (!to) return [];
    if (!from || !tool.shape) return inMap(to[0], to[1]) ? [to] : [];
    const clampTile = (v) => Math.max(0, Math.min(state.size - 1, v));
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

    const cursors = shapeTiles(drag && drag.mode === 'build' ? drag.from : null, hover);
    const marked = new Map(); // jedes Feld nur einmal, auch bei großen Gebäuden
    let total = 0, count = 0, reason = '', size = 1;
    for (const [x, y] of cursors) {
      const check = Sim.canBuild(state, x, y, activeTool());
      const tiles = check.tiles && check.tiles.length ? check.tiles : [[x, y]];
      const isNew = tiles.some(([tx, ty]) => !marked.has(`${tx},${ty}`));
      for (const [tx, ty] of tiles) if (inMap(tx, ty)) marked.set(`${tx},${ty}`, { x: tx, y: ty, ok: check.ok });
      if (!check.ok) reason = check.reason;
      else if (isNew) { total += check.cost; count++; size = tiles.length; }
    }
    view.preview = [...marked.values()];

    const building = Sim.BUILDINGS[tool.id];
    const reach = building && (building.radius || building.future || (building.transit && building.transit[1]) ||
      (building.charging && building.charging[1]) || (building.leisure && building.leisure[1]));
    if (reach && cursors.length) {
      const n = Sim.sizeOf(tool.id), half = (n - 1) / 2;
      view.radius = { x: hover[0] - ((n - 1) >> 1) + half, y: hover[1] - ((n - 1) >> 1) + half, r: reach + half };
    }

    if (clientX !== undefined) { tip.dataset.x = clientX; tip.dataset.y = clientY; }
    if (!cursors.length) { tip.hidden = true; return; }
    const fields = tool.id === Sim.BULLDOZE ? total / Sim.BULLDOZE_COST : count * size;
    tip.textContent = count
      ? `${euro(total)}${fields > 1 ? ` · ${fields} Felder` : ''}${total > state.money && tool.id !== Sim.BULLDOZE ? ' · zu teuer' : ''}`
      : reason;
    const site = count && Sim.sitePreview(state, hover[0], hover[1], tool.id);
    if (site) tip.textContent += siteText(site).map((line) => `\n${line}`).join('');
    tip.style.left = `${Number(tip.dataset.x || 0) + 16}px`;
    tip.style.top = `${Number(tip.dataset.y || 0) + 16}px`;
    tip.hidden = false;
  }

  const sideName = (id) => Sim.Region.SIDES.find((side) => side.id === id).name;
  const neighborAt = (side) => state.partners.find((p) => p.side === side).name;
  const fieldsText = (n) => `${n} ${n === 1 ? 'Feld' : 'Felder'}`;

  // Was bringt dieser Standort? Zeilen für das Schild an der Maus
  function siteText(site) {
    const lines = [];
    if (site.upgrade) lines.push(`★ Wird zu: ${site.name} (alle Gebäude werden umgebaut)`);
    else if (site.name) lines.push(`Wird Teil der Anlage: ${site.name}`);
    else if (site.next) {
      lines.push(`${site.members > 1 ? `${site.members} nebeneinander` : 'Einzeln'} · ab ${site.next.count} direkt nebeneinander: ${site.next.name}`);
    }
    if (tool.id === T.HARBOR) lines.push(site.sea ? '✓ Wasserweg nach Übersee' : '✗ Gewässer ohne Ausfahrt, kein Überseehandel');
    if (tool.id === T.STATION) {
      if (site.track) {
        const to = site.sides.map((side) => `${neighborAt(side)} (${sideName(side)})`);
        if (to.length) lines.push(`✓ Gleis führt nach ${to.join(', ')}`);
        if (site.others) lines.push(`✓ Gleis zu ${site.others} ${site.others === 1 ? 'weiteren Bahnhof' : 'weiteren Bahnhöfen'}`);
        if (!to.length && !site.others) lines.push('✗ Das Gleis hier endet im Nichts');
      } else {
        lines.push(`✗ Noch kein Gleis · nächster Kartenrand: ${sideName(site.nearest.side)}, ${fieldsText(site.nearest.distance)}`);
      }
      const nearby = [];
      if (site.transfers.subway >= 0) nearby.push(`U-Bahn ${fieldsText(site.transfers.subway)}`);
      if (site.transfers.bus >= 0) nearby.push(`Bus ${fieldsText(site.transfers.bus)}`);
      lines.push(nearby.length ? `Umsteigen: ${nearby.join(', ')}` : 'Kein U-Bahn- oder Bus-Umstieg in der Nähe');
    }
    return lines;
  }

  function applyBuild(tiles) {
    const result = Sim.build(state, tiles, activeTool());
    if (result.formed) toast(`★ ${result.formed}: Die Gebäude wurden zu einer Großanlage umgebaut.`, 'good');
    if (result.broke) notice('Dafür reicht das Geld nicht.');
    else if (!result.built && result.reason) notice(result.reason);
    if (result.formed) sound.play('upgrade');
    else if (result.built) sound.play([Sim.BULLDOZE, Sim.UNTUBE].includes(activeTool()) ? 'bulldoze' : 'build');
    else if (result.broke || result.reason) sound.play('deny');
    if (result.built) { updateHud(); save(); playerChanged(); }
  }

  /* ---------- Stadtstufen ---------- */
  const unlockNames = (rank) => Sim.newAt(rank).map((t) => Sim.BUILDINGS[t].name);

  // Welche Ausbaustufen werden mit dieser Stadtstufe möglich?
  const zoneNews = (rank) => Sim.LEVEL_RANK.map((needed, level) => (needed === rank && level > 1 ? level : 0)).filter(Boolean);

  // Welche Gebäude lassen sich ab dieser Stadtstufe weiter ausbauen?
  const upgradeNews = (rank) => Object.values(Sim.STAGES)
    .flatMap((stages) => stages.filter((stage, k) => k && stage.rank === rank).map((stage) => stage.name));

  function describeUnlocks(rank) {
    const parts = unlockNames(rank);
    for (const level of zoneNews(rank)) {
      parts.push(level >= Sim.FUTURE_LEVEL
        ? `Im Zukunftsquartier dürfen Zonen auf Stufe ${level} wachsen` : `Zonen dürfen auf Stufe ${level} wachsen`);
    }
    const upgrades = upgradeNews(rank);
    if (upgrades.length) parts.push(`Ausbau möglich: ${upgrades.join(', ')}`);
    return parts;
  }

  function fillList(list, entries) {
    list.textContent = '';
    for (const entry of entries) {
      const item = document.createElement('li');
      item.textContent = entry;
      list.appendChild(item);
    }
  }

  function showLevels() {
    const box = $('levelList');
    box.textContent = '';
    Sim.RANK_NAMES.forEach((name, index) => {
      const rank = index + 1, reached = Sim.rank(state) >= rank;
      const item = document.createElement('li');
      item.className = reached ? 'reached' : '';
      if (rank === Sim.rank(state)) item.classList.add('current');
      const title = document.createElement('b');
      const pop = index ? `ab ${Sim.MILESTONES[index - 1].pop.toLocaleString('de-DE')} Einwohnern` : 'Start';
      title.textContent = `${reached ? '✓' : '🔒'} ${rank}. ${name}`;
      const detail = document.createElement('span');
      const news = rank === 1
        ? ['Straßen, Zonen, Kohle, Windrad, Aufforsten, Polizei, Feuerwehr, Schule, Park, Spielplatz']
        : describeUnlocks(rank);
      detail.textContent = `${pop}${news.length ? ` – ${news.join(', ')}` : ''}`;
      item.append(title, detail);
      box.appendChild(item);
    });
    keys.clear();
    $('levels').hidden = false;
  }

  let announced = []; // Neuheiten, die das offene Fenster gerade zeigt

  function celebrate(event) {
    for (const type of event.unlocks) freshCategories.add(Sim.BUILDINGS[type].cat);
    refreshToolbar();
    sound.play('rank');
    if (state.sandbox) { toast(event.text, 'good'); return; }
    keys.clear();
    drag = null;
    if ($('levelUp').hidden) announced = [];
    announced.push(...describeUnlocks(event.rank));
    $('levelUpTitle').textContent = `Stufe ${event.rank}: ${Sim.RANK_NAMES[event.rank - 1]}`;
    $('levelUpText').textContent = `Glückwunsch, deine Stadt ist gewachsen! Förderung: ${euro(event.bonus)}`;
    fillList($('levelUpList'), announced);
    $('levelUp').hidden = false;
  }

  /* ---------- Umweltbilanz ---------- */
  function element(parent, tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    parent.appendChild(el);
    return el;
  }

  function meter(parent, label, value, text, tone) {
    const row = element(parent, 'div', undefined, 'meter');
    element(row, 'span', label);
    const bar = element(row, 'i', undefined, 'track');
    const fill = element(bar, 'i', undefined, tone);
    fill.style.width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
    element(row, 'b', text);
  }

  const tonnes = (v) => `${Math.round(v).toLocaleString('de-DE')} t`;
  const percent = (v) => `${Math.round(v * 100)} %`;
  const grade = (v) => (v >= 0.7 ? 'fine' : v >= 0.4 ? 'medium' : 'poor');

  function renderEco() {
    const st = state.stats, eco = st.eco;
    $('ecoSummary').textContent = st.pop >= 100
      ? `Öko-Index ${eco.grade} · ${eco.score} von 100`
      : 'Der Öko-Index zählt ab 100 Einwohnern.';
    $('ecoNote').textContent = state.grace
      ? `Schonfrist: Müll, Abwasser und Öko-Index wirken erst allmählich, voll in ${state.grace} Monaten.`
      : 'Ab 60 Punkten zahlt der Klimafonds jeden Monat Geld, und mehr Menschen wollen zuziehen.';

    const parts = $('ecoParts');
    parts.textContent = '';
    for (const part of Sim.ECO_PARTS) {
      const value = eco.parts[part.id];
      meter(parts, part.name, value, percent(value), grade(value));
    }

    const co2 = $('ecoCo2');
    co2.textContent = '';
    const most = Math.max(1, eco.emitted, eco.sinks.forest + eco.sinks.parks);
    for (const [label, value] of [['Stromerzeugung', eco.sources.power], ['Heizen', eco.sources.heating],
      ['Autoverkehr', eco.sources.traffic], ['Industrie, Hafen, Flughafen', eco.sources.industry]]) {
      meter(co2, label, value / most, tonnes(value), 'poor');
    }
    meter(co2, 'Wälder binden', eco.sinks.forest / most, `− ${tonnes(eco.sinks.forest)}`, 'fine');
    meter(co2, 'Parks, Gründächer, Farmen', eco.sinks.parks / most, `− ${tonnes(eco.sinks.parks)}`, 'fine');
    $('ecoNet').textContent = eco.net <= 0
      ? 'Bilanz: klimaneutral – die Natur bindet mehr, als die Stadt ausstößt.'
      : `Bilanz: ${tonnes(eco.net)} CO₂ je Monat zu viel.`;
    $('ecoNet').className = eco.net <= 0 ? 'good' : '';

    const supply = $('ecoSupply');
    supply.textContent = '';
    meter(supply, 'Recycling', st.recycleShare, percent(st.recycleShare), grade(st.recycleShare));
    meter(supply, 'Geklärtes Abwasser', st.sewageCover, percent(st.sewageCover), grade(st.sewageCover));
    meter(supply, 'Ökostrom', st.renewable, percent(st.renewable), grade(st.renewable));
    const budget = Sim.computeBudget(state);
    $('ecoSubway').textContent = st.subwayStations
      ? `U-Bahn: ${st.subwayStations} Stationen · ${st.riders.toLocaleString('de-DE')} Fahrgäste am Tag · ${euro(budget.fares)} Fahrgeld im Monat`
      : 'U-Bahn: noch keine fahrende Linie.';
    $('ecoFund').textContent = `Gebühren für Abwasser und Müll: ${euro(budget.fees)} · Klimafonds: ${euro(budget.fund)} · ` +
      `Programme: ${euro(budget.programs)} (je Monat)`;

    const programs = $('ecoPrograms');
    programs.textContent = '';
    for (const policy of Sim.POLICIES) {
      const on = Sim.hasPolicy(state, policy.id);
      const locked = !on && !state.sandbox && Sim.rank(state) < policy.rank;
      const row = element(programs, 'label', undefined, `program${locked ? ' locked' : ''}${on ? ' on' : ''}`);
      const box = element(row, 'input');
      box.type = 'checkbox';
      box.checked = on;
      box.disabled = locked;
      const text = element(row, 'span');
      element(text, 'b', policy.name);
      element(text, 'small', policy.desc);
      element(row, 'em', locked ? `🔒 ab ${Sim.RANK_NAMES[policy.rank - 1]}`
        : policy.perHead ? `${euro(Sim.policyCost(state, policy))} / Monat` : 'kostenlos');
      box.addEventListener('change', () => {
        Sim.setPolicy(state, policy.id, box.checked);
        save();
        playerChanged();
        updateHud();
        renderEco();
      });
    }

    const goals = $('ecoGoals');
    goals.textContent = '';
    for (const goal of Sim.GOALS) {
      const done = Sim.goalReached(state, goal.id);
      const item = element(goals, 'li', undefined, done ? 'reached' : '');
      element(item, 'b', `${done ? '✓' : '○'} ${goal.name}`);
      const need = goal.pop ? ` (ab ${goal.pop.toLocaleString('de-DE')} Einwohnern)` : '';
      element(item, 'span', `${goal.text}${need} · Prämie ${euro(goal.reward)}${done ? '' : ` · jetzt: ${goal.now(state)}`}`);
    }
  }

  function showEco() {
    keys.clear();
    drag = null;
    renderEco();
    $('eco').hidden = false;
  }
  $('ecoButton').addEventListener('click', showEco);
  $('ecoClose').addEventListener('click', () => { $('eco').hidden = true; });

  /* ---------- Handel ---------- */
  const signed = (v) => `${v >= 0 ? '+' : '−'}${euro(Math.abs(v))}`;

  // Karte dorthin, wo die Verbindung die Stadt verlässt
  function showSide(side) {
    const link = state.links.sides[side];
    const mid = state.size >> 1, last = state.size - 1;
    const at = link.rail >= 0 ? link.rail : link.road;
    const [x, y] = at >= 0 ? [at % state.size, (at / state.size) | 0]
      : { north: [mid, 1], east: [last - 1, mid], south: [mid, last - 1], west: [1, mid] }[side];
    renderer.centerOn(x, y);
    clampCamera();
    marker = { x, y, until: performance.now() + 9000 };
  }

  function renderTrade() {
    const budget = Sim.computeBudget(state);
    $('tradeSummary').textContent = Sim.mayTrade(state)
      ? `Handel bringt ${euro(budget.trade)} und kostet ${euro(budget.imports)} im Monat. ` +
        'Führe Straßen oder Gleise bis zum Kartenrand. Über die Bahn läuft mehr als doppelt so viel.'
      : `Verträge gibt es ab der Stufe „${Sim.RANK_NAMES[Sim.TRADE_RANK - 1]}“. Straßen und Gleise zum Kartenrand kannst du schon legen.`;

    const list = $('tradePartners');
    list.textContent = '';
    for (const partner of Report.tradeOverview(state)) {
      const card = element(list, 'article', undefined, `partner${partner.strength ? ' connected' : ''}`);
      const head = element(card, 'header');
      element(head, 'h3', partner.name);
      element(head, 'span', partner.direction ? `${partner.kind} im ${partner.direction}` : partner.kind);
      element(card, 'p', partner.text, 'about');
      const status = element(card, 'ul', undefined, 'checks');
      for (const line of partner.status) element(status, 'li', `${line.ok ? '✓' : '✗'} ${line.text}`, line.ok ? 'ok' : 'open');
      if (partner.strength) {
        element(card, 'p', `Anschlussstärke ${partner.strength.toLocaleString('de-DE')} – bestimmt die Höchstmengen`, 'strength');
      }
      if (partner.side) {
        const show = element(card, 'button', 'Auf der Karte zeigen', 'show');
        show.type = 'button';
        show.addEventListener('click', () => { $('trade').hidden = true; showSide(partner.side); });
      }
      for (const offer of partner.offers) {
        const row = element(card, 'label', undefined, `program${offer.available ? '' : ' locked'}${offer.on ? ' on' : ''}`);
        const box = element(row, 'input');
        box.type = 'checkbox';
        box.checked = offer.on;
        box.disabled = !offer.available;
        const text = element(row, 'span');
        element(text, 'b', offer.name);
        element(text, 'small', offer.effect);
        if (offer.status) element(text, 'small', offer.status, 'now');
        else if (offer.volume) element(text, 'small', `Bis zu ${offer.volume.toLocaleString('de-DE')} im Monat`, 'now');
        element(row, 'em', offer.on && offer.money ? signed(offer.money) : '');
        box.addEventListener('change', () => {
          Sim.setDeal(state, offer.id, box.checked);
          save();
          playerChanged();
          updateHud();
          renderTrade();
        });
      }
    }
  }

  function showTrade() {
    keys.clear();
    drag = null;
    renderTrade();
    $('trade').hidden = false;
  }
  $('tradeClose').addEventListener('click', () => { $('trade').hidden = true; });

  /* ---------- Land kaufen ---------- */
  function renderLand() {
    const offer = Sim.landOffer(state);
    const buy = $('landBuy');
    delete buy.dataset.armed;
    $('landNow').textContent = `Deine Karte ist ${state.size} × ${state.size} Felder groß.`;
    $('landOffer').hidden = !offer;
    buy.hidden = !offer;
    if (!offer) {
      $('landNote').textContent = 'Mehr Land gibt es nicht: Die Karte ist voll ausgebaut.';
      return;
    }
    $('landOffer').textContent = `Nächster Schritt: rundum ein Streifen von ${Sim.LAND_STEP} Feldern. ` +
      `Die Karte wird ${offer.size} × ${offer.size} Felder groß, das sind ` +
      `${offer.tiles.toLocaleString('de-DE')} Felder mehr.`;
    buy.textContent = `Für ${euro(offer.cost)} kaufen`;
    buy.disabled = !offer.unlocked || !offer.affordable;
    $('landNote').textContent = !offer.unlocked ? `🔒 Gibt es ab der Stufe „${Sim.RANK_NAMES[offer.rank - 1]}“.`
      : !offer.affordable ? `Dafür fehlen noch ${euro(offer.cost - state.money)}.` : '';
  }

  function showLand() {
    keys.clear();
    drag = null;
    renderLand();
    $('land').hidden = false;
  }
  $('landClose').addEventListener('click', () => { $('land').hidden = true; });
  $('landBuy').addEventListener('click', () => {
    const buy = $('landBuy');
    // Zweiter Klick nötig: Der Kauf lässt sich nicht zurücknehmen
    if (!buy.dataset.armed) {
      buy.dataset.armed = 'yes';
      buy.textContent = 'Wirklich kaufen? Das gilt für immer';
      return;
    }
    const origin = Sim.originOf(state);
    if (!Sim.buyLand(state).ok) { renderLand(); return; }
    forgetTiles();
    shiftCamera(origin);
    cam.zoom = Math.min(cam.zoom, 0.55); // so sieht man das neue Land
    save();
    playerChanged();
    updateHud();
    $('land').hidden = true;
    toast(`Neues Bauland! Die Karte ist jetzt ${state.size} × ${state.size} Felder groß.`, 'good');
  });

  /* ---------- Stadtbericht ---------- */
  let cityTab = 'voices';
  const points = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString('de-DE', { maximumFractionDigits: 1 })}`;

  /* ---------- Wohnhäuser der Menschen ---------- */
  // Schilder mit Namen für eine Weile; wer nicht eingezogen ist, hat keins
  function showHomes(people) {
    homePins = { people, until: performance.now() + 20000 };
    if (people.length === 1) {
      const home = state.people.list[people[0]].home;
      selectTool(TOOLS[0]);
      showCategory(null);
      renderer.centerOn(home % state.size, (home / state.size) | 0);
      clampCamera();
    }
  }
  const pins = (time) => (homePins && time < homePins.until ? homePins.people : [])
    .map((k) => ({ k, home: state.people.list[k].home }))
    .filter((p) => p.home >= 0)
    .map((p) => ({ x: p.home % state.size, y: (p.home / state.size) | 0, text: People.PERSONAS[p.k].name }));

  // Karte zum Haus oder Gebäude und das Info-Fenster dazu öffnen
  function visit(x, y) {
    $('city').hidden = true;
    selectTool(TOOLS[0]);
    showCategory(null);
    renderer.centerOn(x, y);
    clampCamera();
    marker = { x, y, until: performance.now() + 6000 };
    selected = [x, y];
    showInfo(x, y);
  }

  function renderVoices(body) {
    const st = state.stats, result = Report.voices(state, 6);
    if (!result.voices.length) {
      element(body, 'p', 'Noch wohnt niemand in deiner Stadt.');
      return;
    }
    const columns = element(body, 'div', undefined, 'columns');
    const left = element(columns, 'section');
    element(left, 'h3', `Zufriedenheit: ${st.happiness} %`);
    element(left, 'p', `Grundstimmung ${Sim.MOOD_BASE} Punkte, dazu:`, 'fact');
    const factors = st.moods.filter((m) => Math.abs(m.points) >= 0.05).sort((a, b) => a.points - b.points);
    const most = Math.max(5, ...factors.map((m) => Math.abs(m.points)));
    for (const mood of factors) {
      meter(left, mood.name, Math.abs(mood.points) / most, points(mood.points), mood.points >= 0 ? 'fine' : 'poor');
    }
    for (const [title, list, tone, empty] of [
      ['Worüber geklagt wird', result.concerns, 'poor', 'Niemand klagt.'],
      ['Was gefällt', result.praise, 'fine', 'Noch nichts Besonderes.']
    ]) {
      element(left, 'h3', title);
      if (!list.length) element(left, 'p', empty, 'fact');
      for (const topic of list) meter(left, topic.title, topic.share, percent(topic.share), tone);
    }
    element(left, 'p', 'Anteil der Einwohner, die das betrifft.', 'fact');

    const right = element(columns, 'section');
    element(right, 'h3', 'Stimmen aus der Stadt');
    for (const voice of result.voices) {
      const card = element(right, 'button', undefined, `voice mood-${voice.mood}`);
      card.type = 'button';
      element(card, 'q', voice.text);
      element(card, 'span', `${voice.name}, ${voice.age} · ${voice.title} · zum Haus ›`);
      card.addEventListener('click', () => visit(voice.x, voice.y));
    }
  }

  function renderObjects(body) {
    const groups = Report.cityObjects(state);
    if (!groups.length) {
      element(body, 'p', 'Noch gibt es keine Gebäude mit eigener Statistik.');
      return;
    }
    element(body, 'p', 'Klick auf eine Art, dann auf ein Gebäude: Die Karte zeigt es mit Verlauf.', 'fact');
    for (const group of groups) {
      const box = element(body, 'details', undefined, 'objects');
      const head = element(box, 'summary');
      element(head, 'b', `${group.name} (${group.items.length})`);
      element(head, 'span', `${group.metric.label}: ${group.summary} · Unterhalt ${euro(group.upkeep)}`);
      const list = element(box, 'div', undefined, 'items');
      group.items.forEach((item, k) => {
        const x = item.a % state.size, y = (item.a / state.size) | 0;
        const button = element(list, 'button', `${item.unit || `Nr. ${k + 1}`} · ${item.text}`);
        button.type = 'button';
        button.addEventListener('click', () => visit(x, y));
      });
    }
  }

  function renderCity() {
    for (const button of document.querySelectorAll('[data-tab]')) {
      const on = button.dataset.tab === cityTab;
      button.classList.toggle('active', on);
      button.setAttribute('aria-selected', String(on));
    }
    const body = $('cityBody');
    body.textContent = '';
    if (cityTab === 'voices') renderVoices(body);
    else renderObjects(body);
  }

  function showCity(tab) {
    keys.clear();
    drag = null;
    if (tab) cityTab = tab;
    renderCity();
    $('city').hidden = false;
  }
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.addEventListener('click', () => { cityTab = button.dataset.tab; renderCity(); });
  }
  $('happyButton').addEventListener('click', () => { $('happyButton').blur(); showCity('voices'); });
  $('cityClose').addEventListener('click', () => { $('city').hidden = true; });

  /* ---------- Tageszeit ---------- */
  const LIGHT_KEY = 'stadtbaumeister.light';
  const DAY_LENGTH = 240;
  let lightMode = ['auto', 'day', 'evening', 'night'].includes(storage.getItem(LIGHT_KEY)) ? storage.getItem(LIGHT_KEY) : 'auto';
  let dayClock = 20;

  const blend = (a, b, k) => {
    const part = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
    return `rgb(${[0, 1, 2].map((i) => Math.round(part(a, i) + (part(b, i) - part(a, i)) * k)).join(',')})`;
  };
  const SUNSET = '#ffb070', DUSK = '#6a76a0', DAWN = '#ffc9a2';

  function currentLight() {
    const day = { night: false, tint: null, shadow: 0.28 };
    const evening = { night: false, tint: { color: SUNSET, alpha: 0.42 }, shadow: 0.36 };
    const night = { night: true, tint: null, shadow: 0 };
    if (lightMode === 'day') return day;
    if (lightMode === 'evening') return evening;
    if (lightMode === 'night') return night;
    const t = dayClock % DAY_LENGTH;
    const part = (from, to) => (t - from) / (to - from);
    if (t < 140) return day;
    if (t < 160) {
      const k = part(140, 160);
      return { night: false, prepareNight: k > 0.4, tint: { color: SUNSET, alpha: 0.42 * k }, shadow: 0.28 + 0.08 * k };
    }
    if (t < 172) {
      const k = part(160, 172);
      return { night: false, prepareNight: true, tint: { color: blend(SUNSET, DUSK, k), alpha: 0.42 + 0.58 * k }, shadow: 0.36 - 0.28 * k };
    }
    if (t < 214) return night;
    if (t < 228) {
      const k = part(214, 228);
      return { night: false, tint: { color: blend(DUSK, DAWN, k), alpha: 1 - 0.65 * k }, shadow: 0.08 + 0.2 * k };
    }
    return { night: false, tint: { color: DAWN, alpha: 0.35 * (1 - part(228, 240)) }, shadow: 0.28 };
  }

  function setLight(mode) {
    lightMode = mode;
    storage.setItem(LIGHT_KEY, mode);
    for (const select of document.querySelectorAll('.lightSelect')) select.value = mode;
  }
  for (const select of document.querySelectorAll('.lightSelect')) {
    select.addEventListener('change', (e) => { setLight(e.target.value); e.target.blur(); });
  }
  setLight(lightMode);

  $('rankButton').addEventListener('click', showLevels);
  $('levelsClose').addEventListener('click', () => { $('levels').hidden = true; });
  $('levelUpClose').addEventListener('click', () => { $('levelUp').hidden = true; });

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

  // Nach einem Landkauf liegen alle Felder weiter innen; `before` ist der Ursprung von vorher
  function shiftCamera(before) {
    const offset = Sim.originOf(state) - before;
    if (!offset) return;
    renderer.shiftTiles(offset);
    clampCamera();
  }

  function clampCamera() {
    const half = state.size * 32;
    cam.x = Math.max(-half, Math.min(half, cam.x));
    cam.y = Math.max(0, Math.min(half, cam.y));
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
      (e.clientY - rect.top) * (minimap.height / rect.height), state.size);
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

  const modalOpen = () => ['dialog', 'choice', 'idle', 'levels', 'levelUp', 'eco', 'trade', 'city', 'land', 'politics', 'talk']
    .some((id) => !$(id).hidden);

  function setOverlay(value) {
    view.overlay = value;
    $('overlay').value = value;
    updateViewMode();
    refreshPreview();
  }

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || modalOpen()) return;
    if (['SELECT', 'INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const key = e.key.toLowerCase();
    if (PAN_KEYS[key]) { keys.add(key); e.preventDefault(); return; }
    if (e.code === 'Space') { e.preventDefault(); setSpeed(speed ? 0 : 1); return; }
    if (key === 'u') { setOverlay(view.overlay === 'tunnel' ? 'none' : 'tunnel'); return; }
    // Nicht jedes Werkzeug hat eine Kurztaste
    const found = TOOLS.find((t) => t.key?.toLowerCase() === (key === 'escape' ? 'esc' : key));
    if (!found) return;
    selectTool(found);
    showCategory(found.category && window.innerWidth >= 760 ? found.category : null);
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

  // Der Regler oben verschiebt alle drei Steuern um denselben Betrag; Unterschiede bleiben erhalten
  $('tax').addEventListener('input', (e) => {
    const shift = Number(e.target.value) - state.tax;
    if (!shift) return;
    Sim.setTax(state, 'res', state.tax + shift);
    Sim.setTax(state, 'com', state.taxCom + shift);
    Sim.setTax(state, 'ind', state.taxInd + shift);
    updateHud();
  });
  $('tax').addEventListener('change', (e) => { save(); playerChanged(); e.target.blur(); });
  $('overlay').addEventListener('change', (e) => { setOverlay(e.target.value); e.target.blur(); });

  function openDialog(canContinue) {
    keys.clear();
    $('dialog').hidden = false;
    $('continueButton').hidden = !canContinue;
    $('newButton').classList.toggle('primary', !canContinue);
    // Auch ein nicht ladbarer Stand wird erst nach Rückfrage ersetzt
    $('newButton').dataset.armed = canContinue || unreadable ? '' : 'yes';
    $('loadWarning').hidden = !unreadable;
    $('newWarning').hidden = true;
    $('cloudError').hidden = true;
    $('disasters').checked = state.disasters;
    $('sandbox').checked = state.sandbox;
    renderCloud();
  }
  $('menuButton').addEventListener('click', () => openDialog(true));
  $('continueButton').addEventListener('click', () => { $('dialog').hidden = true; });
  $('disasters').addEventListener('change', (e) => { state.disasters = e.target.checked; save(); playerChanged(); });
  $('sandbox').addEventListener('change', (e) => { state.sandbox = e.target.checked; save(); playerChanged(); updateHud(); });
  $('newButton').addEventListener('click', async () => {
    // Zweiter Klick nötig, wenn dabei eine Stadt verloren ginge
    if (!$('newButton').dataset.armed) {
      $('newButton').dataset.armed = 'yes';
      $('newWarning').textContent = sync && sync.code
        ? 'Deine jetzige Stadt bleibt online. Kopiere vorher ihren Link, sonst findest du sie nicht wieder. Zum Bestätigen noch einmal klicken.'
        : unreadable
          ? 'Der nicht ladbare Stand auf diesem Gerät wird dabei ersetzt. Zum Bestätigen noch einmal klicken.'
          : 'Die jetzige Stadt wird dabei überschrieben. Zum Bestätigen noch einmal klicken.';
      $('newWarning').hidden = false;
      return;
    }
    if (sync && sync.code) {
      $('newButton').disabled = true;
      await sync.save();       // letzten Stand der alten Stadt sichern
      sync.disconnect();       // die neue Stadt darf die alte nicht überschreiben
      $('newButton').disabled = false;
    }
    unreadable = false;
    newCity();
    save();
    $('dialog').hidden = true;
    showCategory(null);
    selectTool(TOOLS.find((t) => t.id === T.ROAD));
  });

  /* ---------- Online-Speichern ---------- */
  const SAVE_DELAY = 4000;            // nach der letzten Bauaktion
  const SAVE_MAX_WAIT = 15000;        // auch bei ununterbrochenem Bauen
  const PROGRESS_INTERVAL = 60000;    // reiner Zeitfortschritt
  const IDLE_PAUSE = 5 * 60000;
  const STATUS_TEXT = {
    off: 'Nur dieses Gerät', saved: 'Online gespeichert', pending: 'Noch nicht gespeichert',
    saving: 'Speichert …', offline: 'Offline', error: 'Speichern klappt nicht', conflict: 'Zwei Stände'
  };

  // Beim Öffnen als Datei gibt es keinen Server
  const sync = location.protocol === 'file:' ? null : CloudSync.create({
    storage,
    fetch: (url, init) => window.fetch(url, init),
    getSave: save,
    mayUpload: () => !unreadable,
    hasCity: () => state.type.some((t) => t !== T.NONE),
    applySave(text) {
      const origin = Sim.originOf(state);
      state = Sim.deserialize(text); // wirft bei einem kaputten Stand, dann bleibt alles wie es ist
      unreadable = false;
      $('loadWarning').hidden = true;
      $('continueButton').hidden = false;
      // Wurde auf dem anderen Gerät Land gekauft, bleibt der Blick auf derselben Stelle
      shiftCamera(origin);
      resetView();
      save();
      updateHud();
      refreshPreview();
    },
    resolve: askConflict,
    onStatus: () => renderCloud(),
    onAdopt: () => toast('Neueren Stand von einem anderen Gerät geladen.', 'good')
  });

  function renderCloud() {
    const status = sync ? sync.status : 'off';
    $('cloudLabel').textContent = STATUS_TEXT[status];
    $('cloudButton').dataset.status = status;
    $('cloudButton').hidden = !sync;
    $('cloudFile').hidden = Boolean(sync);
    $('cloudLoadForm').hidden = !sync;
    $('cloudOff').hidden = !sync || Boolean(sync.code);
    $('cloudOn').hidden = !sync || !sync.code;
    if (!sync || !sync.code) return;
    $('cloudCode').value = CloudSync.formatCode(sync.code);
    const time = sync.savedAt ? ` (zuletzt ${formatTime(sync.savedAt)})` : '';
    $('cloudState').textContent = {
      saved: `✓ Online gespeichert${time}`,
      pending: `Änderungen werden gleich gespeichert${time}`,
      saving: 'Speichert …',
      offline: `Keine Verbindung. Du kannst weiterbauen, gespeichert wird, sobald du wieder online bist${time}.`,
      error: `Der Online-Speicher antwortet nicht richtig. Auf diesem Gerät ist alles gesichert${time}.`,
      conflict: 'Es gibt zwei verschiedene Stände.'
    }[status] || '';
  }

  function formatTime(iso) {
    const date = new Date(iso);
    const time = date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    return date.toDateString() === new Date().toDateString()
      ? `${time} Uhr`
      : `${date.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}, ${time} Uhr`;
  }

  /* Auswahl zwischen zwei Ständen – nie wird ohne Nachfrage etwas Gebautes verworfen */
  const describe = (s) =>
    `${MONTHS[s.month % 12]} ${1900 + Math.floor(s.month / 12)} · ${s.stats.pop.toLocaleString('de-DE')} Einwohner · ${euro(s.money)}`;

  let choiceQueue = Promise.resolve();
  function choose({ title, text, remote, local }) {
    const run = choiceQueue.then(() => new Promise((done) => {
      const fill = (id, card, answer) => {
        const button = $(id);
        button.textContent = '';
        for (const [tag, content, className] of [['b', card.name], ['span', card.detail], ['span', card.pick, 'pick']]) {
          const el = document.createElement(tag);
          el.textContent = content;
          if (className) el.className = className;
          button.appendChild(el);
        }
        button.onclick = () => { $('choice').hidden = true; done(answer); };
      };
      keys.clear();
      drag = null;
      $('choiceTitle').textContent = title;
      $('choiceText').textContent = text;
      fill('choiceRemote', remote, 'remote');
      fill('choiceLocal', local, 'local');
      $('choice').hidden = false;
    }));
    choiceQueue = run;
    return run;
  }

  function askConflict(remote) {
    const online = Sim.deserialize(remote.save);
    return choose({
      title: 'Zwei verschiedene Stände',
      text: 'Auf diesem Gerät und online liegen verschiedene Stände. Nur einer kann bleiben, der andere wird verworfen.',
      remote: {
        name: 'Anderes Gerät (online)',
        detail: `${describe(online)} · gespeichert ${formatTime(remote.savedAt)}`,
        pick: 'Diesen laden'
      },
      local: { name: 'Dieses Gerät', detail: describe(state), pick: 'Diesen behalten' }
    });
  }

  async function loadByCode(input) {
    const showError = (text) => {
      if ($('dialog').hidden) openDialog(true);
      $('cloudError').textContent = text;
      $('cloudError').hidden = false;
    };
    const code = CloudSync.parseCode(input);
    if (!code) { showError('Das ist kein gültiger Link oder Code. Ein Code hat 24 Zeichen.'); return false; }
    // Ist der Stand hier unlesbar, holt auch der eigene Code den Online-Stand ganz neu
    if (code === sync.code && !unreadable) {
      await sync.check();
      $('dialog').hidden = true;
      return true;
    }

    let remote, online;
    try {
      remote = await sync.fetchCity(code);
      online = Sim.deserialize(remote.save);
    } catch (e) {
      showError({
        none: 'Unter diesem Code gibt es keine Stadt.',
        offline: 'Keine Verbindung. Bitte später noch einmal versuchen.',
        server: 'Der Online-Speicher antwortet nicht. Bitte später noch einmal versuchen.'
      }[e.kind] || 'Dieser Spielstand ist beschädigt.');
      return false;
    }

    // Nur nachfragen, wenn hier schon etwas gebaut wurde
    if (state.type.some((t) => t !== T.NONE)) {
      const answer = await choose({
        title: 'Stadt laden?',
        text: sync.code
          ? 'Die Stadt auf diesem Gerät wird ausgetauscht. Sie bleibt online unter ihrem Link erhalten.'
          : 'Die Stadt auf diesem Gerät ist nicht online. Wenn du die andere lädst, geht sie verloren.',
        remote: { name: 'Stadt aus dem Link', detail: describe(online), pick: 'Laden' },
        local: { name: 'Stadt auf diesem Gerät', detail: describe(state), pick: 'Behalten' }
      });
      if (answer !== 'remote') return false;
    }
    if (sync.code) await sync.save();
    sync.adopt(code, remote);
    centerOnLand();
    $('cloudInput').value = '';
    $('dialog').hidden = true;
    toast('Stadt geladen. Ab jetzt wird sie online gespeichert.', 'good');
    return true;
  }

  const cityLink = () => `${location.origin}${location.pathname}#stadt=${sync.code}`;

  $('cloudButton').addEventListener('click', () => {
    openDialog(true);
    $('cloudSection').scrollIntoView({ block: 'nearest' });
  });
  $('cloudEnable').addEventListener('click', async () => {
    if (unreadable) {
      // Die Ersatzstadt wird nirgends gespeichert, ein Link dazu liefe ins Leere
      $('cloudError').textContent = 'Das geht erst, wenn dein Spielstand geladen ist oder du eine neue Stadt begonnen hast.';
      $('cloudError').hidden = false;
      return;
    }
    $('cloudEnable').disabled = true;
    await sync.enable();
    $('cloudEnable').disabled = false;
    renderCloud();
  });
  $('cloudSave').addEventListener('click', async () => {
    sync.touch();
    await sync.save();
    renderCloud();
  });
  $('cloudStop').addEventListener('click', () => {
    if (!$('cloudStop').dataset.armed) {
      $('cloudStop').dataset.armed = 'yes';
      $('cloudStop').textContent = 'Wirklich trennen?';
      setTimeout(() => { delete $('cloudStop').dataset.armed; $('cloudStop').textContent = 'Trennen'; }, 5000);
      return;
    }
    delete $('cloudStop').dataset.armed;
    $('cloudStop').textContent = 'Trennen';
    sync.disconnect();
    renderCloud();
  });
  $('cloudCopy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(cityLink());
      $('cloudCopy').textContent = 'Kopiert ✓';
    } catch (e) {
      $('cloudCode').value = cityLink();
      $('cloudCode').select();
      $('cloudCopy').textContent = 'Bitte von Hand kopieren';
    }
    setTimeout(() => { $('cloudCopy').textContent = 'Link kopieren'; }, 2500);
  });
  if (navigator.share) {
    $('cloudShare').hidden = false;
    $('cloudShare').addEventListener('click', () => {
      navigator.share({ title: 'Meine Stadt', url: cityLink() }).catch(() => { /* abgebrochen */ });
    });
  }
  $('cloudLoadForm').addEventListener('submit', (e) => {
    e.preventDefault();
    loadByCode($('cloudInput').value);
  });

  // Wann wird gespeichert und nachgesehen?
  let saveTimer = null;
  let waitingSince = 0;
  let lastInput = Date.now();
  let lastCheck = 0;

  function playerChanged() {
    if (!sync || !sync.code || unreadable) return;
    sync.touch();
    const now = Date.now();
    waitingSince = waitingSince || now;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { waitingSince = 0; sync.save(); },
      Math.max(0, Math.min(SAVE_DELAY, waitingSince + SAVE_MAX_WAIT - now)));
  }

  function checkOnline() {
    if (!sync || !sync.code || unreadable || Date.now() - lastCheck < 3000) return Promise.resolve();
    lastCheck = Date.now();
    return sync.check();
  }

  if (sync) {
    // Ein offen vergessenes Gerät soll nicht endlos weiterspeichern
    setInterval(() => {
      if (!sync.code || unreadable || document.hidden) return;
      const idleFor = Date.now() - lastInput;
      if (sync.status === 'offline' || sync.status === 'error') sync.check();
      else if (idleFor < PROGRESS_INTERVAL * 2) sync.save();
      if (idleFor > IDLE_PAUSE && speed && !modalOpen()) {
        sync.save();
        $('idle').hidden = false;
      }
    }, PROGRESS_INTERVAL / 2);

    for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel']) {
      window.addEventListener(type, () => {
        const away = Date.now() - lastInput;
        lastInput = Date.now();
        if (away > PROGRESS_INTERVAL) checkOnline();
      }, { capture: true, passive: true });
    }

    $('idleButton').addEventListener('click', async () => {
      $('idleButton').disabled = true;
      lastCheck = 0;
      await checkOnline();
      $('idleButton').disabled = false;
      $('idle').hidden = true;
    });

    document.addEventListener('visibilitychange', () => {
      if (!sync.code) return;
      if (document.hidden) { save(); sync.save({ keepalive: true }); }
      else checkOnline();
    });
    window.addEventListener('pagehide', () => { if (sync.code) sync.save({ keepalive: true }); });
    window.addEventListener('focus', checkOnline);
    window.addEventListener('online', () => { lastCheck = 0; checkOnline(); });
  }

  // Ein Link wie …/#stadt=CODE bringt die Stadt auf ein neues Gerät.
  // Der Teil hinter # wird nie an den Server geschickt; er wird sofort aus der Adresszeile entfernt.
  function takeLinkedCode() {
    if (!location.hash.startsWith('#stadt=')) return null;
    const linked = location.hash;
    history.replaceState(null, '', location.pathname + location.search);
    return linked;
  }
  window.addEventListener('hashchange', () => {
    const linked = takeLinkedCode();
    if (linked && sync) loadByCode(linked);
  });

  /* ---------- Ton ---------- */
  const LISTEN_MS = 250;
  const sound = Sound.create({ storage });

  // Welche Felder sind gerade zu sehen? Gleichmäßig über das Bild verteilte Stichproben
  function tilesInView(columns = 24, rows = 18) {
    const tiles = [];
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const [x, y] = renderer.tileAt(((column + 0.5) / columns) * canvas.clientWidth,
          ((row + 0.5) / rows) * canvas.clientHeight);
        tiles.push(inMap(x, y) ? y * state.size + x : -1);
      }
    }
    return tiles;
  }

  // Läuft neben der Spielschleife, damit der Ton sie nie anhalten kann
  function listen() {
    if (!state || !sound.on || document.hidden) return;
    sound.update(Sound.mix(Sound.analyse(state, tilesInView()), {
      night: view.light.night, zoom: cam.zoom, paused: speed === 0, covered: modalOpen(),
      electric: Sim.hasPolicy(state, 'emobil')
    }), LISTEN_MS / 1000);
  }
  setInterval(listen, LISTEN_MS);

  function showSound() {
    $('soundButton').textContent = sound.on ? '🔊' : '🔇';
    $('soundButton').title = sound.on ? 'Ton ist an' : 'Ton ist aus';
    $('soundButton').setAttribute('aria-label', $('soundButton').title);
    $('soundOn').checked = sound.on;
    $('soundVolume').value = Math.round(sound.volume * 100);
    $('soundVolume').disabled = !sound.on;
    $('soundMissing').hidden = sound.available();
    $('soundOn').disabled = !sound.available();
  }

  function openSound(open) {
    const panel = $('soundPanel');
    panel.hidden = !open;
    $('soundButton').setAttribute('aria-expanded', String(open));
    if (open) panel.style.top = `${Math.round($('topbar').getBoundingClientRect().bottom) + 6}px`;
  }

  $('soundButton').addEventListener('click', () => {
    openSound($('soundPanel').hidden);
    $('soundButton').blur();
  });
  $('soundOn').addEventListener('change', (e) => {
    sound.setOn(e.target.checked);
    showSound();
    sound.play('goal');
  });
  $('soundVolume').addEventListener('input', (e) => sound.setVolume(Number(e.target.value) / 100));
  $('soundVolume').addEventListener('change', () => sound.play('build'));
  // Ein Klick daneben oder Esc schließt das Fensterchen wieder
  window.addEventListener('pointerdown', (e) => {
    if (!$('soundPanel').hidden && !$('soundPanel').contains(e.target) && e.target !== $('soundButton')) openSound(false);
  }, true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('soundPanel').hidden) openSound(false); });
  // War der Ton zuletzt an, darf er erst nach einem Klick oder Tastendruck wieder starten
  for (const type of ['pointerdown', 'pointerup', 'keydown']) {
    window.addEventListener(type, () => sound.wake(), { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => sound.setHidden(document.hidden));
  showSound();

  /* ---------- Spielschleife ---------- */
  function step() {
    const events = Sim.tick(state);
    panels.month(People.month(state), events.filter((event) => event.kind === 'diplomacy'));
    for (const event of events) {
      if (event.kind === 'diplomacy') continue;
      // Feuer ist die einzige Warnung mit einem Ort auf der Karte; neue Stadtstufen klingen in `celebrate`
      if (event.kind === 'goal' || event.kind === 'fair') sound.play(event.kind);
      else if (event.kind === 'alarm') sound.play(event.x === undefined ? 'deny' : 'alarm');
      if (event.kind === 'level') celebrate(event);
      else if (event.kind === 'fair') toast(event.text, 'good', () => renderer.centerOn(event.x, event.y));
      else if (event.kind === 'goal') toast(`🌿 ${event.text}`, 'good', showEco);
      else if (event.x === undefined) toast(event.text, event.kind);
      else {
        marker = { x: event.x, y: event.y, until: performance.now() + 9000 };
        const origin = Sim.originOf(state);
        toast(`${event.text} (zum Ansehen klicken)`, event.kind, () => {
          const offset = Sim.originOf(state) - origin; // falls inzwischen Land dazukam
          renderer.centerOn(event.x + offset, event.y + offset);
        });
      }
    }
    updateHud();
    if (sync) sync.tick();
    if (state.month % 3 === 0) save();
  }

  let miniClock = 0;
  function frame(time) {
    const dt = Math.min(100, time - lastFrame);
    lastFrame = time;

    if (speed && !modalOpen()) {
      monthClock += dt;
      if (monthClock >= MONTH_MS[speed]) { monthClock = 0; step(); }
    }

    for (const key of keys) {
      cam.x += (PAN_KEYS[key][0] * dt * 0.7) / cam.zoom;
      cam.y += (PAN_KEYS[key][1] * dt * 0.7) / cam.zoom;
    }
    if (keys.size) clampCamera();

    if (speed && !modalOpen()) dayClock += dt / 1000;
    view.light = currentLight();
    Object.assign(view, vehicles.update(state, dt, speed > 0 && !modalOpen()));
    view.markers = marker && time < marker.until ? [marker] : [];
    view.pins = pins(time);
    renderer.draw(state, view, time);
    if (time - miniClock > 200) {
      miniClock = time;
      renderer.drawMinimap(state, minimap, view.underground ? 'none' : view.overlay, view.underground);
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => { renderer.resize(); updateHud(); });
  window.addEventListener('beforeunload', save);

  panels = Panels.create({
    state: () => state,
    element,
    euro,
    save,
    playerChanged,
    updateHud,
    toast,
    openEco: () => showEco(),
    openModal: () => { keys.clear(); drag = null; },
    date: (month) => `${MONTHS[month % 12]} ${1900 + Math.floor(month / 12)}`,
    showHomes
  });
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
  const linked = takeLinkedCode();
  if (sync) {
    // Fehlt der lokale Stand, darf die leere Ersatzstadt den Online-Stand nicht überschreiben.
    // Ist er nur unlesbar, bleibt die Grundlage erhalten: Er kann der neuere sein
    if (!saved && !unreadable && sync.code) sync.forgetBase();
    (sync.code && !unreadable ? sync.check() : Promise.resolve()).then(() => { if (linked) loadByCode(linked); });
  }
  requestAnimationFrame((t) => { lastFrame = t; requestAnimationFrame(frame); });
})();
