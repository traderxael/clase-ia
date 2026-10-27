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

  console.log('api tutor tests: ok');
})().catch((error) => { console.error(error); process.exitCode = 1; });
