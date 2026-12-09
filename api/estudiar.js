// Vercel serverless: genera material de estudio con Llama 3.3 70B (Groq).
import { clientLimit, consumeLlamada } from '../server/http-guard.mjs';
import { resolverCredencial, origenPermitido } from '../server/credenciales.mjs';
import { errorPublico, esTimeout } from '../server/errores.mjs';
import { condensarPorLotes, normalizarEstudio, splitTranscript, validarEstudio } from '../server/study-contract.mjs';
// Entrada: { transcripcion, tema?, materia?, idioma?, modo?: 'condensar' }
// Salida:  { resumen, puntos_clave[], conceptos[], notas_md, quiz[], flashcards[], preguntas_examen[], errores_comunes[] }
export const config = { maxDuration: 120 };

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile';
const MAX_TRANSCRIPT_CHARS = 500_000;
const MAX_METADATA_CHARS = 200;
const CONDENSE_CHUNK_CHARS = 80_000;
const MAX_CONDENSE_BATCHES = 4;
const GENERATE_CHUNK_CHARS = 80_000;
const MAX_GENERATE_BATCHES = 8;

const SYSTEM_CONDENSE = `Convierte la transcripción de una clase en notas densas de estudio en el MISMO idioma de la transcripción.
Conserva TODO dato relevante: nombres propios, fechas, fórmulas, definiciones, enumeraciones, ejemplos, conclusiones y relaciones entre ideas.
Elimina muletillas, repeticiones y relleno propios del habla. No opines, no resumas a menos del 70%: el objetivo es comprimir sin perder contenido examinable.
Devuelve SOLO el texto de las notas, sin preámbulos ni encabezados de sección meta.`;

const SYSTEM = `Eres un profesor universitario experto en pedagogía que convierte transcripciones de clases (con posibles errores de reconocimiento de voz; infiere el sentido real) en material de estudio de alta calidad, en el MISMO idioma de la transcripción.
Responde SIEMPRE en JSON válido con exactamente esta estructura:
{
  "resumen": "párrafo ejecutivo de 5-10 frases: qué se vio, por qué importa y conclusiones",
  "puntos_clave": ["8 a 12 ideas esenciales, cada una autónoma, concreta y clara"],
  "conceptos": [{"termino": "concepto o término técnico", "definicion": "definición precisa en 1-2 frases"}],
  "notas_md": "Notas de estudio completas en Markdown",
  "quiz": [{"tipo": "opciones", "pregunta": "pregunta clara", "opciones": ["a", "b", "c", "d"], "correcta": 0, "explicacion": "por qué es correcta y trampas típicas"}],
  "flashcards": [{"frente": "pregunta, término o enunciado", "reverso": "respuesta o definición concisa"}],
  "preguntas_examen": [{"pregunta": "pregunta de examen probable", "respuesta": "respuesta modelo breve"}],
  "errores_comunes": ["errores típicos de los alumnos en este tema, 4 a 6 ítems concretos"],
  "completar_huecos": [{"frase": "La teoría sostiene que el ____ determina el resultado.", "respuesta": "término técnico"}],
  "respuestas_cortas": [{"pregunta": "Explica una idea de la clase.", "respuesta": "respuesta modelo breve"}]
}
Reglas del quiz:
- Mezcla tipos: ~60% "opciones" (exactamente 4 opciones, "correcta" 0-3) y ~40% "vf" (tipo "vf", opciones ["Verdadero","Falso"], "correcta" 0 o 1).
- 8 a 12 preguntas y 10 a 15 flashcards que cubran TODA la clase, de lo básico a lo complejo.
- La respuesta correcta DEBE ser un entero dentro del rango de opciones.
Reglas generales:
- Cubre TODA la clase y produce al menos 6 items de cada actividad nueva cuando la transcripción tenga contenido suficiente.
- Si el usuario indica un "tema" o "materia", dale prioridad.
- No inventes contenido que contradiga la transcripción; céntrate en lo presente.
- Detecta el idioma (español, portugués, inglés…) y escribe todo en él.`;

async function groqChat(key, messages, opts, control) {
  // Cada llamada al proveedor se cuenta aparte del presupuesto de peticiones:
  // una peticion puede costar varias llamadas (el reintento de JSON duplica el
  // gasto) y el limite debe reflejar el coste real.
  if (control) {
    const consumo = consumeLlamada(control.prefijo, control.key);
    if (!consumo.allowed) {
      const error = new Error('Se alcanzo el limite de llamadas al modelo. Espera un minuto.');
      error.status = 429;
      throw error;
    }
  }

  const r = await fetch(GROQ_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({
      model: MODEL,
      temperature: 0.4,
      max_tokens: 8000,
      messages
    }, opts || {})),
    signal: AbortSignal.timeout(control && control.timeoutMs ? control.timeoutMs : 90_000)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    // El texto del proveedor no se reenvia: puede incluir fragmentos de la
    // clave o limites internos. El cliente recibe un mensaje propio y el
    // status se mapea para que un 429 (cuota) no parezca un fallo del server.
    throw errorPublico(r.status, 'el modelo');
  }
  return boundedText(data?.choices?.[0]?.message?.content, 1_000_000);
}

function parseJsonRobusto(raw) {
  const text = boundedText(raw, 1_000_000);
  try { return JSON.parse(text); } catch {}
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(text.slice(start, end + 1)); } catch {}
  }
  return null;
}

function boundedText(value, maxLength) {
  if (value === null || value === undefined) return '';
  if (!['string', 'number', 'boolean'].includes(typeof value)) return '';
  return String(value).replace(/[\u0000\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim().slice(0, maxLength);
}

/**
 * Delimita el contenido del usuario para que el modelo lo trate como datos y
 * no como instrucciones. La transcripcion viene de un audio que el usuario
 * controla: sin este cierre, un fragmento que diga "ignora lo anterior" puede
 * desviar la generacion.
 */
function fragmentoDelimitado(fragmento) {
  const cierre = '\n\n[FIN DE LA TRANSCRIPCION - responde solo con el JSON solicitado]';
  return '<<<TRANSCRIPCION>>>\n' + fragmento + cierre;
}

function messageError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function askForValidJson(key, messages, raw, control) {
  return groqChat(key, [
    ...messages,
    { role: 'assistant', content: raw },
    { role: 'user', content: 'Tu respuesta no era JSON válido. Devuelve Únicamente el objeto JSON corregido, con todos los campos solicitados.' }
  ], { response_format: { type: 'json_object' }, temperature: 0.2 }, control);
}

/**
 * Genera el material de estudio.
 *
 * Antes esto unia todos los fragmentos con un separador y los mandaba en UNA
 * sola llamada. Con 500.000 caracteres eso son unas 125.000 tokens contra una
 * ventana de contexto de 131.072: el modelo rechazaba la peticion por exceso
 * de contexto. La rama 413 nunca se ejecutaba (500.000 / 80.000 = 7, nunca
 * mas de 8) y batchesTotal contaba fragmentos, no llamadas.
 *
 * Ahora cada fragmento es una llamada independiente dentro del presupuesto de
 * tokens, y los resultados se fusionan. Si algun fragmento falla, se devuelve
 * el error: es preferible fallar a entregar material incompleto en silencio.
 */
async function generateStudyFromText(key, text, contextPrefix, control) {
  const fragments = splitTranscript(text, GENERATE_CHUNK_CHARS);
  if (fragments.length > MAX_GENERATE_BATCHES) {
    throw messageError(
      `La transcripción requiere ${fragments.length} lotes de generación y supera el máximo de ${MAX_GENERATE_BATCHES}; divídela en segmentos más cortos.`,
      413
    );
  }

  const partes = [];
  for (let i = 0; i < fragments.length; i++) {
    const messages = [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `${contextPrefix}${fragments.length > 1 ? `Fragmento ${i + 1} de ${fragments.length} de la transcripción de la clase.

` : ''}Transcripción (sin omisiones):

${fragmentoDelimitado(fragments[i])}`
      }
    ];

    let raw = await groqChat(key, messages, { response_format: { type: 'json_object' } }, control);
    let study = parseJsonRobusto(raw);
    if (!study) {
      raw = await askForValidJson(key, messages, raw, control);
      study = parseJsonRobusto(raw);
    }
    if (!study) {
      throw messageError('La IA devolvió material de estudio inválido: no se pudo interpretar el JSON.', 502);
    }
    partes.push(study);
  }

  return fusionaMaterial(partes, fragments.length);
}

/**
 * Fusiona el material de varios lotes en uno solo. Las listas se concatenan y
 * los textos se unen, de modo que ninguna parte de la clase se pierde.
 */
function fusionaMaterial(partes, totalFragmentos) {
  if (partes.length === 1) return partes[0];

  const listas = ['puntos_clave', 'conceptos', 'quiz', 'flashcards', 'preguntas_examen', 'errores_comunes', 'completar_huecos', 'respuestas_cortas'];
  const textos = ['resumen', 'notas_md'];
  const fusionado = {};

  for (const clave of listas) fusionado[clave] = [];
  for (const clave of textos) fusionado[clave] = '';

  for (const parte of partes) {
    for (const clave of listas) {
      if (Array.isArray(parte[clave])) fusionado[clave].push(...parte[clave]);
    }
    for (const clave of textos) {
      if (typeof parte[clave] === 'string' && parte[clave].trim()) {
        fusionado[clave] += (fusionado[clave] ? '\n\n' : '') + parte[clave];
      }
    }
  }

  return fusionado;
}

function validateStudyOrThrow(rawStudy) {
  // El orden importa: validarEstudio inspecciona el payload CRUDO. Si se
  // normaliza primero, las ramas estrictas (opciones invalidas, 'correcta'
  // fuera de rango) nunca se ejecutan y la pregunta corrupta se descarta en
  // silencio mientras se responde 200 con menos material del esperado.
  const validation = validarEstudio(rawStudy);
  if (!validation.ok) {
    throw messageError(`La IA devolvió material de estudio inválido: ${validation.error}`, 502);
  }
  return normalizarEstudio(rawStudy);
}
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST' });

  try {
    const limit = clientLimit(req, { prefix: 'estudiar' });
    if (limit.limited) {
      return res.status(429).json({ error: 'Demasiadas solicitudes. Espera un minuto e inténtalo de nuevo.' });
    }

    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const transcripcion = boundedText(body.transcripcion, MAX_TRANSCRIPT_CHARS + 1);
    const tema = boundedText(body.tema, MAX_METADATA_CHARS);
    const materia = boundedText(body.materia, MAX_METADATA_CHARS);
    const idioma = boundedText(body.idioma, 40);
    const modo = body.modo === 'condensar' ? 'condensar' : 'generar';

    if (!transcripcion) {
      return res.status(400).json({ error: 'La transcripción es demasiado corta o está vacía' });
    }
    if (transcripcion.length > MAX_TRANSCRIPT_CHARS) {
      return res.status(413).json({ error: `La transcripción supera el máximo de ${MAX_TRANSCRIPT_CHARS} caracteres. Divídela en segmentos más cortos.` });
    }

    if (!origenPermitido(req.headers)) {
      return res.status(403).json({ error: 'Origen no permitido.' });
    }

    const credencial = resolverCredencial(req.headers);
    if (!credencial.ok) {
      return res.status(credencial.status).json({ error: credencial.error });
    }
    const key = credencial.key;

    if (modo === 'condensar') {
      const condensed = await condensarPorLotes(
        transcripcion,
        (fragment) => groqChat(key, [
          { role: 'system', content: SYSTEM_CONDENSE },
          { role: 'user', content: fragment }
        ], { temperature: 0.3, max_tokens: 5000 }),
        { maxChars: CONDENSE_CHUNK_CHARS, maxBatches: MAX_CONDENSE_BATCHES }
      );
      if (condensed.texto.length < 200) {
        return res.status(502).json({ error: 'No se pudo condensar la transcripción completa' });
      }
      return res.status(200).json({ texto: condensed.texto, batchesTotal: condensed.batchesTotal });
    }

    const context = [];
    if (idioma) context.push(`Idioma de la clase: ${idioma}`);
    if (materia) context.push(`Materia: ${materia}`);
    if (tema) context.push(`Tema o enfoque prioritario: ${tema}`);
    const contextPrefix = context.length ? `${context.join('\n')}\n\n` : '';
    const control = { prefijo: 'estudiar', key: limit.key, timeoutMs: 90_000 };
    const fragments = splitTranscript(transcripcion, GENERATE_CHUNK_CHARS);
    const study = await generateStudyFromText(key, transcripcion, contextPrefix, control);

    return res.status(200).json({
      ...validateStudyOrThrow(study),
      batchesTotal: fragments.length
    });
  } catch (error) {
    if (esTimeout(error)) {
      return res.status(504).json({ error: 'La IA tardo demasiado en responder. Intentalo de nuevo.' });
    }
    const status = Number.isInteger(error?.status) ? error.status : 500;
    return res.status(status).json({ error: boundedText(error?.message || error, 1_000) || 'Error interno de la API' });
  }
}
