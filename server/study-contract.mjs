const DEFAULT_CONDENSE_CHARS = 80_000;
const DEFAULT_MAX_BATCHES = 4;
const MAX_TEXT_FIELD_CHARS = 1_000_000;

function safeText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value);
  }
  return '';
}

function trimText(value, maxLength) {
  const text = safeText(value).replace(/[\u0000\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim();
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

function listOf(value) {
  return Array.isArray(value) ? value : [];
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizarConcepto(value) {
  if (!isObject(value)) return null;
  const termino = trimText(value.termino, 200);
  const definicion = trimText(value.definicion, 2_000);
  return termino && definicion ? { termino, definicion } : null;
}

function normalizarActividad(value, primerCampo, segundoCampo, limites = [2_000, 2_000]) {
  if (!isObject(value)) return null;
  const primero = trimText(value[primerCampo], limites[0]);
  const segundo = trimText(value[segundoCampo], limites[1]);
  return primero && segundo ? { [primerCampo]: primero, [segundoCampo]: segundo } : null;
}

function normalizarItemDosCampos(value, primerCampo, segundoCampo, limites = [2_000, 2_000]) {
  return normalizarActividad(value, primerCampo, segundoCampo, limites);
}

function normalizarQuiz(value) {
  if (!isObject(value)) return null;
  const pregunta = trimText(value.pregunta, 2_000);
  if (!pregunta) return null;

  const opciones = listOf(value.opciones)
    .slice(0, 8)
    .map((opcion) => trimText(opcion, 500));
  if (opciones.length < 2) return null;

  const tipo = value.tipo === 'vf' || (value.tipo !== 'opciones' && opciones.length === 2)
    ? 'vf'
    : 'opciones';
  const correcta = Number(value.correcta);
  if (!Number.isInteger(correcta) || correcta < 0 || correcta >= opciones.length) return null;

  return {
    tipo,
    pregunta,
    opciones,
    correcta,
    explicacion: trimText(value.explicacion, 2_000)
  };
}

function normalizarPreguntaExamen(value) {
  if (typeof value === 'string') {
    const pregunta = trimText(value, 2_000);
    return pregunta ? { pregunta, respuesta: 'Sin respuesta modelo incluida' } : null;
  }
  return normalizarItemDosCampos(value, 'pregunta', 'respuesta');
}

export function normalizarEstudio(input) {
  const source = isObject(input) ? input : {};
  return {
    resumen: trimText(source.resumen, 12_000),
    puntos_clave: listOf(source.puntos_clave).slice(0, 50).map((item) => trimText(item, 1_000)),
    conceptos: listOf(source.conceptos).slice(0, 100).map(normalizarConcepto).filter(Boolean),
    notas_md: trimText(source.notas_md, 200_000),
    quiz: listOf(source.quiz).slice(0, 100).map(normalizarQuiz).filter(Boolean),
    flashcards: listOf(source.flashcards)
      .slice(0, 150)
      .map((item) => normalizarItemDosCampos(item, 'frente', 'reverso', [1_000, 4_000]))
      .filter(Boolean),
    preguntas_examen: listOf(source.preguntas_examen)
      .slice(0, 100)
      .map(normalizarPreguntaExamen)
      .filter(Boolean),
    errores_comunes: listOf(source.errores_comunes).slice(0, 50).map((item) => trimText(item, 1_000)),
    completar_huecos: listOf(source.completar_huecos)
      .slice(0, 100)
      .map((item) => normalizarItemDosCampos(item, 'frase', 'respuesta', [2_000, 1_000]))
      .filter(Boolean),
    respuestas_cortas: listOf(source.respuestas_cortas)
      .slice(0, 100)
      .map((item) => normalizarItemDosCampos(item, 'pregunta', 'respuesta', [2_000, 4_000]))
      .filter(Boolean)
  };
}

export function validarEstudio(input) {
  if (!isObject(input)) {
    return { ok: false, error: 'El material de estudio debe ser un objeto con contenido válido' };
  }

  const study = normalizarEstudio(input);
  if (!study.resumen) {
    return { ok: false, error: 'El material de estudio no contiene un resumen utilizable' };
  }
  if (!Array.isArray(input.conceptos) || !input.conceptos.length) {
    return { ok: false, error: 'El material de estudio no contiene conceptos bien formados' };
  }
  if (input.conceptos.some((concepto) => (
    !isObject(concepto)
    || !trimText(concepto.termino, 200)
    || !trimText(concepto.definicion, 2_000)
  ))) {
    return { ok: false, error: 'El material de estudio contiene conceptos mal formados' };
  }
  if (!Array.isArray(input.quiz) || !input.quiz.length) {
    return { ok: false, error: 'El material de estudio no contiene preguntas de quiz con opciones válidas' };
  }
  if (input.quiz.some((question) => !normalizarQuiz(question))) {
    return { ok: false, error: 'El quiz contiene una respuesta correcta u opciones inválidas' };
  }

  const actividades = study.quiz.length
    + study.flashcards.length
    + study.preguntas_examen.length
    + study.completar_huecos.length
    + study.respuestas_cortas.length;
  if (actividades < 2) {
    return { ok: false, error: 'El material no contiene actividades de estudio mínimas' };
  }
  return { ok: true, error: '' };
}

export function splitTranscript(text, maxChars = DEFAULT_CONDENSE_CHARS) {
  if (typeof text !== 'string') throw new TypeError('La transcripción debe ser texto');
  if (!Number.isInteger(maxChars) || maxChars <= 0) {
    throw new RangeError('El límite de caracteres debe ser mayor que cero');
  }
  if (!text) return [];
  if (text.length <= maxChars) return [text];

  const parts = [];
  let cursor = 0;
  while (cursor < text.length) {
    let end = Math.min(cursor + maxChars, text.length);
    if (end < text.length) {
      const remaining = text.length - end;
      const minimumBreak = Math.max(0, remaining - maxChars + 1);
      let breakAt = text.lastIndexOf('\n', end);
      if (breakAt < cursor + minimumBreak) breakAt = text.lastIndexOf(' ', end);
      if (breakAt >= cursor + minimumBreak) end = breakAt + 1;
    }
    parts.push(text.slice(cursor, end));
    cursor = end;
  }
  return parts;
}

export async function condensarPorLotes(texto, condenser, options = {}) {
  if (typeof condenser !== 'function') throw new TypeError('El condensador debe ser una función');
  const maxChars = options.maxChars ?? DEFAULT_CONDENSE_CHARS;
  const maxBatches = options.maxBatches ?? DEFAULT_MAX_BATCHES;
  if (!Number.isInteger(maxBatches) || maxBatches <= 0) {
    throw new RangeError('El límite de lotes debe ser mayor que cero');
  }

  const fragments = splitTranscript(texto, maxChars);
  if (!fragments.length) throw new Error('La transcripción está vacía');
  if (fragments.length > maxBatches) {
    // Con status 413 el cliente puede distinguir "demasiado grande" de un
    // fallo del servidor. Sin esto, el handler lo mapeaba a 500.
    throw Object.assign(
      new Error(`La transcripción requiere ${fragments.length} lotes y supera el máximo de ${maxBatches}; divídela en segmentos más cortos`),
      { status: 413 }
    );
  }

  const results = [];
  for (let index = 0; index < fragments.length; index += 1) {
    let result;
    try {
      result = await condenser(fragments[index], index);
    } catch (error) {
      const message = safeText(error?.message) || 'fallo desconocido';
      throw new Error(`No se pudo condensar el lote ${index + 1} de ${fragments.length}: ${message}`);
    }
    const clean = trimText(result, MAX_TEXT_FIELD_CHARS);
    if (!clean) {
      throw new Error(`El condensador devolvió un fragmento vacío en el lote ${index + 1} de ${fragments.length}`);
    }
    results.push(clean);
  }

  return { texto: results.join('\n\n'), batchesTotal: fragments.length };
}
