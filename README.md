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
- Las llamadas de IA requieren que cada persona configure su propia clave de Groq en Ajustes. No se usa una clave compartida del servidor porque estos endpoints son públicos. Las pruebas no llaman a IA ni consumen credenciales.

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

Ejecuta las suites existentes junto con `tests/static-integrity.test.cjs` y `tests/study-workbench-ui.test.cjs`:

- contrato de API;
- núcleo de estudio;
- seguridad web;
- interfaz del workbench;
- integridad estática.

Para ejecutar además las comprobaciones de sintaxis:

```bash
npm run check
```

`npm run check` ejecuta `npm test` y `node --check` sobre `app.js`, `study-core.js`, `sw.js`, `api/estudiar.js` y `api/transcribe.js`.

## Estructura relevante

- `index.html`, `styles.css`, `app.js`: cliente PWA.
- `study-core.js`: derivación de actividades, cola, calificación, SRS y versionado de material.
- `api/`: endpoints y contratos defensivos de transcripción/estudio.
- `tests/`: pruebas unitarias, de contrato, seguridad web e integridad estática.
- `app/`: cliente Android nativo, deliberadamente fuera de esta tarea.

## Datos, IA y despliegue

- La transcripción y la generación de estudio no se ejecutan durante `npm test` ni `npm run check`.
- No se incluyen claves, `.env` ni secretos en las pruebas.
- `vercel.json` describe únicamente la superficie de hosting/configuración web; no implica que el cliente Android se despliegue ahí.
- El rate limit de los endpoints web es best-effort y no sustituye autenticación ni un WAF de producción.

## Seguridad y límites operativos

- Los endpoints de IA rechazan solicitudes de navegador con origen distinto y
  solicitudes marcadas como `cross-site`. Esto reduce el riesgo de CSRF, pero
  **no es autenticación**: un cliente externo puede llamar directamente a una
  API pública.
- El limitador actual es local al proceso serverless. Es una defensa best-effort,
  no un límite global fiable entre instancias; para producción con tráfico real
  conviene añadir un almacén compartido (por ejemplo, Redis/KV) y una política
  de cuota por usuario.
- En Vercel se prioriza `x-real-ip` para la clave del limitador. Si se despliega
  detrás de otro proxy, verifica qué cabecera establece de forma confiable la
  plataforma antes de cambiar esta prioridad.
- Las llamadas al proveedor tienen un timeout de 50 segundos. Las claves siguen
  llegando desde el cliente mediante `x-groq-key`. Los endpoints ya no usan
  `GROQ_API_KEY` del servidor: una clave compartida en una API pública permitiría
  que terceros consumieran la cuota del propietario. Cada usuario configura su
  propia clave desde Ajustes.
- La CSP conserva `script-src-attr 'unsafe-inline'` porque la interfaz actual
  usa manejadores `onclick`/atributos inline en muchas pantallas. Retirarlo sin
  migrar esos manejadores rompería interacciones. La siguiente fase de
  endurecimiento debe migrarlos a listeners externos y luego eliminar esa
  excepción.
- Android ya no registra cuerpos completos de error del proveedor en Logcat.

## Estado de la entrega

Esta modificación cubre la documentación honesta, los comandos reproducibles y las pruebas de integridad estática. Las capacidades de UI descritas arriba deben verificarse también en el navegador con la rama/payload que se entregue; la prueba estática no sustituye una sesión manual ni la validación visual en dispositivos.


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
