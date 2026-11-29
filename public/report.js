/* Stadtbaumeister – Statistiken je Gebäude, Handelsübersicht und Stimmen aus der Stadt (ohne Grafik) */
(function (root) {
  'use strict';

  const Sim = root.Sim || require('./sim.js');
  const Region = Sim.Region;
  const { T, BUILDINGS, RES_POP } = Sim;

  const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const num = (v) => Math.round(v).toLocaleString('de-DE');
  const euro = (v) => `${num(v)} €`;
  const cents = (v) => `${v.toLocaleString('de-DE', { minimumFractionDigits: v < 0.1 ? 3 : 2, maximumFractionDigits: 3 })} €`;
  const percent = (v) => `${Math.round(v * 100)} %`;
  const dateOf = (month) => `${MONTHS[month % 12]} ${1900 + Math.floor(month / 12)}`;
  const fields = (v) => `${v} ${v === 1 ? 'Feld' : 'Felder'}`;
  const sideName = (id) => Region.SIDES.find((s) => s.id === id).name;
  const partnerOn = (s, side) => s.partners.find((p) => p.side === side);

  const METRICS = {
    load: { label: 'Auslastung', unit: '%' },
    riders: { label: 'Fahrgäste am Tag', unit: '' },
    passengers: { label: 'Passagiere am Tag', unit: '' },
    cargo: { label: 'Container im Monat', unit: '' },
    usage: { label: 'Auslastung', unit: '%' },
    tickets: { label: 'Einnahmen im Monat', unit: '€' },
    covered: { label: 'Einwohner in Reichweite', unit: '' },
    served: { label: 'Menschen im Einzugsgebiet', unit: '' },
    guests: { label: 'Gäste im Monat', unit: '' },
    overnight: { label: 'Übernachtungsgäste', unit: '' },
    revenue: { label: 'Einnahmen im Monat', unit: '€' }
  };
  const format = (value, unit) => (unit === '%' ? `${num(value)} %` : unit === '€' ? euro(value) : num(value));

  /* ---------- Großanlagen ---------- */
  // Wie heißt die Einheit, was bringt sie, was wäre der nächste Schritt?
  function complexOf(s, a) {
    const levels = Sim.COMPLEXES[s.type[a]];
    if (!levels) return null;
    const group = s.groups.get(s.unit[a]);
    const next = levels[group.tier];
    return {
      name: group.name, members: group.members.length, tier: group.tier,
      bonus: group.tier ? levels[group.tier - 1][2] : '',
      about: group.tier ? levels[group.tier - 1][3] : '',
      next: next ? { count: next[0], name: next[1], bonus: next[2], missing: next[0] - group.members.length } : null
    };
  }

  /* ---------- Ein Gebäude ---------- */
  // Wohin kommt man von diesem Bahnhof aus?
  function railLinks(s, a) {
    const info = s.links.rail.get(s.unit[a]);
    return {
      stations: info ? info.others.size : 0,
      cities: info ? [...info.sides].map((side) => `${partnerOn(s, side).name} (${sideName(side)})`) : []
    };
  }

  function transferText(s, a) {
    const found = Sim.transfersNear(s, Sim.footprint(s, a));
    const parts = [];
    if (found.subway >= 0) parts.push(`U-Bahn (${fields(found.subway)})`);
    if (found.bus >= 0) parts.push(`Bus (${fields(found.bus)})`);
    return parts.join(', ') || 'kein Nahverkehr in 3 Feldern';
  }

  // Anwohner, die den Lärm eines Gebäudes abbekommen
  function noisy(s, a) {
    const b = Sim.defOf(s, a);
    return b.noise ? Sim.peopleNear(s, a, b.noise[1]) : 0;
  }

  // Messe, Kongresse, Hotels und Technik: Gäste, Betten, Einnahmen
  function businessRows(s, a, add) {
    const type = s.type[a], def = Sim.defOf(s, a), city = s.stats.business, active = s.active[a] === 1;
    const beds = () => add('Hotelbetten in der Stadt',
      `${num(city.beds)} von ${num(city.need)} gefragten`);
    if (type === T.FAIRGROUND) {
      add('Aktuelle Messe', active ? city.fair : '–');
      add('Gäste im Monat', num(s.guests[a]));
      add('Anreise', [city.rail && 'Fernbahn', city.air && 'Internationaler Flughafen'].filter(Boolean).join(' und ') ||
        'nur über die Straße');
      beds();
    }
    if (type === T.CONGRESS) {
      add('Gäste im Monat', num(s.guests[a]));
      add('Vertrauen der Rathäuser', city.trust ? `wächst ${percent(city.trust)} schneller` : '–');
      beds();
    }
    if (type === T.HOTEL) {
      add('Betten', num(def.beds));
      add('Belegt', `${num(s.guests[a])} (${percent(s.guests[a] / def.beds)})`);
    }
    if (type === T.TECHPARK) add('Industrie stößt weniger aus', active ? percent(1 - def.cleanTech + 1e-9) : '–');
    if (type === T.DATACENTER) {
      add('Abwärme heizt', `${num(s.warmed[a])} von höchstens ${num(def.heat)} Menschen`);
    }
  }

  // Wie weit ist das Quartier rund um ein Zukunftszentrum?
  function quarterRows(s, a, add) {
    const def = Sim.defOf(s, a), n = s.size, half = (Sim.sizeOf(s.type[a]) - 1) / 2;
    const cx = (a % n) + half, cy = Math.floor(a / n) + half, reach = def.future + half;
    let zones = 0, top = 0;
    for (let i = 0; i < s.type.length; i++) {
      if (!Sim.isZone(s.type[i]) || !s.level[i] || Math.hypot((i % n) - cx, Math.floor(i / n) - cy) > reach) continue;
      zones++;
      if (s.level[i] >= Sim.FUTURE_LEVEL) top++;
    }
    add('Reichweite', `${def.future} Felder`);
    add('Gebäude auf Stufe 6', `${num(top)} von ${num(zones)} im Umkreis`);
    // Abgerundet: 79,6 % dürfen nicht wie die nötigen 80 % aussehen
    add('Ökostrom', `${Math.floor(s.stats.renewable * 100 + 1e-6)} % (nötig: ${percent(Sim.FUTURE_RENEWABLE)})`);
  }

  function objectStats(s, a) {
    const type = s.type[a], b = Sim.defOf(s, a), active = s.active[a] === 1, st = s.stats;
    const rows = [];
    const add = (label, value) => rows.push([label, value]);
    const entry = s.log.get(a);
    if (entry && entry.built >= 0) add('Gebaut', dateOf(entry.built));
    if (Sim.STAGES[type]) add('Ausbaustufe', `${s.stage[a] + 1} von ${Sim.STAGES[type].length}`);
    if (b.future) quarterRows(s, a, add);
    const upkeep = Sim.upkeepOf(s, a);
    add('Unterhalt', `${upkeep.toLocaleString('de-DE', { maximumFractionDigits: 1 })} € im Monat`);
    const kind = Sim.metricKind(type);

    if (b.power) {
      const power = b.power * Sim.bonus(s, a, 'power', 1), used = power * s.load[a];
      add('Leistung', num(power));
      add('Davon genutzt', `${num(used)} (${percent(s.load[a])})`);
      add('Kosten je genutzter Einheit', used >= 1 ? cents(upkeep / used) : 'ungenutzt');
      add('CO₂ im Monat', `${num(used * b.co2 * 0.5)} t`);
    }
    if (b.storage) add('Speichert bis zu', `${num(b.storage)} Einheiten`);
    if (type === T.STATION) {
      const links = railLinks(s, a);
      add('Fahrgäste am Tag', num(s.railRiders[a]));
      add('Verbundene Bahnhöfe', links.stations);
      add('Fernziele', links.cities.join(', ') || 'keine – Gleis bis zum Kartenrand legen');
      add('Umsteigen', transferText(s, a));
    }
    if (type === T.SUBSTATION) {
      if (active) {
        add('Linie', `U${s.line[a]}`);
        add('Fahrgäste am Tag', num(s.riders[a]));
      }
      add('Menschen im Einzugsgebiet', num(Sim.peopleNear(s, a, b.transit[1], true)));
    }
    if (type === T.AIRPORT) {
      add('Passagiere am Tag', num(s.flow[a]));
      add('Starts am Tag', num(s.flow[a] / 110));
      add('Fernflüge', s.tier[a] ? 'ja, in alle Welt' : 'nein, nur Regionalverkehr');
      add('Anwohner im Lärm', num(noisy(s, a)));
    }
    if (type === T.HARBOR) {
      add('Container im Monat', num(s.flow[a]));
      add('Wasserweg nach Übersee', s.links.sea.has(s.unit[a]) ? 'ja' : 'nein – Gewässer ohne Ausfahrt');
      add('Anwohner im Lärm', num(noisy(s, a)));
    }
    if (b.sewage) add('Klärt Abwasser für', `${num(b.sewage)} Menschen`);
    if (b.recycle) add('Verwertet Müll für', `${num(b.recycle)} Menschen`);
    if (b.burn) add('Verbrennt Müll für', `${num(b.burn)} Menschen`);
    if (kind === 'usage') add('Auslastung', `${num(Sim.metricValue(s, a))} %`);
    if (b.cover) {
      const covered = Sim.metricValue(s, a);
      add('Einwohner in Reichweite', st.pop ? `${num(covered)} (${percent(covered / st.pop)})` : '0');
      add('Reichweite', fields(b.radius + Sim.bonus(s, a, 'radius', 0)));
    }
    if (kind === 'served' && type !== T.SUBSTATION) add('Menschen im Einzugsgebiet', num(Sim.metricValue(s, a)));
    if (b.leisure) add('Freizeit für Einwohner', num(active ? Sim.peopleNear(s, a, b.leisure[1]) : 0));
    if (b.tickets) {
      const tickets = Sim.ticketsOf(s, a);
      add('Einnahmen im Monat', euro(tickets));
      add('Überschuss', `${tickets >= upkeep ? '+' : ''}${euro(tickets - upkeep)}`);
    }
    if (b.cat === 'business') {
      businessRows(s, a, add);
      add('Einnahmen im Monat', euro(s.earned[a]));
      add('Überschuss', `${s.earned[a] >= upkeep ? '+' : ''}${euro(s.earned[a] - upkeep)}`);
    }
    if (b.absorb) add('Bindet CO₂', `${b.absorb} t im Monat`);
    if (b.use) add('Stromverbrauch', b.use);

    const metric = METRICS[kind];
    const complex = complexOf(s, a);
    // In einer Anlage hat jedes Haus seine Aufgabe
    if (complex && complex.tier) rows.unshift(['Rolle', s.groups.get(s.unit[a]).lead === a ? 'Haupthaus' : 'Flügel']);
    return {
      title: complex && complex.name ? complex.name : Sim.nameOf(s, a), rows, complex,
      series: metric && entry && entry.values.length
        ? { label: metric.label, unit: metric.unit, values: entry.values.slice(), text: format(entry.values[entry.values.length - 1], metric.unit) }
        : null
    };
  }

  // Alle Gebäude mit Kennzahl, nach Art zusammengefasst
  function cityObjects(s) {
    const groups = new Map();
    for (let a = 0; a < s.type.length; a++) {
      const type = s.type[a], kind = Sim.metricKind(type);
      if (!kind || s.part[a]) continue;
      if (!groups.has(type)) groups.set(type, { type, name: BUILDINGS[type].name, metric: METRICS[kind], items: [], upkeep: 0 });
      const group = groups.get(type);
      const value = Sim.metricValue(s, a);
      const complex = complexOf(s, a);
      group.items.push({
        a, value, text: format(value, METRICS[kind].unit),
        unit: (complex && complex.name) || (s.stage[a] ? Sim.nameOf(s, a) : undefined)
      });
      group.upkeep += Sim.upkeepOf(s, a);
    }
    const order = Sim.CATEGORIES.map((c) => c.id);
    const list = [...groups.values()];
    for (const group of list) {
      group.items.sort((x, y) => y.value - x.value);
      const sum = group.items.reduce((total, item) => total + item.value, 0);
      const average = group.metric.unit === '%';
      group.summary = `${average ? 'im Schnitt ' : 'zusammen '}${format(average ? sum / group.items.length : sum, group.metric.unit)}`;
    }
    return list.sort((x, y) => order.indexOf(BUILDINGS[x.type].cat) - order.indexOf(BUILDINGS[y.type].cat) || x.type - y.type);
  }

  /* ---------- Handel ---------- */
  const UNITS = {
    powerIn: 'Einheiten Strom', powerOut: 'Einheiten Strom', wasteOut: 'Menschen entsorgt', wasteIn: 'Menschen versorgt',
    goods: 'Warenladungen', hightech: 'Hightech-Ladungen', visitors: 'Gäste'
  };

  function effectText(s, offer) {
    const price = cents(Sim.priceOf(s, offer));
    switch (offer.kind) {
      case 'powerIn': return `Liefert Strom, wenn deiner nicht reicht: ${price} je genutzter Einheit, ${offer.co2 ? 'mit viel CO₂' : 'ohne CO₂'}.`;
      case 'powerOut': return `Kauft deinen übrigen Ökostrom: ${price} je Einheit.`;
      case 'wasteOut': return `Nimmt Müll ab, den deine Anlagen nicht schaffen: ${price} je Person. Zählt nicht als Recycling.`;
      case 'wasteIn': return `Deine freien Recyclinganlagen verdienen ${price} je Person.`;
      case 'goods': return `${price} je Arbeitsplatz in der Industrie. Die Industrie wächst stärker.`;
      case 'hightech': return `Waren der Industrie ab Stufe 5: ${price} je Arbeitsplatz. Die Industrie wächst stärker.`;
      default: return `Gäste besuchen deine Sehenswürdigkeiten: ${price} je Gast. Das Gewerbe wächst stärker. Ein guter Öko-Index lockt mehr an.`;
    }
  }

  const RESTING = {
    powerIn: 'Wird gerade nicht gebraucht.',
    powerOut: 'Gerade bleibt in dem Stromnetz an dieser Verbindung kein Ökostrom übrig.',
    wasteOut: 'Gerade fällt kein überschüssiger Müll an.',
    wasteIn: 'Keine freie Recyclingleistung.',
    goods: 'Keine Waren übrig: Baue mehr Industrie.',
    hightech: 'Noch keine Industrie ab Stufe 5.',
    visitors: 'Noch keine Sehenswürdigkeiten, etwa Zoo, Museum, Theater oder Stadtpark.'
  };

  // Was verbindet die Stadt mit einer Himmelsrichtung, und was fehlt?
  function sideStatus(s, partner) {
    const link = s.links.sides[partner.side];
    const list = [];
    const add = (ok, text) => list.push({ ok, text });
    if (link.road >= 0) add(true, 'Fernstraße angeschlossen');
    else if (link.roadStub) add(false, 'Straße am Rand, aber noch nicht mit der Stadt verbunden (mindestens 4 Gebäude daran)');
    else add(false, `Keine Straße zum ${Region.SIDES.find((x) => x.id === partner.side).where}`);
    if (link.rail >= 0) {
      const running = [...link.units].some((u) => s.groups.get(u).members.some((a) => s.active[a]));
      add(running, running ? 'Bahnstrecke mit Bahnhof angeschlossen' : 'Bahnhof an der Strecke, aber ohne Strom');
    } else if (link.railStub) add(false, 'Gleis am Rand, aber kein Bahnhof an dieser Strecke');
    else add(false, 'Kein Gleis dorthin (die Bahn bringt mehr als doppelt so viel)');
    return list;
  }

  function seaStatus(s) {
    const harbors = [...s.groups].filter(([, g]) => g.type === T.HARBOR);
    if (!harbors.length) return [{ ok: false, text: 'Baue einen Hafen an einem Gewässer, das bis zum Kartenrand reicht' }];
    if (!harbors.some(([u]) => s.links.sea.has(u))) return [{ ok: false, text: 'Dein Hafen liegt an einem Gewässer ohne Ausfahrt' }];
    const ok = Sim.linkStrength(s, 'sea') > 0;
    return [{ ok, text: ok ? 'Hafen mit Wasserweg nach Übersee' : 'Der Hafen hat keinen Strom' }];
  }

  function airStatus(s) {
    const airports = [...s.groups.values()].filter((g) => g.type === T.AIRPORT);
    if (!airports.some((g) => g.tier > 0)) {
      return [{ ok: false, text: airports.length
        ? 'Ein Regionalflughafen genügt nicht: Baue einen zweiten direkt daneben'
        : 'Baue zwei Flughäfen direkt nebeneinander (Internationaler Flughafen)' }];
    }
    const ok = Sim.linkStrength(s, 'air') > 0;
    return [{ ok, text: ok ? 'Internationaler Flughafen in Betrieb' : 'Der Flughafen hat keinen Strom' }];
  }

  function tradeOverview(s) {
    const partners = [...s.partners, Region.SEA, Region.AIR];
    return partners.map((partner) => {
      const strength = Sim.linkStrength(s, partner.id);
      return {
        id: partner.id, name: partner.name, kind: partner.kind, text: partner.text, side: partner.side || '',
        direction: partner.side ? sideName(partner.side) : '',
        strength,
        status: partner.side ? sideStatus(s, partner) : partner.id === 'sea' ? seaStatus(s) : airStatus(s),
        offers: Region.OFFERS.filter((o) => o.partner === partner.id).map((offer) => {
          const on = Sim.hasDeal(s, offer.id), deal = s.stats.deals[offer.id];
          // Strom braucht nur die Leitung, alles andere einen laufenden Anschluss
          const usable = Sim.linkStrength(s, partner.id, offer.kind !== 'powerIn' && offer.kind !== 'powerOut');
          let status = '';
          if (on && !Sim.mayTrade(s)) status = 'Ruht: Verträge gibt es ab der Stufe „Dorf“.';
          else if (on && !usable) status = 'Ruht: keine Verbindung.';
          else if (on && deal && deal.units > 0) {
            status = `${num(deal.units)} ${UNITS[offer.kind]} · ${deal.money >= 0 ? '+' : '−'}${euro(Math.abs(deal.money))} im Monat`;
          } else if (on && offer.kind === 'goods' && s.stats.indJobs > 0 && s.stats.exported >= s.stats.indJobs - 1) {
            status = 'Alle Waren gehen schon an Abnehmer, die mehr zahlen.';
          } else if (on) status = RESTING[offer.kind];
          return {
            id: offer.id, name: offer.name, effect: effectText(s, offer), on, status,
            volume: Math.round(offer.volume * usable),
            money: on && deal ? deal.money : 0,
            // Abschalten geht immer, einschalten erst mit Verbindung
            available: on || (Sim.mayTrade(s) && usable > 0)
          };
        })
      };
    });
  }

  /* ---------- Stimmen aus der Stadt ---------- */
  const NAMES = ['Amal', 'Aylin', 'Bernd', 'Chiara', 'Deniz', 'Elif', 'Farid', 'Gerda', 'Hannes', 'Ivana', 'Jonas',
    'Katrin', 'Layla', 'Luca', 'Mehmet', 'Mia', 'Nadia', 'Ole', 'Omar', 'Petra', 'Quirin', 'Rosa', 'Samir', 'Theresa',
    'Ulf', 'Vera', 'Walid', 'Yusuf', 'Zofia', 'Karl'];

  // Je Thema ein kurzer Titel und mehrere Sätze
  const CONCERNS = {
    power: ['Strom fehlt', ['Bei uns ist es dunkel. Ohne Strom geht gar nichts.', 'Der Kühlschrank ist schon wieder aus. Wann kommt Strom?']],
    road: ['Keine Straße', ['Wir kommen kaum aus dem Haus, hier fehlt eine Straße.', 'Nicht einmal die Post findet zu uns. Eine Straße wäre schön.']],
    pollution: ['Dreck in der Luft', ['Die Luft hier riecht nach Fabrik. Fenster auf geht gar nicht.', 'Auf dem Balkon liegt jeden Morgen eine graue Schicht.', 'Mein Kind hustet ständig. Bitte mehr Grün und weniger Qualm!']],
    crime: ['Kriminalität', ['Abends gehe ich hier nicht mehr gern raus.', 'Schon wieder ein Fahrrad weg. Wo bleibt die Polizei?']],
    jam: ['Stau', ['Morgens stehe ich länger im Stau, als die Fahrt dauern sollte.', 'Vor der Tür staut es sich den ganzen Tag. Gibt es keine Bahn?']],
    school: ['Schule fehlt', ['Bis zur nächsten Schule ist es viel zu weit.', 'Wir brauchen hier eine Schule, sonst ziehen wir um.']],
    hospital: ['Arzt zu weit weg', ['Wenn etwas passiert, ist das Krankenhaus viel zu weit weg.', 'Für jede Untersuchung quer durch die Stadt – ein Krankenhaus in der Nähe fehlt.']],
    leisure: ['Langeweile', ['Hier ist nichts los. Nicht mal ein Park zum Spazieren.', 'Am Wochenende weiß ich nie, wohin. Ein Kino oder Sportplatz wäre toll.']],
    transit: ['Nahverkehr fehlt', ['Ohne Auto kommt man hier nicht weg.', 'Eine Haltestelle in der Nähe würde mir das Auto ersparen.']],
    tax: ['Hohe Steuern', ['Die Steuern fressen alles auf.', 'Wofür zahlen wir so viel? Runter mit den Steuern!']],
    waste: ['Müll', ['Die Müllsäcke stapeln sich vor der Tür.', 'Es stinkt nach Abfall. Wann kommt ein Recyclinghof?']],
    water: ['Schmutziges Wasser', ['Im Fluss möchte ich nicht einmal die Füße nass machen.', 'Das Abwasser landet im See. Wir brauchen eine Kläranlage.']],
    airport: ['Fluglärm', ['Alle paar Minuten dröhnt ein Flugzeug übers Dach.', 'Der Flughafen ist praktisch, aber der Lärm raubt mir den Schlaf.']],
    jobs: ['Arbeit fehlt', ['Ich suche seit Monaten Arbeit. Wo sollen die Stellen herkommen?', 'Viele hier pendeln weg, weil es zu wenig Arbeitsplätze gibt.']]
  };
  const PRAISE = {
    clean: ['Saubere Luft', ['Hier kann man tief durchatmen. Genau so soll eine Stadt sein.', 'Seit alles sauberer ist, sitzen wir abends wieder draußen.']],
    green: ['Ökostrom', ['Unser Strom kommt aus Wind und Sonne. Darauf bin ich stolz.', 'Keine Kohle mehr – das merkt man.']],
    school: ['Schule nah', ['Die Schule ist gleich um die Ecke, das ist Gold wert.']],
    leisure: ['Viel zu erleben', ['Park, Kultur, Sport: Hier wird es nie langweilig.', 'Nach Feierabend habe ich die Wahl. Herrlich!']],
    subway: ['U-Bahn', ['Mit der U{line} bin ich in Minuten überall. Das Auto habe ich verkauft.', 'Die U{line} fährt fast vor die Haustür.']],
    rail: ['Bahnanschluss', ['Vom {station} komme ich direkt nach {city}.', 'Dank der Bahn besuche ich oft Freunde in {city}.']],
    transit: ['Guter Nahverkehr', ['Bus, Rad, Bahn – ich komme gut ohne Auto zurecht.']],
    value: ['Schöne Wohnlage', ['Ich wohne richtig gern hier. Die Gegend ist wunderschön.', 'Bessere Nachbarschaft kann ich mir nicht vorstellen.']],
    safe: ['Sicher', ['Hier fühle ich mich auch nachts sicher.']],
    tax: ['Faire Steuern', ['Die Steuern sind niedrig, da bleibt etwas übrig.']],
    visitors: ['Gäste in der Stadt', ['So viele Gäste! Unser Café läuft prima.']],
    calm: ['Zufrieden', ['Alles in allem lebt es sich hier gut.', 'Ich kann nicht klagen.']]
  };

  // Was bewegt die Menschen in diesem Haus? Je Thema eine Stärke
  function homeTopics(s, i, around) {
    const st = s.stats, level = s.level[i], n = s.size;
    const bad = [], good = [];
    const worry = (topic, weight, extra) => bad.push({ topic, weight, extra });
    const joy = (topic, weight, extra) => good.push({ topic, weight, extra });
    if (!s.powered[i]) worry('power', 3);
    if (!s.access[i]) worry('road', 3);
    if (s.pollution[i] > 0.12) worry('pollution', s.pollution[i] * 5);
    if (s.crime[i] > 0.12) worry('crime', s.crime[i] * 4);
    if (s.congestion[i] > 0.15) worry('jam', Math.min(2, s.congestion[i] * 2));
    if (!s.school[i] && level >= 2 && st.pop > 300) worry('school', 0.8);
    if (!s.hospital[i] && level >= 3 && st.pop > 2000) worry('hospital', 0.6);
    if (s.leisure[i] < 0.25 && Sim.rank(s) >= 3) worry('leisure', 0.7);
    if (s.transit[i] < 0.05 && st.pop > 2000) worry('transit', 0.5);
    if (s.tax > 10) worry('tax', (s.tax - 10) * 0.4);
    if (st.wasteProblem > 0.15) worry('waste', st.wasteProblem * 2);
    if (st.waterProblem > 0.15) worry('water', st.waterProblem * 1.8);
    if (around.airports.some((a) => Math.hypot((a % n) - (i % n), ((a / n) | 0) - ((i / n) | 0)) <= 13)) worry('airport', 1);
    if (st.pop > 200 && st.pop * 0.5 > (st.comJobs + st.indJobs) * 1.25) worry('jobs', 0.6);

    if (s.pollution[i] < 0.03 && st.pop >= 100 && st.eco.score >= 70) joy('clean', 1);
    if (st.pop >= 500 && st.renewable >= 0.95) joy('green', 0.6);
    if (s.school[i]) joy('school', 0.5);
    if (s.leisure[i] >= 0.55) joy('leisure', s.leisure[i]);
    const subway = around.subway.find((a) => Math.hypot((a % n) - (i % n), ((a / n) | 0) - ((i / n) | 0)) <= 5);
    if (subway !== undefined) joy('subway', 0.9, { line: s.line[subway] });
    const station = around.stations.find((x) => Math.hypot((x.a % n) - (i % n), ((x.a / n) | 0) - ((i / n) | 0)) <= 9);
    if (station) joy('rail', 0.7, { station: station.name, city: station.city });
    if (s.transit[i] >= 0.35) joy('transit', 0.5);
    if (s.value[i] >= 0.65) joy('value', s.value[i]);
    if (s.police[i] && s.crime[i] < 0.05 && st.pop > 500) joy('safe', 0.4);
    if (s.tax < 8) joy('tax', 0.5);
    if (st.visitors && st.visitors.land + st.visitors.sea + st.visitors.air > 500 && level >= 2) joy('visitors', 0.3);
    if (!bad.length) joy('calm', 0.2);
    bad.sort((a, b) => b.weight - a.weight);
    good.sort((a, b) => b.weight - a.weight);
    return { bad, good };
  }

  // Einmal je Abfrage: wo sind Flughäfen und Haltestellen?
  function surroundings(s) {
    const around = { airports: [], subway: [], stations: [] };
    for (let a = 0; a < s.type.length; a++) {
      if (s.part[a] || !s.active[a]) continue;
      if (s.type[a] === T.AIRPORT) around.airports.push(a);
      else if (s.type[a] === T.SUBSTATION) around.subway.push(a);
      else if (s.type[a] === T.STATION) {
        const info = s.links.rail.get(s.unit[a]);
        if (info && info.sides.size) {
          around.stations.push({ a, name: s.groups.get(s.unit[a]).name || 'Bahnhof', city: partnerOn(s, [...info.sides][0]).name });
        }
      }
    }
    return around;
  }

  // Stimmen wechseln alle drei Monate, ohne den Zufall des Spiels zu berühren
  const season = (s) => Math.floor(s.month / 3);

  // Ein Satz zu einem Anliegen oder Lob; `choice` wählt eine der Formulierungen
  function sentence(found, mood, choice) {
    const lines = (mood === 'bad' ? CONCERNS : PRAISE)[found.topic][1];
    return Object.entries(found.extra || {}).reduce((text, [key, value]) => text.replace(`{${key}}`, value),
      lines[choice % lines.length]);
  }

  function speak(s, i, found, mood, turn = 0) {
    const who = Region.mix(s.seed, Sim.placeOf(s, i)); // auch nach einem Landkauf dieselbe Person
    return {
      name: NAMES[who % NAMES.length], age: 19 + (Region.mix(who, 7) % 66),
      text: sentence(found, mood, Region.mix(who, season(s)) + turn),
      title: (mood === 'bad' ? CONCERNS : PRAISE)[found.topic][0], mood, topic: found.topic,
      x: i % s.size, y: (i / s.size) | 0
    };
  }

  // Was bewegt die Menschen in diesem Haus gerade? Ärger und Freude, jeweils nach Stärke
  const homeFeelings = (s, i) => homeTopics(s, i, surroundings(s));

  // Was sagt jemand aus genau diesem Haus?
  function homeVoice(s, i) {
    if (s.type[i] !== T.RES || !s.level[i]) return null;
    const { bad, good } = homeTopics(s, i, surroundings(s));
    // Wer unzufrieden ist, sagt das; sonst gibt es Lob
    if (bad.length && (bad[0].weight >= 0.6 || !good.length)) return speak(s, i, bad[0], 'bad');
    return good.length ? speak(s, i, good[0], 'good') : speak(s, i, bad[0], 'bad');
  }

  /*
   * Stimmen aus der ganzen Stadt: die häufigsten Sorgen und die häufigste Freude zuerst.
   * Wie viele davon froh klingen, richtet sich nach der Zufriedenheit.
   */
  function voices(s, count = 6) {
    const homes = [];
    for (let i = 0; i < s.type.length; i++) if (s.type[i] === T.RES && s.level[i]) homes.push(i);
    if (!homes.length) return { voices: [], concerns: [], praise: [] };
    const around = surroundings(s);
    const shuffle = Region.mix(s.seed, season(s));
    const lot = (i) => Region.mix(shuffle, Sim.placeOf(s, i));
    homes.sort((a, b) => lot(a) - lot(b));

    const tally = { bad: new Map(), good: new Map() };
    let people = 0;
    for (const i of homes) {
      const topics = homeTopics(s, i, around);
      people += RES_POP[s.level[i]];
      for (const mood of ['bad', 'good']) {
        for (const found of topics[mood]) {
          if (!tally[mood].has(found.topic)) tally[mood].set(found.topic, { topic: found.topic, weight: 0, people: 0, homes: [] });
          const sum = tally[mood].get(found.topic);
          sum.weight += found.weight * RES_POP[s.level[i]];
          sum.people += RES_POP[s.level[i]];
          if (sum.homes.length < 8) sum.homes.push({ i, found });
        }
      }
    }
    const ranked = (mood) => [...tally[mood].values()].sort((a, b) => b.weight - a.weight);
    const bad = ranked('bad'), good = ranked('good');
    const share = (list, table) => list.slice(0, 3).map((sum) => ({ topic: sum.topic, title: table[sum.topic][0], share: sum.people / people }));

    const happy = Math.max(0, Math.min(1, (s.stats.happiness - 30) / 55));
    let wantGood = Math.round(count * happy);
    if (!bad.length) wantGood = count;
    const used = new Set(), out = [];
    // Reihum je Thema eine Stimme, aus immer anderen Häusern
    const take = (list, mood, amount) => {
      let left = amount;
      for (let round = 0; round < 4 && left > 0; round++) {
        for (const sum of list) {
          if (left <= 0) break;
          const home = sum.homes.find((h) => !used.has(h.i));
          if (!home) continue;
          used.add(home.i);
          out.push(speak(s, home.i, home.found, mood, round));
          left--;
        }
      }
    };
    take(bad, 'bad', count - wantGood);
    take(good, 'good', count - out.length);
    take(bad, 'bad', count - out.length);
    return { voices: out, concerns: share(bad, CONCERNS), praise: share(good, PRAISE) };
  }

  const Report = {
    METRICS, format, complexOf, objectStats, cityObjects, tradeOverview, voices, homeVoice, railLinks,
    CONCERNS, PRAISE, sentence, homeFeelings
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Report;
  else root.Report = Report;
})(typeof globalThis !== 'undefined' ? globalThis : this);
