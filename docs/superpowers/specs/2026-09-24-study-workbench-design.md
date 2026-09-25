# Diseño: Study Workbench de ClaseLab

**Fecha:** 2026-09-24  
**Estado:** aprobado por el usuario  
**Alcance:** primera entrega de la PWA web; Android queda fuera

## Objetivo

Convertir la PWA de ClaseLab desde un generador de material pasivo hacia un espacio de estudio activo que permita practicar, recibir feedback y programar el siguiente repaso por actividad y concepto.

## Problemas observados que esta entrega debe corregir

1. El HTML generado con el ID de una clase interpolado en atributos `onclick` permite XSS almacenado al importar un respaldo manipulado.
2. `/api/estudiar` acepta objetos vacíos como éxito y puede lanzar excepciones con elementos `null`.
3. Una transcripción parcial fallida se reanuda desde el inicio y duplica segmentos ya procesados.
4. Las transcripciones largas se truncan silenciosamente a 80.000 y luego a 55.000 caracteres.
5. El progreso actual mezcla una única guía generada con historial y tarjetasThy by old; no existe una sesión de estudio ni SRS por actividad.
6. Android y web comparten nombres de producto, pero esta entrega no modifica Android.

## Decisiones de producto

- La primera entrega prioriza la PWA web.
- Se conservan el diseño oscuro/claro y la estructura visual existente.
- Se agrega un espacio “Estudiar” con cinco modos: flashcards, opción múltiple, verdadero/falso, completar huecos y respuesta corta.
- Una sesión dura entre 5 y 15 minutos y solo se cuenta como completada al finalizar.
- El scheduler se basa en cada actividad, no en la clase completa.
- El material generado recibe una versión; al cambiar la guía, el progreso incompatible se invalida.
- Las pruebas no llaman a Groq ni consumen claves.

## Arquitectura

### 1. Núcleo determinista: `study-core.js`

Script clásico cargado antes de `app.js`, compatible también con Node mediante `module.exports`. Expone `ClaseLabStudy` con:

- `deriveStudyItems(record, now)`: convierte el material existente en actividades normalizadas.
- `buildStudyQueue(records, options)`: selecciona vencidas, débiles, nuevas y voluntarias.
- `gradeAnswer(item, response)`: califica modos objetivos y ofrece evaluación guiada para respuesta corta.
- `recordReview(item, grade, now)`: calcula intervalo, estado, dificultad y próximo vencimiento.
- `applyMaterialUpdate(record, nextMaterial, now)`: versiona el material y reinicia el estado incompatible.
- `sanitizeRecordId(value)`: acepta identificadores persistentes seguros.
- `materialFingerprint(material)`: versión determinista del contenido.

Cada actividad contiene `id`, `mode`, `prompt`, `answer`, `concept`, `explanation`, `options` y el `state` asociado. Los estados son `new`, `learning`, `weak`, `stable`.

### 2. Contrato de IA: `api/study-contract.mjs`

Funciones puras compartidas por el endpoint y las pruebas:

- `normalizarEstudio(input)`: tolera campos inválidos sin lanzar excepciones.
- `validarEstudio(input)`: rechaza materiales sin resumen, preguntas, tarjetas o huecos mínimos.
- `splitTranscript(text, maxChars)`: divide sin truncar y conserva el orden.
- `condensarPorLotes(texto, condenser)`: procesa todos los fragmentos, incluidos los finales.

La respuesta válida incluye además `completar_huecos` y `respuestas_cortas`. Los registros antiguos se derivan de sus campos existentes, por lo que no se pierden al actualizar.

### 3. API segura y acotada

- `/api/estudiar` no trunca texto. Valida tipos y límites, devuelve errores recuperables y usa el validador antes de responder 200.
- `/api/transcribe` rechaza cuerpos mayores a 24 MB durante la lectura, sin concatenar un body ilimitado.
- Ambos endpoints limitan cabeceras y metadatos, y aplican un rate limit best-effort por IP en memoria de la instancia.
- El cliente puede usar clave local o clave del servidor. La clave del servidor nunca se devuelve al navegador.

### 4. Persistencia y migración suave

Cada clase existente recibe, al normalizarse:

```js
{
  materialVersion: 1,
  materialFingerprint: "",
  studyState: {},
  studySessions: [],
  transcriptionSegments: [],
  studyMode: "mixto"
}
```

La base IndexedDB sigue en versión 1; los campos nuevos son opcionales dentro de cada registro y se completan con `baseRec`, sin romper datos existentes.

### 5. Flujo de estudio

La vista “Estudiar” muestra:

- resumen de vencidas, débiles y nuevas;
- modo de sesión recomendado;
- cola corta explicable;
- acceso a cada clase con material.

La sesión presenta una actividad a la vez. El usuario responde, comprueba y ve feedback. El estado se persiste inmediatamente por actividad. Al finalizar se guarda un resumen de sesión con inicio, fin, modo, respondidas y aciertos. Abandonar antes de finalizar no incrementa sesiones completadas.

## Seguridad de presentación

- Ningún dato importado se interpola dentro de `onclick`.
- Las filas de clase usan `data-id` escapado y delegación de eventos.
- Los identificadores importados se validan antes de persistirse.
- Todo contenido de usuario pasa por `esc` antes de entrar en `innerHTML`.

## No objetivos

- Modificar la app Android.
- Rediseñar completamente la interfaz.
- Añadir sincronización en la nube.
- Sustituir Groq o añadir llamadas pagadas durante pruebas.
- Prometer que el rate limit en memoria sustituye autenticación o WAF en producción.

## Criterios de aceptación

1. Un backup con ID malicioso no crea HTML ni manejadores ejecutables.
2. `{}`, `null`, índices inválidos y campos incompletos no producen HTTP 200 falso.
3. Una transcripción de más de 40.000 caracteres conserva el inicio y el final o informa un error explícito; nunca se pierde contenido silenciosamente.
4. Una transcripción fallida después de dos segmentos no repite esos segmentos al reanudar.
5. Se pueden practicar cinco modos con material existente.
6. Los resultados actualizan el SRS por actividad y persisten tras recargar.
7. Una sesión abandonada no cuenta como completada.
8. Regenerar material incrementa la versión y evita mezclar progreso antiguo.
9. La sintaxis, las pruebas unitarias y las pruebas de contrato pasan.
10. La PWA carga en un navegador real y las rutas principales no producen errores de consola.
