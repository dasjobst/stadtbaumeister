/*
 * Stadtbaumeister – Gespräche mit den Menschen und den Rathäusern.
 * Der einfache Chat antwortet hier selbst, kostenlos und ohne Netz. Er erkennt Fragen und Anweisungen
 * auf Deutsch. Für freie Gespräche stellt diese Datei zusammen, was die KI wissen muss.
 * Nichts davon ändert die Stadt: Es geht nur um die Gespräche und deine Anweisungen.
 */
(function (root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js');
  const Report = root.Report || require('./report.js');
  const Personas = root.Personas || require('./personas.js');
  const People = root.People || require('./people.js');
  const { PERSONAS, SUBJECTS, TOPIC_SUBJECT, LIMITS, FREQUENCIES } = Personas;
  const { Region, Relations } = Sim;

  const num = (v) => Math.round(v).toLocaleString('de-DE');
  const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`);
  const subjectName = (id) => SUBJECTS.find((x) => x.id === id).name;

  /* ---------- Anweisungen verstehen ---------- */
  // Erkannt wird ohne Umlaute: So passen „öfter“ und „oefter“, und Wortgrenzen stimmen auch vor Umlauten
  const plain = (text) => text.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');

  const SUBJECTS_IN = (text) => SUBJECTS.filter((x) => x.words.test(plain(text))).map((x) => x.id);
  const NUMBER = /(\d[\d.]*)/;
  const numberIn = (text) => {
    const found = text.match(NUMBER);
    return found ? Number(found[1].replace(/\./g, '')) : null;
  };

  // Welche Beobachtung wünscht sich jemand? [was, Wert] oder null
  function watchIn(text) {
    const value = numberIn(text);
    if (/zufrieden/i.test(text)) return ['happiness', value ?? 50];
    if (/kasse|geld|konto/i.test(text)) return ['money', value ?? 1000];
    if (/oeko|umwelt-?index/i.test(text)) return ['eco', value ?? 50];
    if (/strom|energie/i.test(text)) return ['power', 0];
    if (/einwohner|menschen/i.test(text) && value !== null) return ['pop', value];
    if (/feuer|brand|brennt/i.test(text)) return ['fire', 0];
    if (/problem|bei dir|bei ihnen|zu ?hause|nachbarschaft|viertel/i.test(text)) return ['home', 0];
    return null;
  }

  /*
   * Wendet erkannte Anweisungen auf eine Person an und beschreibt, was verstanden wurde.
   * Eine leere Liste heißt: Das war keine Anweisung, die der einfache Chat kennt.
   */
  function instruct(s, k, message) {
    const prefs = s.people.list[k].prefs;
    const done = [];
    const said = plain(message);
    if (/(vergiss|loesch)\w*\b.*(anweisung|wuensche|alles)/i.test(said)) {
      Object.assign(prefs, { focus: [], freq: 2, brief: false, nick: '', watches: [], notes: [] });
      return ['Alle Anweisungen sind gelöscht.'];
    }

    const alert = /bescheid|warn(e|st)?( sie)? mich|informier|alarmier|melde? (dich|sich),? (wenn|falls|sobald)/i.test(said);
    if (alert && /\b(wenn|falls|sobald|bei)\b/i.test(said)) {
      const watch = watchIn(said);
      if (watch) {
        const rest = prefs.watches.filter(([what]) => what !== watch[0]);
        prefs.watches = [...rest, [watch[0], watch[1], 0]].slice(-LIMITS.watches);
        done.push(`Ich sage Bescheid: ${People.describeWatch(watch)}.`);
      }
      return done;
    }

    let freq = null;
    if (/(berichte|melde|schreib)\w*\b.*\b(nicht mehr|gar nicht|nie)\b|keine berichte|sei (bitte )?still/i.test(said)) freq = 0;
    else if (/(berichte|melde|schreib)\w*\b.*\b(seltener|weniger oft|nicht so oft)\b/i.test(said)) freq = 1;
    else if (/(berichte|melde|schreib)\w*\b.*\b(oefter|haeufiger|oft)\b/i.test(said)) freq = 3;
    else if (/(berichte|melde|schreib)\w*\b.*\b(wieder|normal)\b/i.test(said)) freq = 2;
    if (freq !== null) {
      prefs.freq = freq;
      done.push(freq === 0 ? 'Ich schicke keine Berichte mehr. Beobachtungen melde ich weiterhin.' : `Ich berichte ab jetzt ${FREQUENCIES[freq]}.`);
    }

    const lasting = /kuenftig|ab (jetzt|sofort|heute)|in zukunft|immer|vor allem|besonders|nur noch|regelmaessig|\bmehr\b/i.test(said);
    const aboutTopic = /\b(berichte|achte|konzentrier)\w*\b|schwerpunkt/i.test(said) ||
      (/\b(erzaehl|schreib)\w*\b/i.test(said) && lasting);
    if (aboutTopic) {
      const subjects = SUBJECTS_IN(said).slice(0, LIMITS.focus);
      if (subjects.length) {
        prefs.focus = subjects;
        done.push(`Mein Schwerpunkt ist jetzt: ${list(subjects.map(subjectName))}.`);
      } else if (/(alle|alles|kein(en)? schwerpunkt|wieder ueber alles)/i.test(said)) {
        prefs.focus = [];
        done.push('Ich berichte wieder über alles, was mich bewegt.');
      }
    }

    if (/(fass\w*|halte?n?) (dich|sich) (bitte )?kurz|\bkuerzer\b/i.test(said)) {
      prefs.brief = true;
      done.push('Ich fasse mich kurz.');
    } else if (/ausfuehrlich|\blaenger\b.*(bericht|schreib)/i.test(said)) {
      prefs.brief = false;
      done.push('Ich schreibe wieder ausführlicher.');
    }

    const nick = message.match(/\b(?:nenne?n? (?:sie )?mich|sprich mich (?:mit|als))\s+(?:bitte\s+|ab jetzt\s+|künftig\s+|einfach\s+)*[„"'»]?([^"'“”«»,!?]{1,60})/i);
    if (nick) {
      // Der Name endet am Satzende (nicht nach „Dr.“ oder „Prof.“) und vor einer weiteren Anweisung
      const first = nick[1].split(/(?<!\b(?:Dr|Prof))\.(?:\s|$)|\s+(?:und|aber|oder|sowie|dann)\s+/i)[0];
      const name = first.replace(/\s+(an|nennen|bitte)$/i, '').trim().slice(0, LIMITS.nick);
      if (name) {
        prefs.nick = name;
        done.push(`Ich nenne ${PERSONAS[k].formal ? 'Sie' : 'dich'} ab jetzt „${name}“.`);
      }
    }
    return done;
  }

  // Freie Anweisung merken: wirkt in KI-Antworten
  function addNote(s, k, text) {
    const note = text.trim().slice(0, LIMITS.noteText);
    const prefs = s.people.list[k].prefs;
    if (!note || prefs.notes.includes(note)) return false;
    prefs.notes = [...prefs.notes, note].slice(-LIMITS.notes);
    return true;
  }

  // Alle laufenden Anweisungen in Worten, jede mit einem Weg, sie zu löschen
  function instructionsOf(s, k) {
    const prefs = s.people.list[k].prefs;
    const out = [];
    const add = (text, remove) => out.push({ text, remove });
    if (prefs.freq !== 2) add(`Berichtet ${FREQUENCIES[prefs.freq]}`, () => { prefs.freq = 2; });
    if (prefs.focus.length) add(`Schwerpunkt: ${list(prefs.focus.map(subjectName))}`, () => { prefs.focus = []; });
    if (prefs.brief) add('Fasst sich kurz', () => { prefs.brief = false; });
    if (prefs.nick) add(`Nennt dich „${prefs.nick}“`, () => { prefs.nick = ''; });
    for (const watch of prefs.watches) {
      add(`Meldet: ${People.describeWatch(watch)}`, () => { prefs.watches = prefs.watches.filter((w) => w !== watch); });
    }
    for (const note of prefs.notes) add(`Für KI-Antworten: ${note}`, () => { prefs.notes = prefs.notes.filter((n) => n !== note); });
    return out;
  }

  /* ---------- Einfacher Chat mit den Menschen ---------- */
  // Zahlen aus der Stadt je Thema, in der Ich-Form
  const FACTS = {
    traffic: (s) => `Etwa ${Math.round((s.stats.avgTransit || 0) * 100)} Prozent der Wege gehen ohne Auto, ${s.stats.avgJam > 0.1 ? 'und es staut sich oft.' : 'und Staus halten sich in Grenzen.'}`,
    nature: (s) => `Der Öko-Index liegt bei ${s.stats.eco.score} von 100, ${Math.round(s.stats.renewable * 100)} Prozent des Stroms sind sauber.`,
    tax: (s) => `Die Wohnsteuer liegt bei ${s.tax}, Gewerbe zahlt ${s.taxCom} und Industrie ${s.taxInd} Prozent.`,
    safety: (s) => (s.stats.avgCrime > 0.08 ? 'Kriminalität ist spürbar ein Thema.' : 'Kriminalität spielt zurzeit kaum eine Rolle.'),
    education: (s) => `Etwa ${Math.round(s.stats.schoolShare * 100)} Prozent der Menschen haben eine Schule in der Nähe.`,
    health: (s) => `Etwa ${Math.round(s.stats.hospitalShare * 100)} Prozent haben ein Krankenhaus in erreichbarer Nähe.`,
    work: (s) => `Es gibt ${num(s.stats.comJobs + s.stats.indJobs)} Arbeitsplätze bei ${num(s.stats.pop)} Menschen.`,
    leisure: (s) => `Beim Freizeitangebot ${s.stats.avgLeisure >= 0.4 ? 'ist die Stadt gut aufgestellt.' : 'ist noch Luft nach oben.'}`,
    living: (s) => `Insgesamt sind ${s.stats.happiness} Prozent der Stimmung gut, bei ${num(s.stats.pop)} Menschen in der Stadt.`,
    region: (s) => s.partners.map((p) => `${p.name}: ${Relations.LEVELS[Relations.levelOf(Relations.tieOf(s, p.id).trust)].name}`).join(', ') + '.'
  };

  const feelingText = (found, mood, turn) => Report.sentence(found, mood, turn);

  function aboutSubject(s, k, subject, turn) {
    const persona = PERSONAS[k], mind = People.mindOf(s, k);
    const bad = mind.bad.find((f) => TOPIC_SUBJECT[f.topic] === subject);
    const good = mind.good.find((f) => TOPIC_SUBJECT[f.topic] === subject);
    const own = bad ? `${feelingText(bad, 'bad', turn)} ${persona.tails.bad[turn % persona.tails.bad.length]}`
      : good ? `${feelingText(good, 'good', turn)} ${persona.tails.good[turn % persona.tails.good.length]}` : '';
    return `${own} ${FACTS[subject](s)}`.trim();
  }

  function summaryOfMood(s, k) {
    const happy = People.happinessOf(s, k);
    const mind = People.mindOf(s, k);
    const words = happy >= 70 ? 'Mir geht es richtig gut hier.' : happy >= 45 ? 'Es geht so, mit Licht und Schatten.' : 'Ehrlich gesagt: Gerade ist es nicht leicht.';
    const bad = mind.bad.slice(0, 2).map((f) => Report.CONCERNS[f.topic][0]);
    const good = mind.good.filter((f) => f.topic !== 'calm').slice(0, 2).map((f) => Report.PRAISE[f.topic][0]);
    return [words, bad.length ? `Mich stört: ${list(bad)}.` : '', good.length ? `Gut finde ich: ${list(good)}.` : ''].filter(Boolean).join(' ');
  }

  const ownReports = (s, k, count) => s.people.feed.filter((item) => item[2] === k).slice(-count).map((item) => item[4]);

  // [Muster, Antwort]; die erste passende gewinnt
  const RESIDENT_INTENTS = [
    [/\b(danke|dankeschoen)\b/i, (s, k) => (PERSONAS[k].formal ? 'Gern geschehen.' : 'Gern!')],
    [/\b(tschuess|ciao|bis (bald|dann|spaeter)|auf wiedersehen)\b/i, (s, k) => PERSONAS[k].signoff],
    [/(was|welche).*(gemerkt|anweisung|aufgetragen)/i, (s, k) => {
      const all = instructionsOf(s, k).map((x) => x.text);
      return all.length ? `Das habe ich mir gemerkt: ${all.join('; ')}.` : 'Ich habe gerade keine besonderen Anweisungen.';
    }],
    [/wer (bist du|sind sie)|stell\w* (dich|sich) vor|ueber (dich|sich)|dein(e)? (leben|geschichte|biogra)|ihr(e)? (leben|geschichte|biogra)/i, (s, k) => {
      const persona = PERSONAS[k], told = persona.life.slice(0, s.people.list[k].told).map(([, text]) => text);
      return `Ich bin ${persona.name}, ${People.ageOf(s, k)}, ${persona.job}. ${persona.bio}${told.length ? ` Und seit ich hier wohne: ${told.slice(-2).join(' ')}` : ''}`;
    }],
    [/wie alt/i, (s, k) => `Ich bin ${People.ageOf(s, k)}.`],
    [/famil|\b(dein|ihr)e?[mnrs]? (kind|sohn|tochter|mann|frau|partner|eltern|enkel|hund)/i, (s, k) => PERSONAS[k].family],
    [/(dein|ihr)e?[mnrs]? (job|beruf|arbeit)|(was|wo|als was) (arbeitest|arbeiten sie|machst du beruflich)|beruflich/i, (s, k) => PERSONAS[k].work],
    [/wo (wohnst|lebst|wohnen|leben)|(dein|ihr)e?[mnrs]? (zuhause|haus|wohnung|viertel|nachbarschaft)/i, (s, k) =>
      `Ich wohne ${People.districtOf(s, s.people.list[k].home)}. ${PERSONAS[k].home} ${summaryOfMood(s, k)}`],
    [/(was gibt.s|gibt es|was ist) (neues|los)|neuigkeit|was (hast du|haben sie) erlebt/i, (s, k) => {
      const [latest] = ownReports(s, k, 1);
      return latest ? `Zuletzt habe ich berichtet: ${latest}` : 'Noch nicht viel. Ich bin ja gerade erst angekommen.';
    }],
    [/wuensch|was (brauchst|brauchen sie|fehlt)|was (soll|sollte|kann) ich|verbesser|vorschlag|rat\b/i, (s, k) => {
      const mind = People.mindOf(s, k);
      const top = mind.bad[0];
      return `Wenn ich einen Wunsch frei hätte: ${PERSONAS[k].wish}. ${top ? `Am dringendsten ist gerade: ${Report.CONCERNS[top.topic][0]}. ${feelingText(top, 'bad', s.month)}` : 'Im Moment fehlt mir wenig.'}`;
    }],
    [/wie geht|wie laeuft|zufrieden|gefaellt|findest du (die|unsere|deine) stadt|finden sie (die|unsere|ihre) stadt|wie ist (die|unsere) stadt/i, summaryOfMood]
  ];

  function residentReply(s, k, message) {
    const persona = PERSONAS[k];
    const turn = s.people.list[k].chat.length + s.month;
    const said = plain(message);
    for (const [pattern, answer] of RESIDENT_INTENTS) if (pattern.test(said)) return answer(s, k);
    const subjects = SUBJECTS_IN(message);
    if (subjects.length) return aboutSubject(s, k, subjects[0], turn);
    if (/^\W*(hallo|hi|hey|moin|servus|guten (tag|morgen|abend)|gruess)/i.test(said)) {
      return `${persona.greeting} ${summaryOfMood(s, k)}`;
    }
    const you = persona.formal ? 'Fragen Sie mich' : 'Frag mich';
    return `Das habe ich nicht verstanden, ich bin hier nur der einfache Chat. ${you} nach meinem Leben, meiner Familie, meiner Wohnung, meinen Wünschen oder nach Themen wie Verkehr, Umwelt, Steuern, Schule oder Arbeit.`;
  }

  /* ---------- Einfacher Chat mit den Rathäusern ---------- */
  const TIPS = {
    industry: 'Strombezug oder Müllabgabe pflegen, Verträge lange laufen lassen und eine Bahnstrecke bauen.',
    coast: 'einen Öko-Index ab 70, keinen Kohlestrom und Handel mit Ökostrom oder Waren.',
    metro: 'eine Bahnverbindung mit Bahnhof, Wachstum ab 2.000 Menschen und laufende Verträge.',
    resort: 'einen Öko-Index ab 60, wenig Verschmutzung und Verträge für Gäste oder Ökostrom.'
  };

  const partnerOf = (s, id) => s.partners.find((p) => p.id === id);

  function relationText(s, id) {
    const trust = Relations.tieOf(s, id).trust, level = Relations.levelOf(trust);
    const bond = Relations.character(s, id);
    const next = Relations.LEVELS[level + 1];
    return `Wir sind bei: ${Relations.LEVELS[level].name} (Vertrauen ${Math.round(trust)} von 100). ${bond.theme ? `Uns verbindet vor allem: ${bond.name}. ${bond.change}` : 'Eine eigene Prägung hat unsere Zusammenarbeit noch nicht.'}${next ? ` Bis „${next.name}“ fehlen ${Math.ceil(next.from - trust)} Punkte.` : ''}`;
  }

  const MAYOR_INTENTS = [
    [/\b(danke|dankeschoen)\b/i, () => 'Sehr gern.'],
    [/wer (bist du|sind sie)|stell\w* (dich|sich) vor|ueber (dich|sich)|ihr(e)? (leben|geschichte|biogra|werdegang)|dein(e)? (leben|geschichte|werdegang)/i,
      (s, id, mayor) => `Ich bin ${mayor.name}, ${mayor.age + Math.floor(s.month / 12)}, und stehe an der Spitze von ${partnerOf(s, id).name}. ${mayor.bio}`],
    [/anliegen|helfen|hilfe|bitte(n)? an uns|braucht ihr (gerade )?(etwas|was)|brauchen sie (gerade )?(etwas|was)/i, (s, id) => {
      const request = Relations.requestOf(s, id);
      return request ? `Ja: ${request.text} Es geht um ${num(request.cost)} €. Die Antwort geht über die Knöpfe oben, noch ${request.monthsLeft} Monate.`
        : 'Gerade haben wir kein offenes Anliegen. Danke der Nachfrage!';
    }],
    [/vorhaben|projekt|gemeinsam|zusammenarbeit|kooperation|plan/i, (s, id) => Relations.projectsOf(s, id)
      .map((p) => `${p.name}: ${p.done ? 'läuft' : p.unlocked ? `möglich für ${num(p.cost)} €` : `ab Vertrauen ${p.trust}`}`).join('. ') + '. Starten lässt sich das über die Knöpfe oben.'],
    [/vertrag|vertraege|handel|strom|waren|muell|gaeste/i, (s, id) => {
      const offers = Region.OFFERS.filter((o) => o.partner === id).map((o) => {
        const deal = s.stats.deals[o.id];
        return `${o.name} (${Sim.hasDeal(s, o.id) ? (deal && deal.units ? 'läuft' : 'ruht') : 'noch nicht abgeschlossen'})`;
      });
      return `Zwischen uns geht es um: ${list(offers)}. Verträge schließt du unter „Handel“.`;
    }],
    [/beziehung|vertrauen|wie steht|verhaeltnis|freundschaft|stufe/i, (s, id) => relationText(s, id)],
    [/wunsch|wuensch|wichtig|was (wollt ihr|wollen sie|braucht|brauchen)|wie (koennen|kann|werden) (wir|ich)|verbesser|erwart/i,
      (s, id, mayor) => `Uns geht es um ${mayor.wish}. Am schnellsten wächst das Vertrauen durch ${TIPS[id]}`],
    [/passiert|frueher|bisher|verlauf|historie|erinner/i, (s, id) => {
      const rows = Relations.logOf(s, id).slice(-4).map((row) => row.text);
      return rows.length ? `Unsere letzten Kapitel: ${rows.join('. ')}.` : 'Unsere gemeinsame Geschichte fängt gerade erst an.';
    }],
    [/(eure|deine|ihre) stadt|bei (euch|ihnen)|einwohner|wie (laeuft|geht) es/i, (s, id) => {
      const partner = partnerOf(s, id), bond = Relations.character(s, id);
      return `${partner.name} hat rund ${num(Relations.populationOf(s, id))} Menschen. ${partner.text}${bond.change ? ` Neu ist: ${bond.change}` : ''}`;
    }]
  ];

  function mayorReply(s, id, message) {
    const mayor = Relations.mayorOf(s, id);
    const said = plain(message);
    for (const [pattern, answer] of MAYOR_INTENTS) if (pattern.test(said)) return answer(s, id, mayor);
    if (/^\W*(hallo|hi|hey|moin|servus|guten (tag|morgen|abend)|gruess)/i.test(said)) {
      return `${mayor.greeting} ${relationText(s, id)}`;
    }
    return 'Das habe ich nicht verstanden, hier antwortet nur der einfache Chat. Möglich sind Fragen zu unserer Beziehung, zu Verträgen, gemeinsamen Vorhaben, Anliegen, Wünschen, unserer Geschichte und zu meiner Stadt.';
  }

  /* ---------- Gesprächsverlauf ---------- */
  // `who` ist die Nummer einer Person oder die Kennung einer Nachbarstadt
  const chatOf = (s, who) => (typeof who === 'number' ? s.people.list[who].chat : s.people.mayors[Relations.CITIES.indexOf(who)]);

  function remember(s, who, from, text) {
    const chat = chatOf(s, who);
    chat.push([from === 'you' ? 0 : 1, s.month, text.slice(0, LIMITS.chatText)]);
    while (chat.length > LIMITS.chat) chat.shift();
  }

  const history = (s, who) => chatOf(s, who).map(([from, month, text]) => ({ from: from ? 'them' : 'you', month, text }));

  // Antwort des einfachen Chats. Anweisungen an Menschen werden dabei sofort umgesetzt
  function localReply(s, who, message, applied) {
    if (typeof who !== 'number') return mayorReply(s, who, message);
    if (applied.length) return `${PERSONAS[who].formal ? 'Sehr wohl.' : 'Alles klar!'} ${applied.join(' ')}`;
    return residentReply(s, who, message);
  }

  /* ---------- Was die KI wissen muss ---------- */
  function cityFacts(s) {
    const st = s.stats;
    const subsidies = Sim.SUBSIDIES.map((x, k) => (s.subsidies[k] ? `${x.name} (${Sim.SUBSIDY_LEVELS[s.subsidies[k]]})` : '')).filter(Boolean);
    const programs = Sim.POLICIES.filter((p) => Sim.hasPolicy(s, p.id)).map((p) => p.name);
    return [
      `Spielmonat ${s.month + 1}. Stadtstufe: ${Sim.RANK_NAMES[Sim.rank(s) - 1]}. ${num(st.pop)} Einwohner, Zufriedenheit ${st.happiness} von 100.`,
      `Kasse ${num(s.money)} €, Saldo im Monat ${num(s.budget.income - s.budget.upkeep)} €.`,
      `Steuern in Prozent: Wohnen ${s.tax}, Gewerbe ${s.taxCom}, Industrie ${s.taxInd}.`,
      `Förderungen: ${subsidies.length ? list(subsidies) : 'keine'}. Umweltprogramme: ${programs.length ? list(programs) : 'keine'}.`,
      `Öko-Index ${st.eco.score} von 100, sauberer Strom ${Math.round(st.renewable * 100)} %, Wege ohne Auto ${Math.round((st.avgTransit || 0) * 100)} %.`
    ].join('\n');
  }

  function context(s, who) {
    if (typeof who === 'number') {
      const persona = PERSONAS[who], person = s.people.list[who];
      const mind = People.mindOf(s, who);
      const told = persona.life.slice(0, person.told).map(([, text]) => text);
      const feelings = [...mind.bad.slice(0, 3).map((f) => `Ärger: ${Report.CONCERNS[f.topic][0]}`),
        ...mind.good.slice(0, 3).map((f) => `Freude: ${Report.PRAISE[f.topic][0]}`)];
      return {
        role: 'resident',
        name: persona.name,
        profile: [`${persona.name}, ${People.ageOf(s, who)} Jahre, ${persona.job}.`, persona.bio, persona.family, persona.work,
          `Wünscht sich: ${persona.wish}.`, `Art zu sprechen: ${persona.style}.`,
          told.length ? `Seit dem Einzug erlebt: ${told.join(' ')}` : '',
          person.prefs.nick ? `Nennt die Bürgermeisterin oder den Bürgermeister „${person.prefs.nick}“.` : '',
          person.prefs.brief ? 'Fasst sich kurz.' : ''].filter(Boolean).join('\n'),
        situation: [cityFacts(s), `Wohnt ${People.districtOf(s, person.home)}. Persönliche Zufriedenheit ${People.happinessOf(s, who)} von 100.`,
          feelings.join('; '), ...ownReports(s, who, 4).map((text) => `Früherer Bericht: ${text}`)].join('\n'),
        instructions: person.prefs.notes.slice()
      };
    }
    const mayor = Relations.mayorOf(s, who), partner = partnerOf(s, who);
    const request = Relations.requestOf(s, who);
    return {
      role: 'mayor',
      name: mayor.name,
      profile: [`${mayor.name}, ${mayor.age + Math.floor(s.month / 12)} Jahre, an der Spitze von ${partner.name} (${partner.kind}).`, mayor.bio,
        `Wichtig ist: ${mayor.wish}.`, `Art zu sprechen: ${mayor.style}; ${mayor.quirk}; spricht das Gegenüber mit „${mayor.you}“ an.`].join('\n'),
      situation: [`${partner.name}: rund ${num(Relations.populationOf(s, who))} Einwohner. ${partner.text}`, relationText(s, who),
        `Vorhaben: ${Relations.projectsOf(s, who).map((p) => `${p.name} (${p.done ? 'läuft' : p.unlocked ? 'möglich' : `ab Vertrauen ${p.trust}`})`).join(', ')}.`,
        `Verträge: ${Region.OFFERS.filter((o) => o.partner === who).map((o) => `${o.name} (${Sim.hasDeal(s, o.id) ? 'abgeschlossen' : 'offen'})`).join(', ')}.`,
        request ? `Offenes Anliegen: ${request.text} (${num(request.cost)} €)` : 'Kein offenes Anliegen.',
        `Was das Vertrauen stärkt: ${TIPS[who]}`, ...Relations.logOf(s, who).slice(-5).map((row) => `Bisher: ${row.text}`),
        `Die Stadt des Gegenübers:\n${cityFacts(s)}`].join('\n'),
      instructions: []
    };
  }

  root.Talk = { instruct, addNote, instructionsOf, localReply, remember, history, context, relationText, TIPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Talk;
})(typeof globalThis !== 'undefined' ? globalThis : this);
