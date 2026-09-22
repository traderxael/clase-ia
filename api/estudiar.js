// Vercel serverless: genera material de estudio con Llama 3.3 70B (Groq).
// Entrada: { transcripcion, tema?: string, idioma?: string }
// Salida:  { resumen, puntos_clave[], conceptos[], notas_md, quiz[], flashcards[] }
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile';

const SYSTEM = `Eres un profesor experto que prepara material de estudio a partir de transcripciones de clases (pueden tener errores de transcripción; infiere el sentido real).
Responde SIEMPRE en JSON válido con esta estructura exacta:
{
  "resumen": "párrafo ejecutivo de 4-8 frases con lo esencial de la clase",
  "puntos_clave": ["5 a 10 ideas más importantes, una por ítem, claras y autónomas"],
  "conceptos": [{"termino": "concepto o término técnico", "definicion": "definición breve y precisa"}],
  "notas_md": "notas de estudio completas en Markdown: usa ## títulos por tema, viñetas, **negritas** en términos clave, ejemplos y una sección final de posibles preguntas de examen",
  "quiz": [{"pregunta": "pregunta clara", "opciones": ["a", "b", "c", "d"], "correcta": 0, "explicacion": "por qué es correcta y por qué las otras no, en 1-2 frases"}],
  "flashcards": [{"frente": "pregunta o término", "reverso": "respuesta o definición concisa"}]
}
Reglas: "correcta" es el índice 0-3 dentro de "opciones". Genera 8 a 12 preguntas de quiz y 8 a 15 flashcards que cubran TODA la clase, desde lo básico hasta lo complejo. Si el usuario indica un "tema", dale prioridad. No inventes contenido que contradiga la transcripción; si falta información, céntrate en lo presente.`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST' });
  try {
    const { transcripcion, tema = '', idioma = '' } = req.body || {};
    const texto = String(transcripcion || '').trim();
    if (texto.length < 20) return res.status(400).json({ error: 'La transcripción es demasiado corta o está vacía' });

    const key = process.env.GROQ_API_KEY || req.headers['x-groq-key'];
    if (!key) return res.status(500).json({ error: 'Falta GROQ_API_KEY. Configúrala en Ajustes o en Vercel.' });

    const user = `Transcripción de la clase${idioma ? ` (idioma: ${idioma})` : ''}:\n\n"""${texto.slice(0, 55000)}"""${tema ? `\n\nTema o enfoque prioritario: ${tema}` : ''}`;

    const r = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.4,
        max_tokens: 8000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: user }
        ]
      })
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = data?.error?.message || `Error de Groq (${r.status})`;
      return res.status(r.status === 401 ? 401 : 502).json({ error: msg });
    }
    const raw = data?.choices?.[0]?.message?.content || '';
    let estudio;
    try {
      estudio = JSON.parse(raw);
    } catch {
      const m = raw.match(/\{[\s\S]*\}/);
      if (!m) return res.status(502).json({ error: 'La IA devolvió una respuesta no válida' });
      estudio = JSON.parse(m[0]);
    }
    estudio.quiz = Array.isArray(estudio.quiz) ? estudio.quiz : [];
    estudio.flashcards = Array.isArray(estudio.flashcards) ? estudio.flashcards : [];
    estudio.puntos_clave = Array.isArray(estudio.puntos_clave) ? estudio.puntos_clave : [];
    estudio.conceptos = Array.isArray(estudio.conceptos) ? estudio.conceptos : [];
    return res.status(200).json(estudio);
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
}
