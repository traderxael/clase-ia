'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
function extractFunction(name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `No se encontró ${name}`);
  const end = source.indexOf('\n}', start);
  assert.ok(end > start, `No se encontró el final de ${name}`);
  return source.slice(start, end + 2);
}

const sandbox = { module: { exports: {} } };
vm.runInNewContext([
  extractFunction('resetearTranscripcionFallida'),
  extractFunction('segmentosTutor'),
  extractFunction('urlBusquedaWeb'),
  'module.exports = { resetearTranscripcionFallida, segmentosTutor, urlBusquedaWeb };'
].join('\n'), sandbox, { filename: 'app-regression.js' });
const app = sandbox.module.exports;

const rec = {
  transcripcion: 'texto parcial',
  transcripcionSegmentos: [{ segmento: 0, texto: 'texto parcial' }],
  idioma: 'es',
  estado: 'transcribiendo',
  segmentos: [new Uint8Array([1]), new Uint8Array([2])]
};
app.resetearTranscripcionFallida(rec);
assert.equal(rec.estado, 'grabada');
assert.equal(rec.transcripcion, '');
assert.equal(rec.transcripcionSegmentos.length, 0);
assert.equal(rec.segmentos.length, 2, 'el audio original debe conservarse para reintentar');

const partes = app.segmentosTutor({ transcripcionSegmentos: [
  { segmento: 0, texto: 'Primer fragmento con contenido.' },
  { segmento: 1, texto: 'Segundo fragmento con contenido.' }
] });
assert.equal(partes.length, 2);
assert.equal(partes[1].audioIndex, 1);
assert.equal(partes[1].etiqueta, 'Segmento 2');
assert.equal(app.segmentosTutor({ transcripcion: 'Una transcripción antigua completa.' })[0].etiqueta, 'Clase completa');

assert.equal(app.urlBusquedaWeb('función lineal', 'google'), 'https://www.google.com/search?q=funci%C3%B3n%20lineal');
assert.match(app.urlBusquedaWeb('física', 'youtube'), /^https:\/\/www\.youtube\.com\/results\?search_query=/);
console.log('app regression tests: ok');
