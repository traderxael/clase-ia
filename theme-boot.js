'use strict';

/* ══════════ ClaseLab — arranque de tema ══════════
 *
 * Este archivo reemplaza al <script> inline que antes vive en el <head>.
 * La razón es la CSP: con 'script-src-attr' ya no se permiten manejadores
 * inline, y una política que se entrega como <meta> no admite hashes
 * sha256 para scripts inline. Un archivo externo con 'script-src self'
 * funciona en todos los hosting, no solo en Vercel.
 *
 * Debe cargarse de forma bloqueante en el <head> para que el tema se
 * aplique antes del primer pintado y no haya destello de tema claro.
 */
(function () {
  try {
    var t = localStorage.getItem('claselab_tema') || 'dark';
    document.documentElement.setAttribute('data-theme', t);
  } catch (e) {
    // Almacenamiento bloqueado: se mantiene el tema por defecto del HTML.
  }
}());
