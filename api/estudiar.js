// Vercel serverless: genera material de estudio con Llama 3.3 70B (Groq).
// Entrada: { transcripcion, tema?, materia?, idioma?, modo?: 'condensar' }
// Salida:  { resumen, puntos_clave[], conceptos[], notas_md, quiz[], flashcards[], preguntas_examen[], errores_comunes[] }
export const config = { maxDuration: 120 };

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile';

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
  "notas_md": "Notas de estudio completas en Markdown: usa ## un título por tema, viñetas, **negritas** en términos clave, ejemplos y fórmulas cuando aplique, y termina con una sección '## Preparación de examen' con las 5-8 preguntas más probables",
  "quiz": [{"tipo": "opciones", "pregunta": "pregunta clara", "opciones": ["a", "b", "c", "d"], "correcta": 0, "explicacion": "por qué es correcta y trampas típicas, en 1-2 frases"}],
  "flashcards": [{"frente": "pregunta, término o enunciado", "reverso": "respuesta o definición concisa"}],
  "preguntas_examen": [{"pregunta": "pregunta de examen probable", "respuesta": "respuesta modelo breve"}],
  "errores_comunes": ["errores típicos de los alumnos en este tema, 4 a 6 ítems concretos"]
}
Reglas del quiz:
- Mezcla tipos: ~60% "opciones" (exactamente 4 opciones, "correcta" 0-3) y ~40% "vf" (tipo "vf", opciones ["Verdadero","Falso"], "correcta" 0 o 1).
- 8 a 12 preguntas y 10 a 15 flashcards que cubran TODA la clase, de lo básico a lo complejo.
Reglas generales:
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
    const msg = data?.error?.message || `Error de Groq (${r.status})`;
    const err = new Error(msg);
    err.status = r.status;
    throw err;
  }
  return data?.choices?.[0]?.message?.content || '';
}

function parseJsonRobusto(raw) {
  try { return JSON.parse(raw); } catch {}
  const m = raw.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  return null;
}

function normalizarEstudio(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  e.quiz = (Array.isArray(e.quiz) ? e.quiz : []).filter((q) => q && q.pregunta && Array.isArray(q.opciones) && q.opciones.length >= 2).map((q) => {
    if (q.tipo !== 'vf' && q.tipo !== 'opciones') q.tipo = q.opciones.length === 2 ? 'vf' : 'opciones';
    let c = parseInt(q.correcta, 10);
    if (isNaN(c) || c < 0 || c >= q.opciones.length) c = 0;
    q.correcta = c;
    q.opciones = q.opciones.map((o) => String(o));
    q.explicacion = String(q.explicacion || '');
    return q;
  });
  e.flashcards = (Array.isArray(e.flashcards) ? e.flashcards : []).filter((f) => f && f.frente && f.reverso);
  e.puntos_clave = Array.isArray(e.puntos_clave) ? e.puntos_clave.map(String) : [];
  e.conceptos = (Array.isArray(e.conceptos) ? e.conceptos : []).filter((c) => c && c.termino);
  e.preguntas_examen = (Array.isArray(e.preguntas_examen) ? e.preguntas_examen : []).map((p) =>
    typeof p === 'string' ? { pregunta: p, respuesta: '' } : { pregunta: String(p.pregunta || ''), respuesta: String(p.respuesta || '') }
  ).filter((p) => p.pregunta);
  e.errores_comunes = Array.isArray(e.errores_comunes) ? e.errores_comunes.map(String) : [];
  e.resumen = String(e.resumen || '');
  e.notas_md = String(e.notas_md || '');
  return e;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST' });
  try {
    const { transcripcion, tema = '', materia = '', idioma = '', modo = '' } = req.body || {};
    const texto = String(transcripcion || '').trim();
    if (texto.length < 20) return res.status(400).json({ error: 'La transcripción es demasiado corta o está vacía' });

    const key = process.env.GROQ_API_KEY || req.headers['x-groq-key'];
    if (!key) return res.status(500).json({ error: 'Falta GROQ_API_KEY. Configúrala en Ajustes o en Vercel.' });

    if (modo === 'condensar') {
      const notas = await groqChat(key, [
        { role: 'system', content: SYSTEM_CONDENSE },
        { role: 'user', content: texto.slice(0, 80000) }
      ], { temperature: 0.3, max_tokens: 5000 });
      const limpio = (notas || '').trim();
      if (limpio.length < 200) return res.status(502).json({ error: 'No se pudo condensar la transcripción' });
      return res.status(200).json({ texto: limpio });
    }

    const contexto = [];
    if (idioma) contexto.push(`Idioma de la clase: ${idioma}`);
    if (materia) contexto.push(`Materia: ${materia}`);
    const user = `${contexto.length ? contexto.join('\n') + '\n\n' : ''}Transcripción de la clase:\n\n"""${texto.slice(0, 55000)}"""${tema ? `\n\nTema o enfoque prioritario: ${tema}` : ''}`;

    let raw = await groqChat(key, [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: user }
    ], { response_format: { type: 'json_object' } });

    let estudio = parseJsonRobusto(raw);
    if (!estudio) {
      raw = await groqChat(key, [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: user },
        { role: 'assistant', content: raw },
        { role: 'user', content: 'Tu respuesta no era JSON válido. Devuelve Únicamente el objeto JSON corregido, sin texto adicional.' }
      ], { response_format: { type: 'json_object' }, temperature: 0.2 });
      estudio = parseJsonRobusto(raw);
    }
    if (!estudio) return res.status(502).json({ error: 'La IA devolvió una respuesta no válida' });

    const normalizado = normalizarEstudio(estudio);
    if (!normalizado) return res.status(502).json({ error: 'La IA devolvió una estructura no válida' });
    return res.status(200).json(normalizado);
  } catch (e) {
    const status = e && e.status === 401 ? 401 : 500;
    return res.status(status).json({ error: String(e.message || e) });
  }
}
