package com.example.claselab.data.audio

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import com.example.claselab.data.model.MarcaModel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.File

data class RecordingState(
    val isRecording: Boolean = false,
    val isPaused: Boolean = false,
    val elapsedMs: Long = 0L,
    val amplitudeNormalized: Float = 0f,
    val marcas: List<MarcaModel> = emptyList(),
    val currentFilePath: String? = null,
    val segmentIndex: Int = 1
)

class AudioRecorderManager(private val context: Context) {
    private var mediaRecorder: MediaRecorder? = null
    private var currentFile: File? = null
    private var timerJob: Job? = null
    private val scope = CoroutineScope(Dispatchers.Main)

    private var startTimeMs: Long = 0L
    private var accumulatedMs: Long = 0L
    private var lastResumeTimeMs: Long = 0L
    private val currentMarcas = mutableListOf<MarcaModel>()

    private val _state = MutableStateFlow(RecordingState())
    val state: StateFlow<RecordingState> = _state.asStateFlow()

    fun startRecording(bitrate: Int = 48000, existingDraftFile: File? = null, initialElapsedMs: Long = 0L, initialMarcas: List<MarcaModel> = emptyList()): Boolean {
        if (_state.value.isRecording) return false

        try {
            val audioDir = File(context.filesDir, "audio").apply { mkdirs() }
            val file = existingDraftFile ?: File(audioDir, "clase_${System.currentTimeMillis()}.m4a")
            currentFile = file

            accumulatedMs = initialElapsedMs
            currentMarcas.clear()
            currentMarcas.addAll(initialMarcas)

            val recorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }

            recorder.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioEncodingBitRate(bitrate)
                setAudioSamplingRate(44100)
                setOutputFile(file.absolutePath)
                prepare()
                start()
            }

            mediaRecorder = recorder
            startTimeMs = SystemClock.elapsedRealtime()
            lastResumeTimeMs = startTimeMs

            _state.value = RecordingState(
                isRecording = true,
                isPaused = false,
                elapsedMs = accumulatedMs,
                amplitudeNormalized = 0f,
                marcas = currentMarcas.toList(),
                currentFilePath = file.absolutePath
            )

            startTimer()
            return true
        } catch (e: Exception) {
            e.printStackTrace()
            cleanup()
            return false
        }
    }

    private fun startTimer() {
        timerJob?.cancel()
        timerJob = scope.launch {
            while (isActive && _state.value.isRecording) {
                if (!_state.value.isPaused) {
                    val now = SystemClock.elapsedRealtime()
                    val currentPeriod = now - lastResumeTimeMs
                    val total = accumulatedMs + currentPeriod

                    var amp = 0f
                    try {
                        val maxAmp = mediaRecorder?.maxAmplitude ?: 0
                        amp = (maxAmp / 32767f).coerceIn(0f, 1f)
                    } catch (_: Exception) {}

                    _state.value = _state.value.copy(
                        elapsedMs = total,
                        amplitudeNormalized = amp
                    )
                }
                delay(100)
            }
        }
    }

    fun pauseRecording(): Boolean {
        if (!_state.value.isRecording || _state.value.isPaused) return false
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                mediaRecorder?.pause()
                val now = SystemClock.elapsedRealtime()
                accumulatedMs += (now - lastResumeTimeMs)
                _state.value = _state.value.copy(isPaused = true, amplitudeNormalized = 0f)
                return true
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
        return false
    }

    fun resumeRecording(): Boolean {
        if (!_state.value.isRecording || !_state.value.isPaused) return false
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                mediaRecorder?.resume()
                lastResumeTimeMs = SystemClock.elapsedRealtime()
                _state.value = _state.value.copy(isPaused = false)
                return true
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
        return false
    }

    fun addMarca(): MarcaModel? {
        if (!_state.value.isRecording) return null
        val currentT = _state.value.elapsedMs
        val marca = MarcaModel(
            seg = 1,
            t = currentT,
            label = "Marca ${currentMarcas.size + 1}"
        )
        currentMarcas.add(marca)
        _state.value = _state.value.copy(marcas = currentMarcas.toList())
        return marca
    }

    fun stopRecording(): Pair<File?, Long> {
        val totalMs = _state.value.elapsedMs
        val file = currentFile

        cleanup()

        _state.value = RecordingState()
        return Pair(file, totalMs)
    }

    private fun cleanup() {
        timerJob?.cancel()
        timerJob = null
        try {
            mediaRecorder?.apply {
                try { stop() } catch (_: Exception) {}
                reset()
                release()
            }
        } catch (_: Exception) {}
        mediaRecorder = null
    }
}
