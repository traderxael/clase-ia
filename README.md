# ClaseLab — Estudia con IA (Android)

ClaseLab es una aplicación nativa para Android desarrollada en **Kotlin** y **Jetpack Compose** que transforma la manera en que los estudiantes graban, repasan y dominan los contenidos de sus clases universitarias o escolares.

## Características principales

- 🎙️ **Grabación de audio en vivo**:
  - Grabación continua con selector de calidad (32 kbps hasta 96 kbps).
  - Medidor de amplitud sonora en tiempo real.
  - Pausa y reanudación en cualquier momento.
  - Marcadores de momentos clave durante la clase (🔖) con salto directo en reproducción.
  - Rescate y continuidad automática de grabaciones interrumpidas (borradores).
  - Importación directa de archivos de audio existentes (`.m4a`, `.mp3`, `.wav`).

- 🤖 **Integración con Inteligencia Artificial**:
  - **Transcripción de audio completa**: Convierte el audio de la clase en texto de alta precisión utilizando IA (Gemini multimodal o Whisper de Groq).
  - **Generación de material de estudio pedagógico**:
    - **Resumen ejecutivo**: Párrafo explicativo de alta calidad.
    - **Puntos clave**: Ideas esenciales numeradas.
    - **Conceptos clave**: Términos técnicos con definiciones concisas.
    - **Apuntes en Markdown**: Notas enriquecidas con títulos temáticos, viñetas y sección de preparación de examen.
    - **Quiz interactivo**: Preguntas de opción múltiple y verdadero/falso con retroalimentación inmediata, explicaciones y guardado de mejores puntuaciones.
    - **Flashcards interactivas**: Tarjetas con animación 3D de volteo y seguimiento de dominio.
    - **Preguntas probables de examen**: Preguntas con respuestas modelo expandibles.
    - **Errores comunes**: Advertencias de fallos típicos en exámenes.

- 📚 **Gestión y organización de clases**:
  - Búsqueda en tiempo real por título, materia o contenido de transcripción.
  - Filtros rápidos por favoritas y materias dinámicas.
  - Reproductor integrado con control de velocidad (1x, 1.25x, 1.5x, 2x) y búsqueda por marcas de tiempo.
  - Búsqueda interna en la transcripción con conteo de coincidencias y resaltado.
  - Exportación y copiado rápido de textos, resúmenes y notas.

- 💾 **Persistencia y respaldo**:
  - Base de datos local robusta con **Room**.
  - Exportación e importación de copias de seguridad en formato JSON.
  - Monitor de almacenamiento en disco para audios grabados.
  - Soporte de temas Claro y Oscuro adaptativo.
