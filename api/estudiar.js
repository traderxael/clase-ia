// Vercel serverless: genera material de estudio con Llama 3.3 70B (Groq).
import { clientLimit } from './http-guard.mjs';
import { condensarPorLotes, normalizarEstudio, splitTranscript, validarEstudio } from './study-contract.mjs';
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

async function groqChat(key, messages, opts) {
  const r = await fetch(GROQ_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({
      model: MODEL,
      temperature: 0.4,
      max_tokens: 8000,
      messages
    }, opts || {}))
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = boundedText(data?.error?.message, 1_000) || `Error de Groq (${r.status})`;
    const err = new Error(msg);
    err.status = r.status;
    throw err;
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

function messageError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function askForValidJson(key, messages, raw) {
  return groqChat(key, [
    ...messages,
    { role: 'assistant', content: raw },
    { role: 'user', content: 'Tu respuesta no era JSON válido. Devuelve Únicamente el objeto JSON corregido, con todos los campos solicitados.' }
  ], { response_format: { type: 'json_object' }, temperature: 0.2 });
}

async function generateStudyFromText(key, text, contextPrefix, templateHint = '') {
  const fragments = splitTranscript(text, GENERATE_CHUNK_CHARS);
  if (fragments.length > MAX_GENERATE_BATCHES) {
    throw messageError(
      `La transcripción requiere ${fragments.length} lotes de generación y supera el máximo de ${MAX_GENERATE_BATCHES}; divídela en segmentos más cortos.`,
      413
    );
  }

  const messages = [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: `${contextPrefix}${templateHint}Transcripción de la clase completa (${fragments.length} lote(s), sin omisiones):\n\n${fragments.join('\n\n--- LOTE ---\n\n')}` }
  ];
  let raw = await groqChat(key, messages, { response_format: { type: 'json_object' } });
  let study = parseJsonRobusto(raw);
  if (!study) {
    raw = await askForValidJson(key, messages, raw);
    study = parseJsonRobusto(raw);
  }
  return study;
}

function validateStudyOrThrow(rawStudy) {
  const study = normalizarEstudio(rawStudy);
  const validation = validarEstudio(study);
  if (!validation.ok) {
    throw messageError(`La IA devolvió material de estudio inválido: ${validation.error}`, 502);
  }
  return study;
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
    // Plantilla de resumen: el cliente manda el nombre y la instruccion ya
    // construida. Se acotan ambas y se descartan si el nombre no esta en la
    // lista blanca, para que el prompt no pueda inyectarse desde el cliente.
    const PLANTILLAS_PERMITIDAS = new Set(['clase', 'venta', 'investigacion', 'equipo', 'examen']);
    const plantillaPedida = boundedText(body.plantilla, 32);
    const plantillaValida = PLANTILLAS_PERMITIDAS.has(plantillaPedida) ? plantillaPedida : '';
    const instruccionPlantilla = plantillaValida
      ? boundedText(body.instruccion_plantilla, 600)
      : '';

    if (!transcripcion) {
      return res.status(400).json({ error: 'La transcripción es demasiado corta o está vacía' });
    }
    if (transcripcion.length > MAX_TRANSCRIPT_CHARS) {
      return res.status(413).json({ error: `La transcripción supera el máximo de ${MAX_TRANSCRIPT_CHARS} caracteres. Divídela en segmentos más cortos.` });
    }

    const key = boundedText(process.env.GROQ_API_KEY || req.headers['x-groq-key'], 500);
    if (!key) return res.status(500).json({ error: 'Falta GROQ_API_KEY. Configúrala en Ajustes o en Vercel.' });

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
    // La plantilla solo llega al prompt si el nombre esta en la lista blanca.
    const templateHint = instruccionPlantilla
      ? `Formato de resumen solicitado (${plantillaValida}): ${instruccionPlantilla}\n\n`
      : '';
    const batchesTotal = splitTranscript(transcripcion, GENERATE_CHUNK_CHARS).length;
    const study = await generateStudyFromText(key, transcripcion, contextPrefix, templateHint);

    return res.status(200).json({
      ...validateStudyOrThrow(study),
      batchesTotal
    });
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    return res.status(status).json({ error: boundedText(error?.message || error, 1_000) || 'Error interno de la API' });
  }
}
