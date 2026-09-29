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

### Validación

```bash
npm test
```

El chequeo valida la sintaxis de `app.js` y de las funciones serverless en `api/`. El workflow `Web CI` lo ejecuta automáticamente en cada push y pull request.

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
index.html / styles.css Interfaz web
sw.js                   Service worker offline
.github/workflows/      CI web y Android
```

## Licencia

MIT
