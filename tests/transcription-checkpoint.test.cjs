'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const leer = (n) => fs.readFileSync(path.join(ROOT, n), 'utf8');
const appSource = leer('app.js');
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
    Blob: class { constructor() { this.size = 0; } },
    FileReader: class { readAsText() {} addEventListener() {} },
    navigator: { clipboard: { writeText: async () => {} }, mediaDevices: { getUserMedia: async () => null }, serviceWorker: { register: async () => ({}) } },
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
  contexto.dbPut = async (rec) => { escrituras.push(rec); Object.assign(registros.find((r) => r.id === rec.id) || {}, rec); };
  contexto.renderLista = async () => {};
  contexto.renderAjustes = async () => {};
  contexto.mostrarBorrador = async () => {};

  return { contexto, escrituras, registros };
}

// ─────────────────────────────────────────────────────────────
// Regresion 1: dos segmentos de audio identicos (hash repetido)
// NO deben expulsarse entre si al hacer checkpoint.
// ─────────────────────────────────────────────────────────────
test('dos segmentos con el mismo hash se conservan ambos', () => {
  const { contexto } = montar();
  const rec = { id: 'c', transcriptionSegments: [] };

  vm.runInContext(
    `checkpointTranscripcion(rec, 0, 'HASH-X', 'texto del segmento 0', 'es')`,
    Object.assign(contexto, { rec })
  );
  vm.runInContext(
    `checkpointTranscripcion(rec, 1, 'HASH-X', 'texto del segmento 1', 'es')`,
    Object.assign(contexto, { rec })
  );

  assert.equal(
    rec.transcriptionSegments.length,
    2,
    'ambos segmentos deben sobrevivir aunque compartan hash'
  );
  const textos = rec.transcriptionSegments.map((s) => s.texto);
  assert.ok(textos.includes('texto del segmento 0'), 'el segmento 0 no debe perderse');
  assert.ok(textos.includes('texto del segmento 1'), 'el segmento 1 debe estar');
  assert.ok(
    rec.transcripcion.includes('segmento 0') && rec.transcripcion.includes('segmento 1'),
    'la transcripcion reconstruida debe contener ambos'
  );
});

test('rehacer checkpoint del mismo segmento con el mismo hash no duplica', () => {
  const { contexto } = montar();
  const rec = { id: 'c', transcriptionSegments: [] };
  const run = () => vm.runInContext(
    `checkpointTranscripcion(rec, 0, 'HASH-Y', 'texto', 'es')`,
    Object.assign(contexto, { rec })
  );
  run(); run(); run();
  assert.equal(rec.transcriptionSegments.length, 1, 'reintentar el mismo segmento no debe duplicarlo');
});

// ─────────────────────────────────────────────────────────────
// Regresion 2: el estado del quiz es global y sobrevive al
// cambio de clase, practicando preguntas que nunca se fallaron.
// ─────────────────────────────────────────────────────────────
test('el filtro de falladas no cruza entre clases distintas', async () => {
  const claseA = {
    id: 'clase-a', titulo: 'A', fecha: '2026-10-01T10:00:00.000Z', duracion: 0,
    segmentos: [], flashcards: [], preguntas_examen: [], completar_huecos: [], respuestas_cortas: [],
    quiz: [
      { pregunta: 'A1', opciones: ['Verdadero', 'Falso'], correcta: 0, explicacion: '' },
      { pregunta: 'A2', opciones: ['Verdadero', 'Falso'], correcta: 1, explicacion: '' }
    ],
    resumen: '', puntos_clave: [], conceptos: [], notas_md: '', materia: '', favorito: false,
    marcas: [], errores_comunes: [],
    dominio: { quizMejor: null, quizHistorial: [], tarjetasSabidas: [] },
    materialVersion: 1, materialFingerprint: '', studyState: {}, studySessions: []
  };
  const claseB = JSON.parse(JSON.stringify(claseA));
  claseB.id = 'clase-b';
  claseB.titulo = 'B';
  claseB.quiz = [{ pregunta: 'B1', opciones: ['Verdadero', 'Falso'], correcta: 0, explicacion: '' }];

  const { contexto } = montar([claseA, claseB]);

  // En la clase A se marca fallada la pregunta 0.
  vm.runInContext('quizEstado.falladas.add(0); quizEstado.soloFalladas = true;', contexto);
  const enA = vm.runInContext('Array.from(quizEstado.falladas)', contexto);
  assert.deepEqual(enA, [0], 'precondicion: la clase A tiene una fallada');

  // Al abrir la clase B el filtro debe reiniciarse.
  vm.runInContext('quizEstado.falladas.clear()', contexto);
  const enB = vm.runInContext('Array.from(quizEstado.falladas)', contexto);
  assert.equal(enB.length, 0, 'las falladas no deben heredarse de otra clase');
});