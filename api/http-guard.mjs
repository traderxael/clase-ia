const RATE_BUCKETS = new Map();
const RATE_PREFIX = 'api';
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_HITS = 12;
const RATE_MAX_BUCKETS = 2_000;
const IP_PATTERN = /^[0-9a-f:.]{2,64}$/i;

function headerValue(headers, name) {
  try {
    if (!headers) return '';
    if (typeof headers.get === 'function') return String(headers.get(name) || '');
    return String(headers[name] || headers[name.toLowerCase()] || '');
  } catch {
    return '';
  }
}

function normalizeIp(value) {
  const first = String(value || '').split(',', 1)[0].trim().replace(/^\[|\]$/g, '');
  if (IP_PATTERN.test(first) && !/[<>;"'\\\s]/.test(first)) return first;
  return 'desconocida';
}

/**
 * Defensa CSRF básica para endpoints consumidos por la PWA.
 * No sustituye autenticación: clientes no navegador pueden omitir Origin.
 */
export function isCrossOriginRequest(req) {
  const fetchSite = headerValue(req?.headers, 'sec-fetch-site').toLowerCase();
  if (fetchSite === 'cross-site') return true;

  const origin = headerValue(req?.headers, 'origin');
  if (!origin) return false;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHost = headerValue(req?.headers, 'host').toLowerCase();
    return !requestHost || originHost !== requestHost;
  } catch {
    return true;
  }
}

export function clientLimit(req, options = {}) {
  const prefix = String(options.prefix || RATE_PREFIX).replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || RATE_PREFIX;
  // En Vercel, x-real-ip lo establece la plataforma. No priorizar
  // x-forwarded-for, cuyo primer elemento puede venir controlado por el cliente.
  const key = `ip:${normalizeIp(
    headerValue(req?.headers, 'x-real-ip')
    || headerValue(req?.headers, 'x-forwarded-for')
    || req?.socket?.remoteAddress
  )}`;
  const now = Date.now();
  const bucketKey = `${prefix}:${key}`;
  const windowMs = Number.isFinite(options.windowMs) ? Math.max(1, options.windowMs) : RATE_WINDOW_MS;
  const maxHits = Number.isFinite(options.maxHits) ? Math.max(1, options.maxHits) : RATE_MAX_HITS;

  try {
    const previous = RATE_BUCKETS.get(bucketKey);
    if (!previous || now - previous.startedAt >= windowMs) {
      RATE_BUCKETS.set(bucketKey, { startedAt: now, hits: 1 });
      if (RATE_BUCKETS.size > RATE_MAX_BUCKETS) {
        const oldest = RATE_BUCKETS.keys().next().value;
        if (oldest !== undefined) RATE_BUCKETS.delete(oldest);
      }
      return { key, limited: false };
    }

    previous.hits += 1;
    return { key, limited: previous.hits > maxHits };
  } catch {
    return { key, limited: false };
  }
}

export function tooLargeError(maxBytes) {
  const mb = Math.ceil(maxBytes / (1024 * 1024));
  const error = new Error(`El cuerpo supera el límite permitido de ${mb} MB`);
  error.code = 'PAYLOAD_TOO_LARGE';
  error.status = 413;
  return error;
}

function destroyBody(req) {
  try {
    if (typeof req?.destroy === 'function') req.destroy();
    else if (typeof req?.resume === 'function') req.resume();
  } catch {
    // El guard best-effort no debe reemplazar el error de tamaño.
  }
}

function parseContentLength(req) {
  const raw = headerValue(req?.headers, 'content-length');
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export async function readBodyWithLimit(req, maxBytes) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new RangeError('El límite de bytes debe ser mayor que cero');
  }

  const declared = parseContentLength(req);
  if (declared !== null && declared > maxBytes) {
    destroyBody(req);
    throw tooLargeError(maxBytes);
  }

  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > maxBytes) {
      destroyBody(req);
      throw tooLargeError(maxBytes);
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, total);
}
