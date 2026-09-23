package com.example.claselab.data.audio

import android.content.Context
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.os.Build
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

data class PlayerState(
    val isPlaying: Boolean = false,
    val currentPositionMs: Long = 0L,
    val durationMs: Long = 0L,
    val speed: Float = 1.0f,
    val currentSource: String? = null
)

class AudioPlayerManager(private val context: Context) {
    private var mediaPlayer: MediaPlayer? = null
    private var progressJob: Job? = null
    private val scope = CoroutineScope(Dispatchers.Main)

    private val _state = MutableStateFlow(PlayerState())
    val state: StateFlow<PlayerState> = _state.asStateFlow()

    fun playOrPause(filePath: String) {
        if (_state.value.currentSource == filePath && mediaPlayer != null) {
            if (mediaPlayer?.isPlaying == true) {
                mediaPlayer?.pause()
                _state.value = _state.value.copy(isPlaying = false)
            } else {
                mediaPlayer?.start()
                applySpeed(_state.value.speed)
                _state.value = _state.value.copy(isPlaying = true)
                startProgressTracker()
            }
        } else {
            startNewAudio(filePath)
        }
    }

    private fun startNewAudio(filePath: String) {
        release()
        val file = File(filePath)
        if (!file.exists()) return

        try {
            val player = MediaPlayer().apply {
                setDataSource(filePath)
                prepare()
                setOnCompletionListener {
                    _state.value = _state.value.copy(
                        isPlaying = false,
                        currentPositionMs = duration.toLong()
                    )
                }
            }
            mediaPlayer = player
            applySpeed(_state.value.speed)
            player.start()

            _state.value = _state.value.copy(
                isPlaying = true,
                currentPositionMs = 0L,
                durationMs = player.duration.toLong(),
                currentSource = filePath
            )
            startProgressTracker()
        } catch (e: Exception) {
            e.printStackTrace()
            release()
        }
    }

    fun seekTo(positionMs: Long) {
        mediaPlayer?.let { player ->
            val target = positionMs.coerceIn(0L, player.duration.toLong()).toInt()
            player.seekTo(target)
            _state.value = _state.value.copy(currentPositionMs = target.toLong())
        }
    }

    fun cycleSpeed(): Float {
        val speeds = listOf(1.0f, 1.25f, 1.5f, 2.0f)
        val current = _state.value.speed
        val nextIdx = (speeds.indexOf(current) + 1) % speeds.size
        val nextSpeed = speeds[nextIdx]
        setSpeed(nextSpeed)
        return nextSpeed
    }

    fun setSpeed(speed: Float) {
        _state.value = _state.value.copy(speed = speed)
        applySpeed(speed)
    }

    private fun applySpeed(speed: Float) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                mediaPlayer?.let { player ->
                    if (player.isPlaying) {
                        player.playbackParams = player.playbackParams.setSpeed(speed)
                    } else {
                        val params = PlaybackParams()
                        params.speed = speed
                        player.playbackParams = params
                        player.pause()
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun startProgressTracker() {
        progressJob?.cancel()
        progressJob = scope.launch {
            while (isActive && mediaPlayer != null) {
                mediaPlayer?.let { player ->
                    if (player.isPlaying) {
                        _state.value = _state.value.copy(
                            currentPositionMs = player.currentPosition.toLong(),
                            durationMs = player.duration.toLong()
                        )
                    }
                }
                delay(200)
            }
        }
    }

    fun stop() {
        mediaPlayer?.stop()
        _state.value = _state.value.copy(isPlaying = false, currentPositionMs = 0L)
    }

    fun release() {
        progressJob?.cancel()
        progressJob = null
        try {
            mediaPlayer?.apply {
                if (isPlaying) stop()
                reset()
                release()
            }
        } catch (_: Exception) {}
        mediaPlayer = null
        _state.value = PlayerState(speed = _state.value.speed)
    }
}
