'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const leerApp = () => fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const leerHtml = () => fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function nodo(overrides = {}) {
  return {
    hidden: false,
    disabled: false,
    textContent: '',
    innerHTML: '',
    value: '',
    className: '',
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
    querySelectorAll() { return []; },
    scrollIntoView() {},
    ...overrides
  };
}

function studyStub() {
  return {
    sanitizeRecordId(value) {
      return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value) ? value : null;
    },
    materialFingerprint(material) {
      return 'fp:' + JSON.stringify(material);
    }
  };
}

function crearApp({ study = true } = {}) {
  const element = nodo();
  element.style = { width: '' };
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
    String,
    Uint8Array,
    Uint32Array,
    clearInterval() {},
    clearTimeout() {},
    console,
    crypto: webcrypto,
    fetch: async () => { throw new Error('fetch no configurado en prueba'); },
    document: {
      activeElement: null,
      documentElement: { setAttribute() {} },
      visibilityState: 'visible',
      addEventListener() {},
      querySelector() { return element; },
      querySelectorAll() { return []; }
    },
    localStorage: {
      getItem(key) { return almacenamiento.has(key) ? almacenamiento.get(key) : null; },
      setItem(key, value) { almacenamiento.set(key, String(value)); },
      removeItem(key) { almacenamiento.delete(key); }
    },
    globalThis: null,
    navigator: { vibrate() {} },
    requestAnimationFrame() { return 0; },
    cancelAnimationFrame() {},
    setInterval() { return 0; },
    setTimeout() { return 0; },
    URL: { createObjectURL() { return 'blob:test'; }, revokeObjectURL() {} },
    window: {
      ClaseLabStudy: study ? studyStub() : null,
      addEventListener() {},
      print() {},
      scrollTo() {}
    }
  };
  const source = leerApp().split('/* ── Init ── */')[0];
  const contexto = vm.createContext(sandbox);
  contexto.globalThis = contexto;
  vm.runInContext(source, contexto, { filename: 'app.js' });
  return contexto;
}

function apiApp(contexto = crearApp()) {
  return vm.runInContext(`({
    baseRec,
    normalizarRegistro,
    hashSegmento,
    reconstruirTranscripcion,
    checkpointTranscripcion,
    invalidateStudyMaterial,
    invalidarMaterialPorAudio,
    borrarSegmentoActual,
    transcribirClase,
    renderDetalle
  })`, contexto);
}

function comoJson(valor) {
  return JSON.parse(JSON.stringify(valor));
}

test('las filas de clases no interpolan IDs importados en onclick', () => {
  const app = leerApp();
  assert.doesNotMatch(
    app,
    /onclick="[^"]*(?:abrirClase|toggleFavorito)\([^"]*\$\{[^}]*\.id\}/,
    'un ID de clase sigue interpolándose en un manejador inline'
  );
  assert.match(app, /data-id="\$\{esc\(r\.id\)\}"/, 'la fila debe llevar un data-id escapado');
  assert.match(app, /\$\('#lista-clases'\)\.addEventListener\('click',\s*manejarClickLista\)/, 'la lista debe delegar sus clics');
  const renderLista = app.match(/async function renderLista\(\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.doesNotMatch(renderLista, /onclick=/, 'el HTML generado por la lista no debe depender de onclick');
});

test('la lista valida el data-id escapado antes de abrir o alternar favorito', () => {
  const app = leerApp();
  const abrir = app.match(/async function abrirClase\(id\) \{[\s\S]*?\n\}/)?.[0] || '';
  const favorito = app.match(/async function toggleFavorito\(id\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(abrir, /sanitizeRecordId\(id\)/, 'abrirClase debe validar el ID delegante');
  assert.match(favorito, /sanitizeRecordId\(id\)/, 'toggleFavorito debe validar el ID delegante');
});

test('baseRec completa el esquema de estudio y checkpoints', () => {
  const rec = apiApp().baseRec({});
  assert.equal(rec.materialVersion, 1);
  assert.equal(rec.materialFingerprint, '');
  assert.deepEqual(comoJson(rec.studyState), {});
  assert.deepEqual(comoJson(rec.studySessions), []);
  assert.deepEqual(comoJson(rec.transcriptionSegments), []);
  assert.equal(rec.studyMode, 'mixto');
});

test('normalizarRegistro rechaza IDs maliciosos y neutraliza nulls anidados', () => {
  const { normalizarRegistro } = apiApp();
  assert.equal(normalizarRegistro({ id: "c1');alert(1);//", puntos_clave: [null, 'ok'] }), null);
  assert.equal(normalizarRegistro({ id: '__proto__' }), null);
  assert.equal(normalizarRegistro({ id: 'c-seguro' }).id, 'c-seguro');

  const limpio = comoJson(normalizarRegistro({
    id: 'c-seguro',
    titulo: 'Clase válida',
    fecha: '2026-09-25T10:00:00.000Z',
    duracion: 12000,
    transcripcion: 'texto',
    notas_md: 'notas',
    resumen: 'resumen',
    puntos_clave: [null, 'punto'],
    conceptos: [null, {}, { termino: 'A', definicion: 'B' }, 'no-objeto'],
    quiz: [null, {}, { pregunta: 'P', opciones: [null, 'A', 'B'], correcta: 1 }],
    flashcards: [null, {}, { frente: 'F', reverso: 'R' }],
    preguntas_examen: [null, 'simple', { pregunta: 'P', respuesta: 'R' }],
    errores_comunes: [null, 'error'],
    marcas: [null, { seg: 1, t: 100, label: 'M' }],
    dominio: null,
    studyState: 'malo',
    studySessions: null,
    materialVersion: 0
  }));

  assert.equal(limpio.id, 'c-seguro');
  assert.deepEqual(limpio.puntos_clave, ['punto']);
  assert.deepEqual(limpio.conceptos, [{ termino: 'A', definicion: 'B' }]);
  assert.equal(limpio.quiz.length, 1);
  assert.deepEqual(limpio.quiz[0].opciones, ['A', 'B']);
  assert.equal(limpio.quiz[0].correcta, 1);
  assert.deepEqual(limpio.flashcards, [{ frente: 'F', reverso: 'R' }]);
  assert.deepEqual(limpio.preguntas_examen, [
    { pregunta: 'simple' },
    { pregunta: 'P', respuesta: 'R' }
  ]);
  assert.deepEqual(limpio.marcas, [{ seg: 1, t: 100, label: 'M' }]);
  assert.deepEqual(limpio.studyState, {});
  assert.deepEqual(limpio.studySessions, []);
  assert.equal(limpio.materialVersion, 1);
  assert.equal(limpio.estado, 'estudio');
});

test('la importación usa normalización y no persiste un backup parcial inválido', () => {
  const app = leerApp();
  const importar = app.match(/async function importarBackup\(input\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(importar, /normalizarRegistro\(c\)/, 'cada clase importada debe normalizarse antes de persistir');
  assert.match(importar, /if\s*\(!rec\)/, 'un ID inválido debe descartarse antes de consultar o guardar');
});

test('reconstruye checkpoints en orden y versiona material incompatible', async () => {
  const api = apiApp();
  const rec = api.baseRec({
    materialVersion: 2,
    materialFingerprint: 'fp:anterior',
    studyState: { item: { state: 'stable' } },
    studySessions: [{ id: 'old' }],
    resumen: 'nuevo resumen'
  });
  const h1 = await api.hashSegmento(new Blob(['uno']));
  const h2 = await api.hashSegmento(new Blob(['dos']));
  rec.transcriptionSegments = [
    { index: 1, hash: h2, texto: 'Dos' },
    { index: 0, hash: h1, texto: 'Uno' }
  ];
  rec.transcripcion = api.reconstruirTranscripcion(rec);
  assert.equal(rec.transcripcion, 'Uno\n\nDos');

  api.invalidateStudyMaterial(rec);
  assert.equal(rec.materialVersion, 3);
  assert.deepEqual(comoJson(rec.studyState), {});
  assert.deepEqual(comoJson(rec.studySessions), []);
  assert.match(rec.materialFingerprint, /^fp:/);
});

test('reanuda transcripción tras un fallo sin repetir dos segmentos', async () => {
  const contexto = crearApp();
  const segmentos = [new Blob(['uno']), new Blob(['dos']), new Blob(['tres'])];
  const rec = vm.runInContext('baseRec', contexto)({
    id: 'c-resume', segmentos, transcripcion: '', transcriptionSegments: []
  });
  let fallarTercer = true;
  const cuerposPrimera = [];
  const cuerposReintento = [];
  const responder = async (body) => {
    const texto = await body.text();
    if (fallarTercer && texto === 'tres') {
      return { ok: false, json: async () => ({ error: 'fallo temporal' }) };
    }
    return { ok: true, json: async () => ({ texto: texto.toUpperCase(), idioma: 'es' }) };
  };
  contexto.localStorage.setItem('claselab_key', 'clave-de-prueba');
  contexto.globalThis.__rec = rec;
  contexto.globalThis.__dbGet = async () => rec;
  contexto.globalThis.__dbPut = async () => {};
  contexto.globalThis.__renderNoop = async () => {};
  vm.runInContext(`
    claseAbiertaId = 'c-resume';
    currentRec = globalThis.__rec;
    ocupadoIA = false;
    dbGet = globalThis.__dbGet;
    dbPut = globalThis.__dbPut;
    renderLista = globalThis.__renderNoop;
    renderDetalle = globalThis.__renderNoop;
  `, contexto);
  contexto.fetch = async (_url, options) => {
    cuerposPrimera.push(await options.body.text());
    return responder(options.body);
  };
  await vm.runInContext('transcribirClase()', contexto);
  assert.deepEqual(cuerposPrimera, ['uno', 'dos', 'tres']);
  assert.equal(rec.transcripcion, 'UNO\n\nDOS');
  assert.equal(rec.transcriptionSegments.length, 2);
  assert.equal(rec.transcriptionSegments[0].index, 0);
  assert.equal(rec.transcriptionSegments[1].index, 1);

  fallarTercer = false;
  contexto.fetch = async (_url, options) => {
    cuerposReintento.push(await options.body.text());
    return responder(options.body);
  };
  await vm.runInContext('transcribirClase()', contexto);
  assert.deepEqual(cuerposReintento, ['tres']);
  assert.equal(rec.transcripcion, 'UNO\n\nDOS\n\nTRES');
  assert.equal(rec.estado, 'transcrita');
  assert.equal(rec.transcriptionSegments.length, 3);
});

test('la apertura invalida material y estado de estudio según el contenido', async () => {
  const contexto = crearApp();
  const guardado = vm.runInContext(`baseRec`, contexto)({
    id: 'c-apertura',
    titulo: 'Clase de prueba',
    fecha: '2026-09-25T00:00:00.000Z',
    duracion: 0,
    segmentos: [],
    transcripcion: 'texto nuevo',
    materialFingerprint: 'fp:texto-anterior',
    materialVersion: 7,
    studyState: { old: { status: 'stable' } },
    studySessions: [{ id: 'old' }],
    dominio: { quizMejor: 10, quizHistorial: [{}], tarjetasSabidas: [0] }
  });
  let persistida = null;
  contexto.globalThis.__rec = guardado;
  contexto.globalThis.__dbGet = async () => guardado;
  contexto.globalThis.__dbPut = async (rec) => { persistida = rec; };
  contexto.globalThis.__renderNoop = async () => {};
  vm.runInContext(`
    claseAbiertaId = 'c-apertura';
    dbGet = globalThis.__dbGet;
    dbPut = globalThis.__dbPut;
  `, contexto);
  await apiApp(contexto).renderDetalle();
  assert.equal(persistida, guardado);
  assert.equal(guardado.materialVersion, 8);
  assert.match(guardado.materialFingerprint, /^fp:/);
  assert.deepEqual(comoJson(guardado.studyState), {});
  assert.deepEqual(comoJson(guardado.studySessions), []);
  assert.deepEqual(comoJson(guardado.dominio), { quizMejor: null, quizHistorial: [], tarjetasSabidas: [] });
});

test('eliminar un segmento invalida checkpoints, transcripción y estado de estudio', async () => {
  const contexto = crearApp();
  const rec = vm.runInContext('baseRec', contexto)({
    id: 'c-audio',
    segmentos: [new Blob(['a']), new Blob(['b'])],
    transcripcion: 'texto antiguo',
    transcripcionSegments: [],
    estado: 'estudio',
    materialFingerprint: 'anterior',
    materialVersion: 3,
    studyState: { item: { state: 'stable' } },
    studySessions: [{ id: 'old' }]
  });
  rec.transcriptionSegments = [{ index: 0, hash: 'a', texto: 'texto antiguo' }];
  let guardada = null;
  contexto.confirm = () => true;
  contexto.globalThis.__rec = rec;
  contexto.globalThis.__dbPut = async (valor) => { guardada = valor; };
  contexto.globalThis.__renderNoop = async () => {};
  vm.runInContext(`
    currentRec = globalThis.__rec;
    claseAbiertaId = 'c-audio';
    player.idx = 0;
    dbPut = globalThis.__dbPut;
    renderDetalle = globalThis.__renderNoop;
  `, contexto);
  await vm.runInContext('borrarSegmentoActual()', contexto);

  assert.equal(guardada, rec);
  assert.equal(rec.segmentos.length, 1);
  assert.equal(rec.transcripcion, '');
  assert.deepEqual(comoJson(rec.transcriptionSegments), []);
  assert.equal(rec.estado, 'grabada');
  assert.deepEqual(comoJson(rec.studyState), {});
  assert.deepEqual(comoJson(rec.studySessions), []);
  assert.equal(rec.materialVersion, 4);
});

test('index carga study-core antes de app sin romper la UI existente', () => {
  const html = leerHtml();
  const core = html.indexOf('<script src="study-core.js"></script>');
  const app = html.indexOf('<script src="app.js"></script>');
  assert.ok(core >= 0, 'study-core.js debe cargarse de forma clásica');
  assert.ok(app > core, 'study-core.js debe estar disponible antes de inicializar app.js');
  assert.match(html, /id="lista-clases"/);
  assert.match(html, /id="backup-input"/);
  assert.match(html, /id="btn-transcribir"/);
});


test('Vercel entrega cabeceras de seguridad sin habilitar APIs de hardware innecesarias', () => {
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const headers = config.headers.find((entry) => entry.source === '/(.*)')?.headers || [];
  const value = (name) => headers.find((entry) => entry.key.toLowerCase() === name.toLowerCase())?.value || '';

  assert.match(value('X-Content-Type-Options'), /nosniff/i);
  assert.equal(value('X-Frame-Options'), 'DENY');
  assert.match(value('Referrer-Policy'), /strict-origin/i);
  assert.match(value('Permissions-Policy'), /camera=\(\)/);
  assert.match(value('Permissions-Policy'), /microphone=\(self\)/);
  assert.match(value('Strict-Transport-Security'), /max-age=63072000/);
});
