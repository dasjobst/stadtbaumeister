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
        applySave: (text) => { d.state = Sim.deserialize(text); },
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
    // Netlify prüft und schreibt in einem Schritt, der lokale Testserver nicht.
    // Darum lesen beide gleichzeitig, aber die Schreibzugriffe laufen nacheinander.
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
    const huge = 'x'.repeat(300000);
    assert.strictEqual((await call('/api/city', { method: 'PUT', headers: good, body: huge })).status, 413);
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

  await server.stop();
  fs.rmSync(directory, { recursive: true, force: true });
  console.log(results.join('\n'));
}

main().catch((e) => { console.error(e); process.exit(1); });
