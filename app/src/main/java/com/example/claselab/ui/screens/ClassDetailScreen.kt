package com.example.claselab.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Flip
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.claselab.data.model.ClaseEntity
import com.example.claselab.data.model.NotaPropiaModel
import com.example.claselab.ui.components.fmtDur
import com.example.claselab.ui.components.fmtFecha
import com.example.claselab.ui.components.fmtReloj
import com.example.claselab.ui.theme.DangerRed
import com.example.claselab.ui.theme.IndigoPrimary
import com.example.claselab.ui.theme.SuccessGreen
import com.example.claselab.ui.theme.VioletAccent
import com.example.claselab.ui.theme.WarningAmber
import com.example.claselab.ui.viewmodel.ClaseLabViewModel
import java.io.File

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClassDetailScreen(
    viewModel: ClaseLabViewModel,
    onNavigateBack: () -> Unit,
    modifier: Modifier = Modifier
) {
    val clase by viewModel.selectedClase.collectAsState()
    val playerState by viewModel.playerState.collectAsState()
    val isTranscribing by viewModel.isTranscribing.collectAsState()
    val isGeneratingStudy by viewModel.isGeneratingStudy.collectAsState()
    val aiStatusMessage by viewModel.aiStatusMessage.collectAsState()
    val activeTab by viewModel.activeDetailTab.collectAsState()

    val context = LocalContext.current

    var showRenameDialog by remember { mutableStateOf(false) }
    var renameTitleInput by remember { mutableStateOf("") }

    var showDeleteDialog by remember { mutableStateOf(false) }

    var temaInput by remember { mutableStateOf("") }
    var materiaInput by remember { mutableStateOf(clase?.materia ?: "") }

    if (clase == null) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("No se encontró la clase.")
        }
        return
    }

    val currentClase = clase!!

    if (showRenameDialog) {
        AlertDialog(
            onDismissRequest = { showRenameDialog = false },
            title = { Text("Renombrar clase") },
            text = {
                OutlinedTextField(
                    value = renameTitleInput,
                    onValueChange = { renameTitleInput = it },
                    label = { Text("Título de la clase") },
                    singleLine = true
                )
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.renameClase(currentClase, renameTitleInput)
                    showRenameDialog = false
                }) {
                    Text("Guardar")
                }
            },
            dismissButton = {
                TextButton(onClick = { showRenameDialog = false }) {
                    Text("Cancelar")
                }
            }
        )
    }

    if (showDeleteDialog) {
        AlertDialog(
            onDismissRequest = { showDeleteDialog = false },
            title = { Text("¿Eliminar clase?") },
            text = { Text("Esta acción eliminará el audio grabado, la transcripción y todo el material de estudio generado.") },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.deleteClase(currentClase)
                        showDeleteDialog = false
                        onNavigateBack()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = DangerRed)
                ) {
                    Text("Eliminar")
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteDialog = false }) {
                    Text("Cancelar")
                }
            }
        )
    }

    Column(modifier = modifier.fillMaxSize()) {
        // Detail Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onNavigateBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Atrás")
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .clickable {
                        renameTitleInput = currentClase.titulo
                        showRenameDialog = true
                    }
                    .padding(horizontal = 4.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = currentClase.titulo,
                        fontWeight = FontWeight.Bold,
                        fontSize = 17.sp,
                        maxLines = 1,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Icon(
                        Icons.Default.Edit,
                        contentDescription = "Editar título",
                        modifier = Modifier.size(15.dp),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                Text(
                    text = "${fmtDur(currentClase.duracion)} · ${fmtFecha(currentClase.fecha)}",
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            IconButton(onClick = { viewModel.toggleFavorite(currentClase) }) {
                Icon(
                    imageVector = if (currentClase.favorito) Icons.Filled.Star else Icons.Outlined.StarBorder,
                    contentDescription = "Favorito",
                    tint = if (currentClase.favorito) WarningAmber else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            IconButton(onClick = { showDeleteDialog = true }) {
                Icon(
                    imageVector = Icons.Default.Delete,
                    contentDescription = "Eliminar clase",
                    tint = DangerRed
                )
            }
        }

        // Main scrollable content
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
        ) {
            // Audio Player (if audio exists)
            val audioPath = currentClase.audioPath
            if (audioPath != null && File(audioPath).exists()) {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 12.dp),
                    shape = RoundedCornerShape(18.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f))
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            val isPlaying = playerState.isPlaying && playerState.currentSource == audioPath
                            IconButton(
                                onClick = { viewModel.playAudio(audioPath) },
                                modifier = Modifier
                                    .size(46.dp)
                                    .clip(CircleShape)
                                    .background(IndigoPrimary)
                            ) {
                                Text(
                                    text = if (isPlaying) "⏸️" else "▶️",
                                    fontSize = 20.sp
                                )
                            }

                            Spacer(modifier = Modifier.width(12.dp))

                            Column(modifier = Modifier.weight(1f)) {
                                val currentPos = if (playerState.currentSource == audioPath) playerState.currentPositionMs else 0L
                                val totalDur = if (playerState.currentSource == audioPath && playerState.durationMs > 0)
                                    playerState.durationMs else currentClase.duracion

                                Slider(
                                    value = if (totalDur > 0) currentPos.toFloat() / totalDur else 0f,
                                    onValueChange = { frac ->
                                        viewModel.seekPlayer((frac * totalDur).toLong())
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                )

                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Text(
                                        text = fmtReloj(currentPos),
                                        fontSize = 11.5.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    Text(
                                        text = fmtReloj(totalDur),
                                        fontSize = 11.5.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }

                            Spacer(modifier = Modifier.width(8.dp))

                            OutlinedButton(
                                onClick = { viewModel.cyclePlayerSpeed() },
                                shape = RoundedCornerShape(8.dp),
                                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                            ) {
                                Text("${playerState.speed}x", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }

                        // Bookmark tags
                        if (currentClase.marcas.isNotEmpty()) {
                            Spacer(modifier = Modifier.height(8.dp))
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                currentClase.marcas.forEach { marca ->
                                    Surface(
                                        modifier = Modifier.clickable {
                                            viewModel.seekPlayer(marca.t)
                                        },
                                        shape = RoundedCornerShape(6.dp),
                                        color = VioletAccent.copy(alpha = 0.15f)
                                    ) {
                                        Text(
                                            text = "🔖 ${fmtReloj(marca.t)} ${marca.label}",
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Medium,
                                            color = VioletAccent,
                                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 3.dp)
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // AI Actions Card
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.35f))
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    // Inputs row for materia and focus
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        OutlinedTextField(
                            value = materiaInput,
                            onValueChange = {
                                materiaInput = it
                                viewModel.updateMateria(currentClase, it)
                            },
                            label = { Text("📁 Materia (ej. Historia)") },
                            modifier = Modifier.weight(1f),
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            textStyle = androidx.compose.ui.text.TextStyle(fontSize = 13.sp)
                        )

                        OutlinedTextField(
                            value = temaInput,
                            onValueChange = { temaInput = it },
                            label = { Text("🎯 Enfoque / Capítulo") },
                            modifier = Modifier.weight(1f),
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            textStyle = androidx.compose.ui.text.TextStyle(fontSize = 13.sp)
                        )
                    }

                    Spacer(modifier = Modifier.height(10.dp))

                    // Buttons
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        val hasAudio = currentClase.audioPath != null && File(currentClase.audioPath).exists()
                        val hasTranscript = currentClase.transcripcion.isNotBlank()

                        Button(
                            onClick = { viewModel.transcribeCurrentClase() },
                            enabled = hasAudio && !isTranscribing && !isGeneratingStudy,
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = if (hasTranscript) MaterialTheme.colorScheme.surfaceVariant else IndigoPrimary
                            )
                        ) {
                            if (isTranscribing) {
                                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = Color.White)
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Transcribiendo…", fontSize = 12.sp)
                            } else {
                                Text(if (hasTranscript) "📝 Re-transcribir" else "📝 Transcribir", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            }
                        }

                        Button(
                            onClick = { viewModel.generateStudyForCurrentClase(temaInput) },
                            enabled = hasTranscript && !isTranscribing && !isGeneratingStudy,
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = VioletAccent)
                        ) {
                            if (isGeneratingStudy) {
                                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = Color.White)
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Generando…", fontSize = 12.sp)
                            } else {
                                Text(
                                    if (currentClase.resumen.isNotBlank()) "🤖 Regenerar" else "🤖 Generar estudio",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }

                    // Progress indicator
                    if (isTranscribing || isGeneratingStudy) {
                        Spacer(modifier = Modifier.height(10.dp))
                        LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = aiStatusMessage,
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.primary,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                }
            }

            ReviewPlanningCard(currentClase, viewModel)

            // Tabs Header
            val tabs = listOf(
                Pair("transcripcion", "📄 Texto"),
                Pair("resumen", "⭐ Resumen"),
                Pair("notas", "📝 Notas"),
                Pair("notas-propias", "✍️ Mis notas"),
                Pair("quiz", "✅ Quiz"),
                Pair("tarjetas", "🃏 Tarjetas")
            )

            ScrollableTabRow(
                selectedTabIndex = tabs.indexOfFirst { it.first == activeTab }.coerceAtLeast(0),
                edgePadding = 0.dp,
                containerColor = MaterialTheme.colorScheme.background,
                modifier = Modifier.fillMaxWidth()
            ) {
                tabs.forEach { (route, label) ->
                    Tab(
                        selected = activeTab == route,
                        onClick = { viewModel.activeDetailTab.value = route },
                        text = {
                            Text(
                                text = label,
                                fontSize = 13.sp,
                                fontWeight = if (activeTab == route) FontWeight.Bold else FontWeight.Normal
                            )
                        }
                    )
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            // Tab Content
            when (activeTab) {
                "transcripcion" -> TranscriptTabContent(currentClase, context)
                "resumen" -> SummaryTabContent(currentClase, context)
                "notas" -> NotesTabContent(currentClase, context)
                "notas-propias" -> NotasPropiasTabContent(currentClase, viewModel, playerState.currentPositionMs)
                "quiz" -> QuizTabContent(currentClase, viewModel)
                "tarjetas" -> FlashcardsTabContent(currentClase, viewModel)
            }

            Spacer(modifier = Modifier.height(24.dp))
        }
    }
}

@Composable
fun TranscriptTabContent(clase: ClaseEntity, context: Context) {
    var searchQuery by remember { mutableStateOf("") }
    var currentMatchIdx by remember { mutableIntStateOf(0) }

    val fullText = clase.transcripcion

    if (fullText.isBlank()) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text("📄", fontSize = 36.sp)
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    "Aún no hay transcripción",
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp,
                    color = MaterialTheme.colorScheme.onBackground
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    "Toca 'Transcribir' arriba para que la IA escuche el audio y lo convierta a texto.",
                    fontSize = 12.5.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )
            }
        }
        return
    }

    val matches = remember(fullText, searchQuery) {
        if (searchQuery.isBlank()) emptyList()
        else {
            val list = mutableListOf<Int>()
            var idx = fullText.indexOf(searchQuery, ignoreCase = true)
            while (idx >= 0) {
                list.add(idx)
                idx = fullText.indexOf(searchQuery, idx + searchQuery.length, ignoreCase = true)
            }
            list
        }
    }

    Column {
        // Search & Copy toolbar
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = {
                    searchQuery = it
                    currentMatchIdx = 0
                },
                modifier = Modifier.weight(1f),
                placeholder = { Text("Buscar en el texto…", fontSize = 12.5.sp) },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                singleLine = true,
                shape = RoundedCornerShape(12.dp)
            )

            if (matches.isNotEmpty()) {
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    "${currentMatchIdx + 1}/${matches.size}",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = IndigoPrimary
                )
                IconButton(onClick = {
                    currentMatchIdx = if (currentMatchIdx > 0) currentMatchIdx - 1 else matches.size - 1
                }) {
                    Icon(Icons.Default.ArrowUpward, contentDescription = "Anterior", modifier = Modifier.size(18.dp))
                }
                IconButton(onClick = {
                    currentMatchIdx = (currentMatchIdx + 1) % matches.size
                }) {
                    Icon(Icons.Default.ArrowDownward, contentDescription = "Siguiente", modifier = Modifier.size(18.dp))
                }
            }

            Spacer(modifier = Modifier.width(6.dp))

            IconButton(onClick = {
                val clip = ClipData.newPlainText("Transcripción", fullText)
                (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(clip)
            }) {
                Icon(Icons.Default.ContentCopy, contentDescription = "Copiar texto")
            }

            IconButton(onClick = {
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, clase.titulo)
                    putExtra(Intent.EXTRA_TEXT, fullText)
                }
                context.startActivity(Intent.createChooser(intent, "Compartir transcripción"))
            }) {
                Icon(Icons.Default.Share, contentDescription = "Compartir")
            }
        }

        Spacer(modifier = Modifier.height(12.dp))

        // Text Display
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            val annotated = buildAnnotatedString {
                if (searchQuery.isBlank() || matches.isEmpty()) {
                    append(fullText)
                } else {
                    var lastIndex = 0
                    matches.forEachIndexed { i, matchStart ->
                        if (matchStart > lastIndex) {
                            append(fullText.substring(lastIndex, matchStart))
                        }
                        val isCurrent = i == currentMatchIdx
                        withStyle(
                            SpanStyle(
                                background = if (isCurrent) WarningAmber else Color(0xFFFFE082),
                                color = Color.Black,
                                fontWeight = if (isCurrent) FontWeight.Bold else FontWeight.Normal
                            )
                        ) {
                            append(fullText.substring(matchStart, matchStart + searchQuery.length))
                        }
                        lastIndex = matchStart + searchQuery.length
                    }
                    if (lastIndex < fullText.length) {
                        append(fullText.substring(lastIndex))
                    }
                }
            }

            Text(
                text = annotated,
                fontSize = 14.5.sp,
                lineHeight = 22.sp,
                modifier = Modifier.padding(16.dp),
                color = MaterialTheme.colorScheme.onBackground
            )
        }
    }
}

@Composable
fun SummaryTabContent(clase: ClaseEntity, context: Context) {
    if (clase.resumen.isBlank()) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text("⭐", fontSize = 36.sp)
                Spacer(modifier = Modifier.height(8.dp))
                Text("Sin resumen todavía", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    "Toca 'Generar estudio' arriba para crear el resumen, puntos clave y conceptos.",
                    fontSize = 12.5.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )
            }
        }
        return
    }

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        // Copy & Share summary
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End
        ) {
            OutlinedButton(
                onClick = {
                    val summaryText = buildString {
                        append("RESUMEN: ${clase.titulo}\n\n")
                        append(clase.resumen)
                        append("\n\nPUNTOS CLAVE:\n")
                        clase.puntosClave.forEachIndexed { i, p -> append("${i + 1}. $p\n") }
                    }
                    val clip = ClipData.newPlainText("Resumen", summaryText)
                    (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(clip)
                },
                shape = RoundedCornerShape(8.dp)
            ) {
                Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("Copiar resumen", fontSize = 12.sp)
            }
        }

        // Executive summary
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text("⭐ Resumen Ejecutivo", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = MaterialTheme.colorScheme.primary)
                Spacer(modifier = Modifier.height(8.dp))
                Text(clase.resumen, fontSize = 14.sp, lineHeight = 21.sp, color = MaterialTheme.colorScheme.onBackground)
            }
        }

        // Key Points
        if (clase.puntosClave.isNotEmpty()) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text("🎯 Puntos Clave", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = VioletAccent)
                    Spacer(modifier = Modifier.height(10.dp))
                    clase.puntosClave.forEachIndexed { idx, punto ->
                        Row(modifier = Modifier.padding(vertical = 4.dp)) {
                            Surface(
                                shape = CircleShape,
                                color = VioletAccent.copy(alpha = 0.2f),
                                modifier = Modifier.size(22.dp)
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Text("${idx + 1}", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = VioletAccent)
                                }
                            }
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(punto, fontSize = 13.5.sp, lineHeight = 19.sp, color = MaterialTheme.colorScheme.onBackground)
                        }
                    }
                }
            }
        }

        // Concepts
        if (clase.conceptos.isNotEmpty()) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text("📖 Conceptos Clave", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = IndigoPrimary)
                    Spacer(modifier = Modifier.height(10.dp))
                    clase.conceptos.forEach { concepto ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 6.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                                .padding(12.dp)
                        ) {
                            Text(concepto.termino, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = MaterialTheme.colorScheme.primary)
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(concepto.definicion, fontSize = 13.sp, lineHeight = 18.sp, color = MaterialTheme.colorScheme.onBackground)
                        }
                    }
                }
            }
        }

        // Exam Questions
        if (clase.preguntasExamen.isNotEmpty()) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text("🎓 Preguntas Probables de Examen", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = WarningAmber)
                    Spacer(modifier = Modifier.height(10.dp))
                    clase.preguntasExamen.forEachIndexed { i, p ->
                        var expanded by remember { mutableStateOf(false) }
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 4.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
                                .clickable { expanded = !expanded }
                                .padding(12.dp)
                        ) {
                            Text("Q${i + 1}: ${p.pregunta}", fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp, color = MaterialTheme.colorScheme.onBackground)
                            if (expanded) {
                                Spacer(modifier = Modifier.height(6.dp))
                                Text("Respuesta: ${p.respuesta}", fontSize = 13.sp, color = SuccessGreen)
                            } else {
                                Text("Toca para ver respuesta modelo", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
        }

        // Common errors
        if (clase.erroresComunes.isNotEmpty()) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = DangerRed.copy(alpha = 0.1f)),
                border = androidx.compose.foundation.BorderStroke(1.dp, DangerRed.copy(alpha = 0.3f))
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text("⚠️ Errores Comunes de Examen", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = DangerRed)
                    Spacer(modifier = Modifier.height(8.dp))
                    clase.erroresComunes.forEach { err ->
                        Row(modifier = Modifier.padding(vertical = 3.dp)) {
                            Text("• ", color = DangerRed, fontWeight = FontWeight.Bold)
                            Text(err, fontSize = 13.sp, color = MaterialTheme.colorScheme.onBackground)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun NotesTabContent(clase: ClaseEntity, context: Context) {
    if (clase.notasMd.isBlank()) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text("📝", fontSize = 36.sp)
                Spacer(modifier = Modifier.height(8.dp))
                Text("Sin notas de estudio aún", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Spacer(modifier = Modifier.height(4.dp))
                Text("Toca 'Generar estudio' arriba para estructurar apuntes completos en Markdown.", fontSize = 12.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
            }
        }
        return
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End
        ) {
            OutlinedButton(
                onClick = {
                    val clip = ClipData.newPlainText("Notas Markdown", clase.notasMd)
                    (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(clip)
                },
                shape = RoundedCornerShape(8.dp)
            ) {
                Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(modifier = Modifier.width(6.dp))
                Text("Copiar Markdown", fontSize = 12.sp)
            }

            Spacer(modifier = Modifier.width(8.dp))

            IconButton(onClick = {
                val intent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_SUBJECT, "Notas: ${clase.titulo}")
                    putExtra(Intent.EXTRA_TEXT, clase.notasMd)
                }
                context.startActivity(Intent.createChooser(intent, "Compartir notas"))
            }) {
                Icon(Icons.Default.Share, contentDescription = "Compartir")
            }
        }

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                // Simple rich markdown renderer for headings, bullets, and body
                clase.notasMd.lines().forEach { line ->
                    val trimmed = line.trim()
                    when {
                        trimmed.startsWith("###") -> {
                            Spacer(modifier = Modifier.height(10.dp))
                            Text(
                                text = trimmed.removePrefix("###").trim(),
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp,
                                color = VioletAccent
                            )
                        }
                        trimmed.startsWith("##") -> {
                            Spacer(modifier = Modifier.height(14.dp))
                            Text(
                                text = trimmed.removePrefix("##").trim(),
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 17.sp,
                                color = IndigoPrimary
                            )
                        }
                        trimmed.startsWith("#") -> {
                            Spacer(modifier = Modifier.height(16.dp))
                            Text(
                                text = trimmed.removePrefix("#").trim(),
                                fontWeight = FontWeight.Black,
                                fontSize = 19.sp,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                        trimmed.startsWith("- ") || trimmed.startsWith("* ") -> {
                            Row(modifier = Modifier.padding(vertical = 2.dp)) {
                                Text("• ", color = IndigoPrimary, fontWeight = FontWeight.Bold)
                                Text(
                                    text = trimmed.substring(2).trim(),
                                    fontSize = 13.5.sp,
                                    lineHeight = 19.sp,
                                    color = MaterialTheme.colorScheme.onBackground
                                )
                            }
                        }
                        trimmed.isBlank() -> {
                            Spacer(modifier = Modifier.height(6.dp))
                        }
                        else -> {
                            Text(
                                text = trimmed,
                                fontSize = 13.5.sp,
                                lineHeight = 20.sp,
                                modifier = Modifier.padding(vertical = 3.dp),
                                color = MaterialTheme.colorScheme.onBackground
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun QuizTabContent(clase: ClaseEntity, viewModel: ClaseLabViewModel) {
    if (clase.quiz.isEmpty()) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text("✅", fontSize = 36.sp)
                Spacer(modifier = Modifier.height(8.dp))
                Text("Sin quiz generado", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Spacer(modifier = Modifier.height(4.dp))
                Text("Toca 'Generar estudio' arriba para crear preguntas interactivas de opción múltiple y V/F.", fontSize = 12.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
            }
        }
        return
    }

    val selectedAnswers = remember { mutableStateMapOf<Int, Int>() }
    var onlyFailedFilter by remember { mutableStateOf(false) }

    val answeredCount = selectedAnswers.size
    val totalCount = clase.quiz.size
    val correctCount = selectedAnswers.count { (qIdx, optIdx) ->
        clase.quiz.getOrNull(qIdx)?.correcta == optIdx
    }

    val quizList = remember(clase.quiz, onlyFailedFilter) {
        if (!onlyFailedFilter) clase.quiz
        else clase.quiz.filterIndexed { idx, _ ->
            selectedAnswers.containsKey(idx) && selectedAnswers[idx] != clase.quiz[idx].correcta
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // Stats bar
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        "Progreso: $answeredCount de $totalCount",
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    if (answeredCount > 0) {
                        Text(
                            "Aciertos: $correctCount (${(correctCount * 100) / answeredCount}%)",
                            fontSize = 12.sp,
                            color = SuccessGreen,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedButton(
                        onClick = {
                            selectedAnswers.clear()
                            onlyFailedFilter = false
                        },
                        shape = RoundedCornerShape(8.dp),
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                    ) {
                        Icon(Icons.Default.Refresh, contentDescription = "Reiniciar", modifier = Modifier.size(16.dp))
                    }
                }
            }
        }

        // Quiz items
        quizList.forEachIndexed { qIndex, question ->
            val actualIdx = clase.quiz.indexOf(question)
            val selectedOption = selectedAnswers[actualIdx]
            val isAnswered = selectedOption != null

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline.copy(alpha = 0.3f))
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = IndigoPrimary.copy(alpha = 0.15f)
                        ) {
                            Text(
                                text = "Pregunta ${qIndex + 1}",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = IndigoPrimary,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    Text(
                        text = question.pregunta,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.5.sp,
                        color = MaterialTheme.colorScheme.onBackground
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    // Options
                    question.opciones.forEachIndexed { optIndex, optionText ->
                        val isThisSelected = selectedOption == optIndex
                        val isCorrect = question.correcta == optIndex

                        val (buttonBg, borderStroke, textColor) = when {
                            !isAnswered -> Triple(
                                MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f),
                                null,
                                MaterialTheme.colorScheme.onBackground
                            )
                            isThisSelected && isCorrect -> Triple(
                                SuccessGreen.copy(alpha = 0.2f),
                                androidx.compose.foundation.BorderStroke(1.5.dp, SuccessGreen),
                                SuccessGreen
                            )
                            isThisSelected && !isCorrect -> Triple(
                                DangerRed.copy(alpha = 0.2f),
                                androidx.compose.foundation.BorderStroke(1.5.dp, DangerRed),
                                DangerRed
                            )
                            isCorrect -> Triple(
                                SuccessGreen.copy(alpha = 0.12f),
                                androidx.compose.foundation.BorderStroke(1.dp, SuccessGreen.copy(alpha = 0.6f)),
                                SuccessGreen
                            )
                            else -> Triple(
                                MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.2f),
                                null,
                                MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }

                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 4.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .clickable(enabled = !isAnswered) {
                                    selectedAnswers[actualIdx] = optIndex
                                    if (selectedAnswers.size == clase.quiz.size) {
                                        val totalCorr = selectedAnswers.count { (k, v) -> clase.quiz[k].correcta == v }
                                        viewModel.recordQuizAttempt(clase.id, totalCorr, clase.quiz.size)
                                    }
                                },
                            shape = RoundedCornerShape(10.dp),
                            color = buttonBg,
                            border = borderStroke
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "${('A' + optIndex)}. ",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                    color = textColor
                                )
                                Text(
                                    text = optionText,
                                    fontSize = 13.sp,
                                    color = textColor,
                                    modifier = Modifier.weight(1f)
                                )
                                if (isAnswered) {
                                    if (isCorrect) {
                                        Text("✓", color = SuccessGreen, fontWeight = FontWeight.Bold)
                                    } else if (isThisSelected) {
                                        Text("✗", color = DangerRed, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }

                    // Explanation
                    if (isAnswered && question.explicacion.isNotBlank()) {
                        Spacer(modifier = Modifier.height(10.dp))
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant
                        ) {
                            Text(
                                text = "💡 Explicación: ${question.explicacion}",
                                fontSize = 12.5.sp,
                                lineHeight = 17.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun FlashcardsTabContent(clase: ClaseEntity, viewModel: ClaseLabViewModel) {
    if (clase.flashcards.isEmpty()) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(
                modifier = Modifier.padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text("🃏", fontSize = 36.sp)
                Spacer(modifier = Modifier.height(8.dp))
                Text("Sin tarjetas aún", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Spacer(modifier = Modifier.height(4.dp))
                Text("Toca 'Generar estudio' arriba para crear tarjetas didácticas para memorizar.", fontSize = 12.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
            }
        }
        return
    }

    var currentIndex by remember { mutableIntStateOf(0) }
    var isFlipped by remember { mutableStateOf(false) }

    val cards = clase.flashcards
    val card = cards.getOrNull(currentIndex) ?: cards.first()
    val masteredSet = clase.tarjetasSabidas.toSet()

    val rotation by animateFloatAsState(
        targetValue = if (isFlipped) 180f else 0f,
        animationSpec = tween(400),
        label = "flip"
    )

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Tracker
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                "Tarjeta ${currentIndex + 1} de ${cards.size}",
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground
            )
            Surface(
                shape = RoundedCornerShape(50),
                color = SuccessGreen.copy(alpha = 0.2f)
            ) {
                Text(
                    "✓ ${masteredSet.size} dominada(s)",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = SuccessGreen,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
                )
            }
        }

        // 3D Flip Card
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .height(240.dp)
                .graphicsLayer {
                    rotationY = rotation
                    cameraDistance = 12f * density
                }
                .clickable { isFlipped = !isFlipped },
            shape = RoundedCornerShape(22.dp),
            colors = CardDefaults.cardColors(
                containerColor = if (isFlipped) MaterialTheme.colorScheme.surfaceVariant else MaterialTheme.colorScheme.surface
            ),
            border = androidx.compose.foundation.BorderStroke(
                1.5.dp,
                if (masteredSet.contains(currentIndex)) SuccessGreen else IndigoPrimary.copy(alpha = 0.5f)
            )
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(20.dp)
                    .graphicsLayer {
                        if (rotation > 90f) {
                            rotationY = 180f
                        }
                    },
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = if (rotation <= 90f) "PREGUNTA / CONCEPTO" else "RESPUESTA / DEFINICIÓN",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (rotation <= 90f) IndigoPrimary else VioletAccent,
                        letterSpacing = 1.sp
                    )

                    Spacer(modifier = Modifier.height(14.dp))

                    Text(
                        text = if (rotation <= 90f) card.frente else card.reverso,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                        textAlign = TextAlign.Center,
                        lineHeight = 23.sp,
                        color = MaterialTheme.colorScheme.onBackground
                    )

                    Spacer(modifier = Modifier.height(16.dp))

                    Text(
                        text = "🔄 Toca la tarjeta para voltear",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        // Action Buttons
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Button(
                onClick = {
                    viewModel.toggleFlashcardMastered(clase.id, currentIndex, false)
                    isFlipped = false
                    currentIndex = (currentIndex + 1) % cards.size
                },
                modifier = Modifier.weight(1f),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = DangerRed.copy(alpha = 0.85f))
            ) {
                Text("❌ No la sé", fontSize = 13.sp, fontWeight = FontWeight.Bold)
            }

            Button(
                onClick = {
                    viewModel.toggleFlashcardMastered(clase.id, currentIndex, true)
                    isFlipped = false
                    currentIndex = (currentIndex + 1) % cards.size
                },
                modifier = Modifier.weight(1f),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SuccessGreen)
            ) {
                Text("✅ La sé", fontSize = 13.sp, fontWeight = FontWeight.Bold)
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            TextButton(
                onClick = {
                    if (currentIndex > 0) {
                        isFlipped = false
                        currentIndex--
                    }
                },
                enabled = currentIndex > 0
            ) {
                Text("← Anterior")
            }

            TextButton(
                onClick = {
                    viewModel.resetFlashcards(clase.id)
                    currentIndex = 0
                    isFlipped = false
                }
            ) {
                Text("🔄 Reiniciar mazo")
            }

            TextButton(
                onClick = {
                    if (currentIndex < cards.size - 1) {
                        isFlipped = false
                        currentIndex++
                    }
                },
                enabled = currentIndex < cards.size - 1
            ) {
                Text("Siguiente →")
            }
        }
    }
}

@Composable
private fun ReviewPlanningCard(clase: ClaseEntity, viewModel: ClaseLabViewModel) {
    val now = System.currentTimeMillis()
    val pendiente = clase.proximoRepaso > 0 && clase.proximoRepaso <= now
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 12.dp),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(
            containerColor = if (pendiente) WarningAmber.copy(alpha = 0.15f) else SuccessGreen.copy(alpha = 0.12f)
        ),
        border = androidx.compose.foundation.BorderStroke(1.dp, (if (pendiente) WarningAmber else SuccessGreen).copy(alpha = 0.4f))
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(
                text = if (pendiente) "⏰ Toca repasar esta clase" else "🧠 Entrena tu memoria",
                fontWeight = FontWeight.Bold,
                fontSize = 15.sp,
                color = if (pendiente) WarningAmber else SuccessGreen
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = if (clase.proximoRepaso > 0) {
                    "Próximo repaso: ${fmtFecha(clase.proximoRepaso)} · ${clase.repasosCompletados} sesión(es) completada(s)"
                } else {
                    "Programa repasos cortos: recordar es más fuerte que volver a leer."
                },
                fontSize = 12.5.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Spacer(modifier = Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = { viewModel.programarRepaso(clase, 1) },
                    shape = RoundedCornerShape(10.dp)
                ) { Text("Mañana", fontSize = 12.sp) }
                Button(
                    onClick = {
                        viewModel.completarRepaso(clase)
                        viewModel.activeDetailTab.value = "quiz"
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = IndigoPrimary),
                    shape = RoundedCornerShape(10.dp)
                ) { Text("Empezar repaso", fontSize = 12.sp, fontWeight = FontWeight.Bold) }
            }
        }
    }
}

@Composable
private fun NotasPropiasTabContent(
    clase: ClaseEntity,
    viewModel: ClaseLabViewModel,
    currentPositionMs: Long
) {
    val context = LocalContext.current
    var showDialog by remember { mutableStateOf(false) }
    var noteText by remember { mutableStateOf("") }
    var pendingAttachment by remember { mutableStateOf<String?>(null) }
    var editingNota by remember { mutableStateOf<NotaPropiaModel?>(null) }
    var editText by remember { mutableStateOf("") }

    val attachmentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            runCatching {
                context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            pendingAttachment = uri.toString()
            showDialog = true
        }
    }

    if (editingNota != null) {
        AlertDialog(
            onDismissRequest = { editingNota = null },
            title = { Text("Editar nota") },
            text = {
                OutlinedTextField(
                    value = editText,
                    onValueChange = { editText = it },
                    minLines = 3,
                    modifier = Modifier.fillMaxWidth()
                )
            },
            confirmButton = {
                Button(onClick = {
                    editingNota?.let { viewModel.updateNota(clase, it.id, editText) }
                    editingNota = null
                }) { Text("Guardar") }
            },
            dismissButton = { TextButton(onClick = { editingNota = null }) { Text("Cancelar") } }
        )
    }

    if (showDialog) {
        AlertDialog(
            onDismissRequest = { showDialog = false; pendingAttachment = null },
            title = { Text(if (pendingAttachment == null) "Guardar nota de clase" else "Adjuntar a una nota") },
            text = {
                Column {
                    Text("Escribe una idea, definición o pregunta para recordar.", fontSize = 13.sp)
                    Spacer(modifier = Modifier.height(10.dp))
                    OutlinedTextField(
                        value = noteText,
                        onValueChange = { noteText = it },
                        placeholder = { Text("Ej. La Fotosíntesis ocurre en los cloroplastos") },
                        minLines = 3,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (currentPositionMs > 0) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text("Se vinculará al audio en ${fmtReloj(currentPositionMs)}", fontSize = 11.5.sp, color = IndigoPrimary)
                    }
                    if (pendingAttachment != null) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text("📎 Archivo seleccionado", fontSize = 12.sp, color = IndigoPrimary)
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.addNota(clase, noteText, currentPositionMs, listOfNotNull(pendingAttachment))
                    noteText = ""
                    pendingAttachment = null
                    showDialog = false
                }) { Text("Guardar") }
            },
            dismissButton = { TextButton(onClick = { showDialog = false; pendingAttachment = null }) { Text("Cancelar") } }
        )
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Tus notas de esta clase", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = MaterialTheme.colorScheme.onBackground)
                        Text("Escribe, adjunta y vuelve a editar cuando quieras.", fontSize = 12.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    IconButton(onClick = { attachmentLauncher.launch(arrayOf("image/*", "application/pdf")) }) {
                        Icon(Icons.Default.AttachFile, contentDescription = "Adjuntar foto o archivo", tint = IndigoPrimary)
                    }
                    Button(
                        onClick = { showDialog = true },
                        colors = ButtonDefaults.buttonColors(containerColor = VioletAccent),
                        shape = RoundedCornerShape(10.dp)
                    ) { Text("+ Nota", fontSize = 12.sp, fontWeight = FontWeight.Bold) }
                }
            }
        }

        if (clase.notasPropias.isEmpty()) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(Modifier.fillMaxWidth().padding(26.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("✍️", fontSize = 32.sp)
                    Spacer(modifier = Modifier.height(8.dp))
                    Text("Todavía no hay notas propias", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onBackground)
                    Spacer(modifier = Modifier.height(4.dp))
                    Text("Guarda definiciones, fórmulas o ideas que quieras memorizar.", fontSize = 12.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
                }
            }
        } else {
            clase.notasPropias.sortedBy { it.t }.forEach { nota ->
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { if (nota.t > 0) viewModel.seekPlayer(nota.t) },
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f))
                ) {
                    Row(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.Top) {
                        Column(modifier = Modifier.weight(1f)) {
                            if (nota.texto.isNotBlank()) Text(nota.texto, fontSize = 14.sp, lineHeight = 19.sp, color = MaterialTheme.colorScheme.onBackground)
                            if (nota.t > 0) {
                                Spacer(modifier = Modifier.height(6.dp))
                                Text("▶ Ir al audio · ${fmtReloj(nota.t)}", fontSize = 11.5.sp, color = IndigoPrimary)
                            }
                            nota.adjuntos.forEach { adjunto ->
                                Spacer(modifier = Modifier.height(5.dp))
                                Text(
                                    "📎 Abrir archivo adjunto",
                                    fontSize = 12.sp,
                                    color = IndigoPrimary,
                                    modifier = Modifier.clickable {
                                        runCatching {
                                            val intent = Intent(Intent.ACTION_VIEW).apply {
                                                data = android.net.Uri.parse(adjunto)
                                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                            }
                                            context.startActivity(Intent.createChooser(intent, "Abrir adjunto"))
                                        }
                                    }
                                )
                            }
                        }
                        IconButton(onClick = {
                            editingNota = nota
                            editText = nota.texto
                        }) {
                            Icon(Icons.Default.Edit, contentDescription = "Editar nota", tint = IndigoPrimary)
                        }
                        IconButton(onClick = { viewModel.deleteNota(clase, nota.id) }) {
                            Icon(Icons.Default.Delete, contentDescription = "Eliminar nota", tint = DangerRed.copy(alpha = 0.8f))
                        }
                    }
                }
            }
        }
    }
}
