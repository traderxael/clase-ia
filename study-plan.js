'use strict';

/* Clase IA · Guía por materias, horario y paquete portable para Drive */
const STUDY_KEY = 'claselab_study_plan_v1';
const COURSE_INFO = { nombre: '4° medio', establecimiento: 'SEYA Calama', anio: '2026', jornada: 'noche' };
const SUBJECT_SEED = [
  { id: 'matematica', nombre: 'Matemática', emoji: '📐', color: '#38bdf8', profesor: 'Carlos' },
  { id: 'lenguaje', nombre: 'Lenguaje', emoji: '📖', color: '#f472b6', profesor: 'Nelson' },
  { id: 'ingles', nombre: 'Inglés', emoji: '🇬🇧', color: '#a78bfa', profesor: 'Mónica' },
  { id: 'ciencias-naturales', nombre: 'Ciencias Naturales', emoji: '🧪', color: '#34d399', profesor: 'Danny' },
  { id: 'estudios-sociales', nombre: 'Estudios Sociales', emoji: '🌎', color: '#fbbf24', profesor: 'Ricardo' },
  { id: 'conv-inser', nombre: 'Conv-Inser', emoji: '🤝', color: '#fb923c', profesor: 'Carlos' }
];
const SCHEDULE_SEED = [
  ['Lunes', 'Matemática', 'Carlos', ['Bloque 5', 'Bloque 5']],
  ['Lunes', 'Ciencias Naturales', 'Danny', ['Bloque 8', 'Bloque 8']],
  ['Lunes', 'Conv-Inser', 'Carlos', ['Bloque 2', 'Bloque 2']],
  ['Martes', 'Lenguaje', 'Nelson', ['Bloque 6', 'Bloque 6']],
  ['Martes', 'Inglés', 'Mónica', ['Bloque 4']],
  ['Miércoles', 'Matemática', 'Carlos', ['Bloque 5', 'Bloque 5']],
  ['Miércoles', 'Estudios Sociales', 'Ricardo', ['Bloque 9', 'Bloque 9']],
  ['Jueves', 'Inglés', 'Mónica', ['Bloque 4', 'Bloque 4']],
  ['Jueves', 'Ciencias Naturales', 'Danny', ['Bloque 8', 'Bloque 8']],
  ['Jueves', 'Lenguaje', 'Nelson', ['Bloque 6', 'Bloque 6']],
  ['Viernes', 'Conv-Inser', 'Carlos', ['Bloque 2', 'Bloque 2']],
  ['Viernes', 'Estudios Sociales', 'Ricardo', ['Bloque 9', 'Bloque 9']]
].map(([dia, materia, profesor, horas]) => ({
  id: 'horario-' + slugNombre(dia + '-' + materia), dia, materia, profesor,
  bloques: horas.map((hora, i) => ({ numero: i + 1, hora })),
  observaciones: 'Bloques transcritos desde la imagen compartida. Edita aquí si cambia el horario.'
}));

// Cache del estado del plan. studyState() se llama desde subjectId(),
// subjectById(), recordsForSubject() y ensureSubjectLinks(), es decir, una vez
// por fila y por lectura. Antes, cada lectura reparseaba el JSON y VOLVIA A
// ESCRIBIRLO en localStorage: un unico renderPlan() con 50 registros hacia
// unas 1000 escrituras sincronas, cada una bloqueando el hilo principal.
let studyCache = null;

function studyLoad() {
  if (studyCache) return studyCache;
  try { studyCache = JSON.parse(localStorage.getItem(STUDY_KEY) || '{}'); } catch { studyCache = {}; }
  return studyCache;
}
function studySave(data) {
  studyCache = data;
  localStorage.setItem(STUDY_KEY, JSON.stringify(data));
}
function studyState() {
  const data = studyLoad();
  const cursoAnterior = data.curso && data.curso.nombre;
  // Se detecta si la normalizacion cambia algo, para persistir solo en ese
  // caso y no en cada lectura.
  const antes = JSON.stringify([data.materias, data.horario, data.guia]);
  data.curso = Object.assign({}, COURSE_INFO, data.curso || {});
  if (!Array.isArray(data.materias) || !data.materias.length) data.materias = SUBJECT_SEED.map((s) => ({ ...s }));
  if (!Array.isArray(data.horario) || !data.horario.length || ((cursoAnterior && cursoAnterior !== COURSE_INFO.nombre) || (!cursoAnterior && Array.isArray(data.horario) && data.horario.some((h) => (h.bloques || []).some((b) => b.hora === 'Por confirmar'))))) data.horario = SCHEDULE_SEED.map((s) => ({ ...s, bloques: s.bloques.map((b) => ({ ...b })) }));
  data.materias = data.materias.filter((s) => s && typeof s.id === 'string' && typeof s.nombre === 'string').map((s) => Object.assign({ emoji: '📚', color: '#818cf8', profesor: 'Por confirmar' }, s));
  data.horario = data.horario.filter((h) => h && typeof h.id === 'string').map((h) => Object.assign({ dia: 'Por confirmar', materia: '', profesor: '', observaciones: '' }, h, { bloques: Array.isArray(h.bloques) && h.bloques.length ? h.bloques.map((b) => Object.assign({ hora: 'Por confirmar' }, b || {})) : [{ numero: 1, hora: 'Por confirmar' }] }));
  if (!data.guia || typeof data.guia !== 'object') data.guia = {};
  studyCache = data;
  // Solo se escribe si la normalizacion modifico algo (materias u horario
  // iniciales, campos por defecto). En una lectura sin cambios, cero
  // escrituras a localStorage.
  if (JSON.stringify([data.materias, data.horario, data.guia]) !== antes) {
    localStorage.setItem(STUDY_KEY, JSON.stringify(data));
  }
  return data;
}
function subjectId(name) {
  const n = String(name || '').trim().toLowerCase();
  const found = studyState().materias.find((s) => s.id === n || s.nombre.toLowerCase() === n || n.includes(s.nombre.toLowerCase()));
  return found ? found.id : '';
}
function subjectById(id) { return studyState().materias.find((s) => s.id === id) || null; }
function studyEsc(s) { return esc(s); }
function downloadFile(name, content, type) {
  const blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
function dayOrder(day) { return ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].indexOf(day); }
// Sin los Blobs de audio: el plan solo necesita saber cuantos segmentos tiene
// cada clase, no el audio en si. Evitarlo descarga el audio de todas las
// clases en cada render del plan, del horario y del modo Escuchar.
function allStudyRecords() { return dbAll({ conAudio: false }).then((rows) => rows.filter((r) => r.id !== '__draft__')); }
function recordsForSubject(rows, subject) {
  return rows.filter((r) => r.materiaId === subject.id || subjectId(r.materia) === subject.id);
}
function guideForSubject(state, subject, rows) {
  const saved = state.guia[subject.id] || {};
  const concepts = rows.flatMap((r) => Array.isArray(r.conceptos) ? r.conceptos : []).slice(0, 40);
  const generated = concepts.map((c, i) => ({ id: subject.id + '-concepto-' + i, titulo: c.termino || 'Concepto clave', detalle: c.definicion || '', actividad: 'Explica este concepto con tus palabras.', pregunta: `¿Qué significa ${c.termino || 'este concepto'}?`, dificultad: 'media', estado: 'pendiente', prioridad: 'media' }));
  const stored = Array.isArray(saved.temas) ? saved.temas : [];
  const temas = stored.slice();
  generated.forEach((item) => {
    if (!temas.some((t) => t.id === item.id || String(t.titulo || '').toLowerCase() === String(item.titulo || '').toLowerCase())) temas.push(item);
  });
  temas.forEach((t) => Object.assign(t, { estado: t.estado || 'pendiente', dificultad: t.dificultad || 'media', prioridad: t.prioridad || 'media', actividad: t.actividad || 'Explica este tema con tus palabras.', pregunta: t.pregunta || `¿Qué recuerdas sobre ${t.titulo || 'este tema'}?` }));
  return {
    objetivo: saved.objetivo || `Comprender y repasar los contenidos de ${subject.nombre}.`,
    temas,
    notas: saved.notas || ''
  };
}
function progresoGuia(guide) {
  if (!guide.temas.length) return 0;
  const points = { pendiente: 0, 'en progreso': 0.5, repasado: 0.8, dominado: 1 };
  return Math.round(guide.temas.reduce((s, t) => s + (points[t.estado] || 0), 0) / guide.temas.length * 100);
}

async function ensureSubjectLinks() {
  const state = studyState();
  if (!db) return { state, rows: [], changed: false };
  const rows = await allStudyRecords();
  let changed = false;
  for (const r of rows) {
    const id = state.materias.some((s) => s.id === r.materiaId) ? r.materiaId : subjectId(r.materia);
    if (id && r.materiaId !== id) { r.materiaId = id; await dbPut(r); changed = true; }
  }
  return { state, rows, changed };
}

function subjectCard(subject, guide, count) {
  const pct = progresoGuia(guide);
  return `<button class="subject-card" style="--subject-color:${studyEsc(subject.color)}" data-accion="openSubject" data-args="${ClaseAcciones.serializaArgs([subject.id])}">
    <span class="subject-icon">${studyEsc(subject.emoji)}</span><span class="subject-body"><b>${studyEsc(subject.nombre)}</b><small>${count} clase(s) · ${pct}% guía</small></span><span class="subject-arrow">›</span></button>`;
}
async function renderPlan() {
  const host = document.querySelector('#plan-content'); if (!host) return;
  const { state, rows } = await ensureSubjectLinks();
  const today = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][new Date().getDay()];
  const todayClasses = state.horario.filter((h) => h.dia === today);
  const nextClasses = state.horario.filter((h) => h.dia !== today).sort((a, b) => dayOrder(a.dia) - dayOrder(b.dia)).slice(0, 3);
  const pendingTopics = state.materias.reduce((n, s) => n + guideForSubject(state, s, recordsForSubject(rows, s)).temas.filter((t) => t.estado !== 'dominado').length, 0);
  host.innerHTML = `<div class="plan-hero"><div><span class="eyebrow">DASHBOARD DE ESTUDIO</span><h2>Tu semana, ordenada</h2><p>Separa cada clase por materia y continúa desde donde quedaste.</p><div class="quick-actions"><button class="btn mini primary" data-accion="showView" data-args='["grabar"]'>🎙️ Grabar</button><button class="btn mini ghost" data-accion="showView" data-args='["escuchar"]'>🎧 Escuchar</button><button class="btn mini ghost" data-accion="showView" data-args='["exportar"]'>📦 Exportar</button></div></div><span class="plan-hero-icon">🧭</span></div>
    <div class="card today-card"><div class="section-line"><h3>📅 Hoy · ${studyEsc(today)}</h3><button class="btn mini ghost" data-accion="showView" data-args='["horario"]'>Ver horario</button></div>
      ${todayClasses.length ? todayClasses.map((h) => `<div class="today-row"><b>${studyEsc(h.materia)}</b><span>${studyEsc(h.profesor)} · ${h.bloques.length} bloque(s)</span></div>`).join('') : '<p class="muted">No hay clases cargadas para hoy.</p>'}</div>
    <div class="card dashboard-summary"><div><b>${pendingTopics}</b><span class="muted"> temas por repasar</span></div><div><b>${nextClasses.length}</b><span class="muted"> próximas clases</span></div></div>
    <div class="card upcoming-card"><div class="section-line"><h3>⏭️ Próximas clases</h3><button class="btn mini ghost" data-accion="showView" data-args='["horario"]'>Editar</button></div>${nextClasses.length ? nextClasses.map((h) => `<div class="today-row"><b>${studyEsc(h.dia)} · ${studyEsc(h.materia)}</b><span>${studyEsc(h.profesor)}</span></div>`).join('') : '<p class="muted">Completa tu horario para ver próximas clases.</p>'}</div>
    <div class="section-line plan-section-title"><h3>📚 Mis materias</h3><button class="btn mini ghost" data-accion="showView" data-args='["exportar"]'>Exportar</button></div>
    <div class="subject-grid">${state.materias.map((s) => subjectCard(s, guideForSubject(state, s, recordsForSubject(rows, s)), recordsForSubject(rows, s).length)).join('')}</div>
    <div class="card plan-tip"><b>💡 Consejo</b><p class="muted">Después de cada clase, asigna la materia antes de transcribir. Así la guía, el audio y el material de IA quedan juntos.</p></div>`;
}

function guideItemHtml(subjectIdValue, topic, index) {
  return `<div class="guide-item guide-item-rich"><div class="guide-topic-main"><div class="section-line"><b>${studyEsc(topic.titulo)}</b><button class="icon-btn mini" data-accion="removeGuideTopic" data-args="${ClaseAcciones.serializaArgs([subjectIdValue, index])}" title="Eliminar tema">🗑️</button></div><p class="muted">${studyEsc(topic.detalle || 'Sin detalle todavía')}</p><label class="guide-field-label">Actividad<input value="${studyEsc(topic.actividad || '')}" data-accion="updateGuideField" data-evento="change" data-valor="1" data-args="${ClaseAcciones.serializaArgs([subjectIdValue, index, 'actividad'])}" /></label><label class="guide-field-label">Pregunta de repaso<input value="${studyEsc(topic.pregunta || '')}" data-accion="updateGuideField" data-evento="change" data-valor="1" data-args="${ClaseAcciones.serializaArgs([subjectIdValue, index, 'pregunta'])}" /></label></div><div class="guide-topic-controls"><select data-accion="setGuideStatus" data-evento="change" data-valor="1" data-args="${ClaseAcciones.serializaArgs([subjectIdValue, index])}">${['pendiente', 'en progreso', 'repasado', 'dominado'].map((x) => `<option ${topic.estado === x ? 'selected' : ''}>${x}</option>`).join('')}</select><select data-accion="updateGuideField" data-evento="change" data-valor="1" data-args="${ClaseAcciones.serializaArgs([subjectIdValue, index, 'dificultad'])}">${['fácil', 'media', 'difícil'].map((x) => `<option ${topic.dificultad === x ? 'selected' : ''}>${x}</option>`).join('')}</select><select data-accion="updateGuideField" data-evento="change" data-valor="1" data-args="${ClaseAcciones.serializaArgs([subjectIdValue, index, 'prioridad'])}">${['baja', 'media', 'alta'].map((x) => `<option ${topic.prioridad === x ? 'selected' : ''}>${x}</option>`).join('')}</select><div class="guide-move"><button class="icon-btn mini" data-accion="moveGuideTopic" data-args="${ClaseAcciones.serializaArgs([subjectIdValue, index, -1])}" title="Subir">↑</button><button class="icon-btn mini" data-accion="moveGuideTopic" data-args="${ClaseAcciones.serializaArgs([subjectIdValue, index, 1])}" title="Bajar">↓</button></div></div></div>`;
}

async function openSubject(id) {
  const state = studyState(); const subject = subjectById(id); if (!subject) return;
  const { rows } = await ensureSubjectLinks(); const records = recordsForSubject(rows, subject); const guide = guideForSubject(state, subject, records);
  const host = document.querySelector('#subject-content'); if (!host) return;
  host.innerHTML = `<div class="detail-head"><button class="icon-btn" data-accion="showView" data-args='["plan"]'>←</button><div class="detail-title-wrap"><h2 class="detail-title">${studyEsc(subject.emoji)} ${studyEsc(subject.nombre)}</h2><p class="detail-meta">Profesor/a: ${studyEsc(subject.profesor)} · ${records.length} clase(s)</p></div></div>
    <div class="card subject-progress"><div class="section-line"><h3>🎯 Progreso de guía</h3><b>${progresoGuia(guide)}%</b></div><div class="progreso-bar"><div style="width:${progresoGuia(guide)}%"></div></div></div>
    <div class="card"><label class="field-label">Objetivo de aprendizaje</label><textarea id="guide-objective" rows="3" placeholder="Qué quieres dominar…">${studyEsc(guide.objetivo)}</textarea><label class="field-label">Notas y estrategia</label><textarea id="guide-notes" rows="3" placeholder="Cómo vas a estudiar…">${studyEsc(guide.notas)}</textarea><button class="btn primary full" data-accion="saveGuide" data-args="${ClaseAcciones.serializaArgs([id])}">💾 Guardar guía</button></div>
    <div class="section-line plan-section-title"><h3>🧩 Temas y conceptos</h3><button class="btn mini ghost" data-accion="addGuideTopic" data-args="${ClaseAcciones.serializaArgs([id])}">＋ Tema</button></div>
    <div class="guide-list">${guide.temas.length ? guide.temas.map((t, i) => guideItemHtml(id, t, i)).join('') : '<div class="card empty-guide"><p class="muted">Todavía no hay temas. Agrega el primero o genera estudio desde una clase.</p></div>'}</div>
    <div class="section-line plan-section-title"><h3>🎧 Clases de ${studyEsc(subject.nombre)}</h3><button class="btn mini ghost" data-accion="showView" data-args='["escuchar"]'>Escuchar</button></div>
    <div class="lista subject-records">${records.length ? records.map((r) => `<button class="class-link" data-accion="abrirClase" data-args="${ClaseAcciones.serializaArgs([r.id])}"><span>📚</span><span><b>${studyEsc(r.titulo)}</b><small>${fmtFecha(r.fecha)} · ${r.estado || 'grabada'}</small></span>›</button>`).join('') : '<p class="muted">Aún no hay clases asignadas.</p>'}</div>`;
  showView('materia');
}
async function saveGuide(id) {
  const state = studyState(); const subject = subjectById(id); if (!subject) return;
  const rows = await allStudyRecords(); const guide = guideForSubject(state, subject, recordsForSubject(rows, subject));
  state.guia[id] = Object.assign(guide, { objetivo: $('#guide-objective').value.trim() || `Comprender ${subject.nombre}.`, notas: ($('#guide-notes') && $('#guide-notes').value.trim()) || '' });
  studySave(state); toast('Guía guardada ✓', 'ok'); openSubject(id);
}
async function addGuideTopic(id) {
  const title = prompt('Nombre del tema:'); if (!title || !title.trim()) return;
  const state = studyState(); const subject = subjectById(id); const rows = await allStudyRecords(); const guide = guideForSubject(state, subject, recordsForSubject(rows, subject));
  guide.temas.push({ id: id + '-manual-' + Date.now(), titulo: title.trim().slice(0, 100), detalle: '', actividad: 'Crea un ejemplo propio.', pregunta: `¿Qué recuerdas sobre ${title.trim()}?`, dificultad: 'media', estado: 'pendiente', prioridad: 'media' });
  state.guia[id] = guide; studySave(state); openSubject(id);
}
async function setGuideStatus(id, index, status) {
  const state = studyState(); const subject = subjectById(id); const rows = await allStudyRecords(); const guide = guideForSubject(state, subject, recordsForSubject(rows, subject));
  if (!guide.temas[index]) return; guide.temas[index].estado = status; state.guia[id] = guide; studySave(state); openSubject(id);
}
async function updateGuideField(id, index, field, value) {
  const state = studyState(); const subject = subjectById(id); const rows = await allStudyRecords(); const guide = guideForSubject(state, subject, recordsForSubject(rows, subject));
  if (!guide.temas[index] || !['actividad', 'pregunta', 'dificultad', 'prioridad'].includes(field)) return;
  guide.temas[index][field] = String(value || '').slice(0, 240); state.guia[id] = guide; studySave(state);
}
async function removeGuideTopic(id, index) {
  const state = studyState(); const subject = subjectById(id); const rows = await allStudyRecords(); const guide = guideForSubject(state, subject, recordsForSubject(rows, subject));
  if (!guide.temas[index] || !confirm(`¿Eliminar el tema “${guide.temas[index].titulo}”?`)) return;
  guide.temas.splice(index, 1); state.guia[id] = guide; studySave(state); openSubject(id);
}
async function moveGuideTopic(id, index, direction) {
  const state = studyState(); const subject = subjectById(id); const rows = await allStudyRecords(); const guide = guideForSubject(state, subject, recordsForSubject(rows, subject)); const target = index + direction;
  if (target < 0 || target >= guide.temas.length) return; [guide.temas[index], guide.temas[target]] = [guide.temas[target], guide.temas[index]]; state.guia[id] = guide; studySave(state); openSubject(id);
}

function scheduleIncomplete(state) { return state.horario.filter((h) => !h.materia || !h.profesor || !h.bloques || h.bloques.some((b) => !b.hora)); }
function renderHorario() {
  const host = document.querySelector('#schedule-content'); if (!host) return;
  const state = studyState(); const incomplete = scheduleIncomplete(state).length;
  host.innerHTML = `<div class="plan-hero schedule-hero"><div><span class="eyebrow">${studyEsc(state.curso.nombre.toUpperCase())} · ${studyEsc(state.curso.establecimiento.toUpperCase())}</span><h2>Horario de clases</h2><p>Jornada ${studyEsc(state.curso.jornada)} · bloques editables según tu curso.</p></div><span class="plan-hero-icon">🗓️</span></div>${incomplete ? `<div class="card warning-card">⚠️ ${incomplete} bloque(s) tienen horas por confirmar. No se inventarán horarios al exportar.</div>` : '<div class="card ok-card">✓ Horario completo</div>'}${['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].map((day) => `<div class="card schedule-day"><div class="section-line"><h3>${day}</h3><span class="muted">${state.horario.filter((h) => h.dia === day).reduce((n, h) => n + (h.bloques || []).length, 0)} bloques</span></div>${state.horario.filter((h) => h.dia === day).map((h) => `<div class="schedule-row"><span class="schedule-dot" style="background:${studyEsc((subjectById(subjectId(h.materia)) || {}).color || '#818cf8')}"></span><div class="schedule-main"><label class="guide-field-label">Materia<input value="${studyEsc(h.materia)}" data-accion="saveScheduleField" data-evento="change" data-valor="1" data-args="${ClaseAcciones.serializaArgs([h.id, 'materia'])}" /></label><label class="guide-field-label">Profesor/a<input value="${studyEsc(h.profesor)}" data-accion="saveScheduleField" data-evento="change" data-valor="1" data-args="${ClaseAcciones.serializaArgs([h.id, 'profesor'])}" /></label><small>${(h.bloques || []).map((b, i) => `<label class="inline-time"><span>Bloque ${i + 1}</span><input value="${studyEsc(b.hora || 'Por confirmar')}" data-accion="saveScheduleTime" data-evento="change" data-valor="1" data-args="${ClaseAcciones.serializaArgs([h.id, i])}" aria-label="Hora ${studyEsc(h.materia)}" /></label>`).join(' ')}</small><label class="guide-field-label">Observaciones<textarea rows="2" data-accion="saveScheduleField" data-evento="change" data-valor="1" data-args="${ClaseAcciones.serializaArgs([h.id, 'observaciones'])}">${studyEsc(h.observaciones || '')}</textarea></label></div></div>`).join('')}</div>`).join('')}`;
}
function saveScheduleTime(id, idx, value) {
  const state = studyState(); const row = state.horario.find((h) => h.id === id); if (!row || !row.bloques[idx]) return;
  row.bloques[idx].hora = String(value || 'Por confirmar').slice(0, 40); studySave(state); toast('Hora guardada ✓', 'ok');
}
function saveScheduleField(id, field, value) { const state = studyState(); const row = state.horario.find((h) => h.id === id); if (!row || !['materia', 'profesor', 'observaciones'].includes(field)) return; row[field] = String(value || '').slice(0, 180); studySave(state); toast('Horario guardado ✓', 'ok'); }

async function renderEscuchar() {
  const host = document.querySelector('#listen-content'); if (!host) return;
  const { state, rows } = await ensureSubjectLinks();
  const withAudio = rows.filter((r) => Number(r.segmentosCount || 0) > 0 || (Array.isArray(r.segmentos) && r.segmentos.length));
  const totalMinutes = withAudio.reduce((n, r) => n + Number((r.escucha && r.escucha.minutos) || 0), 0);
  const scheduled = state.horario.map((h) => {
    const sid = subjectId(h.materia);
    const matching = withAudio.filter((r) => (r.materiaId || subjectId(r.materia)) === sid);
    return { h, sid, matching };
  });
  host.innerHTML = `<div class="plan-hero listen-hero"><div><span class="eyebrow">MODO ESCUCHAR · ${studyEsc(state.curso.nombre.toUpperCase())}</span><h2>Repasa desde tu horario</h2><p>Encuentra cada clase por día y continúa el audio desde donde quedaste.</p></div><span class="plan-hero-icon">🎧</span></div><div class="card listen-stats"><b>${Math.round(totalMinutes * 10) / 10} min</b><span class="muted">escuchados · ${withAudio.length} audio(s)</span><button class="btn mini ghost" data-accion="showView" data-args='["horario"]'>Ver horario</button></div><div class="chips-filtro listen-filters"><button class="chip-filtro on" data-accion="filterListen" data-args='[""]'>Todas</button>${state.materias.map((s) => `<button class="chip-filtro" data-accion="filterListen" data-args="${ClaseAcciones.serializaArgs([s.id])}">${studyEsc(s.emoji)} ${studyEsc(s.nombre)}</button>`).join('')}</div><div id="listen-list" class="listen-list">${listenRows(withAudio, '')}</div><div class="listen-schedule"><div class="section-line plan-section-title"><h3>🗓️ Clases según tu horario</h3><button class="btn mini ghost" data-accion="showView" data-args='["grabar"]'>＋ Grabar</button></div>${['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'].map((day) => `<div class="card listen-day"><div class="section-line"><h3>${day}</h3><span class="muted">${scheduled.filter((x) => x.h.dia === day).reduce((n, x) => n + x.h.bloques.length, 0)} bloques</span></div>${scheduled.filter((x) => x.h.dia === day).map(({ h, matching }) => `<div class="scheduled-listen-row"><div><b>${studyEsc(h.materia)}</b><small>${studyEsc(h.profesor)} · ${h.bloques.map((b) => studyEsc(b.hora)).join(' · ')}</small></div><div class="scheduled-actions">${matching.length ? matching.slice(0, 2).map((r) => `<button class="btn mini ghost" data-accion="abrirClase" data-args="${ClaseAcciones.serializaArgs([r.id])}">▶ ${studyEsc(r.titulo)}</button>`).join('') : `<button class="btn mini ghost" data-accion="prepararGrabacion" data-args="${ClaseAcciones.serializaArgs([h.materia])}">🎙️ Grabar</button>`}</div></div>`).join('')}</div>`).join('')}</div>`;
}
function prepararGrabacion(materia) { showView('grabar'); const select = document.querySelector('#rec-materia'); if (select) select.value = subjectId(materia) || ''; }

function listenRows(rows, filter) {
  const list = rows.filter((r) => !filter || (r.materiaId || subjectId(r.materia)) === filter);
  if (!list.length) return '<div class="card empty-guide"><p class="muted">No hay audios para este filtro. Graba o importa una clase y asígnale materia.</p></div>';
  return list.map((r) => { const s = subjectById(r.materiaId || subjectId(r.materia)); const special = s && (s.id === 'ingles' || s.id === 'lenguaje'); const listen = r.escucha || {}; return `<div class="class-link listen-row"><span class="listen-icon">🎧</span><span><b>${studyEsc(r.titulo)}</b><small>${studyEsc(s ? s.nombre : 'Sin materia')} · ${fmtDur(r.duracion)} · ${r.transcripcion ? 'con transcripción' : 'solo audio'} · ${Math.round(Number(listen.minutos || 0) * 10) / 10} min escuchados</small>${special ? `<small class="listen-mode">${s.id === 'ingles' ? 'Vocabulario · pronunciación · traducción' : 'Escucha · sigue la transcripción'}</small>` : ''}</span><button class="icon-btn mini" data-accion="abrirClase" data-args="${ClaseAcciones.serializaArgs([r.id])}" title="Reproducir">▶</button>${special ? `<button class="icon-btn mini" data-accion="editarEscucha" data-stop="1" data-args="${ClaseAcciones.serializaArgs([r.id])}" title="Editar práctica">✎</button>` : ''}</div>`; }).join('');
}
async function filterListen(filter) { const rows = await allStudyRecords(); const list = $('#listen-list'); if (list) list.innerHTML = listenRows(rows.filter((r) => Number(r.segmentosCount || 0) > 0 || (r.segmentos && r.segmentos.length)), filter); $$('.listen-filters .chip-filtro').forEach((b) => b.classList.toggle('on', (filter && b.textContent.toLowerCase().includes((subjectById(filter) || {}).nombre?.toLowerCase() || '')) || (!filter && b.textContent === 'Todas'))); }
async function editarEscucha(id) { const rec = await dbGet(id); if (!rec) return; const s = subjectById(rec.materiaId || subjectId(rec.materia)); const listen = Object.assign({ vocabulario: '', pronunciacion: '', traduccion: '', repeticiones: 0 }, rec.escucha || {}); if (!s || !['ingles', 'lenguaje'].includes(s.id)) return; listen.vocabulario = prompt('Vocabulario o palabras clave:', listen.vocabulario) ?? listen.vocabulario; listen.pronunciacion = prompt('Pronunciación / lectura en voz alta:', listen.pronunciacion) ?? listen.pronunciacion; listen.traduccion = prompt('Traducción o idea principal:', listen.traduccion) ?? listen.traduccion; listen.repeticiones = Number(prompt('Repeticiones realizadas:', String(listen.repeticiones || 0)) || listen.repeticiones || 0); rec.escucha = listen; await dbPut(rec); toast('Práctica de escucha guardada ✓', 'ok'); renderEscuchar(); }

function buildStudyPackage(rows, state) {
  const subjects = state.materias.map((s) => { const rs = recordsForSubject(rows, s); const guide = guideForSubject(state, s, rs); return { ...s, progreso: progresoGuia(guide), guia: guide, clases: rs.map((r) => r.id) }; });
  const classes = rows.map((r) => ({ id: r.id, titulo: r.titulo, fecha: r.fecha, duracion: r.duracion, estado: r.estado, materia: r.materia || '', materiaId: r.materiaId || subjectId(r.materia), idioma: r.idioma || '', transcripcion: r.transcripcion || '', resumen: r.resumen || '', puntos_clave: r.puntos_clave || [], conceptos: r.conceptos || [], notas_md: r.notas_md || '', quiz: r.quiz || [], flashcards: r.flashcards || [], preguntas_examen: r.preguntas_examen || [], errores_comunes: r.errores_comunes || [], marcas: r.marcas || [], escucha: r.escucha || { minutos: 0, ultimaPosicion: { segmento: 0, segundos: 0 } }, audio: { segmentos: Number(r.segmentosCount || 0) || (r.segmentos || []).length, incluido: false } }));
  const lines = ['# Plan de estudios · ClaseLab', '', `Generado: ${new Date().toLocaleString('es-CL')}`, `Curso: ${state.curso.nombre} · ${state.curso.establecimiento} · ${state.curso.anio} · Jornada ${state.curso.jornada}`, '', '## Cómo usar este paquete', '', 'Este paquete organiza el material por asignatura. Una IA puede usar `materias.json`, `clases.json` y `horario.json` para construir un plan semanal, imágenes educativas, infografías y presentaciones de hasta 12 diapositivas por materia.', '', '## Horario', ''];
  state.horario.slice().sort((a, b) => dayOrder(a.dia) - dayOrder(b.dia)).forEach((h) => lines.push(`- **${h.dia}** · ${h.materia} · ${h.profesor} · ${h.bloques.map((b) => b.hora).join(', ')}`));
  subjects.forEach((s) => { lines.push('', `## ${s.emoji} ${s.nombre}`, '', `- Profesor/a: ${s.profesor}`, `- Progreso estimado: ${s.progreso}%`, `- Objetivo: ${s.guia.objetivo}`, '', '### Temas'); (s.guia.temas || []).forEach((t) => lines.push(`- [${t.estado}] ${t.titulo}${t.detalle ? ` — ${t.detalle}` : ''}`)); });
  const aiReadme = ['# Instrucciones para otra IA · Paquete Clase IA', '', '> Usa este paquete como contexto verificable para construir un plan de estudios personalizado. Responde en español, salvo que se solicite otro idioma.', '', '## 1. Orden de lectura', '', '1. Lee `manifest.json` para confirmar los archivos disponibles y las restricciones del paquete.', '2. Lee `materias.json` para conocer las asignaturas, profesores, progreso, objetivos y temas.', '3. Lee `horario.json` para distribuir el estudio en la semana.', '4. Lee `clases.json` para usar transcripciones, resúmenes, conceptos, preguntas, quiz y flashcards asociados a cada materia.', '5. Usa `plan-estudios.md` como resumen humano; si existe una diferencia, prioriza los JSON estructurados.', '', '## 2. Cómo relacionar la información', '', '- Une una clase con una asignatura usando `clases[].materiaId` y `materias[].id`.', '- Usa `clases[].id` para relacionar las clases listadas dentro de `materias[].clases`.', '- No agrupes solo por el texto `materia`: `materiaId` es la referencia principal.', '- `estado` puede ser `grabada`, `transcrita`, `transcribiendo` o `estudio`.', '- En cada tema, `estado` indica `pendiente`, `en progreso`, `repasado` o `dominado`; `dificultad` y `prioridad` ayudan a ordenar el plan.', '', '## 3. Reglas de precisión', '', '- `Por confirmar` significa que el horario no era legible o aún no fue completado. No lo conviertas en una hora inventada.', '- Si falta una transcripción, resumen o concepto, indícalo como dato faltante; no lo rellenes como si fuera un hecho.', '- `audio.incluido` es `false` porque los audios permanecen en el dispositivo. Si `audio.segmentos` es mayor que cero, existe audio local asociado, pero no está dentro de este ZIP.', '- No esperes claves API, contraseñas, datos de cuenta ni archivos de audio en este paquete.', '- Distingue siempre entre contenido extraído de una clase y recomendaciones nuevas creadas por ti.', '', '## 4. Resultado esperado', '', 'Crea un plan semanal y mensual que respete el horario y priorice temas pendientes o difíciles. Para cada materia incluye objetivo, contenidos, actividades prácticas, tiempo estimado, repaso y una forma de comprobar el aprendizaje. Sugiere recursos visuales e imágenes educativas sin inventar datos históricos o científicos.', '', 'Para **Inglés**, añade vocabulario, pronunciación, traducción, ejercicios de repetición y comprensión auditiva cuando haya información disponible. Para **Lenguaje**, añade comprensión lectora/auditiva, ideas principales, vocabulario y preguntas de análisis.', '', 'Si se solicita una presentación, prepara como máximo 12 diapositivas por materia e incluye título, objetivo, explicación progresiva, ejemplos, actividad y cierre. Si se solicitan imágenes, describe primero el propósito, texto visible, estilo y relación con el tema.', '', '## 5. Formato de respuesta recomendado', '', 'Entrega: (1) diagnóstico breve, (2) prioridades por materia, (3) calendario semanal, (4) plan mensual, (5) actividades y evaluación, (6) propuestas de imágenes o presentación y (7) datos faltantes que el estudiante debe confirmar.', ''].join('\n');
  return { 'README-para-otra-IA.md': aiReadme, 'plan-estudios.md': lines.join('\n') + '\n', 'materias.json': JSON.stringify(subjects, null, 2), 'horario.json': JSON.stringify(state.horario, null, 2), 'clases.json': JSON.stringify(classes, null, 2), 'audios/README.md': '# Audios\n\nLos audios permanecen en el dispositivo para no crear un paquete pesado. `clases.json` indica cuántos segmentos existen por clase.\n', 'imagenes/README.md': '# Imágenes\n\nEsta carpeta queda preparada para imágenes educativas e infografías generadas por la otra IA.\n', 'manifest.json': JSON.stringify({ app: 'claselab', version: 3, generatedAt: new Date().toISOString(), files: ['README-para-otra-IA.md', 'plan-estudios.md', 'materias.json', 'horario.json', 'clases.json', 'audios/README.md', 'imagenes/README.md'], secretsIncluded: false, audioIncluded: false }, null, 2) };
}
function validateStudyPackage(files) { const required = ['README-para-otra-IA.md', 'plan-estudios.md', 'materias.json', 'horario.json', 'clases.json', 'manifest.json']; if (required.some((name) => typeof files[name] !== 'string' || !files[name].trim())) throw new Error('Faltan archivos esenciales del paquete'); JSON.parse(files['materias.json']); JSON.parse(files['horario.json']); JSON.parse(files['clases.json']); JSON.parse(files['manifest.json']); return true; }
function crc32(bytes) { let c = 0 ^ -1; for (let i = 0; i < bytes.length; i++) { c ^= bytes[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); } return (c ^ -1) >>> 0; }
function zipStore(files) { const enc = new TextEncoder(), chunks = [], central = []; let offset = 0; for (const [name, content] of Object.entries(files)) { const nb = enc.encode(name), data = enc.encode(content), crc = crc32(data); const local = new Uint8Array(30 + nb.length); const lv = new DataView(local.buffer); lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x800, true); lv.setUint16(8, 0, true); lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, nb.length, true); local.set(nb, 30); chunks.push(local, data); const cen = new Uint8Array(46 + nb.length); const cv = new DataView(cen.buffer); cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x800, true); cv.setUint16(10, 0, true); cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, nb.length, true); cv.setUint32(42, offset, true); cen.set(nb, 46); central.push(cen); offset += local.length + data.length; } const centralBytes = central.reduce((n, c) => n + c.length, 0); const end = new Uint8Array(22); const ev = new DataView(end.buffer); ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true); ev.setUint32(12, centralBytes, true); ev.setUint32(16, offset, true); return new Blob([...chunks, ...central, end], { type: 'application/zip' }); }
async function exportStudyPackage() { try { const { state, rows } = await ensureSubjectLinks(); const files = buildStudyPackage(rows, state); validateStudyPackage(files); const date = new Date().toISOString().slice(0, 10); const blob = zipStore(files); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `clase-ia-plan-estudios-${date}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Paquete listo para Google Drive ✓', 'ok'); renderExportPreview(files); } catch (e) { toast('No se pudo exportar: ' + e.message, 'error'); } }
async function exportFile(name) { const { state, rows } = await ensureSubjectLinks(); const files = buildStudyPackage(rows, state); if (files[name]) downloadFile(name, files[name], name.endsWith('.json') ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8'); }
function renderExportPreview(files) { const host = $('#export-preview'); if (!host) return; host.innerHTML = `<p class="ok-msg">✓ Contiene ${Object.keys(files).length} archivos, sin claves API ni audios pesados.</p><div class="export-files">${Object.keys(files).map((n) => `<button class="class-link" data-accion="exportFile" data-args="${ClaseAcciones.serializaArgs([n])}"><span>📄</span><span><b>${studyEsc(n)}</b><small>Descargar por separado</small></span>⬇️</button>`).join('')}</div>`; }
async function renderExportar() { const host = $('#export-preview'); if (!host) return; const { state, rows } = await ensureSubjectLinks(); renderExportPreview(buildStudyPackage(rows, state)); }

function wrapStudyNavigation() {
  const original = window.showView;
  if (typeof original !== 'function' || original._studyWrapped) return;
  const next = function (view) { original(view); if (view === 'plan') renderPlan(); if (view === 'horario') renderHorario(); if (view === 'escuchar') renderEscuchar(); if (view === 'exportar') renderExportar(); };
  next._studyWrapped = true; window.showView = next;
}
window.openSubject = openSubject; window.saveGuide = saveGuide; window.addGuideTopic = addGuideTopic; window.setGuideStatus = setGuideStatus; window.updateGuideField = updateGuideField; window.removeGuideTopic = removeGuideTopic; window.moveGuideTopic = moveGuideTopic; window.saveScheduleTime = saveScheduleTime; window.saveScheduleField = saveScheduleField; window.filterListen = filterListen; window.editarEscucha = editarEscucha; window.exportStudyPackage = exportStudyPackage; window.exportFile = exportFile; window.prepararGrabacion = prepararGrabacion;
window.getSubjectId = subjectId;
window.addEventListener('DOMContentLoaded', () => { wrapStudyNavigation(); setTimeout(() => { studyState(); renderPlan(); }, 0); });
setTimeout(wrapStudyNavigation, 0);
