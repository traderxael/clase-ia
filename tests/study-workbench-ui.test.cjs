'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const leer = (nombre) => fs.readFileSync(path.join(ROOT, nombre), 'utf8');
const appSource = leer('app.js');
const html = leer('index.html');
const css = leer('styles.css');
const sw = leer('sw.js');
const study = require(path.join(ROOT, 'study-core.js'));

function elemento(selector) {
  const clases = new Set();
  const listeners = {};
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
    classList: {
      add(...names) { names.forEach((name) => clases.add(name)); },
      remove(...names) { names.forEach((name) => clases.delete(name)); },
      toggle(name, activo) { if (activo) clases.add(name); else clases.delete(name); },
      contains(name) { return clases.has(name); }
    },
    addEventListener(tipo, fn) { listeners[tipo] = fn; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() {},
    remove() {},
    focus() {},
    scrollIntoView() {},
    setAttribute(name, value) { this.attributes[name] = value; },
    getAttribute(name) { return this.attributes[name] || null; },
    closest() { return null; }
  };
  return el;
}

function crearHarness(registros) {
  const nodes = new Map();
  const modoButtons = ['mixto', 'flashcard', 'multiple-choice', 'true-false', 'cloze', 'short-answer']
    .map((mode) => {
      const button = elemento(`[data-study-mode="${mode}"]`);
      button.dataset.studyMode = mode;
      return button;
    });
  const get = (selector) => {
    if (!nodes.has(selector)) nodes.set(selector, elemento(selector));
    return nodes.get(selector);
  };
  get('#study-answer-options').selected = get('#study-answer-selected');

  const document = {
    activeElement: null,
    documentElement: { setAttribute() {} },
    visibilityState: 'visible',
    addEventListener() {},
    querySelector(selector) { return get(selector); },
    querySelectorAll(selector) {
      if (selector === '[data-study-mode]') return modoButtons;
      return [];
    }
  };
  const almacenamiento = new Map();
  const sandbox = {
    Array,
    ArrayBuffer,
    ArrayBufferView: typeof ArrayBufferView === 'undefined' ? undefined : ArrayBufferView,
    Blob,
    Boolean,
    Date,
    Error,
    JSON,
    Math,
    Number,
    Object,
    Promise,
    RegExp,
    Set,
    String,
    Uint8Array,
    Uint32Array,
    clearInterval() {},
    clearTimeout() {},
    confirm: () => true,
    console,
    crypto: webcrypto,
    document,
    fetch: async () => { throw new Error('La UI de estudio no debe llamar a la red'); },
    indexedDB: {},
    localStorage: {
      getItem(key) { return almacenamiento.has(key) ? almacenamiento.get(key) : null; },
      setItem(key, value) { almacenamiento.set(key, String(value)); },
      removeItem(key) { almacenamiento.delete(key); }
    },
    navigator: { vibrate() {} },
    requestAnimationFrame() { return 0; },
    cancelAnimationFrame() {},
    setInterval() { return 0; },
    setTimeout() { return 0; },
    URL: { createObjectURL() { return 'blob:test'; }, revokeObjectURL() {} },
    window: null
  };
  sandbox.window = sandbox;
  sandbox.window.ClaseLabStudy = study;
  sandbox.window.addEventListener = () => {};
  sandbox.window.scrollTo = () => {};
  sandbox.window.print = () => {};
  sandbox.globalThis = null;
  const contexto = vm.createContext(sandbox);
  contexto.globalThis = contexto;
  vm.runInContext(appSource.split('/* ── Init ── */')[0], contexto, { filename: 'app.js' });

  const escrituras = [];
  const dbAll = async () => registros;
  const dbGet = async (id) => registros.find((rec) => rec.id === id) || null;
  const dbPut = async (rec) => { escrituras.push(rec); };
  contexto.dbAll = dbAll;
  contexto.dbGet = dbGet;
  contexto.dbPut = dbPut;
  contexto.renderLista = async () => {};
  contexto.renderAjustes = async () => {};
  contexto.mostrarBorrador = async () => {};

  const api = vm.runInContext(`({
    normalizarRegistro,
    renderStudyDashboard,
    startStudySession,
    renderStudyItem,
    submitStudyAnswer,
    submitStudySelfAssessment,
    advanceStudySession,
    finishStudySession,
    abandonStudySession
  })`, contexto);

  return { api, contexto, nodes, modoButtons, escrituras, get };
}

function claseConCincoModos(id = 'clase-1') {
  return {
    id,
    titulo: 'Clase de estudio',
    fecha: '2026-09-25T10:00:00.000Z',
    duracion: 900000,
    segmentos: [],
    flashcards: [{
      frente: '<svg onload=alert(1)> ¿Qué es flashcard?',
      reverso: 'Una <b>tarjeta</b> & reverso',
      explicacion: 'Explicación <script>alert(1)</script>'
    }],
    quiz: [
      { pregunta: 'Opción <img src=x>', opciones: ['Respuesta <b>A</b>', 'Respuesta "B"'], correcta: 1, explicacion: 'La B & segura' },
      { tipo: 'vf', pregunta: 'Verdadero <b>o</b> falso', opciones: ['Verdadero', 'Falso'], correcta: 0, explicacion: 'Es verdadero' }
    ],
    preguntas_examen: [],
    completar_huecos: [{ frase: 'La Tierra gira alrededor del ____.', respuesta: 'Sol', explicacion: 'Es el astro central' }],
    respuestas_cortas: [{ pregunta: '¿Qué es la memoria de trabajo?', respuesta: 'memoria de trabajo', explicacion: 'Almacena información a corto plazo' }],
    studyState: {},
    studySessions: []
  };
}

test('la PWA incluye dashboard, seis filtros, panel de sesión y controles de feedback', () => {
  assert.match(html, /<section id="view-estudio" class="view">/);
  assert.match(html, /id="study-dashboard"/);
  assert.match(html, /id="study-session-panel"/);
  assert.match(html, /id="study-item"/);
  assert.match(html, /id="study-feedback"/);
  assert.match(html, /id="study-expected-answer"/);
  assert.match(html, /id="study-explanation"/);
  assert.match(html, /id="study-self-assessment"/);
  assert.match(html, /id="study-abandon"/);
  for (const mode of ['mixto', 'flashcard', 'multiple-choice', 'true-false', 'cloze', 'short-answer']) {
    assert.match(html, new RegExp(`data-study-mode="${mode}"`), `falta el filtro ${mode}`);
  }
  assert.match(html, /id="nav-estudio"[^>]*>[\s\S]*?Estudiar/);
  assert.match(css, /\.study-session-panel\s*\{/);
  assert.match(css, /@media\s*\(max-width:/);
  assert.match(sw, /const CACHE = 'claselab-v4';/);
  assert.match(sw, /'\.\/study-core\.js'/);
});

test('app.js implementa el flujo de trabajo y conserva las funciones requeridas', () => {
  for (const name of [
    'renderStudyDashboard', 'startStudySession', 'renderStudyItem',
    'submitStudyAnswer', 'finishStudySession', 'abandonStudySession'
  ]) {
    assert.match(appSource, new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`), `falta ${name}`);
  }
  assert.match(appSource, /core\.buildStudyQueue\s*\(/, 'la cola debe salir de registros persistidos');
  assert.match(appSource, /core\.recordReview\s*\(/, 'cada resultado debe usar el scheduler por actividad');
  assert.match(appSource, /rec\.completar_huecos\s*=\s*d\.completar_huecos\s*\|\|\s*\[\]/);
  assert.match(appSource, /rec\.respuestas_cortas\s*=\s*d\.respuestas_cortas\s*\|\|\s*\[\]/);
});

test('el dashboard usa la cola real, muestra los cinco modos y escapa contenido importado', async () => {
  const registros = [claseConCincoModos()];
  const h = crearHarness(registros);
  await h.api.renderStudyDashboard();

  const dashboard = h.get('#study-dashboard').innerHTML;
  assert.match(dashboard, /5/);
  assert.doesNotMatch(dashboard, /<script/i);
  assert.doesNotMatch(dashboard, /onclick=/i, 'el contenido importado no debe generar manejadores inline');

  const controles = {
    mixto: /pregunta|flashcard/i,
    flashcard: /revelar|voltear/i,
    'multiple-choice': /type="radio"|type='radio'/i,
    'true-false': /type="radio"|type='radio'/i
  };
  for (const mode of Object.keys(controles)) {
    await h.api.startStudySession(mode);
    const htmlItem = h.get('#study-item').innerHTML + h.get('#study-answer-options').innerHTML;
    assert.match(htmlItem, controles[mode], `falta el control de ${mode}`);
    assert.doesNotMatch(htmlItem, /<svg|<script/i, `${mode} no debe insertar HTML importado`);
    h.api.abandonStudySession();
  }
  for (const mode of ['cloze', 'short-answer']) {
    await h.api.startStudySession(mode);
    assert.equal(h.get('#study-answer-input').hidden, false, `falta el control de ${mode}`);
    h.api.abandonStudySession();
  }
});

test('respuesta corta y flashcard exigen autoevaluación explícita cuando corresponde', async () => {
  const registros = [claseConCincoModos('clase-auto')];
  const h = crearHarness(registros);

  await h.api.startStudySession('flashcard');
  await h.api.submitStudyAnswer();
  assert.equal(h.get('#study-self-assessment').hidden, false);
  assert.equal(registros[0].studyState['clase-auto:flashcard:0'], undefined, 'revelar no debe contar como resultado');
  await h.api.submitStudySelfAssessment(true);
  assert.equal(registros[0].studyState['clase-auto:flashcard:0'].reviewCount, 1);
  assert.match(h.get('#study-expected-answer').textContent, /tarjeta/i);
  assert.match(h.get('#study-explanation').textContent, /Explicación/);
  h.api.abandonStudySession();

  await h.api.startStudySession('short-answer');
  h.get('#study-answer-input').value = 'Un concepto Monitor';
  await h.api.submitStudyAnswer();
  assert.equal(h.get('#study-self-assessment').hidden, false, 'una respuesta corta dudosa debe pedir autoevaluación');
  assert.equal(registros[0].studyState['clase-auto:short-answer:0'], undefined);
  await h.api.submitStudySelfAssessment(false);
  assert.equal(registros[0].studyState['clase-auto:short-answer:0'].status, 'weak');
});

test('persiste el resultado antes de avanzar y finalizar guarda una sola sesión completada', async () => {
  const registros = [claseConCincoModos('clase-final')];
  const h = crearHarness(registros);
  await h.api.startStudySession('multiple-choice');
  h.contexto.globalThis.__selectedStudyOption = { value: '1' };
  h.contexto.document.querySelector = (selector) => {
    if (selector === 'input[name="study-option"]:checked') return h.contexto.globalThis.__selectedStudyOption;
    return h.get(selector);
  };
  await h.api.submitStudyAnswer();

  const estado = registros[0].studyState['clase-final:quiz:0'];
  assert.equal(estado.reviewCount, 1);
  assert.equal(estado.status, 'learning');
  assert.equal(registros[0].studySessions.length, 0, 'responder no completa prematuramente la sesión');

  await h.api.advanceStudySession();
  assert.equal(registros[0].studySessions.length, 1);
  assert.equal(registros[0].studySessions[0].completed, true);
  assert.equal(registros[0].studySessions[0].answered, 1);
  assert.equal(registros[0].studySessions[0].correct, 1);

  await h.api.startStudySession('true-false');
  const antes = registros[0].studySessions.length;
  h.api.abandonStudySession();
  assert.equal(registros[0].studySessions.length, antes, 'abandonar no debe añadir una sesión completada');
});

test('no permite marcar como completada una sesión antes de responder toda la cola', async () => {
  const registros = [claseConCincoModos('clase-incompleta')];
  const h = crearHarness(registros);
  await h.api.startStudySession('multiple-choice');
  await h.api.finishStudySession();
  assert.equal(registros[0].studySessions.length, 0, 'no debe completar una sesión iniciada');
});

test('no habilita avanzar si el resultado no se pudo persistir', async () => {
  const registros = [claseConCincoModos('clase-sin-db')];
  const h = crearHarness(registros);
  await h.api.startStudySession('multiple-choice');
  h.contexto.globalThis.__selectedStudyOption = { value: '1' };
  h.contexto.document.querySelector = (selector) => {
    if (selector === 'input[name="study-option"]:checked') return h.contexto.globalThis.__selectedStudyOption;
    return h.get(selector);
  };
  h.contexto.dbGet = async () => null;
  await h.api.submitStudyAnswer();
  assert.equal(h.get('#study-next').hidden, true, 'no debe avanzar sin guardar el resultado');
  assert.equal(registros[0].studySessions.length, 0);
});

test('normalizarRegistro conserva y acota los materiales de huecos y respuesta corta', () => {
  const h = crearHarness([]);
  const normalizada = JSON.parse(JSON.stringify(h.api.normalizarRegistro({
    id: 'clase-importada',
    titulo: 'Segura',
    flashcards: [],
    quiz: [],
    completar_huecos: [
      null,
      { frase: 'Frase', respuesta: 'Respuesta', explicacion: 'Porque sí' },
      { frase: '', respuesta: 'oculta' }
    ],
    respuestas_cortas: [
      null,
      { pregunta: 'Pregunta', respuesta: 'Respuesta corta', explicacion: 'Detalle' },
      { pregunta: '', respuesta: 'oculta' }
    ]
  })));
  assert.deepEqual(normalizada.completar_huecos, [
    { frase: 'Frase', respuesta: 'Respuesta', explicacion: 'Porque sí' }
  ]);
  assert.deepEqual(normalizada.respuestas_cortas, [
    { pregunta: 'Pregunta', respuesta: 'Respuesta corta', explicacion: 'Detalle' }
  ]);
});
