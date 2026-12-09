// ESLint plano: usa el modulo builtin de Node para cargar la config.
// Se ejecuta con `npm run lint`.
//
// Reglas minimas y utiles para este repo: errores que ya causaron bugs
// reales, no estilo subjetivo.

const ARCHIVOS = [
  'app.js',
  'study-core.js',
  'study-plan.js',
  'ui-actions.js',
  'tests/**/*.cjs',
  'test/**/*.js'
];

// Globals del navegador que usa la PWA.
const NAVEGADOR = {
  window: 'readonly', document: 'readonly', navigator: 'readonly',
  localStorage: 'readonly', sessionStorage: 'readonly', indexedDB: 'readonly',
  console: 'readonly', fetch: 'readonly', requestAnimationFrame: 'readonly', cancelAnimationFrame: 'readonly',
  Audio: 'readonly',
  setTimeout: 'readonly', clearTimeout: 'readonly',
  setInterval: 'readonly', clearInterval: 'readonly',
  AbortController: 'readonly', AbortSignal: 'readonly',
  URL: 'readonly', URLSearchParams: 'readonly', Blob: 'readonly',
  FileReader: 'readonly', FormData: 'readonly', Headers: 'readonly',
  Request: 'readonly', Response: 'readonly', Event: 'readonly',
  CustomEvent: 'readonly', MutationObserver: 'readonly',
  MediaRecorder: 'readonly', AudioContext: 'readonly',
  webkitAudioContext: 'readonly', crypto: 'readonly',
  Notification: 'readonly', ScreenOrientation: 'readonly',
  matchMedia: 'readonly', getComputedStyle: 'readonly',
  prompt: 'readonly', confirm: 'readonly', alert: 'readonly',
  TextEncoder: 'readonly', TextDecoder: 'readonly',
  Uint8Array: 'readonly', Uint16Array: 'readonly', Uint32Array: 'readonly',
  Int8Array: 'readonly', Int16Array: 'readonly', Int32Array: 'readonly',
  Float32Array: 'readonly', Float64Array: 'readonly',
  ArrayBuffer: 'readonly', ArrayBufferView: 'readonly', DataView: 'readonly',
  structuredClone: 'readonly', performance: 'readonly'
};

// Globals propios de la app, definidos en app.js, study-plan.js y ui-actions.js.
const DE_LA_APP = {
  $: 'readonly', $$: 'readonly', esc: 'readonly', toast: 'readonly',
  haptic: 'readonly', fmtDur: 'readonly', fmtFecha: 'readonly', fmtReloj: 'readonly',
  slugNombre: 'readonly', contarPalabras: 'readonly', msgVacio: 'readonly',
  sanitizeRecordId: 'readonly', dbAll: 'readonly', dbGet: 'readonly', dbPut: 'readonly',
  dbDel: 'readonly', baseRec: 'readonly', normalizarRegistro: 'readonly',
  showView: 'readonly', setTab: 'readonly', renderLista: 'readonly',
  renderDetalle: 'readonly', abrirClase: 'readonly', renderQuiz: 'readonly',
  renderFlashcards: 'readonly', renderStudyDashboard: 'readonly',
  renderAjustes: 'readonly', renderTab: 'readonly', guardarKey: 'readonly',
  borrarKey: 'readonly', guardarAppToken: 'readonly', borrarAppToken: 'readonly',
  transcribirClase: 'readonly', generarEstudio: 'readonly',
  toggleGrabacion: 'readonly', togglePausa: 'readonly', marcarMomento: 'readonly',
  detenerGrabacion: 'readonly', instalarPWA: 'readonly',
  cerrarOnboarding: 'readonly', continuarBorrador: 'readonly', descartarBorrador: 'readonly',
  limpiarFiltros: 'readonly', setFiltro: 'readonly', setTema: 'readonly',
  toggleTema: 'readonly', setBitrate: 'readonly', copiarSeccion: 'readonly',
  imprimirSeccion: 'readonly', compartirClase: 'readonly', descargarNotas: 'readonly',
  setStudyMode: 'readonly', startStudySession: 'readonly', abandonStudySession: 'readonly',
  submitStudyAnswer: 'readonly', submitStudySelfAssessment: 'readonly',
  advanceStudySession: 'readonly', responderQuiz: 'readonly', responderTarjeta: 'readonly',
  revealStudyCard: 'readonly', soloFalladasQuiz: 'readonly', reiniciarMazo: 'readonly',
  irAMarca: 'readonly', moverBusqueda: 'readonly', buscarEnTexto: 'readonly',
  buscarClases: 'readonly', buscarEnTextoDebounced: 'readonly',
  guardarMateria: 'readonly', importarAudio: 'readonly', importarBackup: 'readonly',
  exportarBackup: 'readonly', toggleFavoritoAbierta: 'readonly', renombrarClase: 'readonly',
  borrarClase: 'readonly', toggleReproduccion: 'readonly', saltarAudio: 'readonly',
  borrarSegmentoActual: 'readonly', cambiarVelocidad: 'readonly',
  abrirImportadorAudio: 'readonly', abrirImportadorBackup: 'readonly',
  abrirAjustesDesdeOnboarding: 'readonly', voltearTarjeta: 'readonly',
  exportStudyPackage: 'readonly',
  // study-plan.js
  studyState: 'readonly', studySave: 'readonly', studyLoad: 'readonly',
  studyEsc: 'readonly', subjectId: 'readonly', subjectById: 'readonly',
  getSubjectId: 'readonly', openSubject: 'readonly', saveGuide: 'readonly',
  addGuideTopic: 'readonly', setGuideStatus: 'readonly', updateGuideField: 'readonly',
  removeGuideTopic: 'readonly', moveGuideTopic: 'readonly', saveScheduleTime: 'readonly',
  saveScheduleField: 'readonly', filterListen: 'readonly', editarEscucha: 'readonly',
  exportFile: 'readonly', prepararGrabacion: 'readonly',
  // modulos compartidos
  ClaseLabStudy: 'readonly', ClaseAcciones: 'readonly',
  // app.js
  db: 'writable', claseAbiertaId: 'writable', currentRec: 'writable',
  ocupadoIA: 'writable', currentTab: 'writable', filtroActivo: 'writable',
  deferredPrompt: 'writable', studyMode: 'writable', studySession: 'writable',
  REC: 'writable', player: 'writable', quizEstado: 'writable', fcEstado: 'writable',
  busq: 'writable', getKey: 'readonly', getAppToken: 'readonly',
  cabecerasAuth: 'readonly', saneaTextoMateria: 'readonly'
};

export default [
  {
    files: ARCHIVOS,
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      globals: {
        ...NAVEGADOR,
        ...DE_LA_APP,
        module: 'writable',
        require: 'readonly',
        __dirname: 'readonly',
        __filename: 'readonly',
        process: 'readonly',
        Buffer: 'readonly'
      }
    },
    rules: {
      'no-undef': 'error',
      // Las acciones de la PWA se invocan por atributo data-accion, no por
      // referencia en el codigo, asi que ESLint las ve como no usadas.
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^(toggleTema|setBitrate|toggleGrabacion|marcarMomento|continuarBorrador|descartarBorrador|setFiltro|limpiarFiltros|buscarClases|buscarEnTextoDebounced|toggleFavoritoAbierta|guardarMateria|toggleReproduccion|saltarAudio|cambiarVelocidad|irAMarca|borrarSegmentoActual|importarAudio|importarBackup|moverBusqueda|transcribirClase|generarEstudio|responderQuiz|soloFalladasQuiz|responderTarjeta|reiniciarMazo|revealStudyCard|setStudyMode|startStudySession|submitStudyAnswer|submitStudySelfAssessment|advanceStudySession|abandonStudySession|renombrarClase|borrarClase|copiarSeccion|imprimirSeccion|descargarNotas|compartirClase|exportarBackup|guardarKey|borrarKey|guardarAppToken|borrarAppToken|abrirImportadorAudio|abrirImportadorBackup|abrirAjustesDesdeOnboarding|voltearTarjeta|instalarPWA|cerrarOnboarding|exportStudyPackage|setTab|showView|renderLista|buscarEnTexto|setTema|togglePausa|detenerGrabacion)$' }],
      'no-var': 'error',
      'prefer-const': 'warn',
      eqeqeq: ['error', 'smart']
    }
  },
  {
    // El service worker corre en su propio contexto.
    files: ['sw.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'script',
      globals: {
        self: 'readonly',
        caches: 'readonly',
        fetch: 'readonly',
        Response: 'readonly',
        Request: 'readonly',
        URL: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly'
      }
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { args: 'none' }],
      'prefer-const': 'warn'
    }
  },
  {
    files: ['api/**/*.mjs', 'api/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        process: 'readonly',
        Buffer: 'readonly',
        console: 'readonly',
        fetch: 'readonly',
        AbortSignal: 'readonly',
        setTimeout: 'readonly',
        FormData: 'readonly',
        Blob: 'readonly'
      }
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['warn', { args: 'none' }],
      'prefer-const': 'warn'
    }
  }
];
