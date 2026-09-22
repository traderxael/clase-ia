'use strict';

/* ══════════ ClaseLab — lógica ══════════ */

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const SEGMENT_MS = 10 * 60 * 1000; // rotación de segmentos cada 10 min

let db = null;
let claseAbiertaId = null;
let currentRec = null;
let currentTab = 'transcripcion';
let ocupadoIA = false;
let screenWake = null;
let deferredPrompt = null;

/* ── Helpers ── */
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>').replace(/"/g, '"');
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
let toastTimer = null;
function toast(msg, tipo) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'visible ' + (tipo || '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = ''; }, 3200);
}

/* Markdown mínimo → HTML (para notas de estudio) */
function inlineMd(s) {
  return s
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}
function md2html(md) {
  if (!md) return '';
  const s = String(md).replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>');
  const lines = s.split('\n');
  let html = '', enLista = false;
  const cerrarLista = () => { if (enLista) { html += '</ul>'; enLista = false; } };
  for (const line of lines) {
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      cerrarLista();
      const nivel = Math.min(h[1].length + 1, 5);
      html += `<h${nivel}>${inlineMd(h[2])}</h${nivel}>`;
    } else if (/^\s*[-*•]\s+/.test(line)) {
      if (!enLista) { html += '<ul>'; enLista = true; }
      html += `<li>${inlineMd(line.replace(/^\s*[-*•]\s+/, ''))}</li>`;
    } else if (/^\s*\d+[.)]\s+/.test(line)) {
      if (!enLista) { html += '<ul>'; enLista = true; }
      html += `<li>${inlineMd(line.replace(/^\s*\d+[.)]\s+/, ''))}</li>`;
    } else if (!line.trim()) {
      cerrarLista();
    } else {
      cerrarLista();
      html += `<p>${inlineMd(line)}</p>`;
    }
  }
  cerrarLista();
  return html;
}

/* ── IndexedDB ── */
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('claselab', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('grabaciones', { keyPath: 'id' });
    };
    req.onsuccess = () => { db = req.result; resolve(); };
    req.onerror = () => reject(req.error);
  });
}
function dbAll() {
  return new Promise((resolve, reject) => {
    const req = db.transaction('grabaciones', 'readonly').objectStore('grabaciones').getAll();
    req.onsuccess = () => resolve(req.result || []);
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

/* ── Grabadora ── */
const REC = {
  activo: false, pausada: false,
  stream: null, recorder: null, mime: '', ext: 'webm',
  segmentos: [], pendiente: [],
  tActivo: 0, ultimoTick: 0, tSegInicio: 0, segIndex: 1,
  timerId: null, debeRotar: false
};

function pickMime() {
  const opts = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  if (!window.MediaRecorder) return '';
  for (const o of opts) { try { if (MediaRecorder.isTypeSupported(o)) return o; } catch {} }
  return '';
}

async function toggleGrabacion() {
  if (!REC.activo) return iniciarGrabacion();
  return togglePausa();
}

async function iniciarGrabacion() {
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
  REC.mime = pickMime();
  REC.ext = REC.mime.includes('mp4') ? 'mp4' : REC.mime.includes('ogg') ? 'ogg' : 'webm';
  REC.segmentos = []; REC.pendiente = [];
  REC.tActivo = 0; REC.ultimoTick = Date.now(); REC.tSegInicio = 0;
  REC.segIndex = 1; REC.activo = true; REC.pausada = false; REC.debeRotar = false;

  iniciarRecorder();
  REC.timerId = setInterval(tickRec, 250);
  iniciarNivel();
  try { screenWake = await navigator.wakeLock.request('screen'); } catch {}
  updateRecUI();
  toast('Grabando… 🎙️', 'ok');
}

function iniciarRecorder() {
  const opts = REC.mime ? { mimeType: REC.mime, audioBitsPerSecond: 32000 } : { audioBitsPerSecond: 32000 };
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
  updateRecUI();
  if (REC.tActivo - REC.tSegInicio >= SEGMENT_MS && REC.recorder && REC.recorder.state === 'recording') {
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
  }
  updateRecUI();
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
  REC.recorder = null;
  detenerNivel();
  if (REC.stream) { REC.stream.getTracks().forEach((t) => t.stop()); REC.stream = null; }
  updateRecUI();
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
    resetRecState();
    return;
  }
  const ahora = new Date();
  const rec = {
    id: 'c' + Date.now(),
    titulo: 'Clase ' + ahora.toLocaleDateString('es', { day: 'numeric', month: 'short' }) + ' · ' + ahora.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }),
    fecha: ahora.toISOString(),
    duracion: dur, mime: REC.mime, ext: REC.ext,
    segmentos,
    estado: 'grabada',
    transcripcion: '', idioma: '',
    resumen: '', puntos_clave: [], conceptos: [], notas_md: '', quiz: [], flashcards: [],
    dominio: { quizMejor: null, tarjetasSabidas: [] }
  };
  REC.segmentos = [];
  try { await dbPut(rec); } catch (e) { toast('No se pudo guardar: ' + e.message, 'error'); resetRecState(); return; }
  resetRecState();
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
  const seg = $('#rec-segmentos');
  seg.hidden = !activo || !REC.segmentos.length;
  if (activo && REC.segmentos.length) seg.textContent = `✓ ${REC.segmentos.length} segmento(s) listos`;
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
}

function chipEstado(rec) {
  if (rec.estado === 'estudio') return '<span class="chip estudio">con estudio</span>';
  if (rec.estado === 'transcrita') return '<span class="chip transcrita">transcrita</span>';
  if (rec.estado === 'transcribiendo') return '<span class="chip transcribiendo">transcribiendo…</span>';
  return '<span class="chip grabada">sin transcribir</span>';
}

async function renderLista() {
  const q = ($('#buscar-input') && $('#buscar-input').value || '').toLowerCase().trim();
  let recs = (await dbAll()).sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  if (q) recs = recs.filter((r) => String(r.titulo || '').toLowerCase().includes(q));
  const cont = $('#lista-clases');
  $('#empty-clases').hidden = (await dbAll()).length > 0;
  if (!recs.length && (await dbAll()).length && q) {
    cont.innerHTML = '<div class="empty"><p>Sin resultados para «' + esc(q) + '»</p></div>';
    return;
  }
  cont.innerHTML = recs.map((r) => `
    <div class="clase-item" onclick="abrirClase('${r.id}')" role="button" tabindex="0">
      <div class="clase-emoji">${r.estado === 'estudio' ? '🤖' : r.estado === 'grabada' ? '🎧' : '📚'}</div>
      <div class="clase-info">
        <div class="clase-nombre">${esc(r.titulo)}</div>
        <div class="clase-meta">${fmtDur(r.duracion)} · ${fmtFecha(r.fecha)} · ${r.segmentos.length} seg.</div>
      </div>
      ${chipEstado(r)}
    </div>`).join('');
}

async function abrirClase(id) {
  claseAbiertaId = id;
  await renderDetalle();
  showView('clase');
}

async function renderDetalle() {
  const rec = await dbGet(claseAbiertaId);
  if (!rec) { showView('clases'); return; }
  currentRec = rec;
  terminarPlayer();
  $('#det-titulo').textContent = rec.titulo;
  $('#det-meta').textContent =
    `${fmtDur(rec.duracion)} · ${fmtFecha(rec.fecha)} · ${rec.segmentos.length} seg. · ` +
    (rec.transcripcion ? `${contarPalabras(rec.transcripcion)} palabras` : 'sin transcribir');
  $('#btn-transcribir').disabled = !rec.segmentos.length || ocupadoIA;
  $('#btn-estudio').disabled = !rec.transcripcion || ocupadoIA;
  $('#player-card').hidden = !rec.segmentos.length;
  updatePlayerUI();
  setTab(currentTab);
}

/* ── Reproductor de audio de la clase ── */
const player = { activo: false, idx: 0, audio: null, velocidad: 1 };

function toggleReproduccion() {
  const rec = currentRec;
  if (!rec || !rec.segmentos.length) return;
  if (!player.audio) {
    player.idx = 0;
    player.activo = true;
    iniciarSegmentoPlayer();
  } else if (player.audio.paused) {
    player.activo = true;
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
  a.onloadedmetadata = updatePlayerFill;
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
  if (a && a.duration && isFinite(a.duration)) frac += (a.currentTime / a.duration) / total;
  const el = $('#player-fill');
  if (el) el.style.width = Math.min(100, frac * 100) + '%';
}

function cambiarVelocidad() {
  const orden = [1, 1.5, 2];
  const i = orden.indexOf(player.velocidad);
  player.velocidad = orden[(i + 1) % orden.length];
  if (player.audio) player.audio.playbackRate = player.velocidad;
  updatePlayerUI();
}

/* ── Importar audio existente ── */
async function importarAudio(input) {
  const f = input.files && input.files[0];
  input.value = '';
  if (!f) return;
  if (f.size > 24 * 1024 * 1024) { toast('El archivo supera 24 MB.', 'error'); return; }
  const ext = ((f.name.split('.').pop()) || 'webm').toLowerCase().replace(/[^a-z0-9]/g, '') || 'webm';
  const dur = await new Promise((res) => {
    const a = document.createElement('audio');
    a.preload = 'metadata';
    a.onloadedmetadata = () => res(a.duration && isFinite(a.duration) ? a.duration * 1000 : 0);
    a.onerror = () => res(0);
    a.src = URL.createObjectURL(f);
    setTimeout(() => res(0), 5000);
  });
  const rec = {
    id: 'c' + Date.now(),
    titulo: f.name.replace(/\.[^.]+$/, '').trim() || 'Audio importado',
    fecha: new Date().toISOString(),
    duracion: dur, mime: f.type || '', ext,
    segmentos: [f],
    estado: 'grabada',
    transcripcion: '', idioma: '',
    resumen: '', puntos_clave: [], conceptos: [], notas_md: '', quiz: [], flashcards: [],
    dominio: { quizMejor: null, tarjetasSabidas: [] }
  };
  try {
    await dbPut(rec);
    toast('Audio importado ✓', 'ok');
    await renderLista();
    await abrirClase(rec.id);
  } catch (e) {
    toast('No se pudo importar: ' + e.message, 'error');
  }
}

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
    $('#contenido-transcripcion').innerHTML = rec.transcripcion
      ? esc(rec.transcripcion)
      : msgVacio('📝', 'Aún no hay transcripción.<br />Toca <b>Transcribir</b> arriba.');
  } else if (t === 'resumen') {
    let html = '';
    if (rec.resumen) html += `<div class="sub-bloque"><h3>⭐ Resumen</h3><p>${esc(rec.resumen)}</p></div>`;
    if (rec.puntos_clave.length) html += `<div class="sub-bloque"><h3>🎯 Puntos clave</h3>${rec.puntos_clave.map((p, i) => `<div class="punto"><div class="punto-num">${i + 1}</div><div>${esc(p)}</div></div>`).join('')}</div>`;
    if (rec.conceptos.length) html += `<div class="sub-bloque"><h3>📖 Conceptos clave</h3>${rec.conceptos.map((c) => `<div style="margin-bottom:10px"><div class="concepto-termino">${esc(c.termino || '')}</div><div class="concepto-def">${esc(c.definicion || '')}</div></div>`).join('')}</div>`;
    $('#contenido-resumen').innerHTML = html || msgVacio('⭐', 'Genera el estudio para ver el resumen.');
  } else if (t === 'notas') {
    $('#contenido-notas').innerHTML = rec.notas_md ? md2html(rec.notas_md) : msgVacio('📝', 'Genera el estudio para ver las notas.');
  } else if (t === 'quiz') {
    renderQuiz();
  } else if (t === 'tarjetas') {
    renderFlashcards();
  }
}

/* ── IA: transcripción ── */
function getKey() { return localStorage.getItem('claselab_key') || ''; }

async function transcribirClase() {
  if (ocupadoIA) return;
  const rec = await dbGet(claseAbiertaId);
  if (!rec) return;
  if (!rec.segmentos.length) { toast('No hay audio para transcribir.', 'error'); return; }
  if (!getKey()) { toast('Configura tu clave de Groq en Ajustes 🔑', 'error'); showView('ajustes'); return; }
  ocupadoIA = true;
  $('#btn-transcribir').disabled = true;
  $('#btn-estudio').disabled = true;
  const prog = $('#progreso'); prog.hidden = false;
  try {
    for (let i = 0; i < rec.segmentos.length; i++) {
      $('#progreso-texto').textContent = `Transcribiendo segmento ${i + 1} de ${rec.segmentos.length}…`;
      $('#progreso-fill').style.width = Math.round((i / rec.segmentos.length) * 100) + '%';
      const r = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'x-audio-ext': rec.ext || 'webm', 'x-groq-key': getKey() },
        body: rec.segmentos[i]
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Error al transcribir');
      rec.transcripcion = (rec.transcripcion ? rec.transcripcion + '\n\n' : '') + (d.texto || '');
      if (d.idioma) rec.idioma = d.idioma;
      rec.estado = 'transcribiendo';
      await dbPut(rec);
    }
    rec.estado = 'transcrita';
    await dbPut(rec);
    toast('Transcripción completa ✓', 'ok');
  } catch (e) {
    toast(String(e.message || e), 'error');
  }
  prog.hidden = true;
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
  if (!getKey()) { toast('Configura tu clave de Groq en Ajustes 🔑', 'error'); showView('ajustes'); return; }
  ocupadoIA = true;
  $('#btn-transcribir').disabled = true;
  $('#btn-estudio').disabled = true;
  const prog = $('#progreso'); prog.hidden = false;
  $('#progreso-texto').textContent = 'Generando resumen, notas, quiz y flashcards… (puede tardar ~1 min)';
  $('#progreso-fill').style.width = '35%';
  try {
    const r = await fetch('/api/estudiar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-groq-key': getKey() },
      body: JSON.stringify({ transcripcion: rec.transcripcion, tema: ($('#tema-input') ? $('#tema-input').value.trim() : '') })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Error al generar el estudio');
    rec.resumen = d.resumen || '';
    rec.puntos_clave = d.puntos_clave || [];
    rec.conceptos = d.conceptos || [];
    rec.notas_md = d.notas_md || '';
    rec.quiz = d.quiz || [];
    rec.flashcards = d.flashcards || [];
    rec.estado = 'estudio';
    rec.dominio = { quizMejor: null, tarjetasSabidas: [] };
    await dbPut(rec);
    $('#progreso-fill').style.width = '100%';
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
    cont.innerHTML = msgVacio('✅', 'Genera el estudio para hacer el quiz.');
    return;
  }
  let html = '';
  rec.quiz.forEach((q, qi) => {
    const opciones = Array.isArray(q.opciones) ? q.opciones : [];
    html += `<div class="quiz-pregunta" id="qp-${qi}">
      <div class="quiz-num">Pregunta ${qi + 1} de ${rec.quiz.length}</div>
      <div class="quiz-texto">${esc(q.pregunta || '')}</div>
      <div class="quiz-opciones">${opciones.map((o, oi) => `<button class="quiz-op" onclick="responderQuiz(${qi},${oi})">${esc(o)}</button>`).join('')}</div>
    </div>`;
  });
  html += `<div class="quiz-score" id="quiz-score" hidden></div>`;
  cont.innerHTML = html;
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
  Array.from(caja.querySelectorAll('.quiz-op')).forEach((b, i) => {
    b.disabled = true;
    if (i === q.correcta) b.classList.add('correcta');
    else if (i === oi) b.classList.add('incorrecta');
  });
  const exp = document.createElement('div');
  exp.className = 'quiz-explicacion';
  exp.textContent = (acierto ? '✅ Correcta. ' : '❌ Incorrecta. ') + (q.explicacion || '');
  caja.appendChild(exp);
  actualizarScore();
}

function actualizarScore() {
  const cajas = $$('#contenido-quiz .quiz-pregunta');
  if (!cajas.length) return;
  const hechas = cajas.filter((c) => c.dataset.hecho);
  const bien = hechas.filter((c) => c.dataset.resultado === 'bien').length;
  const scoreBox = $('#quiz-score');
  if (hechas.length === cajas.length) {
    scoreBox.hidden = false;
    const msg = bien === cajas.length
      ? '¡Perfecto! Dominas esta clase 🎉'
      : bien >= cajas.length * 0.7
        ? '¡Muy bien! Repasa las que fallaste.'
        : 'Sigue practicando: revisa las notas y vuelve a intentarlo.';
    scoreBox.innerHTML = `
      <div class="score-grande">${bien}/${cajas.length}</div>
      <div class="score-detalle">${msg}</div>
      <button class="btn primary" onclick="renderQuiz()">🔄 Reintentar</button>`;
    const rec = currentRec;
    if (rec) {
      rec.dominio = rec.dominio || {};
      if (rec.dominio.quizMejor == null || bien > rec.dominio.quizMejor) {
        rec.dominio.quizMejor = bien;
        dbPut(rec);
      }
    }
  }
}

/* ── Flashcards ── */
let fcEstado = { idx: 0, sabidas: new Set() };

function renderFlashcards() {
  const rec = currentRec;
  const cont = $('#contenido-tarjetas');
  if (!rec || !rec.flashcards.length) {
    cont.innerHTML = msgVacio('🃏', 'Genera el estudio para crear las tarjetas.');
    return;
  }
  fcEstado = { idx: 0, sabidas: new Set((rec.dominio && rec.dominio.tarjetasSabidas) || []) };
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
        <button class="btn primary" onclick="reiniciarMazo()">🔄 Reiniciar mazo</button>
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

/* ── Exportar / compartir ── */
function textoResumen(rec) {
  let t = 'RESUMEN\n\n' + (rec.resumen || '');
  if (rec.puntos_clave.length) t += '\n\nPUNTOS CLAVE\n' + rec.puntos_clave.map((p, i) => `${i + 1}. ${p}`).join('\n');
  if (rec.conceptos.length) t += '\n\nCONCEPTOS\n' + rec.conceptos.map((c) => `${c.termino}: ${c.definicion}`).join('\n');
  return t;
}
function textoCompleto(rec) {
  let md = `# ${rec.titulo}\n\n📅 ${fmtFecha(rec.fecha)} · ⏱️ ${fmtDur(rec.duracion)}\n`;
  if (rec.transcripcion) md += `\n## 📄 Transcripción\n\n${rec.transcripcion}\n`;
  if (rec.resumen) md += `\n## ⭐ Resumen\n\n${rec.resumen}\n`;
  if (rec.puntos_clave.length) md += `\n### 🎯 Puntos clave\n\n${rec.puntos_clave.map((p, i) => `${i + 1}. ${p}`).join('\n')}\n`;
  if (rec.conceptos.length) md += `\n### 📖 Conceptos clave\n\n${rec.conceptos.map((c) => `**${c.termino}** — ${c.definicion}`).join('\n')}\n`;
  if (rec.notas_md) md += `\n## 📝 Notas de estudio\n\n${rec.notas_md}\n`;
  if (rec.quiz.length) {
    md += `\n## ✅ Quiz\n\n` + rec.quiz.map((q, i) => {
      const ops = (q.opciones || []).map((o, j) => `${'ABCD'[j] || j}. ${o}`).join('\n');
      return `**${i + 1}. ${q.pregunta}**\n${ops}\n✅ Respuesta: ${'ABCD'[q.correcta] || q.correcta}${q.explicacion ? `\n💬 ${q.explicacion}` : ''}`;
    }).join('\n\n') + '\n';
  }
  if (rec.flashcards.length) md += `\n## 🃏 Flashcards\n\n${rec.flashcards.map((f, i) => `${i + 1}. **${f.frente}**\n   → ${f.reverso}`).join('\n')}\n`;
  return md;
}
async function copiarSeccion(t) {
  const rec = await dbGet(claseAbiertaId);
  if (!rec) return;
  let texto = '';
  if (t === 'transcripcion') texto = rec.transcripcion || '';
  else if (t === 'resumen') texto = (rec.resumen || rec.puntos_clave.length) ? textoResumen(rec) : '';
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
    a.download = rec.titulo.replace(/[^\w\sáéíóúñÁÉÍÓÚÑüÜ-]/g, '').trim().replace(/\s+/g, '-').toLowerCase() + '.md';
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

/* ── Ajustes ── */
async function renderAjustes() {
  const input = $('#api-key-input');
  if (input && document.activeElement !== input) input.value = getKey();
  const estado = $('#key-estado');
  estado.textContent = getKey() ? '✓ Clave guardada en este dispositivo' : '';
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

/* ── Wake lock: reactivar al volver a la app ── */
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && REC.activo && navigator.wakeLock) {
    try { screenWake = await navigator.wakeLock.request('screen'); } catch {}
  }
});
window.addEventListener('beforeunload', (e) => {
  if (REC.activo) { e.preventDefault(); e.returnValue = ''; }
});

/* ── Init ── */
(async function init() {
  try { await openDB(); } catch (e) { toast('Error al abrir la base de datos local.', 'error'); }
  await renderLista();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
