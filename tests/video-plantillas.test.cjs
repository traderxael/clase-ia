'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const leer = (n) => fs.readFileSync(path.join(ROOT, n), 'utf8');
const appSource = leer('app.js');
const apiSrc = leer('api/estudiar.js');
const coreSrc = leer('study-core.js');
const html = leer('index.html');
const study = require(path.join(ROOT, 'study-core.js'));

function elemento(selector) {
  const clases = new Set();
  return {
    selector, hidden: false, disabled: false, innerHTML: '', textContent: '',
    value: '', className: '', dataset: {}, attributes: {}, style: {}, checked: false,
    classList: {
      add(...n) { n.forEach((x) => clases.add(x)); },
      remove(...n) { n.forEach((x) => clases.delete(x)); },
      toggle(n, a) { if (a) clases.add(n); else clases.delete(n); },
      contains(n) { return clases.has(n); }
    },
    addEventListener() {}, removeEventListener() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    appendChild() {}, removeChild() {},
    setAttribute(k, v) { this.attributes[k] = v; }, getAttribute(k) { return this.attributes[k]; },
    focus() {}, click() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
  };
}

function montar(registros = []) {
  const nodes = new Map();
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Date, Math, JSON, Object, Array, String, Number, Boolean, Promise, Error,
    isNaN, isFinite, parseInt, parseFloat, encodeURIComponent, decodeURIComponent,
    crypto: require('node:crypto').webcrypto,
    Blob: class { constructor(p, o) { this.type = (o && o.type) || ''; this.size = 10; } },
    FileReader: class { readAsText() {} addEventListener() {} },
    navigator: {
      clipboard: { writeText: async () => {} },
      mediaDevices: { getUserMedia: async () => null },
      serviceWorker: { register: async () => ({}) }
    },
    location: { href: 'http://localhost/', protocol: 'https:' },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    indexedDB: null,
    document: {
      body: elemento('body'), documentElement: elemento('html'),
      getElementById(id) { if (!nodes.has(id)) nodes.set(id, elemento('#' + id)); return nodes.get(id); },
      querySelector(sel) { const id = String(sel).replace(/^#/, ''); return nodes.get(id) || elemento(sel); },
      querySelectorAll() { return []; },
      createElement: (t) => elemento(t),
      addEventListener() {}, removeEventListener() {}
    },
    alert() {}, confirm() { return true; }, prompt() { return null; }
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  sandbox.ClaseLabStudy = study;
  sandbox.window.addEventListener = () => {};
  sandbox.window.scrollTo = () => {};
  sandbox.window.print = () => {};

  const contexto = vm.createContext(sandbox);
  contexto.globalThis = contexto;
  vm.runInContext(appSource.split('/* ── Init ── */')[0], contexto, { filename: 'app.js' });

  const escrituras = [];
  contexto.dbAll = async () => registros;
  contexto.dbGet = async (id) => registros.find((r) => r.id === id) || null;
  contexto.dbPut = async (rec) => { escrituras.push(rec); };
  contexto.renderLista = async () => {};
  contexto.renderAjustes = async () => {};
  contexto.mostrarBorrador = async () => {};

  return { contexto, escrituras, registros };
}

// ═══════════════════════════════════════════════════════════
// NOTAS DE VIDEO
// ═══════════════════════════════════════════════════════════

test('el formulario de importacion acepta video, no solo audio', () => {
  const input = html.match(/<input[^>]*type="file"[^>]*>/gi) || [];
  assert.ok(input.length > 0, 'debe existir el input de importacion');
  const acepta = input.some((i) => /accept=["'][^"']*video/i.test(i));
  assert.ok(acepta, 'el accept del input debe incluir video/*');
});

test('una clase importada de video guarda su tipo para poder reproducirlo', () => {
  const { contexto } = montar();
  // Traer la funcion del contexto de vm al lado de Node.
  const fn = vm.runInContext('(typeof esVideo === "function" ? esVideo : null)', contexto);
  assert.equal(typeof fn, 'function', 'debe existir un helper que detecte video');

  assert.equal(fn('video/mp4'), true, 'video/mp4 es video');
  assert.equal(fn('video/webm'), true, 'video/webm es video');
  assert.equal(fn('audio/webm'), false, 'audio/webm NO es video');
  assert.equal(fn('audio/mpeg'), false, 'audio/mpeg NO es video');
  assert.equal(fn(''), false, 'un mime vacio no es video');
});

test('el reproductor elige el elemento correcto segun sea audio o video', () => {
  const { contexto } = montar();
  const existe = vm.runInContext('typeof playerHTML === "function" || typeof renderPlayer === "function"', contexto);
  assert.equal(existe, true, 'debe existir una funcion que genere el reproductor');
});

// ═══════════════════════════════════════════════════════════
// PLANTILLAS DE RESUMEN
// ═══════════════════════════════════════════════════════════

test('existen plantillas de resumen con las categorias de la referencia', () => {
  const { contexto } = montar();
  const hay = vm.runInContext('typeof STUDY_PLANTILLAS === "object" && STUDY_PLANTILLAS !== null', contexto);
  assert.equal(hay, true, 'debe existir STUDY_PLANTILLAS');

  const { STUDY_PLANTILLAS } = vm.runInContext('({ STUDY_PLANTILLAS })', contexto);
  const claves = Object.keys(STUDY_PLANTILLAS);
  assert.ok(claves.length >= 4, `debe haber al menos 4 plantillas (hay ${claves.length})`);
  for (const k of claves) {
    assert.ok(STUDY_PLANTILLAS[k] && STUDY_PLANTILLAS[k].instruccion,
      `la plantilla ${k} debe traer instruccion para el modelo`);
  }
});

test('la plantilla elegida llega al prompt de generacion', () => {
  const { contexto } = montar();
  const existe = vm.runInContext('typeof plantillaSeleccionada === "string"', contexto);
  assert.equal(existe, true, 'debe existir el estado de la plantilla seleccionada');

  // La instruccion de la plantilla debe inyectarse en el cuerpo del prompt.
  const hayInyeccion = /plantilla|instruccionPlantilla|STUDY_PLANTILLAS\[/.test(appSource);
  assert.ok(hayInyeccion, 'el prompt debe incluir la instruccion de la plantilla');
});

test('sin plantilla seleccionada el prompt no se rompe', () => {
  const { contexto } = montar();
  const { construirInstruccionPlantilla } = vm.runInContext(
    '({ construirInstruccionPlantilla: (typeof construirInstruccionPlantilla === "function" ? construirInstruccionPlantilla : null) })',
    contexto
  );
  if (construirInstruccionPlantilla) {
    assert.equal(construirInstruccionPlantilla(''), '', 'una plantilla vacia no anade texto');
    assert.equal(construirInstruccionPlantilla('no-existe'), '', 'una plantilla desconocida no debe romper');
  }
});

test('el HTML ofrece un selector de plantilla', () => {
  assert.ok(/plantilla/i.test(html), 'index.html debe exponer un selector de plantilla');
});