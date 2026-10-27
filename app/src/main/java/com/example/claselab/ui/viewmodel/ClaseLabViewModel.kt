package com.example.claselab.ui.viewmodel

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.claselab.data.ai.GeminiAiService
import com.example.claselab.data.audio.AudioPlayerManager
import com.example.claselab.data.audio.AudioRecorderManager
import com.example.claselab.data.audio.PlayerState
import com.example.claselab.data.audio.RecordingState
import com.example.claselab.data.local.AppDatabase
import com.example.claselab.data.model.ClaseEntity
import com.example.claselab.data.model.EventoEntity
import com.example.claselab.data.model.NotaPropiaModel
import com.example.claselab.data.model.QuizIntentoModel
import com.example.claselab.data.repository.ClaseRepository
import com.example.claselab.data.repository.DraftRecording
import com.example.claselab.notifications.AgendaNotifier
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class ClaseLabViewModel(application: Application) : AndroidViewModel(application) {
    private val database = AppDatabase.getDatabase(application)
    private val repository = ClaseRepository(application, database.claseDao(), database.eventoDao())
    val recorder = AudioRecorderManager(application)
    val player = AudioPlayerManager(application)
    private val aiService = GeminiAiService()

    val recordingState: StateFlow<RecordingState> = recorder.state
    val playerState: StateFlow<PlayerState> = player.state

    val theme: StateFlow<String> = repository.themeState
    val bitrate: StateFlow<Int> = repository.bitrateState
    val apiKey: StateFlow<String> = repository.apiKey

    private val _onboarded = MutableStateFlow(repository.isOnboarded())
    val onboarded: StateFlow<Boolean> = _onboarded.asStateFlow()

    private val _draft = MutableStateFlow<DraftRecording?>(repository.getDraft())
    val draft: StateFlow<DraftRecording?> = _draft.asStateFlow()

    val allClases: StateFlow<List<ClaseEntity>> = repository.allClases
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val allEventos: StateFlow<List<EventoEntity>> = repository.allEventos
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private val _selectedClaseId = MutableStateFlow<String?>(null)
    val selectedClaseId: StateFlow<String?> = _selectedClaseId.asStateFlow()

    val selectedClase: StateFlow<ClaseEntity?> = combine(allClases, _selectedClaseId) { list, id ->
        list.find { it.id == id }
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

    val searchQuery = MutableStateFlow("")
    val filterMateria = MutableStateFlow<String?>(null) // null = all, "__fav__" = favs, "m:Name"

    val filteredClases: StateFlow<List<ClaseEntity>> = combine(allClases, searchQuery, filterMateria) { list, query, filter ->
        var res = list
        if (filter == "__fav__") {
            res = res.filter { it.favorito }
        } else if (filter?.startsWith("m:") == true) {
            val mat = filter.removePrefix("m:")
            res = res.filter { it.materia.equals(mat, ignoreCase = true) }
        }

        if (query.isNotBlank()) {
            val q = query.trim().lowercase(Locale.ROOT)
            res = res.filter {
                it.titulo.lowercase(Locale.ROOT).contains(q) ||
                it.materia.lowercase(Locale.ROOT).contains(q) ||
                it.transcripcion.lowercase(Locale.ROOT).contains(q)
            }
        }
        res
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    private val _toastEvent = MutableSharedFlow<String>()
    val toastEvent: SharedFlow<String> = _toastEvent.asSharedFlow()

    private val _isTranscribing = MutableStateFlow(false)
    val isTranscribing: StateFlow<Boolean> = _isTranscribing.asStateFlow()

    private val _isGeneratingStudy = MutableStateFlow(false)
    val isGeneratingStudy: StateFlow<Boolean> = _isGeneratingStudy.asStateFlow()

    private val _aiStatusMessage = MutableStateFlow("")
    val aiStatusMessage: StateFlow<String> = _aiStatusMessage.asStateFlow()

    val activeDetailTab = MutableStateFlow("transcripcion")

    init {
        // Periodically refresh draft if recording
        viewModelScope.launch {
            recorder.state.collect { rState ->
                if (rState.isRecording && rState.currentFilePath != null) {
                    val d = DraftRecording(
                        filePath = rState.currentFilePath,
                        elapsedMs = rState.elapsedMs,
                        marcas = rState.marcas
                    )
                    repository.saveDraft(d)
                    _draft.value = d
                }
            }
        }
    }

    fun dismissOnboarding() {
        repository.setOnboarded(true)
        _onboarded.value = true
    }

    fun startRecording() {
        val success = recorder.startRecording(bitrate = bitrate.value)
        if (success) {
            viewModelScope.launch { _toastEvent.emit("Grabando… 🎙️") }
        } else {
            viewModelScope.launch { _toastEvent.emit("Error al iniciar grabación. Revisa permisos.") }
        }
    }

    fun togglePauseRecording() {
        val state = recorder.state.value
        if (!state.isRecording) return
        if (state.isPaused) {
            recorder.resumeRecording()
            viewModelScope.launch { _toastEvent.emit("Grabación reanudada ▶️") }
        } else {
            recorder.pauseRecording()
            viewModelScope.launch { _toastEvent.emit("Grabación en pausa ⏸️") }
        }
    }

    fun addBookmark() {
        val marca = recorder.addMarca()
        if (marca != null) {
            viewModelScope.launch { _toastEvent.emit("🔖 Marca guardada") }
        }
    }

    fun stopRecording() {
        val marcasGuardadas = recorder.state.value.marcas.toList()
        val (file, duration) = recorder.stopRecording()
        repository.clearDraft()
        _draft.value = null

        if (file == null || !file.exists() || duration < 1500) {
            file?.delete()
            viewModelScope.launch { _toastEvent.emit("Grabación demasiado corta, no se guardó.") }
            return
        }

        viewModelScope.launch {
            val now = System.currentTimeMillis()
            val format = SimpleDateFormat("d MMM · HH:mm", Locale("es"))
            val title = "Clase ${format.format(Date(now))}"

            val entity = ClaseEntity(
                id = "c$now",
                titulo = title,
                fecha = now,
                duracion = duration,
                audioPath = file.absolutePath,
                marcas = marcasGuardadas,
                estado = "grabada"
            )
            repository.saveClase(entity)
            _selectedClaseId.value = entity.id
            _toastEvent.emit("Clase guardada ✓")
        }
    }

    fun continueDraft() {
        val d = _draft.value ?: return
        val file = File(d.filePath)
        if (!file.exists()) {
            discardDraft()
            return
        }
        val success = recorder.startRecording(
            bitrate = bitrate.value,
            existingDraftFile = file,
            initialElapsedMs = d.elapsedMs,
            initialMarcas = d.marcas
        )
        if (success) {
            viewModelScope.launch { _toastEvent.emit("Grabación reanudada ▶️") }
        }
    }

    fun discardDraft() {
        val d = _draft.value
        d?.filePath?.let { path ->
            val f = File(path)
            if (f.exists()) f.delete()
        }
        repository.clearDraft()
        _draft.value = null
        viewModelScope.launch { _toastEvent.emit("Borrador descartado") }
    }

    fun selectClase(id: String?) {
        _selectedClaseId.value = id
        player.release()
    }

    fun toggleFavorite(clase: ClaseEntity) {
        viewModelScope.launch {
            val updated = clase.copy(favorito = !clase.favorito)
            repository.saveClase(updated)
        }
    }

    fun renameClase(clase: ClaseEntity, newTitle: String) {
        if (newTitle.isBlank()) return
        viewModelScope.launch {
            repository.saveClase(clase.copy(titulo = newTitle.trim()))
            _toastEvent.emit("Título actualizado")
        }
    }

    fun updateMateria(clase: ClaseEntity, newMateria: String) {
        viewModelScope.launch {
            repository.saveClase(clase.copy(materia = newMateria.trim()))
            _toastEvent.emit("Materia guardada")
        }
    }

    fun addNota(clase: ClaseEntity, texto: String, posicionMs: Long = 0L, adjuntos: List<String> = emptyList()) {
        if (texto.isBlank() && adjuntos.isEmpty()) return
        viewModelScope.launch {
            val nota = NotaPropiaModel(
                id = "n${System.currentTimeMillis()}",
                texto = texto.trim(),
                t = posicionMs.coerceAtLeast(0L),
                adjuntos = adjuntos
            )
            repository.saveClase(clase.copy(notasPropias = clase.notasPropias + nota))
            _toastEvent.emit("Nota guardada ✓")
        }
    }

    fun updateNota(clase: ClaseEntity, notaId: String, texto: String) {
        if (texto.isBlank()) return
        viewModelScope.launch {
            repository.saveClase(
                clase.copy(notasPropias = clase.notasPropias.map {
                    if (it.id == notaId) it.copy(texto = texto.trim()) else it
                })
            )
            _toastEvent.emit("Nota actualizada")
        }
    }

    fun deleteNota(clase: ClaseEntity, notaId: String) {
        viewModelScope.launch {
            repository.saveClase(clase.copy(notasPropias = clase.notasPropias.filterNot { it.id == notaId }))
        }
    }

    fun addEvento(titulo: String, fecha: Long, tipo: String, materia: String, notas: String) {
        if (titulo.isBlank()) return
        viewModelScope.launch {
            val evento = EventoEntity(
                id = "e${System.currentTimeMillis()}",
                titulo = titulo.trim(),
                fecha = fecha,
                tipo = tipo,
                materia = materia.trim(),
                notas = notas.trim()
            )
            repository.saveEvento(evento)
            AgendaNotifier.schedule(getApplication(), evento)
            _toastEvent.emit("Evento guardado ✓")
        }
    }

    fun toggleEvento(evento: EventoEntity) {
        viewModelScope.launch {
            val actualizado = evento.copy(completado = !evento.completado)
            repository.saveEvento(actualizado)
            if (actualizado.completado) {
                AgendaNotifier.cancel(getApplication(), evento.id)
            } else {
                AgendaNotifier.schedule(getApplication(), actualizado)
            }
        }
    }

    fun deleteEvento(evento: EventoEntity) {
        viewModelScope.launch {
            repository.deleteEvento(evento.id)
            AgendaNotifier.cancel(getApplication(), evento.id)
        }
    }

    fun programarRepaso(clase: ClaseEntity, dias: Int = 1) {
        viewModelScope.launch {
            val diasSeguro = dias.coerceIn(1, 60)
            repository.saveClase(
                clase.copy(
                    ultimoRepaso = System.currentTimeMillis(),
                    proximoRepaso = System.currentTimeMillis() + diasSeguro * 86_400_000L,
                    intervaloDias = diasSeguro
                )
            )
            _toastEvent.emit("Repaso programado para dentro de $diasSeguro días")
        }
    }

    fun completarRepaso(clase: ClaseEntity) {
        viewModelScope.launch {
            val dias = when {
                clase.intervaloDias <= 0 -> 1
                clase.intervaloDias < 3 -> 3
                clase.intervaloDias < 7 -> 7
                else -> (clase.intervaloDias * 2).coerceAtMost(60)
            }
            repository.saveClase(
                clase.copy(
                    ultimoRepaso = System.currentTimeMillis(),
                    proximoRepaso = System.currentTimeMillis() + dias * 86_400_000L,
                    intervaloDias = dias,
                    repasosCompletados = clase.repasosCompletados + 1
                )
            )
            repository.setStudyStreak(repository.getStudyStreak() + 1)
            _toastEvent.emit("Repaso completado ✓")
        }
    }

    fun deleteClase(clase: ClaseEntity) {
        viewModelScope.launch {
            player.release()
            repository.deleteClase(clase)
            if (_selectedClaseId.value == clase.id) {
                _selectedClaseId.value = null
            }
            _toastEvent.emit("Clase eliminada")
        }
    }

    fun importAudio(uri: Uri) {
        viewModelScope.launch {
            try {
                val clase = repository.importAudioUri(uri)
                _selectedClaseId.value = clase.id
                _toastEvent.emit("Audio importado ✓")
            } catch (e: Exception) {
                _toastEvent.emit("Error importando audio: ${e.message}")
            }
        }
    }

    fun playAudio(path: String) {
        player.playOrPause(path)
    }

    fun seekPlayer(posMs: Long) {
        player.seekTo(posMs)
    }

    fun cyclePlayerSpeed() {
        player.cycleSpeed()
    }

    fun transcribeCurrentClase() {
        val clase = selectedClase.value ?: return
        val audioPath = clase.audioPath
        if (audioPath == null || !File(audioPath).exists()) {
            viewModelScope.launch { _toastEvent.emit("No se encontró el archivo de audio para transcribir.") }
            return
        }

        viewModelScope.launch {
            _isTranscribing.value = true
            _aiStatusMessage.value = "Transcribiendo audio de la clase con IA…"
            try {
                val transcript = aiService.transcribeAudio(
                    audioFile = File(audioPath),
                    customKey = apiKey.value,
                    materia = clase.materia
                )
                val wordCount = transcript.split("\\s+".toRegex()).filter { it.isNotBlank() }.size
                val updated = clase.copy(
                    transcripcion = transcript,
                    estado = if (clase.resumen.isNotBlank()) "estudio" else "transcrita"
                )
                repository.saveClase(updated)
                _toastEvent.emit("Transcripción completa ($wordCount palabras) ✓")
            } catch (e: Exception) {
                _toastEvent.emit("Error al transcribir: ${e.message}")
            } finally {
                _isTranscribing.value = false
                _aiStatusMessage.value = ""
            }
        }
    }

    fun generateStudyForCurrentClase(tema: String) {
        val clase = selectedClase.value ?: return
        if (clase.transcripcion.isBlank()) {
            viewModelScope.launch { _toastEvent.emit("Primero transcribe la clase.") }
            return
        }

        viewModelScope.launch {
            _isGeneratingStudy.value = true
            _aiStatusMessage.value = "Generando resumen, notas, quiz y flashcards…"
            try {
                val study = aiService.generateStudyMaterial(
                    transcription = clase.transcripcion,
                    tema = tema,
                    materia = clase.materia,
                    customKey = apiKey.value
                )
                val updated = clase.copy(
                    resumen = study.resumen,
                    puntosClave = study.puntosClave,
                    conceptos = study.conceptos,
                    notasMd = study.notasMd,
                    quiz = study.quiz,
                    flashcards = study.flashcards,
                    preguntasExamen = study.preguntasExamen,
                    erroresComunes = study.erroresComunes,
                    estado = "estudio"
                )
                repository.saveClase(updated)
                activeDetailTab.value = "resumen"
                _toastEvent.emit("Material de estudio listo ✓")
            } catch (e: Exception) {
                _toastEvent.emit("Error al generar estudio: ${e.message}")
            } finally {
                _isGeneratingStudy.value = false
                _aiStatusMessage.value = ""
            }
        }
    }

    fun recordQuizAttempt(claseId: String, correct: Int, total: Int) {
        viewModelScope.launch {
            val clase = repository.getClaseByIdSync(claseId) ?: return@launch
            val nowStr = SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.ROOT).format(Date())
            val attempt = QuizIntentoModel(fecha = nowStr, bien = correct, total = total)
            val updatedHistory = clase.quizHistorial + attempt
            val best = maxOf(clase.quizMejor ?: 0, correct)
            val ratio = if (total > 0) correct.toFloat() / total else 0f
            val dias = when {
                ratio >= 0.9f -> 7
                ratio >= 0.7f -> 3
                else -> 1
            }
            repository.saveClase(
                clase.copy(
                    quizMejor = best,
                    quizHistorial = updatedHistory,
                    ultimoRepaso = System.currentTimeMillis(),
                    proximoRepaso = System.currentTimeMillis() + dias * 86_400_000L,
                    intervaloDias = dias,
                    repasosCompletados = clase.repasosCompletados + 1
                )
            )
            repository.setStudyStreak(repository.getStudyStreak() + 1)
        }
    }

    fun toggleFlashcardMastered(claseId: String, cardIndex: Int, mastered: Boolean) {
        viewModelScope.launch {
            val clase = repository.getClaseByIdSync(claseId) ?: return@launch
            val set = clase.tarjetasSabidas.toMutableSet()
            if (mastered) set.add(cardIndex) else set.remove(cardIndex)
            repository.saveClase(clase.copy(tarjetasSabidas = set.toList()))
        }
    }

    fun resetFlashcards(claseId: String) {
        viewModelScope.launch {
            val clase = repository.getClaseByIdSync(claseId) ?: return@launch
            repository.saveClase(clase.copy(tarjetasSabidas = emptyList()))
        }
    }

    fun setTheme(theme: String) {
        repository.setTheme(theme)
    }

    fun setBitrate(bitrate: Int) {
        repository.setBitrate(bitrate)
    }

    fun setApiKey(key: String) {
        repository.setApiKey(key)
        viewModelScope.launch { _toastEvent.emit("Clave guardada ✓") }
    }

    fun clearApiKey() {
        repository.setApiKey("")
        viewModelScope.launch { _toastEvent.emit("Clave borrada") }
    }

    suspend fun exportBackup(): String {
        return repository.exportBackupJson(allClases.value)
    }

    suspend fun importBackup(jsonString: String): Int {
        return repository.importBackupJson(jsonString)
    }

    fun getStorageMb(): String {
        val bytes = repository.calculateStorageBytes()
        return String.format(Locale.ROOT, "%.1f", bytes / (1024.0 * 1024.0))
    }

    override fun onCleared() {
        super.onCleared()
        player.release()
    }
}
