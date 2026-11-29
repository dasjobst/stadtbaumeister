/* Stadtbaumeister – die Fenster „Steuern & Förderung“ und „Gespräche“ */
(function (root) {
  'use strict';
  const { Sim, Talk, People, Personas } = root;
  const { Relations } = Sim;
  const { PERSONAS } = Personas;
  const $ = (id) => document.getElementById(id);

  const CODE_KEY = 'stadtbaumeister.chatcode';
  const COLORS = ['#a85d8f', '#d07a2a', '#2f8f83', '#4a78c2', '#8a6a3d', '#c9503f', '#2d6f9e', '#7b62b8', '#3f8b4c', '#b8982a'];
  const AI_ERRORS = {
    off: 'Die KI ist auf dem Server noch nicht eingerichtet.',
    code: 'Der Zugangscode stimmt nicht.',
    limit: 'Das Tageslimit für KI-Antworten ist erreicht.',
    busy: 'Zu viele Anfragen, bitte kurz warten.',
    key: 'Anthropic hat den API-Schlüssel abgelehnt.',
    refusal: 'Die KI hat darauf nicht geantwortet.'
  };
  const SUGGESTIONS = {
    resident: ['Wie geht es dir?', 'Was gibt es Neues?', 'Was wünschst du dir?', 'Wer bist du?',
      'Berichte vor allem über Verkehr', 'Melde dich öfter', 'Sag Bescheid, wenn die Kasse unter 2000 fällt'],
    mayor: ['Wie steht unsere Beziehung?', 'Welche Vorhaben gibt es?', 'Was ist passiert?']
  };

  function create(game) {
    const { element, euro } = game;
    const state = () => game.state();
    const num = (v) => Math.round(v).toLocaleString('de-DE');
    let tab = 'news';
    let open = null;       // wer gerade im Gespräch ist: Nummer, Stadtkennung oder null
    let waiting = false;   // eine KI-Antwort ist unterwegs
    let notice = '';       // Hinweis unter dem Gespräch

    const button = (parent, text, onClick, className) => {
      const el = element(parent, 'button', text, className);
      el.type = 'button';
      el.addEventListener('click', onClick);
      return el;
    };
    // Nach jeder Änderung an der Stadt: speichern, abgleichen, Anzeige erneuern
    const changed = () => {
      game.save();
      game.playerChanged();
      game.updateHud();
    };

    /* ---------- Steuern, Förderungen, Etats ---------- */
    const TAX_ROWS = [
      ['res', 'tax', 'Wohnsteuer', 'Bestimmt die Stimmung und den Zuzug.'],
      ['com', 'taxCom', 'Gewerbesteuer', 'Bestimmt, wie gern sich Läden und Büros ansiedeln.'],
      ['ind', 'taxInd', 'Industriesteuer', 'Bestimmt, wie gern sich Betriebe ansiedeln.']
    ];

    function renderBudget() {
      const s = state(), budget = Sim.computeBudget(s);
      const other = budget.upkeep - budget.admin - budget.programs - budget.imports - budget.subsidies;
      const taxes = budget.income - budget.tickets - budget.fares - budget.fees - budget.fund - budget.trade - budget.business;
      const rows = [
        ['Steuern', taxes], ['Handel', budget.trade], ['Messe, Kongresse, Hotels, Technik', budget.business],
        ['Eintritt, Fahrgeld, Gebühren', budget.tickets + budget.fares + budget.fees],
        ['Klimafonds', budget.fund], ['Unterhalt', -other], ['Verwaltung', -budget.admin],
        ['Umweltprogramme', -budget.programs], ['Förderungen', -budget.subsidies], ['Einkauf', -budget.imports]
      ];
      const box = $('budgetRows');
      box.textContent = '';
      const line = (label, value, className) => {
        const row = element(box, 'div', undefined, `budgetLine ${className || ''}`);
        element(row, 'span', label);
        element(row, 'b', `${value >= 0 ? '+' : '−'}${euro(Math.abs(value))}`, value < 0 ? 'minus' : '');
      };
      for (const [label, value] of rows) if (value) line(label, value);
      line('Saldo', budget.income - budget.upkeep, 'total');
      const demand = (v) => `${v > 0.05 ? 'gefragt' : v < -0.05 ? 'Überangebot' : 'ausgeglichen'} (${v >= 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)})`;
      $('politicsSummary').textContent = `Zufriedenheit ${s.stats.happiness} % · Nachfrage: Wohnen ${demand(s.stats.demandRes)}, ` +
        `Gewerbe ${demand(s.stats.demandCom)}, Industrie ${demand(s.stats.demandInd)}`;
    }

    function renderPolitics() {
      const s = state();
      const taxes = $('taxRows');
      taxes.textContent = '';
      for (const [zone, key, name, hint] of TAX_ROWS) {
        const row = element(taxes, 'label', undefined, 'setting');
        element(row, 'b', name);
        const value = element(row, 'em', `${s[key]} %`);
        const slider = element(row, 'input');
        Object.assign(slider, { type: 'range', min: 0, max: Sim.MAX_TAX, step: 1, value: s[key] });
        slider.id = `tax-${zone}`;
        element(row, 'small', hint);
        // Der Regler bleibt beim Ziehen stehen: nur Zahlen und Abrechnung werden erneuert
        slider.addEventListener('input', () => {
          Sim.setTax(state(), zone, Number(slider.value));
          value.textContent = `${slider.value} %`;
          renderBudget();
        });
        slider.addEventListener('change', changed);
      }

      const subsidies = $('subsidyRows');
      subsidies.textContent = '';
      Sim.SUBSIDIES.forEach((subsidy, k) => {
        const locked = !s.sandbox && Sim.rank(s) < subsidy.rank;
        const row = element(subsidies, 'div', undefined, 'setting');
        element(row, 'b', subsidy.name);
        const cost = Sim.subsidyCost(s, subsidy, s.subsidies[k]);
        element(row, 'em', locked ? `ab „${Sim.RANK_NAMES[subsidy.rank - 1]}“` : cost ? `${euro(cost)} im Monat` : 'aus');
        const steps = element(row, 'div', undefined, 'steps');
        Sim.SUBSIDY_LEVELS.forEach((label, level) => {
          const step = button(steps, label, () => {
            if (Sim.setSubsidy(state(), subsidy.id, level)) { changed(); renderPolitics(); }
          }, s.subsidies[k] === level ? 'active' : '');
          step.disabled = locked && level > s.subsidies[k];
          step.title = level ? `${euro(Sim.subsidyCost(s, subsidy, level))} im Monat` : 'Keine Förderung';
        });
        element(row, 'small', subsidy.desc);
      });

      const services = $('serviceRows');
      services.textContent = '';
      Sim.SERVICES.forEach((service, k) => {
        const row = element(services, 'div', undefined, 'setting');
        element(row, 'b', service.name);
        element(row, 'em', `${s.services[k]} %`);
        const steps = element(row, 'div', undefined, 'steps');
        for (const percent of Sim.SERVICE_STEPS) {
          button(steps, `${percent} %`, () => {
            if (Sim.setService(state(), service.id, percent)) { changed(); renderPolitics(); }
          }, s.services[k] === percent ? 'active' : '');
        }
      });
      renderBudget();
    }

    function openPolitics() {
      game.openModal();
      renderPolitics();
      $('politics').hidden = false;
    }
    $('politicsClose').addEventListener('click', () => { $('politics').hidden = true; });
    $('politicsEco').addEventListener('click', () => { $('politics').hidden = true; game.openEco(); });

    /* ---------- Gespräche ---------- */
    const avatar = (parent, text, color) => {
      const el = element(parent, 'span', text, 'avatar');
      el.style.background = color;
      return el;
    };
    const initials = (name) => name.replace(/^Dr\. /, '').split(' ').map((part) => part[0]).join('').slice(0, 2);
    const cityColor = (id) => ({ industry: '#7d6b58', coast: '#2d7f9e', metro: '#6a5acd', resort: '#4c8a4a' }[id]);
    const partnerOf = (id) => state().partners.find((p) => p.id === id);
    const isResident = (who) => typeof who === 'number';
    const openRequests = () => Relations.CITIES.filter((id) => Relations.requestOf(state(), id)).length;

    function badge() {
      const el = $('talkBadge');
      if (!el) return;
      const count = People.unread(state()) + openRequests();
      el.textContent = count > 99 ? '99+' : String(count);
      el.hidden = !count;
    }

    function renderNews(body) {
      const s = state(), items = People.feed(s);
      if (!items.length) {
        element(body, 'p', 'Noch ist niemand eingezogen. Sobald deine Stadt Wohnhäuser hat, ziehen nach und nach zehn Menschen ein und berichten dir.');
        return;
      }
      for (const item of items) {
        const persona = PERSONAS[item.person];
        const row = button(body, undefined, () => talkTo(item.person), `news ${item.id > s.people.read ? 'unread' : ''} kind-${item.kind}`);
        avatar(row, initials(persona.name), COLORS[item.person]);
        const text = element(row, 'span', undefined, 'newsText');
        element(text, 'b', `${persona.name} · ${game.date(item.month)}`);
        element(text, 'span', item.text);
      }
      People.markRead(s);
    }

    function renderPeople(body) {
      const s = state();
      if (s.people.list.some((p) => p.home >= 0)) {
        button(body, 'Wer wohnt wo? Auf der Karte zeigen', () => {
          $('talk').hidden = true;
          game.showHomes(PERSONAS.map((_, k) => k));
        }, 'allHomes');
      }
      const grid = element(body, 'div', undefined, 'cardsGrid');
      PERSONAS.forEach((persona, k) => {
        const person = s.people.list[k], moved = person.home >= 0;
        const card = button(grid, undefined, () => talkTo(k), 'personCard');
        card.disabled = !moved;
        avatar(card, initials(persona.name), COLORS[k]);
        const text = element(card, 'span', undefined, 'cardText');
        element(text, 'b', persona.name);
        element(text, 'span', `${People.ageOf(s, k)} · ${persona.job}`);
        element(text, 'span', moved ? `${People.districtOf(s, person.home)} · Zufriedenheit ${People.happinessOf(s, k)} %` : 'noch nicht eingezogen', 'meta');
      });
    }

    function renderMayors(body) {
      const s = state();
      const grid = element(body, 'div', undefined, 'cardsGrid');
      for (const partner of s.partners) {
        const mayor = Relations.mayorOf(s, partner.id), trust = Relations.tieOf(s, partner.id).trust;
        const card = button(grid, undefined, () => talkTo(partner.id), 'personCard');
        avatar(card, initials(mayor.name), cityColor(partner.id));
        const text = element(card, 'span', undefined, 'cardText');
        element(text, 'b', `${partner.name} · ${partner.kind}`);
        element(text, 'span', mayor.name);
        const track = element(text, 'span', undefined, 'trust');
        element(track, 'i').style.width = `${trust}%`;
        element(text, 'span', `${Relations.LEVELS[Relations.levelOf(trust)].name} (${Math.round(trust)}) · ${Relations.character(s, partner.id).name}`, 'meta');
        if (Relations.requestOf(s, partner.id)) element(text, 'span', '● Hat ein Anliegen', 'flag');
      }
      if (!s.sandbox && !Sim.mayTrade(s)) element(body, 'p', 'Beziehungen wachsen ab der Stufe „Dorf“: durch Anschluss, Verträge und das, was jede Stadt schätzt.');
    }

    // Alles, was sich mit einem Rathaus tun lässt
    function mayorPanel(parent, id) {
      const s = state(), trust = Relations.tieOf(s, id).trust, bond = Relations.character(s, id);
      const box = element(parent, 'div', undefined, 'mayorPanel');
      element(box, 'p', Talk.relationText(s, id));
      const act = (result) => {
        if (!result.ok) { notice = result.reason; } else { notice = ''; changed(); }
        renderTalk();
      };
      const request = Relations.requestOf(s, id);
      if (request) {
        const card = element(box, 'div', undefined, 'request');
        element(card, 'b', 'Anliegen');
        element(card, 'p', `„${request.text}“ (${euro(request.cost)}, noch ${request.monthsLeft} Monate)`);
        const row = element(card, 'div', undefined, 'buttons');
        button(row, `Helfen (${euro(request.cost)})`, () => act(Sim.answerRequest(state(), id, true)), 'primary').disabled = s.money < request.cost;
        button(row, 'Ablehnen', () => act(Sim.answerRequest(state(), id, false)));
      }
      const connected = Sim.linkStrength(s, id, false) > 0, wait = Relations.visitWait(s, id);
      const visit = button(box, wait ? `Nächste Delegation in ${wait} Monaten` : `Delegation schicken (${euro(Relations.visitCost(s))})`,
        () => act(Sim.visit(state(), id)));
      visit.disabled = !connected || wait > 0 || s.money < Relations.visitCost(s);
      if (!connected) element(box, 'small', 'Ohne Straße oder Gleis dorthin wächst die Beziehung nicht, und Vorhaben lassen sich nicht starten.', 'meta');

      const projects = element(box, 'details');
      projects.open = Relations.projectsOf(s, id).some((p) => p.unlocked && !p.done);
      element(projects, 'summary', 'Gemeinsame Vorhaben');
      for (const project of Relations.projectsOf(s, id)) {
        const row = element(projects, 'div', undefined, `project ${project.done ? 'done' : ''}`);
        const text = element(row, 'span');
        element(text, 'b', project.name);
        element(text, 'small', project.text);
        if (project.done) element(row, 'em', connected ? 'läuft' : 'ruht');
        else if (!project.unlocked) element(row, 'em', `ab Vertrauen ${project.trust} (jetzt ${Math.round(trust)})`);
        else {
          let armed = false;
          const start = button(row, `Starten (${euro(project.cost)})`, () => {
            // Zweiter Klick nötig: Das Geld ist danach ausgegeben
            if (!armed) { armed = true; start.textContent = 'Wirklich starten?'; return; }
            act(Sim.startProject(state(), id, project.id));
          });
          start.disabled = !connected || s.money < project.cost;
        }
      }
      const history = element(box, 'details');
      element(history, 'summary', `Gemeinsame Geschichte${bond.theme ? ` · ${bond.name}` : ''}`);
      const rows = Relations.logOf(s, id).reverse();
      if (!rows.length) element(history, 'small', 'Noch nichts Besonderes.');
      for (const row of rows) element(history, 'small', `${game.date(row.month)}: ${row.text}`);
    }

    function residentPanel(parent, k) {
      const s = state(), persona = PERSONAS[k];
      const box = element(parent, 'div', undefined, 'mayorPanel');
      button(box, 'Wohnhaus auf der Karte zeigen', () => {
        $('talk').hidden = true;
        game.showHomes([k]);
      });
      const bio = element(box, 'details');
      element(bio, 'summary', 'Biografie');
      element(bio, 'small', persona.bio);
      for (const [, text] of persona.life.slice(0, s.people.list[k].told)) element(bio, 'small', text);

      const all = Talk.instructionsOf(s, k);
      const list = element(box, 'div', undefined, 'orders');
      element(list, 'b', 'Deine Anweisungen');
      if (!all.length) element(list, 'small', 'Noch keine. Schreib zum Beispiel „Melde dich öfter“ oder „Nenn mich Chefin“.', 'meta');
      for (const order of all) {
        const row = element(list, 'span', undefined, 'order');
        element(row, 'small', order.text);
        const remove = button(row, '×', () => { order.remove(); changed(); renderTalk(); });
        remove.setAttribute('aria-label', `Anweisung löschen: ${order.text}`);
      }
    }

    const aiCode = () => { try { return localStorage.getItem(CODE_KEY) || ''; } catch (e) { return ''; } };
    const setAiCode = (code) => {
      try { if (code) localStorage.setItem(CODE_KEY, code); else localStorage.removeItem(CODE_KEY); } catch (e) { /* gesperrt */ }
    };
    const online = () => location.protocol === 'http:' || location.protocol === 'https:';

    async function askServer(body) {
      const response = await fetch('/api/chat', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-chat-code': aiCode() }, body: JSON.stringify(body)
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return data;
      const error = new Error(data.error || (response.status === 429 ? 'busy' : 'upstream'));
      throw error;
    }

    function aiSettings(parent) {
      const box = element(parent, 'details', undefined, 'aiSettings');
      element(box, 'summary', aiCode() && online() ? 'Antworten: KI (Claude Haiku 5.5)' : 'Antworten: einfacher Chat · KI einrichten');
      if (!online()) { element(box, 'small', 'KI-Antworten gibt es nur auf der Webseite, nicht beim Öffnen der Datei vom Computer.'); return; }
      element(box, 'small', 'Mit KI gehen deine Nachricht, der Gesprächsverlauf und die Beschreibung von Figur und Stadt über deine Netlify-Seite an Anthropic. Abgerechnet wird über dein Anthropic-Konto. Der Zugangscode bleibt nur auf diesem Gerät. Einrichtung: siehe README.');
      const form = element(box, 'form');
      const input = element(form, 'input');
      Object.assign(input, { type: 'password', placeholder: 'Dein Zugangscode', autocomplete: 'off', value: aiCode() });
      input.setAttribute('aria-label', 'Zugangscode für KI-Antworten');
      element(form, 'button', 'Speichern und prüfen').type = 'submit';
      button(form, 'KI ausschalten', () => { setAiCode(''); notice = 'KI-Antworten sind aus.'; renderTalk(); });
      const status = element(box, 'small', '', 'meta');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        setAiCode(input.value.trim());
        status.textContent = 'Wird geprüft …';
        try {
          await askServer({ ping: true });
          notice = 'KI-Antworten sind eingerichtet.';
          renderTalk();
        } catch (error) {
          status.textContent = AI_ERRORS[error.message] || 'Die KI ist gerade nicht erreichbar.';
          setAiCode('');
        }
      });
    }

    async function send(who, message, keep) {
      const text = message.trim().slice(0, 600);
      if (!text || waiting) return;
      const s = state(), seed = s.seed;
      // Anweisungen wirken sofort, mit und ohne KI
      const applied = isResident(who) ? Talk.instruct(s, who, text) : [];
      const noted = keep && !applied.length && isResident(who) && Talk.addNote(s, who, text);
      const history = Talk.history(s, who).map((row) => ({ from: row.from, text: row.text }));
      Talk.remember(s, who, 'you', text);
      notice = applied.length ? `Übernommen: ${applied.join(' ')}` : noted ? 'Als Anweisung gemerkt. Freien Text befolgt nur der KI-Chat.' : '';
      let reply = '';
      if (aiCode() && online()) {
        waiting = true;
        renderTalk();
        try {
          const context = Talk.context(s, who);
          reply = (await askServer({ ...context, history, message: text })).reply;
          if (noted) notice = 'Als Anweisung gemerkt.';
        } catch (error) {
          notice = `${AI_ERRORS[error.message] || 'Die KI ist gerade nicht erreichbar.'} Es antwortet der einfache Chat.`;
        }
        waiting = false;
      }
      // Inzwischen kann eine andere Stadt geladen sein
      if (state().seed !== seed) return;
      if (!reply) {
        reply = noted ? 'Notiert. Freie Anweisungen kann ich aber nur im KI-Chat befolgen.' : Talk.localReply(state(), who, text, applied);
      }
      Talk.remember(state(), who, 'them', reply);
      changed();
      if (open === who) renderTalk();
    }

    function renderChat(body, who) {
      const s = state();
      const resident = isResident(who);
      const name = resident ? PERSONAS[who].name : Relations.mayorOf(s, who).name;
      const head = element(body, 'div', undefined, 'chatHead');
      button(head, '‹ Zurück', () => { open = null; notice = ''; renderTalk(); });
      avatar(head, initials(name), resident ? COLORS[who] : cityColor(who));
      const title = element(head, 'span', undefined, 'cardText');
      element(title, 'b', name);
      element(title, 'span', resident
        ? `${People.ageOf(s, who)} · ${PERSONAS[who].job} · ${People.districtOf(s, s.people.list[who].home)} · Zufriedenheit ${People.happinessOf(s, who)} %`
        : `${partnerOf(who).name} · ${partnerOf(who).kind} · rund ${num(Relations.populationOf(s, who))} Einwohner`, 'meta');

      const columns = element(body, 'div', undefined, 'chatColumns');
      const main = element(columns, 'div', undefined, 'chatMain');
      (resident ? residentPanel : mayorPanel)(columns, who);

      const log = element(main, 'div', undefined, 'chatLog');
      log.setAttribute('aria-live', 'polite');
      const bubble = (from, text) => element(log, 'p', text, `bubble ${from}`);
      // Ein Gespräch beginnt mit dem, was die Person zuletzt berichtet hat
      if (resident) for (const item of People.feed(s).filter((x) => x.person === who).slice(0, 2).reverse()) bubble('them report', item.text);
      else if (!Talk.history(s, who).length) bubble('them', `${Relations.mayorOf(s, who).greeting}`);
      for (const row of Talk.history(s, who)) bubble(row.from, row.text);
      if (waiting) bubble('them pending', '… schreibt');

      if (notice) element(main, 'p', notice, 'chatNotice');
      const chips = element(main, 'div', undefined, 'chips');
      for (const text of SUGGESTIONS[resident ? 'resident' : 'mayor']) button(chips, text, () => send(who, text, false)).disabled = waiting;

      const form = element(main, 'form', undefined, 'chatForm');
      const input = element(form, 'input');
      Object.assign(input, { type: 'text', maxLength: 600, autocomplete: 'off', placeholder: resident ? 'Frage oder Anweisung schreiben …' : 'Nachricht ans Rathaus …' });
      input.id = 'chatInput';
      input.setAttribute('aria-label', 'Nachricht');
      const submit = element(form, 'button', 'Senden', 'primary');
      submit.type = 'submit';
      input.disabled = submit.disabled = waiting;
      let keep = null;
      if (resident) {
        const label = element(main, 'label', undefined, 'keep');
        keep = element(label, 'input');
        keep.type = 'checkbox';
        element(label, 'span', 'Als dauerhafte Anweisung merken');
      }
      form.addEventListener('submit', (e) => { e.preventDefault(); send(who, input.value, Boolean(keep && keep.checked)); });
      aiSettings(main);
      log.scrollTop = log.scrollHeight;
      // Am Rechner gleich weiterschreiben; auf dem Handy nicht ungefragt die Tastatur öffnen
      if (!waiting && window.matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
    }

    function renderTalk() {
      if ($('talk').hidden) return;
      const body = $('talkBody');
      body.textContent = '';
      $('talkTabs').hidden = open !== null;
      for (const el of $('talkTabs').children) el.classList.toggle('active', el.dataset.talk === tab);
      if (open !== null) renderChat(body, open);
      else ({ news: renderNews, people: renderPeople, mayors: renderMayors })[tab](body);
      badge();
    }

    function talkTo(who) {
      open = who;
      notice = '';
      renderTalk();
    }

    function openTalk(who = null) {
      game.openModal();
      // Wer (noch) nicht hier wohnt, hat kein Gespräch
      open = isResident(who) && state().people.list[who].home < 0 ? null : who;
      if (typeof who === 'string') tab = 'mayors';
      notice = '';
      $('talk').hidden = false;
      renderTalk();
    }
    $('talkClose').addEventListener('click', () => {
      $('talk').hidden = true;
      game.save();
      badge();
    });
    for (const el of $('talkTabs').children) {
      el.addEventListener('click', () => { tab = el.dataset.talk; renderTalk(); });
    }

    // Neues aus einem Monat: Wichtiges erscheint als Meldung, alles andere zählt am Knopf
    function month(reports, events) {
      for (const report of reports) {
        if (report.kind === 'alert') {
          game.toast(`${PERSONAS[report.person].name}: ${report.text}`, 'alarm', () => openTalk(report.person));
        } else if (report.kind === 'arrival') {
          game.toast(`${PERSONAS[report.person].name} ist eingezogen und schreibt dir.`, '', () => openTalk(report.person));
        }
      }
      for (const event of events) {
        if (event.type === 'request' || event.up) {
          game.toast(`🤝 ${event.text}`, 'good', () => openTalk(event.partner));
        }
      }
      badge();
    }

    // Andere Stadt: offene Gespräche gehören nicht mehr dazu
    function reset() {
      open = null;
      tab = 'news';
      notice = '';
      $('talk').hidden = true;
      $('politics').hidden = true;
      badge();
    }

    return { openPolitics, openTalk, month, badge, reset };
  }

  root.Panels = { create };
})(window);
