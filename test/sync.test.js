/* Zwei Geräte gegen die echte Server-Funktion und Netlifys lokalen Blob-Server */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Sim = require('../public/sim.js');
const CloudSync = require('../public/cloud.js');

async function main() {
  const { BlobsServer } = require('@netlify/blobs/server');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stadt-blobs-'));
  const server = new BlobsServer({ directory, token: 'test-token' });
  const { port } = await server.start();
  const url = `http://localhost:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({
    edgeURL: url, uncachedEdgeURL: url, token: 'test-token', siteID: 'test-site'
  })).toString('base64');

  // Anders als der echte Dienst schickt der lokale Testserver beim Lesen keine
  // Versionskennung (ETag) mit. Hier wird sie so ergänzt, wie er sie beim Schreiben vergibt.
  const blobFetch = globalThis.fetch;
  globalThis.fetch = async (target, init = {}) => {
    const response = await blobFetch(target, init);
    const isRead = String(init.method || 'get').toUpperCase() === 'GET';
    if (!isRead || response.status !== 200 || !String(target).startsWith(url)) return response;
    const { dataPath } = server.getLocalPaths(new URL(String(target)));
    const headers = new Headers(response.headers);
    headers.set('etag', await BlobsServer.generateETag(dataPath));
    return new Response(await response.arrayBuffer(), { status: 200, headers });
  };

  const handler = (await import('../netlify/functions/city.mts')).default;
  const call = (target, init = {}) => handler(new Request(`http://stadt.test${target}`, init));

  function device(name, seed) {
    const store = new Map();
    const d = {
      name,
      state: Sim.create(seed),
      asked: [], adopted: 0, answer: 'remote',
      network: 'ok', // 'ok' | 'down' | 'lose-reply'
      storage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k)
      }
    };
    d.start = () => {
      d.sync = CloudSync.create({
        storage: d.storage,
        fetch: async (target, init) => {
          if (d.network === 'down') throw new TypeError('offline');
          const response = await call(target, init);
          if (d.network === 'lose-reply') throw new TypeError('reply lost');
          return response;
        },
        getSave: () => Sim.serialize(d.state),
        mayUpload: () => !d.held,
        hasCity: () => d.state.type.some((t) => t !== Sim.T.NONE),
        applySave: (text) => {
          if (d.cannotLoad) throw new Error('lässt sich nicht laden');
          d.state = Sim.deserialize(text);
          d.held = false;
        },
        resolve: async (remote) => { d.asked.push(remote.rev); return d.answer; },
        onAdopt: () => { d.adopted++; }
      });
    };
    // Der Spieler baut: eine Straße auf dem ersten freien Feld
    d.build = () => {
      for (let i = 0; i < d.state.type.length; i++) {
        const x = i % Sim.SIZE, y = (i / Sim.SIZE) | 0;
        if (Sim.build(d.state, [[x, y]], Sim.T.ROAD).built) { d.sync.touch(); return; }
      }
    };
    d.wait = () => { Sim.tick(d.state); d.sync.tick(); };
    d.roads = () => d.state.type.filter((t) => t === Sim.T.ROAD).length;
    d.start();
    return d;
  }

  const results = [];
  const test = async (title, fn) => {
    try { await fn(); results.push(`ok    ${title}`); }
    catch (e) { results.push(`FEHLT ${title}\n      ${e.stack.split('\n').slice(0, 4).join('\n      ')}`); process.exitCode = 1; }
  };

  const pc = device('PC', 11);
  const phone = device('Handy', 22);

  await test('Stadt-Code wird in jeder Schreibweise erkannt', async () => {
    const code = CloudSync.newCode();
    assert.strictEqual(code.length, 24);
    assert.strictEqual(CloudSync.parseCode(` ${CloudSync.formatCode(code).toLowerCase()} `), code);
    assert.strictEqual(CloudSync.parseCode(`https://x.netlify.app/#stadt=${code}`), code);
    assert.strictEqual(CloudSync.parseCode('ABC'), null);
    assert.strictEqual(CloudSync.parseCode('0'.repeat(24)), null);
  });

  await test('Gerät A stellt die Stadt online, Gerät B lädt sie', async () => {
    pc.build();
    assert.strictEqual(pc.sync.status, 'off');
    assert.strictEqual(await pc.sync.enable(), 'saved');
    assert.strictEqual(pc.sync.status, 'saved');
    const remote = await phone.sync.fetchCity(pc.sync.code);
    phone.sync.adopt(pc.sync.code, remote);
    assert.strictEqual(Sim.serialize(phone.state), Sim.serialize(pc.state));
  });

  await test('Ohne eigene Änderungen wird der neuere Stand still übernommen', async () => {
    pc.build();
    await pc.sync.save();
    assert.strictEqual(await phone.sync.check(), 'adopted');
    assert.strictEqual(phone.roads(), pc.roads());
    assert.deepStrictEqual(phone.asked, []);
    assert.strictEqual(await phone.sync.check(), 'unchanged');
  });

  await test('Nur verstrichene Zeit führt nie zu einer Rückfrage', async () => {
    phone.wait();           // liegt offen herum
    pc.build();
    await pc.sync.save();
    assert.strictEqual(await phone.sync.save(), 'adopted');
    assert.deepStrictEqual(phone.asked, []);
    assert.strictEqual(phone.roads(), pc.roads());
  });

  await test('Beide gebaut, Wahl "Online-Stand": nichts wird überschrieben', async () => {
    pc.build();
    await pc.sync.save();
    phone.build(); phone.build();
    phone.answer = 'remote';
    assert.strictEqual(await phone.sync.save(), 'adopted');
    assert.strictEqual(phone.asked.length, 1);
    assert.strictEqual(Sim.serialize(phone.state), Sim.serialize(pc.state));
    assert.strictEqual(phone.sync.hasPlayerChanges, false);
  });

  await test('Beide gebaut, Wahl "dieser Stand": er geht online und kommt am anderen Gerät an', async () => {
    pc.build();
    await pc.sync.save();
    phone.build(); phone.build(); phone.build();
    const mine = Sim.serialize(phone.state);
    phone.answer = 'local';
    phone.asked = [];
    assert.strictEqual(await phone.sync.check(), 'saved');
    assert.strictEqual(phone.asked.length, 1);
    assert.strictEqual(await pc.sync.check(), 'adopted');
    assert.strictEqual(Sim.serialize(pc.state), mine);
  });

  await test('Funkloch: Änderungen bleiben erhalten und werden nachgereicht, auch nach Neuladen', async () => {
    pc.network = 'down';
    pc.build();
    assert.strictEqual(await pc.sync.save(), 'offline');
    assert.strictEqual(pc.sync.status, 'offline');
    pc.start(); // Seite neu geladen
    assert.strictEqual(pc.sync.hasPlayerChanges, true);
    pc.network = 'ok';
    assert.strictEqual(await pc.sync.check(), 'saved');
    await phone.sync.check();
    assert.strictEqual(phone.roads(), pc.roads());
  });

  await test('Verlorene Serverantwort wird nicht für ein fremdes Gerät gehalten', async () => {
    pc.asked = [];
    pc.build();
    pc.network = 'lose-reply';   // gespeichert, aber der PC erfährt es nicht
    await pc.sync.save();
    pc.start();
    pc.network = 'ok';
    pc.build();
    assert.strictEqual(await pc.sync.save(), 'saved');
    assert.deepStrictEqual(pc.asked, []);
    await phone.sync.check();
    assert.strictEqual(phone.roads(), pc.roads());
  });

  await test('Gleichzeitiges Schreiben: genau eines gewinnt', async () => {
    const code = pc.sync.code;
    const headers = { authorization: `Bearer ${code}` };
    const { rev } = await (await call('/api/city', { headers })).json();
    const put = (writeId) => call('/api/city', {
      method: 'PUT', headers, body: JSON.stringify({ baseRev: rev, writeId, save: Sim.serialize(pc.state) })
    });
    // Der günstige Fall, dass der Speicherdienst die Bedingung durchsetzt (den anderen prüfen
    // die Tests "Doppelter Erfolg"). Der lokale Testserver prüft und schreibt nicht in einem
    // Schritt, darum lesen beide gleichzeitig, aber die Schreibzugriffe laufen nacheinander.
    const realFetch = globalThis.fetch;
    let writes = Promise.resolve();
    const conditions = [];
    globalThis.fetch = (target, init = {}) => {
      if (String(init.method).toUpperCase() !== 'PUT') return realFetch(target, init);
      conditions.push(new Headers(init.headers).get('if-match'));
      const run = writes.then(() => realFetch(target, init));
      writes = run.catch(() => {});
      return run;
    };
    let replies;
    try {
      replies = await Promise.all([put('aaaaaaaaaaaa'), put('bbbbbbbbbbbb')]);
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.strictEqual(conditions.length, 2);
    assert.ok(conditions.every(Boolean), 'jeder Schreibzugriff muss eine Bedingung tragen');
    assert.deepStrictEqual(replies.map((r) => r.status).sort(), [200, 409]);
    const loser = await replies.find((r) => r.status === 409).json();
    assert.strictEqual(loser.rev, rev + 1);
  });

  await test('Ohne Versionskennung wird nie ungeschützt überschrieben', async () => {
    const headers = { authorization: `Bearer ${pc.sync.code}` };
    const before = await (await call('/api/city', { headers })).json();
    const withTag = globalThis.fetch;
    globalThis.fetch = blobFetch;
    let reply;
    try {
      reply = await call('/api/city', {
        method: 'PUT', headers,
        body: JSON.stringify({ baseRev: before.rev, writeId: 'dddddddddddd', save: Sim.serialize(pc.state) })
      });
    } finally {
      globalThis.fetch = withTag;
    }
    assert.strictEqual(reply.status, 503);
    assert.strictEqual((await (await call('/api/city', { headers })).json()).rev, before.rev);
  });

  await test('Server weist falsche Codes, Daten und Methoden ab', async () => {
    const good = { authorization: `Bearer ${CloudSync.newCode()}` };
    assert.strictEqual((await call('/api/city', {})).status, 401);
    assert.strictEqual((await call('/api/city', { headers: { authorization: 'Bearer kurz' } })).status, 401);
    assert.strictEqual((await call('/api/city', { headers: good })).status, 404);
    assert.strictEqual((await call('/api/city', { method: 'DELETE', headers: good })).status, 405);
    for (const body of ['nix', '{}', JSON.stringify({ baseRev: 0, writeId: 'cccccccccccc', save: '<script>' })]) {
      assert.strictEqual((await call('/api/city', { method: 'PUT', headers: good, body })).status, 400);
    }
    const huge = 'x'.repeat(600000);
    assert.strictEqual((await call('/api/city', { method: 'PUT', headers: good, body: huge })).status, 413);
  });

  await test('Eine Stadt mit Ausbaustufen (Format 7) geht online und kommt vollständig an', async () => {
    const maker = device('Messestadt', 33), other = device('Zweitgerät', 44);
    maker.state.sandbox = true;
    maker.state.money = 1e6;
    maker.state.terrain.fill(0);
    Sim.recompute(maker.state);
    assert.ok(Sim.build(maker.state, [[20, 21]], Sim.T.ROAD).built);
    assert.ok(Sim.build(maker.state, [[20, 19]], Sim.T.HOTEL).built);
    maker.state.stage.set([1, 1], 19 * Sim.SIZE + 20);
    maker.state.stage.set([1, 1], 20 * Sim.SIZE + 20);
    Sim.recompute(maker.state);
    const text = Sim.serialize(maker.state);
    assert.strictEqual(JSON.parse(text).version, 7);
    assert.strictEqual(await maker.sync.enable(), 'saved');
    other.sync.adopt(maker.sync.code, await other.sync.fetchCity(maker.sync.code));
    assert.strictEqual(Sim.serialize(other.state), text);
    assert.strictEqual(Sim.nameOf(other.state, 19 * Sim.SIZE + 20), 'Hotelturm');
    const send = (save) => call('/api/city', {
      method: 'PUT', headers: { authorization: `Bearer ${CloudSync.newCode()}` },
      body: JSON.stringify({ baseRev: 0, writeId: 'format-sieben-test', save })
    });
    const broken = JSON.parse(text);
    delete broken.stage;
    assert.strictEqual((await send(JSON.stringify(broken))).status, 400, 'ohne Stufen');
    assert.strictEqual((await send(JSON.stringify({ ...JSON.parse(text), version: 9 }))).status, 400, 'unbekanntes Format');
  });

  await test('Eine Stadt mit Zukunftsquartier (Format 8) geht online und kommt vollständig an', async () => {
    const maker = device('Zukunftsstadt', 55), other = device('Tablet', 66);
    maker.state.sandbox = true;
    maker.state.money = 1e6;
    maker.state.terrain.fill(0);
    Sim.recompute(maker.state);
    assert.ok(Sim.build(maker.state, [[20, 21]], Sim.T.ROAD).built);
    assert.ok(Sim.build(maker.state, [[19, 20]], Sim.T.RES).built);
    maker.state.level[20 * Sim.SIZE + 19] = Sim.FUTURE_LEVEL;
    assert.ok(Sim.build(maker.state, [[20, 22]], Sim.T.FUTUREHUB).built);
    Sim.recompute(maker.state);
    const text = Sim.serialize(maker.state);
    assert.strictEqual(JSON.parse(text).version, 8);
    assert.strictEqual(await maker.sync.enable(), 'saved');
    other.sync.adopt(maker.sync.code, await other.sync.fetchCity(maker.sync.code));
    assert.strictEqual(Sim.serialize(other.state), text);
    assert.strictEqual(other.state.level[20 * Sim.SIZE + 19], 6);
  });

  await test('Kann ein Gerät den Stand nicht laden, überschreibt es online nie etwas', async () => {
    const maker = device('Stammgerät', 77), broken = device('Fehlerhaftes Gerät', 88);
    maker.build();
    assert.strictEqual(await maker.sync.enable(), 'saved');
    const code = maker.sync.code;
    const online = JSON.stringify(await maker.sync.fetchCity(code));
    // Das Gerät ist schon verbunden, sein eigener Stand ist unlesbar: Es zeigt eine leere Ersatzstadt
    broken.storage.setItem(CloudSync.META_KEY, JSON.stringify({ code, rev: 1, writeIds: [], savedAt: null }));
    Object.assign(broken, { held: true, cannotLoad: true });
    broken.start();
    broken.sync.forgetBase();
    await broken.sync.check();
    broken.sync.tick();
    await broken.sync.save();
    await broken.sync.save({ keepalive: true });
    // Auch wer in der Ersatzstadt baut und „dieses Gerät behalten“ wählt, überschreibt nichts
    broken.answer = 'local';
    broken.build();
    await broken.sync.check();
    await broken.sync.save();
    assert.strictEqual(JSON.stringify(await maker.sync.fetchCity(code)), online);
    // Sobald es wieder laden kann, bekommt es die echte Stadt
    broken.cannotLoad = false;
    broken.answer = 'remote';
    await broken.sync.check();
    assert.strictEqual(Sim.serialize(broken.state), Sim.serialize(maker.state));
    assert.strictEqual(broken.held, false);
    assert.strictEqual(JSON.stringify(await maker.sync.fetchCity(code)), online);
  });

  await test('Unbekannter Code ändert auf dem Gerät nichts', async () => {
    const other = device('Tablet', 33);
    const before = Sim.serialize(other.state);
    await assert.rejects(other.sync.fetchCity(CloudSync.newCode()), (e) => e.kind === 'none');
    assert.strictEqual(other.sync.status, 'off');
    assert.strictEqual(Sim.serialize(other.state), before);
  });

  await test('Beschädigter Spielstand wird nicht geladen', async () => {
    const broken = JSON.parse(Sim.serialize(pc.state));
    broken.type = broken.type.replace(/^\d+/, '99');
    assert.throws(() => Sim.deserialize(JSON.stringify(broken)), /beschädigt/);
    const other = device('Tablet', 33);
    assert.throws(() => other.sync.adopt(CloudSync.newCode(), { rev: 1, save: JSON.stringify(broken) }));
    assert.strictEqual(other.sync.status, 'off');
  });

  await test('Geht der lokale Stand verloren, überschreibt die leere Stadt nichts', async () => {
    await pc.sync.check();
    pc.build();                  // der letzte Online-Stand stammt von diesem Gerät selbst
    await pc.sync.save();
    const online = Sim.serialize(pc.state);
    pc.state = Sim.create(999);  // frische Ersatzstadt
    pc.start();
    pc.sync.forgetBase();
    pc.asked = [];
    assert.strictEqual(await pc.sync.check(), 'adopted');
    assert.strictEqual(Sim.serialize(pc.state), online);
    assert.deepStrictEqual(pc.asked, []);
  });

  await test('Ist die Grundlage unbekannt, wird eine bebaute Stadt nie ohne Rückfrage ersetzt', async () => {
    const tablet = device('Tablet mit altem Stand', 91), desk = device('Rechner mit neuerem Stand', 92);
    tablet.build();
    await tablet.sync.enable();
    // Der Rechner hat weitergebaut, seine Verbindung wurde aber zurückgesetzt (wie nach Version 1.8.0)
    desk.state = Sim.deserialize(Sim.serialize(tablet.state));
    desk.build();
    desk.build();
    const newer = Sim.serialize(desk.state);
    desk.storage.setItem(CloudSync.META_KEY, JSON.stringify({ code: tablet.sync.code, rev: 0, writeIds: [], savedAt: null }));
    desk.start();
    desk.answer = 'local';
    await desk.sync.check();
    assert.deepStrictEqual(desk.asked, [1], 'es wird gefragt');
    assert.strictEqual(Sim.serialize(desk.state), newer);
    assert.strictEqual((await tablet.sync.fetchCity(tablet.sync.code)).save, newer, 'die Wahl gilt auch online');
  });

  await test('Ist die Grundlage unbekannt, aber der Stand derselbe, wird nicht gefragt', async () => {
    const first = device('Erstgerät', 93), same = device('Gleicher Stand', 94);
    first.build();
    await first.sync.enable();
    same.state = Sim.deserialize(Sim.serialize(first.state));
    same.storage.setItem(CloudSync.META_KEY, JSON.stringify({ code: first.sync.code, rev: 0, writeIds: [], savedAt: null }));
    same.start();
    await same.sync.check();
    assert.deepStrictEqual(same.asked, []);
  });

  await test('Trennen verwirft eine noch laufende Antwort', async () => {
    const roadsBefore = phone.roads();
    pc.build();
    await pc.sync.save();
    const running = phone.sync.check();
    await Promise.resolve();
    phone.sync.disconnect();
    await running;
    assert.strictEqual(phone.sync.status, 'off');
    assert.strictEqual(phone.sync.code, null);
    assert.strictEqual(phone.roads(), roadsBefore);
  });

  // So verhält sich der echte Dienst bei fast gleichzeitigem Speichern oft: Beide Anfragen
  // lesen denselben Stand, und beide bedingten Schreibzugriffe gelingen.
  async function collide(first, second) {
    const realFetch = globalThis.fetch;
    let arrived = 0;
    let open;
    const both = new Promise((done) => { open = done; });
    let writes = Promise.resolve();
    globalThis.fetch = async (target, init = {}) => {
      if (String(init.method).toUpperCase() !== 'PUT') return realFetch(target, init);
      if (++arrived === 2) open();
      await both;
      const headers = new Headers(init.headers);
      headers.delete('if-match');
      const run = writes.then(() => realFetch(target, { ...init, headers }));
      writes = run.catch(() => {});
      return run;
    };
    try { return await Promise.all([first(), second()]); }
    finally { globalThis.fetch = realFetch; }
  }

  const online = async (d) => (await call('/api/city', { headers: { authorization: `Bearer ${d.sync.code}` } })).json();

  // Zwei Geräte mit derselben Online-Stadt
  async function pair() {
    const a = device('A', 51);
    const b = device('B', 52);
    a.build();
    await a.sync.enable();
    b.sync.adopt(a.sync.code, await b.sync.fetchCity(a.sync.code));
    return [a, b];
  }

  // Beide speichern im selben Moment und bekommen eine Erfolgsmeldung
  async function doubleSuccess(a, b) {
    assert.deepStrictEqual(await collide(() => a.sync.save(), () => b.sync.save()), ['saved', 'saved']);
    const { save } = await online(a);
    const winner = save === Sim.serialize(a.state) ? a : b;
    assert.strictEqual(save, Sim.serialize(winner.state));
    return [winner, winner === a ? b : a];
  }

  await test('Doppelter Erfolg: Das unterlegene Gerät merkt es beim Nachsehen und fragt, auch nach Neuladen', async () => {
    const [a, b] = await pair();
    a.build(); b.build(); b.build();
    const [winner, loser] = await doubleSuccess(a, b);
    loser.start();
    assert.strictEqual(await loser.sync.check(), 'adopted');
    assert.strictEqual(loser.asked.length, 1);
    assert.strictEqual(Sim.serialize(loser.state), Sim.serialize(winner.state));
    assert.strictEqual(await winner.sync.check(), 'unchanged');
    assert.deepStrictEqual(winner.asked, []);
  });

  await test('Doppelter Erfolg: Das nächste Speichern überschreibt nicht, sondern fragt', async () => {
    const [a, b] = await pair();
    a.build(); b.build(); b.build();
    const [winner, loser] = await doubleSuccess(a, b);
    const kept = Sim.serialize(winner.state);
    loser.wait(); // nur Zeit ist vergangen
    let onlineWhenAsked;
    loser.answer = 'local';
    const ask = loser.asked.push.bind(loser.asked);
    loser.asked.push = (rev) => { onlineWhenAsked = online(loser); return ask(rev); };
    assert.strictEqual(await loser.sync.save(), 'saved');
    assert.strictEqual(loser.asked.length, 1);
    assert.strictEqual((await onlineWhenAsked).save, kept);
    assert.strictEqual((await online(loser)).save, Sim.serialize(loser.state));
    // Die Wahl gilt: Das andere Gerät übernimmt sie ohne zweite Rückfrage
    assert.strictEqual(await winner.sync.check(), 'adopted');
    assert.deepStrictEqual(winner.asked, []);
  });

  await test('Doppelter Erfolg: auch wenn das andere Gerät schon weitergespeichert hat', async () => {
    const [a, b] = await pair();
    a.build(); b.build(); b.build();
    const [winner, loser] = await doubleSuccess(a, b);
    for (let i = 0; i < 3; i++) { winner.build(); assert.strictEqual(await winner.sync.save(), 'saved'); }
    assert.strictEqual(await loser.sync.check(), 'adopted');
    assert.strictEqual(loser.asked.length, 1);
    assert.deepStrictEqual(winner.asked, []);
  });

  await test('Doppelter Erfolg: Ging nur Spielzeit verloren, wird nicht gefragt', async () => {
    const [a, b] = await pair();
    let winner, loser;
    // Reihenfolge der Schreibzugriffe ist offen: so lange, bis das untätige Gerät unterliegt
    for (let attempt = 0; attempt < 20; attempt++) {
      const [idle, builder] = attempt % 2 ? [b, a] : [a, b];
      idle.wait();
      builder.build();
      [winner, loser] = await doubleSuccess(idle, builder);
      if (loser === idle) break;
      assert.strictEqual(await loser.sync.check(), 'adopted'); // Bauender unterlag: aufräumen
      loser.asked.length = 0;
    }
    loser.asked.length = 0;
    assert.strictEqual(await loser.sync.check(), 'adopted');
    assert.deepStrictEqual(loser.asked, []);
    assert.strictEqual(Sim.serialize(loser.state), Sim.serialize(winner.state));
  });

  await test('Weiterbauen auf dem eigenen Stand löst keine Rückfrage aus', async () => {
    const [a, b] = await pair();
    a.build();
    await a.sync.save();
    await b.sync.check();
    for (let i = 0; i < 4; i++) { b.build(); await b.sync.save(); }
    assert.strictEqual(await a.sync.check(), 'adopted');
    assert.deepStrictEqual(a.asked, []);
    assert.deepStrictEqual(b.asked, []);
  });

  await test('Online-Stand und Gerät aus der Zeit ohne Speicher-Kennung funktionieren weiter', async () => {
    const [a, b] = await pair();
    const headers = { authorization: `Bearer ${a.sync.code}` };
    const { rev } = await online(a);
    // Alte, noch geöffnete Seite: schickt keine Kennung des Basisstands
    const reply = await call('/api/city', {
      method: 'PUT', headers, body: JSON.stringify({ baseRev: rev, writeId: 'eeeeeeeeeeee', save: Sim.serialize(a.state) })
    });
    assert.strictEqual(reply.status, 200);
    // Altes Gerät: in seinen Merkdaten fehlt die Kennung
    const meta = JSON.parse(b.storage.getItem(CloudSync.META_KEY));
    delete meta.base;
    delete meta.baseCarried;
    b.storage.setItem(CloudSync.META_KEY, JSON.stringify(meta));
    b.start();
    assert.strictEqual(await b.sync.check(), 'adopted');
    b.build();
    assert.strictEqual(await b.sync.save(), 'saved');
    assert.deepStrictEqual(b.asked, []);
  });

  await server.stop();
  fs.rmSync(directory, { recursive: true, force: true });
  console.log(results.join('\n'));
}

main().catch((e) => { console.error(e); process.exit(1); });
