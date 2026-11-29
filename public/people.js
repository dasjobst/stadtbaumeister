/*
 * Stadtbaumeister – wie die zehn Menschen leben: Sie ziehen ein, berichten laufend aus ihrem
 * Alltag und befolgen deine Anweisungen. Der Spielzufall bleibt unberührt (läuft auch in Node).
 */
(function (root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js');
  const Report = root.Report || require('./report.js');
  const Personas = root.Personas || require('./personas.js');
  const { PERSONAS, SUBJECTS, TOPIC_SUBJECT, LIMITS } = Personas;
  const { T, Region, Relations } = Sim;

  const HOME_GAP = 5;          // so viele Felder wohnen sie mindestens auseinander
  const REPORT_GAP = [Infinity, 24, 11, 5]; // Monate zwischen zwei Berichten je Häufigkeit
  const MOVE_IN_EVERY = 2;     // höchstens alle zwei Monate zieht jemand ein
  const NEWS_RADIUS = 8;

  const pick = (list, n) => list[n % list.length];
  const num = (v) => Math.round(v).toLocaleString('de-DE');
  const at = (s, i) => [i % s.size, (i / s.size) | 0];
  const far = (s, a, b) => {
    const [ax, ay] = at(s, a), [bx, by] = at(s, b);
    return Math.hypot(ax - bx, ay - by);
  };

  const isHome = (s, i) => i >= 0 && s.type[i] === T.RES && s.level[i] > 0;
  const homes = (s) => {
    const out = [];
    for (let i = 0; i < s.type.length; i++) if (isHome(s, i)) out.push(i);
    return out;
  };

  /* ---------- Wo wohnt wer? ---------- */
  // Wichtige Orte einmal je Suche sammeln
  function landmarks(s) {
    const found = { industry: [], shops: [], transit: [], care: [], school: [], center: null };
    let sx = 0, sy = 0, count = 0;
    for (let i = 0; i < s.type.length; i++) {
      const type = s.type[i];
      if (type === T.NONE || s.part[i]) continue;
      if (type === T.IND && s.level[i]) found.industry.push(i);
      else if (type === T.COM && s.level[i]) found.shops.push(i);
      else if (type === T.STATION || type === T.SUBSTATION || type === T.BUS) found.transit.push(i);
      else if (type === T.HOSPITAL) found.care.push(i);
      else if (type === T.SCHOOL || type === T.UNIVERSITY) found.school.push(i);
      if (type === T.RES) { const [x, y] = at(s, i); sx += x; sy += y; count++; }
    }
    found.center = count ? Math.round(sy / count) * s.size + Math.round(sx / count) : (s.size * s.size) >> 1;
    return found;
  }

  const closeness = (s, i, spots) => spots.reduce((best, j) => Math.max(best, 1 - Math.min(1, far(s, i, j) / 14)), 0);

  function waterNear(s, i) {
    const [x, y] = at(s, i);
    let best = 0;
    for (let dy = -5; dy <= 5; dy++) {
      for (let dx = -5; dx <= 5; dx++) {
        const a = x + dx, b = y + dy;
        if (a >= 0 && b >= 0 && a < s.size && b < s.size && s.terrain[b * s.size + a] === 1) {
          best = Math.max(best, 1 - Math.hypot(dx, dy) / 8);
        }
      }
    }
    return best;
  }

  // Wie gut passt ein Haus zu dem, was jemand sucht?
  const FIT = {
    quiet: (s, i) => s.value[i] + s.leisure[i] * 0.5 - s.pollution[i] * 3 - s.congestion[i],
    busy: (s, i, spots) => 1 - far(s, i, spots.center) / s.size + s.congestion[i],
    care: (s, i, spots) => closeness(s, i, spots.care.length ? spots.care : spots.school),
    transit: (s, i, spots) => closeness(s, i, spots.transit) + s.transit[i],
    industry: (s, i, spots) => closeness(s, i, spots.industry) + s.pollution[i],
    shops: (s, i, spots) => closeness(s, i, spots.shops),
    water: (s, i) => waterNear(s, i) * 2,
    modest: (s, i) => 1 - s.value[i] - s.level[i] * 0.05,
    edge: (s, i, spots) => far(s, i, spots.center) / s.size,
    school: (s, i, spots) => closeness(s, i, spots.school)
  };

  // Das passendste freie Haus, mit Abstand zu den anderen, solange es geht
  function findHome(s, k, spots = landmarks(s)) {
    const taken = s.people.list.map((p, n) => (n === k ? -1 : p.home)).filter((h) => h >= 0);
    const free = homes(s).filter((i) => !taken.includes(i));
    for (const gap of [HOME_GAP, 2, 0]) {
      let best = -1, score = -Infinity;
      for (const i of free) {
        if (gap && taken.some((h) => far(s, h, i) < gap)) continue;
        // Bei Gleichstand entscheidet eine feste Zahl je Lage
        const value = FIT[PERSONAS[k].near](s, i, spots) + (Region.mix(s.seed + k, Sim.placeOf(s, i)) % 1000) / 1e6;
        if (value > score) { score = value; best = i; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  // Wo liegt das Haus? In Worten, von der Stadtmitte aus gesehen
  function districtOf(s, i, spots = landmarks(s)) {
    const [x, y] = at(s, i), [cx, cy] = at(s, spots.center);
    const dx = x - cx, dy = y - cy;
    if (Math.hypot(dx, dy) <= 6) return 'in der Stadtmitte';
    // y = 0 ist der Norden
    const ns = dy < -Math.abs(dx) / 2.4 ? 'Nord' : dy > Math.abs(dx) / 2.4 ? 'Süd' : '';
    const ew = dx < -Math.abs(dy) / 2.4 ? 'West' : dx > Math.abs(dy) / 2.4 ? 'Ost' : '';
    const name = ns && ew ? `${ns}${ew.toLowerCase()}` : ns || ew;
    return `im ${name}en der Stadt`;
  }

  const ageOf = (s, k) => {
    const person = s.people.list[k];
    return PERSONAS[k].age + (person.home >= 0 ? Math.floor((s.month - person.since) / 12) : 0);
  };

  // Was bewegt die Person zu Hause gerade? Nach ihren Interessen gewichtet
  function mindOf(s, k) {
    const person = s.people.list[k], persona = PERSONAS[k];
    const topics = Report.homeFeelings(s, person.home);
    const focus = person.prefs.focus;
    const weigh = (found) => {
      const subject = TOPIC_SUBJECT[found.topic];
      return found.weight * (1 + (persona.interests[subject] || 0)) * (focus.includes(subject) ? 6 : 1);
    };
    const sort = (list) => [...list].sort((a, b) => weigh(b) - weigh(a));
    const bad = sort(topics.bad), good = sort(topics.good);
    return { bad, good, mood: bad.length && bad[0].weight >= 0.5 ? 'bad' : 'good' };
  }

  // 0 bis 100: wie zufrieden die Person ist (Stadtstimmung, korrigiert um ihr Zuhause)
  function happinessOf(s, k) {
    const person = s.people.list[k];
    if (person.home < 0) return null;
    const { bad, good } = mindOf(s, k);
    const own = good.reduce((sum, g) => sum + g.weight, 0) * 3 - bad.reduce((sum, b) => sum + b.weight, 0) * 5;
    // Die eigene Lage verschiebt die Stadtstimmung höchstens um 20 Punkte
    return Math.round(Math.max(0, Math.min(100, s.stats.happiness + Math.max(-20, Math.min(20, own)))));
  }

  /* ---------- Berichte ---------- */
  function post(s, k, kind, text, events) {
    const people = s.people;
    const item = [people.next++, s.month, k, kind, text.slice(0, LIMITS.feedText)];
    people.feed.push(item);
    if (people.feed.length > LIMITS.feed) people.feed.shift();
    people.list[k].last = s.month;
    if (events) events.push(item);
    return item;
  }

  const snapshot = (s, k) => {
    const mind = mindOf(s, k);
    const top = mind.mood === 'bad' ? mind.bad[0] : mind.good[0];
    return [Sim.rank(s), s.tax, s.stats.pop, top ? top.topic : 'calm'];
  };

  // „Ich“-Sätze zu Veränderungen seit dem letzten Bericht, wichtigste zuerst
  function changes(s, k) {
    const person = s.people.list[k], persona = PERSONAS[k], seen = person.seen;
    const out = [];
    const add = (subject, kind, text) => out.push({ subject, kind, text });
    if (!seen) return out;
    const [rank, tax, pop, topic] = seen;

    // Neues in der Nachbarschaft, aus dem Gebäudeverlauf
    for (const [a, entry] of s.log) {
      if (entry.built <= person.last || s.type[a] !== entry.type || far(s, a, person.home) > NEWS_RADIUS) continue;
      const building = Sim.BUILDINGS[entry.type];
      const group = s.groups.get(s.unit[a]);
      const name = (group && group.tier && group.name) || Sim.nameOf(s, a);
      const subject = building.cover === 'school' ? 'education' : building.cover === 'hospital' ? 'health'
        : building.cover ? 'safety' : building.leisure || building.tickets ? 'leisure'
          : building.cat === 'business' ? 'work' : building.transit || entry.type === T.AIRPORT ? 'traffic' : 'nature';
      add(subject, 'near', `Neu bei mir in der Nähe: ${name}. ${building.noise && !building.leisure
        ? 'Ich bin gespannt, wie sich das auf die Luft auswirkt.' : 'Das verändert unser Viertel.'}`);
    }
    if (Sim.rank(s) > rank) add('living', 'city', `Wir sind jetzt „${Sim.RANK_NAMES[Sim.rank(s) - 1]}“! Als ich zuletzt geschrieben habe, war alles noch eine Nummer kleiner.`);
    if (s.tax !== tax) {
      add('tax', 'tax', s.tax > tax ? `Die Wohnsteuer ist von ${tax} auf ${s.tax} Prozent gestiegen. Das merke ich im Geldbeutel.`
        : `Die Wohnsteuer ist von ${tax} auf ${s.tax} Prozent gesunken. Da bleibt mehr übrig.`);
    }
    if (pop >= 200 && s.stats.pop >= pop * 1.3) add('living', 'city', `Die Stadt wächst: Aus ${num(pop)} sind ${num(s.stats.pop)} Menschen geworden.`);
    else if (pop >= 200 && s.stats.pop <= pop * 0.8) add('work', 'city', `Viele ziehen weg: Von ${num(pop)} Menschen sind noch ${num(s.stats.pop)} da.`);

    // Ein Ärgernis ist verschwunden oder neu
    const mind = mindOf(s, k);
    const wasBad = Report.CONCERNS[topic];
    if (wasBad && !mind.bad.some((b) => b.topic === topic)) {
      add(TOPIC_SUBJECT[topic], 'better', `Eine gute Nachricht: Das Problem „${wasBad[0]}“ ist bei mir verschwunden.`);
    }
    return out.sort((a, b) => weightFor(persona, person, b.subject) - weightFor(persona, person, a.subject));
  }

  const weightFor = (persona, person, subject) =>
    (persona.interests[subject] || 0) + (person.prefs.focus.includes(subject) ? 10 : 0);

  // Aktuelles aus Politik und Nachbarschaft, für alle, die sich dafür interessieren
  function cityTalk(s, k) {
    const out = [];
    const running = Sim.SUBSIDIES.filter((x, n) => s.subsidies[n]);
    if (running.length) {
      out.push({ subject: 'tax', text: `Die Stadt fördert gerade ${running.map((x) => x.name).join(' und ')}. Ich finde, man sollte genau hinschauen, ob das Geld ankommt.` });
    }
    for (const partner of s.partners) {
      const tie = Relations.tieOf(s, partner.id);
      const level = Relations.levelOf(tie.trust);
      if (level < 2) continue;
      const bond = Relations.character(s, partner.id);
      out.push({ subject: 'region', text: `Mit ${partner.name} verbindet uns inzwischen: ${Relations.LEVELS[level].name}${bond.theme ? `, ${bond.name}. ${bond.change}` : '.'}` });
    }
    if (s.policies) {
      const on = Sim.POLICIES.filter((p) => Sim.hasPolicy(s, p.id));
      out.push({ subject: 'nature', text: `Beim Programm „${pick(on, s.month + k).name}“ macht die Stadt mit. In meinem Viertel redet man darüber.` });
    }
    out.push({ subject: 'nature', text: `Der Öko-Index steht bei ${s.stats.eco.score} von 100. ${s.stats.eco.score >= 70 ? 'Darauf können wir stolz sein.' : 'Da geht noch deutlich mehr.'}` });
    out.push({ subject: 'work', text: `Die Stadt hat ${num(s.stats.comJobs + s.stats.indJobs)} Arbeitsplätze bei ${num(s.stats.pop)} Menschen.` });
    return out;
  }

  // Der Alltagsbericht: was die Person zu Hause erlebt, Neues aus der Stadt oder etwas über sich
  function everyday(s, k) {
    const person = s.people.list[k], persona = PERSONAS[k];
    const mind = mindOf(s, k);
    const turn = s.people.next + k;
    const feeling = (found, mood) => {
      // Von mehreren Formulierungen die erste, die zuletzt niemand benutzt hat
      const wordings = [0, 1, 2].map((n) => Report.sentence(found, mood, turn + n));
      const core = wordings.find(isFresh) || wordings[0];
      return { subject: TOPIC_SUBJECT[found.topic], kind: mood, core, text: `${core} ${pick(persona.tails[mood], turn)}` };
    };
    const isFresh = (text) => !s.people.feed.slice(-25).some((item) => item[4].includes(text));
    const options = [
      ...mind.bad.slice(0, 3).map((b) => feeling(b, 'bad')),
      ...mind.good.slice(0, 2).map((g) => feeling(g, 'good')),
      ...cityTalk(s, k).map((talk) => ({ ...talk, kind: 'talk', core: talk.text })),
      { subject: null, kind: 'me', core: persona.wish, text: `Wenn ich einen Wunsch frei hätte: ${persona.wish}.` },
      { subject: null, kind: 'me', core: persona.family, text: persona.family }
    ];
    const fresh = options.filter((o) => isFresh(o.core));
    const from = fresh.length ? fresh : options;
    // Wer Schwerpunkte hat, bleibt dabei; sonst zählen die Interessen, und die Themen wechseln
    const wanted = from.filter((o) => person.prefs.focus.includes(o.subject));
    if (wanted.length) return pick(wanted, turn);
    const liked = from.filter((o) => persona.interests[o.subject] || !o.subject);
    // Abwechselnd das Dringendste und etwas anderes
    return turn % 2 && liked.length ? pick(liked, (turn >> 1) + Math.floor(s.month / 5)) : from[0];
  }

  const OPENERS = ['Kurz aus meinem Alltag: ', 'Was mich gerade beschäftigt: ', '', '', ''];

  function writeReport(s, k, events) {
    const person = s.people.list[k], persona = PERSONAS[k];
    const news = changes(s, k);
    const focused = news.filter((n) => person.prefs.focus.includes(n.subject));
    const main = focused[0] || news[0] || everyday(s, k);
    let text = `${person.prefs.nick ? `Hallo ${person.prefs.nick}! ` : ''}${main.text}`;
    if (!person.prefs.brief) {
      if (!person.prefs.nick && main.kind !== 'me') text = pick(OPENERS, s.people.next + k) + text;
      // Eine zweite Neuigkeit hängt sich an; sonst bleibt es bei einem Gedanken
      const second = news.find((n) => n !== main);
      if (second) text += ` ${second.text}`;
    }
    person.seen = snapshot(s, k);
    return post(s, k, main.kind, text, events);
  }

  /* ---------- Beobachtungen auf Wunsch ---------- */
  const WATCH_TEXT = {
    happiness: { name: 'Zufriedenheit unter', unit: ' %', hit: (s, v) => s.stats.happiness < v,
      say: (s) => `Du wolltest es wissen: Die Zufriedenheit liegt nur noch bei ${s.stats.happiness} Prozent.` },
    money: { name: 'Kasse unter', unit: ' €', hit: (s, v) => s.money < v,
      say: (s) => `Achtung, wie gewünscht: In der Kasse sind nur noch ${num(s.money)} €.` },
    eco: { name: 'Öko-Index unter', unit: '', hit: (s, v) => s.stats.eco.score < v,
      say: (s) => `Du hattest mich gebeten: Der Öko-Index ist auf ${s.stats.eco.score} gefallen.` },
    power: { name: 'Strom wird knapp', unit: '', hit: (s) => s.stats.powerDemand > s.stats.powerSupply * 0.95,
      say: (s) => `Der Strom wird knapp: ${num(s.stats.powerDemand)} gebraucht, ${num(s.stats.powerSupply)} verfügbar.` },
    pop: { name: 'Einwohner ab', unit: '', hit: (s, v) => s.stats.pop >= v,
      say: (s) => `Wie versprochen sage ich Bescheid: Wir sind jetzt ${num(s.stats.pop)} Menschen.` },
    fire: { name: 'Brände', unit: '', hit: (s) => s.burning.some((v) => v > 0),
      say: () => 'Feuer in der Stadt! Du wolltest, dass ich sofort Bescheid sage.' },
    home: { name: 'Probleme bei mir zu Hause', unit: '',
      hit: (s, v, k) => mindOf(s, k).bad.some((b) => b.weight >= 0.8),
      say: (s, k) => {
        const found = mindOf(s, k).bad.find((b) => b.weight >= 0.8);
        return `Bei mir zu Hause gibt es ein Problem (${Report.CONCERNS[found.topic][0]}). ${Report.sentence(found, 'bad', s.month)}`;
      } }
  };

  const describeWatch = ([what, value]) => {
    const watch = WATCH_TEXT[what];
    return ['power', 'fire', 'home'].includes(what) ? watch.name : `${watch.name} ${num(value)}${watch.unit}`;
  };

  // Gemeldet wird einmal, sobald etwas eintritt; erst nach Entspannung wieder
  function checkWatches(s, k, events) {
    let sent = false;
    for (const watch of s.people.list[k].prefs.watches) {
      const [what, value, fired] = watch;
      const hit = WATCH_TEXT[what].hit(s, value, k);
      watch[2] = hit ? 1 : 0;
      if (hit && !fired) {
        post(s, k, 'alert', WATCH_TEXT[what].say(s, what === 'home' ? k : undefined), events);
        sent = true;
      }
    }
    return sent;
  }

  /* ---------- Ein Monat im Leben der Stadt ---------- */
  function moveIn(s, events) {
    const waiting = s.people.list.findIndex((p) => p.home < 0);
    if (waiting < 0) return;
    const settled = s.people.list.filter((p) => p.home >= 0);
    if (settled.some((p) => s.month - p.since < MOVE_IN_EVERY && p.since > 0)) return;
    if (homes(s).length <= settled.length * 2) return; // erst braucht es genug Häuser
    const home = findHome(s, waiting);
    if (home < 0) return;
    const person = s.people.list[waiting], persona = PERSONAS[waiting];
    person.home = home;
    person.since = s.month;
    person.seen = snapshot(s, waiting);
    post(s, waiting, 'arrival', `${persona.greeting} Ich bin ${persona.name}, ${persona.age}, ${persona.job}. Ich wohne jetzt ${districtOf(s, home)}. ${persona.home}`, events);
  }

  // Liefert die neuen Berichte dieses Monats
  function month(s) {
    const events = [];
    const list = s.people.list;
    let spoke = false;

    // Wessen Haus weg ist, zieht um
    list.forEach((person, k) => {
      if (person.home < 0 || isHome(s, person.home)) return;
      const home = findHome(s, k);
      const burnt = s.type[person.home] === T.RUBBLE;
      if (home >= 0) {
        person.home = home;
        post(s, k, 'move', `${burnt ? 'Unser altes Haus ist nur noch Schutt.' : 'Mein altes Haus gibt es nicht mehr.'} Ich bin umgezogen und wohne jetzt ${districtOf(s, home)}.`, events);
        person.seen = snapshot(s, k);
        spoke = true;
      } else {
        person.home = -1;
        post(s, k, 'move', 'Ich finde hier gerade keine Wohnung mehr. Ich melde mich, wenn ich wieder etwas habe.', events);
      }
    });

    moveIn(s, events);

    list.forEach((person, k) => {
      if (person.home >= 0 && checkWatches(s, k, events)) spoke = true;
    });

    // Lebensereignisse kommen auch bei Stummschaltung erst, wenn die Person wieder berichtet
    for (let k = 0; k < list.length && !spoke; k++) {
      const person = list[k], persona = PERSONAS[k];
      if (person.home < 0 || !person.prefs.freq || person.told >= persona.life.length) continue;
      const [after, text] = persona.life[person.told];
      if (s.month - person.since < after || s.month - person.last < 2) continue;
      person.told++;
      post(s, k, 'life', text, events);
      spoke = true;
    }

    // Sonst berichtet, wer am längsten überfällig ist
    if (!spoke && !events.length) {
      let best = -1, overdue = 0;
      list.forEach((person, k) => {
        if (person.home < 0) return;
        const wait = (s.month - person.last) / REPORT_GAP[person.prefs.freq];
        if (wait >= 1 && wait > overdue) { overdue = wait; best = k; }
      });
      if (best >= 0) writeReport(s, best, events);
    }
    return events.map(([id, when, person, kind, text]) => ({ id, month: when, person, kind, text }));
  }

  const feed = (s) => s.people.feed.map(([id, when, person, kind, text]) => ({ id, month: when, person, kind, text })).reverse();
  const unread = (s) => s.people.feed.filter((item) => item[0] > s.people.read).length;
  const markRead = (s) => { s.people.read = s.people.next - 1; };

  root.People = {
    PERSONAS, SUBJECTS, month, feed, unread, markRead, findHome, districtOf, ageOf, mindOf, happinessOf,
    writeReport, describeWatch, WATCH_TEXT, cityTalk, isHome
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.People;
})(typeof globalThis !== 'undefined' ? globalThis : this);
