// Vercel serverless: transcribe audio con Whisper (Groq).
// Configura en Vercel: GROQ_API_KEY (gratuita en console.groq.com/keys).
// El cliente envía los bytes crudos del audio con cabeceras x-audio-ext y opcionalmente x-groq-key / x-audio-prompt.
import { clientLimit, consumeLlamada, readBodyWithLimit } from '../server/http-guard.mjs';
import { resolverCredencial, origenPermitido } from '../server/credenciales.mjs';
import { mensajePublico, statusPublico, esTimeout } from '../server/errores.mjs';

export const config = { api: { bodyParser: false }, maxDuration: 60 };

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const MAX_BYTES = 24 * 1024 * 1024;
const MAX_PROMPT_CHARS = 200;
const MAX_RESPONSE_TEXT_CHARS = 1_000_000;
const MAX_LANGUAGE_CHARS = 40;

function boundedText(value, maxLength) {
  if (value === null || value === undefined) return '';
  if (!['string', 'number', 'boolean'].includes(typeof value)) return '';
  return String(value).replace(/[\u0000\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim().slice(0, maxLength);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST' });

  try {
    const limit = clientLimit(req, { prefix: 'transcribe' });
    if (limit.limited) {
      return res.status(429).json({ error: 'Demasiadas solicitudes. Espera un minuto e inténtalo de nuevo.' });
    }

    const audio = await readBodyWithLimit(req, MAX_BYTES);
    if (!audio.length) return res.status(400).json({ error: 'No se recibió audio' });

    if (!origenPermitido(req.headers)) {
      return res.status(403).json({ error: 'Origen no permitido.' });
    }

    const credencial = resolverCredencial(req.headers);
    if (!credencial.ok) {
      return res.status(credencial.status).json({ error: credencial.error });
    }
    const key = credencial.key;

    // Lista blanca de extensiones: evita que un header manipulado elija un
    // formato inesperado al reconstruir la URL del audio.
    const requestedExt = boundedText(req.headers['x-audio-ext'], 20).toLowerCase().replace(/[^a-z0-9]/g, '');
    const ext = ['webm', 'mp4', 'm4a', 'mp3', 'wav', 'ogg'].includes(requestedExt) ? requestedExt : 'webm';
    const form = new FormData();
    form.append('file', new Blob([audio]), `clase.${ext}`);
    form.append('model', 'whisper-large-v3-turbo');
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    const prompt = boundedText(req.headers['x-audio-prompt'], MAX_PROMPT_CHARS);
    if (prompt) form.append('prompt', prompt);

    const consumo = consumeLlamada('transcribe', limit.key);
    if (!consumo.allowed) {
      return res.status(429).json({ error: 'Se alcanzó el límite de transcripciones. Espera un minuto e inténtalo de nuevo.' });
    }

    const r = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(45_000)
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      // El mensaje del proveedor puede filtrar fragmentos de la clave: se
      // sustituye por uno propio. El status se mapea (429 de cuota -> 429).
      return res.status(statusPublico(r.status)).json({ error: mensajePublico(r.status, 'la transcripcion') });
    }
    return res.status(200).json({
      texto: boundedText(data.text, MAX_RESPONSE_TEXT_CHARS),
      idioma: boundedText(data.language, MAX_LANGUAGE_CHARS),
      duracion: Number.isFinite(Number(data.duration)) ? Number(data.duration) : 0
    });
  } catch (error) {
    if (esTimeout(error)) {
      return res.status(504).json({ error: 'La transcripcion tardo demasiado. Intentalo de nuevo.' });
    }
    const status = error?.code === 'PAYLOAD_TOO_LARGE'
      ? 413
      : Number.isInteger(error?.status) ? error.status : 500;
    return res.status(status).json({ error: boundedText(error?.message || error, 1_000) || 'Error interno de la API' });
  }
}
