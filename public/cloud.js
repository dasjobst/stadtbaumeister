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

  // Kennung, mit der der Stand Nummer `rev` in die Vorgeschichte des Online-Stands einging
  function idAt(remote, rev) {
    if (rev === remote.rev) return remote.writeId;
    const earlier = remote.earlier || [];
    return rev < remote.rev ? earlier[earlier.length - (remote.rev - rev)] : undefined;
  }

  class SyncError extends Error {
    constructor(kind) { super(kind); this.kind = kind; }
  }

  /*
   * options:
   *   storage    – wie localStorage
   *   fetch      – wie window.fetch
   *   endpoint   – Adresse der Server-Funktion
   *   getSave()  – aktueller Spielstand als Text
   *   mayUpload() – falsch, solange der Stand auf dem Gerät nicht der richtige ist: dann wird nur gelesen
   *   hasCity() – steht auf dem Gerät eine bebaute Stadt?
   *   applySave(text) – fremden Spielstand übernehmen
   *   resolve(remote) – beide Seiten wurden verändert: liefert 'remote' oder 'local'
   *   onStatus(status), onAdopt(remote)
   */
  function create(options) {
    const { storage, getSave, applySave, resolve } = options;
    const endpoint = options.endpoint || '/api/city';
    const onStatus = options.onStatus || (() => {});
    const mayUpload = options.mayUpload || (() => true);
    const hasCity = options.hasCity || (() => false);
    const onAdopt = options.onAdopt || (() => {});

    // rev und base (dessen Kennung): letzter gemeinsamer Stand. baseCarried: Er kam von hier
    // und enthielt Eingriffe des Spielers. changes/synced zählen diese Eingriffe.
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

    async function request(code, method, { body, rev, base, keepalive } = {}) {
      const query = rev ? `?rev=${rev}${base ? `&base=${base}` : ''}` : '';
      let response;
      try {
        response = await options.fetch(endpoint + query, {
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

    // Ab jetzt gilt dieser Stand (oder keiner) als gemeinsame Grundlage
    function setBase(rev, writeId, carried = false) {
      meta.rev = rev;
      meta.base = writeId;
      meta.baseCarried = carried;
    }

    // Der Server hat einen anderen Stand als erwartet
    async function reconcile(remote, still) {
      if (meta.writeIds.includes(remote.writeId)) {
        // Unser eigener Schreibvorgang, dessen Antwort nie ankam
        setBase(remote.rev, remote.writeId);
        writeMeta();
        return 'own';
      }
      // Als gespeichert gemeldet, aber von einem gleichzeitigen Speichern verdrängt:
      // Die Eingriffe darin sind doch nicht online
      const known = idAt(remote, meta.rev);
      if (meta.base && known && known !== meta.base && meta.baseCarried && changes <= synced) {
        changes = synced + 1;
        writeMeta();
      }
      let choice = 'remote';
      // Ist unbekannt, worauf der Stand hier aufbaut, lässt sich nicht sagen, welcher neuer ist
      const unsure = !meta.rev && hasCity() && getSave() !== remote.save;
      // Wer nicht hochladen darf, übernimmt immer den Online-Stand
      if ((changes > synced || unsure) && mayUpload()) {
        setStatus('conflict');
        choice = await resolve(remote);
        if (!still()) return 'stale';
      }
      if (choice === 'remote') {
        applySave(remote.save); // wirft bei beschädigtem Stand, dann bleibt hier alles beim Alten
        setBase(remote.rev, remote.writeId);
        synced = changes;
        progress = false;
        writeMeta();
        setStatus('saved');
        onAdopt(remote);
        return 'adopted';
      }
      setBase(remote.rev, remote.writeId); // bewusst überschreiben
      writeMeta();
      return 'keep';
    }

    async function upload(still, keepalive, attempt = 0) {
      if (!mayUpload()) {
        setStatus('error');
        return 'held';
      }
      const countedChanges = changes;
      const writeId = newWriteId();
      meta.writeIds = [...meta.writeIds, writeId].slice(-8);
      writeMeta(); // vor dem Senden merken, falls die Seite dabei geschlossen wird
      const baseId = meta.rev ? meta.base : undefined;
      const body = JSON.stringify({ baseRev: meta.rev, baseId, writeId, save: getSave() });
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
        setBase(result.data.rev, writeId, countedChanges > synced);
        meta.savedAt = result.data.savedAt;
        synced = Math.max(synced, countedChanges);
        writeMeta();
        setStatus(changes > synced ? 'pending' : 'saved');
        return 'saved';
      }
      progress = true;
      if (attempt >= 2) throw new SyncError('server');
      if (result.status === 404) {
        setBase(0, null); // Online-Stand fehlt: neu anlegen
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
        setBase(0, null);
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
          const result = await request(meta.code, 'GET', { rev: meta.rev, base: meta.base });
          if (!still()) return 'stale';
          if (result.status === 404) {
            setBase(0, null);
            return upload(still, false);
          }
          const same = result.data.rev === meta.rev && (!meta.base || result.data.writeId === meta.base);
          if (result.data.unchanged || same) {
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
        meta = { code, rev: remote.rev, base: remote.writeId, writeIds: [], savedAt: remote.savedAt };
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
