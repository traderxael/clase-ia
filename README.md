# ClaseLab — PWA web y Android

ClaseLab tiene dos clientes con capacidades distintas. La documentación de este repositorio no debe hacerlos pasar por la misma aplicación.

## Dos clientes, dos alcances

### PWA web (este repositorio, entrega actual)

- Aplicación web instalable (`manifest.webmanifest` y service worker), pensada para navegador de escritorio o móvil.
- Graba audio con `MediaRecorder`, permite importar audio, transcribir mediante las rutas web y generar material de estudio con IA.
- Guarda transcripciones, material y estado de estudio localmente en IndexedDB; el audio no se incluye en las copias de seguridad JSON.
- Usa `study-core.js` como núcleo determinista compartido entre el navegador y las pruebas Node.
- La interfaz web incluye el flujo de estudio activo: flashcards, opción múltiple, verdadero/falso, completar huecos y respuesta corta.
- El estado de repaso (SRS) se calcula y persiste por actividad, no por clase completa. El material generado lleva versión y fingerprint; si cambia, se invalida el progreso incompatible.
- Las llamadas de IA requieren una clave configurada por la persona usuaria o una variable `GROQ_API_KEY` en el despliegue. Las pruebas de este repositorio no llaman a IA ni consumen credenciales.

### Android (fuera de esta entrega)

- Es una aplicación nativa separada, escrita en Kotlin y Jetpack Compose, con persistencia local Room.
- Esta entrega modifica únicamente la PWA y sus verificaciones; no modifica, construye ni prueba el cliente Android.
- Los cinco modos y el SRS descritos abajo corresponden al workbench web y no deben asumirse implementados en Android.

## Qué incluye el material de estudio

La PWA permite trabajar con cinco modos:

1. **Flashcards**: revelar frente/reverso y registrar la respuesta.
2. **Opción múltiple**: seleccionar una alternativa y recibir feedback.
3. **Verdadero/falso**: comprobar una afirmación binaria.
4. **Completar huecos**: escribir el dato que falta.
5. **Respuesta corta**: comparar de forma lexical y pedir autoevaluación explícita cuando no haya certeza.

Cada actividad tiene su propio estado de dificultad, conteo de repasos, próximo vencimiento y número de olvidos. El SRS usa intervalos crecientes, reprograma los fallos para el día siguiente y limita el intervalo a 60 días. Los cambios de audio o de material invalidan checkpoints y progreso que ya no corresponde.

## Verificación local reproducible

Requisitos: Node.js 22+ y npm. Las verificaciones no necesitan red, Vercel, Android ni credenciales.

Desde la raíz del repositorio:

```bash
npm test
```

Ejecuta las 14 suites del repositorio (107 pruebas):

- contrato de API, credenciales y robustez del endpoint;
- núcleo de estudio;
- seguridad web y manejadores inline;
- corrección del cliente y rendimiento;
- interfaz del workbench;
- integridad estática, service worker y configuración de despliegue.

Para el análisis estático:

```bash
npm run lint
```

Para ejecutar todo (lint, tests y comprobaciones de sintaxis):

```bash
npm run check
```

`npm run check` ejecuta `npm run lint`, `npm test` y `node --check` sobre todos los `.js` y `.mjs` del proyecto.

## Estructura relevante

- `index.html`, `styles.css`, `app.js`: cliente PWA.
- `ui-actions.js`: delegación de acciones. Sustituye a los manejadores inline: el dato viaja como atributo escapado y se interpreta con `JSON.parse`, nunca como código.
- `study-core.js`: derivación de actividades, cola, calificación, SRS y versionado de material.
- `theme-boot.js`: arranque del tema, antes en un `<script>` inline.
- `api/`: los dos entrypoints de los endpoints (`estudiar.js`, `transcribe.js`) y su `package.json` con `type: module`.
- `server/`: modulos compartidos de la API (credenciales, rate limit, contratos, mapeo de errores). Viven fuera de `api/` porque Vercel crea una funcion serverless por cada archivo fuente de `api/`: si estuvieran ahi quedarían expuestos como rutas publicas (`/api/credenciales` y companhia).
- `tests/`: pruebas unitarias, de contrato, seguridad, corrección, rendimiento e integridad.
- `app/`: cliente Android nativo, deliberadamente fuera de esta tarea.

## Datos, IA y despliegue

- La transcripción y la generación de estudio no se ejecutan durante `npm test` ni `npm run check`.
- No se incluyen claves, `.env` ni secretos en las pruebas.
- `vercel.json` describe únicamente la superficie de hosting/configuración web; no implica que el cliente Android se despliegue ahí.

### Credenciales de los endpoints

Hay dos rutas explícitas, separadas:

| Situación | Clave que se usa | Quemado paga |
|---|---|---|
| El cliente envía `x-groq-key` (tu clave de Ajustes) | La del cliente | Tú |
| El cliente no envía clave y hay `GROQ_API_KEY` en el servidor | La del servidor, **solo** con `x-app-token` válido | El operador |
| Sin clave propia y sin `CLASELAB_APP_TOKEN` | Ninguna: `401` | - |

Variables de entorno del despliegue web:

- `GROQ_API_KEY`: cuota compartida del operador. Solo se usa si el cliente trae `CLASELAB_APP_TOKEN`.
- `CLASELAB_APP_TOKEN`: token que habilita la cuota compartida. Si no está configurado, ese modo queda deshabilitado y no existe ruta anónima a la clave del operador.
- `CLASELAB_ORIGINS`: lista separada por comas de orígenes permitidos. Si está vacía, se acepta cualquier origen.

La clave que guardas en Ajustes vive en `localStorage` de tu dispositivo: se usa en tus llamadas y no se comparte. Cualquier XSS en el origen podría leerla, por eso los manejadores inline se migraron a `data-accion` y la CSP cierra `script-src-attr`.

### Límite de uso

El limitador es **best-effort**: el estado vive en la memoria del proceso, así que en Vercel cada instancia warm cuenta por separado y el límite real es `presupuesto x N_instancias`. La IP se toma de las cabeceras que controla la plataforma (`x-vercel-forwarded-for`, `x-real-ip` y el último elemento de `x-forwarded-for`), nunca de un valor de un solo elemento que pueda elegir el cliente. Para un límite global hace falta un almacén compartido (Vercel KV, Upstash) o una regla de firewall en el borde.

## Estado de la entrega

La última entrega (2026-12-07) es un endurecimiento de seguridad y corrección:

- Los 122 manejadores inline se migraron a `data-accion` + delegación. El XSS almacenado que alcanzaba la clave de API desde un backup importado queda cerrado, y la CSP puede cerrar `script-src-attr`.
- Los endpoints de IA tienen dos rutas de credencial explícitas y ya no hay una ruta anónima a la cuota del operador.
- El rate limit usa la IP de la plataforma y tiene presupuestos por ruta; las llamadas al modelo se cuentan aparte de las peticiones.
- La generación de estudio hace lotes de verdad: antes mandaba 500.000 caracteres en una sola llamada y siempre superaba el contexto del modelo.
- Se corrigieron el render obsoleto de una clase, el estado `transcribiendo` que se quedaba colgado, las escrituras que resolvían antes de confirmar la transacción y el bitrate corrupto que impedía rotar los segmentos.
- El render del plan dejó de escribir ~1000 veces en `localStorage` por render.

Las capacidades de UI siguen necesitando verificarse en el navegador con la rama que se entregue; la prueba estática no sustituye una sesión manual ni la validación visual en dispositivos.


## Plan de estudio (`study-plan.js`)

Además del espacio **Estudiar** de este repositorio, la app incluye un plan
académico por materias, pensado para 4° medio:

- **Materias y guía**: guía de conceptos por materia, con progreso y estado.
- **Horario**: bloques horarios con materia, profesor y observaciones.
- **Escuchar**: seguimiento de minutos escuchados, vocabulario y repeticiones.
- **Exportar**: paquete ZIP con el plan, materias, horario y clases, apto para
  entregar el trabajo a otra IA.

El plan usa `localStorage` (`claselab_study_plan_v1`) y las clases del
IndexedDB. El espacio **Estudiar** usa el núcleo `study-core.js` con SRS.
Son capas complementarias: el plan organiza el trabajo, Estudiar ejecuta el
repaso espaciado.
## Despliegue en Vercel

Tres detalles que condicionan el despliegue y que conviene no deshacer:

- **`api/` solo puede contener los entrypoints.** Vercel crea una funcion serverless por cada archivo fuente de `api/`. Los modulos compartidos van en `server/` y se importan desde ahi.
- **`api/package.json` debe declarar `type: module`.** Vercel decide el tipo de modulo con el `package.json` mas cercano al archivo fuente. Sin el, compila el ESM a CommonJS y las funciones fallan con `FUNCTION_INVOCATION_FAILED`.
- **Los patrones de `headers` de `vercel.json` se aplican en orden y el ultimo gana.** Si dos bloques definen la misma cabecera para una ruta, solo queda la del ultimo. El patron de assets excluye `sw.js` a proposito: el service worker necesita `no-cache` para no quedar sirviendo una version antigua.
