'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const leer = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

test('package.json expone scripts reproducibles de test y check', () => {
  const pkg = JSON.parse(leer('package.json'));

  assert.equal(typeof pkg.scripts?.test, 'string');
  assert.match(pkg.scripts.test, /node\s+--test/);
  assert.equal(typeof pkg.scripts?.check, 'string');
  assert.match(pkg.scripts.check, /npm\s+test/);
  assert.match(pkg.scripts.check, /node\s+--check/);
  const suites = fs.readdirSync(path.join(ROOT, 'tests'))
    .filter((name) => /\.test\.(?:cjs|mjs|js)$/.test(name))
    .sort()
    .map((name) => `tests/${name}`);
  const listed = [...new Set(pkg.scripts.test.match(/tests\/[\w.-]+/g) || [])].sort();
  assert.deepEqual(listed, suites, 'npm test debe incluir cada suite existente exactamente una vez');
});

test('los JSON de la raíz son válidos y mantienen sus claves requeridas', () => {
  const nombres = ['package.json', 'vercel.json', 'metadata.json', 'manifest.webmanifest'];
  for (const nombre of nombres) {
    const value = JSON.parse(leer(nombre));
    assert.equal(typeof value, 'object');
    assert.notEqual(value, null);
  }
  const manifest = JSON.parse(leer('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
});

test('index.html no repite IDs y carga study-core.js antes de app.js', () => {
  const html = leer('index.html');
  const ids = [...html.matchAll(/\bid\s*=\s*(["'])(.*?)\1/g)];
  const seen = new Map();
  for (const match of ids) {
    const id = match[2];
    seen.set(id, (seen.get(id) || 0) + 1);
  }
  assert.deepEqual([...seen].filter(([, count]) => count > 1), [], 'index.html contiene IDs duplicados');

  const core = html.indexOf('<script src="study-core.js"></script>');
  const app = html.indexOf('<script src="app.js"></script>');
  assert.ok(core >= 0, 'debe existir study-core.js');
  assert.ok(app > core, 'study-core.js debe cargarse antes de app.js');
});

test('el HTML y el JavaScript generado no insertan IDs importados en onclick', () => {
  const html = leer('index.html');
  const app = leer('app.js');
  const sources = [['index.html', html], ['app.js', app]];
  for (const [name, source] of sources) {
    assert.doesNotMatch(
      source,
      /onclick\s*=\s*["'][^"']*(?:abrirClase|toggleFavorito)\s*\([^)]*\$\{[^}]*\.id\}/,
      `${name} interpola un ID en un manejador inline`
    );
  }
});

