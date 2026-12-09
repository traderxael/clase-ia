import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clientLimit,
  readBodyWithLimit
} from '../server/http-guard.mjs';
import {
  condensarPorLotes,
  normalizarEstudio,
  splitTranscript,
  validarEstudio
} from '../server/study-contract.mjs';
import handlerEstudiar from '../api/estudiar.js';
import handlerTranscribe from '../api/transcribe.js';

function materialValido() {
  return {
    resumen: 'Contenido real de estudio.',
    puntos_clave: ['Idea principal'],
    conceptos: [{ termino: 'Límite', definicion: 'Valor máximo permitido por una operación.' }],
    notas_md: 'Contenido',
    quiz: [{
      tipo: 'opciones',
      pregunta: '¿Cuál es la respuesta correcta?',
      opciones: ['A', 'B'],
      correcta: 0,
      explicacion: 'La opción A.'
    }],
    flashcards: [{ frente: '¿Qué es?', reverso: 'Un límite.' }],
    preguntas_examen: [{ pregunta: 'Explícalo.', respuesta: 'Máximo.' }],
    errores_comunes: ['Confundir un límite con un mínimo'],
    completar_huecos: [{ frase: 'El ____ es máximo.', respuesta: 'límite' }],
    respuestas_cortas: [{ pregunta: 'Define un límite.', respuesta: 'Valor máximo.' }]
  };
}

test('normalizarEstudio convierte payloads hostiles sin lanzar ni perder campos requeridos', () => {
  const explosive = {};
  Object.defineProperty(explosive, 'toString', {
    value() { throw new Error('toString hostil'); }
  });

  const study = normalizarEstudio({
    resumen: null,
    puntos_clave: [null, 7, explosive],
    conceptos: [null, 'texto plano', { termino: explosive, definicion: 42 }],
    quiz: [{
      tipo: 'desconocido',
      pregunta: 'Pregunta hostil',
      opciones: [null, explosive, 'C', 'D'],
      correcta: '2',
      explicacion: explosive
    }],
    flashcards: [null, { frente: explosive, reverso: null }],
    preguntas_examen: [null, 'Solo pregunta', { pregunta: explosive, respuesta: 5 }],
    errores_comunes: [null, explosive],
    completar_huecos: [null, { frase: explosive, respuesta: null }],
    respuestas_cortas: [null, { pregunta: explosive, respuesta: null }]
  });

  assert.equal(study.resumen, '');
  assert.deepEqual(study.puntos_clave, ['', '7', '']);
  assert.equal(study.quiz[0].tipo, 'opciones');
  assert.deepEqual(study.quiz[0].opciones, ['', '', 'C', 'D']);
  assert.equal(study.quiz[0].correcta, 2);
  assert.deepEqual(study.conceptos, []);
  assert.equal(study.preguntas_examen[0].pregunta, 'Solo pregunta');
  assert.deepEqual(study.preguntas_examen, [
    { pregunta: 'Solo pregunta', respuesta: 'Sin respuesta modelo incluida' }
  ]);
  for (const campo of ['quiz', 'flashcards', 'preguntas_examen', 'completar_huecos', 'respuestas_cortas']) {
    assert.ok(Array.isArray(study[campo]), `${campo} debe ser un array`);
  }
});

test('validarEstudio acepta material mínimo completo y rechaza entradas sin contenido', () => {
  const study = materialValido();
  assert.deepEqual(validarEstudio(study), { ok: true, error: '' });

  for (const entrada of [{}, null, undefined, 42, 'texto', [], { resumen: '   ' }]) {
    assert.equal(validarEstudio(entrada).ok, false, `Debe rechazar ${JSON.stringify(entrada)}`);
    assert.match(validarEstudio(entrada).error, /resumen|material|contenido|transcripción/i);
  }
});

test('validarEstudio rechaza incorrecta inválida, conceptos malformados y quiz insuficiente', () => {
  const incorrecta = materialValido();
  incorrecta.quiz[0].correcta = 99;
  assert.equal(validarEstudio(incorrecta).ok, false);
  assert.match(validarEstudio(incorrecta).error, /correcta|quiz|opciones/i);

  const concepto = materialValido();
  concepto.conceptos[0].definicion = '';
  assert.equal(validarEstudio(concepto).ok, false);
  assert.match(validarEstudio(concepto).error, /concept/i);

  const quizCorto = materialValido();
  quizCorto.quiz = [{
    tipo: 'opciones',
    pregunta: 'Única opción',
    opciones: ['A'],
    correcta: 0,
    explicacion: ''
  }];
  assert.equal(validarEstudio(quizCorto).ok, false);
  assert.match(validarEstudio(quizCorto).error, /quiz|opciones/i);
});

test('validarEstudio acepta material mínimo aunque los modos nuevos lleguen vacíos', () => {
  const legacyMinimo = materialValido();
  legacyMinimo.completar_huecos = [];
  legacyMinimo.respuestas_cortas = [];
  assert.deepEqual(validarEstudio(legacyMinimo), { ok: true, error: '' });

  const soloResumen = materialValido();
  soloResumen.quiz = [];
  soloResumen.flashcards = [];
  soloResumen.preguntas_examen = [];
  soloResumen.completar_huecos = [];
  soloResumen.respuestas_cortas = [];
  assert.equal(validarEstudio(soloResumen).ok, false);
  assert.match(validarEstudio(soloResumen).error, /actividad|contenido|quiz|tarjeta|respuesta|huECO/i);
});

test('splitTranscript conserva inicio, final, orden y todos los caracteres', () => {
  const inicio = 'INICIO-UNICO-42::';
  const final = '::FINAL-UNICO-99';
  const texto = `${inicio}${'abcdefghij'.repeat(19)}${final}`;
  const partes = splitTranscript(texto, 64);

  assert.ok(partes.length > 1);
  assert.ok(partes.every((parte) => parte.length <= 64));
  assert.ok(partes[0].startsWith(inicio));
  assert.ok(partes.at(-1).endsWith(final));
  assert.equal(partes.join(''), texto);
  assert.throws(() => splitTranscript(texto, 0), /límite|caracteres|mayor/i);
});

test('condensarPorLotes procesa todos los fragmentos y expone batchesTotal', async () => {
  const texto = `PRINCIPIO-77-${'z'.repeat(50)}-FINAL-88`;
  const recibidos = [];
  const condensador = async (fragmento) => {
    recibidos.push(fragmento);
    return `[${recibidos.length}]${fragmento}[fin]`;
  };

  const resultado = await condensarPorLotes(texto, condensador, { maxChars: 40, maxBatches: 3 });

  assert.equal(resultado.batchesTotal, splitTranscript(texto, 40).length);
  assert.equal(resultado.batchesTotal, 2);
  assert.deepEqual(recibidos, splitTranscript(texto, 40));
  assert.equal(recibidos.at(-1), splitTranscript(texto, 40).at(-1));
  assert.match(resultado.texto, /\[1\]PRINCIPIO-77-/);
  assert.equal(resultado.texto.endsWith('[fin]'), true);
  assert.equal(resultado.texto.includes(recibidos.at(-1)), true);
});

test('condensarPorLotes falla claramente al exceder lotes o devolver un fragmento vacío', async () => {
  await assert.rejects(
    condensarPorLotes('x'.repeat(101), async (part) => part, { maxChars: 25, maxBatches: 3 }),
    /transcripción.*(?:divid|lote)|lote.*transcripción/i
  );

  await assert.rejects(
    condensarPorLotes('material válido', async () => '   ', { maxChars: 100, maxBatches: 1 }),
    /fragmento.*vacío|condens.*vacío/i
  );
});

test('clientLimit usa una IP acotada, agrupa por IP y degrada en memoria sin lanzar', () => {
  // La cabecera de la plataforma manda: es la que el cliente no controla.
  const plataforma = clientLimit({
    headers: { 'x-vercel-forwarded-for': '203.0.113.8', 'x-forwarded-for': '10.0.0.9' }
  }, { prefix: 'contract-test' });
  assert.equal(plataforma.key, 'ip:203.0.113.8');

  // Sin cabecera de plataforma, una cadena de proxy se resuelve por su
  // ultimo elemento, que es la IP real que anade el proxy.
  const cadena = clientLimit({
    headers: { 'x-forwarded-for': '10.0.0.1, 203.0.113.8' }
  }, { prefix: 'contract-test' });
  assert.equal(cadena.key, 'ip:203.0.113.8');

  const mismo = clientLimit({ headers: { 'x-real-ip': '203.0.113.8' } }, { prefix: 'contract-test' });
  assert.equal(mismo.key, plataforma.key, 'la misma IP debe caer en la misma cubeta');

  const otro = clientLimit({ headers: { 'x-real-ip': '198.51.100.7' } }, { prefix: 'contract-test' });
  assert.equal(otro.key, 'ip:198.51.100.7');

  assert.equal(typeof plataforma.limited, 'boolean');
  assert.doesNotThrow(() => clientLimit({ headers: { get() { throw new Error('hostil'); } } }));
});

test('readBodyWithLimit rechaza durante la lectura un cuerpo mayor a 24 MB', async () => {
  const maxBytes = 24 * 1024 * 1024;
  let recibidos = 0;
  let destruido = false;

  async function* streamGrande() {
    const chunk = Buffer.alloc(1024 * 1024);
    for (let i = 0; i < 25; i++) {
      recibidos += chunk.length;
      yield chunk;
    }
  }

  const req = {
    headers: { 'content-length': String(26 * 1024 * 1024) },
    async *[Symbol.asyncIterator]() { yield* streamGrande(); },
    destroy() { destruido = true; }
  };

  await assert.rejects(
    readBodyWithLimit(req, maxBytes),
    (error) => error?.code === 'PAYLOAD_TOO_LARGE' && /24 MB|24MB|demasiado grande/i.test(error.message)
  );
  assert.equal(recibidos, 0, 'No debe leer ni concatenar el cuerpo cuando Content-Length excede el límite');
  assert.equal(destruido, true, 'Debe abortar el cuerpo al rechazar por Content-Length');
});

test('los endpoints envían autenticación Bearer a Groq, nunca un esquema inválido', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(materialValido()) } }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  };

  try {
    const req = {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-groq-key': 'clave-de-prueba',
        'x-real-ip': '203.0.113.42'
      },
      body: { transcripcion: 'Contenido suficiente para una clase.', tema: 'Tema' },
      socket: { remoteAddress: '203.0.113.42' }
    };
    const res = {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(payload) { this.body = payload; return this; }
    };

    await handlerEstudiar(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(requests.length, 1);
    assert.equal(requests[0].options.headers.Authorization, 'Bearer clave-de-prueba');
    assert.equal(requests[0].options.headers['x-groq-key'], undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('readBodyWithLimit corta un stream sin cabecera y conserva cuerpos válidos', async () => {
  async function* tresChunks() {
    yield Buffer.from('abc');
    yield Buffer.from('def');
    yield Buffer.from('ghi');
  }

  const req = { headers: {}, async *[Symbol.asyncIterator]() { yield* tresChunks(); } };
  const body = await readBodyWithLimit(req, 9);
  assert.equal(body.toString(), 'abcdefghi');

  async function* excedido() {
    yield Buffer.from('12345');
    yield Buffer.from('67890');
  }

  await assert.rejects(
    readBodyWithLimit({ headers: {}, async *[Symbol.asyncIterator]() { yield* excedido(); } }, 9),
    (error) => error?.code === 'PAYLOAD_TOO_LARGE'
  );
});
