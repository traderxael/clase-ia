# Clase IA

Clase IA es un proyecto de estudio asistido por inteligencia artificial con dos superficies:

- **PWA web offline-first** en la raíz: graba o importa audio, lo transcribe con Whisper vía Groq y genera resúmenes, notas, quiz y flashcards.
- **Aplicación Android nativa** en `app/`: Kotlin + Jetpack Compose, con almacenamiento local y funcionalidades académicas adicionales.

## PWA web

### Ejecutar localmente

Requisitos: Node.js 22 y una clave de Vercel/Groq según el flujo que quieras probar.

```bash
npm install
npm run dev
```

La aplicación guarda las clases y audios en IndexedDB del navegador. Para transcribir o generar material de estudio necesita una clave de Groq:

- En desarrollo/web: usa `.env.web.example` como referencia y configura `GROQ_API_KEY` en Vercel, o
- En la interfaz: abre **Ajustes → Clave de Groq** para usar una clave local del dispositivo.

### Guía por materias y horario

La PWA incluye ahora **Guía**, **Horario** y **Escuchar**. Las materias iniciales son Matemática, Lenguaje, Inglés, Ciencias Naturales, Estudios Sociales y Conv-Inser. Cada grabación puede asignarse a una materia desde el grabador o desde el detalle de la clase; la guía, los conceptos y el audio se filtran por esa materia para evitar mezclar contenidos.

El plan inicial está preparado para 4° medio del SEYA Calama, 2026, jornada noche. El horario usa los bloques visibles en la imagen compartida (5, 6, 8, 2, 9) y puede editarse directamente desde la vista Horario si el establecimiento modifica algún bloque. En **Guía → Exportar** se genera un ZIP UTF-8 con `plan-estudios.md`, `materias.json`, `horario.json`, `clases.json`, `manifest.json` y `README-para-otra-IA.md`, listo para subir a Google Drive. No incluye claves API ni copia los audios pesados; el paquete sí indica cuántos segmentos de audio existen.

### Tutor oral y recursos web

En el detalle de una clase, la pestaña **Tutor** permite practicar con preguntas orales basadas en la transcripción, elegir un estilo **paciente**, **socrático** o **exigente** y recibir una evaluación separada en fortalezas, puntos a mejorar y temas para repasar. El texto se guarda por segmento para poder volver al audio relacionado. La lectura en voz alta usa las voces del navegador; el dictado depende de que el navegador admita `SpeechRecognition`, y siempre se puede responder escribiendo.

El **Explorador de recursos web** consulta Wikipedia solo con el tema que escriba el usuario y ofrece enlaces de búsqueda adicionales en Google y YouTube. No envía la transcripción ni convierte resultados externos en material verificado: comprueba autoría, fecha y exactitud antes de usarlos. La función web necesita conexión; el resto del proyecto sigue guardando clases localmente.

### Consejo de tutores

En el detalle de una clase, la pestaña **Consejo** revisa un borrador escolar desde siete perspectivas: lenguaje, lógica, evaluación, contrapunto, síntesis, fuentes y claridad para otro estudiante. Devuelve fortalezas, prioridades accionables, una versión revisada y explica algunos cambios. Puedes incluir la consigna y, si marcas la casilla, la transcripción de la clase como fuente. El borrador y la consigna se envían al servicio de IA configurado; la transcripción solo se envía si lo autorizas con la casilla. No asigna una calificación oficial ni consulta internet o bibliografías externas: verifica las citas por tu cuenta.

### Validación

```bash
npm test
```

La suite valida la sintaxis de `app.js` y de las funciones serverless, la recuperación ante fallos de transcripción, la selección de segmentos del tutor, la validación de perfiles y el empaquetado ZIP. El workflow `Web CI` lo ejecuta automáticamente en cada push y pull request.

## API serverless

- `POST /api/transcribe`: recibe los bytes del audio y devuelve texto e idioma.
- `POST /api/estudiar`: recibe una transcripción y devuelve material de estudio estructurado.

En producción, configura `GROQ_API_KEY` como variable de entorno de Vercel. La clave enviada desde el cliente se mantiene como alternativa para el modo personal/local, pero no se almacena en el servidor. El archivo `.env.example` raíz queda reservado para `GEMINI_API_KEY` de Android; la referencia web está en `.env.web.example`.

## Android

El módulo Android está en `app/`. La compilación de CI usa JDK 21, Android API 36 y crea un APK debug como artefacto.

```bash
gradle assembleDebug
```

En CI, `GEMINI_API_KEY` se inyecta desde el secreto de GitHub. No subas `.env`, claves privadas, keystores ni APKs al repositorio.

## Estructura

```text
api/                    Funciones serverless de Vercel
app/                    Aplicación Android nativa
app.js                  Lógica de la PWA
study-plan.js           Guía por materias, horario, escucha y exportación
study-plan.css          Estilos móviles del planificador
index.html / styles.css Interfaz web
manus-routes.json       Manifiesto de rutas de Web Dev
sw.js                   Service worker offline
.github/workflows/      CI web y Android
```

## Licencia

MIT
