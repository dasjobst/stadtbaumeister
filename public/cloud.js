/* Stadtbaumeister – Abgleich mit dem Online-Spielstand (ohne Oberfläche, läuft auch in Node) */
(function (root) {
  'use strict';

  const META_KEY = 'stadtbaumeister.cloud';
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne I, O, 0 und 1
  const CODE_LENGTH = 24;
  const KEEPALIVE_LIMIT = 60000;

  function randomBytes(count) {
    return root.crypto.getRandomValues(new Uint8Array(count));
  }

  const newCode = () => Array.from(randomBytes(CODE_LENGTH), (b) => ALPHABET[b % 32]).join('');
  const newWriteId = () => Array.from(randomBytes(12), (b) => b.toString(16).padStart(2, '0')).join('');

  // Nimmt Eingaben mit Leerzeichen, Bindestrichen, Kleinbuchstaben oder als ganzen Link an
  function parseCode(input) {
    let text = String(input || '').trim();
    const link = text.match(/#stadt=([^&\s]+)/i);
    if (link) text = link[1];
    text = text.toUpperCase().replace(/[\s-]/g, '');
    return text.length === CODE_LENGTH && [...text].every((c) => ALPHABET.includes(c)) ? text : null;
  }

  const formatCode = (code) => code.match(/.{1,4}/g).join('-');

  class SyncError extends Error {
    constructor(kind) { super(kind); this.kind = kind; }
  }

  /*
   * options:
   *   storage    – wie localStorage
   *   fetch      – wie window.fetch
   *   endpoint   – Adresse der Server-Funktion
   *   getSave()  – aktueller Spielstand als Text
   *   applySave(text) – fremden Spielstand übernehmen
   *   resolve(remote) – beide Seiten wurden verändert: liefert 'remote' oder 'local'
   *   onStatus(status), onAdopt(remote)
   */
  function create(options) {
    const { storage, getSave, applySave, resolve } = options;
    const endpoint = options.endpoint || '/api/city';
    const onStatus = options.onStatus || (() => {});
    const onAdopt = options.onAdopt || (() => {});

    // rev: letzter gemeinsamer Stand. changes/synced zählen Eingriffe des Spielers.
    let meta = readMeta();
    let status = meta ? (meta.dirty ? 'pending' : 'saved') : 'off';
    let changes = meta && meta.dirty ? 1 : 0;
    let synced = 0;
    let progress = Boolean(meta && meta.progress);
    let queue = Promise.resolve();
    let generation = 0; // ändert sich beim Verbinden/Trennen; alte Antworten verfallen

    function readMeta() {
      try {
        const m = JSON.parse(storage.getItem(META_KEY));
        return m && parseCode(m.code) ? m : null;
      } catch (e) { return null; }
    }

    function writeMeta() {
      try {
        if (!meta) { storage.removeItem(META_KEY); return; }
        meta.dirty = changes > synced;
        meta.progress = progress;
        storage.setItem(META_KEY, JSON.stringify(meta));
      } catch (e) { /* Speicher gesperrt */ }
    }

    function setStatus(next) {
      status = next;
      onStatus(next);
    }

    async function request(code, method, { body, rev, keepalive } = {}) {
      let response;
      try {
        response = await options.fetch(rev ? `${endpoint}?rev=${rev}` : endpoint, {
          method,
          headers: { authorization: `Bearer ${code}`, ...(body ? { 'content-type': 'application/json' } : {}) },
          body,
          keepalive: Boolean(keepalive) && (!body || body.length < KEEPALIVE_LIMIT),
          cache: 'no-store'
        });
      } catch (e) {
        throw new SyncError('offline');
      }
      let data = null;
      try { data = await response.json(); } catch (e) { /* keine Antwort in JSON */ }
      if (response.ok && data && Number.isInteger(data.rev)) return { status: 200, data };
      if (response.status === 409 && data && Number.isInteger(data.rev)) return { status: 409, data };
      if (response.status === 404 && data && data.error === 'none') return { status: 404 };
      throw new SyncError('server');
    }

    // Alle Zugriffe nacheinander, damit sich Speichern und Nachsehen nicht überholen
    function enqueue(task) {
      const run = queue.then(async () => {
        if (!meta) return 'off';
        const mine = generation;
        try {
          return await task(() => mine === generation);
        } catch (e) {
          if (mine === generation) setStatus(e.kind === 'offline' ? 'offline' : 'error');
          return e.kind || 'error';
        }
      });
      queue = run.catch(() => {});
      return run;
    }

    // Der Server hat einen anderen Stand als erwartet
    async function reconcile(remote, still) {
      if (meta.writeIds.includes(remote.writeId)) {
        // Unser eigener Schreibvorgang, dessen Antwort nie ankam
        meta.rev = remote.rev;
        writeMeta();
        return 'own';
      }
      let choice = 'remote';
      if (changes > synced) {
        setStatus('conflict');
        choice = await resolve(remote);
        if (!still()) return 'stale';
      }
      if (choice === 'remote') {
        applySave(remote.save); // wirft bei beschädigtem Stand, dann bleibt hier alles beim Alten
        meta.rev = remote.rev;
        synced = changes;
        progress = false;
        writeMeta();
        setStatus('saved');
        onAdopt(remote);
        return 'adopted';
      }
      meta.rev = remote.rev; // bewusst überschreiben
      writeMeta();
      return 'keep';
    }

    async function upload(still, keepalive, attempt = 0) {
      const countedChanges = changes;
      const writeId = newWriteId();
      meta.writeIds = [...meta.writeIds, writeId].slice(-8);
      writeMeta(); // vor dem Senden merken, falls die Seite dabei geschlossen wird
      const body = JSON.stringify({ baseRev: meta.rev, writeId, save: getSave() });
      progress = false;
      setStatus('saving');

      let result;
      try {
        result = await request(meta.code, 'PUT', { body, keepalive });
      } catch (e) {
        progress = true;
        throw e;
      }
      if (!still()) return 'stale';

      if (result.status === 200) {
        meta.rev = result.data.rev;
        meta.savedAt = result.data.savedAt;
        synced = Math.max(synced, countedChanges);
        writeMeta();
        setStatus(changes > synced ? 'pending' : 'saved');
        return 'saved';
      }
      progress = true;
      if (attempt >= 2) throw new SyncError('server');
      if (result.status === 404) {
        meta.rev = 0; // Online-Stand fehlt: neu anlegen
        return upload(still, keepalive, attempt + 1);
      }
      const outcome = await reconcile(result.data, still);
      return outcome === 'own' || outcome === 'keep' ? upload(still, keepalive, attempt + 1) : outcome;
    }

    return {
      get code() { return meta ? meta.code : null; },
      get status() { return status; },
      get savedAt() { return meta ? meta.savedAt : null; },
      get hasPlayerChanges() { return Boolean(meta) && changes > synced; },
      get hasUnsaved() { return Boolean(meta) && (changes > synced || progress); },

      // Der Spieler hat gebaut oder etwas eingestellt
      touch() {
        if (!meta) return;
        changes++;
        writeMeta();
        if (status === 'saved') setStatus('pending');
      },

      // Der Stand auf diesem Gerät ging verloren: der Online-Stand soll gelten
      forgetBase() {
        if (!meta) return;
        meta.rev = 0;
        meta.writeIds = []; // auch eigene frühere Stände gelten jetzt als maßgeblich
        changes = synced = 0;
        progress = false;
        writeMeta();
      },

      // Nur die Zeit ist vergangen
      tick() {
        if (meta) progress = true;
      },

      save({ keepalive = false } = {}) {
        return enqueue(async (still) => {
          if (changes <= synced && !progress) return 'unchanged';
          return upload(still, keepalive);
        });
      },

      // Hat inzwischen ein anderes Gerät weitergebaut?
      check() {
        return enqueue(async (still) => {
          const result = await request(meta.code, 'GET', { rev: meta.rev });
          if (!still()) return 'stale';
          if (result.status === 404) {
            meta.rev = 0;
            return upload(still, false);
          }
          if (result.data.unchanged || result.data.rev === meta.rev) {
            if (changes > synced) return upload(still, false);
            setStatus('saved');
            return 'unchanged';
          }
          const outcome = await reconcile(result.data, still);
          if (outcome === 'keep' || (outcome === 'own' && (changes > synced || progress))) return upload(still, false);
          if (outcome === 'own') setStatus('saved');
          return outcome;
        });
      },

      // Diese Stadt neu online stellen
      async enable() {
        generation++;
        meta = { code: newCode(), rev: 0, writeIds: [], savedAt: null };
        changes = 1;
        synced = 0;
        writeMeta();
        return enqueue((still) => upload(still, false));
      },

      // Stadt zu einem Code abrufen, ohne schon etwas zu ändern
      async fetchCity(code) {
        const result = await request(code, 'GET');
        if (result.status === 404) throw new SyncError('none');
        return result.data;
      },

      // Die abgerufene Stadt übernehmen und ab jetzt abgleichen
      adopt(code, remote) {
        applySave(remote.save);
        generation++;
        meta = { code, rev: remote.rev, writeIds: [], savedAt: remote.savedAt };
        changes = synced = 0;
        progress = false;
        writeMeta();
        setStatus('saved');
      },

      disconnect() {
        generation++;
        meta = null;
        changes = synced = 0;
        progress = false;
        writeMeta();
        setStatus('off');
      }
    };
  }

  const CloudSync = { create, newCode, parseCode, formatCode, META_KEY };

  if (typeof module !== 'undefined' && module.exports) module.exports = CloudSync;
  else root.CloudSync = CloudSync;
})(typeof globalThis !== 'undefined' ? globalThis : this);
