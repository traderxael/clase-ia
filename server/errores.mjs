// Mapeo de errores del proveedor y redaccion de mensajes.
//
// Antes, el mensaje del proveedor se reenviaba al cliente tal cual y su status
// se copiaba al endpoint. Eso producia dos problemas: el texto de Groq puede
// incluir fragmentos de la clave o limites internos, y un 429 del proveedor
// (cuota agotada) se reportaba como 502 "error del servidor".

/**
 * Convierte un status del proveedor en el status que ve el cliente.
 *
 *   401/403 -> 401  (credencial invalida: el cliente debe revisarla)
 *   429     -> 429  (cuota agotada: es un limite, no un fallo del servidor)
 *   413     -> 413  (el audio o el prompt excede lo que el proveedor acepta)
 *   timeout -> 504  (el proveedor no respondio a tiempo)
 *   resto   -> 502  (fallo del proveedor)
 */
export function statusPublico(statusProveedor) {
  if (statusProveedor === 401 || statusProveedor === 403) return 401;
  if (statusProveedor === 429) return 429;
  if (statusProveedor === 413) return 413;
  return 502;
}

/**
 * Mensaje que se devuelve al cliente segun el status del proveedor. Nunca
 * incluye el texto crudo del proveedor: ese texto puede filtrar fragmentos de
 * la clave o limites internos del proveedor.
 */
export function mensajePublico(statusProveedor, contexto = 'la IA') {
  if (statusProveedor === 401 || statusProveedor === 403) {
    return 'La clave de API no es valida o no tiene permiso. Revisa la clave en Ajustes.';
  }
  if (statusProveedor === 429) {
    return `Se alcanzo el limite de uso de ${contexto}. Espera un momento e intentalo de nuevo.`;
  }
  if (statusProveedor === 413) {
    return `El contenido es demasiado grande para ${contexto}. Divídelo en segmentos mas cortos.`;
  }
  return `No se pudo completar la peticion a ${contexto}. Intentalo de nuevo en un momento.`;
}

/** Error normalizado para lanzar desde los handlers. */
export function errorPublico(statusProveedor, contexto = 'la IA') {
  return Object.assign(new Error(mensajePublico(statusProveedor, contexto)), {
    status: statusPublico(statusProveedor),
    statusProveedor
  });
}

/** Detecta un AbortError por timeout. */
export function esTimeout(error) {
  if (!error) return false;
  if (error.name === 'TimeoutError') return true;
  if (error.name === 'AbortError') return true;
  return /timeout|timed out|aborted/i.test(String(error.message || ''));
}
