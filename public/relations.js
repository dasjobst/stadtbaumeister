/* Stadtbaumeister – Beziehungen zu den Nachbarstädten und ihren Rathäusern (läuft auch in Node) */
(function (root) {
  'use strict';
  const Region = root.Region || require('./region.js');

  // Reihenfolge wie Region.PROFILES; sie steht in Spielständen
  const CITIES = Region.PROFILES.map((p) => p.id);

  // Themen, aus denen sich die Ausprägung einer Beziehung bildet. Nur hinten anfügen
  const THEMES = [
    { id: 'economy', name: 'Wirtschaft', bond: 'Wirtschaftsbündnis' },
    { id: 'energy', name: 'Energie', bond: 'Energiepartnerschaft' },
    { id: 'climate', name: 'Umwelt', bond: 'Klimapartnerschaft' },
    { id: 'culture', name: 'Kultur & Tourismus', bond: 'Kulturaustausch' },
    { id: 'transport', name: 'Verkehr', bond: 'Verkehrsverbund' }
  ];
  const THEME = Object.fromEntries(THEMES.map((t, k) => [t.id, k]));
  const THEME_MIN = 18; // so viele Themenpunkte prägen eine Beziehung

  const LEVELS = [
    { from: 0, name: 'Fremde' },
    { from: 30, name: 'Bekannte' },
    { from: 50, name: 'Partnerstädte' },
    { from: 70, name: 'Freundschaft' },
    { from: 90, name: 'Städtebund' }
  ];
  const START_TRUST = 20;

  // Je Nachbarstadt zwei mögliche Rathausspitzen; der Startwert der Karte wählt eine
  const MAYORS = {
    industry: [
      { name: 'Gabriele Stahlke', age: 57, style: 'direkt und pragmatisch', greeting: 'Glück auf!', you: 'ihr',
        bio: 'Gelernte Industriemechanikerin, zwanzig Jahre im Betriebsrat, seit neun Jahren im Rathaus. Will, dass in ihrer Stadt auch morgen noch gearbeitet wird.',
        wish: 'verlässliche Aufträge und Strom, den die Werke bezahlen können', quirk: 'rechnet alles in Schichten um' },
      { name: 'Murat Aksoy', age: 46, style: 'nüchtern und zahlenfest', greeting: 'Guten Tag.', you: 'ihr',
        bio: 'Wirtschaftsingenieur, kam aus einem Stahlkonzern in die Politik. Plant den Umbau der alten Werke, ohne Stellen zu verlieren.',
        wish: 'Partner, die auch in schlechten Jahren bleiben', quirk: 'bringt zu jedem Gespräch eine Tabelle mit' }
    ],
    coast: [
      { name: 'Wiebke Harms', age: 49, style: 'herzlich und offen', greeting: 'Moin!', you: 'ihr',
        bio: 'Meeresbiologin und Tochter eines Krabbenfischers. Hat den ersten Bürgerwindpark an ihrer Küste durchgesetzt.',
        wish: 'sauberen Strom auf beiden Seiten und eine gesunde Küste', quirk: 'vergleicht alles mit dem Wetter' },
      { name: 'Thore Petersen', age: 63, style: 'ruhig und trocken', greeting: 'Moin.', you: 'ihr',
        bio: 'War Kapitän auf Versorgungsschiffen für Windanlagen. Redet wenig und hält, was er zusagt.',
        wish: 'Nachbarn, auf die man sich verlassen kann, besonders bei der Umwelt', quirk: 'macht lange Pausen' }
    ],
    metro: [
      { name: 'Dr. Helena Vogt', age: 52, style: 'geschliffen und ehrgeizig', greeting: 'Herzlich willkommen.', you: 'Sie',
        bio: 'Juristin, vorher Chefin der Messegesellschaft. Will aus der Region einen Wirtschaftsraum mit kurzen Wegen machen.',
        wish: 'eine starke Bahnverbindung und Handel, der wächst', quirk: 'spricht gern von der Metropolregion' },
      { name: 'Benedikt Osei', age: 38, style: 'schnell und begeistert', greeting: 'Schön, dass Sie da sind!', you: 'Sie',
        bio: 'Gründete ein Logistikunternehmen und wurde als Parteiloser gewählt. Probiert lieber aus, als lange zu prüfen.',
        wish: 'Pendlerzüge im Takt und neue Ideen', quirk: 'hat immer ein neues Pilotprojekt' }
    ],
    resort: [
      { name: 'Annemarie Lindner', age: 66, style: 'freundlich und bedächtig', greeting: 'Grüß Gott und willkommen!', you: 'ihr',
        bio: 'Führte dreißig Jahre eine Pension, bevor sie ins Rathaus ging. Kennt jeden Wanderweg und die meisten Gäste.',
        wish: 'saubere Luft, Ruhe und Gäste, die wiederkommen', quirk: 'erzählt Anekdoten aus der Pension' },
      { name: 'Florian Baumann', age: 41, style: 'umsichtig und naturverbunden', greeting: 'Servus!', you: 'ihr',
        bio: 'Förster von Beruf. Kämpft dafür, dass der Wald um die Kurorte den Klimawandel übersteht.',
        wish: 'Nachbarn, die die Natur schützen, nicht nur nutzen', quirk: 'kommt immer auf die Bäume zu sprechen' }
    ]
  };

  /*
   * Gemeinsame Vorhaben. Sie kosten einmal Geld, brauchen Vertrauen und wirken, solange eine
   * Verbindung zur Stadt besteht. Die Reihenfolge je Stadt steht in Spielständen: nur hinten anfügen
   */
  const PROJECTS = {
    industry: [
      { id: 'filters', name: 'Gemeinsame Filteranlagen', theme: 'climate', trust: 50, cost: 8000,
        text: 'Der eingekaufte Kohlestrom stößt 30 % weniger CO₂ aus, 20 % mehr Ökostrom-Absatz.',
        effects: { dirt: { coalIn: 0.7 }, volume: { greenOut: 1.2 } } },
      { id: 'training', name: 'Ausbildungsverbund', theme: 'economy', trust: 70, cost: 12000,
        text: 'Mehr Nachfrage nach Industrie.', effects: { demand: { ind: 0.08 } } },
      { id: 'hydrogen', name: 'Wasserstoffleitung', theme: 'energy', trust: 90, cost: 30000,
        text: '50 % mehr Absatz und 50 % besserer Preis für deinen Ökostrom.',
        effects: { volume: { greenOut: 1.5 }, price: { greenOut: 1.5 } } }
    ],
    coast: [
      { id: 'windshare', name: 'Beteiligung am Bürgerwindpark', theme: 'energy', trust: 50, cost: 15000,
        text: 'Ökostrom von der Küste wird 20 % günstiger.', effects: { price: { greenIn: 0.8 } } },
      { id: 'dunes', name: 'Küstenschutz-Patenschaft', theme: 'climate', trust: 70, cost: 8000,
        text: 'Die Menschen sind stolz darauf: +2 Zufriedenheit.', effects: { mood: 2 } },
      { id: 'freight', name: 'Gemeinsamer Frachtverkehr', theme: 'economy', trust: 90, cost: 20000,
        text: '60 % mehr Warenabsatz an der Küste.', effects: { volume: { goodsCoast: 1.6 } } }
    ],
    metro: [
      { id: 'commute', name: 'Pendlertarif im Verkehrsverbund', theme: 'transport', trust: 50, cost: 12000,
        text: 'Mehr Menschen wollen bei dir wohnen.', effects: { demand: { res: 0.08 } } },
      { id: 'fair', name: 'Gemeinsame Messe', theme: 'economy', trust: 70, cost: 15000,
        text: '20 % besserer Warenpreis und mehr Nachfrage nach Gewerbe.',
        effects: { price: { goodsMetro: 1.2 }, demand: { com: 0.05 } } },
      { id: 'pass', name: 'Gemeinsamer Kulturpass', theme: 'culture', trust: 90, cost: 10000,
        text: 'Theater und Museen beider Städte: +3 Zufriedenheit.', effects: { mood: 3 } }
    ],
    resort: [
      { id: 'trails', name: 'Radwege ins Grüne', theme: 'transport', trust: 50, cost: 6000,
        text: '+2 Zufriedenheit.', effects: { mood: 2 } },
      { id: 'guestcard', name: 'Gemeinsame Gästekarte', theme: 'culture', trust: 70, cost: 9000,
        text: 'Gäste aus der Ausflugsregion bringen 20 % mehr ein.', effects: { price: { visitors: 1.2 } } },
      { id: 'biosphere', name: 'Gemeinsames Biosphärenreservat', theme: 'climate', trust: 90, cost: 18000,
        text: '+2 Zufriedenheit und 30 % besserer Preis für deinen Ökostrom dorthin.',
        effects: { mood: 2, price: { greenResort: 1.3 } } }
    ]
  };

  // Wie sich eine Nachbarstadt verändert, wenn ein Thema die Beziehung prägt
  const CHANGES = {
    industry: {
      economy: 'Die Werke wachsen mit euren Aufträgen.', energy: 'Die ersten Werke stellen auf Strom und Wasserstoff um.',
      climate: 'Filter und Gründächer ziehen ein, der Himmel wird heller.',
      culture: 'Aus alten Hallen werden Bühnen und Ateliers.', transport: 'Neue Gleise verbinden die Werke mit eurer Stadt.'
    },
    coast: {
      economy: 'Der Küstenort baut seinen Hafen aus.', energy: 'Vor der Küste entstehen neue Windfelder.',
      climate: 'Dünen und Salzwiesen werden wiederhergestellt.', culture: 'Ein Küstenfestival lockt Gäste aus beiden Städten.',
      transport: 'Ein neuer Küstenbahnhof ist im Gespräch.'
    },
    metro: {
      economy: 'Die Metropole richtet ihr Messeprogramm auf eure Firmen aus.',
      energy: 'Die Metropole plant ihre Wärmeversorgung neu.', climate: 'Die Metropole begrünt ihre Innenstadt.',
      culture: 'Die Häuser beider Städte planen gemeinsame Spielzeiten.', transport: 'Die Pendlerzüge fahren im dichteren Takt.'
    },
    resort: {
      economy: 'In den Kurorten eröffnen neue Handwerksbetriebe.', energy: 'Die Kurorte rüsten ihre Hotels um.',
      climate: 'Der Wald wird umgebaut und bekommt Schutzgebiete.',
      culture: 'Die Ausflugsregion lädt zu gemeinsamen Kulturwochen.', transport: 'Wanderbusse und Radwege wachsen zusammen.'
    }
  };

  // Anliegen aus den Rathäusern: wofür um Hilfe gebeten wird
  const REQUESTS = {
    industry: [
      { theme: 'economy', text: 'Unsere Lehrwerkstatt braucht neue Maschinen. Beteiligt ihr euch?' },
      { theme: 'climate', text: 'Wir wollen die Halde begrünen. Gebt ihr etwas dazu?' },
      { theme: 'culture', text: 'Zum Werksjubiläum fehlt noch ein Sponsor. Seid ihr dabei?' }
    ],
    coast: [
      { theme: 'climate', text: 'Die Sturmflut hat unsere Deiche beschädigt. Helft ihr beim Reparieren?' },
      { theme: 'energy', text: 'Wir planen einen Speicher für Windstrom. Macht ihr mit?' },
      { theme: 'culture', text: 'Unser Hafenfest steht an. Gebt ihr einen Beitrag?' }
    ],
    metro: [
      { theme: 'transport', text: 'Für den Taktfahrplan brauchen wir ein gemeinsames Gutachten. Teilen wir die Kosten?' },
      { theme: 'economy', text: 'Wir stellen die Region auf einer Messe vor. Möchten Sie dabei sein?' },
      { theme: 'culture', text: 'Unser Opernhaus tourt durch die Region. Unterstützen Sie das Gastspiel?' }
    ],
    resort: [
      { theme: 'climate', text: 'Der Borkenkäfer hat unseren Wald erwischt. Helft ihr beim Aufforsten?' },
      { theme: 'culture', text: 'Wir drucken eine neue Wanderkarte, auch mit euren Zielen. Zahlt ihr mit?' },
      { theme: 'transport', text: 'Am Wochenende soll ein Ausflugsbus fahren. Übernehmt ihr einen Teil?' }
    ]
  };

  const REQUEST_GAP = 18;    // Monate zwischen zwei Anliegen derselben Stadt
  const REQUEST_MONTHS = 6;  // so lange bleibt ein Anliegen offen
  const VISIT_GAP = 12;      // Monate zwischen zwei Delegationen
  const LOG_LIMIT = 30;
  const BASE_POP = { industry: 41000, coast: 18000, metro: 96000, resort: 11000 };

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  // Gerechnet wird in Hundertsteln, genau wie gespeichert: Nach dem Laden geht es exakt gleich weiter
  const hundredths = (v) => Math.round(v * 100) / 100;

  const createTie = () => ({
    trust: START_TRUST, months: 0, done: 0, asked: -REQUEST_GAP, visited: -VISIT_GAP,
    request: -1, until: 0, themes: THEMES.map(() => 0)
  });

  // `run` zählt je Handelsangebot, wie lange es schon läuft
  const create = () => ({ cities: CITIES.map(createTie), run: Region.OFFERS.map(() => 0), log: [] });

  const indexOf = (id) => CITIES.indexOf(id);
  const tieOf = (s, id) => s.ties.cities[indexOf(id)];
  const levelOf = (trust) => LEVELS.reduce((best, level, k) => (trust >= level.from ? k : best), 0);

  const mayorOf = (s, id) => {
    const list = MAYORS[id];
    return list[Region.mix(s.seed, 900 + indexOf(id)) % list.length];
  };

  const projectsOf = (s, id) => PROJECTS[id].map((project, k) => ({
    ...project, done: (tieOf(s, id).done & (1 << k)) !== 0, unlocked: tieOf(s, id).trust >= project.trust
  }));

  // Was prägt die Beziehung? Die beiden stärksten Themen, sofern sie genug Gewicht haben
  function character(s, id) {
    const tie = tieOf(s, id);
    const ranked = THEMES.map((theme, k) => ({ theme, points: tie.themes[k] }))
      .filter((x) => x.points >= THEME_MIN).sort((a, b) => b.points - a.points);
    if (!ranked.length) return { name: 'Noch ohne eigene Prägung', theme: null, second: null, change: '' };
    const [first, second] = ranked;
    const close = second && second.points >= first.points * 0.6 ? second.theme : null;
    return {
      name: close ? `${first.theme.bond} mit Schwerpunkt ${close.name}` : first.theme.bond,
      theme: first.theme.id, second: close ? close.id : null, change: CHANGES[id][first.theme.id]
    };
  }

  // Nachbarstädte wachsen mit der Zeit, mit guten Beziehungen etwas schneller
  const populationOf = (s, id) => Math.round(BASE_POP[id] * (1 + s.month * 0.0006 + tieOf(s, id).months * 0.0008) / 100) * 100;

  // Alle Wirkungen der gestarteten Vorhaben; ohne Verbindung ruhen sie
  function effects(s, connected) {
    const out = { price: {}, volume: {}, dirt: {}, demand: { res: 0, com: 0, ind: 0 }, mood: 0 };
    CITIES.forEach((id, k) => {
      const tie = s.ties.cities[k];
      if (!tie.done || !connected(id)) return;
      PROJECTS[id].forEach((project, p) => {
        if (!(tie.done & (1 << p))) return;
        const fx = project.effects;
        for (const key of ['price', 'volume', 'dirt']) {
          for (const [offer, factor] of Object.entries(fx[key] || {})) out[key][offer] = (out[key][offer] || 1) * factor;
        }
        for (const [zone, add] of Object.entries(fx.demand || {})) out.demand[zone] += add;
        out.mood += fx.mood || 0;
      });
    });
    return out;
  }

  const note = (s, id, text) => {
    s.ties.log.push([s.month, indexOf(id), text]);
    if (s.ties.log.length > LOG_LIMIT) s.ties.log.shift();
  };
  const cityName = (s, id) => s.partners.find((p) => p.id === id).name;
  const logOf = (s, id) => s.ties.log.filter((row) => row[1] === indexOf(id)).map(([month, , text]) => ({ month, text }));

  // Ändert das Vertrauen und meldet, wenn sich dadurch die Stufe ändert
  function shift(s, id, amount, news) {
    const tie = tieOf(s, id);
    const before = levelOf(tie.trust);
    tie.trust = hundredths(clamp(tie.trust + amount, 0, 100));
    const after = levelOf(tie.trust);
    if (after === before) return;
    const text = after > before ? `Neue Stufe: ${LEVELS[after].name}` : `Abgekühlt auf: ${LEVELS[after].name}`;
    note(s, id, text);
    if (news) news.push({ partner: id, type: 'level', up: after > before, text: `${cityName(s, id)}: ${text}` });
  }

  const addTheme = (tie, theme, points) => {
    tie.themes[THEME[theme]] = hundredths(clamp(tie.themes[THEME[theme]] + points, 0, 600));
  };

  const OFFER_THEME = { powerIn: 'energy', powerOut: 'energy', wasteIn: 'climate', wasteOut: 'climate',
    goods: 'economy', hightech: 'economy', visitors: 'culture' };

  // Was jede Stadt an ihren Nachbarn schätzt oder ablehnt (Punkte je Monat)
  const TASTE = {
    industry: (view) => (view.active.some((o) => o.id === 'coalIn' || o.id === 'wasteOut') ? 0.2 : 0),
    coast: (view) => (view.eco >= 70 ? 0.3 : 0) - (view.coal ? 0.3 : 0),
    metro: (view) => (view.rail ? 0.2 : 0) + (view.pop >= 2000 ? 0.15 : 0),
    resort: (view) => (view.eco >= 60 ? 0.3 : 0) - (view.dirty ? 0.5 : 0)
  };

  /*
   * Ein Monat Nachbarschaft. `env` beschreibt, was die Stadt gerade ausmacht:
   * { mayTrade, strength(id), rail(id), eco, coal, dirty, congress, pop }. Der Spielzufall bleibt unberührt.
   */
  function month(s, env) {
    const news = [];
    if (!env.mayTrade) return news;
    CITIES.forEach((id, k) => {
      const tie = s.ties.cities[k];
      const strength = env.strength(id);
      const rail = env.rail(id);
      const active = Region.OFFERS.filter((o) => o.partner === id && s.stats.deals[o.id] && s.stats.deals[o.id].units > 0);
      Region.OFFERS.forEach((offer, o) => {
        if (offer.partner === id) s.ties.run[o] = active.includes(offer) ? Math.min(999, s.ties.run[o] + 1) : s.ties.run[o];
      });

      let gain = 0;
      if (strength > 0) {
        gain += rail ? 0.25 : 0.1;
        gain += Math.min(2, active.length) * 0.35;
        gain += TASTE[id]({ active, rail, eco: env.eco, coal: env.coal, dirty: env.dirty, pop: env.pop });
        for (const offer of active) addTheme(tie, OFFER_THEME[offer.kind], 0.5 / active.length);
        if (rail) addTheme(tie, 'transport', 0.15);
        tie.months = Math.min(9999, tie.months + 1);
      }
      // Je enger die Freundschaft, desto langsamer wächst sie; ohne Kontakt kühlt sie ab
      // Ein Kongresszentrum bringt die Rathäuser zusammen
      if (gain > 0) shift(s, id, gain * (1 + (env.congress || 0)) * (1 - tie.trust / 130), news);
      else if (gain < 0) shift(s, id, gain, news);
      else if (tie.trust > START_TRUST) shift(s, id, -0.2, news);

      if (tie.request >= 0 && s.month >= tie.until) {
        tie.request = -1;
        note(s, id, 'Anliegen blieb unbeantwortet');
        shift(s, id, -3, news);
      }
      if (tie.request < 0 && strength > 0 && tie.trust >= 25 && s.month - tie.asked >= REQUEST_GAP &&
        Region.mix(s.seed, s.month * 8 + k) % 6 === 0) {
        tie.request = Region.mix(s.seed, s.month * 8 + k + 4) % REQUESTS[id].length;
        tie.asked = s.month;
        tie.until = s.month + REQUEST_MONTHS;
        news.push({ partner: id, type: 'request', text: `${mayorOf(s, id).name} aus ${cityName(s, id)} hat ein Anliegen.` });
      }
    });
    return news;
  }

  // Ein Beitrag oder eine Delegation kostet mehr, je größer die eigene Stadt ist
  const requestCost = (s) => Math.round((500 + s.stats.pop * 0.3) / 100) * 100;
  const visitCost = (s) => Math.round((300 + s.stats.pop * 0.1) / 100) * 100;

  function requestOf(s, id) {
    const tie = tieOf(s, id);
    if (tie.request < 0) return null;
    return { ...REQUESTS[id][tie.request], cost: requestCost(s), monthsLeft: tie.until - s.month };
  }

  const refuse = (reason) => ({ ok: false, reason });

  function answerRequest(s, id, accept) {
    const request = requestOf(s, id);
    if (!request) return refuse('Es liegt kein Anliegen vor');
    const tie = tieOf(s, id);
    if (accept) {
      if (s.money < request.cost) return refuse('Dafür reicht das Geld nicht');
      s.money -= request.cost;
      addTheme(tie, request.theme, 12);
      note(s, id, `Beitrag geleistet: ${request.text}`);
      shift(s, id, 8);
    } else {
      note(s, id, 'Anliegen abgelehnt');
      shift(s, id, -4);
    }
    tie.request = -1;
    return { ok: true };
  }

  const visitWait = (s, id) => Math.max(0, tieOf(s, id).visited + VISIT_GAP - s.month);

  // Eine Delegation schicken: etwas Vertrauen, höchstens einmal im Jahr
  function visit(s, id, connected) {
    if (!connected) return refuse('Ohne Verbindung kommt keine Delegation an');
    if (visitWait(s, id)) return refuse(`Erst in ${visitWait(s, id)} Monaten wieder`);
    if (s.money < visitCost(s)) return refuse('Dafür reicht das Geld nicht');
    s.money -= visitCost(s);
    tieOf(s, id).visited = s.month;
    note(s, id, 'Delegation zu Besuch');
    shift(s, id, 4);
    return { ok: true };
  }

  function startProject(s, id, projectId) {
    const k = PROJECTS[id] ? PROJECTS[id].findIndex((p) => p.id === projectId) : -1;
    if (k < 0) return refuse('Dieses Vorhaben gibt es nicht');
    const project = PROJECTS[id][k], tie = tieOf(s, id);
    if (tie.done & (1 << k)) return refuse('Läuft schon');
    if (tie.trust < project.trust) return refuse(`Erst ab Vertrauen ${project.trust}`);
    if (s.money < project.cost) return refuse('Dafür reicht das Geld nicht');
    s.money -= project.cost;
    tie.done |= 1 << k;
    addTheme(tie, project.theme, 30);
    note(s, id, `Gemeinsames Vorhaben gestartet: ${project.name}`);
    return { ok: true };
  }

  // Wer einen eingespielten Vertrag kündigt, verliert Vertrauen
  function dealEnded(s, offer) {
    const o = Region.OFFERS.indexOf(offer);
    if (CITIES.includes(offer.partner) && s.ties.run[o] >= 6) {
      note(s, offer.partner, `Vertrag gekündigt: ${offer.name}`);
      shift(s, offer.partner, -8);
    }
    s.ties.run[o] = 0;
  }

  /* ---------- Speichern ---------- */
  const pack = (ties) => ({
    c: ties.cities.map((t) => [Math.round(t.trust * 100), t.months, t.done, t.asked, t.visited, t.request, t.until,
      ...t.themes.map((v) => Math.round(v * 100))]),
    r: ties.run,
    l: ties.log
  });

  // Spielstände kommen auch aus dem Netz: nur plausible Werte übernehmen
  function unpack(data) {
    const broken = () => { throw new Error('Spielstand ist beschädigt'); };
    const whole = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : broken());
    if (!data || !Array.isArray(data.c) || data.c.length !== CITIES.length || !Array.isArray(data.r) || !Array.isArray(data.l)) broken();
    const ties = create();
    data.c.forEach((row, k) => {
      if (!Array.isArray(row) || row.length !== 7 + THEMES.length) broken();
      Object.assign(ties.cities[k], {
        trust: whole(row[0], 0, 10000) / 100, months: whole(row[1], 0, 9999), done: whole(row[2], 0, (1 << PROJECTS[CITIES[k]].length) - 1),
        asked: whole(row[3], -1000, 1e7), visited: whole(row[4], -1000, 1e7),
        request: whole(row[5], -1, REQUESTS[CITIES[k]].length - 1), until: whole(row[6], 0, 1e7),
        themes: row.slice(7).map((v) => whole(v, 0, 60000) / 100)
      });
    });
    data.r.slice(0, ties.run.length).forEach((v, k) => { ties.run[k] = whole(v, 0, 999); });
    ties.log = data.l.slice(-LOG_LIMIT).map((row) => {
      if (!Array.isArray(row) || typeof row[2] !== 'string') broken();
      return [whole(row[0], 0, 1e7), whole(row[1], 0, CITIES.length - 1), row[2].slice(0, 160)];
    });
    return ties;
  }

  root.Relations = {
    CITIES, THEMES, LEVELS, MAYORS, PROJECTS, REQUESTS, create, tieOf, levelOf, mayorOf, projectsOf, character,
    populationOf, effects, month, requestOf, answerRequest, visit, visitCost, visitWait, startProject, dealEnded, logOf,
    pack, unpack
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Relations;
})(typeof globalThis !== 'undefined' ? globalThis : this);
