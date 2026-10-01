const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const studyCorePath = path.resolve(__dirname, '..', 'study-core.js');
const study = require(studyCorePath);

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-09-25T12:00:00.000Z');

test('exports the browser global through the CommonJS guard', () => {
  const source = require('node:fs').readFileSync(studyCorePath, 'utf8');
  const vm = require('node:vm');
  const context = {};
  vm.runInNewContext(source, context, { filename: studyCorePath });
  assert.deepEqual(Object.keys(context.ClaseLabStudy).sort(), Object.keys(study).sort());
  assert.ok(/typeof module\s*!==\s*['"]undefined['"]/.test(source));
});

test('derives the five study modes with stable item ids and isolated state', () => {
  const record = {
    id: 'class-1',
    flashcards: [{ frente: 'Frente', reverso: 'Reverso', concepto: 'Memo' }],
    quiz: [
      { tipo: 'opciones', pregunta: 'Opción', opciones: ['A', 'B'], correcta: 1, explicacion: 'B', concepto: 'MC' },
      { tipo: 'vf', pregunta: 'Verdadero', opciones: ['Verdadero', 'Falso'], correcta: 1, explicacion: 'No', concepto: 'TF' }
    ],
    preguntas_examen: [{ pregunta: 'Explícalo', respuesta: 'porque sí', concepto: 'Short' }],
    completar_huecos: [{ frase: 'La Tierra orbita al ____.', respuesta: 'Sol', concepto: 'Cloze' }],
    studyState: {
      'class-1:quiz:0': { state: 'stable', difficulty: 3, dueAt: now - DAY, lastReviewedAt: now - 4 * DAY },
      'class-1:quiz:1': { state: 'weak', difficulty: 2, dueAt: now + DAY, reviewCount: 3 },
      'class-1:flashcard:0': { state: 'stable', difficulty: 4, dueAt: now + DAY, reviewCount: 3 }
    }
  };

  const items = study.deriveStudyItems(record, now);
  assert.deepEqual(items.map(item => item.mode), ['flashcard', 'multiple-choice', 'true-false', 'short-answer', 'cloze']);
  assert.deepEqual(items.map(item => item.id), [
    'class-1:flashcard:0',
    'class-1:quiz:0',
    'class-1:quiz:1',
    'class-1:short-answer:0',
    'class-1:cloze:0'
  ]);
  assert.equal(items[0].state.status, 'stable');
  assert.equal(items[1].state.status, 'stable');
  assert.equal(items[2].state.status, 'weak');
  assert.notStrictEqual(items[0].state, items[1].state);
  assert.equal(items[3].answer, 'porque sí');
  assert.equal(items[4].options, null);
});

test('derives a compatible migration record for legacy quiz cards and exam fields', () => {
  const legacy = { id: 'legacy-1', quiz: [{ pregunta: 'Q', opciones: ['Sí', 'No'], correcta: 0 }], flashcards: [{ frente: 'F', reverso: 'R' }] };
  const migrated = study.migrateStudyRecord(legacy, now);
  assert.equal(migrated.id, 'legacy-1');
  assert.equal(migrated.materialVersion, 1);
  assert.equal(migrated.studyState.classId, 'legacy-1');
  assert.equal(migrated.studyState['legacy-1:quiz:0'].status, 'new');
  assert.deepEqual(migrated.studySessions, []);
  assert.equal(migrated.studyMode, 'mixto');
  assert.equal(legacy.materialVersion, undefined, 'migration must not mutate the legacy input');
  assert.deepEqual(study.deriveStudyItems(migrated, now).map(item => item.mode), ['flashcard', 'multiple-choice']);
});

test('builds a bounded deterministic queue in overdue, weak, new and voluntary priority', () => {
  const states = {
    a: { status: 'stable', dueAt: now - 2 * DAY },
    b: { status: 'weak', dueAt: now + 10 * DAY },
    c: { status: 'new', dueAt: now + 20 * DAY },
    d: { status: 'learning', dueAt: now + 30 * DAY, voluntary: true }
  };
  const records = ['a', 'b', 'c', 'd'].map((id, index) => ({
    id,
    quiz: [{ pregunta: id, opciones: ['Sí', 'No'], correcta: 0 }],
    studyState: { [`${id}:quiz:0`]: states[id] },
    domininio: null,
    dominio: { quizMejor: index }
  }));
  const queue = study.buildStudyQueue(records, { now, mode: 'multiple-choice', limit: 4 });
  assert.deepEqual(queue.map(item => item.id), ['a:quiz:0', 'b:quiz:0', 'c:quiz:0', 'd:quiz:0']);
  assert.deepEqual(study.buildStudyQueue(records, { now, mode: 'multiple-choice', limit: 2 }).map(item => item.id), ['a:quiz:0', 'b:quiz:0']);
  assert.deepEqual(study.buildStudyQueue(records, { now, mode: 'short-answer', limit: 10 }), []);
});

test('grades objective modes and returns useful feedback', () => {
  const base = { id: 'mc', mode: 'multiple-choice', prompt: '¿Cuál?', answer: 1, options: ['A', 'B'], explanation: 'Porque B' };
  assert.deepEqual(study.gradeAnswer(base, { answer: 1 }), {
    correct: true,
    score: 1,
    needsSelfAssessment: false,
    feedback: 'Porque B'
  });
  assert.deepEqual(study.gradeAnswer(base, { answer: 0 }), {
    correct: false,
    score: 0,
    needsSelfAssessment: false,
    feedback: 'Porque B'
  });
  assert.equal(study.gradeAnswer({ ...base, mode: 'true-false', options: ['V', 'F'], answer: 0 }, { answer: 1 }).correct, false);
  assert.equal(study.gradeAnswer({ ...base, mode: 'flashcard' }, { reveal: true }).correct, null);
  assert.deepEqual(study.gradeAnswer({ ...base, mode: 'cloze', answer: 'Sol' }, { answer: 'sol' }).feedback, 'Respuesta correcta: Sol');
  assert.equal(study.gradeAnswer({ ...base, mode: 'cloze', answer: 'Sol' }, { answer: 'luna' }).correct, false);
});

test('short answer uses deterministic lexical grading and explicit self-assessment when uncertain', () => {
  const item = { id: 'short', mode: 'short-answer', prompt: '¿Qué es?', answer: 'memoria de trabajo' };
  assert.deepEqual(study.gradeAnswer(item, { answer: 'La memoria de trabajo.' }), {
    correct: true,
    score: 1,
    needsSelfAssessment: false,
    feedback: 'Respuesta correcta: memoria de trabajo'
  });
  const uncertain = study.gradeAnswer(item, { answer: 'Un concepto Monitor' });
  assert.equal(uncertain.correct, null);
  assert.equal(uncertain.needsSelfAssessment, true);
  assert.equal(study.gradeAnswer(item, { answer: 'explicar manualmente' }).correct, false);
  assert.deepEqual(study.gradeAnswer(item, { selfAssessment: true }), {
    correct: true,
    score: 1,
    needsSelfAssessment: false,
    feedback: 'Respuesta correcta: memoria de trabajo'
  });
});

test('records isolated SRS state with increasing intervals and a 60-day cap', () => {
  const item = { id: 'a', state: { status: 'new', difficulty: 3, dueAt: now, reviewCount: 0, lapseCount: 0, lastReviewedAt: null } };
  const first = study.recordReview(item, { correct: true, score: 1, needsSelfAssessment: false }, now);
  assert.equal(first.status, 'learning');
  assert.equal(first.reviewCount, 1);
  assert.equal(first.dueAt, now + DAY);
  assert.equal(first.lastReviewedAt, now);
  const second = study.recordReview({ ...item, state: first }, { correct: true, score: 1, needsSelfAssessment: false }, now + DAY);
  assert.equal(second.status, 'stable');
  assert.equal(second.dueAt, now + DAY + 3 * DAY);
  const third = study.recordReview({ ...item, state: second }, { correct: true, score: 1, needsSelfAssessment: false }, now + 4 * DAY);
  assert.equal(third.status, 'stable');
  assert.equal(third.dueAt, now + 4 * DAY + 6 * DAY);
  const capped = study.recordReview({ ...item, state: { ...third, reviewCount: 20, difficulty: 1, ease: 0.5 } }, { correct: true, score: 1, needsSelfAssessment: false }, now + 100 * DAY);
  assert.equal(capped.dueAt, now + 160 * DAY);
  assert.notStrictEqual(item.state, first);
  assert.notStrictEqual(first, second);
});

test('lapse resets the schedule and tracks the lapse per activity', () => {
  const item = {
    id: 'b',
    state: { status: 'stable', difficulty: 4, ease: 2.5, dueAt: now, reviewCount: 5, lapseCount: 2, lastReviewedAt: now - DAY }
  };
  const reviewed = study.recordReview(item, { correct: false, score: 0, needsSelfAssessment: false }, now);
  assert.equal(reviewed.status, 'weak');
  assert.equal(reviewed.lapseCount, 3);
  assert.equal(reviewed.reviewCount, 6);
  assert.equal(reviewed.difficulty, 2);
  assert.equal(reviewed.dueAt, now + DAY);
  assert.equal(reviewed.lastReviewedAt, now);
  assert.equal(item.state.lapseCount, 2);
});

test('versions material and invalidates incompatible state only when its fingerprint changes', () => {
  const material = { resumen: 'A', puntos_clave: ['B'], quiz: [{ pregunta: 'Q', opciones: ['Sí', 'No'], correcta: 0 }] };
  const record = { id: 'r1', studyState: { 'r1:quiz:0': { status: 'stable' } } };
  const initial = study.applyMaterialUpdate(record, material, now);
  assert.equal(initial.materialVersion, 1);
  assert.equal(initial.materialFingerprint, study.materialFingerprint(material));
  assert.deepEqual(initial.studyState, {});
  initial.studyState['r1:quiz:0'] = { status: 'stable' };
  const unchanged = study.applyMaterialUpdate(initial, { ...material, extra: 'ignored' }, now);
  assert.equal(unchanged.materialVersion, 1);
  assert.equal(unchanged.studyState['r1:quiz:0'].status, 'stable');
  const changed = study.applyMaterialUpdate(initial, { ...material, resumen: 'B' }, now);
  assert.equal(changed.materialVersion, 2);
  assert.equal(changed.materialFingerprint, study.materialFingerprint({ ...material, resumen: 'B' }));
  assert.deepEqual(changed.studyState, {});
});

test('creates deterministic stable material fingerprints and sanitizes persistent record ids', () => {
  const material = { resumen: 'A', puntos_clave: ['B'], quiz: [{ pregunta: 'Q', opciones: ['Sí', 'No'], correcta: 0 }] };
  assert.equal(study.materialFingerprint({ quiz: material.quiz, puntos_clave: material.puntos_clave, resumen: material.resumen }), study.materialFingerprint(material));
  assert.notEqual(study.materialFingerprint(material), study.materialFingerprint({ ...material, resumen: 'B' }));
  assert.match(study.materialFingerprint({ resumen: 'A' }), /^[a-f0-9]{16}$/);
  assert.equal(study.sanitizeRecordId('class_123-ABC.xyz'), 'class_123-ABC.xyz');
  for (const value of ['', ' ', 'abc def', '../escape', 'a/b', 'a\\b', '<img>', 'a?b', 'a#b', '__draft__', '__proto__', 'constructor', 'prototype', '.', '..', 0, null, undefined, {}]) {
    assert.equal(study.sanitizeRecordId(value), null, `unsafe id: ${String(value)}`);
  }
});
