// Guardas HTTP compartidas por los endpoints web.
//
// Limitación conocida de este limitador: el estado vive en la memoria del
// proceso. En Vercel cada instancia warm (y cada región) tiene la suya, así
// que el límite real es `presupuesto x N_instancias`. Es una protection
// best-effort, no un WAF. Para un límite global hace falta un almacén
// compartido (Vercel KV, Upstash) o una regla de firewall en el borde.

const RATE_BUCKETS = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_HITS = 12;
const RATE_MAX_BUCKETS = 2_000;

// Presupuestos por ruta. La transcripción hace un request por segmento de
// audio (hasta 10 minutos cada uno), así que necesita un margen mayor: con 12
// como en el resto, una clase de dos horas se quedaba sin cuota a mitad.
const PRESUPUESTOS = {
  transcribe: { hits: 40, ventanaMs: RATE_WINDOW_MS },
  condense: { hits: 6, ventanaMs: RATE_WINDOW_MS },
  estudiar: { hits: 12, ventanaMs: RATE_WINDOW_MS }
};

// IPv4 en notacion decimal punteada.
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
// IPv6 abreviada, con una sola doble coma como maximo.
const IPV6 = /^(?:[0-9a-f]{1,4}:){1,7}[0-9a-f]{1,4}$|^::(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4}$|^(?:[0-9a-f]{1,4}:){1,7}:$/i;

function headerValue(headers, name) {
  try {
    if (!headers) return '';
    if (typeof headers.get === 'function') return String(headers.get(name) || '');
    return String(headers[name] || headers[name.toLowerCase()] || '');
  } catch {
    return '';
  }
}

function esIPv4(valor) {
  if (!IPV4.test(valor)) return false;
  return valor.split('.').every((parte) => {
    if (parte.length > 1 && parte[0] === '0') return false;
    const n = Number(parte);
    return Number.isInteger(n) && n >= 0 && n <= 255;
  });
}

function esIPv6(valor) {
  return IPV6.test(valor) && /[0-9a-f]/i.test(valor);
}

/**
 * Extrae la IP del cliente usando las cabeceras que la plataforma controla.
 *
 * El orden importa: `x-forwarded-for` es una lista donde la convencion de
 * proxy es ANADIR la IP real al final, mientras que el primer elemento es el
 * que puede enviar el cliente. Por eso se toma el ultimo. `x-vercel-forwarded-for`
 * es la que Vercel garantiza y no la puede falsear el cliente.
 *
 * Antes se tomaba el primer elemento de x-forwarded-for, lo que permitia
 * rotar la IP en cada peticion para crear cubetas nuevas y evadir el limite.
 */
function ipDeCabeceras(headers) {
  const plataforma = headerValue(headers, 'x-vercel-forwarded-for').trim();
  if (plataforma) return plataforma;

  const real = headerValue(headers, 'x-real-ip').trim();
  if (real) return real;

  const reenviada = headerValue(headers, 'x-forwarded-for')
    .split(',')
    .map((parte) => parte.trim())
    .filter(Boolean);
  // Una lista de un solo elemento la envia el cliente y no prueba nada: se
  // descarta. Con dos o mas, el ultimo lo anade el proxy y es la IP real.
  if (reenviada.length > 1) return reenviada[reenviada.length - 1];

  return '';
}

function normalizaIp(valor) {
  const bruto = String(valor || '').split(',')[0].trim().replace(/^\[|\]$/g, '');
  if (!bruto || /[<>;"'\\\s]/.test(bruto)) return 'desconocida';
  if (esIPv4(bruto) || esIPv6(bruto)) return bruto.toLowerCase();
  return 'desconocida';
}

function ipDePeticion(req) {
  const desdeCabeceras = ipDeCabeceras(req && req.headers);
  if (desdeCabeceras) return normalizaIp(desdeCabeceras);
  const socket = req && req.socket && req.socket.remoteAddress;
  return normalizaIp(socket || '');
}

/**
 * Registra consumo y decide si la peticion puede continuar.
 *
 * Devuelve { key, limited, restantes, presupuesto }.
 */
export function clientLimit(req, options = {}) {
  const prefijo = String(options.prefijo || 'api').replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'api';
  const configuracion = PRESUPUESTOS[prefijo] || { hits: RATE_MAX_HITS, ventanaMs: RATE_WINDOW_MS };
  const ventanaMs = Number.isFinite(options.ventanaMs) ? Math.max(1, options.ventanaMs) : configuracion.ventanaMs;
  const maxHits = Number.isFinite(options.maxHits) ? Math.max(1, options.maxHits) : configuracion.hits;

  const key = `ip:${ipDePeticion(req)}`;
  const bucketKey = `${prefijo}:${key}`;
  const ahora = Date.now();

  try {
    const previo = RATE_BUCKETS.get(bucketKey);
    if (!previo || ahora - previo.startedAt >= ventanaMs) {
      RATE_BUCKETS.set(bucketKey, { startedAt: ahora, hits: 1 });
      if (RATE_BUCKETS.size > RATE_MAX_BUCKETS) {
        // Se expulsa la cubeta mas antigua por insercion. Un atacante que
        // inunde IPs distintas podria reiniciar los contadores de otros, asi
        // que se limita cuantas cubetas se guardan.
        const masAntigua = RATE_BUCKETS.keys().next().value;
        if (masAntigua !== undefined) RATE_BUCKETS.delete(masAntigua);
      }
      return { key, limited: false, restantes: maxHits - 1, presupuesto: maxHits };
    }

    previo.hits += 1;
    const restantes = Math.max(0, maxHits - previo.hits);
    return { key, limited: previo.hits > maxHits, restantes, presupuesto: maxHits };
  } catch {
    // Un fallo del limitador no debe tumbar la peticion.
    return { key, limited: false, restantes: -1, presupuesto: maxHits };
  }
}

/**
 * Registra una llamada al proveedor de IA. Se cuenta por separado del
 * presupuesto de peticiones HTTP porque una sola peticion puede costar varias
 * llamadas al modelo (por ejemplo, el reintento de JSON). Asi el limite
 * refleja el coste real, no el numero de requests.
 */
export function consumeLlamada(prefijo, key) {
  const configuracion = PRESUPUESTOS[prefijo] || { hits: RATE_MAX_HITS, ventanaMs: RATE_WINDOW_MS };
  const bucketKey = `llamadas:${prefijo}:${key}`;
  const ahora = Date.now();
  try {
    const previo = RATE_BUCKETS.get(bucketKey);
    if (!previo || ahora - previo.startedAt >= configuracion.ventanaMs) {
      RATE_BUCKETS.set(bucketKey, { startedAt: ahora, hits: 1 });
      return { allowed: true, restantes: configuracion.hits - 1 };
    }
    previo.hits += 1;
    return { allowed: previo.hits <= configuracion.hits, restantes: Math.max(0, configuracion.hits - previo.hits) };
  } catch {
    return { allowed: true, restantes: -1 };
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
  try {
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.length;
      if (total > maxBytes) {
        destroyBody(req);
        throw tooLargeError(maxBytes);
      }
      chunks.push(buffer);
    }
  } catch (error) {
    if (error?.code === 'PAYLOAD_TOO_LARGE') throw error;
    throw error;
  }
  return Buffer.concat(chunks, total);
}
