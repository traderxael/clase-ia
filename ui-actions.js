'use strict';

/* ══════════ ClaseLab — delegación de acciones ══════════
 *
 * Sustituye a los manejadores inline (onclick="fn('valor')"). El motivo es
 * de seguridad, no de estilo: dentro de un atributo, el tokenizer HTML
 * decodifica las entidades ANTES de compilar el JavaScript, así que un
 * valor escapado con esc() vuelve a contener la comilla y rompe la cadena.
 * Un backup importado con una "materia" manipulada alcanzaba ese sink y
 * ejecutaba JavaScript arbitrario (robo de la clave de API).
 *
 * Con data-accion el dato viaja como atributo escapado y NUNCA como código:
 * el valor se decodifica con JSON.parse y se pasa como argumento normal.
 *
 * Contrato:
 *   data-accion="nombre"   acción a ejecutar (debe estar en la lista blanca)
 *   data-args='[json]'     argumentos (array JSON). Los números y booleanos
 *                          conservan su tipo.
 *   data-evento="click"    evento que dispara la acción (por defecto click)
 *   data-valor="1"        añade el .value del elemento como último argumento
 *   data-elem="1"         añade el elemento como último argumento
 *   data-stop="1"         detiene la propagación del evento
 */

(function (root) {
  // Lista blanca de acciones. Sin esto, un HTML inyectado podría invocar
  // cualquier global del origen (eval, Function, ...).
  const ACCIONES = new Set([
    'abandonStudySession', 'abrirAjustesDesdeOnboarding', 'abrirClase', 'abrirImportadorAudio',
    'borrarAppToken',
    'abrirImportadorBackup', 'addGuideTopic', 'advanceStudySession', 'borrarClase',
    'borrarSegmentoActual', 'buscarClases', 'buscarEnTexto', 'buscarEnTextoDebounced', 'cambiarVelocidad', 'cerrarOnboarding',
    'compartirClase', 'continuarBorrador', 'copiarSeccion', 'descargarNotas', 'descartarBorrador',
    'detenerGrabacion', 'editarEscucha', 'exportFile', 'exportStudyPackage', 'exportarBackup',
    'filterListen', 'generarEstudio', 'guardarAppToken', 'guardarKey', 'guardarMateria',
    'imprimirSeccion',
    'importarAudio', 'importarBackup', 'instalarPWA', 'irAMarca', 'limpiarFiltros', 'marcarMomento',
    'moverBusqueda', 'moveGuideTopic', 'openSubject', 'prepararGrabacion', 'renderLista',
    'renderQuiz', 'renombrarClase', 'reiniciarMazo', 'removeGuideTopic', 'responderQuiz',
    'responderTarjeta', 'revealStudyCard', 'saveGuide', 'saveScheduleField', 'saveScheduleTime',
    'setBitrate', 'setFiltro', 'setGuideStatus', 'setStudyMode', 'setTab', 'setTema', 'showView',
    'soloFalladasQuiz', 'startStudySession', 'submitStudyAnswer', 'submitStudySelfAssessment',
    'toggleFavoritoAbierta', 'toggleGrabacion', 'togglePausa', 'toggleReproduccion', 'toggleTema',
    'transcribirClase', 'updateGuideField', 'voltearTarjeta'
  ]);

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  /** Escapa un valor para poder living dentro de un atributo HTML. */
  function escAttr(valor) {
    return String(valor == null ? '' : valor).replace(/[&<>"']/g, (c) => ESCAPES[c]);
  }

  /**
   * Serializa argumentos a un atributo data-args. Devuelve el texto YA
   * escapado para HTML: el navegador lo decodifica al leer el atributo y
   * JSON.parse recupera exactamente los tipos originales.
   */
  function serializaArgs(args) {
    if (!args || !args.length) return '';
    return escAttr(JSON.stringify(args));
  }

  function leeArgs(elemento) {
    const bruto = elemento.getAttribute('data-args');
    if (!bruto) return [];
    try {
      const valor = JSON.parse(bruto);
      return Array.isArray(valor) ? valor : [];
    } catch {
      return [];
    }
  }

  function despacha(evento) {
    const elemento = evento.target && evento.target.closest
      ? evento.target.closest('[data-accion]')
      : null;
    if (!elemento) return;

    const nombre = elemento.getAttribute('data-accion');
    if (!ACCIONES.has(nombre)) return;

    const tipo = elemento.getAttribute('data-evento') || 'click';
    if (tipo !== evento.type) return;

    const accion = root[nombre];
    if (typeof accion !== 'function') return;

    const args = leeArgs(elemento);
    if (elemento.hasAttribute('data-valor')) args.push(elemento.value);
    if (elemento.hasAttribute('data-elem')) args.push(elemento);

    if (elemento.hasAttribute('data-stop')) evento.stopPropagation();

    accion.apply(elemento, args);
  }

  root.ClaseAcciones = { ACCIONES, escAttr, serializaArgs, despacha };

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', despacha);
    document.addEventListener('change', despacha);
    document.addEventListener('input', despacha);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this));
