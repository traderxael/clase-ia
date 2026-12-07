'use strict';

// Rendimiento (Fase 4 del plan del 2026-12-07).
//
// El hallazgo original: studyState() escribia en localStorage en cada LECTURA.
// Como subjectId(), subjectById() y recordsForSubject() la llaman por fila,
// un unico renderPlan() con 50 registros hacia unas 1000 escrituras sincronas,
// cada una bloqueando el hilo principal.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const leer = (...partes) => fs.readFileSync(path.join(ROOT, ...partes), 'utf8');

// Extrae una funcion completa por posicion, equilibrando llaves.
function extraerFunciones(fuente, nombres) {
  let salida = '';
  for (const nombre of nombres) {
    const patron = new RegExp('(?:async\\s+)?function\\s+' + nombre + '\\s*\\(');
    const inicio = fuente.search(patron);
    if (inicio < 0) continue;
    const llave = fuente.indexOf('{', inicio);
    let profundidad = 0;
    for (let i = llave; i < fuente.length; i++) {
      if (fuente[i] === '{') profundidad++;
      else if (fuente[i] === '}') {
        profundidad--;
        if (profundidad === 0) { salida += fuente.slice(inicio, i + 1) + '\n'; break; }
      }
    }
  }
  return salida;
}

function cargarPlan() {
  const fuente = leer('study-plan.js');
  const codigo = 'let studyCache = null;\n' + extraerFunciones(fuente, [
    'studyLoad', 'studySave', 'studyState', 'subjectId', 'subjectById',
    'recordsForSubject', 'guideForSubject', 'progresoGuia'
  ]);
  let escrituras = 0;
  let lecturas = 0;
  const store = new Map();
  const localStorage = {
    getItem(k) { lecturas++; return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { escrituras++; store.set(k, v); },
    removeItem(k) { store.delete(k); }
  };
  const sandbox = {
    module: { exports: {} },
    localStorage,
    console, JSON, Object, Array, String, Number, Math, Date, Set, Map, RegExp, Boolean,
    esc: (s) => String(s == null ? '' : s),
    SUBJECT_SEED: [], SCHEDULE_SEED: [], COURSE_INFO: { nombre: '4 medio' }, STUDY_KEY: 'k'
  };
  vm.runInNewContext(codigo + '\nmodule.exports = { studyState, guideForSubject, recordsForSubject };', sandbox, { filename: 'plan.js' });
  return { api: sandbox.module.exports, store, contadores: () => ({ escrituras, lecturas }) };
}

test('el estado del plan no se escribe en cada lectura', () => {
  const { api, store, contadores } = cargarPlan();
  store.set('k', JSON.stringify({
    curso: { nombre: '4 medio' },
    materias: Array.from({ length: 6 }, (_, i) => ({ id: 'm' + i, nombre: 'M' + i, emoji: 'X', color: '#fff', profesor: 'P' })),
    horario: Array.from({ length: 12 }, (_, i) => ({ id: 'h' + i, dia: 'Lunes', materia: 'M' + (i % 6), profesor: 'P', observaciones: '', bloques: [{ numero: 1, hora: 'B5' }] })),
    guia: {}
  }));

  // Primera llamada: normaliza y persiste una vez.
  const state = api.studyState();
  const trasNormalizar = contadores().escrituras;
  assert.ok(trasNormalizar <= 2, `la normalizacion inicial no deberia escribir mas de 2 veces, hizo ${trasNormalizar}`);

  // A partir de ahi, un render con 50 registros no debe escribir nada.
  const antes = contadores().escrituras;
  const filas = Array.from({ length: 50 }, (_, i) => ({ id: 'c' + i, materia: 'M' + (i % 6), materiaId: 'm' + (i % 6) }));
  for (const materia of state.materias) {
    api.guideForSubject(state, materia, api.recordsForSubject(filas, materia));
    api.guideForSubject(state, materia, api.recordsForSubject(filas, materia));
  }
  const escrituras = contadores().escrituras - antes;
  assert.ok(escrituras === 0, `un render no debe escribir en localStorage, escribio ${escrituras}`);
});

test('la lista lee la base una sola vez y sin los Blobs de audio', () => {
  const app = leer('app.js');
  const lista = app.slice(app.indexOf('async function renderLista()'), app.indexOf('async function manejarClickLista'));
  assert.ok(lista, 'no se encontro renderLista');
  const llamadas = (lista.match(/dbAll\(/g) || []).length;
  assert.equal(llamadas, 1, `renderLista debe leer la base una vez, la lee ${llamadas}`);
  assert.match(lista, /conAudio: false/, 'la lista no debe traer los Blobs de audio');
  assert.doesNotMatch(lista, /await dbAll\(\)\)\.length/, 'no debe haber una segunda lectura para el total');
});

test('dbAll puede omitir los Blobs de audio y conserva el conteo', () => {
  const app = leer('app.js');
  const dbAll = app.slice(app.indexOf('function dbAll('), app.indexOf('function dbGet('));
  assert.ok(dbAll, 'no se encontro dbAll');
  assert.match(dbAll, /conAudio/, 'dbAll debe aceptar la opcion conAudio');
  assert.match(dbAll, /segmentosCount/, 'debe conservar el conteo de segmentos');
});

test('las busquedas usan rebote para no re-renderizar en cada tecla', () => {
  const app = leer('app.js');
  assert.match(app, /function buscarClases\(\)/, 'debe existir la busqueda con rebote de la lista');
  assert.match(app, /function buscarEnTextoDebounced\(\)/, 'debe existir la busqueda con rebote del texto');
  assert.match(app, /setTimeout\([\s\S]{0,120}renderLista/, 'la lista debe esperar antes de renderizar');
  assert.match(app, /setTimeout\([\s\S]{0,120}buscarEnTexto/, 'el texto debe esperar antes de buscar');

  const html = leer('index.html');
  assert.match(html, /data-accion="buscarClases"/, 'el input de clases usa la accion con rebote');
  assert.match(html, /data-accion="buscarEnTextoDebounced"/, 'el input de texto usa la accion con rebote');
});
