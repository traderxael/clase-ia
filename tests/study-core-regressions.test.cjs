'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const study = require(path.join(ROOT, 'study-core.js'));

function claseQuiz(quiz, extra = {}) {
  return {
    id: 'c-opciones',
    flashcards: [],
    preguntas_examen: [],
    completar_huecos: [],
    respuestas_cortas: [],
    quiz,
    ...extra
  };
}

// ─────────────────────────────────────────────────────────────
// Regresion 1: una opcion vacia antes de la correcta no debe
// desplazar el indice de la respuesta.
// ─────────────────────────────────────────────────────────────
test('una opcion vacia antes de la correcta no desplaza el indice', () => {
  const rec = claseQuiz([
    { pregunta: 'P1', opciones: ['', 'A', 'B', 'C'], correcta: 2, explicacion: 'e' }
  ]);
  const items = study.deriveStudyItems(rec, Date.now());

  assert.equal(items.length, 1, 'la pregunta no debe desaparecer');
  const item = items[0];
  assert.deepEqual(item.options, ['A', 'B', 'C'], 'se filtered la opcion vacia');
  // En el array original la correcta es "B" (indice 2); tras filtrar pasa a indice 1.
  assert.equal(item.answer, 1, 'la respuesta correcta debe seguir siendo "B"');
  assert.equal(item.options[item.answer], 'B', 'y apuntar a la opcion correcta');
});

test('la opcion vacia no descarta la pregunta cuando es la correcta', () => {
  const rec = claseQuiz([
    { pregunta: 'P1', opciones: ['A', 'B', ''], correcta: 1, explicacion: 'e' }
  ]);
  const items = study.deriveStudyItems(rec, Date.now());
  assert.equal(items.length, 1, 'la pregunta debe sobrevivir aunque haya una vacia al final');
  assert.equal(items[0].answer, 1);
  assert.equal(items[0].options[items[0].answer], 'B');
});

test('una pregunta cuya correcta es la opcion vacia se descarta, no se muestra mal', () => {
  const rec = claseQuiz([
    { pregunta: 'P1', opciones: ['A', 'B', ''], correcta: 2, explicacion: 'e' },
    { pregunta: 'P2', opciones: ['Verdadero', 'Falso'], correcta: 1, explicacion: 'e' }
  ]);
  const items = study.deriveStudyItems(rec, Date.now());
  // P1 no debe aparecer (su correcta era una opcion que no existe tras filtrar).
  assert.equal(items.length, 1, 'solo debe sobrevivir la pregunta con respuesta valida');
  assert.equal(items[0].prompt, 'P2');
});

// ─────────────────────────────────────────────────────────────
// Regresion 2: el placeholder de "sin respuesta" no puede ser
// la respuesta verdadera de una actividad.
// ─────────────────────────────────────────────────────────────
test('el placeholder de examen no se usa como respuesta evaluable', () => {
  const rec = {
    id: 'c-placeholder',
    flashcards: [], quiz: [], completar_huecos: [], respuestas_cortas: [],
    preguntas_examen: [{ pregunta: 'Defina X', respuesta: 'Sin respuesta modelo incluida' }]
  };
  const items = study.deriveStudyItems(rec, Date.now());
  const item = items[0];

  // La actividad debe pedir autoevaluacion, no comparar contra el placeholder.
  const grade = study.gradeAnswer(item, { selfAssessment: 'correct' });
  assert.equal(
    grade.needsSelfAssessment,
    true,
    'una respuesta ausente debe degradar a autoevaluacion, no marcarse correcta'
  );
});

// ─────────────────────────────────────────────────────────────
// Regresion 3: la escalera de prioridad debe distinguir
// "nueva" de "debil" aunque ambas hayan vencido.
// ─────────────────────────────────────────────────────────────
test('una actividad nueva no se adelanta a una debil vencida', () => {
  const ahora = Date.now();
  // La cola se deriva del MATERIAL de la clase y usa su studyState por posicion.
  const rec = {
    id: 'clase-prioridad',
    flashcards: [
      { frente: 'Nueva', reverso: 'n', explicacion: '' },
      { frente: 'Debil', reverso: 'd', explicacion: '' }
    ],
    quiz: [], preguntas_examen: [], completar_huecos: [], respuestas_cortas: [],
    studyState: {
      'clase-prioridad:flashcard:0': { status: 'new', dueAt: ahora, difficulty: 3, ease: 2.5, reviewCount: 0, lapseCount: 0, lastReviewedAt: null, voluntary: false },
      'clase-prioridad:flashcard:1': { status: 'weak', dueAt: ahora, difficulty: 1, ease: 2.3, reviewCount: 2, lapseCount: 1, lastReviewedAt: 0, voluntary: false }
    }
  };

  const cola = study.buildStudyQueue([rec], { now: ahora });
  const orden = cola.map((i) => i.state.status);
  const posDebil = orden.indexOf('weak');
  const posNueva = orden.indexOf('new');

  assert.notEqual(posDebil, -1, `la actividad debil debe estar en la cola (cola: ${JSON.stringify(orden)})`);
  assert.notEqual(posNueva, -1, `la actividad nueva debe estar en la cola (cola: ${JSON.stringify(orden)})`);
  assert.ok(
    posDebil < posNueva,
    `la debil vencida debe ir antes que la nueva (debil=${posDebil}, nueva=${posNueva})`
  );
});

// ─────────────────────────────────────────────────────────────
// Regresion 4: "hard" es recuerdo dificil, no un olvido.
// ─────────────────────────────────────────────────────────────
test('selfAssessment hard no se cuenta como lapse', () => {
  const item = {
    id: 'x', mode: 'short-answer', prompt: 'p', answer: 'a', options: null, concept: '', explanation: '',
    state: { status: 'new', dueAt: 0, difficulty: 3, ease: 2.5, reviewCount: 1, lapseCount: 0, lastReviewedAt: 0, voluntary: false }
  };
  const grade = study.gradeAnswer(item, { selfAssessment: 'hard' });
  assert.equal(
    grade.correct,
    true,
    'recordar con dificultad sigue siendo un acierto'
  );

  // recordReview recibe el resultado de gradeAnswer, no una palabra.
  const siguiente = study.recordReview(item, grade, Date.now());
  assert.equal(siguiente.lapseCount, 0, 'no debe contar como lapse');
  assert.notEqual(siguiente.status, 'weak', 'no debe marcar la actividad como debil');
});