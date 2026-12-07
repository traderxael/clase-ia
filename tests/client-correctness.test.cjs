'use strict';

// Correccion del cliente (Fase 3 del plan del 2026-12-07).
//
// Estos tests fijan el comportamiento que antes fallaba en silencio:
//   - un render obsoleto no puede dejar la vista mostrando la clase equivocada
//   - generarEstudio siempre restaura la interfaz, incluso si falla el refresco
//   - una transcripcion fallida no deja la clase en 'transcribiendo' para siempre
//   - dbPut no resuelve hasta que la transaccion confirma
//   - un bitrate corrupto no produce una duracion de segmento NaN

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const leerApp = () => fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');

// Extrae el cuerpo de una funcion equilibando llaves, para no cortar en el
// primer cierre.
function cuerpo(nombre, fuente = leerApp()) {
  const patron = new RegExp('(?:async\\s+)?function\\s+' + nombre + '\\s*\\(');
  const inicio = fuente.search(patron);
  if (inicio < 0) return '';
  const llave = fuente.indexOf('{', inicio);
  let profundidad = 0;
  for (let i = llave; i < fuente.length; i++) {
    if (fuente[i] === '{') profundidad++;
    else if (fuente[i] === '}') {
      profundidad--;
      if (profundidad === 0) return fuente.slice(llave, i + 1);
    }
  }
  return '';
}

test('renderDetalle descarta un render obsoleto tras abrir otra clase', () => {
  const app = leerApp();
  assert.match(app, /let detalleToken = 0;/, 'debe existir un token de secuencia');
  const render = cuerpo('renderDetalle');
  assert.ok(render, 'no se encontró renderDetalle');
  assert.match(render, /token !== detalleToken/, 'debe comprobar el token antes de escribir el DOM');
  assert.match(render, /idSolicitado !== claseAbiertaId/, 'debe comprobar tambien el id solicitado');

  // La comprobacion debe ocurrir despues de cada await que precede al DOM.
  const parteAsync = render.slice(render.indexOf('await dbGet'));
  assert.ok(parteAsync.includes('token !== detalleToken'), 'la comprobacion va despues del await de la carga');
});

test('abrirClase invalida el render en curso', () => {
  const app = leerApp();
  const abrir = cuerpo('abrirClase');
  assert.match(abrir, /detalleToken \+= 1;/, 'abrirClase debe invalidar el token anterior');
});

test('generarEstudio restaura la interfaz en el finally', () => {
  const app = leerApp();
  const generar = cuerpo('generarEstudio');
  assert.ok(generar, 'no se encontró generarEstudio');
  assert.match(generar, /finally \{/, 'debe tener un bloque finally');
  // El limpiado debe estar DENTRO del finally, no despues del try/catch.
  const parteFinally = generar.slice(generar.indexOf('finally {'));
  assert.match(parteFinally, /ocupadoIA = false;/, 'ocupadoIA se libera en el finally');
  assert.match(parteFinally, /prog\.hidden = true;/, 'la barra de progreso se oculta en el finally');
  // Y el refresco no debe propagar el error: se muestra un aviso.
  assert.match(parteFinally, /try \{/, 'el refresco final debe protegerse');
  assert.match(parteFinally, /catch/, 'el error del refresco se captura');
});

test('una transcripcion fallida no deja la clase en transcribiendo para siempre', () => {
  const app = leerApp();
  const transcribir = cuerpo('transcribirClase');
  assert.ok(transcribir, 'no se encontró transcribirClase');
  const parteCatch = transcribir.slice(transcribir.indexOf('catch (e)'));
  assert.doesNotMatch(
    parteCatch,
    /rec\.estado = 'transcribiendo';/,
    'el catch ya no debe dejar el estado en transcribiendo'
  );
  assert.match(
    parteCatch,
    /rec\.estado = rec\.transcripcion \? 'transcrita' : 'grabada';/,
    'debe restaurar el estado segun lo transcrito'
  );
});

test('dbPut y dbDel resuelven al confirmar la transaccion, no al responder la peticion', () => {
  const app = leerApp();
  for (const nombre of ['dbPut', 'dbDel']) {
    const fn = cuerpo(nombre);
    assert.ok(fn, `no se encontró ${nombre}`);
    assert.match(fn, /tx\.oncomplete = \(\) => resolve\(\);/, `${nombre} debe resolver en oncomplete`);
    assert.match(fn, /tx\.onabort/, `${nombre} debe rechazar si la transaccion aborta`);
    assert.doesNotMatch(fn, /req\.onsuccess = \(\) => resolve/, `${nombre} ya no debe resolver en onsuccess de la peticion`);
  }
});

test('openDB avisa cuando otra pestana bloquea la apertura', () => {
  const app = leerApp();
  const abrir = cuerpo('openDB');
  assert.ok(abrir, 'no se encontró openDB');
  assert.match(abrir, /req\.onblocked/, 'debe detectar el bloqueo por otra pestana');
  assert.match(abrir, /onversionchange/, 'debe liberar la version para que otra pestana pueda subir');
});

test('un bitrate corrupto no produce una duracion de segmento invalida', () => {
  const app = leerApp();
  const getBitrate = cuerpo('getBitrate');
  const segmentMs = cuerpo('segmentMsPara');
  assert.match(getBitrate, /BITRATES_VALIDOS\.includes/, 'getBitrate debe validar el rango');
  assert.match(segmentMs, /Number\.isFinite\(bitrate\) && bitrate > 0/, 'segmentMsPara debe protegerse de un valor no numerico');

  // Comprobacion funcional con los valores reales del codigo. Se toman los
  // bloques completos por posicion: getBitrate tiene un return temprano que
  // el extractor por llaves cortaria de forma incorrecta.
  const fuenteApp = leerApp();
  const desde = fuenteApp.indexOf('const BITRATES_VALIDOS');
  const hasta = fuenteApp.indexOf('function segmentMsPara');
  assert.ok(desde >= 0 && hasta > desde, 'no se encontró el bloque de bitrate');
  const finSegmentMs = fuenteApp.indexOf('\n}', fuenteApp.indexOf('return Math.min', hasta)) + 2;
  const fuente = fuenteApp.slice(desde, finSegmentMs);
  const sandbox = { module: { exports: {} }, localStorage: { getItem: () => 'abc' } };
  const vm = require('node:vm');
  vm.runInNewContext(fuente + '\nmodule.exports = { getBitrate, segmentMsPara };', sandbox);
  const { getBitrate: leer, segmentMsPara: calcular } = sandbox.module.exports;
  const tasa = leer();
  assert.equal(tasa, 48000, 'un bitrate corrupto vuelve al valor por defecto');
  assert.ok(Number.isFinite(calcular(tasa)), 'la duracion del segmento debe ser un numero');
  assert.ok(calcular(tasa) >= 60000, 'y debe respetar el minimo de un minuto');
});
