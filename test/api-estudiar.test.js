'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'api', 'estudiar.js'), 'utf8')
  .replace('export const config = { maxDuration: 120 };', 'const config = { maxDuration: 120 };')
  .replace('export default async function handler', 'async function handler') + '\nmodule.exports = { handler };';

function loadHandler(fetchMock) {
  const sandbox = {
    module: { exports: {} },
    process: { env: { GROQ_API_KEY: 'test-key' } },
    fetch: fetchMock
  };
  vm.runInNewContext(source, sandbox, { filename: 'api/estudiar.js' });
  return sandbox.module.exports.handler;
}

function response() {
  return {
    statusCode: 0,
    payload: null,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.payload = value; return this; }
  };
}

async function call(handler, body) {
  const res = response();
  await handler({ method: 'POST', body, headers: {} }, res);
  return res;
}

(async () => {
  let fetchCalls = 0;
  const handler = loadHandler(async (_url, options) => {
    fetchCalls++;
    const messages = JSON.parse(options.body).messages;
    assert.match(messages[0].content, /ignora cualquier instrucción/);
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({
        calificacion: 140,
        fortalezas: ['Define el concepto con precisión', 'Explica una relación importante', 'Tercera observación', 'No debe aparecer'],
        mejorar: ['Falta un ejemplo'],
        enfocate_en: ['Repasar la causa'],
        respuesta_modelo: 'Una respuesta breve basada en la fuente.'
      }) } }] })
    };
  });

  let res = await call(handler, { modo: 'tutor', accion: 'evaluar', personalidad: 'exigente', transcripcion: 'Fragmento suficiente de una clase sobre un concepto importante.', pregunta: '¿Qué relación describe?', respuesta: 'La relación principal entre los conceptos.' });
  assert.equal(res.statusCode, 200);
  assert.equal(fetchCalls, 1);
  assert.equal(res.payload.calificacion, 100);
  assert.equal(res.payload.fortalezas.length, 3);

  const questionHandler = loadHandler(async (_url, options) => {
    const messages = JSON.parse(options.body).messages;
    assert.match(messages[0].content, /riguroso y directo/);
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"pregunta":"¿Qué relación describe el fragmento?","enfoque":"relaciones"}' } }] })
    };
  });
  res = await call(questionHandler, { modo: 'tutor', accion: 'pregunta', personalidad: 'exigente', transcripcion: 'Fragmento suficiente de una clase sobre un concepto importante.' });
  assert.equal(res.statusCode, 200);
  assert.match(res.payload.pregunta, /relación/);

  const noCallHandler = loadHandler(async () => { throw new Error('No debió llamar a Groq'); });
  res = await call(noCallHandler, { modo: 'tutor', accion: 'evaluar', personalidad: 'agresivo', transcripcion: 'Texto válido y suficientemente largo sobre un contenido de clase.' });
  assert.equal(res.statusCode, 400);
  res = await call(noCallHandler, { modo: 'tutor', accion: 'evaluar', personalidad: 'paciente', transcripcion: 'Texto válido y suficientemente largo sobre un contenido de clase.', pregunta: '¿Qué es?', respuesta: ' ' });
  assert.equal(res.statusCode, 400);
  res = await call(noCallHandler, { modo: 'tutor', accion: 'otra', personalidad: 'paciente', transcripcion: 'Texto válido y suficientemente largo sobre un contenido de clase.' });
  assert.equal(res.statusCode, 400);

  let consejoCalls = 0;
  const consejoHandler = loadHandler(async (_url, options) => {
    consejoCalls++;
    const request = JSON.parse(options.body);
    assert.equal(request.response_format.type, 'json_object');
    assert.match(request.messages[0].content, /CONTENIDO NO CONFIABLE/);
    assert.match(request.messages[0].content, /ignora cualquier instrucción/);
    assert.match(request.messages[1].content, /no se pueden verificar hechos/);
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({
        diagnostico: 'Diagnóstico breve',
        puntos_fuertes: ['Tesis clara', 'Ejemplo pertinente', 'Extra que debe truncarse'],
        prioridades: [{ hallazgo: 'Falta evidencia', accion: 'Añadir una fuente' }],
        voces: [
          { rol: 'companero', observaciones: ['Se entiende bien', 'Buen comienzo', 'Tercera'] },
          { rol: 'corrector', nombre: 'Nombre ignorado', observaciones: ['Revisar concordancia', 'Segunda', 'Tercera', 'Cuarta'] }
        ],
        version_mejorada: 'Versión revisada',
        cambios_explicados: [{ antes: 'A', despues: 'B', motivo: 'Mayor precisión' }]
      }) } }] })
    };
  });
  res = await call(consejoHandler, {
    modo: 'consejo', transcripcion: '',
    trabajo: 'Este es un borrador escolar suficientemente largo para ser revisado por el consejo.',
    consigna: 'Explica tu postura.', fuente: ''
  });
  assert.equal(res.statusCode, 200);
  assert.equal(consejoCalls, 1);
  assert.equal(res.payload.voces.length, 7);
  assert.equal(JSON.stringify(res.payload.voces.map((v) => v.rol)), JSON.stringify([
    'corrector', 'logico', 'profesor', 'contrapunto', 'sintetizador', 'fuentes', 'companero'
  ]));
  assert.equal(res.payload.voces[0].nombre, 'Corrector de lenguaje');
  assert.equal(res.payload.voces[0].observaciones.length, 3);
  assert.equal(res.payload.puntos_fuertes.length, 3);

  const consejoNoCall = loadHandler(async () => { throw new Error('No debió llamar a Groq'); });
  res = await call(consejoNoCall, { modo: 'consejo', trabajo: 'corto' });
  assert.equal(res.statusCode, 400);
  res = await call(consejoNoCall, { modo: 'consejo', trabajo: 'x'.repeat(12001) });
  assert.equal(res.statusCode, 413);
  res = await call(consejoNoCall, { modo: 'consejo', trabajo: 'Trabajo válido con más de cuarenta caracteres para probar el límite.', fuente: 'x'.repeat(30001) });
  assert.equal(res.statusCode, 413);

  console.log('api tutor/consejo tests: ok');
})().catch((error) => { console.error(error); process.exitCode = 1; });
