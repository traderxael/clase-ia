package com.example.claselab.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.LibraryBooks
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.School
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.claselab.data.model.ClaseEntity
import com.example.claselab.ui.components.fmtDur
import com.example.claselab.ui.components.fmtFecha
import com.example.claselab.ui.theme.IndigoPrimary
import com.example.claselab.ui.theme.SuccessGreen
import com.example.claselab.ui.theme.VioletAccent
import com.example.claselab.ui.theme.WarningAmber
import com.example.claselab.ui.viewmodel.ClaseLabViewModel
import java.util.Locale

@Composable
fun HomeScreen(
    viewModel: ClaseLabViewModel,
    onNavigateToAgenda: () -> Unit,
    onNavigateToClasses: () -> Unit,
    onNavigateToRecord: () -> Unit,
    onNavigateToDetail: () -> Unit,
    modifier: Modifier = Modifier
) {
    val clases by viewModel.allClases.collectAsState()
    val eventos by viewModel.allEventos.collectAsState()
    val now = System.currentTimeMillis()
    val dueReviews = clases.filter { it.proximoRepaso > 0 && it.proximoRepaso <= now }
    val nextEvent = eventos.filterNot { it.completado }.minByOrNull { it.fecha }
    val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
    val greeting = when {
        hour < 12 -> "Buenos días"
        hour < 20 -> "Buenas tardes"
        else -> "Buenas noches"
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Surface(
                modifier = Modifier.size(50.dp),
                shape = RoundedCornerShape(15.dp),
                color = IndigoPrimary.copy(alpha = 0.14f)
            ) {
                Icon(Icons.Default.School, contentDescription = null, tint = IndigoPrimary, modifier = Modifier.padding(12.dp))
            }
            Spacer(Modifier.width(12.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(greeting, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("Tu espacio de estudio", fontSize = 23.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
            }
            Text("Hoy", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = IndigoPrimary, modifier = Modifier.clip(RoundedCornerShape(50)).background(IndigoPrimary.copy(alpha = 0.12f)).padding(horizontal = 10.dp, vertical = 6.dp))
        }

        Spacer(Modifier.height(18.dp))

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(22.dp),
            colors = CardDefaults.cardColors(containerColor = IndigoPrimary)
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Text("PLAN DE HOY", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.White.copy(alpha = 0.8f), letterSpacing = 1.2.sp)
                Spacer(Modifier.height(6.dp))
                Text(
                    text = when {
                        dueReviews.isNotEmpty() -> "Repasa ${dueReviews.size} clase(s) antes de dormir"
                        nextEvent != null -> "Prepara tu próximo evento"
                        else -> "Mantén tu memoria fuerte"
                    },
                    fontSize = 19.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White
                )
                Spacer(Modifier.height(5.dp))
                Text(
                    text = when {
                        dueReviews.isNotEmpty() -> "Sesiones cortas y activas ayudan a recordar más que volver a leer."
                        nextEvent != null -> nextEvent.titulo
                        else -> "Registra una clase o usa una sesión de repaso de 10 minutos."
                    },
                    fontSize = 12.5.sp,
                    lineHeight = 18.sp,
                    color = Color.White.copy(alpha = 0.85f)
                )
                Spacer(Modifier.height(14.dp))
                Button(
                    onClick = {
                        if (dueReviews.isNotEmpty()) {
                            val clase = dueReviews.first()
                            viewModel.selectClase(clase.id)
                            viewModel.activeDetailTab.value = "quiz"
                            onNavigateToDetail()
                        } else {
                            onNavigateToRecord()
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = IndigoPrimary),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.heightIn(min = 48.dp)
                ) {
                    Icon(if (dueReviews.isNotEmpty()) Icons.Default.PlayArrow else Icons.Default.Mic, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(if (dueReviews.isNotEmpty()) "Empezar repaso" else "Grabar clase", fontWeight = FontWeight.Bold)
                }
            }
        }

        Spacer(Modifier.height(18.dp))

        Text("Accesos rápidos", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onBackground)
        Spacer(Modifier.height(10.dp))
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            QuickAction("🎙️", "Grabar", Modifier.weight(1f), IndigoPrimary, onNavigateToRecord)
            QuickAction("📚", "Clases", Modifier.weight(1f), VioletAccent, onNavigateToClasses)
            QuickAction("🗓️", "Agenda", Modifier.weight(1f), WarningAmber, onNavigateToAgenda)
        }

        Spacer(Modifier.height(18.dp))
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DashboardStat("Clases", clases.size.toString(), Modifier.weight(1f))
            DashboardStat("Repasos", dueReviews.size.toString(), Modifier.weight(1f))
            DashboardStat("Eventos", eventos.count { !it.completado }.toString(), Modifier.weight(1f))
        }

        if (nextEvent != null) {
            Spacer(Modifier.height(18.dp))
            Text("Próximo evento", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onBackground)
            Spacer(Modifier.height(8.dp))
            Card(
                modifier = Modifier.fillMaxWidth().clickable { onNavigateToAgenda() },
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = androidx.compose.foundation.BorderStroke(1.dp, WarningAmber.copy(alpha = 0.35f))
            ) {
                Row(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.CalendarMonth, contentDescription = null, tint = WarningAmber, modifier = Modifier.size(30.dp))
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(nextEvent.titulo, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = MaterialTheme.colorScheme.onBackground)
                        Text("${diasUntil(nextEvent.fecha)} · ${fmtFecha(nextEvent.fecha)}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Icon(Icons.Default.PlayArrow, contentDescription = "Ver agenda", tint = WarningAmber)
                }
            }
        }

        if (dueReviews.isNotEmpty()) {
            Spacer(Modifier.height(18.dp))
            Text("Repasos pendientes", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onBackground)
            Spacer(Modifier.height(8.dp))
            dueReviews.take(3).forEach { clase ->
                ReviewRow(clase) {
                    viewModel.selectClase(clase.id)
                    viewModel.activeDetailTab.value = "quiz"
                    onNavigateToDetail()
                }
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun QuickAction(icon: String, label: String, modifier: Modifier, color: Color, onClick: () -> Unit) {
    OutlinedButton(
        onClick = onClick,
        modifier = modifier.heightIn(min = 76.dp),
        shape = RoundedCornerShape(16.dp),
        colors = ButtonDefaults.outlinedButtonColors(containerColor = color.copy(alpha = 0.1f)),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(vertical = 8.dp)
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(icon, fontSize = 22.sp)
            Spacer(Modifier.height(3.dp))
            Text(label, fontWeight = FontWeight.Bold, fontSize = 12.sp, color = color)
        }
    }
}

@Composable
private fun DashboardStat(label: String, value: String, modifier: Modifier) {
    Column(
        modifier = modifier.clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f)).padding(vertical = 11.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(value, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, color = IndigoPrimary)
        Text(label, fontSize = 10.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun ReviewRow(clase: ClaseEntity, onClick: () -> Unit) {
    Card(
        modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp).clickable { onClick() },
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Row(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Default.CheckCircle, contentDescription = null, tint = SuccessGreen, modifier = Modifier.size(26.dp))
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(clase.titulo, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = MaterialTheme.colorScheme.onBackground)
                Text("Repaso pendiente · ${fmtDur(clase.duracion)}", fontSize = 11.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Icon(Icons.Default.PlayArrow, contentDescription = "Empezar", tint = IndigoPrimary)
        }
    }
}

private fun diasUntil(fecha: Long): String {
    val dias = ((fecha - System.currentTimeMillis()).coerceAtLeast(0L) / 86_400_000L).toInt()
    return when {
        dias == 0 -> "Hoy"
        dias == 1 -> "Mañana"
        else -> "En $dias días"
    }
}
