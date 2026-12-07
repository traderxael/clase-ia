// Autorización de los endpoints web.
//
// Antes de este cambio, `process.env.GROQ_API_KEY || req.headers['x-groq-key']`
// hacía que la clave del servidor ganara siempre: cualquier visitante anónimo
// gastaba la cuota del dueño y la clave del usuario se ignoraba en silencio.
//
// Ahora hay dos rutas explícitas:
//   - BYOK: la petición trae x-groq-key y se usa esa clave.
//   - Cuota del operador: sin x-groq-key, se exige CLASELAB_APP_TOKEN.

import test from 'node:test';
import assert from 'node:assert/strict';
import { resolverCredencial, origenPermitido } from '../server/credenciales.mjs';

function cabeceras(mapa = {}) {
  return { get: (nombre) => mapa[nombre] ?? null };
}

test('la clave propia del cliente se respeta aunque exista GROQ_API_KEY en el servidor', () => {
  const resultado = resolverCredencial(
    cabeceras({ 'x-groq-key': 'CLAVE_DEL_CLIENTE' }),
    { GROQ_API_KEY: 'CLAVE_DEL_SERVIDOR' }
  );
  assert.equal(resultado.ok, true);
  assert.equal(resultado.key, 'CLAVE_DEL_CLIENTE');
  assert.equal(resultado.origen, 'cliente');
});

test('sin clave propia, la cuota del servidor exige CLASELAB_APP_TOKEN', () => {
  const entorno = { GROQ_API_KEY: 'CLAVE_DEL_SERVIDOR' };

  const sinToken = resolverCredencial(cabeceras({}), entorno);
  assert.equal(sinToken.ok, false);
  assert.equal(sinToken.status, 401, 'sin token debe rechazarse con 401, no con 500');

  const tokenInvalido = resolverCredencial(cabeceras({ 'x-app-token': 'otro' }), entorno);
  assert.equal(tokenInvalido.ok, false);
  assert.equal(tokenInvalido.status, 401);

  const conToken = resolverCredencial(
    cabeceras({ 'x-app-token': 'token-bueno' }),
    { GROQ_API_KEY: 'CLAVE_DEL_SERVIDOR', CLASELAB_APP_TOKEN: 'token-bueno' }
  );
  assert.equal(conToken.ok, true);
  assert.equal(conToken.key, 'CLAVE_DEL_SERVIDOR');
  assert.equal(conToken.origen, 'servidor');
});

test('si no hay CLASELAB_APP_TOKEN, la cuota del servidor queda deshabilitada', () => {
  const resultado = resolverCredencial(cabeceras({}), { GROQ_API_KEY: 'CLAVE_DEL_SERVIDOR' });
  assert.equal(resultado.ok, false);
  assert.equal(resultado.status, 401);
  assert.match(resultado.error, /CLASELAB_APP_TOKEN/);
});

test('sin ninguna credencial configurada la respuesta es 401, no 500', () => {
  const resultado = resolverCredencial(cabeceras({}), {});
  assert.equal(resultado.ok, false);
  assert.equal(resultado.status, 401);
});

test('el token se compara en tiempo constante y exige longitud exacta', () => {
  const entorno = { GROQ_API_KEY: 'K', CLASELAB_APP_TOKEN: 'abcdef' };
  assert.equal(resolverCredencial(cabeceras({ 'x-app-token': 'abcde' }), entorno).ok, false);
  assert.equal(resolverCredencial(cabeceras({ 'x-app-token': 'abcdef' }), entorno).ok, true);
});

test('el origen se valida contra la lista configurada', () => {
  const entorno = { CLASELAB_ORIGINS: 'https://clase-ia.vercel.app, https://otro.example' };
  assert.equal(origenPermitido(cabeceras({ origin: 'https://clase-ia.vercel.app' }), entorno), true);
  assert.equal(origenPermitido(cabeceras({ origin: 'https://otro.example' }), entorno), true);
  assert.equal(origenPermitido(cabeceras({ origin: 'https://malicioso.example' }), entorno), false);
  // Sin Origin configurada en la lista, todo se acepta: es el modo por defecto.
  assert.equal(origenPermitido(cabeceras({ origin: 'https://cualquier.example' }), {}), true);
});

test('los handlers de la API no resuelven la clave con el fallback antiguo', async () => {
  const { readFile } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const path = await import('node:path');
  const raiz = path.dirname(fileURLToPath(import.meta.url));

  for (const archivo of ['estudiar.js', 'transcribe.js']) {
    const fuente = await readFile(path.join(raiz, '..', 'api', archivo), 'utf8');
    assert.doesNotMatch(
      fuente,
      /process\.env\.GROQ_API_KEY\s*\|\|/,
      `${archivo} conserva el fallback que hace ganar la clave del servidor`
    );
    assert.match(
      fuente,
      /resolverCredencial\(/,
      `${archivo} debe usar resolverCredencial`
    );
    assert.match(
      fuente,
      /origenPermitido\(/,
      `${archivo} debe validar el Origin`
    );
  }
});
