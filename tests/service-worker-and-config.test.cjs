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

test('los parches de CI llevan las correcciones de seguridad de los workflows', () => {
  // La integracion de GitHub no puede escribir .github/workflows/*: GitHub lo
  // restringe al permiso `workflows`. Las correcciones van como parche en
  // docs/ci-patches/ y estos tests las verifican, para que no se pierdan ni
  // se apliquen a medias.
  const android = leer('docs', 'ci-patches', 'android.yml.patch');
  const web = leer('docs', 'ci-patches', 'web.yml.patch');

  assert.match(android, /^\+  pull_request:/m, 'android.yml debe validar los pull requests');
  assert.match(android, /^\+permissions:/m, 'android.yml debe declarar permisos minimos');
  assert.match(android, /^\+  contents: read$/m, 'los permisos deben limitarse a lectura');
  assert.match(android, /DEBUG_KEYSTORE_BASE64: \$\{\{ secrets\.DEBUG_KEYSTORE_BASE64 \}\}/,
    'los secrets deben pasar por env:');
  assert.match(android, /^\+.*GEMINI_API_KEY=PLACEHOLDER_CI_BUILD/m,
    'el build no debe usar la clave real de Gemini');
  assert.match(android, /^-.*GEMINI_API_KEY=\$\{\{ secrets\.GEMINI_API_KEY \}\}/m,
    'el parche debe eliminar la clave real del .env del build');
  assert.match(android, /^\+.*Verify the real key is not embedded/m,
    'el build debe verificar que la clave no quede dentro del APK');

  assert.match(web, /^\+permissions:/m, 'web.yml debe declarar permisos minimos');
  assert.match(web, /^\+.*run: npm ci$/m, 'web.yml debe instalar con npm ci');
  assert.match(web, /^\+.*run: npm run lint$/m, 'web.yml debe ejecutar el lint');
  assert.match(web, /^\+.*run: npm run check$/m, 'web.yml debe ejecutar la verificacion completa');
});

test('los workflows del repo no interpolan secrets dentro de run:', () => {
  // Los workflows actuales todavia interpolan secrets porque la integracion de
  // GitHub no puede escribir en .github/workflows/* (GitHub lo restringe al
  // permiso `workflows`). Sus correcciones van en docs/ci-patches/ y las
  // verifica el test anterior.
  //
  // Aqui solo se exige el estado final: cuando un workflow ya tenga el bloque
  // permissions, es que el parche se aplico y entonces ningun secret puede
  // interpolarse dentro de run:.
  for (const archivo of ['web.yml', 'android.yml']) {
    const fuente = leer('.github', 'workflows', archivo);
    const yaActualizado = /permissions:\s*\n\s*contents: read/.test(fuente);
    if (!yaActualizado) continue;

    const runs = [...fuente.matchAll(/run:[\s\S]*?(?=\n\s*- name:|\n\s*uses:|$)/g)];
    const inseguros = runs
      .filter((bloque) => /\$\{\{\s*secrets\./.test(bloque[0]))
      .map((bloque) => bloque[0].trim().split('\n')[0]);
    assert.deepEqual(
      inseguros,
      [],
      archivo + ': hay secrets interpolados en run: aunque el workflow ya declara permissions.'
    );
  }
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
  const serverPkg = JSON.parse(leer('server', 'package.json'));
  assert.equal(serverPkg.type, 'module', 'server/ debe declarar type=module');
  const root = JSON.parse(leer('package.json'));
  assert.equal(root.type, undefined, 'la raiz no debe forzar type=module: los tests usan require');
});

test('vercel.json no asigna la misma cabecera dos veces a una ruta', () => {
  // Vercel aplica los bloques de headers en orden y el ultimo que define una
  // clave gana. Con el patron /(.*).(js|css) el service worker recibia dos
  // Cache-Control (no-cache y must-revalidate) y se quedaba con el que no
  // queria. Se comprueba con el mismo parser de rutas que usa Vercel.
  const cfg = JSON.parse(leer('vercel.json'));
  const rutas = ['/', '/index.html', '/app.js', '/sw.js', '/styles.css', '/theme-boot.js',
    '/icons/icon-192.png', '/manifest.webmanifest', '/api/estudiar', '/sub/carpeta.js'];

  // Mismo parser que usa Vercel (path-to-regexp). Se toma del paquete
  // oficial si esta disponible; si no, se replica la conversion basica.
  let sourceToRegex;
  try {
    ({ sourceToRegex } = require('@vercel/routing-utils'));
  } catch {
    sourceToRegex = (patron) => ({ src: String(patron)
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\\\*/g, '.*') });
  }
  const coincide = (patron, ruta) => {
    const src = sourceToRegex(patron, { sensitive: false }).src;
    return new RegExp(src).test(ruta);
  };

  for (const ruta of rutas) {
    const porClave = {};
    for (const bloque of cfg.headers) {
      if (!coincide(bloque.source, ruta)) continue;
      for (const h of bloque.headers) (porClave[h.key] = porClave[h.key] || []).push(h.value);
    }
    for (const [clave, valores] of Object.entries(porClave)) {
      assert.equal(
        valores.length,
        1,
        `la ruta ${ruta} recibe ${clave} ${valores.length} veces: ${valores.join(' | ')}`
      );
    }
  }
});

test('api/ declara type=module para que Vercel no compile los entrypoints a CommonJS', () => {
  // Vercel usa el package.json MAS CERCANO al archivo fuente para decidir el
  // tipo de modulo. Sin el en api/, Vercel compila el ESM a CommonJS y la
  // funcion falla al invocarse (500 FUNCTION_INVOCATION_FAILED).
  const apiPkg = JSON.parse(leer('api', 'package.json'));
  assert.equal(apiPkg.type, 'module', 'api/package.json debe declarar type=module');
  const serverPkg = JSON.parse(leer('server', 'package.json'));
  assert.equal(serverPkg.type, 'module', 'server/package.json debe declarar type=module');
});

test('api/ solo contiene entrypoints: los auxiliares viven fuera', () => {
  // Vercel crea una funcion serverless por cada archivo fuente en api/. Si los
  // modulos auxiliares estuvieran ahi, quedarian expuestos en rutas publicas
  // (/api/credenciales, /api/errores...) que devuelven 500 y ensucian el
  // despliegue. Vercel recomienda: utilities fuera de api/.
  const enApi = fs.readdirSync(path.join(ROOT, 'api')).filter((n) => !n.startsWith('.'));
  assert.deepEqual(
    enApi.sort(),
    ['estudiar.js', 'package.json', 'transcribe.js'],
    'api/ debe contener solo los entrypoints de los endpoints y su package.json'
  );
  for (const auxiliar of ['credenciales.mjs', 'errores.mjs', 'http-guard.mjs', 'study-contract.mjs']) {
    assert.ok(
      fs.existsSync(path.join(ROOT, 'server', auxiliar)),
      `el auxiliar ${auxiliar} debe estar en server/`
    );
  }
});

test('el lockfile esta versionado', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'package-lock.json')), 'falta package-lock.json');
  const lock = JSON.parse(leer('package-lock.json'));
  assert.ok(lock.lockfileVersion >= 2, 'el lockfile debe tener version 2 o superior');
});
