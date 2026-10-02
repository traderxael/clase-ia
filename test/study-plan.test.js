'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'study-plan.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manus-routes.json'), 'utf8'));

assert.match(source, /materiaId/);
assert.match(source, /README-para-otra-IA\.md/);
assert.match(source, /function validateStudyPackage/);
assert.match(source, /Orden de lectura/);
assert.match(source, /Por confirmar/);
assert.match(source, /Formato de respuesta recomendado/);
assert.deepEqual(
  manifest.routes.map((r) => r.path),
  ['/', '/#grabar', '/#clases', '/#plan', '/#horario', '/#escuchar', '/#exportar', '/#ajustes']
);

const start = source.indexOf('function crc32');
const end = source.indexOf('async function exportStudyPackage');
assert.ok(start >= 0 && end > start, 'No se encontraron las utilidades ZIP');
const zipModule = source.slice(start, end) + '\nmodule.exports = { zipStore };';
const sandbox = { module: { exports: {} }, TextEncoder, Uint8Array, DataView, Blob, Object, Math };
vm.runInNewContext(zipModule, sandbox, { filename: 'study-plan.zip.js' });
const blob = sandbox.module.exports.zipStore({
  'README-para-otra-IA.md': 'Paquete de prueba\n',
  'materias.json': JSON.stringify([{ id: 'ingles', nombre: 'Inglés' }])
});

(async () => {
  const zipPath = path.join(os.tmpdir(), `claselab-${process.pid}.zip`);
  fs.writeFileSync(zipPath, Buffer.from(await blob.arrayBuffer()));
  execFileSync('unzip', ['-t', zipPath], { stdio: 'pipe' });
  const list = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
  assert.match(list, /README-para-otra-IA\.md/);
  assert.match(list, /materias\.json/);
  fs.unlinkSync(zipPath);
  console.log('study-plan tests: ok');
})().catch((error) => { console.error(error); process.exitCode = 1; });
