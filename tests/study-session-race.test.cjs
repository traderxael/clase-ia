'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const leer = (nombre) => fs.readFileSync(path.join(ROOT, nombre), 'utf8');
const appSource = leer('app.js');
const study = require(path.join(ROOT, 'study-core.js'));

// ─────────────────────────────────────────────────────────────
// Harness minimo: monta app.js en un vm con un DOM simulado y
// un IndexedDB simulado, exponiendo las funciones de estudio.
// ─────────────────────────────────────────────────────────────
function elemento(selector) {
  const clases = new Set();
  const el = {
    selector,
    hidden: false,
    disabled: false,
    innerHTML: '',
    textContent: '',
    value: '',
    className: '',
    dataset: {},
    attributes: {},
    style: {},
    checked: false,
    classList: {
      add(...n) { n.forEach((x) => clases.add(x)); },
      remove(...n) { n.forEach((x) => clases.delete(x)); },
      toggle(n, a) { if (a) clases.add(n); else clases.delete(n); },
      contains(n) { return clases.has(n); }
    },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() {},
    removeChild() {},
    setAttribute(k, v) { this.attributes[k] = v; },
    getAttribute(k) { return this.attributes[k]; },
    focus() {},
    click() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
  };
  return el;
}

function montar(registros = []) {
  const nodes = new Map();
  const modoButtons = new Map();
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Promise,
    Error,
    isNaN,
    isFinite,
    parseInt,
    parseFloat,
    encodeURIComponent,
    decodeURIComponent,
    crypto: require('node:crypto').webcrypto,
    Blob: class { constructor() { this.size = 0; } },
    FileReader: class { readAsText() {} addEventListener() {} },
    navigator: { clipboard: { writeText: async () => {} }, mediaDevices: { getUserMedia: async () => null }, serviceWorker: { register: async () => ({}) } },
    location: { href: 'http://localhost/', protocol: 'https:' },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    indexedDB: null,
    document: {
      body: elemento('body'),
      documentElement: elemento('html'),
      getElementById(id) {
        if (!nodes.has(id)) nodes.set(id, elemento('#' + id));
        return nodes.get(id);
      },
      querySelector(sel) {
        const id = String(sel).replace(/^#/, '');
        return nodes.get(id) || elemento(sel);
      },
      querySelectorAll(sel) {
        if (String(sel).includes('data-modo')) {
          return ['flashcard', 'multiple-choice', 'true-false', 'cloze', 'short-answer'].map((m) => {
            if (!modoButtons.has(m)) modoButtons.set(m, elemento('.modo-' + m));
            return modoButtons.get(m);
          });
        }
        return [];
      },
      createElement: (tag) => elemento(tag),
      addEventListener() {},
      removeEventListener() {}
    },
    alert() {},
    confirm() { return true; },
    prompt() { return null; }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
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

  const api = vm.runInContext(`({
    startStudySession,
    renderStudyDashboard,
    finishStudySession,
    normalizarRegistro
  })`, contexto);

  return { api, contexto, nodes, escrituras, get: (id) => contexto.document.getElementById(id) };
}

function claseConMaterial(id = 'clase-carrera') {
  return {
    id,
    titulo: 'Clase para carrera',
    fecha: '2026-10-01T10:00:00.000Z',
    duracion: 600000,
    segmentos: [],
    transcripcion: '',
    flashcards: [
      { frente: 'Uno', reverso: '1', explicacion: 'e1' },
      { frente: 'Dos', reverso: '2', explicacion: 'e2' }
    ],
    quiz: [
      { pregunta: 'P1', opciones: ['Verdadero', 'Falso'], correcta: 0, explicacion: 'e' },
      { pregunta: 'P2', opciones: ['Verdadero', 'Falso'], correcta: 1, explicacion: 'e' }
    ],
    preguntas_examen: [],
    completar_huecos: [{ frase: 'A ____ B', respuesta: 'X' }],
    respuestas_cortas: [{ pregunta: 'Corta', respuesta: 'Y' }],
    errores_comunes: [],
    resumen: 'R',
    puntos_clave: ['k'],
    conceptos: [],
    notas_md: '',
    materia: 'Q',
    favorito: false,
    marcas: [],
    dominio: { quizMejor: null, quizHistorial: [], tarjetasSabidas: [] },
    materialVersion: 1,
    materialFingerprint: '',
    studyState: {},
    studySessions: []
  };
}

// ─────────────────────────────────────────────────────────────
test('doble inicio de sesion: el segundo intento no pisa la sesion en curso', async () => {
  const registros = [claseConMaterial()];
  const { api, contexto, get } = montar(registros);

  const boton = get('study-start');
  assert.equal(boton.disabled, false, 'precondicion: el boton arranca habilitado');

  // Dos pulsaciones casi simultaneas, como pasaria con doble toque
  // o haciendo clic mientras la cola aun se esta leyendo.
  const p1 = api.startStudySession('mixto');
  const p2 = api.startStudySession('mixto');
  await Promise.all([p1, p2]);

  const sesion = vm.runInContext('studySession', contexto);
  assert.ok(sesion, 'debe quedar una sesion activa');
  assert.equal(
    sesion.completed,
    false,
    'la sesion resultante no debe estar marcada como completada'
  );
  assert.ok(
    sesion.queue.length > 0,
    'la sesion debe conservar su cola de actividades'
  );
});

test('el boton de empezar se bloquea mientras se arma la sesion', async () => {
  const registros = [claseConMaterial()];
  const { api, get } = montar(registros);
  const boton = get('study-start');

  // Lanzamos sin await para observar el estado DURANTE el armado.
  const enCurso = api.startStudySession('mixto');
  assert.equal(
    boton.disabled,
    true,
    'el boton debe quedar deshabilitado mientras se lee la cola'
  );
  await enCurso;
  assert.equal(boton.disabled, true, 'y seguir deshabilitado con la sesion abierta');
});

test('el boton de empezar se rehabilita cuando la sesion termina o se abandona', async () => {
  const registros = [claseConMaterial()];
  const { api, contexto, get } = montar(registros);
  const boton = get('study-start');

  await api.startStudySession('mixto');
  assert.equal(boton.disabled, true, 'con la sesion abierta el boton esta bloqueado');

  // Abandonar la sesion debe devolver el control al usuario.
  vm.runInContext('abandonStudySession()', contexto);
  await new Promise((r) => setTimeout(r, 20));
  await api.renderStudyDashboard();

  assert.equal(
    boton.disabled,
    false,
    'tras abandonar, el usuario debe poder volver a empezar'
  );
});