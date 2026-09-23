package com.example.claselab.data.ai

import android.util.Base64
import android.util.Log
import com.example.claselab.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

@Serializable
data class GeminiRequest(
    val contents: List<GeminiContent>,
    val generationConfig: GeminiGenerationConfig? = null,
    val systemInstruction: GeminiContent? = null
)

@Serializable
data class GeminiContent(
    val parts: List<GeminiPart>,
    val role: String? = null
)

@Serializable
data class GeminiPart(
    val text: String? = null,
    val inlineData: GeminiInlineData? = null
)

@Serializable
data class GeminiInlineData(
    val mimeType: String,
    val data: String
)

@Serializable
data class GeminiGenerationConfig(
    val responseMimeType: String? = null,
    val temperature: Float? = null,
    val maxOutputTokens: Int? = null
)

@Serializable
data class GeminiResponse(
    val candidates: List<GeminiCandidate>? = null
)

@Serializable
data class GeminiCandidate(
    val content: GeminiContent? = null
)

class GeminiAiService {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(90, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .writeTimeout(90, TimeUnit.SECONDS)
        .build()

    private fun resolveGeminiKey(customKey: String?): String {
        return if (!customKey.isNullOrBlank() && !customKey.startsWith("gsk_")) {
            customKey.trim()
        } else {
            BuildConfig.GEMINI_API_KEY
        }
    }

    suspend fun transcribeAudio(
        audioFile: File,
        customKey: String? = null,
        materia: String = ""
    ): String = withContext(Dispatchers.IO) {
        val trimmedKey = customKey?.trim() ?: ""
        if (trimmedKey.startsWith("gsk_")) {
            return@withContext transcribeWithGroq(audioFile, trimmedKey, materia)
        }

        // Use Gemini API
        val apiKey = resolveGeminiKey(customKey)
        if (apiKey.isBlank()) {
            throw IllegalStateException("No se ha configurado la clave de API para Gemini o Groq.")
        }

        val bytes = audioFile.readBytes()
        val base64Data = Base64.encodeToString(bytes, Base64.NO_WRAP)
        val mimeType = when {
            audioFile.name.endsWith(".mp3", ignoreCase = true) -> "audio/mp3"
            audioFile.name.endsWith(".wav", ignoreCase = true) -> "audio/wav"
            audioFile.name.endsWith(".m4a", ignoreCase = true) -> "audio/m4a"
            audioFile.name.endsWith(".ogg", ignoreCase = true) -> "audio/ogg"
            else -> "audio/mp4"
        }

        val prompt = buildString {
            append("Transcribe con máxima precisión palabra por palabra todo el audio de esta clase en su idioma original. ")
            if (materia.isNotBlank()) {
                append("La materia de la clase es: $materia. ")
            }
            append("Conserva términos técnicos, nombres y cifras. No agregues preámbulos ni introducciones, responde únicamente con la transcripción completa.")
        }

        val requestBody = GeminiRequest(
            contents = listOf(
                GeminiContent(
                    parts = listOf(
                        GeminiPart(text = prompt),
                        GeminiPart(inlineData = GeminiInlineData(mimeType = mimeType, data = base64Data))
                    )
                )
            ),
            generationConfig = GeminiGenerationConfig(
                temperature = 0.2f,
                maxOutputTokens = 8192
            )
        )

        val jsonString = json.encodeToString(GeminiRequest.serializer(), requestBody)
        val url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=$apiKey"

        val request = Request.Builder()
            .url(url)
            .post(jsonString.toRequestBody("application/json".toMediaType()))
            .build()

        val response = httpClient.newCall(request).execute()
        val responseBody = response.body?.string() ?: ""

        if (!response.isSuccessful) {
            Log.e("GeminiAiService", "Error transcribiendo: HTTP ${response.code} $responseBody")
            throw IllegalStateException("Error al transcribir: ${extractErrorMessage(responseBody, response.code)}")
        }

        val geminiResp = json.decodeFromString(GeminiResponse.serializer(), responseBody)
        val text = geminiResp.candidates?.firstOrNull()?.content?.parts?.firstOrNull()?.text?.trim()
            ?: throw IllegalStateException("La IA devolvió una respuesta vacía.")

        text
    }

    private suspend fun transcribeWithGroq(
        audioFile: File,
        groqKey: String,
        materia: String
    ): String = withContext(Dispatchers.IO) {
        val formBody = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("file", audioFile.name, audioFile.asRequestBody("audio/*".toMediaType()))
            .addFormDataPart("model", "whisper-large-v3-turbo")
            .addFormDataPart("response_format", "verbose_json")
            .addFormDataPart("temperature", "0")

        if (materia.isNotBlank()) {
            formBody.addFormDataPart("prompt", "Clase de $materia")
        }

        val request = Request.Builder()
            .url("https://api.groq.com/openai/v1/audio/transcriptions")
            .addHeader("Authorization", "Bearer $groqKey")
            .post(formBody.build())
            .build()

        val response = httpClient.newCall(request).execute()
        val responseBody = response.body?.string() ?: ""

        if (!response.isSuccessful) {
            throw IllegalStateException("Error de Groq: ${extractErrorMessage(responseBody, response.code)}")
        }

        val jsonObj = JSONObject(responseBody)
        jsonObj.optString("text", "").trim()
    }

    suspend fun generateStudyMaterial(
        transcription: String,
        tema: String = "",
        materia: String = "",
        customKey: String? = null
    ): StudyAiResponse = withContext(Dispatchers.IO) {
        val trimmedKey = customKey?.trim() ?: ""
        if (trimmedKey.startsWith("gsk_")) {
            return@withContext generateWithGroq(transcription, tema, materia, trimmedKey)
        }

        val apiKey = resolveGeminiKey(customKey)
        if (apiKey.isBlank()) {
            throw IllegalStateException("No se ha configurado la clave de API.")
        }

        val systemPrompt = """
Eres un profesor universitario experto en pedagogía que convierte transcripciones de clases en material de estudio de altísima calidad en el MISMO idioma de la clase.
Responde SIEMPRE en formato JSON válido con exactamente esta estructura:
{
  "resumen": "párrafo ejecutivo de 5-10 frases: qué se vio, por qué importa y conclusiones",
  "puntos_clave": ["8 a 12 ideas esenciales, cada una autónoma, concreta y clara"],
  "conceptos": [{"termino": "concepto o término técnico", "definicion": "definición precisa en 1-2 frases"}],
  "notas_md": "Notas de estudio completas en Markdown: usa ## para títulos de tema, viñetas, **negritas** en términos clave, ejemplos y fórmulas cuando aplique, y termina con una sección '## Preparación de examen' con 5-8 preguntas más probables",
  "quiz": [{"tipo": "opciones", "pregunta": "pregunta clara", "opciones": ["opción A", "opción B", "opción C", "opción D"], "correcta": 0, "explicacion": "por qué es correcta y advertencia de trampas en 1-2 frases"}],
  "flashcards": [{"frente": "pregunta o término clave", "reverso": "respuesta o definición concisa"}],
  "preguntas_examen": [{"pregunta": "pregunta de examen probable", "respuesta": "respuesta modelo breve"}],
  "errores_comunes": ["errores típicos de los alumnos en este tema, 4 a 6 ítems concretos"]
}
Reglas del quiz:
- Incluye de 8 a 12 preguntas combinando tipo 'opciones' (4 opciones, 'correcta' número 0 a 3) y tipo 'vf' (opciones ['Verdadero', 'Falso'], 'correcta' 0 o 1).
- Incluye de 10 a 15 flashcards que cubran toda la clase.
- No inventes nada contradictorio a la transcripción.
        """.trimIndent()

        val userPrompt = buildString {
            if (materia.isNotBlank()) append("Materia: $materia\n")
            if (tema.isNotBlank()) append("Tema o enfoque prioritario: $tema\n")
            append("\nTranscripción de la clase:\n\n\"\"\"\n")
            append(transcription.take(60000))
            append("\n\"\"\"")
        }

        val requestBody = GeminiRequest(
            systemInstruction = GeminiContent(parts = listOf(GeminiPart(text = systemPrompt))),
            contents = listOf(
                GeminiContent(parts = listOf(GeminiPart(text = userPrompt)))
            ),
            generationConfig = GeminiGenerationConfig(
                responseMimeType = "application/json",
                temperature = 0.3f,
                maxOutputTokens = 8192
            )
        )

        val jsonString = json.encodeToString(GeminiRequest.serializer(), requestBody)
        val url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=$apiKey"

        val request = Request.Builder()
            .url(url)
            .post(jsonString.toRequestBody("application/json".toMediaType()))
            .build()

        val response = httpClient.newCall(request).execute()
        val responseBody = response.body?.string() ?: ""

        if (!response.isSuccessful) {
            throw IllegalStateException("Error al generar material: ${extractErrorMessage(responseBody, response.code)}")
        }

        val geminiResp = json.decodeFromString(GeminiResponse.serializer(), responseBody)
        val rawJsonText = geminiResp.candidates?.firstOrNull()?.content?.parts?.firstOrNull()?.text
            ?: throw IllegalStateException("La IA devolvió una respuesta vacía.")

        parseStudyResponse(rawJsonText)
    }

    private suspend fun generateWithGroq(
        transcription: String,
        tema: String,
        materia: String,
        groqKey: String
    ): StudyAiResponse = withContext(Dispatchers.IO) {
        val systemPrompt = """
Eres un profesor universitario experto en pedagogía que convierte transcripciones de clases en material de estudio de altísima calidad en el MISMO idioma de la clase.
Responde SIEMPRE en formato JSON válido con exactamente esta estructura:
{
  "resumen": "párrafo ejecutivo de 5-10 frases",
  "puntos_clave": ["8 a 12 ideas esenciales"],
  "conceptos": [{"termino": "...", "definicion": "..."}],
  "notas_md": "Notas de estudio completas en Markdown...",
  "quiz": [{"tipo": "opciones", "pregunta": "...", "opciones": ["..."], "correcta": 0, "explicacion": "..."}],
  "flashcards": [{"frente": "...", "reverso": "..."}],
  "preguntas_examen": [{"pregunta": "...", "respuesta": "..."}],
  "errores_comunes": ["errores típicos..."]
}
        """.trimIndent()

        val userPrompt = buildString {
            if (materia.isNotBlank()) append("Materia: $materia\n")
            if (tema.isNotBlank()) append("Tema: $tema\n")
            append("\nTranscripción:\n\"\"\"\n${transcription.take(55000)}\n\"\"\"")
        }

        val payload = JSONObject().apply {
            put("model", "llama-3.3-70b-versatile")
            put("temperature", 0.4)
            put("max_tokens", 8000)
            put("response_format", JSONObject().put("type", "json_object"))
            val messages = org.json.JSONArray().apply {
                put(JSONObject().put("role", "system").put("content", systemPrompt))
                put(JSONObject().put("role", "user").put("content", userPrompt))
            }
            put("messages", messages)
        }

        val request = Request.Builder()
            .url("https://api.groq.com/openai/v1/chat/completions")
            .addHeader("Authorization", "Bearer $groqKey")
            .addHeader("Content-Type", "application/json")
            .post(payload.toString().toRequestBody("application/json".toMediaType()))
            .build()

        val response = httpClient.newCall(request).execute()
        val responseBody = response.body?.string() ?: ""

        if (!response.isSuccessful) {
            throw IllegalStateException("Error de Groq: ${extractErrorMessage(responseBody, response.code)}")
        }

        val jsonObj = JSONObject(responseBody)
        val content = jsonObj.getJSONArray("choices")
            .getJSONObject(0)
            .getJSONObject("message")
            .getString("content")

        parseStudyResponse(content)
    }

    private fun parseStudyResponse(raw: String): StudyAiResponse {
        val clean = raw.trim()
            .removePrefix("```json")
            .removePrefix("```")
            .removeSuffix("```")
            .trim()

        return try {
            json.decodeFromString(StudyAiResponse.serializer(), clean)
        } catch (e: Exception) {
            // Fallback robust json extraction if extra markdown tags remain
            val start = clean.indexOf('{')
            val end = clean.lastIndexOf('}')
            if (start != -1 && end != -1 && end > start) {
                val candidate = clean.substring(start, end + 1)
                json.decodeFromString(StudyAiResponse.serializer(), candidate)
            } else {
                throw e
            }
        }
    }

    private fun extractErrorMessage(body: String, code: Int): String {
        return try {
            val obj = JSONObject(body)
            if (obj.has("error")) {
                val err = obj.get("error")
                if (err is JSONObject) {
                    err.optString("message", "HTTP $code")
                } else {
                    err.toString()
                }
            } else {
                "HTTP $code"
            }
        } catch (_: Exception) {
            "HTTP $code"
        }
    }
}
