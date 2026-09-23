package com.example.claselab.ui.screens

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.claselab.ui.components.fmtDur
import com.example.claselab.ui.components.fmtReloj
import com.example.claselab.ui.theme.DangerRed
import com.example.claselab.ui.theme.IndigoPrimary
import com.example.claselab.ui.theme.VioletAccent
import com.example.claselab.ui.theme.WarningAmber
import com.example.claselab.ui.viewmodel.ClaseLabViewModel

@Composable
fun RecorderScreen(
    viewModel: ClaseLabViewModel,
    onNavigateToSettings: () -> Unit,
    modifier: Modifier = Modifier
) {
    val recordingState by viewModel.recordingState.collectAsState()
    val draft by viewModel.draft.collectAsState()
    val onboarded by viewModel.onboarded.collectAsState()

    val scrollState = rememberScrollState()

    val infiniteTransition = rememberInfiniteTransition(label = "pulse")
    val pulseScale by infiniteTransition.animateFloat(
        initialValue = 1f,
        targetValue = 1.15f,
        animationSpec = infiniteRepeatable(
            animation = tween(1000),
            repeatMode = RepeatMode.Reverse
        ),
        label = "scale"
    )

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(scrollState)
            .padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // Onboarding Card
        if (!onboarded) {
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 16.dp),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(
                    containerColor = VioletAccent.copy(alpha = 0.12f)
                ),
                border = androidx.compose.foundation.BorderStroke(1.dp, VioletAccent.copy(alpha = 0.35f))
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(text = "👋", fontSize = 28.sp)
                        IconButton(
                            onClick = { viewModel.dismissOnboarding() },
                            modifier = Modifier.size(28.dp)
                        ) {
                            Icon(Icons.Default.Close, contentDescription = "Cerrar", modifier = Modifier.size(18.dp))
                        }
                    }
                    Text(
                        text = "¡Bienvenido a ClaseLab!",
                        fontWeight = FontWeight.Bold,
                        fontSize = 17.sp,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "1. Graba tu clase con un toque.\n2. Genera transcripción + material de estudio con IA.\n3. Practica con quiz y flashcards.",
                        fontSize = 13.5.sp,
                        lineHeight = 20.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(14.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(
                            onClick = {
                                viewModel.dismissOnboarding()
                                onNavigateToSettings()
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = IndigoPrimary),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Text("🔑 Configurar IA", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = { viewModel.dismissOnboarding() },
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Text("Empezar", fontSize = 13.sp)
                        }
                    }
                }
            }
        }

        // Draft Card
        if (draft != null && !recordingState.isRecording) {
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 16.dp),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(
                    containerColor = WarningAmber.copy(alpha = 0.12f)
                ),
                border = androidx.compose.foundation.BorderStroke(1.dp, WarningAmber.copy(alpha = 0.5f))
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "⏸️ Grabación sin terminar",
                        fontWeight = FontWeight.Bold,
                        fontSize = 16.sp,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = "${fmtDur(draft!!.elapsedMs)} grabadas · ${draft!!.marcas.size} marca(s)",
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Button(
                            onClick = { viewModel.continueDraft() },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = IndigoPrimary)
                        ) {
                            Text("▶️ Continuar", fontWeight = FontWeight.Bold)
                        }
                        Button(
                            onClick = { viewModel.discardDraft() },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = DangerRed)
                        ) {
                            Text("🗑️ Descartar", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }

        // Main Recorder Card
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(22.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(28.dp, 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                // Record Button
                Box(
                    modifier = Modifier.size(140.dp),
                    contentAlignment = Alignment.Center
                ) {
                    if (recordingState.isRecording && !recordingState.isPaused) {
                        Box(
                            modifier = Modifier
                                .size(140.dp)
                                .scale(pulseScale)
                                .clip(CircleShape)
                                .background(DangerRed.copy(alpha = 0.25f))
                        )
                    }

                    val buttonBrush = when {
                        recordingState.isRecording && !recordingState.isPaused ->
                            Brush.linearGradient(listOf(Color(0xFFDC2626), Color(0xFFF87171)))
                        recordingState.isRecording && recordingState.isPaused ->
                            Brush.linearGradient(listOf(Color(0xFFF59E0B), Color(0xFFFBBF24)))
                        else ->
                            Brush.linearGradient(listOf(IndigoPrimary, VioletAccent))
                    }

                    Box(
                        modifier = Modifier
                            .size(120.dp)
                            .clip(CircleShape)
                            .background(buttonBrush)
                            .clickable {
                                if (!recordingState.isRecording) {
                                    viewModel.startRecording()
                                } else {
                                    viewModel.togglePauseRecording()
                                }
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        val emoji = when {
                            !recordingState.isRecording -> "🎙️"
                            recordingState.isPaused -> "▶️"
                            else -> "⏸️"
                        }
                        Text(text = emoji, fontSize = 46.sp)
                    }
                }

                Spacer(modifier = Modifier.height(16.dp))

                // Timer
                Text(
                    text = fmtReloj(recordingState.elapsedMs),
                    fontSize = 38.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = MaterialTheme.colorScheme.onBackground
                )

                Spacer(modifier = Modifier.height(4.dp))

                // Status Text
                val statusText = when {
                    !recordingState.isRecording -> "Toca el micrófono para empezar"
                    recordingState.isPaused -> "⏸️ En pausa"
                    else -> "Grabando clase…"
                }
                Text(
                    text = statusText,
                    fontSize = 13.5.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )

                // Sound level visualizer
                if (recordingState.isRecording) {
                    Spacer(modifier = Modifier.height(14.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(0.85f)
                            .height(8.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(recordingState.amplitudeNormalized.coerceIn(0.05f, 1f))
                                .height(8.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(
                                    Brush.horizontalGradient(
                                        listOf(Color(0xFF22C55E), Color(0xFFF59E0B), Color(0xFFEF4444))
                                    )
                                )
                        )
                    }
                }

                // Action buttons during recording
                if (recordingState.isRecording) {
                    Spacer(modifier = Modifier.height(20.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedButton(
                            onClick = { viewModel.togglePauseRecording() },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Text(if (recordingState.isPaused) "▶️ Reanudar" else "⏸️ Pausar", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }

                        Button(
                            onClick = { viewModel.addBookmark() },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = VioletAccent)
                        ) {
                            Text("🔖 Marcar", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }

                        Button(
                            onClick = { viewModel.stopRecording() },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = DangerRed)
                        ) {
                            Text("⏹️ Terminar", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }

                    if (recordingState.marcas.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(
                            text = "🔖 ${recordingState.marcas.size} marca(s) guardada(s)",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(18.dp))

        // Tips Card
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.3f))
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Text(
                    text = "💡 Consejos de grabación",
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp,
                    color = MaterialTheme.colorScheme.onBackground
                )
                Spacer(modifier = Modifier.height(10.dp))
                val tips = listOf(
                    "Ubica el teléfono sobre la mesa frente al profesor para audio claro.",
                    "Toca 🔖 Marcar durante la grabación para señalar momentos clave de examen.",
                    "Si sales de la app, el borrador se guarda para continuar al volver.",
                    "Al finalizar la grabación, toca Transcribir y luego Generar estudio con IA."
                )
                tips.forEach { tip ->
                    Row(modifier = Modifier.padding(vertical = 3.dp)) {
                        Text(text = "• ", color = IndigoPrimary, fontWeight = FontWeight.Bold)
                        Text(text = tip, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, lineHeight = 18.sp)
                    }
                }
            }
        }
    }
}
