'use strict';

/* ══════════ ClaseLab — lógica ══════════ */

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

let db = null;
let claseAbiertaId = null;
let currentRec = null;
let currentTab = 'transcripcion';
let ocupadoIA = false;
let tutorSesion = null;
let tutorRecognition = null;
let tutorOcupado = false;
let consejoSesion = null;
let consejoOcupado = false;
let consejoSolicitud = 0;
let screenWake = null;
let deferredPrompt = null;

let filtroActivo = '';
const FILTRO_FAV = '__fav__';

const busq = { idx: 0, total: 0 };
const quizEstado = { respuestas: 0, bien: 0, orden: [], falladas: new Set(), soloFalladas: false };
let fcEstado = { idx: 0, sabidas: new Set() };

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
function getBitrate() { return parseInt(localStorage.getItem('claselab_bitrate') || '48000', 10); }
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
  const seg = Math.floor((maxBytes * 8) / bitrate);
  return Math.min(10 * 60 * 1000, Math.max(60000, seg * 1000));
}

/* ── Markdown mínimo → HTML ── */
function inlineMd(s) {
  return s
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}
function md2html(md) {
  if (!md) return '';
  const s = String(md).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
    } else if (/^\s*&gt;\s?/.test(line)) {
      cerrarListas();
      html += `<blockquote>${inlineMd(line.replace(/^\s*&gt;\s?/, ''))}</blockquote>`;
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
    req.onsuccess = () => { db = req.result; resolve(); };
    req.onerror = () => reject(req.error);
  });
}
function dbAll() {
  return new Promise((resolve, reject) => {
    const req = db.transaction('grabaciones', 'readonly').objectStore('grabaciones').getAll();
    req.onsuccess = () => resolve((req.result || []).filter((r) => r && r.id !== '__draft__' && /^[A-Za-z0-9_-]{1,100}$/.test(String(r.id))).map((r) => baseRec(Object.assign({}, r, {
      segmentos: Array.isArray(r.segmentos) ? r.segmentos : [],
      transcripcionSegmentos: Array.isArray(r.transcripcionSegmentos) ? r.transcripcionSegmentos : [],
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
    const req = db.transaction('grabaciones', 'readwrite').objectStore('grabaciones').put(rec);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
function dbDel(id) {
  return new Promise((resolve, reject) => {
    const req = db.transaction('grabaciones', 'readwrite').objectStore('grabaciones').delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
function baseRec(extra) {
  return Object.assign({
    transcripcion: '', transcripcionSegmentos: [], idioma: '',
    resumen: '', puntos_clave: [], conceptos: [], notas_md: '',
    quiz: [], flashcards: [], preguntas_examen: [], errores_comunes: [],
    materia: '', materiaId: '', favorito: false, marcas: [],
    escucha: { minutos: 0, ultimaPosicion: { segmento: 0, segundos: 0 }, vocabulario: '', pronunciacion: '', traduccion: '', repeticiones: 0 },
    dominio: { quizMejor: null, quizHistorial: [], tarjetasSabidas: [] }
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
  } catch (e) {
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
    .map((c) => `<button class="chip-filtro ${filtroActivo === c.key ? 'on' : ''}" onclick="setFiltro('${esc(c.key).replace(/'/g, "\\'")}')">${esc(c.label)}</button>`)
    .join('');
}
function setFiltro(k) { filtroActivo = filtroActivo === k ? '' : k; renderLista(); }
function limpiarFiltros() {
  filtroActivo = '';
  const q = $('#buscar-input');
  if (q) q.value = '';
  renderLista();
}

async function renderLista() {
  const q = (($('#buscar-input') && $('#buscar-input').value) || '').toLowerCase().trim();
  let recs = (await dbAll()).sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  await renderFiltros(recs);
  if (filtroActivo === FILTRO_FAV) recs = recs.filter((r) => r.favorito);
  else if (filtroActivo.startsWith('m:')) {
    const m = filtroActivo.slice(2);
    recs = recs.filter((r) => (r.materia || '') === m);
  }
  if (q) recs = recs.filter((r) => String(r.titulo || '').toLowerCase().includes(q) || String(r.materia || '').toLowerCase().includes(q));
  const cont = $('#lista-clases');
  const total = (await dbAll()).length;
  $('#empty-clases').hidden = total > 0;
  if (!recs.length && total > 0) {
    cont.innerHTML = '';
    $('#empty-filtro').hidden = false;
    return;
  }
  $('#empty-filtro').hidden = true;
  cont.innerHTML = recs.map((r) => `
    <div class="clase-item" onclick="abrirClase('${r.id}')" role="button" tabindex="0">
      <div class="clase-emoji">${r.estado === 'estudio' ? '🤖' : r.estado === 'grabada' ? '🎧' : '📚'}</div>
      <div class="clase-info">
        <div class="clase-nombre">${esc(r.titulo)}</div>
        <div class="clase-meta">${fmtDur(r.duracion)} · ${fmtFecha(r.fecha)}${r.materia ? ' · 📁 ' + esc(r.materia) : ''}</div>
      </div>
      <button class="fav-star ${r.favorito ? 'on' : ''}" onclick="event.stopPropagation();toggleFavorito('${r.id}')" title="Favorito" aria-label="Favorito">${r.favorito ? '★' : '☆'}</button>
      ${chipEstado(r)}
    </div>`).join('');
}

async function toggleFavorito(id) {
  const rec = await dbGet(id);
  if (!rec) return;
  rec.favorito = !rec.favorito;
  await dbPut(rec);
  haptic(15);
  if (claseAbiertaId === id) actualizarFavAbierta(rec);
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
  claseAbiertaId = id;
  await renderDetalle();
  showView('clase');
}

async function renderDetalle() {
  const rec = await dbGet(claseAbiertaId);
  if (!rec) { showView('clases'); return; }
  if (currentRec && currentRec.id !== rec.id) {
    tutorSesion = null;
    consejoSesion = null;
    consejoSolicitud++;
    consejoOcupado = false;
    detenerDictadoTutor();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if ($('#tutor-pregunta-box')) $('#tutor-pregunta-box').hidden = true;
    if ($('#tutor-feedback')) $('#tutor-feedback').innerHTML = '';
    if ($('#buscar-recurso-input')) $('#buscar-recurso-input').value = '';
    if ($('#consejo-resultado')) $('#consejo-resultado').innerHTML = '';
    if ($('#consejo-status')) $('#consejo-status').textContent = '';
    if ($('#consejo-usar-fuente')) $('#consejo-usar-fuente').checked = false;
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
  rec.materia = String(v || '').trim().slice(0, 40);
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
    `<button class="marca-chip" onclick="irAMarca(${i})">🔖 ${fmtReloj((m.seg - 1) * 0 + m.t)} ${esc(m.label || '')}</button>`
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
  const segmentosAntes = rec.segmentos.length;
  rec.segmentos.splice(borrado, 1);
  if (Array.isArray(rec.transcripcionSegmentos) && rec.transcripcionSegmentos.length === segmentosAntes) {
    rec.transcripcionSegmentos.splice(borrado, 1);
    rec.transcripcionSegmentos = rec.transcripcionSegmentos.map((s, i) => Object.assign({}, s, { segmento: i }));
    rec.transcripcion = rec.transcripcionSegmentos.map((s) => s.texto).filter(Boolean).join('\n\n');
    rec.resumen = ''; rec.puntos_clave = []; rec.conceptos = []; rec.notas_md = '';
    rec.quiz = []; rec.flashcards = []; rec.preguntas_examen = []; rec.errores_comunes = [];
    rec.dominio = { quizMejor: null, quizHistorial: [], tarjetasSabidas: [] };
    rec.estado = rec.transcripcion ? 'transcrita' : 'grabada';
    tutorSesion = null;
  }
  rec.marcas = (rec.marcas || []).map((m) => {
    if (m.seg - 1 > borrado) return Object.assign({}, m, { seg: m.seg - 1 });
    if (m.seg - 1 === borrado) return null;
    return m;
  }).filter(Boolean);
  rec.duracion = Math.max(5000, rec.duracion - (rec.duracion / (rec.segmentos.length + 1)));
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
  const tabs = $$('#tabs .tab');
  tabs.forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
  $$('.tab-pane').forEach((p) => { p.hidden = p.id !== 'tab-' + t; });
  const nav = $('#tabs');
  const activa = tabs.find((b) => b.dataset.tab === t);
  if (nav && activa) {
    const navRect = nav.getBoundingClientRect();
    const tabRect = activa.getBoundingClientRect();
    const margen = 8;
    if (tabRect.left < navRect.left + margen) nav.scrollBy({ left: tabRect.left - navRect.left - margen, behavior: 'smooth' });
    else if (tabRect.right > navRect.right - margen) nav.scrollBy({ left: tabRect.right - navRect.right + margen, behavior: 'smooth' });
  }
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
  } else if (t === 'tutor') {
    $('#quiz-controles').hidden = true;
    renderTutor();
  } else if (t === 'consejo') {
    $('#quiz-controles').hidden = true;
    renderConsejo();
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

/* ── Tutor oral y recursos web ── */
function segmentosTutor(rec) {
  const partes = Array.isArray(rec && rec.transcripcionSegmentos) ? rec.transcripcionSegmentos : [];
  const listas = partes.map((s, i) => ({
    audioIndex: Number.isInteger(Number(s.segmento)) ? Number(s.segmento) : i,
    texto: String(s.texto || '').trim(),
    etiqueta: `Segmento ${i + 1}`
  })).filter((s) => s.texto);
  return listas.length ? listas : (rec && rec.transcripcion ? [{ audioIndex: null, texto: rec.transcripcion, etiqueta: 'Clase completa' }] : []);
}

function renderTutor() {
  const rec = currentRec;
  const select = $('#tutor-segmento');
  if (!rec || !select) return;
  const partes = segmentosTutor(rec);
  const previo = select.value;
  select.innerHTML = partes.length
    ? partes.map((s, i) => `<option value="${i}">${esc(s.etiqueta)} · ${esc(s.texto.slice(0, 72))}${s.texto.length > 72 ? '…' : ''}</option>`).join('')
    : '<option value="">Transcribe la clase para comenzar</option>';
  select.disabled = partes.length < 2;
  if (partes[Number(previo)]) select.value = previo;
  const inputTema = $('#buscar-recurso-input');
  if (inputTema && !inputTema.value.trim()) inputTema.value = rec.materia || rec.titulo || '';
  const btn = $('#btn-tutor-pregunta');
  if (btn) btn.disabled = !partes.length || tutorOcupado;
  if (!partes.length) setTutorStatus('listo', 'Tu tutor está listo', 'Primero transcribe esta clase para practicar con su contenido.');
  else if (!tutorSesion || tutorSesion.claseId !== rec.id) setTutorStatus('listo', 'Tu tutor está listo', 'Elige un fragmento y practica en voz alta o por texto.');
  if (tutorSesion && tutorSesion.claseId === rec.id) {
    $('#tutor-pregunta-box').hidden = false;
    $('#tutor-pregunta-texto').textContent = tutorSesion.pregunta;
    if (tutorSesion.feedback) renderTutorFeedback(tutorSesion.feedback);
  }
}

const CONSEJO_VOCES = [
  { id: 'corrector', rol: 'Corrector de lenguaje', emoji: '✍️', clase: 'lenguaje' },
  { id: 'logico', rol: 'Analista lógico', emoji: '🧩', clase: 'logico' },
  { id: 'profesor', rol: 'Profesor evaluador', emoji: '📋', clase: 'evaluador' },
  { id: 'contrapunto', rol: 'Abogado del diablo', emoji: '⚖️', clase: 'diablo' },
  { id: 'sintetizador', rol: 'Sintetizador', emoji: '✂️', clase: 'sintesis' },
  { id: 'fuentes', rol: 'Guardián de fuentes', emoji: '🔎', clase: 'fuentes' },
  { id: 'companero', rol: 'Compañero de curso', emoji: '🤝', clase: 'companero' }
];

function consejoLista(items, vacio) {
  const valores = Array.isArray(items) ? items.filter(Boolean) : [];
  return valores.length ? `<ul>${valores.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : `<p class="muted">${esc(vacio || 'Sin observaciones.')}</p>`;
}

function renderConsejoResultado(resultado) {
  const cont = $('#consejo-resultado');
  if (!cont) return;
  const voces = Array.isArray(resultado.voces) ? resultado.voces : [];
  const vozMap = new Map(voces.flatMap((voz) => [
    [String(voz.rol || '').toLowerCase(), voz],
    [String(voz.nombre || '').toLowerCase(), voz]
  ]));
  const tarjetas = CONSEJO_VOCES.map((meta) => {
    const voz = vozMap.get(meta.id) || vozMap.get(meta.rol.toLowerCase()) || {};
    return `<article class="consejo-voz ${meta.clase}"><div class="consejo-voz-head"><span class="consejo-voz-icon" aria-hidden="true">${meta.emoji}</span><div><h4>${esc(voz.nombre || meta.rol)}</h4><span>${esc(meta.rol)}</span></div></div>${consejoLista(voz.observaciones, 'Esta voz no dejó observaciones.')}</article>`;
  }).join('');
  const prioridades = Array.isArray(resultado.prioridades) ? resultado.prioridades.filter((p) => p && (p.hallazgo || p.accion)) : [];
  const cambios = Array.isArray(resultado.cambios_explicados) ? resultado.cambios_explicados.filter((c) => c && (c.antes || c.despues || c.motivo)) : [];
  cont.innerHTML = `<section class="consejo-result-card">
    <div class="consejo-result-head"><div><p class="consejo-kicker">DIAGNÓSTICO DEL CONSEJO</p><h3>Tu borrador, visto desde varios ángulos</h3></div><span class="consejo-result-badge">7 voces</span></div>
    ${resultado.diagnostico ? `<div class="consejo-diagnostico">${esc(resultado.diagnostico)}</div>` : ''}
    ${Array.isArray(resultado.puntos_fuertes) && resultado.puntos_fuertes.length ? `<div class="consejo-section"><h4>✨ Puntos fuertes</h4>${consejoLista(resultado.puntos_fuertes)}</div>` : ''}
    ${prioridades.length ? `<div class="consejo-section"><h4>🎯 Prioridades con acción</h4><div class="consejo-prioridades">${prioridades.map((p, i) => `<div class="consejo-prioridad"><span>${i + 1}</span><div><strong>${esc(p.hallazgo || 'Hallazgo')}</strong><p>${esc(p.accion || 'Revisa este punto en tu siguiente versión.')}</p></div></div>`).join('')}</div></div>` : ''}
    <div class="consejo-section"><h4>🗣️ Las siete perspectivas</h4><div class="consejo-voces">${tarjetas}</div></div>
    ${resultado.version_mejorada ? `<div class="consejo-section consejo-version"><div class="consejo-version-head"><h4>🚀 Versión mejorada</h4><button class="btn mini ghost" type="button" onclick="copiarVersionConsejo()">📋 Copiar</button></div><div class="consejo-version-text">${esc(resultado.version_mejorada)}</div></div>` : ''}
    ${cambios.length ? `<div class="consejo-section"><h4>🧭 Cambios explicados</h4><div class="consejo-cambios">${cambios.map((c) => `<div class="consejo-cambio"><p><b>Antes:</b> ${esc(c.antes || '—')}</p><p><b>Después:</b> ${esc(c.despues || '—')}</p><p class="muted"><b>Motivo:</b> ${esc(c.motivo || '—')}</p></div>`).join('')}</div></div>` : ''}
  </section>`;
}

function renderConsejo() {
  const rec = currentRec;
  const fuente = $('#consejo-usar-fuente');
  const aviso = $('#consejo-fuente-aviso');
  if (!rec || !fuente) return;
  const longitudFuente = String(rec.transcripcion || '').trim().length;
  const hayFuente = longitudFuente > 0;
  fuente.disabled = !hayFuente;
  if (!hayFuente) fuente.checked = false;
  if (aviso) aviso.textContent = hayFuente
    ? `Al analizar, el borrador y la consigna se enviarán al servicio de IA. La transcripción solo se añade si marcas la casilla.${longitudFuente > 30000 ? ' Si la activas, se usarán sus primeros 30.000 caracteres.' : ''} Sin fuente no se verifican hechos ni citas; no es una nota oficial.`
    : 'Al analizar, el borrador y la consigna se enviarán al servicio de IA. Esta clase no tiene transcripción; sin fuente no se verifican hechos ni citas y el resultado no es una nota oficial.';
  const sesion = consejoSesion && consejoSesion.claseId === rec.id ? consejoSesion : null;
  if ($('#consejo-trabajo-contador')) $('#consejo-trabajo-contador').textContent = `${($('#consejo-trabajo').value || '').length} / 12000 caracteres`;
  if ($('#consejo-consigna-contador')) $('#consejo-consigna-contador').textContent = `${($('#consejo-consigna').value || '').length} / 2000 caracteres`;
  const btn = $('#btn-consejo-analizar');
  if (btn) btn.disabled = consejoOcupado;
  if (sesion && sesion.resultado) renderConsejoResultado(sesion.resultado);
}

async function analizarConsejo(event) {
  if (event) event.preventDefault();
  if (consejoOcupado || !currentRec) return;
  const trabajo = String($('#consejo-trabajo').value || '').trim();
  const consigna = String($('#consejo-consigna').value || '').trim();
  if (trabajo.length < 40) { toast('El borrador debe tener al menos 40 caracteres.', 'error'); return; }
  if (trabajo.length > 12000 || consigna.length > 2000) { toast('Revisa el límite de caracteres del formulario.', 'error'); return; }
  const claseId = currentRec.id;
  const solicitud = ++consejoSolicitud;
  const usarFuente = !!$('#consejo-usar-fuente').checked;
  const fuente = usarFuente ? String(currentRec.transcripcion || '').slice(0, 30000) : '';
  consejoOcupado = true;
  consejoSesion = { claseId, resultado: null };
  $('#btn-consejo-analizar').disabled = true;
  $('#consejo-status').textContent = 'Las siete voces están revisando tu borrador…';
  $('#consejo-resultado').innerHTML = '';
  try {
    const respuesta = await fetch('/api/estudiar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-groq-key': getKey() },
      body: JSON.stringify({ modo: 'consejo', trabajo, consigna, fuente })
    });
    const resultado = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(resultado.error || 'No se pudo analizar el borrador.');
    if (!currentRec || currentRec.id !== claseId || solicitud !== consejoSolicitud) return;
    consejoSesion.resultado = resultado;
    renderConsejoResultado(resultado);
    $('#consejo-status').textContent = 'Análisis listo. Usa las prioridades para preparar tu siguiente versión.';
  } catch (e) {
    if (currentRec && currentRec.id === claseId && solicitud === consejoSolicitud) {
      $('#consejo-status').textContent = 'No pudimos completar el análisis.';
      toast(String(e.message || e), 'error');
    }
  } finally {
    if (solicitud === consejoSolicitud) {
      consejoOcupado = false;
      if ($('#btn-consejo-analizar')) $('#btn-consejo-analizar').disabled = false;
    }
  }
}

async function copiarVersionConsejo() {
  const version = consejoSesion && consejoSesion.resultado && consejoSesion.resultado.version_mejorada;
  if (!version) return;
  try { await navigator.clipboard.writeText(String(version)); toast('Versión mejorada copiada ✓', 'ok'); }
  catch { toast('No se pudo copiar la versión mejorada.', 'error'); }
}

function setTutorStatus(state, title, text) {
  const box = $('#tutor-status');
  if (box) box.dataset.state = state;
  const heading = $('#tutor-status-titulo');
  const detail = $('#tutor-status-texto');
  if (heading) heading.textContent = title;
  if (detail) detail.textContent = text;
}

function cambiarSegmentoTutor() {
  detenerDictadoTutor();
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  tutorSesion = null;
  $('#tutor-pregunta-box').hidden = true;
  $('#tutor-feedback').innerHTML = '';
  setTutorStatus('listo', 'Fragmento actualizado', 'Inicia una nueva pregunta para este fragmento.');
}

function detenerDictadoTutor() {
  if (!tutorRecognition) return;
  const reconocimiento = tutorRecognition;
  tutorRecognition = null;
  reconocimiento.onend = reconocimiento.onerror = reconocimiento.onresult = null;
  try { reconocimiento.abort(); } catch {}
}

function idiomaTutor() {
  const idioma = String(currentRec && currentRec.idioma || '').toLowerCase();
  return idioma.startsWith('en') || idioma === 'english' ? 'en-US' : 'es-CL';
}

function hablarTutor(texto, despues) {
  const leer = $('#tutor-leer');
  if (!leer || !leer.checked || !('speechSynthesis' in window) || !window.SpeechSynthesisUtterance) return;
  window.speechSynthesis.cancel();
  const frase = new SpeechSynthesisUtterance(String(texto || '').slice(0, 1600));
  frase.lang = idiomaTutor();
  frase.rate = 0.96;
  frase.onstart = () => setTutorStatus('hablando', 'El tutor está hablando', 'Puedes seguir la pregunta o leerla en pantalla.');
  frase.onend = frase.onerror = () => {
    if (typeof despues === 'function') despues();
    else setTutorStatus('listo', 'Feedback listo', 'Revisa qué explicaste bien y qué conviene repasar.');
  };
  window.speechSynthesis.speak(frase);
}

async function solicitarTutor(datos) {
  const respuesta = await fetch('/api/estudiar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-groq-key': getKey() },
    body: JSON.stringify(Object.assign({ modo: 'tutor' }, datos))
  });
  const contenido = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(contenido.error || 'No se pudo conectar con el tutor.');
  return contenido;
}

async function iniciarExamenOral() {
  if (tutorOcupado || !currentRec) return;
  const claseId = currentRec.id;
  const partes = segmentosTutor(currentRec);
  const parte = partes[Number($('#tutor-segmento').value)] || partes[0];
  if (!parte || parte.texto.length < 20) { toast('Este fragmento es demasiado corto para crear una pregunta.', 'error'); return; }
  tutorOcupado = true;
  $('#btn-tutor-pregunta').disabled = true;
  tutorSesion = null;
  $('#tutor-pregunta-box').hidden = true;
  $('#tutor-feedback').innerHTML = '';
  setTutorStatus('pensando', 'Preparando el examen', 'El tutor está creando una pregunta basada en este fragmento…');
  try {
    const personalidad = $('#tutor-personalidad').value;
    const resultado = await solicitarTutor({ transcripcion: parte.texto, accion: 'pregunta', personalidad });
    if (!currentRec || currentRec.id !== claseId) return;
    if (!resultado.pregunta) throw new Error('El tutor no devolvió una pregunta válida.');
    tutorSesion = { claseId, pregunta: String(resultado.pregunta), personalidad, segmento: parte.etiqueta, audioIndex: parte.audioIndex, texto: parte.texto, feedback: null };
    $('#tutor-pregunta-box').hidden = false;
    $('#tutor-pregunta-texto').textContent = tutorSesion.pregunta;
    $('#tutor-respuesta').value = '';
    $('#tutor-respuesta').focus();
    setTutorStatus('listo', 'Tu turno', 'Escucha la pregunta y explica tu respuesta con tus palabras.');
    hablarTutor(tutorSesion.pregunta, () => setTutorStatus('listo', 'Tu turno', 'Responde por texto o pulsa “Dictar” para usar tu voz.'));
  } catch (e) {
    if (currentRec && currentRec.id === claseId) {
      setTutorStatus('listo', 'No pudimos crear la pregunta', 'Comprueba tu conexión y vuelve a intentarlo.');
      toast(String(e.message || e), 'error');
    }
  } finally {
    tutorOcupado = false;
    if ($('#btn-tutor-pregunta')) $('#btn-tutor-pregunta').disabled = !segmentosTutor(currentRec).length;
  }
}

function dictarRespuestaTutor() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) { toast('El dictado no está disponible en este navegador; puedes responder escribiendo.', 'error'); return; }
  if (!tutorSesion) { toast('Primero inicia una pregunta oral.', 'error'); return; }
  if (tutorRecognition) return;
  const sesion = tutorSesion;
  const claseId = sesion.claseId;
  const sigueActiva = () => currentRec && currentRec.id === claseId && tutorSesion === sesion;
  try {
    const recognition = new Recognition();
    tutorRecognition = recognition;
    recognition.lang = idiomaTutor();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => {
      if (sigueActiva()) {
        $('#btn-tutor-dictar').disabled = true;
        $('#btn-tutor-enviar').disabled = true;
        setTutorStatus('escuchando', 'Te estoy escuchando', 'Habla con claridad; puedes corregir el texto antes de enviarlo.');
      }
    };
    recognition.onresult = (event) => {
      if (!sigueActiva()) return;
      const dictado = event.results && event.results[0] && event.results[0][0] ? event.results[0][0].transcript : '';
      const input = $('#tutor-respuesta');
      if (dictado && input) input.value = [input.value.trim(), dictado.trim()].filter(Boolean).join(' ');
    };
    recognition.onerror = (event) => {
      if (tutorRecognition === recognition) tutorRecognition = null;
      if (sigueActiva()) { $('#btn-tutor-dictar').disabled = false; $('#btn-tutor-enviar').disabled = false; }
      if (event.error !== 'no-speech' && event.error !== 'aborted') toast('No se pudo usar el micrófono; responde por texto.', 'error');
      if (sigueActiva()) setTutorStatus('listo', 'Tu turno', 'Responde por texto o vuelve a intentar el dictado.');
    };
    recognition.onend = () => {
      if (tutorRecognition === recognition) tutorRecognition = null;
      if (sigueActiva()) {
        $('#btn-tutor-dictar').disabled = false;
        $('#btn-tutor-enviar').disabled = false;
        setTutorStatus('listo', 'Tu turno', 'Puedes revisar el dictado y enviarlo para recibir feedback.');
      }
    };
    recognition.start();
  } catch (e) {
    tutorRecognition = null;
    $('#btn-tutor-dictar').disabled = false;
    $('#btn-tutor-enviar').disabled = false;
    toast('No se pudo iniciar el dictado; puedes responder escribiendo.', 'error');
    setTutorStatus('listo', 'Tu turno', 'Responde por texto o vuelve a intentar el dictado.');
  }
}

function listaFeedback(titulo, items, clase) {
  const valores = Array.isArray(items) ? items.filter(Boolean).slice(0, 5) : [];
  return `<section class="tutor-feedback-section ${clase || ''}"><h4>${titulo}</h4>${valores.length ? `<ul>${valores.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">Sin observaciones.</p>'}</section>`;
}

function renderTutorFeedback(feedback) {
  const cont = $('#tutor-feedback');
  if (!cont || !tutorSesion) return;
  const score = Math.max(0, Math.min(100, Number(feedback.calificacion) || 0));
  cont.innerHTML = `<div class="tutor-feedback-card">
    <div class="tutor-score-row"><div><span class="tutor-kicker">RESULTADO DEL REPASO</span><strong class="tutor-score">${score}<small>%</small></strong></div><span class="tutor-evidence">${esc(tutorSesion.segmento)}</span></div>
    <div class="tutor-feedback-grid">${listaFeedback('Fortalezas', feedback.fortalezas, 'positivo')}${listaFeedback('Para mejorar', feedback.mejorar, 'mejora')}</div>
    ${listaFeedback('Enfócate en', feedback.enfocate_en, 'enfoque')}
    ${feedback.respuesta_modelo ? `<div class="tutor-model-answer"><h4>Una respuesta más completa</h4><p>${esc(feedback.respuesta_modelo)}</p></div>` : ''}
    ${Number.isInteger(tutorSesion.audioIndex) && currentRec && currentRec.segmentos[tutorSesion.audioIndex] ? '<button class="btn mini ghost" onclick="irASegmentoTutor()">▶️ Escuchar este fragmento</button>' : ''}
  </div>`;
}

async function evaluarRespuestaTutor() {
  if (tutorOcupado || !tutorSesion || !currentRec || tutorSesion.claseId !== currentRec.id) return;
  const sesion = tutorSesion;
  const claseId = currentRec.id;
  const respuesta = $('#tutor-respuesta').value.trim();
  if (respuesta.length < 3) { toast('Escribe o dicta una respuesta antes de enviarla.', 'error'); return; }
  detenerDictadoTutor();
  tutorOcupado = true;
  $('#btn-tutor-enviar').disabled = true;
  $('#btn-tutor-dictar').disabled = true;
  setTutorStatus('pensando', 'Revisando tu respuesta', 'El tutor la compara con el fragmento de la clase.');
  try {
    const resultado = await solicitarTutor({ transcripcion: sesion.texto, accion: 'evaluar', personalidad: sesion.personalidad, pregunta: sesion.pregunta, respuesta });
    if (!currentRec || currentRec.id !== claseId || tutorSesion !== sesion) return;
    sesion.feedback = resultado;
    renderTutorFeedback(resultado);
    setTutorStatus('listo', 'Feedback listo', 'Revisa qué explicaste bien y qué conviene repasar.');
    const resumen = `Obtuviste ${Math.max(0, Math.min(100, Number(resultado.calificacion) || 0))} por ciento. ${Array.isArray(resultado.fortalezas) ? resultado.fortalezas.slice(0, 2).join('. ') : ''} ${Array.isArray(resultado.enfocate_en) ? `Enfócate en ${resultado.enfocate_en.slice(0, 2).join(', ')}.` : ''}`;
    hablarTutor(resumen, () => setTutorStatus('listo', 'Feedback listo', 'Revisa qué explicaste bien y qué conviene repasar.'));
  } catch (e) {
    if (currentRec && currentRec.id === claseId && tutorSesion === sesion) {
      setTutorStatus('listo', 'No pudimos evaluar la respuesta', 'Tu respuesta sigue aquí; puedes volver a enviarla.');
      toast(String(e.message || e), 'error');
    }
  } finally {
    tutorOcupado = false;
    const puedeResponder = currentRec && tutorSesion && tutorSesion.claseId === currentRec.id;
    if ($('#btn-tutor-enviar')) $('#btn-tutor-enviar').disabled = !puedeResponder;
    if ($('#btn-tutor-dictar')) $('#btn-tutor-dictar').disabled = !puedeResponder;
  }
}

function irASegmentoTutor() {
  if (!tutorSesion || !currentRec || !Number.isInteger(tutorSesion.audioIndex)) return;
  const index = tutorSesion.audioIndex;
  if (!currentRec.segmentos[index]) return;
  player.idx = index;
  player.pendingSeek = 0;
  player.activo = true;
  iniciarSegmentoPlayer();
}

function urlBusquedaWeb(query, sitio) {
  const q = encodeURIComponent(String(query || '').trim());
  if (sitio === 'youtube') return `https://www.youtube.com/results?search_query=${q}`;
  return `https://www.google.com/search?q=${q}`;
}

function mostrarRecursos(query, recursos, aviso) {
  const cont = $('#recursos-resultados');
  if (!cont) return;
  const items = (recursos || []).map((item) => {
    try {
      const u = new URL(item.url);
      if (u.protocol !== 'https:' || !(u.hostname === 'wikipedia.org' || u.hostname.endsWith('.wikipedia.org'))) return null;
      return { titulo: String(item.titulo || ''), descripcion: String(item.descripcion || ''), url: u.href };
    } catch { return null; }
  }).filter((x) => x && x.titulo);
  const links = `<div class="resource-shortcuts"><a href="${urlBusquedaWeb(query, 'google')}" target="_blank" rel="noopener noreferrer">Buscar en Google ↗</a><a href="${urlBusquedaWeb(query, 'youtube')}" target="_blank" rel="noopener noreferrer">Buscar videos en YouTube ↗</a></div>`;
  cont.innerHTML = `${aviso ? `<p class="muted resource-notice">${esc(aviso)}</p>` : ''}${items.length ? items.map((item) => `<a class="resource-item" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer"><strong>${esc(item.titulo)}</strong>${item.descripcion ? `<span>${esc(item.descripcion)}</span>` : ''}<small>Wikipedia · recurso externo ↗</small></a>`).join('') : '<p class="muted">No encontramos coincidencias en Wikipedia.</p>'}${links}`;
}

async function buscarRecursosTutor() {
  const input = $('#buscar-recurso-input');
  const btn = $('#btn-buscar-recursos');
  const query = String(input && input.value || '').trim().slice(0, 120);
  if (query.length < 2) { toast('Escribe un tema de al menos 2 caracteres.', 'error'); return; }
  btn.disabled = true;
  btn.textContent = 'Buscando…';
  setTutorStatus('pensando', 'Buscando recursos', 'La consulta solo contiene el tema que escribiste.');
  try {
    const url = `https://es.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=5&namespace=0&format=json&origin=*`;
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('No fue posible consultar Wikipedia.');
    const data = await response.json();
    const recursos = (Array.isArray(data[1]) ? data[1] : []).map((titulo, i) => ({ titulo, descripcion: data[2] && data[2][i] || '', url: data[3] && data[3][i] || '' }));
    mostrarRecursos(query, recursos, recursos.length ? 'Resultados de Wikipedia. Revisa las fuentes y fechas antes de usar esta información.' : 'Sin resultados en Wikipedia; puedes probar otra búsqueda.');
    setTutorStatus('listo', 'Búsqueda completa', recursos.length ? `Encontramos ${recursos.length} recurso(s) para revisar.` : 'Puedes probar los enlaces de búsqueda alternativos.');
  } catch (e) {
    mostrarRecursos(query, [], 'No se pudo consultar Wikipedia ahora; prueba los buscadores alternativos.');
    setTutorStatus('listo', 'Búsqueda externa no disponible', 'Se conservaron enlaces para buscar el tema en Google o YouTube.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Buscar';
  }
}

/* ── IA: transcripción ── */
function getKey() { return localStorage.getItem('claselab_key') || ''; }

function resetearTranscripcionFallida(rec) {
  rec.transcripcion = '';
  rec.transcripcionSegmentos = [];
  rec.idioma = '';
  rec.estado = 'grabada';
  return rec;
}

async function transcribirClase() {
  if (ocupadoIA) return;
  const rec = await dbGet(claseAbiertaId);
  if (!rec) return;
  if (!rec.segmentos.length) { toast('No hay audio para transcribir.', 'error'); return; }
  tutorSesion = null;
  detenerDictadoTutor();
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  if ($('#tutor-pregunta-box')) $('#tutor-pregunta-box').hidden = true;
  if ($('#tutor-feedback')) $('#tutor-feedback').innerHTML = '';
  // Cada ejecución procesa todos los segmentos desde cero. Si un intento previo
  // falló a mitad de camino, limpiar el texto evita duplicarlo al reintentar.
  rec.transcripcion = '';
  rec.transcripcionSegmentos = [];
  rec.idioma = '';
  rec.estado = 'transcribiendo';
  await dbPut(rec);
  ocupadoIA = true;
  $('#btn-transcribir').disabled = true;
  $('#btn-estudio').disabled = true;
  const prog = $('#progreso'); prog.hidden = false; prog.classList.add('indeterminado');
  try {
    for (let i = 0; i < rec.segmentos.length; i++) {
      prog.classList.remove('indeterminado');
      $('#progreso-texto').textContent = `Transcribiendo segmento ${i + 1} de ${rec.segmentos.length}…`;
      $('#progreso-fill').style.width = Math.round((i / rec.segmentos.length) * 100) + '%';
      const headers = {
        'Content-Type': 'application/octet-stream',
        'x-audio-ext': rec.ext || 'webm',
        'x-groq-key': getKey()
      };
      if (rec.materia) headers['x-audio-prompt'] = 'Clase de ' + rec.materia;
      const r = await fetch('/api/transcribe', { method: 'POST', headers, body: rec.segmentos[i] });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Error al transcribir');
      const textoSegmento = String(d.texto || '').trim();
      rec.transcripcionSegmentos.push({ segmento: i, texto: textoSegmento, idioma: d.idioma || '' });
      rec.transcripcion = rec.transcripcionSegmentos.map((s) => s.texto).filter(Boolean).join('\n\n');
      if (d.idioma) rec.idioma = d.idioma;
      rec.estado = 'transcribiendo';
      await dbPut(rec);
    }
    rec.estado = 'transcrita';
    await dbPut(rec);
    haptic(30);
    toast('Transcripción completa ✓', 'ok');
  } catch (e) {
    // El audio original se conserva; elimina el texto parcial y permite reintentar
    // desde cero sin dejar la clase bloqueada en "transcribiendo".
    resetearTranscripcionFallida(rec);
    await dbPut(rec).catch(() => {});
    toast(String(e.message || e), 'error');
  }
  prog.hidden = true; prog.classList.remove('indeterminado');
  $('#progreso-fill').style.width = '0%';
  ocupadoIA = false;
  await renderLista();
  await renderDetalle();
}

/* ── IA: estudio ── */
async function generarEstudio() {
  if (ocupadoIA) return;
  const rec = await dbGet(claseAbiertaId);
  if (!rec) return;
  if (!rec.transcripcion) { toast('Primero transcribe la clase.', 'error'); return; }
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
        headers: { 'Content-Type': 'application/json', 'x-groq-key': getKey() },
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
      headers: { 'Content-Type': 'application/json', 'x-groq-key': getKey() },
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
    rec.errores_comunes = d.errores_comunes || [];
    rec.estado = 'estudio';
    rec.dominio = { quizMejor: null, quizHistorial: [], tarjetasSabidas: [] };
    await dbPut(rec);
    $('#progreso-fill').style.width = '100%';
    haptic([30, 50, 30]);
    toast('Material de estudio listo ✓', 'ok');
    currentTab = 'resumen';
  } catch (e) {
    toast(String(e.message || e), 'error');
  }
  prog.hidden = true;
  $('#progreso-fill').style.width = '0%';
  ocupadoIA = false;
  await renderLista();
  await renderDetalle();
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
      <div class="quiz-opciones">${opciones.map((o, oi) => `<button class="quiz-op" onclick="responderQuiz(${qi},${oi})">${esc(o)}</button>`).join('')}</div>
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
      <button class="btn primary" onclick="renderQuiz()">🔄 Reintentar</button>
      ${quizEstado.falladas.size ? `<button class="btn violet" onclick="soloFalladasQuiz()">❌ Practicar falladas (${quizEstado.falladas.size})</button>` : ''}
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
        <div class="score-acciones"><button class="btn primary" onclick="reiniciarMazo()">🔄 Reiniciar mazo</button></div>
      </div>`;
    return;
  }
  const c = rec.flashcards[fcEstado.idx];
  cont.innerHTML = `
    <div class="fc-progreso">Tarjeta ${fcEstado.idx + 1} de ${total} · ✅ ${fcEstado.sabidas.size} sabidas</div>
    <div class="fc-zona">
      <div class="fc-card" id="fc-card" onclick="this.classList.toggle('volteada')">
        <div class="fc-cara fc-frente">${esc(c.frente || '')}</div>
        <div class="fc-cara fc-reverso">${esc(c.reverso || '')}</div>
      </div>
    </div>
    <div class="fc-hint">Toca la tarjeta para ver la respuesta</div>
    <div class="fc-acciones">
      <button class="btn danger" onclick="responderTarjeta(false)">❌ No la sé</button>
      <button class="btn primary" onclick="responderTarjeta(true)">✅ La sé</button>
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
    for (const c of datos.clases) {
      if (!c || typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(c.id)) continue;
      const existe = await dbGet(c.id);
      if (existe) continue;
      const rec = baseRec(Object.assign({}, c, { segmentos: [], estado: c.estado || 'grabada' }));
      if (!rec.transcripcion && !rec.notas_md) rec.estado = 'grabada';
      else if (rec.notas_md || rec.quiz && rec.quiz.length) rec.estado = 'estudio';
      else rec.estado = 'transcrita';
      await dbPut(rec);
      nuevas++;
    }
    await renderLista();
    toast(`Importadas ${nuevas} clases ✓${nuevas === 0 ? ' (ya existían)' : ''}`, 'ok');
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
  estado.textContent = getKey() ? '✓ Clave guardada en este dispositivo' : '';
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

/* ── Onboarding ── */
function cerrarOnboarding() {
  localStorage.setItem('claselab_onboarded', '1');
  $('#onboarding').hidden = true;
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
  const consejoForm = $('#consejo-form');
  if (consejoForm) consejoForm.addEventListener('submit', analizarConsejo);
  const consejoTrabajo = $('#consejo-trabajo');
  const consejoConsigna = $('#consejo-consigna');
  if (consejoTrabajo) consejoTrabajo.addEventListener('input', () => {
    const contador = $('#consejo-trabajo-contador');
    if (contador) contador.textContent = `${consejoTrabajo.value.length} / 12000 caracteres`;
  });
  if (consejoConsigna) consejoConsigna.addEventListener('input', () => {
    const contador = $('#consejo-consigna-contador');
    if (contador) contador.textContent = `${consejoConsigna.value.length} / 2000 caracteres`;
  });
  try { await openDB(); } catch (e) { toast('Error al abrir la base de datos local.', 'error'); }
  if (!localStorage.getItem('claselab_onboarded')) $('#onboarding').hidden = false;
  await renderLista();
  await mostrarBorrador();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
