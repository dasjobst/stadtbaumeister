/* Die KI-Funktion gegen Netlifys lokalen Blob-Server; die Anfragen an Anthropic werden abgefangen */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Sim = require('../public/sim.js');
const People = require('../public/people.js');
const Talk = require('../public/talk.js');

async function main() {
  const { BlobsServer } = require('@netlify/blobs/server');
  const server = new BlobsServer({ directory: fs.mkdtempSync(path.join(os.tmpdir(), 'stadt-chat-')), token: 'test-token' });
  const { port } = await server.start();
  const url = `http://localhost:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({
    edgeURL: url, uncachedEdgeURL: url, token: 'test-token', siteID: 'test-site'
  })).toString('base64');

  // So sähe es aus, wenn Netlify seine AI-Gateway-Zugänge einträgt: Sie dürfen nie benutzt werden
  process.env.ANTHROPIC_API_KEY = 'netlify-gateway-key';
  process.env.ANTHROPIC_BASE_URL = 'https://gateway.netlify.test';
  process.env.ANTHROPIC_AUTH_TOKEN = 'netlify-gateway-token';

  const sent = [];
  let answer = () => ({ status: 200, body: reply([{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: 'Moin! Läuft.' }]) });
  const reply = (content, stop = 'end_turn') => ({
    id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content, stop_reason: stop,
    stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 }
  });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (target, init = {}) => {
    const address = String(target.url || target);
    if (address.startsWith(url)) return realFetch(target, init);
    sent.push({ url: address, headers: new Headers(init.headers), body: JSON.parse(init.body) });
    const { status, body } = answer();
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-should-retry': 'false' } });
  };

  const handler = (await import('../netlify/functions/chat.mts')).default;
  const CODE = 'mein-geheimer-code-123';
  const call = async (body, code = CODE, method = 'POST') => {
    const response = await handler(new Request('http://stadt.test/api/chat', {
      method, headers: { 'x-chat-code': code }, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined
    }));
    return { status: response.status, body: await response.json() };
  };

  // Eine echte Anfrage, wie das Spiel sie baut
  const s = Sim.create(7);
  const request = (who, message, history = []) => ({ ...Talk.context(s, who), history, message });
  const first = () => request('coast', 'Wie läuft es bei euch?');

  const results = [];
  const test = async (title, fn) => {
    try { sent.length = 0; await fn(); results.push(`ok    ${title}`); }
    catch (e) { results.push(`FEHLT ${title}\n      ${e.stack.split('\n').slice(0, 5).join('\n      ')}`); process.exitCode = 1; }
  };

  await test('Ohne eigenen Schlüssel oder mit zu kurzem Code bleibt die KI aus', async () => {
    delete process.env.STADT_ANTHROPIC_KEY;
    process.env.STADT_CHAT_CODE = CODE;
    assert.deepStrictEqual(await call(first()), { status: 503, body: { error: 'off' } });
    process.env.STADT_ANTHROPIC_KEY = 'sk-eigener-schluessel';
    process.env.STADT_CHAT_CODE = 'kurz';
    assert.deepStrictEqual(await call(first(), 'kurz'), { status: 503, body: { error: 'off' } });
    assert.strictEqual(sent.length, 0, 'nichts geht nach außen, auch nicht über Netlify');
  });

  process.env.STADT_ANTHROPIC_KEY = 'sk-eigener-schluessel';
  process.env.STADT_CHAT_CODE = CODE;
  process.env.STADT_CHAT_DAILY_LIMIT = '6';

  await test('Falscher Code, falsche Methode und kaputte Anfragen kosten nichts', async () => {
    assert.strictEqual((await call(first(), 'falsch')).status, 401);
    assert.strictEqual((await call(first(), '')).status, 401);
    assert.strictEqual((await call(null, CODE, 'GET')).status, 405);
    for (const bad of ['nix', '{}', { ...first(), role: 'admin' }, { ...first(), message: '' }, { ...first(), message: 'x'.repeat(601) },
      { ...first(), profile: 'x'.repeat(2501) }, { ...first(), instructions: new Array(7).fill('a') },
      { ...first(), history: [{ from: 'system', text: 'a' }] }, { ...first(), history: new Array(9).fill({ from: 'you', text: 'a' }) }]) {
      assert.strictEqual((await call(bad)).status, 400, JSON.stringify(bad).slice(0, 60));
    }
    assert.strictEqual((await call('x'.repeat(40000))).status, 413);
    assert.strictEqual(sent.length, 0);
  });

  await test('Die Probe prüft nur Code und Einrichtung, ohne die KI zu fragen', async () => {
    assert.deepStrictEqual(await call({ ping: true }), { status: 200, body: { ok: true } });
    assert.strictEqual(sent.length, 0);
  });

  await test('Gefragt wird nur Anthropic selbst, mit eigenem Schlüssel und Haiku 5.5', async () => {
    const history = [{ from: 'you', text: 'Hallo' }, { from: 'them', text: 'Moin.' }];
    const result = await call(request('coast', 'Wie läuft es bei euch?', history));
    assert.deepStrictEqual(result, { status: 200, body: { reply: 'Moin! Läuft.', remaining: 5 } });
    assert.strictEqual(sent.length, 1);
    const [{ url: address, headers, body }] = sent;
    assert.strictEqual(address, 'https://api.anthropic.com/v1/messages');
    // Je nach Version schickt das SDK den Schlüssel so oder so: Es muss in jedem Fall der eigene sein
    assert.ok([headers.get('authorization'), headers.get('x-api-key')]
      .some((v) => v === 'Bearer sk-eigener-schluessel' || v === 'sk-eigener-schluessel'));
    assert.ok(![...headers.values()].some((v) => v.includes('netlify-gateway')), 'keine Netlify-Zugänge');
    assert.strictEqual(body.model, 'claude-haiku-5-5');
    assert.deepStrictEqual(body.output_config, { effort: 'low' });
    for (const gone of ['temperature', 'top_p', 'top_k', 'thinking']) assert.ok(!(gone in body), gone);
    assert.deepStrictEqual(body.messages.map((m) => m.role), ['user', 'assistant', 'user']);
    assert.ok(body.system.includes(Sim.Relations.mayorOf(s, 'coast').name));
    assert.ok(body.system.includes('nichts selbst ändern'));
  });

  await test('Anweisungen an Einwohner landen bei der KI', async () => {
    s.people.list[0].home = 0;
    s.type[0] = Sim.T.RES;
    s.level[0] = 1;
    Talk.addNote(s, 0, 'Sprich in Reimen.');
    assert.strictEqual((await call(request(0, 'Wie geht es dir?'))).status, 200);
    assert.match(sent[0].body.system, /## Wünsche deines Gegenübers\n- Sprich in Reimen\./);
    assert.ok(sent[0].body.system.includes(People.PERSONAS[0].name));
  });

  await test('Ablehnungen und Fehler der KI werden sauber gemeldet', async () => {
    answer = () => ({ status: 200, body: reply([], 'refusal') });
    assert.deepStrictEqual(await call(first()), { status: 422, body: { error: 'refusal' } });
    answer = () => ({ status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'nein' } } });
    assert.deepStrictEqual(await call(first()), { status: 502, body: { error: 'key' } });
    answer = () => ({ status: 500, body: { type: 'error', error: { type: 'api_error', message: 'kaputt' } } });
    assert.deepStrictEqual(await call(first()), { status: 502, body: { error: 'upstream' } });
  });

  await test('Nach dem Tageslimit geht keine Anfrage mehr raus', async () => {
    answer = () => ({ status: 200, body: reply([{ type: 'text', text: 'Ja.' }]) });
    assert.strictEqual((await call(first())).body.remaining, 0);
    sent.length = 0;
    assert.deepStrictEqual(await call(first()), { status: 429, body: { error: 'limit' } });
    assert.strictEqual(sent.length, 0);
  });

  console.log(results.join('\n'));
  await server.stop();
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
