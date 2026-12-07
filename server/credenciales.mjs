// Credenciales y autorización de los endpoints web.
//
// El problema que corrige: `process.env.GROQ_API_KEY || req.headers['x-groq-key']`
// siempre resolvia la clave del servidor cuando estaba configurada. Cualquier
// visitante anónimo gastaba la cuota del dueño, y la clave que el usuario
// guardaba en Ajustes se ignoraba en silencio.
//
// Ahora hay dos rutas explicitas y separadas:
//
//   1. BYOK (el usuario paga): la peticion trae `x-groq-key`. Se usa esa clave.
//      No requiere ningun token del servidor.
//   2. Cuota del operador: la peticion NO trae `x-groq-key` y el servidor tiene
//      `GROQ_API_KEY`. Entonces se exige `CLASELAB_APP_TOKEN`: sin ese token la
//      peticion se rechaza con 401. Si el token no esta configurado, este modo
//      queda deshabilitado por completo: no existe ruta anonima a la cuota del
//      operador.

const MAX_KEY_CHARS = 500;
const MAX_TOKEN_CHARS = 200;

function textoAcotado(valor, maximo) {
  if (valor === null || valor === undefined) return '';
  if (!['string', 'number', 'boolean'].includes(typeof valor)) return '';
  return String(valor).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maximo);
}

function cabecera(headers, nombre) {
  if (!headers) return '';
  if (typeof headers.get === 'function') return textoAcotado(headers.get(nombre), MAX_KEY_CHARS);
  const directo = headers[nombre] ?? headers[nombre.toLowerCase()];
  return textoAcotado(directo, MAX_KEY_CHARS);
}

/** Clave propia del cliente (modelo BYOK). */
function clavePropia(headers) {
  return textoAcotado(cabecera(headers, 'x-groq-key'), MAX_KEY_CHARS);
}

/** Token de aplicacion que habilita el uso de la cuota del operador. */
function tokenApp(headers) {
  return textoAcotado(cabecera(headers, 'x-app-token'), MAX_TOKEN_CHARS);
}

/** Compara dos tokens en tiempo constante para no filtrar por temporizacion. */
function compararTokens(a, b) {
  if (!a || !b) return false;
  if (a.length !== b.length) return false;
  let diferencia = 0;
  for (let i = 0; i < a.length; i++) diferencia |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferencia === 0;
}

/**
 * Resuelve la credencial de una peticion.
 *
 * Devuelve { ok: true, key, origen } cuando hay una credencial valida, o
 * { ok: false, status, error } con el motivo del rechazo.
 */
export function resolverCredencial(headers, entorno = process.env) {
  const propia = clavePropia(headers);
  if (propia) return { ok: true, key: propia, origen: 'cliente' };

  const claveServidor = textoAcotado(entorno.GROQ_API_KEY, MAX_KEY_CHARS);
  if (!claveServidor) {
    return {
      ok: false,
      status: 401,
      error: 'Falta la clave de API. Configura GROQ_API_KEY en el servidor o pega tu clave de Groq en Ajustes.'
    };
  }

  const esperado = textoAcotado(entorno.CLASELAB_APP_TOKEN, MAX_TOKEN_CHARS);
  if (!esperado) {
    return {
      ok: false,
      status: 401,
      error: 'La cuota compartida del servidor esta deshabilitada: falta configurar CLASELAB_APP_TOKEN. Usa tu propia clave en Ajustes.'
    };
  }

  const recibido = tokenApp(headers);
  if (!compararTokens(recibido, esperado)) {
    return {
      ok: false,
      status: 401,
      error: 'Token de aplicacion invalido o ausente. Usa tu propia clave en Ajustes o pide el token de la app.'
    };
  }

  return { ok: true, key: claveServidor, origen: 'servidor' };
}

/**
 * Valida el origen de la peticion. Sin esto, /api/transcribe acepta un POST
 * cross-origin con Content-Type:text/plain (CORS-safelisted, sin preflight) y
 * un tercero puede gastar la cuota sin leer la respuesta.
 */
export function origenPermitido(headers, entorno = process.env) {
  const permitidos = String(entorno.CLASELAB_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (!permitidos.length) return true;

  const origen = textoAcotado(cabecera(headers, 'origin'), 300);
  if (!origen) return true;
  return permitidos.includes(origen);
}
