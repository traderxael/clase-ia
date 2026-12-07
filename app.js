'use strict';

/* ══════════ ClaseLab — lógica ══════════ */

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

let db = null;
let claseAbiertaId = null;
let currentRec = null;
let currentTab = 'transcripcion';
let ocupadoIA = false;
let screenWake = null;
let deferredPrompt = null;

let filtroActivo = '';
const FILTRO_FAV = '__fav__';

const busq = { idx: 0, total: 0 };
const quizEstado = { respuestas: 0, bien: 0, orden: [], falladas: new Set(), soloFalladas: false };
let fcEstado = { idx: 0, sabidas: new Set() };
function resetQuizEstado() {
  quizEstado.respuestas = 0;
  quizEstado.bien = 0;
  quizEstado.orden = [];
  quizEstado.falladas = new Set();
}
function resetFlashcardEstado() {
  fcEstado = { idx: 0, sabidas: new Set() };
}
// Token de secuencia de la vista de detalle. abrirClase y renderDetalle son
// async: si el usuario abre la clase A y luego la B, la respuesta de A puede
// llegar despues y dejar el DOM mostrando A mientras claseAbiertaId es B.
// Cada apertura incrementa el token y un render obsoleto se descarta.
let detalleToken = 0;

let studyMode = 'mixto';
let studySession = null;

/* ── Helpers ── */
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function haptic(ms) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch {}
}
function fmtDur(ms) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 60) return min + ' min';
  return Math.floor(min / 60) + ' h ' + (min % 60) + ' min';
}
function fmtReloj(ms) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60), h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, '0'), ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}
function fmtFecha(iso) {
  const d = new Date(iso);
  const hora = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date().toDateString()) return 'hoy ' + hora;
  return d.toLocaleDateString('es', { day: 'numeric', month: 'short' }) + ' · ' + hora;
}
function contarPalabras(t) { return String(t).split(/\s+/).filter(Boolean).length; }
function msgVacio(icono, texto) {
  return `<div class="vacio"><div style="font-size:36px;margin-bottom:8px">${icono}</div><div>${texto}</div></div>`;
}
function slugNombre(t) {
  return String(t).replace(/[^\w\sáéíóúñÁÉÍÓÚÑüÜ-]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'clase';
}
function sanitizeRecordId(value) {
  const core = window.ClaseLabStudy && window.ClaseLabStudy.sanitizeRecordId;
  if (typeof core === 'function') return core(value);
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value) ? value : null;
}
async function hashSegmento(segmento) {
  if (!segmento) return '0';
  let bytes;
  if (segmento instanceof ArrayBuffer) bytes = new Uint8Array(segmento);
  else if (ArrayBuffer.isView(segmento)) bytes = new Uint8Array(segmento.buffer, segmento.byteOffset, segmento.byteLength);
  else if (typeof segmento.arrayBuffer === 'function') bytes = new Uint8Array(await segmento.arrayBuffer());
  else return '0';
  const source = new Uint8Array(bytes);
  return crypto.subtle.digest('SHA-256', source).then(buf =>
    Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
  );
}
function checkpointTranscripcion(rec, i, hash, texto, idioma) {
  rec.transcriptionSegments = Array.isArray(rec.transcriptionSegments) ? rec.transcriptionSegments : [];
  // Un segmento se identifica por (index, hash), no solo por hash: dos
  // tramos de audio identicos (silencio) comparten hash y no deben
  // expulsarse entre si. Rehacer checkpoint del mismo index+hash si
  // debe reemplazar la entrada, no duplicarla.
  const otros = rec.transcriptionSegments.filter((s) => s && (s.index !== i || s.hash !== hash));
  otros.push({ index: i, hash, texto: String(texto || ''), idioma: String(idioma || '') });
  rec.transcriptionSegments = otros.sort((a, b) => a.index - b.index);
  rec.transcripcion = reconstruirTranscripcion(rec);
  if (idioma) rec.idioma = String(idioma);
  rec.estado = 'transcribiendo';
  return rec;
}
function reconstruirTranscripcion(rec) {
  if (!rec || !Array.isArray(rec.transcriptionSegments)) return String((rec && rec.transcripcion) || '');
  return rec.transcriptionSegments
    .filter((s) => s && Number.isInteger(s.index) && s.index >= 0 && typeof s.hash === 'string' && typeof s.texto === 'string')
    .sort((a, b) => a.index - b.index)
    .map((s) => s.texto)
    .filter(Boolean)
    .join('\n\n');
}
function materialEstudio(rec) {
  return {
    transcripcion: rec.transcripcion, resumen: rec.resumen, puntos_clave: rec.puntos_clave, conceptos: rec.conceptos,
    notas_md: rec.notas_md, quiz: rec.quiz, flashcards: rec.flashcards,
    preguntas_examen: rec.preguntas_examen, errores_comunes: rec.errores_comunes,
    completar_huecos: rec.completar_huecos, respuestas_cortas: rec.respuestas_cortas
  };
}
function fingerprintMaterial(rec) {
  const core = window.ClaseLabStudy && window.ClaseLabStudy.materialFingerprint;
  const material = materialEstudio(rec);
  return typeof core === 'function' ? core(material) : '';
}
function invalidateStudyMaterial(rec) {
  if (!rec) return rec;
  rec.materialVersion = Number.isSafeInteger(rec.materialVersion) && rec.materialVersion > 0 ? rec.materialVersion : 1;
  rec.studyState = rec.studyState && typeof rec.studyState === 'object' && !Array.isArray(rec.studyState) ? rec.studyState : {};
  rec.studySessions = Array.isArray(rec.studySessions) ? rec.studySessions : [];
  const fp = fingerprintMaterial(rec);
  if (fp && rec.materialFingerprint && rec.materialFingerprint !== fp) {
    rec.materialVersion += 1;
    rec.materialFingerprint = fp;
    rec.studyState = {};
    rec.studySessions = [];
    rec.dominio = { quizMejor: null, quizHistorial: [], tarjetasSabidas: [] };
  } else if (fp) {
    rec.materialFingerprint = fp;
  }
  return rec;
}
function invalidarMaterialPorAudio(rec) {
  if (!rec) return rec;
  rec.transcriptionSegments = [];
  rec.transcripcion = '';
  rec.estado = 'grabada';
  return invalidateStudyMaterial(rec);
}
/* Sanea texto libre del usuario: quita caracteres de control y comillas para
 * que el dato no pueda romper un contexto de JavaScript si algún día vuelve
 * a interpolarse en un atributo. La forma canónica es texto plano. */
function saneaTextoMateria(valor, max) {
  return String(valor == null ? '' : valor)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/["'`\\<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max || 40);
}

function normalizarRegistro(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  const id = sanitizeRecordId(c.id);
  if (!id || id === '__draft__' || id === '__proto__' || id === 'prototype' || id === 'constructor') return null;
  const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
  // Defence en profondeur: la materia es texto libre del usuario y termina en
  // data-args. Aunque la delegación ya impide que se interprete como código,
  // se eliminan comillas y caracteres de control para que el dato sea
  // seguro en cualquier contexto (filtros, exportaciones, otras salidas).
  const saneaTexto = (v, max) => saneaTextoMateria(v, max);
  const arr = (v, max) => Array.isArray(v) ? v.filter((x) => x != null).slice(0, max) : [];
  const puntos = arr(c.puntos_clave, 100).filter((x) => ['string', 'number'].includes(typeof x)).map(String);
  const errores = arr(c.errores_comunes, 100).filter((x) => ['string', 'number'].includes(typeof x)).map(String);
  const conceptos = arr(c.conceptos, 200).filter((x) => x && typeof x === 'object' && !Array.isArray(x))
    .map((x) => ({ termino: str(x.termino, 200), definicion: str(x.definicion, 1000) }))
    .filter((x) => x.termino || x.definicion);
  const preguntas = arr(c.preguntas_examen, 200).map((x) => {
    if (typeof x === 'string') return { pregunta: x.slice(0, 1000) };
    if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
    const item = { pregunta: str(x.pregunta, 1000), respuesta: str(x.respuesta, 2000) };
    if (str(x.explicacion, 2000)) item.explicacion = str(x.explicacion, 2000);
    return item;
  }).filter(Boolean);
  const quiz = arr(c.quiz, 500).filter((x) => x && typeof x === 'object' && !Array.isArray(x))
    .map((q) => {
      const opciones = arr(q.opciones, 20).filter((x) => ['string', 'number'].includes(typeof x)).map(String);
      const pregunta = str(q.pregunta, 1000);
      return { pregunta, opciones, correcta: Number.isInteger(q.correcta) && q.correcta >= 0 && q.correcta < opciones.length ? q.correcta : null,
        tipo: str(q.tipo, 20), explicacion: str(q.explicacion, 2000) };
    })
    .filter((q) => q.pregunta && q.opciones.length && q.correcta != null);
  const flashcards = arr(c.flashcards, 500).filter((x) => x && typeof x === 'object' && !Array.isArray(x))
    .map((x) => {
      const item = { frente: str(x.frente, 1000), reverso: str(x.reverso, 2000) };
      if (str(x.explicacion, 2000)) item.explicacion = str(x.explicacion, 2000);
      return item;
    })
    .filter((x) => x.frente || x.reverso);
  const completar_huecos = arr(c.completar_huecos, 500).filter((x) => x && typeof x === 'object' && !Array.isArray(x))
    .map((x) => ({ frase: str(x.frase || x.texto || x.enunciado, 1500), respuesta: str(x.respuesta || x.relleno, 500), explicacion: str(x.explicacion, 2000) }))
    .filter((x) => x.frase && x.respuesta);
  const respuestas_cortas = arr(c.respuestas_cortas, 500).filter((x) => x && typeof x === 'object' && !Array.isArray(x))
    .map((x) => ({ pregunta: str(x.pregunta, 1500), respuesta: str(x.respuesta, 2000), explicacion: str(x.explicacion, 2000) }))
    .filter((x) => x.pregunta);
  const marcas = arr(c.marcas, 500).filter((x) => x && typeof x === 'object' && !Array.isArray(x))
    .map((x) => ({ seg: Math.max(1, Number.isSafeInteger(x.seg) ? x.seg : 1), t: Number.isFinite(x.t) ? x.t : 0, label: str(x.label, 200) }));
  const dominio = c.dominio && typeof c.dominio === 'object' && !Array.isArray(c.dominio) ? c.dominio : {};
  const rec = baseRec({
    id, titulo: str(c.titulo, 300) || 'Clase importada',
    fecha: str(c.fecha, 100) || new Date().toISOString(),
    duracion: Number.isFinite(c.duracion) && c.duracion >= 0 ? c.duracion : 0,
    mime: str(c.mime, 200), ext: str(c.ext, 20),
    segmentos: [], segmentosCount: Number.isSafeInteger(c.segmentosCount) ? c.segmentosCount : 0,
    transcripcion: str(c.transcripcion, 2000000), idioma: str(c.idioma, 30),
    resumen: str(c.resumen, 50000), puntos_clave: puntos, conceptos, notas_md: str(c.notas_md, 1000000),
    quiz, flashcards, preguntas_examen: preguntas, errores_comunes: errores,
    completar_huecos, respuestas_cortas, materia: saneaTexto(c.materia, 40), favorito: c.favorito === true, marcas,
    dominio: {
      quizMejor: Number.isFinite(dominio.quizMejor) ? dominio.quizMejor : null,
      quizHistorial: arr(dominio.quizHistorial, 200).filter((x) => x && typeof x === 'object'),
      tarjetasSabidas: arr(dominio.tarjetasSabidas, 500).filter(Number.isSafeInteger)
    },
    materialVersion: Number.isSafeInteger(c.materialVersion) && c.materialVersion > 0 ? c.materialVersion : 1,
    studyState: c.studyState && typeof c.studyState === 'object' && !Array.isArray(c.studyState) ? c.studyState : {},
    studySessions: arr(c.studySessions, 500).filter((x) => x && typeof x === 'object'),
    transcriptionSegments: [], studyMode: str(c.studyMode, 30) || 'mixto'
  });
  invalidateStudyMaterial(rec);
  if (!rec.transcripcion && !rec.notas_md) rec.estado = 'grabada';
  else if (rec.notas_md || rec.quiz.length) rec.estado = 'estudio';
  else rec.estado = 'transcrita';
  return rec;
}
let toastTimer = null;
function toast(msg, tipo) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'visible ' + (tipo || '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, 3200);
}

/* ── Ajustes locales (tema, calidad) ── */
function getTema() { return localStorage.getItem('claselab_tema') || 'dark'; }
function setTema(tema) {
  localStorage.setItem('claselab_tema', tema);
  document.documentElement.setAttribute('data-theme', tema);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = tema === 'light' ? '#f3f4fb' : '#0f1226';
  pintarSegTema();
  toast(tema === 'light' ? 'Tema claro ☀️' : 'Tema oscuro 🌙', 'ok');
}
function toggleTema() { setTema(getTema() === 'dark' ? 'light' : 'dark'); }
function pintarSegTema() {
  const t = getTema();
  const btn = $('#btn-tema');
  if (btn) btn.textContent = t === 'dark' ? '🌙' : '☀️';
  $$('#seg-tema button').forEach((b) => b.classList.toggle('on', b.dataset.tema === t));
}
// Un valor corrupto en localStorage devolvia NaN, y con NaN la comparacion de
// rotacion de segmentos nunca era cierta: la grabacion crecia sin limite hasta
// superar el limite de 3.8 MB del endpoint de transcripcion.
const BITRATES_VALIDOS = [32000, 48000, 64000, 96000];
function getBitrate() {
  const valor = parseInt(localStorage.getItem('claselab_bitrate') || '', 10);
  return BITRATES_VALIDOS.includes(valor) ? valor : 48000;
}
function setBitrate(br) {
  localStorage.setItem('claselab_bitrate', String(br));
  pintarSegBitrate();
  toast('Calidad guardada ✓', 'ok');
}
function pintarSegBitrate() {
  const br = String(getBitrate());
  $$('#seg-calidad button').forEach((b) => b.classList.toggle('on', b.dataset.br === br));
}
function segmentMsPara(bitrate) {
  const maxBytes = 3.8 * 1024 * 1024;
  const tasa = Number.isFinite(bitrate) && bitrate > 0 ? bitrate : 48000;
  const seg = Math.floor((maxBytes * 8) / tasa);
  return Math.min(10 * 60 * 1000, Math.max(60000, seg * 1000));
}

/* ── Markdown mínimo → HTML ── */
// Escapa por si misma antes de aplicar el markdown: antes el escapado
// dependia de que md2html hubiera escapado la linea entera antes de llamar.
// Ese acoplamiento hacia que inlineMd, usada fuera de md2html, devolviera HTML
// crudo. Ahora es segura por construccion.
function inlineMd(s) {
  return esc(String(s == null ? '' : s))
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}
function md2html(md) {
  if (!md) return '';
  // El escapado lo hace inlineMd en cada rama (ver la nota ahi). Aqui solo
  // se parte en lineas y se detectan los bloques.
  const s = String(md);
  const lines = s.split('\n');
  let html = '', enLista = false, enOl = false;
  const cerrarListas = () => {
    if (enLista) { html += '</ul>'; enLista = false; }
    if (enOl) { html += '</ol>'; enOl = false; }
  };
  for (const line of lines) {
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      cerrarListas();
      const nivel = Math.min(h[1].length + 1, 5);
      html += `<h${nivel}>${inlineMd(h[2])}</h${nivel}>`;
    } else if (/^\s*[-*•]\s+/.test(line)) {
      if (enOl) { html += '</ol>'; enOl = false; }
      if (!enLista) { html += '<ul>'; enLista = true; }
      html += `<li>${inlineMd(line.replace(/^\s*[-*•]\s+/, ''))}</li>`;
    } else if (/^\s*\d+[.)]\s+/.test(line)) {
      if (enLista) { html += '</ul>'; enLista = false; }
      if (!enOl) { html += '<ol>'; enOl = true; }
      html += `<li>${inlineMd(line.replace(/^\s*\d+[.)]\s+/, ''))}</li>`;
    } else if (/^\s*>\s?/.test(line)) {
      cerrarListas();
      html += `<blockquote>${inlineMd(line.replace(/^\s*>\s?/, ''))}</blockquote>`;
    } else if (!line.trim()) {
      cerrarListas();
    } else {
      cerrarListas();
      html += `<p>${inlineMd(line)}</p>`;
    }
  }
  cerrarListas();
  return html;
}

/* ── IndexedDB ── */
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('claselab', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('grabaciones')) {
        req.result.createObjectStore('grabaciones', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      db = req.result;
      // Si otra pestana sube la version, esta conexion la bloquea. Sin esto,
      // la siguiente pestana queda esperando un upgrade que nunca llega.
      db.onversionchange = () => { db.close(); db = null; };
      resolve();
    };
    req.onerror = () => reject(req.error);
    // Otra pestana mantiene abierta una version anterior: la apertura queda
    // bloqueada y la promesa no resolvia nunca, dejando la app colgada sin
    // ningun aviso al usuario.
    req.onblocked = () => {
      reject(new Error('Cierra las otras pestanas de ClaseLab para continuar.'));
    };
  });
}
// dbAll(conAudio): conAudio=false omite los Blobs de audio. La lista, los
// filtros y las estadisticas no los necesitan, y traerlos en cada render
// cargaba en memoria todo el audio de todas las clases.
function dbAll(opciones) {
  const conAudio = !(opciones && opciones.conAudio === false);
  return new Promise((resolve, reject) => {
    const req = db.transaction('grabaciones', 'readonly').objectStore('grabaciones').getAll();
    req.onsuccess = () => resolve((req.result || []).filter((r) => r && r.id !== '__draft__' && /^[A-Za-z0-9_-]{1,100}$/.test(String(r.id))).map((r) => baseRec(Object.assign({}, r, {
      segmentos: conAudio && Array.isArray(r.segmentos) ? r.segmentos : [],
      segmentosCount: Number.isSafeInteger(r.segmentosCount) ? r.segmentosCount : (Array.isArray(r.segmentos) ? r.segmentos.length : 0),
      marcas: Array.isArray(r.marcas) ? r.marcas : [],
      puntos_clave: Array.isArray(r.puntos_clave) ? r.puntos_clave : [],
      conceptos: Array.isArray(r.conceptos) ? r.conceptos : [],
      quiz: Array.isArray(r.quiz) ? r.quiz : [],
      flashcards: Array.isArray(r.flashcards) ? r.flashcards : [],
      preguntas_examen: Array.isArray(r.preguntas_examen) ? r.preguntas_examen : [],
      errores_comunes: Array.isArray(r.errores_comunes) ? r.errores_comunes : []
    }))));
    req.onerror = () => reject(req.error);
  });
}
function dbGet(id) {
  return new Promise((resolve, reject) => {
    const req = db.transaction('grabaciones', 'readonly').objectStore('grabaciones').get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}
function dbPut(rec) {
  return new Promise((resolve, reject) => {
    // Se espera a que la TRANSACCION confirme, no a que la peticion termine:
    // una transaccion puede abortar despues (por ejemplo, al agotar la cuota)
    // y la promesa resolveria igual, haciendo creer al llamador que escribio.
    const tx = db.transaction('grabaciones', 'readwrite');
    tx.objectStore('grabaciones').put(rec);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('La escritura se abortó'));
    tx.onerror = () => reject(tx.error || new Error('Error al escribir en la base de datos'));
  });
}
function dbDel(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('grabaciones', 'readwrite');
    tx.objectStore('grabaciones').delete(id);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('El borrado se abortó'));
    tx.onerror = () => reject(tx.error || new Error('Error al borrar de la base de datos'));
  });
}
function baseRec(extra) {
  return Object.assign({
    transcripcion: '', idioma: '',
    resumen: '', puntos_clave: [], conceptos: [], notas_md: '',
    quiz: [], flashcards: [], preguntas_examen: [], errores_comunes: [],
    materia: '', materiaId: '', favorito: false, marcas: [],
    escucha: { minutos: 0, ultimaPosicion: { segmento: 0, segundos: 0 }, vocabulario: '', pronunciacion: '', traduccion: '', repeticiones: 0 },
    dominio: { quizMejor: null, quizHistorial: [], tarjetasSabidas: [] },
    materialVersion: 1, materialFingerprint: '', studyState: {}, studySessions: [],
    transcriptionSegments: [], studyMode: 'mixto', completar_huecos: [], respuestas_cortas: []

  }, extra || {});
}

/* ── Grabadora ── */
const REC = {
  activo: false, pausada: false,
  stream: null, recorder: null, mime: '', ext: 'webm',
  segmentos: [], pendiente: [],
  tActivo: 0, ultimoTick: 0, tSegInicio: 0, segIndex: 1,
  timerId: null, debeRotar: false,
  marcas: [], bitrate: 48000, segMs: 600000, ticks: 0
};

function pickMime() {
  const opts = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  if (!window.MediaRecorder) return '';
  for (const o of opts) { try { if (MediaRecorder.isTypeSupported(o)) return o; } catch {} }
  return '';
}

async function toggleGrabacion() {
  if (!REC.activo) return iniciarGrabacion(false);
  return togglePausa();
}

async function iniciarGrabacion(esContinuacion) {
  if (REC.activo) return;
  try {
    REC.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
  } catch {
    toast('No se pudo acceder al micrófono. Revisa los permisos.', 'error');
    return;
  }
  if (!window.MediaRecorder) {
    toast('Tu navegador no soporta grabación de audio.', 'error');
    REC.stream.getTracks().forEach((t) => t.stop());
    return;
  }
  if (!esContinuacion) {
    REC.mime = pickMime();
    REC.ext = REC.mime.includes('mp4') ? 'mp4' : REC.mime.includes('ogg') ? 'ogg' : 'webm';
    REC.segmentos = []; REC.pendiente = [];
    REC.tActivo = 0; REC.segIndex = 1; REC.marcas = [];
    REC.bitrate = getBitrate();
    REC.segMs = segmentMsPara(REC.bitrate);
  } else {
    if (!REC.mime) REC.mime = pickMime();
    if (!REC.segMs) REC.segMs = segmentMsPara(REC.bitrate || getBitrate());
  }
  REC.ultimoTick = Date.now(); REC.tSegInicio = REC.tActivo;
  REC.activo = true; REC.pausada = false; REC.debeRotar = false; REC.ticks = 0;

  iniciarRecorder();
  clearInterval(REC.timerId);
  REC.timerId = setInterval(tickRec, 250);
  iniciarNivel();
  try { screenWake = await navigator.wakeLock.request('screen'); } catch {}
  updateRecUI();
  haptic(30);
  toast(esContinuacion ? 'Grabación reanudada ▶️' : 'Grabando… 🎙️', 'ok');
}

function iniciarRecorder() {
  const opts = REC.mime
    ? { mimeType: REC.mime, audioBitsPerSecond: REC.bitrate || 48000 }
    : { audioBitsPerSecond: REC.bitrate || 48000 };
  let r;
  try { r = new MediaRecorder(REC.stream, opts); }
  catch (e) { toast('Error al iniciar la grabación: ' + e.message, 'error'); return; }
  REC.recorder = r;
  REC.tSegInicio = REC.tActivo;
  r.ondataavailable = (e) => { if (e.data && e.data.size) REC.pendiente.push(e.data); };
  r.onstop = onRecStop;
  r.onerror = () => { toast('Error durante la grabación.', 'error'); detenerGrabacion(); };
  try { r.start(1000); } catch { r.start(); }
}

function tickRec() {
  if (!REC.activo || REC.pausada) return;
  const now = Date.now();
  REC.tActivo += now - REC.ultimoTick;
  REC.ultimoTick = now;
  REC.ticks++;
  if (REC.ticks % 40 === 0) guardarBorrador();
  updateRecUI();
  if (REC.tActivo - REC.tSegInicio >= REC.segMs && REC.recorder && REC.recorder.state === 'recording') {
    REC.debeRotar = true;
    try { REC.recorder.stop(); } catch { REC.debeRotar = false; }
  }
}

function onRecStop() {
  if (REC.pendiente.length) {
    REC.segmentos.push(new Blob(REC.pendiente, { type: REC.mime || 'audio/webm' }));
    REC.pendiente = [];
  }
  if (!REC.activo) { finalizarGuardado(); return; }
  if (REC.debeRotar) {
    REC.debeRotar = false;
    REC.segIndex++;
    iniciarRecorder();
    guardarBorrador();
    updateRecUI();
  }
}

function togglePausa() {
  if (!REC.activo || !REC.recorder) return;
  if (REC.pausada) {
    try { REC.recorder.resume(); } catch {}
    REC.pausada = false;
    REC.ultimoTick = Date.now();
  } else {
    try { REC.recorder.pause(); } catch { toast('Tu navegador no permite pausar; la grabación continúa.', 'error'); return; }
    REC.pausada = true;
    guardarBorrador();
  }
  updateRecUI();
}

function marcarMomento() {
  if (!REC.activo) return;
  const tEnSeg = Math.max(0, REC.tActivo - REC.tSegInicio);
  REC.marcas.push({ seg: REC.segIndex, t: tEnSeg, label: 'Marca ' + (REC.marcas.length + 1) });
  haptic(20);
  toast('🔖 Marca guardada en ' + fmtReloj(REC.tActivo), 'ok');
  updateRecUI();
  guardarBorrador();
}

function detenerGrabacion() {
  if (!REC.activo) return;
  REC.activo = false;
  clearInterval(REC.timerId);
  try { if (screenWake) { screenWake.release(); screenWake = null; } } catch {}
  if (REC.recorder && REC.recorder.state !== 'inactive') {
    try { REC.recorder.stop(); } catch { finalizarGuardado(); }
  } else {
    finalizarGuardado();
  }
  updateRecUI();
}

function resetRecState() {
  REC.activo = false; REC.pausada = false;
  REC.segmentos = []; REC.pendiente = [];
  REC.tActivo = 0; REC.segIndex = 1; REC.debeRotar = false;
  REC.recorder = null; REC.marcas = [];
  detenerNivel();
  if (REC.stream) { REC.stream.getTracks().forEach((t) => t.stop()); REC.stream = null; }
  updateRecUI();
}

/* ── Borrador (reanudar tras salir/apagar) ── */
async function guardarBorrador() {
  if (!db) return;
  if (!REC.activo && !REC.segmentos.length && !REC.pendiente.length) return;
  try {
    const parcial = REC.pendiente.length ? new Blob(REC.pendiente, { type: REC.mime || 'audio/webm' }) : null;
    await dbPut({
      id: '__draft__',
      fecha: new Date().toISOString(),
      mime: REC.mime, ext: REC.ext, bitrate: REC.bitrate, segMs: REC.segMs,
      segmentos: REC.segmentos.slice(),
      parcial,
      tActivo: REC.tActivo,
      segIndex: REC.segIndex,
      marcas: REC.marcas.slice(),
      estado: REC.pausada ? 'pausada' : 'activa'
    });
  } catch {}
}
async function cargarBorrador() {
  if (!db) return null;
  try {
    const d = await dbGet('__draft__');
    if (d && (d.segmentos || []).length + (d.parcial ? 1 : 0) > 0) return d;
  } catch {}
  return null;
}
async function mostrarBorrador() {
  if (REC.activo) return;
  const d = await cargarBorrador();
  const card = $('#draft-card');
  if (!d) { card.hidden = true; return; }
  const n = (d.segmentos || []).length + (d.parcial ? 1 : 0);
  $('#draft-info').textContent = `${fmtDur(d.tActivo || 0)} grabadas · ${n} segmento(s) · guardado ${fmtFecha(d.fecha)}`;
  card.hidden = false;
}
async function continuarBorrador() {
  const d = await cargarBorrador();
  if (!d) { $('#draft-card').hidden = true; return; }
  REC.mime = d.mime || pickMime();
  REC.ext = d.ext || 'webm';
  REC.bitrate = d.bitrate || getBitrate();
  REC.segMs = d.segMs || segmentMsPara(REC.bitrate);
  REC.segmentos = (d.segmentos || []).slice();
  if (d.parcial) REC.segmentos.push(d.parcial);
  REC.pendiente = [];
  REC.tActivo = d.tActivo || 0;
  REC.segIndex = (d.segIndex || 1) + 1;
  REC.marcas = d.marcas || [];
  $('#draft-card').hidden = true;
  await iniciarGrabacion(true);
}
async function descartarBorrador() {
  await dbDel('__draft__');
  $('#draft-card').hidden = true;
  toast('Borrador descartado', 'ok');
}

/* ── Medidor de nivel en vivo (Web Audio) ── */
let nivelCtx = null, nivelRaf = 0;
function iniciarNivel() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    nivelCtx = new AC();
    if (nivelCtx.state === 'suspended') nivelCtx.resume();
    const src = nivelCtx.createMediaStreamSource(REC.stream);
    const analyser = nivelCtx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const loop = () => {
      if (!nivelCtx) return;
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const pct = Math.min(100, (sum / data.length / 128) * 100);
      const el = $('#nivel-fill');
      if (el) el.style.width = pct + '%';
      nivelRaf = requestAnimationFrame(loop);
    };
    loop();
    $('#nivel').hidden = false;
  } catch {}
}
function detenerNivel() {
  cancelAnimationFrame(nivelRaf);
  try { if (nivelCtx) nivelCtx.close(); } catch {}
  nivelCtx = null;
  const el = $('#nivel-fill');
  if (el) el.style.width = '0%';
  const n = $('#nivel');
  if (n) n.hidden = true;
}

async function finalizarGuardado() {
  if (REC.stream) { REC.stream.getTracks().forEach((t) => t.stop()); }
  const dur = REC.tActivo;
  const segmentos = REC.segmentos.slice();
  if (dur < 2000 || !segmentos.length) {
    toast('Grabación demasiado corta, no se guardó.', 'error');
    await dbDel('__draft__');
    resetRecState();
    return;
  }
  const ahora = new Date();
  const materiaId = (document.querySelector('#rec-materia') && document.querySelector('#rec-materia').value) || '';
  const materiaNombres = { matematica: 'Matemática', lenguaje: 'Lenguaje', ingles: 'Inglés', 'ciencias-naturales': 'Ciencias Naturales', 'estudios-sociales': 'Estudios Sociales', 'conv-inser': 'Conv-Inser' };
  const rec = baseRec({
    id: 'c' + Date.now(),
    titulo: 'Clase ' + ahora.toLocaleDateString('es', { day: 'numeric', month: 'short' }) + ' · ' + ahora.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }),
    fecha: ahora.toISOString(),
    duracion: dur, mime: REC.mime, ext: REC.ext,
    segmentos,
    marcas: REC.marcas.slice(),
    materiaId,
    materia: materiaNombres[materiaId] || '',
    estado: 'grabada'
  });
  REC.segmentos = [];
  try { await dbPut(rec); await dbDel('__draft__'); }
  catch (e) { toast('No se pudo guardar: ' + e.message, 'error'); resetRecState(); return; }
  resetRecState();
  haptic([30, 50, 30]);
  toast('Clase guardada ✓', 'ok');
  claseAbiertaId = rec.id;
  await renderLista();
  await renderDetalle();
  showView('clase');
}

function updateRecUI() {
  const activo = REC.activo;
  $('#rec-btn').classList.toggle('grabando', activo && !REC.pausada);
  $('#rec-btn').classList.toggle('pausada', !!REC.pausada);
  $('#rec-inner').textContent = activo ? (REC.pausada ? '▶️' : '⏸️') : '🎙️';
  $('#rec-timer').textContent = fmtReloj(REC.tActivo);
  $('#rec-estado').textContent = !activo
    ? 'Toca el micrófono para empezar'
    : REC.pausada ? '⏸️ En pausa' : `Grabando · segmento ${REC.segIndex}`;
  $('#rec-actions').hidden = !activo;
  const info = $('#rec-info');
  const seg = $('#rec-segmentos');
  const mar = $('#rec-marcas');
  info.hidden = !activo || (!REC.segmentos.length && !REC.marcas.length);
  seg.textContent = REC.segmentos.length ? `✓ ${REC.segmentos.length} seg.` : '';
  mar.textContent = REC.marcas.length ? `🔖 ${REC.marcas.length}` : '';
}

/* ── Vistas ── */
function showView(v) {
  $$('.view').forEach((s) => s.classList.remove('active'));
  const target = $('#view-' + v);
  if (target) target.classList.add('active');
  $$('.nav-btn').forEach((b) => b.classList.remove('active'));
  const nav = $('#nav-' + v);
  if (nav) nav.classList.add('active');
  window.scrollTo(0, 0);
  if (v === 'clases') renderLista();
  if (v === 'estudio') renderStudyDashboard();
  if (v === 'ajustes') renderAjustes();
  if (v === 'grabar') mostrarBorrador();
}

function chipEstado(rec) {
  if (rec.estado === 'estudio') return '<span class="chip estudio">con estudio</span>';
  if (rec.estado === 'transcrita') return '<span class="chip transcrita">transcrita</span>';
  if (rec.estado === 'transcribiendo') return '<span class="chip transcribiendo">transcribiendo…</span>';
  return '<span class="chip grabada">sin transcribir</span>';
}

/* ── Lista: filtros, favoritos, materia ── */
async function renderFiltros(recs) {
  const materias = Array.from(new Set(recs.map((r) => (r.materia || '').trim()).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'es'));
  const hayFavs = recs.some((r) => r.favorito);
  const chips = [{ key: '', label: 'Todas' }];
  if (hayFavs) chips.push({ key: FILTRO_FAV, label: '⭐ Favoritas' });
  materias.forEach((m) => chips.push({ key: 'm:' + m, label: '📁 ' + m }));
  $('#chips-filtro').innerHTML = chips
    .map((c) => `<button class="chip-filtro ${filtroActivo === c.key ? 'on' : ''}" data-accion="setFiltro" data-args="${ClaseAcciones.serializaArgs([c.key])}">${esc(c.label)}</button>`)
    .join('');
}
function setFiltro(k) { filtroActivo = filtroActivo === k ? '' : k; renderLista(); }
function limpiarFiltros() {
  filtroActivo = '';
  const q = $('#buscar-input');
  if (q) q.value = '';
  renderLista();
}

/* Busquedas con rebote: sin esto, cada tecla re-renderizaba la lista
 * completa (y reconstruia el HTML de la transcripcion entera, que puede llegar
 * a 2.000.000 de caracteres). */
let temporizadorBusqueda = null;
let temporizadorTexto = null;
function buscarClases() {
  if (temporizadorBusqueda) clearTimeout(temporizadorBusqueda);
  temporizadorBusqueda = setTimeout(() => { temporizadorBusqueda = null; renderLista(); }, 200);
}
function buscarEnTextoDebounced() {
  if (temporizadorTexto) clearTimeout(temporizadorTexto);
  temporizadorTexto = setTimeout(() => { temporizadorTexto = null; buscarEnTexto(); }, 200);
}

async function renderLista() {
  const q = (($('#buscar-input') && $('#buscar-input').value) || '').toLowerCase().trim();
  // Una sola lectura y sin los Blobs de audio: la lista no los usa, y traerlos
  // cargaba en memoria todo el audio de todas las clases en cada render.
  const todos = await dbAll({ conAudio: false });
  let recs = todos.slice().sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  await renderFiltros(recs);
  if (filtroActivo === FILTRO_FAV) recs = recs.filter((r) => r.favorito);
  else if (filtroActivo.startsWith('m:')) {
    const m = filtroActivo.slice(2);
    recs = recs.filter((r) => (r.materia || '') === m);
  }
  if (q) recs = recs.filter((r) => String(r.titulo || '').toLowerCase().includes(q) || String(r.materia || '').toLowerCase().includes(q));
  const cont = $('#lista-clases');
  const total = todos.length;
  $('#empty-clases').hidden = total > 0;
  if (!recs.length && total > 0) {
    cont.innerHTML = '';
    $('#empty-filtro').hidden = false;
    return;
  }
  $('#empty-filtro').hidden = true;
  cont.innerHTML = recs.map((r) => `
    <div class="clase-item" data-id="${esc(r.id)}" role="button" tabindex="0">
      <div class="clase-emoji">${r.estado === 'estudio' ? '🤖' : r.estado === 'grabada' ? '🎧' : '📚'}</div>
      <div class="clase-info">
        <div class="clase-nombre">${esc(r.titulo)}</div>
        <div class="clase-meta">${fmtDur(r.duracion)} · ${fmtFecha(r.fecha)}${r.materia ? ' · 📁 ' + esc(r.materia) : ''}</div>
      </div>
      <button class="fav-star ${r.favorito ? 'on' : ''}" data-action="favorito" data-id="${esc(r.id)}" title="Favorito" aria-label="Favorito">${r.favorito ? '★' : '☆'}</button>
      ${chipEstado(r)}
    </div>`).join('');
}

async function manejarClickLista(e) {
  const fila = e.target.closest && e.target.closest('.clase-item');
  if (!fila) return;
  const id = sanitizeRecordId(fila.dataset.id);
  if (!id) return;
  if (e.target.closest('.fav-star')) {
    e.stopPropagation();
    await toggleFavorito(id);
  } else {
    await abrirClase(id);
  }
}
async function manejarTeclaLista(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const fila = e.target.closest && e.target.closest('.clase-item');
  if (!fila || e.target.closest('.fav-star')) return;
  const id = sanitizeRecordId(fila.dataset.id);
  if (!id) return;
  e.preventDefault();
  await abrirClase(id);
}

async function toggleFavorito(id) {
  const safeId = sanitizeRecordId(id);
  if (!safeId) return;
  const rec = await dbGet(safeId);
  if (!rec) return;
  rec.favorito = !rec.favorito;
  await dbPut(rec);
  haptic(15);
  if (claseAbiertaId === safeId) actualizarFavAbierta(rec);
  await renderLista();
}
function actualizarFavAbierta(rec) {
  const b = $('#btn-fav');
  b.textContent = rec.favorito ? '★' : '☆';
  b.classList.toggle('on', !!rec.favorito);
}
async function toggleFavoritoAbierta() {
  if (!currentRec) return;
  await toggleFavorito(currentRec.id);
  const rec = await dbGet(currentRec.id);
  if (rec) currentRec = rec;
}

async function abrirClase(id) {
  const safeId = sanitizeRecordId(id);
  if (!safeId) { showView('clases'); return; }
  claseAbiertaId = safeId;
  detalleToken += 1;
  // El quiz y las flashcards se reinician por clase: quizEstado.falladas guarda
  // indices posicionales que no significan nada en otra clase, y no limpiarla
  // hace que "practicar falladas" practique preguntas nunca falladas.
  resetQuizEstado();
  resetFlashcardEstado();
  await renderDetalle();
  showView('clase');
}

async function renderDetalle() {
  const token = detalleToken;
  const idSolicitado = claseAbiertaId;
  const rec = await dbGet(idSolicitado);
  // Si mientras cargabamos se abrio otra clase, este render ya no es valido:
  // se descarta para no dejar la vista mostrando la clase equivocada.
  if (token !== detalleToken || idSolicitado !== claseAbiertaId) return;
  if (!rec) { showView('clases'); return; }
  const fingerprintAnterior = rec.materialFingerprint;
  const versionAnterior = rec.materialVersion;
  invalidateStudyMaterial(rec);
  if (rec.materialFingerprint !== fingerprintAnterior || rec.materialVersion !== versionAnterior) {
    await dbPut(rec);
    // La escritura tambien es asincrona: hay que volver a comprobar el token
    // antes de tocar el DOM.
    if (token !== detalleToken || idSolicitado !== claseAbiertaId) return;
  }
  currentRec = rec;
  terminarPlayer();
  const resume = rec.escucha && rec.escucha.ultimaPosicion;
  if (resume && Number.isFinite(Number(resume.segmento))) { player.idx = Math.max(0, Math.min(Number(resume.segmento), rec.segmentos.length - 1)); player.pendingSeek = Math.max(0, Number(resume.segundos) || 0); }
  $('#det-titulo').textContent = rec.titulo;
  $('#det-meta').textContent =
    `${fmtDur(rec.duracion)} · ${fmtFecha(rec.fecha)} · ${rec.segmentos.length} seg. · ` +
    (rec.transcripcion ? `${contarPalabras(rec.transcripcion)} palabras` : 'sin transcribir');
  $('#print-head').innerHTML = `<h1>${esc(rec.titulo)}</h1><p>${esc($('#det-meta').textContent)}</p>`;
  actualizarFavAbierta(rec);
  const mat = $('#materia-input');
  if (mat && document.activeElement !== mat) mat.value = rec.materia || '';
  $('#btn-transcribir').disabled = !rec.segmentos.length || ocupadoIA;
  $('#btn-estudio').disabled = !rec.transcripcion || ocupadoIA;
  $('#player-card').hidden = !rec.segmentos.length;
  renderMarcas();
  updatePlayerUI();
  setTab(currentTab);
}

async function guardarMateria(v) {
  if (!currentRec) return;
  const rec = await dbGet(currentRec.id);
  if (!rec) return;
  rec.materia = saneaTextoMateria(v, 40);
  rec.materiaId = typeof window.getSubjectId === 'function' ? window.getSubjectId(rec.materia) : (rec.materiaId || '');
  await dbPut(rec);
  currentRec = rec;
  toast(rec.materia ? 'Materia: ' + rec.materia : 'Materia borrada', 'ok');
  await renderLista();
}

/* ── Reproductor de audio ── */
const player = { activo: false, idx: 0, audio: null, velocidad: 1, pendingSeek: null, lastMeasure: 0, saveTimer: null };

function toggleReproduccion() {
  const rec = currentRec;
  if (!rec || !rec.segmentos.length) return;
  if (!player.audio) {
    player.idx = Math.min(player.idx, rec.segmentos.length - 1);
    player.activo = true;
    player.lastMeasure = Date.now();
    iniciarSegmentoPlayer();
  } else if (player.audio.paused) {
    player.activo = true;
    player.lastMeasure = Date.now();
    player.audio.playbackRate = player.velocidad;
    player.audio.play().catch(() => {});
  } else {
    player.activo = false;
    player.audio.pause();
  }
  updatePlayerUI();
}

function iniciarSegmentoPlayer() {
  const rec = currentRec;
  if (!rec || player.idx >= rec.segmentos.length) { terminarPlayer(); return; }
  if (player.audio) {
    player.audio.pause();
    if (player.audio._url) URL.revokeObjectURL(player.audio._url);
  }
  const url = URL.createObjectURL(rec.segmentos[player.idx]);
  const a = new Audio(url);
  a._url = url;
  a.playbackRate = player.velocidad;
  a.ontimeupdate = updatePlayerFill;
  a.onloadedmetadata = () => {
    if (player.pendingSeek != null && isFinite(a.duration)) {
      a.currentTime = Math.min(player.pendingSeek, Math.max(0, a.duration - 0.2));
      player.pendingSeek = null;
    }
    updatePlayerFill();
  };
  a.onended = () => {
    player.idx++;
    if (player.activo) iniciarSegmentoPlayer();
    else updatePlayerUI();
  };
  player.audio = a;
  if (player.activo) {
    a.play().catch(() => {
      toast('No se pudo reproducir el audio.', 'error');
      terminarPlayer();
    });
  }
  updatePlayerUI();
  updatePlayerFill();
}

function terminarPlayer() {
  if (player.audio) {
    player.audio.pause();
    if (player.audio._url) URL.revokeObjectURL(player.audio._url);
  }
  player.audio = null;
  player.idx = 0;
  player.activo = false;
  player.pendingSeek = null;
  player.lastMeasure = 0;
  updatePlayerUI();
  updatePlayerFill();
}

function updatePlayerUI() {
  const btn = $('#btn-play');
  if (!btn) return;
  btn.textContent = player.activo && player.audio && !player.audio.paused ? '⏸️' : '▶️';
  const rec = currentRec;
  const total = rec ? rec.segmentos.length : 0;
  const estado = $('#player-estado');
  if (estado) estado.textContent = total ? `Audio · segmento ${Math.min(player.idx + 1, total)} de ${total}` : '';
  const sp = $('#btn-speed');
  if (sp) sp.textContent = player.velocidad + '×';
}

function updatePlayerFill() {
  const rec = currentRec;
  if (!rec || !rec.segmentos.length) return;
  const total = rec.segmentos.length;
  let frac = player.idx / total;
  const a = player.audio;
  if (currentRec && a && !a.paused) {
    const now = Date.now();
    const delta = player.lastMeasure ? Math.min(2000, Math.max(0, now - player.lastMeasure)) : 0;
    currentRec.escucha = currentRec.escucha || { minutos: 0, ultimaPosicion: { segmento: 0, segundos: 0 } };
    currentRec.escucha.minutos = Math.round((Number(currentRec.escucha.minutos || 0) + delta / 60000) * 100) / 100;
    currentRec.escucha.ultimaPosicion = { segmento: player.idx, segundos: Math.round((a.currentTime || 0) * 10) / 10 };
    player.lastMeasure = now;
    clearTimeout(player.saveTimer);
    player.saveTimer = setTimeout(() => { if (currentRec) dbPut(currentRec).catch(() => {}); }, 800);
  }
  if (a && a.duration && isFinite(a.duration)) frac += (a.currentTime / a.duration) / total;
  const el = $('#player-fill');
  if (el) el.style.width = Math.min(100, frac * 100) + '%';
}

function saltarAudio(segundos) {
  const a = player.audio;
  if (!a) return;
  a.currentTime = Math.max(0, Math.min((a.duration || Infinity), a.currentTime + Number(segundos || 0)));
  updatePlayerFill();
}

function cambiarVelocidad() {
  const orden = [1, 1.25, 1.5, 2];
  const i = orden.indexOf(player.velocidad);
  player.velocidad = orden[(i + 1) % orden.length];
  if (player.audio) player.audio.playbackRate = player.velocidad;
  updatePlayerUI();
}

function renderMarcas() {
  const cont = $('#marcas-lista');
  const rec = currentRec;
  if (!rec || !rec.marcas || !rec.marcas.length) { cont.hidden = true; return; }
  cont.hidden = false;
  cont.innerHTML = rec.marcas.map((m, i) =>
    `<button class="marca-chip" data-accion="irAMarca" data-args="${ClaseAcciones.serializaArgs([i])}">🔖 ${fmtReloj((m.seg - 1) * 0 + m.t)} ${esc(m.label || '')}</button>`
  ).join('');
}
function irAMarca(i) {
  const rec = currentRec;
  if (!rec || !rec.marcas[i]) return;
  const m = rec.marcas[i];
  player.idx = Math.max(0, Math.min(m.seg - 1, rec.segmentos.length - 1));
  player.pendingSeek = (m.t || 0) / 1000;
  player.activo = true;
  iniciarSegmentoPlayer();
}

async function borrarSegmentoActual() {
  const rec = currentRec;
  if (!rec || !rec.segmentos.length) return;
  if (rec.segmentos.length === 1) { toast('Es el único segmento; no se puede borrar.', 'error'); return; }
  const n = player.idx + 1;
  if (!confirm(`¿Eliminar el segmento ${n} de ${rec.segmentos.length}?`)) return;
  const borrado = player.idx;
  rec.segmentos.splice(borrado, 1);
  rec.marcas = (rec.marcas || []).map((m) => {
    if (m.seg - 1 > borrado) return Object.assign({}, m, { seg: m.seg - 1 });
    if (m.seg - 1 === borrado) return null;
    return m;
  }).filter(Boolean);
  rec.duracion = Math.max(5000, rec.duracion - (rec.duracion / (rec.segmentos.length + 1)));
  invalidarMaterialPorAudio(rec);
  await dbPut(rec);
  currentRec = rec;
  player.idx = Math.min(borrado, rec.segmentos.length - 1);
  terminarPlayer();
  await renderDetalle();
  toast('Segmento eliminado ✓', 'ok');
}

/* ── Importar audio existente ── */
async function importarAudio(input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;
  if (f.size > 24 * 1024 * 1024) {
    toast('El archivo supera 24 MB. Para audios largos, graba desde la app (se divide solo).', 'error');
    return;
  }
  const ext = ((f.name.split('.').pop()) || 'webm').toLowerCase().replace(/[^a-z0-9]/g, '') || 'webm';
  const dur = await new Promise((res) => {
    const a = document.createElement('audio');
    a.preload = 'metadata';
    a.onloadedmetadata = () => res(a.duration && isFinite(a.duration) ? a.duration * 1000 : 0);
    a.onerror = () => res(0);
    a.src = URL.createObjectURL(f);
    setTimeout(() => res(0), 5000);
  });
  const rec = baseRec({
    id: 'c' + Date.now(),
    titulo: f.name.replace(/\.[^.]+$/, '').trim() || 'Audio importado',
    fecha: new Date().toISOString(),
    duracion: dur, mime: f.type || '', ext,
    segmentos: [f],
    estado: 'grabada'
  });
  try {
    await dbPut(rec);
    toast('Audio importado ✓', 'ok');
    await renderLista();
    await abrirClase(rec.id);
  } catch (e) {
    toast('No se pudo importar: ' + e.message, 'error');
  }
}

/* ── Tabs ── */
function setTab(t) {
  currentTab = t;
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  $$('.tab-pane').forEach((p) => { p.hidden = p.id !== 'tab-' + t; });
  renderTab(t);
}

function renderTab(t) {
  const rec = currentRec;
  if (!rec) return;
  if (t === 'transcripcion') {
    renderTranscripcion();
    $('#quiz-controles').hidden = true;
  } else if (t === 'resumen') {
    $('#quiz-controles').hidden = true;
    let html = '';
    if (rec.resumen) html += `<div class="sub-bloque"><h3>⭐ Resumen</h3><p>${esc(rec.resumen)}</p></div>`;
    if (rec.puntos_clave && rec.puntos_clave.length) html += `<div class="sub-bloque"><h3>🎯 Puntos clave</h3>${rec.puntos_clave.map((p, i) => `<div class="punto"><div class="punto-num">${i + 1}</div><div>${esc(p)}</div></div>`).join('')}</div>`;
    if (rec.conceptos && rec.conceptos.length) html += `<div class="sub-bloque"><h3>📖 Conceptos clave</h3>${rec.conceptos.map((c) => `<div style="margin-bottom:10px"><div class="concepto-termino">${esc(c.termino || '')}</div><div class="concepto-def">${esc(c.definicion || '')}</div></div>`).join('')}</div>`;
    if (rec.preguntas_examen && rec.preguntas_examen.length) {
      html += `<div class="sub-bloque"><h3>🎓 Posibles preguntas de examen</h3>${rec.preguntas_examen.map((p, i) => `<div class="examen-item"><div class="examen-q">${i + 1}. ${esc(p.pregunta || p)}</div>${p.respuesta ? `<div class="examen-a">💡 ${esc(p.respuesta)}</div>` : ''}</div>`).join('')}</div>`;
    }
    if (rec.errores_comunes && rec.errores_comunes.length) {
      html += `<div class="sub-bloque alerta-bloque"><h3>⚠️ Errores comunes</h3><ul style="margin-left:18px">${rec.errores_comunes.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
    }
    $('#contenido-resumen').innerHTML = html || msgVacio('⭐', 'Genera el estudio para ver el resumen.');
  } else if (t === 'notas') {
    $('#quiz-controles').hidden = true;
    $('#contenido-notas').innerHTML = rec.notas_md ? md2html(rec.notas_md) : msgVacio('📝', 'Genera el estudio para ver las notas.');
  } else if (t === 'quiz') {
    renderQuiz();
  } else if (t === 'tarjetas') {
    $('#quiz-controles').hidden = true;
    renderFlashcards();
  }
}

/* ── Buscar en transcripción ── */
function renderTranscripcion() {
  const rec = currentRec;
  const cont = $('#contenido-transcripcion');
  if (!rec || !rec.transcripcion) {
    cont.innerHTML = msgVacio('📝', 'Aún no hay transcripción.<br />Toca <b>Transcribir</b> arriba.');
    return;
  }
  const q = ($('#buscar-texto') && $('#buscar-texto').value) || '';
  if (!q.trim()) {
    cont.textContent = rec.transcripcion;
    busq.idx = 0; busq.total = 0;
    $('#buscador-count').textContent = '';
    return;
  }
  const texto = rec.transcripcion;
  const ql = q.toLowerCase();
  const tl = texto.toLowerCase();
  const posiciones = [];
  let p = tl.indexOf(ql);
  while (p !== -1 && posiciones.length < 500) { posiciones.push(p); p = tl.indexOf(ql, p + ql.length); }
  busq.total = posiciones.length;
  if (busq.idx >= posiciones.length) busq.idx = 0;
  $('#buscador-count').textContent = posiciones.length ? `${busq.idx + 1}/${posiciones.length}` : '0/0';
  let html = '', last = 0;
  posiciones.forEach((pos, i) => {
    html += esc(texto.slice(last, pos));
    html += `<mark class="${i === busq.idx ? 'actual' : ''}">${esc(texto.slice(pos, pos + q.length))}</mark>`;
    last = pos + q.length;
  });
  html += esc(texto.slice(last));
  cont.innerHTML = html;
  const actual = cont.querySelector('mark.actual');
  if (actual) actual.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function buscarEnTexto() { busq.idx = 0; renderTranscripcion(); }
function moverBusqueda(dir) {
  if (!busq.total) return;
  busq.idx = (busq.idx + dir + busq.total) % busq.total;
  renderTranscripcion();
}

/* ── IA: transcripción ── */
function getKey() { return localStorage.getItem('claselab_key') || ''; }

/* Token opcional de aplicacion. Solo hace falta si el despliegue comparte la
 * cuota del servidor (CLASELAB_APP_TOKEN). Con una clave propia en Ajustes no
 * se usa y puede quedar vacio. */
function getAppToken() { return localStorage.getItem('claselab_app_token') || ''; }

/* Cabeceras de autorizacion para los endpoints de IA. La clave propia del
 * usuario tiene prioridad: si existe, el servidor la respeta y no toca la
 * cuota del operador. */
function cabecerasAuth(extra) {
  const cabeceras = Object.assign({}, extra || {});
  const key = getKey();
  const token = getAppToken();
  if (key) cabeceras['x-groq-key'] = key;
  else if (token) cabeceras['x-app-token'] = token;
  return cabeceras;
}

async function transcribirClase() {
  if (ocupadoIA) return;
  const rec = await dbGet(claseAbiertaId);
  if (!rec) return;
  const segmentos = Array.isArray(rec.segmentos) ? rec.segmentos : [];
  if (!segmentos.length) { toast('No hay audio para transcribir.', 'error'); return; }
  if (!getKey() && !getAppToken()) { toast('Configura tu clave de Groq o el token de la app en Ajustes 🔑', 'error'); showView('ajustes'); return; }
  // Cada ejecución procesa todos los segmentos desde cero. Si un intento previo
  // falló a mitad de camino, limpiar el texto evita duplicarlo al reintentar.
  rec.transcripcion = '';
  rec.idioma = '';
  rec.estado = 'transcribiendo';
  await dbPut(rec);
  ocupadoIA = true;
  $('#btn-transcribir').disabled = true;
  $('#btn-estudio').disabled = true;
  const prog = $('#progreso'); prog.hidden = false; prog.classList.add('indeterminado');
  try {
    rec.transcriptionSegments = Array.isArray(rec.transcriptionSegments) ? rec.transcriptionSegments : [];
    rec.transcripcion = reconstruirTranscripcion(rec);
    for (let i = 0; i < segmentos.length; i++) {
      const hash = await hashSegmento(segmentos[i]);
      const previo = rec.transcriptionSegments.find((s) => s && s.index === i && s.hash === hash && typeof s.texto === 'string');
      if (previo) {
        prog.classList.remove('indeterminado');
        $('#progreso-texto').textContent = `Reanudando segmento ${i + 1} de ${segmentos.length}…`;
        $('#progreso-fill').style.width = Math.round((i / segmentos.length) * 100) + '%';
        continue;
      }
      prog.classList.remove('indeterminado');
      $('#progreso-texto').textContent = `Transcribiendo segmento ${i + 1} de ${segmentos.length}…`;
      $('#progreso-fill').style.width = Math.round((i / segmentos.length) * 100) + '%';
      const headers = cabecerasAuth({
        'Content-Type': 'application/octet-stream',
        'x-audio-ext': rec.ext || 'webm'
      });
      if (rec.materia) headers['x-audio-prompt'] = 'Clase de ' + rec.materia;
      const r = await fetch('/api/transcribe', { method: 'POST', headers, body: segmentos[i] });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Error al transcribir');
      checkpointTranscripcion(rec, i, hash, d.texto || '', d.idioma || '');
      await dbPut(rec);
    }
    rec.estado = 'transcrita';
    await dbPut(rec);
    invalidateStudyMaterial(rec);
    await dbPut(rec);
    haptic(30);
    toast('Transcripción completa ✓', 'ok');
  } catch (e) {
    // El estado 'transcribiendo' se persistia aqui y solo un reintento exitoso
    // lo cambiaba: tras un fallo de red o de cuota la clase quedaba
    // permanentemente mal etiquetada. Se restaura el estado real segun lo
    // que se haya conseguido transcribir.
    rec.estado = rec.transcripcion ? 'transcrita' : 'grabada';
    await dbPut(rec).catch(() => {});
    toast(String(e.message || e), 'error');
  } finally {
    prog.hidden = true; prog.classList.remove('indeterminado');
    $('#progreso-fill').style.width = '0%';
    ocupadoIA = false;
    await renderLista();
    await renderDetalle();
  }
}

/* ── IA: estudio ── */
async function generarEstudio() {
  if (ocupadoIA) return;
  const rec = await dbGet(claseAbiertaId);
  if (!rec) return;
  if (!rec.transcripcion) { toast('Primero transcribe la clase.', 'error'); return; }
  if (!getKey() && !getAppToken()) { toast('Configura tu clave de Groq o el token de la app en Ajustes 🔑', 'error'); showView('ajustes'); return; }
  ocupadoIA = true;
  $('#btn-transcribir').disabled = true;
  $('#btn-estudio').disabled = true;
  const prog = $('#progreso'); prog.hidden = false;
  const largo = rec.transcripcion.length > 40000;
  $('#progreso-texto').textContent = largo
    ? 'Paso 1/2 · Condensando transcripción larga…'
    : 'Generando resumen, notas, quiz y flashcards… (puede tardar ~1 min)';
  $('#progreso-fill').style.width = '30%';
  try {
    let texto = rec.transcripcion;
    if (largo) {
      const rc = await fetch('/api/estudiar', {
        method: 'POST',
        headers: cabecerasAuth({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ transcripcion: texto, modo: 'condensar' })
      });
      const dc = await rc.json().catch(() => ({}));
      if (!rc.ok) throw new Error(dc.error || 'Error al condensar');
      if (dc.texto) texto = dc.texto;
      $('#progreso-texto').textContent = 'Paso 2/2 · Generando material de estudio…';
      $('#progreso-fill').style.width = '55%';
    }
    const r = await fetch('/api/estudiar', {
      method: 'POST',
      headers: cabecerasAuth({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ transcripcion: texto, tema: ($('#tema-input') ? $('#tema-input').value.trim() : ''), materia: rec.materia || '', idioma: rec.idioma || '' })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Error al generar el estudio');
    rec.resumen = d.resumen || '';
    rec.puntos_clave = d.puntos_clave || [];
    rec.conceptos = d.conceptos || [];
    rec.notas_md = d.notas_md || '';
    rec.quiz = d.quiz || [];
    rec.flashcards = d.flashcards || [];
    rec.preguntas_examen = d.preguntas_examen || [];
    rec.errores_comunes = Array.isArray(d.errores_comunes) ? d.errores_comunes : [];
    rec.completar_huecos = d.completar_huecos || [];
    rec.respuestas_cortas = d.respuestas_cortas || [];
    rec.estado = 'estudio';
    rec.dominio = { quizMejor: null, quizHistorial: [], tarjetasSabidas: [] };
    rec.studyState = {};
    rec.studySessions = [];
    invalidateStudyMaterial(rec);
    await dbPut(rec);
    $('#progreso-fill').style.width = '100%';
    haptic([30, 50, 30]);
    toast('Material de estudio listo ✓', 'ok');
    currentTab = 'resumen';
  } catch (e) {
    toast(String(e.message || e), 'error');
  } finally {
    // El limpiado va en el finally: si renderLista() o renderDetalle() rechaza,
    // la promesa rechazaba sin observarse, la barra se quedaba visible y
    // ocupadoIA seguia en true, bloqueando las siguientes operaciones de IA.
    prog.hidden = true;
    $('#progreso-fill').style.width = '0%';
    ocupadoIA = false;
    try {
      await renderLista();
      await renderDetalle();
    } catch (e2) {
      toast('No se pudo refrescar la vista: ' + String(e2.message || e2), 'error');
    }
  }
}

/* ── Quiz interactivo ── */
function renderQuiz() {
  const rec = currentRec;
  const cont = $('#contenido-quiz');
  if (!rec || !rec.quiz.length) {
    $('#quiz-controles').hidden = true;
    cont.innerHTML = msgVacio('✅', 'Genera el estudio para hacer el quiz.');
    return;
  }
  $('#quiz-controles').hidden = false;
  const soloFalladas = $('#quiz-solo-falladas') && $('#quiz-solo-falladas').checked;
  const barajar = $('#quiz-shuffle') && $('#quiz-shuffle').checked;
  let indices = rec.quiz.map((_, i) => i);
  if (soloFalladas && quizEstado.falladas.size) indices = indices.filter((i) => quizEstado.falladas.has(i));
  else if (soloFalladas && !quizEstado.falladas.size) indices = [];
  if (barajar) {
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
  }
  quizEstado.orden = indices;
  quizEstado.respuestas = 0;
  quizEstado.bien = 0;
  quizEstado.soloFalladas = soloFalladas;
  actualizarQuizProgreso();
  if (!indices.length) {
    cont.innerHTML = msgVacio('🎉', 'No hay preguntas falladas. ¡Haz el quiz completo primero!');
    return;
  }
  let html = '';
  indices.forEach((qi, pos) => {
    const q = rec.quiz[qi];
    const opciones = Array.isArray(q.opciones) ? q.opciones : [];
    html += `<div class="quiz-pregunta" id="qp-${qi}">
      <div class="quiz-num">Pregunta ${pos + 1} de ${indices.length}${q.tipo === 'vf' ? ' · V/F' : ''}</div>
      <div class="quiz-texto">${esc(q.pregunta || '')}</div>
      <div class="quiz-opciones">${opciones.map((o, oi) => `<button class="quiz-op" data-accion="responderQuiz" data-args="${ClaseAcciones.serializaArgs([qi, oi])}">${esc(o)}</button>`).join('')}</div>
    </div>`;
  });
  html += `<div class="quiz-score" id="quiz-score" hidden></div>`;
  cont.innerHTML = html;
}
function actualizarQuizProgreso() {
  const el = $('#quiz-progresso');
  if (el) el.textContent = `${quizEstado.bien}/${quizEstado.respuestas} ✓`;
}
function responderQuiz(qi, oi) {
  const rec = currentRec;
  if (!rec || !rec.quiz[qi]) return;
  const q = rec.quiz[qi];
  const caja = $('#qp-' + qi);
  if (!caja || caja.dataset.hecho) return;
  caja.dataset.hecho = '1';
  const acierto = oi === q.correcta;
  caja.dataset.resultado = acierto ? 'bien' : 'mal';
  quizEstado.respuestas++;
  if (acierto) { quizEstado.bien++; quizEstado.falladas.delete(qi); haptic(20); }
  else { quizEstado.falladas.add(qi); haptic([40, 60, 40]); }
  actualizarQuizProgreso();
  Array.from(caja.querySelectorAll('.quiz-op')).forEach((b, i) => {
    b.disabled = true;
    if (i === q.correcta) b.classList.add('correcta');
    else if (i === oi) b.classList.add('incorrecta');
  });
  const exp = document.createElement('div');
  exp.className = 'quiz-explicacion';
  exp.textContent = (acierto ? '✅ Correcta. ' : '❌ Incorrecta. ') + (q.explicacion || '');
  caja.appendChild(exp);
  const total = quizEstado.orden.length;
  if (quizEstado.respuestas >= total) finalizarQuiz(total);
}
function finalizarQuiz(total) {
  const scoreBox = $('#quiz-score');
  if (!scoreBox) return;
  const bien = quizEstado.bien;
  scoreBox.hidden = false;
  const msg = bien === total
    ? '¡Perfecto! Dominas esta clase 🎉'
    : bien >= total * 0.7
      ? '¡Muy bien! Repasa las que fallaste.'
      : 'Sigue practicando: revisa las notas y vuelve a intentarlo.';
  scoreBox.innerHTML = `
    <div class="score-grande">${bien}/${total}</div>
    <div class="score-detalle">${msg}</div>
    <div class="score-acciones">
      <button class="btn primary" data-accion="renderQuiz">🔄 Reintentar</button>
      ${quizEstado.falladas.size ? `<button class="btn violet" data-accion="soloFalladasQuiz">❌ Practicar falladas (${quizEstado.falladas.size})</button>` : ''}
    </div>`;
  const rec = currentRec;
  if (rec) {
    rec.dominio = rec.dominio || { quizHistorial: [] };
    rec.dominio.quizHistorial = rec.dominio.quizHistorial || [];
    rec.dominio.quizHistorial.push({ fecha: new Date().toISOString(), bien, total });
    if (rec.dominio.quizMejor == null || bien > rec.dominio.quizMejor) rec.dominio.quizMejor = bien;
    dbPut(rec);
  }
  scoreBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function soloFalladasQuiz() {
  const c = $('#quiz-solo-falladas');
  if (c) c.checked = true;
  renderQuiz();
}

/* ── Flashcards ── */
function renderFlashcards() {
  const rec = currentRec;
  const cont = $('#contenido-tarjetas');
  if (!rec || !rec.flashcards.length) {
    cont.innerHTML = msgVacio('🃏', 'Genera el estudio para crear las tarjetas.');
    return;
  }
  const sabidasPrevias = (rec.dominio && rec.dominio.tarjetasSabidas) || [];
  fcEstado = { idx: 0, sabidas: new Set(sabidasPrevias.filter((i) => i < rec.flashcards.length)) };
  pintarFlashcard();
}

function pintarFlashcard() {
  const rec = currentRec;
  const cont = $('#contenido-tarjetas');
  const total = rec.flashcards.length;
  if (fcEstado.idx >= total) {
    const n = fcEstado.sabidas.size;
    const msg = n === total
      ? '¡Genial! Las sabes todas 🎉'
      : n >= total * 0.7
        ? '¡Muy bien! Repasa las que te faltaron.'
        : 'Vuelve a repasarlas pronto para recordarlas.';
    cont.innerHTML = `
      <div class="quiz-score">
        <div class="score-grande">${n}/${total}</div>
        <div class="score-detalle">${msg}</div>
        <div class="score-acciones"><button class="btn primary" data-accion="reiniciarMazo">🔄 Reiniciar mazo</button></div>
      </div>`;
    return;
  }
  const c = rec.flashcards[fcEstado.idx];
  cont.innerHTML = `
    <div class="fc-progreso">Tarjeta ${fcEstado.idx + 1} de ${total} · ✅ ${fcEstado.sabidas.size} sabidas</div>
    <div class="fc-zona">
      <div class="fc-card" id="fc-card" data-accion="voltearTarjeta" data-elem="1">
        <div class="fc-cara fc-frente">${esc(c.frente || '')}</div>
        <div class="fc-cara fc-reverso">${esc(c.reverso || '')}</div>
      </div>
    </div>
    <div class="fc-hint">Toca la tarjeta para ver la respuesta</div>
    <div class="fc-acciones">
      <button class="btn danger" data-accion="responderTarjeta" data-args='[false]'>❌ No la sé</button>
      <button class="btn primary" data-accion="responderTarjeta" data-args='[true]'>✅ La sé</button>
    </div>`;
}

function responderTarjeta(sabida) {
  const rec = currentRec;
  if (!rec) return;
  const i = fcEstado.idx;
  if (sabida) fcEstado.sabidas.add(i); else fcEstado.sabidas.delete(i);
  haptic(15);
  rec.dominio = rec.dominio || {};
  rec.dominio.tarjetasSabidas = Array.from(fcEstado.sabidas);
  dbPut(rec);
  fcEstado.idx++;
  pintarFlashcard();
}

function reiniciarMazo() {
  fcEstado = { idx: 0, sabidas: new Set() };
  const rec = currentRec;
  if (rec) { rec.dominio = rec.dominio || {}; rec.dominio.tarjetasSabidas = []; dbPut(rec); }
  pintarFlashcard();
}

/* ── Study Workbench: cola, modos, feedback y persistencia ── */
const STUDY_MODES = ['mixto', 'flashcard', 'multiple-choice', 'true-false', 'cloze', 'short-answer'];
const STUDY_MODE_LABELS = {
  mixto: 'Sesión mixta', flashcard: 'Flashcards', 'multiple-choice': 'Opción múltiple',
  'true-false': 'Verdadero/Falso', cloze: 'Completar huecos', 'short-answer': 'Respuesta corta'
};
const STUDY_MODE_ICONS = {
  mixto: '🧠', flashcard: '🃏', 'multiple-choice': '🔘', 'true-false': '✓', cloze: '⭕', 'short-answer': '✍️'
};
const STUDY_MAX_ACTIVITIES = 12;

function normalizarStudyMode(mode) {
  const value = String(mode || 'mixto');
  return STUDY_MODES.includes(value) ? value : 'mixto';
}
function setStudyMode(mode) {
  studyMode = normalizarStudyMode(mode);
  $$('[data-study-mode]').forEach((button) => button.classList.toggle('on', button.dataset.studyMode === studyMode));
  const label = $('#study-mode-label');
  if (label) label.textContent = STUDY_MODE_LABELS[studyMode];
  renderStudyDashboard();
}
function studyModeFilterDescription(mode) {
  const value = normalizarStudyMode(mode);
  if (value === 'mixto') return 'La sesión mezcla los modos disponibles en la cola.';
  if (value === 'flashcard') return 'Responde mentalmente y revela la tarjeta para autoevaluarte.';
  if (value === 'multiple-choice') return 'Elige una opción y comprueba la respuesta esperada.';
  if (value === 'true-false') return 'Decide si la afirmación es verdadera o falsa.';
  if (value === 'cloze') return 'Completa el hueco con la palabra que falta.';
  return 'Escribe una respuesta; si la grading es ambigua, podrás evaluarla explícitamente.';
}
function studyCore() { return window.ClaseLabStudy || null; }
function studyExpectedAnswer(item) {
  if (!item || item == null) return '';
  if (Array.isArray(item.options) && item.answer !== '' && item.answer != null && Number.isInteger(Number(item.answer))) {
    return item.options[Number(item.answer)] || '';
  }
  return item.answer == null ? '' : String(item.answer);
}
function studyModeName(item) { return STUDY_MODE_LABELS[item && item.mode] || 'Estudio'; }
function studyStatusName(item) {
  const status = item && item.state && item.state.status;
  return status === 'weak' ? 'débil' : status === 'new' ? 'nueva' : 'pendiente';
}
function estudioTieneMaterial(rec) {
  // Guarda explicita: por precedencia de && sobre ||, leer rec.quiz sin
  // comprobar rec primero lanzaria TypeError con un registro nulo.
  if (!rec || typeof rec !== 'object') return false;
  return Boolean(
    (Array.isArray(rec.flashcards) && rec.flashcards.length) ||
    (Array.isArray(rec.quiz) && rec.quiz.length) ||
    (Array.isArray(rec.preguntas_examen) && rec.preguntas_examen.length) ||
    (Array.isArray(rec.completar_huecos) && rec.completar_huecos.length) ||
    (Array.isArray(rec.respuestas_cortas) && rec.respuestas_cortas.length)
  );
}
async function registrosEstudio() {
  const recs = await dbAll();
  return recs.filter(estudioTieneMaterial);
}
function limpiarPanelEstudio() {
  const panel = $('#study-session-panel');
  const feedback = $('#study-feedback');
  const self = $('#study-self-assessment');
  const next = $('#study-next');
  const input = $('#study-answer-input');
  const label = $('#study-answer-label');
  if (panel) panel.hidden = true;
  if (feedback) feedback.hidden = true;
  if (self) self.hidden = true;
  if (next) next.hidden = true;
  if (input) { input.hidden = true; input.value = ''; }
  if (label) label.hidden = true;
}
function showStudyFeedback(item, grade) {
  const feedback = $('#study-feedback');
  const text = $('#study-feedback-text');
  const expected = $('#study-expected-answer');
  const explanation = $('#study-explanation');
  const next = $('#study-next');
  if (feedback) feedback.hidden = false;
  if (text) text.textContent = grade && grade.correct === true ? '✅ ¡Correcta!' : grade && grade.correct === false ? '❌ Necesita repaso.' : 'ℹ️ Revisa tu respuesta.';
  if (expected) expected.textContent = studyExpectedAnswer(item);
  if (explanation) explanation.textContent = item && item.explanation ? String(item.explanation) : 'No hay una explicación adicional para esta actividad.';
  if (next) next.hidden = false;
}
async function renderStudyDashboard() {
  const core = studyCore();
  const dashboard = $('#study-dashboard');
  if (!core || typeof core.buildStudyQueue !== 'function') {
    if (dashboard) dashboard.innerHTML = '<div class="study-empty">El núcleo de estudio no está disponible.</div>';
    return;
  }
  const recs = await registrosEstudio();
  const now = Date.now();
  const allItems = recs.flatMap((rec) => core.deriveStudyItems(rec, now));
  const queue = core.buildStudyQueue(recs, { now, mode: studyMode, limit: STUDY_MAX_ACTIVITIES });
  const overdue = allItems.filter((item) => item.state && item.state.dueAt != null && item.state.dueAt <= now).length;
  const weak = allItems.filter((item) => item.state && item.state.status === 'weak').length;
  const fresh = allItems.filter((item) => item.state && item.state.status === 'new').length;
  const titulos = new Map(recs.map((rec) => [rec.id, rec.titulo || 'Clase']));
  if (!dashboard) return;
  dashboard.innerHTML = `
    <h3>Tu siguiente sesión</h3>
    <p class="muted">${esc(studyModeFilterDescription(studyMode))}</p>
    <div class="study-summary-grid">
      <div class="study-summary-card overdue"><strong>${overdue}</strong><span>vencidas</span></div>
      <div class="study-summary-card weak"><strong>${weak}</strong><span>débiles</span></div>
      <div class="study-summary-card new"><strong>${fresh}</strong><span>nuevas</span></div>
    </div>
    <h3>Cola corta · ${STUDY_MODE_LABELS[studyMode]}</h3>
    ${queue.length ? `<div class="study-queue-list">${queue.map((item) => `
      <div class="study-queue-item">
        <span>${STUDY_MODE_ICONS[item.mode] || '📘'}</span>
        <div class="study-queue-title">${esc(item.prompt)}<div class="muted">${esc(titulos.get(item.recordId) || 'Clase')}</div></div>
        <span class="study-mode-pill">${esc(studyModeName(item))}</span>
        <span class="study-status-pill ${esc(item.state.status || 'new')}">${esc(studyStatusName(item))}</span>
      </div>`).join('')}</div>` : '<div class="study-empty">No hay actividades disponibles en este modo.</div>'}`;
  const start = $('#study-start');
    // El boton solo se habilita si hay cola Y no hay una sesion ya en curso.
    if (start) start.disabled = !queue.length || !!studySession;
  }
async function startStudySession(mode) {
  const core = studyCore();
  if (!core || typeof core.buildStudyQueue !== 'function') return;
  // Bloquear de inmediato: registrosEstudio() es asincrono y dejaria abierta
  // la ventana para que un segundo toque reescriba la sesion en curso.
  const start = $('#study-start');
  if (start) start.disabled = true;
  studyMode = normalizarStudyMode(mode == null ? studyMode : mode);
  let recs = [];
  let fallo = false;
  try {
    recs = await registrosEstudio();
  } catch {
    fallo = true;
  }
  if (fallo) {
    // Si no se pudo leer la cola, devolver el control al dashboard.
    const again = $('#study-start');
    if (again) again.disabled = false;
    await renderStudyDashboard();
    toast('No se pudo preparar la sesion.', 'error');
    return;
  }
  const queue = core.buildStudyQueue(recs, { now: Date.now(), mode: studyMode, limit: STUDY_MAX_ACTIVITIES });
  if (!queue.length) { await renderStudyDashboard(); toast('No hay actividades para este modo.', 'error'); return; }
  studySession = { queue, index: 0, answered: 0, correct: 0, answers: Array(queue.length).fill(false), startedAt: Date.now(), pendingGrade: null, completed: false, mode: studyMode };
  const panel = $('#study-session-panel');
  if (panel) panel.hidden = false;
  renderStudyItem();
  await renderStudyDashboard();
}
function renderStudyItem() {
  if (!studySession || !studySession.queue.length) return;
  if (studySession.index >= studySession.queue.length) { finishStudySession(); return; }
  const item = studySession.queue[studySession.index];
  const progress = $('#study-session-progress');
  const itemBox = $('#study-item');
  const options = $('#study-answer-options');
  const input = $('#study-answer-input');
  const label = $('#study-answer-label');
  const submit = $('#study-submit');
  const feedback = $('#study-feedback');
  const self = $('#study-self-assessment');
  const next = $('#study-next');
  if (progress) progress.textContent = `Actividad ${studySession.index + 1} de ${studySession.queue.length}`;
  if (itemBox) itemBox.innerHTML = `<div class="study-item-label">${esc(studyModeName(item))}</div><div class="study-item-prompt">${esc(item.prompt)}</div>`;
  if (options) options.innerHTML = '';
  if (input) { input.hidden = true; input.value = ''; }
  if (label) label.hidden = true;
  if (submit) { submit.disabled = false; submit.hidden = false; }
  if (feedback) feedback.hidden = true;
  if (self) self.hidden = true;
  if (next) next.hidden = true;
  if (item.mode === 'flashcard') {
    if (options) options.innerHTML = '<button class="btn primary" type="button" data-accion="revealStudyCard">👀 Revelar respuesta</button>';
    if (submit) submit.hidden = true;
  } else if (item.mode === 'multiple-choice' || item.mode === 'true-false') {
    if (options) options.innerHTML = (Array.isArray(item.options) ? item.options : []).map((option, index) =>
      `<label class="study-option"><input type="radio" name="study-option" value="${index}" /> <span>${esc(option)}</span></label>`).join('');
  } else if (item.mode === 'cloze' || item.mode === 'short-answer') {
    if (input) input.hidden = false;
    if (label) label.hidden = false;
  }
}
function revealStudyCard() {
  if (!studySession) return;
  const item = studySession.queue[studySession.index];
  if (!item || item.mode !== 'flashcard') return;
  studySession.pendingGrade = { reveal: true, needsSelfAssessment: true, persisted: false };
  showStudyFeedback(item, { correct: null });
  const self = $('#study-self-assessment');
  const next = $('#study-next');
  if (self) self.hidden = false;
  if (next) next.hidden = true;
}
function studySelectedOption() {
  const checked = document.querySelector('input[name="study-option"]:checked');
  if (!checked) return null;
  const index = Number(checked.value);
  return Number.isInteger(index) ? index : null;
}
async function submitStudyAnswer() {
  if (!studySession || studySession.index >= studySession.queue.length || studySession.pendingGrade && studySession.pendingGrade.persisted) return;
  const item = studySession.queue[studySession.index];
  if (!item) return;
  let response;
  if (item.mode === 'flashcard') {
    revealStudyCard();
    return;
  } else if (item.mode === 'multiple-choice' || item.mode === 'true-false') {
    const answer = studySelectedOption();
    if (answer == null) { toast('Selecciona una opción.', 'error'); return; }
    response = { answer };
  } else {
    const input = $('#study-answer-input');
    const answer = input ? String(input.value || '').trim() : '';
    if (!answer) { toast('Escribe una respuesta.', 'error'); return; }
    response = { answer };
  }
  await gradeAndPersistStudyItem(item, response);
}
async function submitStudySelfAssessment(correct) {
  if (!studySession || !studySession.pendingGrade) return;
  const item = studySession.queue[studySession.index];
  if (!item) return;
  const response = studySession.pendingGrade.response;
  const answer = response && Object.prototype.hasOwnProperty.call(response, 'answer')
    ? response.answer
    : studySelectedAnswerForItem(item);
  await gradeAndPersistStudyItem(item, { answer, selfAssessment: correct === true });
}
function studySelectedAnswerForItem(item) {
  if (!item) return '';
  if (item.mode === 'multiple-choice' || item.mode === 'true-false') return studySelectedOption();
  const input = $('#study-answer-input');
  return input ? String(input.value || '').trim() : '';
}
async function gradeAndPersistStudyItem(item, response) {
  const core = studyCore();
  if (!core || typeof core.gradeAnswer !== 'function') return;
  const grade = core.gradeAnswer(item, response);
  const needsSelf = grade.needsSelfAssessment === true || grade.correct === null;
  studySession.pendingGrade = { response, grade, needsSelfAssessment: needsSelf, persisted: false };
  showStudyFeedback(item, grade);
  const self = $('#study-self-assessment');
  const next = $('#study-next');
  if (self) self.hidden = !needsSelf;
  if (next) next.hidden = true;
  if (needsSelf) return;
  await persistStudyResult(item, grade);
}
async function persistStudyResult(item, grade) {
  const core = studyCore();
  const recId = sanitizeRecordId(item && item.recordId);
  if (!core || !recId || !item || !studySession) return false;
  const rec = await dbGet(recId);
  if (!rec) {
    toast('No se pudo guardar el resultado. Inténtalo de nuevo.', 'error');
    return false;
  }
  rec.studyState = rec.studyState && typeof rec.studyState === 'object' && !Array.isArray(rec.studyState) ? rec.studyState : {};
  const now = Date.now();
  rec.studyState[item.id] = core.recordReview(item, grade, now);
  await dbPut(rec);
  studySession.answers[studySession.index] = true;
  studySession.answered += 1;
  if (grade.correct === true) studySession.correct += 1;
  studySession.pendingGrade = { ...(studySession.pendingGrade || {}), persisted: true, grade };
  const next = $('#study-next');
  if (next) next.hidden = false;
  haptic(grade.correct === true ? 20 : [40, 60, 40]);
  return true;
}
async function advanceStudySession() {
  if (!studySession || !studySession.pendingGrade || !studySession.pendingGrade.persisted) return;
  studySession.index += 1;
  studySession.pendingGrade = null;
  if (studySession.index >= studySession.queue.length) {
    await finishStudySession();
    return;
  }
  renderStudyItem();
}
async function finishStudySession() {
  if (!studySession || studySession.completed) return;
  if (studySession.index < studySession.queue.length) return;
  if (studySession.queue.some((_, index) => !studySession.answers || !studySession.answers[index])) return;
  const session = studySession;
  const itemCounts = new Map();
  for (const item of session.queue) itemCounts.set(item.recordId, (itemCounts.get(item.recordId) || 0) + 1);
  for (const [recordId, count] of itemCounts) {
    const rec = await dbGet(recordId);
    if (!rec) continue;
    rec.studySessions = Array.isArray(rec.studySessions) ? rec.studySessions : [];
    rec.studySessions.push({ id: 's' + Date.now() + '-' + recordId, startedAt: new Date(session.startedAt).toISOString(), finishedAt: new Date().toISOString(), mode: session.mode || studyMode, answered: session.answered, correct: session.correct, total: count, completed: true });
    await dbPut(rec);
  }
  session.completed = true;
  studySession = null;
  limpiarPanelEstudio();
  await renderStudyDashboard();
  toast('Sesión completada ✓', 'ok');
}
function abandonStudySession() {
  if (!studySession) return;
  if (studySession.queue.length && studySession.answered > 0 && !confirm('¿Abandonar la sesión? Los resultados ya guardados se conservarán.')) return;
  studySession = null;
  limpiarPanelEstudio();
  renderStudyDashboard();
  toast('Sesión abandonada', 'ok');
}

/* ── Clase: renombrar / borrar ── */
async function renombrarClase() {
  const rec = await dbGet(claseAbiertaId);
  if (!rec) return;
  const nuevo = prompt('Nuevo título de la clase:', rec.titulo);
  if (nuevo == null) return;
  const t = nuevo.trim();
  if (!t) return;
  rec.titulo = t;
  await dbPut(rec);
  await renderDetalle();
  await renderLista();
}

async function borrarClase() {
  const rec = await dbGet(claseAbiertaId);
  if (!rec) return;
  if (!confirm(`¿Eliminar "${rec.titulo}"?\nSe borrará el audio y todo el material de estudio.`)) return;
  terminarPlayer();
  await dbDel(rec.id);
  claseAbiertaId = null;
  currentRec = null;
  toast('Clase eliminada', 'ok');
  await renderLista();
  showView('clases');
}

/* ── Exportar / compartir / imprimir / backup ── */
function textoResumen(rec) {
  let t = 'RESUMEN\n\n' + (rec.resumen || '');
  if (rec.puntos_clave.length) t += '\n\nPUNTOS CLAVE\n' + rec.puntos_clave.map((p, i) => `${i + 1}. ${p}`).join('\n');
  if (rec.conceptos.length) t += '\n\nCONCEPTOS\n' + rec.conceptos.map((c) => `${c.termino}: ${c.definicion}`).join('\n');
  if (rec.preguntas_examen && rec.preguntas_examen.length) t += '\n\nPOSIBLES PREGUNTAS DE EXAMEN\n' + rec.preguntas_examen.map((p, i) => `${i + 1}. ${p.pregunta || p}${p.respuesta ? ` → ${p.respuesta}` : ''}`).join('\n');
  if (rec.errores_comunes && rec.errores_comunes.length) t += '\n\nERRORES COMUNES\n' + rec.errores_comunes.map((e) => '- ' + e).join('\n');
  return t;
}
function textoCompleto(rec) {
  let md = `# ${rec.titulo}\n\n📅 ${fmtFecha(rec.fecha)} · ⏱️ ${fmtDur(rec.duracion)}${rec.materia ? ' · 📁 ' + rec.materia : ''}\n`;
  if (rec.transcripcion) md += `\n## 📄 Transcripción\n\n${rec.transcripcion}\n`;
  if (rec.resumen) md += `\n## ⭐ Resumen\n\n${rec.resumen}\n`;
  if (rec.puntos_clave.length) md += `\n### 🎯 Puntos clave\n\n${rec.puntos_clave.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n`;
  if (rec.conceptos.length) md += `\n### 📖 Conceptos clave\n\n${rec.conceptos.map((c) => `**${c.termino}** — ${c.definicion}`).join('\n')}\n`;
  if (rec.notas_md) md += `\n## 📝 Notas de estudio\n\n${rec.notas_md}\n`;
  if (rec.preguntas_examen && rec.preguntas_examen.length) md += `\n## 🎓 Posibles preguntas de examen\n\n${rec.preguntas_examen.map((p, i) => `${i + 1}. **${p.pregunta || p}**${p.respuesta ? `\n   → ${p.respuesta}` : ''}`).join('\n')}\n`;
  if (rec.errores_comunes && rec.errores_comunes.length) md += `\n## ⚠️ Errores comunes\n\n${rec.errores_comunes.map((e) => `- ${e}`).join('\n')}\n`;
  if (rec.quiz.length) {
    md += `\n## ✅ Quiz\n\n` + rec.quiz.map((q, i) => {
      const ops = (q.opciones || []).map((o, j) => `${'ABCD'[j] || j}. ${o}`).join('\n');
      return `**${i + 1}. ${q.pregunta}**\n${ops}\n✅ Respuesta: ${'ABCD'[q.correcta] || q.correcta}${q.explicacion ? `\n💬 ${q.explicacion}` : ''}`;
    }).join('\n\n') + '\n';
  }
  if (rec.flashcards.length) md += `\n## 🃏 Flashcards\n\n${rec.flashcards.map((f, i) => `${i + 1}. **${f.frente}**\n   → ${f.reverso}`).join('\n')}\n`;
  if (rec.marcas && rec.marcas.length) md += `\n## 🔖 Marcas de la grabación\n\n${rec.marcas.map((m) => `- ${m.label || 'Marca'} (segmento ${m.seg}, ${fmtReloj(m.t)})`).join('\n')}\n`;
  return md;
}
async function copiarSeccion(t) {
  const rec = await dbGet(claseAbiertaId);
  if (!rec) return;
  let texto = '';
  if (t === 'transcripcion') texto = rec.transcripcion || '';
  else if (t === 'resumen') texto = rec.resumen || (rec.puntos_clave && rec.puntos_clave.length) ? textoResumen(rec) : '';
  else if (t === 'notas') texto = rec.notas_md || '';
  if (!texto) { toast('Todavía no hay nada que copiar.', 'error'); return; }
  try { await navigator.clipboard.writeText(texto); toast('Copiado ✓', 'ok'); }
  catch { toast('No se pudo copiar.', 'error'); }
}
function descargarNotas() {
  dbGet(claseAbiertaId).then((rec) => {
    if (!rec || !rec.notas_md) { toast('Genera el estudio para descargar las notas.', 'error'); return; }
    const blob = new Blob([textoCompleto(rec)], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = slugNombre(rec.titulo) + '.md';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
}
async function compartirClase() {
  const rec = await dbGet(claseAbiertaId);
  if (!rec) return;
  if (!rec.transcripcion && !rec.notas_md) { toast('Primero genera el material de estudio.', 'error'); return; }
  const texto = textoCompleto(rec);
  if (navigator.share) {
    try { await navigator.share({ title: rec.titulo, text: texto }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(texto); toast('Copiado al portapapeles ✓', 'ok'); }
  catch { toast('No se pudo compartir.', 'error'); }
}
function imprimirSeccion(t) {
  setTab(t);
  setTimeout(() => window.print(), 120);
}
window.addEventListener('afterprint', () => {});

async function exportarBackup() {
  const recs = await dbAll();
  if (!recs.length) { toast('No hay clases para exportar.', 'error'); return; }
  const datos = {
    app: 'claselab', version: 2, fecha: new Date().toISOString(),
    clases: recs.map((r) => Object.assign({}, r, { segmentos: undefined, segmentosCount: (r.segmentos || []).length }))
  };
  const blob = new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'claselab-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(`Exportadas ${recs.length} clases ✓`, 'ok');
}
async function importarBackup(input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;
  try {
    const txt = await f.text();
    const datos = JSON.parse(txt);
    if (datos.app !== 'claselab' || !Array.isArray(datos.clases)) throw new Error('Archivo no válido');
    let nuevas = 0;
    let descartadas = 0;
    for (const c of datos.clases) {
      const rec = normalizarRegistro(c);
      if (!rec) { descartadas++; continue; }
      const existe = await dbGet(rec.id);
      if (existe) continue;
      await dbPut(rec);
      nuevas++;
    }
    await renderLista();
    const avisoDescartes = descartadas ? ` · ${descartadas} descartada(s) por datos inválidos` : '';
    toast(`Importadas ${nuevas} clases ✓${nuevas === 0 ? ' (ya existían)' : ''}${avisoDescartes}`, 'ok');
  } catch (e) {
    toast('Error al importar: ' + e.message, 'error');
  }
}

/* ── Ajustes ── */
async function renderAjustes() {
  pintarSegTema();
  pintarSegBitrate();
  const input = $('#api-key-input');
  if (input && document.activeElement !== input) input.value = getKey();
  const estado = $('#key-estado');
  if (estado) estado.textContent = getKey() ? '✓ Clave guardada en este dispositivo' : '';
  const tokenInput = $('#app-token-input');
  if (tokenInput && document.activeElement !== tokenInput) tokenInput.value = getAppToken();
  const tokenEstado = $('#app-token-estado');
  if (tokenEstado) tokenEstado.textContent = getAppToken() ? '✓ Token guardado en este dispositivo' : '';
  const recs = await dbAll();
  const totalMs = recs.reduce((s, r) => s + (r.duracion || 0), 0);
  const conEstudio = recs.filter((r) => r.estado === 'estudio').length;
  const transcritas = recs.filter((r) => r.transcripcion).length;
  const palabras = recs.reduce((s, r) => s + (r.transcripcion ? contarPalabras(r.transcripcion) : 0), 0);
  const scores = recs.map((r) => r.dominio && r.dominio.quizMejor).filter((n) => n != null);
  const mejor = scores.length ? Math.max(...scores) : '—';
  $('#stats-grid').innerHTML = `
    <div class="stat"><div class="stat-num">${recs.length}</div><div class="stat-label">clases</div></div>
    <div class="stat"><div class="stat-num">${totalMs ? Math.round(totalMs / 3600000 * 10) / 10 : 0} h</div><div class="stat-label">grabadas</div></div>
    <div class="stat"><div class="stat-num">${conEstudio}</div><div class="stat-label">con estudio</div></div>
    <div class="stat"><div class="stat-num">${transcritas}</div><div class="stat-label">transcritas</div></div>
    <div class="stat"><div class="stat-num">${palabras ? (palabras > 999 ? (palabras / 1000).toFixed(1) + 'k' : palabras) : 0}</div><div class="stat-label">palabras</div></div>
    <div class="stat"><div class="stat-num">${mejor}</div><div class="stat-label">mejor quiz</div></div>`;
  if (navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      const mb = (est.usage / (1024 * 1024)).toFixed(1);
      $('#storage-info').textContent = `Usando ${mb} MB para tus clases y notas (se guardan solo en este dispositivo).`;
    } catch {}
  }
}
function guardarKey() {
  const v = $('#api-key-input').value.trim();
  if (!v) { toast('Pega tu clave de Groq primero.', 'error'); return; }
  localStorage.setItem('claselab_key', v);
  toast('Clave guardada ✓', 'ok');
  renderAjustes();
}
function borrarKey() {
  localStorage.removeItem('claselab_key');
  $('#api-key-input').value = '';
  toast('Clave borrada', 'ok');
  renderAjustes();
}
function guardarAppToken() {
  const v = $('#app-token-input').value.trim();
  if (!v) { toast('Pega el token de la aplicación primero.', 'error'); return; }
  localStorage.setItem('claselab_app_token', v);
  toast('Token guardado ✓', 'ok');
  renderAjustes();
}
function borrarAppToken() {
  localStorage.removeItem('claselab_app_token');
  $('#app-token-input').value = '';
  toast('Token borrado', 'ok');
  renderAjustes();
}

/* ── Onboarding ── */
function cerrarOnboarding() {
  localStorage.setItem('claselab_onboarded', '1');
  $('#onboarding').hidden = true;
}
function abrirAjustesDesdeOnboarding() {
  cerrarOnboarding();
  showView('ajustes');
}

/* ── Acciones que antes eran expresiones inline ── */
function abrirImportadorAudio() {
  const input = $('#import-input');
  if (input) input.click();
}
function abrirImportadorBackup() {
  const input = $('#backup-input');
  if (input) input.click();
}
function voltearTarjeta(elemento) {
  if (elemento) elemento.classList.toggle('volteada');
}

/* ── PWA ── */
function instalarPWA() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  deferredPrompt = null;
  const b = $('#btn-instalar');
  if (b) b.hidden = true;
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const b = $('#btn-instalar');
  if (b) b.hidden = false;
});

/* ── Delegación segura de la lista de clases ── */
$('#lista-clases').addEventListener('click', manejarClickLista);
$('#lista-clases').addEventListener('keydown', manejarTeclaLista);

/* ── Wake lock / guardado al salir ── */
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && REC.activo && navigator.wakeLock) {
    try { screenWake = await navigator.wakeLock.request('screen'); } catch {}
  }
  if (document.visibilityState === 'hidden' && REC.activo) guardarBorrador();
});
window.addEventListener('pagehide', () => { if (REC.activo) guardarBorrador(); });
window.addEventListener('beforeunload', (e) => {
  if (REC.activo) { guardarBorrador(); e.preventDefault(); e.returnValue = ''; }
});

/* ── Init ── */
(async function init() {
  pintarSegTema();
  pintarSegBitrate();
  try { await openDB(); } catch { toast('Error al abrir la base de datos local.', 'error'); }
  if (!localStorage.getItem('claselab_onboarded')) $('#onboarding').hidden = false;
  await renderLista();
  await mostrarBorrador();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
