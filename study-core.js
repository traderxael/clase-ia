/* Deterministic, dependency-free Study Workbench core. */
(function attachStudyCore(root) {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;
  const MAX_INTERVAL_MS = 60 * DAY_MS;
  const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
  const RESERVED_IDS = new Set(['constructor', 'prototype', '__proto__', '__draft__']);
  const VALID_STATUS = new Set(['new', 'learning', 'weak', 'stable']);
  const MATERIAL_FIELDS = [
    'resumen',
    'puntos_clave',
    'conceptos',
    'notas_md',
    'quiz',
    'flashcards',
    'preguntas_examen',
    'completar_huecos',
    'respuestas_cortas'
  ];
  const MODE_ALIASES = {
    flashcards: 'flashcard',
    flashcard: 'flashcard',
    'multiple-choice': 'multiple-choice',
    multiple_choice: 'multiple-choice',
    multiplechoice: 'multiple-choice',
    opciones: 'multiple-choice',
    'opcion-multiple': 'multiple-choice',
    'opción-múltiple': 'multiple-choice',
    'true-false': 'true-false',
    true_false: 'true-false',
    truefalse: 'true-false',
    verdaderofalso: 'true-false',
    vf: 'true-false',
    'short-answer': 'short-answer',
    short_answer: 'short-answer',
    shortanswer: 'short-answer',
    'respuesta-corta': 'short-answer',
    'respuestas-cortas': 'short-answer',
    cloze: 'cloze',
    'fill-blank': 'cloze',
    'fill_blank': 'cloze',
    'completar-huecos': 'cloze',
    'completar_huecos': 'cloze'
  };

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function text(value) {
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    return '';
  }

  function array(value) {
    return Array.isArray(value) ? value : [];
  }

  function clone(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(clone);
    const output = {};
    Object.keys(value).forEach(function copyKey(key) {
      output[key] = clone(value[key]);
    });
    return output;
  }

  function timestamp(value) {
    if (value instanceof Date) {
      const result = value.getTime();
      return Number.isFinite(result) ? result : null;
    }
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string' && value.trim()) {
      const result = Date.parse(value);
      return Number.isFinite(result) ? result : null;
    }
    return null;
  }

  function isoTime(value) {
    const result = timestamp(value);
    return result === null ? null : new Date(result).toISOString();
  }

  function isMissingAnswer(value) {
    const normalized = normalizedText(value);
    if (!normalized) return true;
    return [
      'sin respuesta modelo incluida',
      'sin respuesta',
      'respuesta no incluida',
      'no incluida',
      'n/a',
      'sin respuesta del modelo'
    ].includes(normalized);
  }

  function firstText() {
    for (let index = 0; index < arguments.length; index += 1) {
      const result = text(arguments[index]);
      if (result) return result;
    }
    return '';
  }

  function clamp(value, min, max) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
  }

  function canonicalize(value) {
    if (value === undefined) return 'null';
    if (value === null || typeof value === 'boolean') return JSON.stringify(value);
    if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
    if (typeof value === 'string') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
    const keys = Object.keys(value).filter(function includeKey(key) {
      return value[key] !== undefined;
    }).sort();
    return '{' + keys.map(function mapKey(key) {
      return JSON.stringify(key) + ':' + canonicalize(value[key]);
    }).join(',') + '}';
  }

  function hash32(value, seed) {
    let hash = seed >>> 0;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  function materialFingerprint(material) {
    const selected = {};
    const source = isObject(material) ? material : {};
    MATERIAL_FIELDS.forEach(function select(field) {
      if (hasOwn(source, field) && source[field] !== undefined) {
        selected[field] = source[field];
      }
    });
    const canonical = canonicalize(selected);
    const first = hash32(canonical, 0x811c9dc5);
    const second = hash32(canonical + '|claselab-study-v1', 0x9e3779b9);
    return first.toString(16).padStart(8, '0') + second.toString(16).padStart(8, '0');
  }

  function sanitizeRecordId(value) {
    if (typeof value !== 'string') return null;
    if (!SAFE_ID.test(value) || RESERVED_IDS.has(value.toLowerCase())) return null;
    if (value === '.' || value === '..') return null;
    return value;
  }

  function normalizeNumber(value, fallback, min, max) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return clamp(value, min, max);
  }

  function defaultState(now) {
    return {
      status: 'new',
      dueAt: now,
      difficulty: 3,
      ease: 2.5,
      reviewCount: 0,
      lapseCount: 0,
      lastReviewedAt: null,
      voluntary: false
    };
  }

  function normalizeState(value, now) {
    const state = defaultState(now);
    if (!isObject(value)) return state;
    const status = value.status || value.state;
    if (VALID_STATUS.has(status)) state.status = status;
    const dueAt = timestamp(value.dueAt);
    if (dueAt !== null) state.dueAt = dueAt;
    const lastReviewedAt = timestamp(value.lastReviewedAt);
    if (lastReviewedAt !== null) state.lastReviewedAt = lastReviewedAt;
    state.difficulty = normalizeNumber(value.difficulty, state.difficulty, 1, 5);
    state.ease = normalizeNumber(value.ease, state.ease, 1.3, 3);
    state.reviewCount = Math.floor(normalizeNumber(value.reviewCount, 0, 0, 1000000));
    state.lapseCount = Math.floor(normalizeNumber(value.lapseCount, 0, 0, 1000000));
    state.voluntary = value.voluntary === true;
    return state;
  }

  function normalizeMode(value) {
    if (value === undefined || value === null || value === '' || value === 'mixto' || value === 'mixed' || value === 'all') {
      return 'mixto';
    }
    return MODE_ALIASES[String(value).toLowerCase()] || null;
  }

  function normalizeLimit(value) {
    if (value === undefined || value === null) return 20;
    const result = Number(value);
    if (!Number.isFinite(result) || result <= 0) return 0;
    return Math.min(200, Math.floor(result));
  }

  function normalizeIndex(value, length) {
    if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
    if (typeof value === 'boolean') return value ? 0 : 1;
    return -1;
  }

  function normalizedText(value) {
    return text(value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[¿?¡!.,;:'"()[\]{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function normalizedAnswer(value) {
    return normalizedText(value).replace(/[^a-z0-9áéíóúüñ\s-]/gi, '').replace(/-/g, ' ');
  }

  function tokens(value) {
    const normalized = normalizedAnswer(value);
    return normalized ? normalized.split(/\s+/).filter(Boolean) : [];
  }

  function looksTrueFalse(options) {
    const labels = options.map(function normalizeLabel(option) {
      return normalizedAnswer(option);
    });
    const key = labels.slice().sort().join('|');
    return key === 'falso|verdadero' || key === 'f|v' || key === 'falso|v';
  }

  function quizMode(question, options) {
    const explicit = normalizeMode(question.mode || question.tipo || question.type);
    if (explicit === 'true-false' || explicit === 'multiple-choice') return explicit;
    const type = normalizedText(firstText(question.tipo, question.type, question.mode));
    if (type === 'vf' || type === 'verdadero falso' || type === 'falso verdadero') return 'true-false';
    if (options.length === 2 && looksTrueFalse(options)) return 'true-false';
    return 'multiple-choice';
  }

  function answerIndex(question, options) {
    const raw = hasOwn(question, 'correcta') ? question.correcta : question.correctIndex;
    const direct = normalizeIndex(raw, options.length);
    if (direct >= 0 && direct < options.length) return direct;
    const answerText = normalizedText(firstText(question.respuesta, question.answer));
    if (answerText) {
      return options.findIndex(function compare(option) {
        return normalizedText(option) === answerText;
      });
    }
    return -1;
  }

  function materialSource(record) {
    const nested = isObject(record.material) ? record.material : {};
    const source = {};
    MATERIAL_FIELDS.forEach(function select(field) {
      if (hasOwn(nested, field) && nested[field] !== undefined) source[field] = nested[field];
      if (hasOwn(record, field) && record[field] !== undefined) source[field] = record[field];
    });
    return source;
  }

  function idForState(recordId, kind, index) {
    return recordId + ':' + kind + ':' + index;
  }

  function makeItem(recordId, mode, source, index, states, keyCandidates, defaultKind) {
    const id = keyCandidates.find(function existingState(candidate) {
      return isObject(states) && hasOwn(states, candidate);
    }) || idForState(recordId, defaultKind || mode, index);
    const state = normalizeState(states[id], source.now);
    return {
      id: id,
      recordId: recordId,
      mode: mode,
      prompt: source.prompt,
      answer: clone(source.answer),
      concept: source.concept || '',
      explanation: source.explanation || '',
      options: Array.isArray(source.options) ? source.options.map(clone) : null,
      state: state
    };
  }

  function deriveStudyItems(record, now) {
    if (!isObject(record)) return [];
    const recordId = sanitizeRecordId(record.id);
    if (!recordId) return [];
    const currentTime = timestamp(now) || 0;
    const material = materialSource(record);
    const states = isObject(record.studyState) ? record.studyState : {};
    const items = [];
    let index = 0;

    array(material.flashcards).forEach(function addFlashcard(card, position) {
      if (!isObject(card)) return;
      const prompt = firstText(card.frente, card.prompt, card.pregunta, card.question);
      const answer = firstText(card.reverso, card.answer, card.respuesta, card.back);
      if (!prompt || !answer) return;
      items.push(makeItem(recordId, 'flashcard', {
        now: currentTime,
        prompt: prompt,
        answer: answer,
        concept: firstText(card.concepto, card.concept, card.tema),
        explanation: firstText(card.explicacion, card.explanation)
      }, position, states, [idForState(recordId, 'flashcard', position)], 'flashcard'));
      index += 1;
    });

    array(material.quiz).forEach(function addQuiz(question, position) {
      if (!isObject(question)) return;
      const prompt = firstText(question.pregunta, question.prompt, question.question);
      // Resolver el indice de la correcta sobre el array ORIGINAL y luego
      // mapearlo al array filtrado; si no, una opcion vacia anterior la desplaza.
      const rawOptions = array(question.opciones || question.options);
      const keepRawIndexes = [];
      const correctIndex = answerIndex(question, rawOptions);
      const options = rawOptions.filter(function validOption(option, rawIndex) {
        if (option === null || option === undefined || text(option) === '') return false;
        keepRawIndexes.push(rawIndex);
        return true;
      });
      if (!prompt || options.length < 2) return;
      const mode = quizMode(question, options);
      // Traducir el indice original al indice ya filtrado.
      const answer = keepRawIndexes.indexOf(correctIndex);
      if (answer < 0) return;
      items.push(makeItem(recordId, mode, {
        now: currentTime,
        prompt: prompt,
        answer: answer,
        concept: firstText(question.concepto, question.concept, question.tema),
        explanation: firstText(question.explicacion, question.explanation),
        options: options
      }, position, states, [
        idForState(recordId, 'quiz', position),
        idForState(recordId, mode, position)
      ], 'quiz'));
      index += 1;
    });

    const examQuestions = array(material.preguntas_examen);
    const shortAnswers = array(material.respuestas_cortas);
    examQuestions.concat(shortAnswers).forEach(function addShortAnswer(question, position) {
      if (isObject(question)) {
        const prompt = firstText(question.pregunta, question.prompt, question.question, question.termino);
        let answer = firstText(question.respuesta, question.answer, question.definicion, question.definition);
        if (!prompt) return;
        // El contrato inyecta este texto cuando el modelo no dio respuesta:
        // no es una respuesta real, hay que degradarla a autoevaluacion.
        const respuestaAusente = !answer || isMissingAnswer(answer);
        if (respuestaAusente) answer = '';
        items.push(makeItem(recordId, 'short-answer', {
          now: currentTime,
          prompt: prompt,
          answer: answer,
          answerMissing: respuestaAusente,
          concept: firstText(question.concepto, question.concept, question.tema),
          explanation: firstText(question.explicacion, question.explanation)
        }, position, states, [idForState(recordId, 'short-answer', position)], 'short-answer'));
      } else {
        const prompt = text(question);
        if (!prompt) return;
        items.push(makeItem(recordId, 'short-answer', {
          now: currentTime,
          prompt: prompt,
          answer: '',
          concept: '',
          explanation: ''
        }, position, states, [idForState(recordId, 'short-answer', position)], 'short-answer'));
      }
      index += 1;
    });

    array(material.completar_huecos).forEach(function addCloze(question, position) {
      if (!isObject(question)) return;
      const prompt = firstText(question.frase, question.texto, question.enunciado, question.prompt, question.pregunta);
      let answer = firstText(question.respuesta, question.answer, question.valor, question.relleno);
      if (!answer && Array.isArray(question.respuestas) && question.respuestas.length) {
        answer = text(question.respuestas[0]);
      }
      if (!prompt || !answer) return;
      items.push(makeItem(recordId, 'cloze', {
        now: currentTime,
        prompt: prompt,
        answer: answer,
        concept: firstText(question.concepto, question.concept, question.tema),
        explanation: firstText(question.explicacion, question.explanation)
      }, position, states, [idForState(recordId, 'cloze', position)], 'cloze'));
      index += 1;
    });

    return items;
  }

  function queuePriority(state, now) {
      // Orden de prioridad pedagogica:
      //  0 = vencida aunque sea debil -> es lo que mas urge
      //  1 = debil pendiente
      //  2 = nueva pendiente
      //  3 = repaso voluntario
      //  4 = aun no vence
      const vencido = state.dueAt !== null && state.dueAt <= now;
      if (vencido && state.status === 'weak') return 0;
      if (vencido && state.status !== 'new') return 1;
      if (state.status === 'weak') return 1;
      if (state.status === 'new') return 2;
      if (state.voluntary) return 3;
      return 4;
    }

  function buildStudyQueue(records, options) {
    const limit = normalizeLimit(isObject(options) ? options.limit : null);
    if (limit === 0 || !Array.isArray(records)) return [];
    const opts = isObject(options) ? options : {};
    const now = timestamp(opts.now) || 0;
    const mode = normalizeMode(opts.mode);
    if (mode === null) return [];
    const decorated = [];

    records.forEach(function addRecord(record, recordIndex) {
      deriveStudyItems(record, now).forEach(function addItem(item, itemIndex) {
        if (mode !== 'mixto' && item.mode !== mode) return;
        const priority = queuePriority(item.state, now);
        if (priority === null) return;
        decorated.push({ item: item, priority: priority, recordIndex: recordIndex, itemIndex: itemIndex });
      });
    });

    decorated.sort(function compare(left, right) {
      if (left.priority !== right.priority) return left.priority - right.priority;
      const leftDue = left.item.state.dueAt === null ? Number.MAX_SAFE_INTEGER : left.item.state.dueAt;
      const rightDue = right.item.state.dueAt === null ? Number.MAX_SAFE_INTEGER : right.item.state.dueAt;
      if (leftDue !== rightDue) return leftDue - rightDue;
      if (left.item.state.difficulty !== right.item.state.difficulty) {
        return right.item.state.difficulty - left.item.state.difficulty;
      }
      if (left.recordIndex !== right.recordIndex) return left.recordIndex - right.recordIndex;
      return left.itemIndex - right.itemIndex;
    });

    return decorated.slice(0, limit).map(function unwrap(entry) {
      return entry.item;
    });
  }

  function responseValue(response) {
    if (isObject(response)) {
      if (hasOwn(response, 'answer')) return response.answer;
      if (hasOwn(response, 'value')) return response.value;
      if (hasOwn(response, 'response')) return response.response;
      return null;
    }
    return response;
  }

  function selfAssessment(response) {
    if (!isObject(response) || !hasOwn(response, 'selfAssessment')) return null;
    const value = response.selfAssessment;
    if (value === true || value === 1) return true;
    if (value === false || value === 0) return false;
    const normalized = normalizedText(value);
    // 'hard' es "recordado con dificultad": sigue siendo un acierto.
    // Solo cuenta como fallo lo que el usuario no recuerda.
    if (['good', 'easy', 'correct', 'correcto', 'bien', 'facil', 'hard'].includes(normalized)) return true;
    if (['again', 'incorrect', 'incorrecto', 'mal', 'olvidado'].includes(normalized)) return false;
    return null;
  }

  function gradeResult(correct, score, needsSelfAssessment, feedback) {
    return {
      correct: correct,
      score: score,
      needsSelfAssessment: needsSelfAssessment,
      feedback: feedback
    };
  }

  function gradeAnswer(item, response) {
    if (!isObject(item)) return gradeResult(false, 0, false, 'Actividad inválida.');
    const mode = normalizeMode(item.mode);
    const answer = item.answer;
    const explanation = firstText(item.explanation, item.feedback);
    // Si el material no trae respuesta real, no se puede comparar nada:
    // hay que pedirle al usuario que se autoevalue.
    if (item.answerMissing === true || isMissingAnswer(answer)) {
      return gradeResult(null, 0, true, explanation || 'No hay respuesta de referencia: evalúate explícitamente.');
    }
    const assessed = selfAssessment(response);
    if (assessed !== null) {
      const assessedFeedback = explanation || 'Respuesta correcta: ' + text(answer);
      return gradeResult(assessed, assessed ? 1 : 0, false, assessedFeedback);
    }

    if (mode === 'flashcard') {
      if (isObject(response) && response.reveal === true) {
        return gradeResult(null, 0, true, explanation || 'Responde después de revelar la respuesta.');
      }
      return gradeResult(false, 0, true, explanation || 'Revela la respuesta y evalúate explícitamente.');
    }

    if (mode === 'multiple-choice' || mode === 'true-false') {
      const given = normalizeIndex(responseValue(response), array(item.options).length);
      const expected = normalizeIndex(answer, array(item.options).length);
      const correct = expected >= 0 && given === expected;
      return gradeResult(correct, correct ? 1 : 0, false, explanation || (correct ? 'Respuesta correcta.' : 'Respuesta incorrecta.'));
    }

    if (mode === 'cloze') {
      const given = normalizedAnswer(responseValue(response));
      const expected = normalizedAnswer(answer);
      const correct = Boolean(given && expected && given === expected);
      const clozeFeedback = (correct ? 'Respuesta correcta: ' + text(answer) : 'Respuesta esperada: ' + text(answer));
      return gradeResult(correct, correct ? 1 : 0, false, clozeFeedback);
    }

    if (mode === 'short-answer') {
      const given = normalizedAnswer(responseValue(response));
      const expected = normalizedAnswer(answer);
      const feedback = explanation || 'Respuesta correcta: ' + text(answer);
      if (!given) return gradeResult(false, 0, false, feedback);
      if (given === expected) return gradeResult(true, 1, false, feedback);
      const expectedTokens = tokens(answer);
      const givenTokens = tokens(responseValue(response));
      if (expectedTokens.length && expectedTokens.every(function containsToken(token) {
        return givenTokens.includes(token);
      })) return gradeResult(true, 1, false, feedback);
      const vagueMarker = givenTokens.some(function isMarker(token) {
        return ['concepto', 'definicion', 'palabra', 'respuesta'].includes(token);
      });
      const noOverlap = !givenTokens.some(function overlaps(token) {
        return expectedTokens.includes(token);
      });
      if (noOverlap && vagueMarker) return gradeResult(null, 0, true, feedback);
      if (noOverlap) return gradeResult(false, 0, false, feedback);
      return gradeResult(null, 0, true, feedback);
    }

    return gradeResult(false, 0, false, explanation || 'Modo de estudio no compatible.');
  }

  function recordReview(item, grade, now) {
    const currentTime = timestamp(now) || 0;
    const state = normalizeState(isObject(item) ? item.state : null, currentTime);
    const graded = isObject(grade) ? grade : {};
    if (graded.correct === null || graded.needsSelfAssessment === true) {
      return clone(state);
    }

    const reviewCount = state.reviewCount + 1;
    const correct = graded.correct === true;
    if (!correct) {
      return {
        status: 'weak',
        dueAt: currentTime + DAY_MS,
        difficulty: clamp(state.difficulty - 2, 1, 5),
        ease: clamp(state.ease - 0.2, 1.3, 3),
        reviewCount: reviewCount,
        lapseCount: state.lapseCount + 1,
        lastReviewedAt: currentTime,
        voluntary: state.voluntary
      };
    }

    const intervals = [1, 3, 6, 12, 24, 36, 60];
    const intervalDays = Math.min(
      MAX_INTERVAL_MS / DAY_MS,
      intervals[Math.min(state.reviewCount, intervals.length - 1)]
    );
    const score = normalizeNumber(graded.score, 1, 0, 1);
    return {
      status: state.status === 'weak' || state.reviewCount === 0 ? 'learning' : 'stable',
      dueAt: currentTime + Math.min(MAX_INTERVAL_MS, intervalDays * DAY_MS),
      difficulty: clamp(state.difficulty - (score >= 0.8 ? 0.2 : 0), 1, 5),
      ease: clamp(state.ease + (score >= 0.8 ? 0.05 : 0), 1.3, 3),
      reviewCount: reviewCount,
      lapseCount: state.lapseCount,
      lastReviewedAt: currentTime,
      voluntary: state.voluntary
    };
  }

  function migrateStudyRecord(record, now) {
    if (!isObject(record)) return {
      materialVersion: 1,
      materialFingerprint: '',
      studyState: {},
      studySessions: [],
      transcriptionSegments: [],
      studyMode: 'mixto'
    };
    const output = clone(record);
    const version = Number(output.materialVersion);
    output.materialVersion = Number.isFinite(version) && version >= 1 ? Math.floor(version) : 1;
    const fingerprint = text(output.materialFingerprint) || materialFingerprint(materialSource(output));
    output.materialFingerprint = fingerprint;
    output.studyState = isObject(output.studyState) ? output.studyState : {};
    output.studyState.classId = sanitizeRecordId(output.id) || text(output.id);
    output.studySessions = Array.isArray(output.studySessions) ? output.studySessions : [];
    output.transcriptionSegments = Array.isArray(output.transcriptionSegments) ? output.transcriptionSegments : [];
    output.studyMode = firstText(output.studyMode) || 'mixto';
    const updatedAt = isoTime(now);
    if (updatedAt) output.studyMaterialUpdatedAt = updatedAt;
    deriveStudyItems(output, now).forEach(function ensureItemState(item) {
      if (!isObject(output.studyState[item.id])) output.studyState[item.id] = defaultState(timestamp(now) || 0);
    });
    return output;
  }

  function applyMaterialUpdate(record, material, now) {
    const source = isObject(record) ? record : {};
    const nextMaterial = isObject(material) ? material : {};
    const previousFingerprint = text(source.materialFingerprint);
    const nextFingerprint = materialFingerprint(nextMaterial);
    const previousVersion = Number(source.materialVersion);
    const baseVersion = Number.isFinite(previousVersion) && previousVersion >= 1 ? Math.floor(previousVersion) : 0;
    const changed = !previousFingerprint || previousFingerprint !== nextFingerprint;
    const output = clone(source);
    const defaults = {
      resumen: '',
      puntos_clave: [],
      conceptos: [],
      notas_md: '',
      quiz: [],
      flashcards: [],
      preguntas_examen: [],
      completar_huecos: [],
      respuestas_cortas: []
    };
    MATERIAL_FIELDS.forEach(function updateField(field) {
      output[field] = hasOwn(nextMaterial, field) ? clone(nextMaterial[field]) : defaults[field];
    });
    output.materialVersion = changed ? baseVersion + 1 : Math.max(1, baseVersion);
    output.materialFingerprint = nextFingerprint;
    output.studyState = changed ? {} : (isObject(source.studyState) ? clone(source.studyState) : {});
    output.studySessions = Array.isArray(source.studySessions) ? clone(source.studySessions) : [];
    output.transcriptionSegments = Array.isArray(source.transcriptionSegments) ? clone(source.transcriptionSegments) : [];
    output.studyMode = firstText(source.studyMode) || 'mixto';
    if (!changed) {
      const nowMs = timestamp(now) || 0;
      deriveStudyItems(output, nowMs).forEach(function ensureItemState(item) {
        if (!isObject(output.studyState[item.id])) output.studyState[item.id] = defaultState(nowMs);
      });
    }
    const updatedAt = isoTime(now);
    if (updatedAt) output.studyMaterialUpdatedAt = updatedAt;
    return output;
  }

  const API = {
    deriveStudyItems: deriveStudyItems,
    buildStudyQueue: buildStudyQueue,
    gradeAnswer: gradeAnswer,
    recordReview: recordReview,
    applyMaterialUpdate: applyMaterialUpdate,
    sanitizeRecordId: sanitizeRecordId,
    materialFingerprint: materialFingerprint,
    migrateStudyRecord: migrateStudyRecord
  };

  root.ClaseLabStudy = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
}(typeof globalThis !== 'undefined' ? globalThis : this));
