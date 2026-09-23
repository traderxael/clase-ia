package com.example.claselab.data.repository

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import com.example.claselab.data.local.ClaseDao
import com.example.claselab.data.local.EventoDao
import com.example.claselab.data.model.ClaseEntity
import com.example.claselab.data.model.EventoEntity
import com.example.claselab.data.model.MarcaModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Serializable
data class DraftRecording(
    val filePath: String,
    val elapsedMs: Long,
    val marcas: List<MarcaModel> = emptyList(),
    val timestamp: Long = System.currentTimeMillis()
)

@Serializable
data class BackupPayload(
    val app: String = "claselab",
    val version: Int = 2,
    val fecha: String = "",
    val clases: List<ClaseEntity> = emptyList()
)

class ClaseRepository(
    private val context: Context,
    private val claseDao: ClaseDao,
    private val eventoDao: EventoDao
) {
    private val prefs = context.getSharedPreferences("claselab_prefs", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true; prettyPrint = true }

    private val _themeState = MutableStateFlow(prefs.getString("theme", "dark") ?: "dark")
    val themeState = _themeState.asStateFlow()

    private val _bitrateState = MutableStateFlow(prefs.getInt("bitrate", 48000))
    val bitrateState = _bitrateState.asStateFlow()

    private val _apiKey = MutableStateFlow(prefs.getString("api_key", "") ?: "")
    val apiKey = _apiKey.asStateFlow()

    val allClases: Flow<List<ClaseEntity>> = claseDao.getAllClases()
    val allEventos: Flow<List<EventoEntity>> = eventoDao.getAllEventos()

    suspend fun saveEvento(evento: EventoEntity) = withContext(Dispatchers.IO) {
        eventoDao.insertOrUpdate(evento)
    }

    suspend fun deleteEvento(id: String) = withContext(Dispatchers.IO) {
        eventoDao.deleteById(id)
    }

    fun getClaseById(id: String): Flow<ClaseEntity?> = claseDao.getClaseById(id)

    suspend fun getClaseByIdSync(id: String): ClaseEntity? = claseDao.getClaseByIdSync(id)

    suspend fun saveClase(clase: ClaseEntity) = withContext(Dispatchers.IO) {
        claseDao.insertOrUpdate(clase)
    }

    suspend fun deleteClase(clase: ClaseEntity) = withContext(Dispatchers.IO) {
        clase.audioPath?.let { path ->
            val file = File(path)
            if (file.exists()) file.delete()
        }
        claseDao.deleteById(clase.id)
    }

    fun setTheme(theme: String) {
        prefs.edit().putString("theme", theme).apply()
        _themeState.value = theme
    }

    fun setBitrate(bitrate: Int) {
        prefs.edit().putInt("bitrate", bitrate).apply()
        _bitrateState.value = bitrate
    }

    fun setStudyStreak(value: Int) {
        prefs.edit().putInt("study_streak", value).apply()
    }

    fun getStudyStreak(): Int = prefs.getInt("study_streak", 0)

    fun setApiKey(key: String) {
        prefs.edit().putString("api_key", key.trim()).apply()
        _apiKey.value = key.trim()
    }

    fun isOnboarded(): Boolean = prefs.getBoolean("onboarded", false)

    fun setOnboarded(value: Boolean) {
        prefs.edit().putBoolean("onboarded", value).apply()
    }

    // Draft management
    fun saveDraft(draft: DraftRecording) {
        val s = json.encodeToString(draft)
        prefs.edit().putString("draft_recording", s).apply()
    }

    fun getDraft(): DraftRecording? {
        val s = prefs.getString("draft_recording", null) ?: return null
        return try {
            val d = json.decodeFromString<DraftRecording>(s)
            val file = File(d.filePath)
            if (file.exists() && file.length() > 0) d else null
        } catch (_: Exception) {
            null
        }
    }

    fun clearDraft() {
        prefs.edit().remove("draft_recording").apply()
    }

    // Audio import
    suspend fun importAudioUri(uri: Uri): ClaseEntity = withContext(Dispatchers.IO) {
        val audioDir = File(context.filesDir, "audio").apply { mkdirs() }
        val ext = "m4a"
        val destFile = File(audioDir, "imported_${System.currentTimeMillis()}.$ext")

        context.contentResolver.openInputStream(uri)?.use { input ->
            destFile.outputStream().use { output ->
                input.copyTo(output)
            }
        }

        var durationMs = 0L
        try {
            val retriever = MediaMetadataRetriever()
            retriever.setDataSource(destFile.absolutePath)
            val dur = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
            durationMs = dur?.toLongOrNull() ?: 0L
            retriever.release()
        } catch (_: Exception) {}

        val now = System.currentTimeMillis()
        val titleFormat = SimpleDateFormat("d MMM · HH:mm", Locale("es"))
        val title = "Audio importado ${titleFormat.format(Date(now))}"

        val entity = ClaseEntity(
            id = "c$now",
            titulo = title,
            fecha = now,
            duracion = durationMs,
            audioPath = destFile.absolutePath,
            estado = "grabada"
        )
        claseDao.insertOrUpdate(entity)
        entity
    }

    // Backup
    suspend fun exportBackupJson(clases: List<ClaseEntity>): String = withContext(Dispatchers.IO) {
        val payload = BackupPayload(
            app = "claselab",
            version = 2,
            fecha = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.ROOT).format(Date()),
            clases = clases.map { it.copy(audioPath = null, audioSegments = emptyList()) }
        )
        json.encodeToString(payload)
    }

    suspend fun importBackupJson(jsonString: String): Int = withContext(Dispatchers.IO) {
        val payload = json.decodeFromString<BackupPayload>(jsonString)
        if (payload.app != "claselab") throw IllegalArgumentException("Archivo de respaldo no compatible")
        var count = 0
        for (clase in payload.clases) {
            val existing = claseDao.getClaseByIdSync(clase.id)
            if (existing == null) {
                claseDao.insertOrUpdate(clase)
                count++
            }
        }
        count
    }

    fun calculateStorageBytes(): Long {
        var bytes = 0L
        val audioDir = File(context.filesDir, "audio")
        if (audioDir.exists()) {
            audioDir.walkTopDown().forEach { file ->
                if (file.isFile) bytes += file.length()
            }
        }
        return bytes
    }
}
