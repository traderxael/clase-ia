// Vercel serverless: transcribe audio con Whisper (Groq).
// Configura en Vercel: GROQ_API_KEY (gratuita en console.groq.com/keys).
// El cliente envía los bytes crudos del audio con cabeceras x-audio-ext y opcionalmente x-groq-key / x-audio-prompt.
export const config = { api: { bodyParser: false }, maxDuration: 60 };

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const MAX_BYTES = 24 * 1024 * 1024; // Groq acepta hasta 25 MB por archivo

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST' });
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const audio = Buffer.concat(chunks);
    if (!audio.length) return res.status(400).json({ error: 'No se recibió audio' });
    if (audio.length > MAX_BYTES) return res.status(413).json({ error: 'El audio supera 24 MB. Divide la clase en segmentos más cortos.' });

    const key = process.env.GROQ_API_KEY || req.headers['x-groq-key'];
    if (!key) return res.status(500).json({ error: 'Falta GROQ_API_KEY. Configúrala en Ajustes o en Vercel.' });

    const requestedExt = String(req.headers['x-audio-ext'] || 'webm').toLowerCase().replace(/[^a-z0-9]/g, '');
    const ext = ['webm', 'mp4', 'm4a', 'mp3', 'wav', 'ogg'].includes(requestedExt) ? requestedExt : 'webm';
    const form = new FormData();
    form.append('file', new Blob([audio]), `clase.${ext}`);
    form.append('model', 'whisper-large-v3-turbo');
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    const prompt = String(req.headers['x-audio-prompt'] || '').slice(0, 200);
    if (prompt) form.append('prompt', prompt);

    const r = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = data?.error?.message || `Error de Groq (${r.status})`;
      return res.status(r.status === 401 ? 401 : 502).json({ error: msg });
    }
    return res.status(200).json({
      texto: (data.text || '').trim(),
      idioma: data.language || '',
      duracion: data.duration || 0
    });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
}
