/* Stadtbaumeister – zehn Menschen in deiner Stadt: wer sie sind und was von ihnen gespeichert wird (läuft auch in Node) */
(function (root) {
  'use strict';

  // Worüber jemand berichten kann. `words` erkennt das Thema in deutschen Sätzen
  const SUBJECTS = [
    { id: 'traffic', name: 'Verkehr', words: /verkehr|stau|stra(ß|ss)e|bus|bahn|u-?bahn|zue?ge?\b|rad(weg)?|pendel|auto|l(ä|ae)rm.*flug/i },
    { id: 'nature', name: 'Umwelt', words: /umwelt|klima|co2|luft|natur|gr(ü|ue)n|m(ü|ue)ll|abwasser|wasser|(ö|oe)ko|energie|strom|wind|solar|dreck/i },
    { id: 'tax', name: 'Steuern & Geld', words: /steuer|geld|kasse|haushalt|f(ö|oe)rder|subvention|kosten|abgabe|finanz/i },
    { id: 'safety', name: 'Sicherheit', words: /sicher|krimin|polizei|diebstahl|feuer|brand|einbruch/i },
    { id: 'education', name: 'Bildung', words: /schule|bildung|uni(versit(ä|ae)t)?\b|kinder|lehr|ausbildung|studi/i },
    { id: 'health', name: 'Gesundheit', words: /gesund|krank|arzt|(ä|ae)rzt|klinik|pflege/i },
    { id: 'work', name: 'Arbeit & Wirtschaft', words: /arbeit|job|stelle|wirtschaft|industrie|gewerbe|handel|laden|firma|betrieb|g(ä|ae)ste/i },
    { id: 'leisure', name: 'Freizeit & Kultur', words: /freizeit|kultur|park|sport|kino|theater|museum|fest|spielplatz|erholung|verein/i },
    { id: 'living', name: 'Wohnen & Nachbarschaft', words: /wohn|nachbar|miete|haus|h(ä|ae)user|viertel|bauplatz|zuhause|daheim/i },
    { id: 'region', name: 'Nachbarstädte', words: /nachbarstadt|nachbarst(ä|ae)dte|partnerstadt|b(ü|ue)rgermeister|rathaus|region|vertrag|vertr(ä|ae)ge/i }
  ];

  // Zu welchem Berichtsthema gehört ein Anliegen oder Lob aus report.js?
  const TOPIC_SUBJECT = {
    power: 'nature', road: 'traffic', pollution: 'nature', crime: 'safety', jam: 'traffic', school: 'education',
    hospital: 'health', leisure: 'leisure', transit: 'traffic', tax: 'tax', waste: 'nature', water: 'nature',
    airport: 'traffic', jobs: 'work', clean: 'nature', green: 'nature', subway: 'traffic', rail: 'traffic',
    value: 'living', safe: 'safety', visitors: 'work', calm: 'living'
  };

  /*
   * Die Reihenfolge steht in Spielständen: nur hinten anfügen.
   * age      Alter beim Einzug, es wächst mit den Spieljahren
   * near     was die Person an ihrem Wohnort sucht (siehe people.js)
   * life     [Monate nach dem Einzug, was dann in ihrem Leben passiert]
   */
  const PERSONAS = [
    {
      id: 'hedwig', name: 'Hedwig Brandt', age: 71, job: 'pensionierte Grundschullehrerin', near: 'quiet',
      home: 'Ich wollte es ruhig und grün haben.',
      bio: 'Hat 38 Jahre lang Lesen und Rechnen beigebracht. Seit dem Tod ihres Mannes lebt sie allein, pflegt ihren Garten und leitet einen Lesekreis.',
      family: 'Mein Sohn wohnt weit weg, aber meine Enkelin Jule ruft jeden Sonntag an.',
      work: 'Ich bin im Ruhestand. Nachmittags helfe ich Kindern beim Lesen.',
      wish: 'ruhige Straßen, Bänke im Grünen und einen Arzt in der Nähe',
      style: 'höflich, genau, etwas lehrerhaft, mit trockenem Humor; siezt',
      formal: true, greeting: 'Guten Tag.', signoff: 'Herzliche Grüße, Hedwig Brandt',
      interests: { health: 3, living: 3, nature: 2, safety: 2, education: 2 },
      tails: {
        bad: ['Das sollte man nicht einfach hinnehmen.', 'Früher hätte ich dafür eine Strafarbeit verteilt.', 'Ich bitte freundlich, aber bestimmt um Abhilfe.'],
        good: ['Das verdient eine gute Note.', 'So etwas darf man ruhig einmal loben.', 'Ich habe es gleich in mein Notizbuch geschrieben.']
      },
      life: [
        [8, 'Mein Lesekreis hat jetzt elf Mitglieder. Wir passen kaum noch in mein Wohnzimmer.'],
        [22, 'Ich bin Urgroßmutter geworden! Der Kleine heißt Anton.'],
        [40, 'Mit dem Knie geht es nicht mehr so gut. Seitdem zählt für mich jeder kurze Weg.'],
        [64, 'Ich schreibe an einer Chronik dieser Stadt. Sie kommt auch darin vor.'],
        [100, 'Meine Chronik ist fertig und liegt gedruckt vor mir. Ein gutes Gefühl.']
      ]
    },
    {
      id: 'yusuf', name: 'Yusuf Demir', age: 45, job: 'Busfahrer', near: 'busy',
      home: 'Ich wohne mitten im Verkehr, da kenne ich jede Ampel.',
      bio: 'Kam als Kind hierher, hat erst in der Spedition gearbeitet und fährt seit zwölf Jahren Bus. Trainiert nebenbei eine Jugendfußballmannschaft.',
      family: 'Wir sind zu fünft: meine Frau Sevgi, drei Kinder und eine Katze, die uns alle regiert.',
      work: 'Ich fahre Bus, meistens Frühschicht. Ich sehe, wo es klemmt, bevor es in der Zeitung steht.',
      wish: 'freie Straßen, gute Busspuren und einen vernünftigen Bolzplatz für die Jungs',
      style: 'herzlich, direkt, redet gern in Bildern vom Fahren; duzt',
      formal: false, greeting: 'Servus!', signoff: 'Gute Fahrt, Yusuf',
      interests: { traffic: 3, leisure: 2, safety: 2, tax: 1, education: 1 },
      tails: {
        bad: ['Da muss jemand ans Steuer.', 'So kommen wir nicht in die Spur.', 'Das höre ich auch von meinen Fahrgästen.'],
        good: ['Läuft wie auf einer freien Busspur.', 'Meine Jungs finden das auch klasse.', 'So kann die Fahrt weitergehen!']
      },
      life: [
        [10, 'Meine Jungs vom Fußball haben ihr erstes Turnier gewonnen!'],
        [28, 'Ich bilde jetzt neue Fahrerinnen und Fahrer aus. Geduld ist das Wichtigste.'],
        [46, 'Meine Älteste, Defne, fängt eine Ausbildung an. Wie die Zeit rennt.'],
        [76, 'Der Verein hat mich zum Vorsitzenden gewählt. Jetzt habe ich noch weniger Feierabend.'],
        [110, 'Zwanzig Jahre unfallfrei am Steuer. Die Kolleginnen und Kollegen haben Kuchen gebacken.']
      ]
    },
    {
      id: 'amara', name: 'Dr. Amara Okafor', age: 38, job: 'Kinderärztin', near: 'care',
      home: 'Ich will schnell in der Klinik sein, wenn ein Kind mich braucht.',
      bio: 'Hat in drei Ländern studiert und gearbeitet. Ist hergezogen, weil die Stadt wächst und Kinderärzte fehlen.',
      family: 'Mein Partner Lukas ist Hebamme. Wir haben eine Tochter, Ife.',
      work: 'In meiner Praxis sehe ich zuerst, ob die Luft schlecht ist: Dann husten die Kinder.',
      wish: 'saubere Luft, kurze Wege zur Klinik und sichere Schulwege',
      style: 'sachlich, warmherzig, begründet alles mit Gesundheit; siezt',
      formal: true, greeting: 'Hallo.', signoff: 'Beste Grüße, Amara Okafor',
      interests: { health: 3, nature: 3, education: 2, safety: 1, traffic: 1 },
      tails: {
        bad: ['Aus ärztlicher Sicht ist das nicht egal.', 'Am Ende merken es die Kinder zuerst.', 'Das sollten wir nicht aufschieben.'],
        good: ['Das tut der Gesundheit gut.', 'Genau davon profitieren Familien.', 'Meine kleinen Patienten sind der Beweis.']
      },
      life: [
        [9, 'Ich habe meine Praxis um eine Abendsprechstunde erweitert.'],
        [26, 'Ife ist jetzt in der Kita und bringt jede Woche eine neue Erkältung mit.'],
        [48, 'Mit zwei Kolleginnen gründe ich ein Netzwerk für Kindergesundheit in der Stadt.'],
        [72, 'Unser zweites Kind ist da. Schlaf wird überschätzt.'],
        [104, 'Man hat mir die Leitung einer Kinderstation angeboten, und ich habe zugesagt.']
      ]
    },
    {
      id: 'jonas', name: 'Jonas Weber', age: 22, job: 'Student der Umwelttechnik', near: 'transit',
      home: 'Ohne Auto brauche ich eine Haltestelle vor der Tür.',
      bio: 'Erster in seiner Familie, der studiert. Bastelt an kleinen Windrädern und lebt in einer Wohngemeinschaft.',
      family: 'Meine Eltern haben eine Bäckerei auf dem Land. In der WG sind wir zu viert.',
      work: 'Ich studiere Umwelttechnik und jobbe nachts in einem Lager.',
      wish: 'billigen Nahverkehr, Strom aus Wind und Sonne und abends etwas, wohin man gehen kann',
      style: 'locker, begeisterungsfähig, mit etwas Technikwissen; duzt',
      formal: false, greeting: 'Hey!', signoff: 'Bis bald, Jonas',
      interests: { nature: 3, traffic: 3, leisure: 2, living: 1, tax: 1 },
      tails: {
        bad: ['Technisch wäre das echt lösbar.', 'Da geht deutlich mehr, ehrlich.', 'In der WG diskutieren wir das gerade rauf und runter.'],
        good: ['Richtig stark!', 'So macht Stadt Spaß.', 'Das würde ich in jede Vorlesung mitnehmen.']
      },
      life: [
        [8, 'Meine Seminararbeit über Stromspeicher ist durchgegangen!'],
        [24, 'Ich habe meinen Abschluss. Jetzt wird es ernst.'],
        [36, 'Erster richtiger Job: Ich plane Solaranlagen auf Hallendächern.'],
        [66, 'Aus der WG bin ich raus. Meine Freundin Noor und ich haben eine eigene Wohnung.'],
        [102, 'Ich habe mit zwei Leuten eine kleine Firma für Dachwindräder gegründet.']
      ]
    },
    {
      id: 'ricarda', name: 'Ricarda Falk', age: 52, job: 'Schichtleiterin in der Industrie', near: 'industry',
      home: 'Ich wohne nah am Werk. Zu Fuß zur Schicht ist unbezahlbar.',
      bio: 'Hat als Schlosserin angefangen und sich hochgearbeitet. Sitzt im Betriebsrat und kennt die Sorgen in den Hallen.',
      family: 'Mein Mann Dieter ist Hausmeister. Unsere zwei Söhne sind schon ausgezogen.',
      work: 'Ich leite die Nachtschicht. Wenn der Strom ausfällt, steht bei uns alles.',
      wish: 'sichere Arbeitsplätze, verlässlichen Strom und Steuern, bei denen die Betriebe bleiben',
      style: 'bodenständig, knapp, skeptisch gegenüber großen Versprechen; duzt',
      formal: false, greeting: 'Moin.', signoff: 'Grüße von der Schicht, Ricarda',
      interests: { work: 3, tax: 3, nature: 1, health: 1, region: 2 },
      tails: {
        bad: ['Schöne Reden helfen da nicht.', 'Das hören wir auch in der Kantine.', 'Machen statt ankündigen.'],
        good: ['Das lass ich gelten.', 'Ausnahmsweise nichts zu meckern.', 'So hält man Leute in der Stadt.']
      },
      life: [
        [12, 'Wir bilden im Werk wieder aus, zum ersten Mal seit Jahren.'],
        [30, 'Ich bin jetzt Betriebsratsvorsitzende. Viel Papier, viel Verantwortung.'],
        [52, 'Mein erster Enkel ist da. Ich nehme mir mehr freie Tage.'],
        [80, 'Unsere Halle bekommt neue Filter und ein Solardach. Hätte ich früher nicht gedacht.'],
        [112, 'Ich denke über den Ruhestand nach. Vorher übergebe ich ordentlich.']
      ]
    },
    {
      id: 'linh', name: 'Linh Nguyen', age: 33, job: 'Inhaberin eines Cafés', near: 'shops',
      home: 'Ich wohne zwischen den Läden, mein Café ist gleich um die Ecke.',
      bio: 'Hat eine sichere Stelle in einer Bank gekündigt, um ihr eigenes Café zu eröffnen. Backt selbst und kennt alle Neuigkeiten der Straße.',
      family: 'Meine Mutter hilft am Wochenende in der Küche. Sie ist strenger als jedes Gesundheitsamt.',
      work: 'Ich führe ein Café. Kommen mehr Gäste in die Stadt, merke ich das als Erste.',
      wish: 'viele Gäste, saubere Gehwege und eine Gewerbesteuer, die kleinen Läden Luft lässt',
      style: 'quirlig, optimistisch, erzählt vom Alltag im Café; duzt',
      formal: false, greeting: 'Hallo du!', signoff: 'Auf einen Kaffee, Linh',
      interests: { work: 3, tax: 2, leisure: 2, living: 1, safety: 2 },
      tails: {
        bad: ['Das ist heute Thema Nummer eins an meiner Theke.', 'Meine Stammgäste reden von nichts anderem.', 'Da hilft auch kein Kuchen mehr.'],
        good: ['Darauf einen Kaffee!', 'Meine Gäste strahlen.', 'So gute Laune hatte die Straße lange nicht.']
      },
      life: [
        [6, 'Mein Café hat jetzt auch Tische draußen. Die sind ständig besetzt.'],
        [20, 'Ich habe meine erste Angestellte eingestellt.'],
        [42, 'Eine zweite Filiale! Ich schlafe vor Aufregung kaum.'],
        [68, 'Sam und ich haben geheiratet. Die Torte habe ich natürlich selbst gebacken.'],
        [108, 'Mein Café wurde als bester Treffpunkt der Stadt ausgezeichnet.']
      ]
    },
    {
      id: 'piet', name: 'Piet Janssen', age: 61, job: 'früherer Hafenarbeiter und Hobbyangler', near: 'water',
      home: 'Ich muss das Wasser sehen können, sonst werde ich unruhig.',
      bio: 'Hat Schiffe be- und entladen, bis der Rücken nicht mehr wollte. Angelt jeden Morgen und beobachtet, wie sich das Wasser verändert.',
      family: 'Meine Frau Antje ist vor Jahren gegangen. Mein Hund Käpt’n bleibt.',
      work: 'Seit der Rücken streikt, repariere ich Boote für andere.',
      wish: 'sauberes Wasser, einen Hafen, in dem etwas los ist, und meine Ruhe',
      style: 'wortkarg, norddeutsch trocken, spricht vom Wasser und vom Angeln; duzt',
      formal: false, greeting: 'Moin.', signoff: 'Petri, Piet',
      interests: { nature: 3, work: 2, living: 2, leisure: 1, region: 1 },
      tails: {
        bad: ['Das stinkt mir.', 'Trübes Wasser, sag ich nur.', 'Da kann man lange auf Besserung angeln.'],
        good: ['Passt.', 'Da beißen sogar die Fische.', 'Gibt nichts zu meckern. Selten genug.']
      },
      life: [
        [11, 'Heute Morgen einen Hecht gefangen. So lang wie mein Arm. Fast.'],
        [27, 'Der Angelverein hat mich zum Gewässerwart gemacht.'],
        [50, 'Ich zeige jetzt Schulklassen das Leben am Ufer. Die stellen Fragen!'],
        [78, 'Habe mein eigenes kleines Boot fertig restauriert.'],
        [106, 'Käpt’n ist alt geworden. Wir gehen jetzt langsamer, aber wir gehen.']
      ]
    },
    {
      id: 'sofia', name: 'Sofia Rossi', age: 29, job: 'Pflegekraft', near: 'modest',
      home: 'Die Wohnung musste vor allem bezahlbar sein.',
      bio: 'Alleinerziehend, arbeitet im Schichtdienst in der Pflege. Rechnet jeden Monat genau und kennt jedes Angebot für Familien.',
      family: 'Mein Sohn Matteo ist mein Ein und Alles. Oma passt auf, wenn ich Nachtdienst habe.',
      work: 'Ich arbeite in der Pflege, früh, spät und nachts.',
      wish: 'bezahlbares Leben, Betreuung für Kinder, sichere Wege am Abend und einen Spielplatz',
      style: 'ehrlich, müde, aber zäh; spricht aus dem Familienalltag; duzt',
      formal: false, greeting: 'Hi.', signoff: 'Liebe Grüße, Sofia',
      interests: { tax: 2, education: 3, safety: 3, health: 2, living: 2, leisure: 1 },
      tails: {
        bad: ['Nach der Schicht hab ich dafür keine Nerven mehr.', 'Für uns mit Kind ist das schwer.', 'Ich wünschte, da würde sich was tun.'],
        good: ['Das macht meinen Alltag leichter.', 'Matteo und ich freuen uns.', 'Einmal durchatmen, schön.']
      },
      life: [
        [7, 'Matteo hat Radfahren gelernt. Ohne Stützräder!'],
        [18, 'Matteo ist jetzt ein Schulkind. Ich habe mehr geweint als er.'],
        [38, 'Ich mache die Weiterbildung zur Stationsleitung, nach Feierabend.'],
        [62, 'Geschafft: Ich leite jetzt eine Station. Endlich etwas mehr Gehalt.'],
        [96, 'Matteo kommt auf die weiterführende Schule und will plötzlich allein gehen.']
      ]
    },
    {
      id: 'karim', name: 'Karim Haddad', age: 41, job: 'Softwareentwickler im Homeoffice', near: 'edge',
      home: 'Ich bin neu hier und wollte Platz, Luft und einen schnellen Weg hinaus.',
      bio: 'Ist aus einer Großstadt hergezogen, weil er überall arbeiten kann. Vergleicht gern, was anderswo besser läuft, und führt Listen darüber.',
      family: 'Meine Frau Dana ist Übersetzerin. Wir haben Zwillinge und zu wenig Schreibtische.',
      work: 'Ich programmiere von zu Hause. Fällt der Strom aus, ist mein Arbeitstag vorbei.',
      wish: 'verlässlichen Strom, eine gute Bahnverbindung und eine Stadt, die klug geplant ist',
      style: 'analytisch, höflich, nennt gern Zahlen und Vergleiche; duzt',
      formal: false, greeting: 'Hallo!', signoff: 'Viele Grüße, Karim',
      interests: { traffic: 2, tax: 2, region: 3, living: 2, education: 1, nature: 1 },
      tails: {
        bad: ['Andere Städte lösen das besser.', 'Das steht ganz oben auf meiner Liste.', 'Die Zahlen sprechen da eine klare Sprache.'],
        good: ['Im Vergleich steht die Stadt damit gut da.', 'Deshalb sind wir hergezogen.', 'Ein sauberes Ergebnis.']
      },
      life: [
        [10, 'Ich habe ein offenes Datenprojekt über unsere Stadt gestartet.'],
        [30, 'Die Zwillinge laufen. In verschiedene Richtungen.'],
        [44, 'Ich teile mir jetzt ein Gemeinschaftsbüro mit anderen aus dem Viertel.'],
        [74, 'Ich berate die Schule beim Informatikunterricht.'],
        [116, 'Unser Datenprojekt wird inzwischen auch in den Nachbarstädten genutzt.']
      ]
    },
    {
      id: 'mila', name: 'Mila Schuster', age: 15, job: 'Schülerin und Klimaaktivistin', near: 'school',
      home: 'Wir wohnen nah an der Schule. Verschlafen zählt trotzdem.',
      bio: 'Hat an ihrer Schule eine Umwelt-AG gegründet. Fragt nach, bis sie eine ehrliche Antwort bekommt.',
      family: 'Ich wohne bei meinen zwei Vätern. Meine kleine Schwester nervt, aber auf die gute Art.',
      work: 'Ich gehe noch zur Schule. Die Umwelt-AG ist fast ein zweiter Job.',
      wish: 'eine klimaneutrale Stadt, sichere Radwege und Orte, an denen man sich treffen kann',
      style: 'jung, direkt, fordernd, aber fair; duzt',
      formal: false, greeting: 'Hi!', signoff: 'Mila (Umwelt-AG)',
      interests: { nature: 3, education: 2, leisure: 2, traffic: 2, region: 1 },
      tails: {
        bad: ['Das muss sich ändern, und zwar bald.', 'Wir in der AG lassen da nicht locker.', 'Was ist der Plan dagegen?'],
        good: ['Geht doch!', 'Genau dafür machen wir den ganzen Aufwand.', 'Mehr davon, bitte.']
      },
      life: [
        [9, 'Unsere Umwelt-AG hat 200 Bäume gepflanzt!'],
        [30, 'Abschluss geschafft! Jetzt weiß ich nur noch nicht, was kommt.'],
        [42, 'Ich studiere Stadtplanung. Pass auf, vielleicht will ich mal deinen Job.'],
        [78, 'Praktikum bei der Stadtverwaltung. Alles dauert länger, als ich dachte.'],
        [114, 'Ich bin jetzt Stadtplanerin und habe sehr viele Meinungen mit Begründung.']
      ]
    }
  ];

  const LIMITS = { feed: 50, feedText: 400, chat: 8, chatText: 800, notes: 6, noteText: 200, nick: 24, watches: 3, focus: 3 };
  // Was sich beobachten lässt; die Reihenfolge steht in Spielständen: nur hinten anfügen
  const WATCHES = ['happiness', 'money', 'eco', 'power', 'pop', 'fire', 'home'];
  const FREQUENCIES = ['gar nicht', 'selten', 'normal', 'oft'];

  const createPerson = () => ({
    home: -1,        // Feld des Wohnhauses, -1 = noch nicht eingezogen
    since: 0,        // Monat des Einzugs
    told: 0,         // erzählte Lebensereignisse
    last: 0,         // Monat des letzten Berichts
    seen: null,      // was beim letzten Bericht galt: [Stadtstufe, Wohnsteuer, Einwohner, Thema]
    prefs: { focus: [], freq: 2, brief: false, nick: '', watches: [], notes: [] },
    chat: []         // [wer: 0 du, 1 die Person; Monat; Text]
  });

  const create = () => ({
    list: PERSONAS.map(createPerson),
    feed: [],        // [Nummer, Monat, Person, Art, Text]
    next: 1,         // Nummer des nächsten Berichts
    read: 0,         // bis zu welcher Nummer gelesen wurde
    mayors: [[], [], [], []] // Gespräche mit den Rathäusern, Reihenfolge wie Relations.CITIES
  });

  const pack = (people) => ({
    p: people.list.map((one) => [one.home, one.since, one.told, one.last, one.seen,
      [one.prefs.focus, one.prefs.freq, one.prefs.brief ? 1 : 0, one.prefs.nick, one.prefs.watches, one.prefs.notes], one.chat]),
    f: people.feed,
    n: people.next,
    r: people.read,
    m: people.mayors
  });

  // Spielstände kommen auch aus dem Netz: nur plausible Werte übernehmen
  function unpack(data, tiles) {
    const broken = () => { throw new Error('Spielstand ist beschädigt'); };
    const whole = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : broken());
    const list = (v, max) => (Array.isArray(v) ? v.slice(-max) : broken());
    const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : broken());
    const chatRows = (rows) => list(rows, LIMITS.chat)
      .map((row) => [whole(row && row[0], 0, 1), whole(row[1], 0, 1e7), text(row[2], LIMITS.chatText)]);
    if (!data || !Array.isArray(data.p) || data.p.length > PERSONAS.length || !Array.isArray(data.m)) broken();

    const people = create();
    data.p.forEach((row, k) => {
      if (!Array.isArray(row) || !Array.isArray(row[5])) broken();
      const [focus, freq, brief, nick, watches, notes] = row[5];
      const seen = row[4] === null ? null : list(row[4], 4);
      if (seen && !(seen.length === 4 && seen.slice(0, 3).every(Number.isInteger) && typeof seen[3] === 'string')) broken();
      people.list[k] = {
        home: whole(row[0], -1, tiles - 1), since: whole(row[1], 0, 1e7),
        told: whole(row[2], 0, PERSONAS[k].life.length), last: whole(row[3], 0, 1e7),
        seen: seen && [seen[0], seen[1], seen[2], seen[3].slice(0, 16)],
        prefs: {
          focus: list(focus, LIMITS.focus).filter((id) => SUBJECTS.some((s) => s.id === id)),
          freq: whole(freq, 0, FREQUENCIES.length - 1), brief: brief === 1,
          nick: text(nick, LIMITS.nick),
          watches: list(watches, LIMITS.watches).map((w) => [
            WATCHES.includes(w && w[0]) ? w[0] : broken(), Number.isFinite(w[1]) ? w[1] : broken(), w[2] ? 1 : 0]),
          notes: list(notes, LIMITS.notes).map((note) => text(note, LIMITS.noteText))
        },
        chat: chatRows(row[6])
      };
    });
    people.feed = list(data.f, LIMITS.feed).map((row) => [whole(row && row[0], 1, 1e7), whole(row[1], 0, 1e7),
      whole(row[2], 0, PERSONAS.length - 1), text(row[3], 12), text(row[4], LIMITS.feedText)]);
    people.next = whole(data.n, 1, 1e7);
    people.read = whole(data.r, 0, 1e7);
    people.mayors = people.mayors.map((_, k) => chatRows(data.m[k] || []));
    return people;
  }

  root.Personas = { PERSONAS, SUBJECTS, TOPIC_SUBJECT, LIMITS, WATCHES, FREQUENCIES, create, pack, unpack };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Personas;
})(typeof globalThis !== 'undefined' ? globalThis : this);
