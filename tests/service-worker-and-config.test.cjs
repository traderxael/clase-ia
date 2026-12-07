'use strict';

// Cobertura de los huecos que quedaban abiertos en el informe del 2026-12-07:
// el service worker, el renderizador de Markdown, el .gitignore y la
// configuracion de despliegue.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const leer = (...partes) => fs.readFileSync(path.join(ROOT, ...partes), 'utf8');

// ───────────────────────── service worker ─────────────────────────

test('el service worker solo cachea los recursos declarados', () => {
  const sw = leer('sw.js');
  assert.match(sw, /const CACHEABLE = new Set\(/, 'debe existir una allowlist de recursos cacheables');
  assert.match(sw, /CACHEABLE\.has\(url\.href\)/, 'solo se cachea lo que esta en la allowlist');
  assert.doesNotMatch(
    sw,
    /res\.ok && url\.origin === self\.location\.origin\)\s*\{\s*const clone/,
    'no debe cachear cualquier respuesta same-origin sin filtrar'
  );
});

test('el service worker no cachea las respuestas de la API', () => {
  const sw = leer('sw.js');
  assert.match(sw, /url\.pathname\.startsWith\('\/api\/'\)/, 'las rutas de API deben quedar fuera de la cache');
  assert.match(sw, /e\.request\.method !== 'GET'/, 'solo se cachean peticiones GET');
});

test('la escritura en cache va dentro de waitUntil y no puede quedar rechazada', () => {
  const sw = leer('sw.js');
  assert.match(sw, /e\.waitUntil\([\s\S]{0,200}caches\.open\(CACHE\)/, 'el put debe ir dentro de waitUntil');
  assert.match(sw, /\.catch\(\(\) => \{\}\)/, 'un error de cuota no debe quedar como promesa rechazada');
});

test('el service worker incluye todos los scripts que la app carga', () => {
  const sw = leer('sw.js');
  const html = leer('index.html');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 4, 'debe haber varios scripts en el HTML');
  for (const script of scripts) {
    assert.ok(sw.includes('./' + script), `el service worker no cachea ${script}`);
  }
});

// ───────────────────────── markdown ─────────────────────────

// Mismo escapado que usa la app (app.js:35).
function escapeHtml(valor) {
  return String(valor == null ? '' : valor)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}


test('md2html neutraliza el HTML incrustado en las notas', () => {
  const app = leer('app.js');
  const inicio = app.indexOf('function md2html');
  assert.ok(inicio >= 0, 'no se encontro md2html');
  const fin = app.indexOf('function inlineMd') < inicio
    ? app.indexOf('function inlineMd')
    : app.indexOf('function ', inicio + 10);
  const codigo = app.slice(inicio, app.indexOf('\n}', inicio) + 2);
  const inline = app.slice(app.indexOf('function inlineMd'), app.indexOf('\n}', app.indexOf('function inlineMd')) + 2);

  const sandbox = { module: { exports: {} }, esc: escapeHtml };
  vm.runInNewContext(inline + '\n' + codigo + '\nmodule.exports = { md2html, inlineMd };', sandbox);
  const { md2html } = sandbox.module.exports;

  const salida = md2html('<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">\n\n**negrita**');
  assert.doesNotMatch(salida, /<script/i, 'no debe dejar pasar un tag script');
  // 'onerror' puede aparecer como texto literal escaped: lo que no puede
  // aparecer es una etiqueta con atributos vivos.
  assert.doesNotMatch(salida, /<[a-z][^>]*onerror/i, 'no debe crear una etiqueta con manejador');
  assert.match(salida, /&lt;img/, 'la etiqueta debe quedar escapada como texto');
  assert.match(salida, /<strong>negrita<\/strong>/, 'el markdown legitimo si debe renderizarse');
});

test('inlineMd no abre la puerta a HTML inyectado', () => {
  const app = leer('app.js');
  const inicio = app.indexOf('function inlineMd');
  const codigo = app.slice(inicio, app.indexOf('\n}', inicio) + 2);
  const sandbox = { module: { exports: {} }, esc: escapeHtml };
  vm.runInNewContext(codigo + '\nmodule.exports = { inlineMd };', sandbox);
  const salida = sandbox.module.exports.inlineMd('texto <img src=x onerror=alert(1)> **b**');
  assert.doesNotMatch(salida, /<img/i, 'inlineMd no debe inyectar etiquetas');
  assert.match(salida, /&lt;img/, 'el contenido debe quedar escapado');
});

// ───────────────────────── gitignore ─────────────────────────

test('el .gitignore cubre los secretos habituales', () => {
  const gitignore = leer('.gitignore');
  for (const patron of ['.env', '*.jks', '*.p12', '*.pem', '*.key', '*.keystore', 'google-services.json']) {
    assert.ok(gitignore.includes(patron), `el .gitignore no cubre ${patron}`);
  }
  // Las plantillas si deben poder versionarse.
  assert.ok(gitignore.includes('!.env.example'), 'los .env.example deben quedar versionables');
  assert.ok(gitignore.includes('!.env.web.example'), 'los .env.web.example deben quedar versionables');
});

// ───────────────────────── despliegue ─────────────────────────

test('los workflows declaran permisos minimos y no interpolan secrets en run', () => {
  for (const archivo of ['web.yml', 'android.yml']) {
    const fuente = leer('.github', 'workflows', archivo);
    assert.match(fuente, /permissions:\s*\n\s*contents: read/, `${archivo} debe declarar permissions`);
    const runs = [...fuente.matchAll(/run:[\s\S]*?(?=\n\s*- name:|\n\s*uses:|$)/g)];
    for (const bloque of runs) {
      assert.doesNotMatch(
        bloque[0],
        /\$\{\{\s*secrets\./,
        `${archivo}: un secret no debe interpolarse dentro de run:, pasalo por env:`
      );
    }
  }
});

test('el build de Android no incrusta la clave real de Gemini', () => {
  const android = leer('.github', 'workflows', 'android.yml');
  assert.doesNotMatch(
    android,
    /echo "GEMINI_API_KEY=\$\{\{\s*secrets\.GEMINI_API_KEY\s*\}\}"/,
    'la clave real no debe escribirse en el .env del build'
  );
  assert.match(android, /GEMINI_API_KEY=PLACEHOLDER/, 'el build debe usar un marcador de posicion');
  assert.match(android, /pull_request/, 'Android CI debe correr tambien en pull_request');
});

test('el wrapper de Gradle fija la version y verifica la distribucion', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'gradlew')), 'falta gradlew');
  assert.ok(fs.existsSync(path.join(ROOT, 'gradlew.bat')), 'falta gradlew.bat');
  const props = leer('gradle', 'wrapper', 'gradle-wrapper.properties');
  assert.match(props, /distributionUrl=.*gradle-9\.3\.1-bin\.zip/, 'el wrapper debe fijar la version de Gradle');
  assert.match(props, /distributionSha256Sum=[0-9a-f]{64}/, 'la distribucion debe ir con checksum');
});

test('el wrapper JAR se descarga con checksum verificado, no se versiona a ciegas', () => {
  const instalador = leer('gradle', 'wrapper', 'instalar-wrapper.sh');
  assert.match(instalador, /WRAPPER_SHA256="[0-9a-f]{64}"/, 'el instalador debe fijar el checksum del JAR');
  assert.match(instalador, /sha256sum/, 'el instalador debe verificar el checksum');
  assert.match(instalador, /exit 1/, 'debe fallar si el checksum no coincide');
  // El JAR es binario y aqui se versiona texto: se ignora en git.
  assert.match(leer('.gitignore'), /gradle\/wrapper\/gradle-wrapper\.jar/);
});

test('la API declara su tipo de modulo para que Node no adivine', () => {
  const apiPkg = JSON.parse(leer('api', 'package.json'));
  assert.equal(apiPkg.type, 'module', 'api/ debe declarar type=module');
  const root = JSON.parse(leer('package.json'));
  assert.equal(root.type, undefined, 'la raiz no debe forzar type=module: los tests usan require');
});

test('el lockfile esta versionado', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'package-lock.json')), 'falta package-lock.json');
  const lock = JSON.parse(leer('package-lock.json'));
  assert.ok(lock.lockfileVersion >= 2, 'el lockfile debe tener version 2 o superior');
});
