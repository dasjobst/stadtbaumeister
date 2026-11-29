/* Prüft den Quelltext auf Fehler, die erst beim Spielen auftreten würden */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
// Kommt mit den Netlify-Paketen
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const files = [
  ...fs.readdirSync(path.join(root, 'public')).filter((f) => f.endsWith('.js')).map((f) => `public/${f}`),
  ...fs.readdirSync(path.join(root, 'netlify/functions')).map((f) => `netlify/functions/${f}`)
];

let failed = 0;
function test(title, fn) {
  try { fn(); console.log(`ok    ${title}`); }
  catch (e) { failed++; console.log(`FEHLT ${title}\n      ${e.message.split('\n').join('\n      ')}`); }
}

// Etwa eine Zuweisung an eine Konstante: Sie stürzt erst ab, wenn die Zeile wirklich läuft
test('Keine Datei enthält Stellen, die sicher abstürzen oder offensichtlich falsch sind', () => {
  const found = [];
  for (const file of files) {
    const { warnings } = esbuild.transformSync(fs.readFileSync(path.join(root, file), 'utf8'),
      { loader: file.endsWith('.mts') ? 'ts' : 'js', logLevel: 'silent' });
    for (const w of warnings) found.push(`${file}:${w.location ? w.location.line : '?'} ${w.text}`);
  }
  assert.ok(files.length > 20, `nur ${files.length} Dateien geprüft`);
  assert.strictEqual(found.length, 0, found.join('\n'));
});

process.exitCode = failed ? 1 : 0;
