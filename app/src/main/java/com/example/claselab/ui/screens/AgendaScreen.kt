package com.example.claselab.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Event
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.claselab.data.model.EventoEntity
import com.example.claselab.ui.theme.DangerRed
import com.example.claselab.ui.theme.IndigoPrimary
import com.example.claselab.ui.theme.SuccessGreen
import com.example.claselab.ui.theme.VioletAccent
import com.example.claselab.ui.theme.WarningAmber
import com.example.claselab.ui.viewmodel.ClaseLabViewModel
import java.text.SimpleDateFormat
import java.time.LocalDate
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.ceil

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AgendaScreen(
    viewModel: ClaseLabViewModel,
    modifier: Modifier = Modifier
) {
    val eventos by viewModel.allEventos.collectAsState()
    var showEditor by remember { mutableStateOf(false) }
    var showDatePicker by remember { mutableStateOf(false) }
    var titulo by remember { mutableStateOf("") }
    var tipo by remember { mutableStateOf("examen") }
    var materia by remember { mutableStateOf("") }
    var notas by remember { mutableStateOf("") }
    var fecha by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var currentMonth by remember { mutableStateOf(YearMonth.now()) }

    val pendientes = eventos.filterNot { it.completado }
    val proximo = pendientes.minByOrNull { it.fecha }

    if (showEditor) {
        AlertDialog(
            onDismissRequest = { showEditor = false },
            title = { Text("Nuevo evento") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = titulo,
                        onValueChange = { titulo = it },
                        label = { Text("Título") },
                        placeholder = { Text("Examen, entrega o evento") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = materia,
                        onValueChange = { materia = it },
                        label = { Text("Materia (opcional)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("examen" to "Examen", "entrega" to "Entrega", "evento" to "Evento").forEach { (value, label) ->
                            FilterChip(
                                selected = tipo == value,
                                onClick = { tipo = value },
                                label = { Text(label, fontSize = 11.sp) }
                            )
                        }
                    }
                    OutlinedTextField(
                        value = fechaLabel(fecha),
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Fecha y hora") },
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { showDatePicker = true }
                    )
                    OutlinedTextField(
                        value = notas,
                        onValueChange = { notas = it },
                        label = { Text("Recordatorios y detalles") },
                        placeholder = { Text("Temas, material que hay que revisar…") },
                        minLines = 2,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.addEvento(titulo, fecha, tipo, materia, notas)
                    showEditor = false
                    titulo = ""
                    materia = ""
                    notas = ""
                }) { Text("Guardar") }
            },
            dismissButton = { TextButton(onClick = { showEditor = false }) { Text("Cancelar") } }
        )
    }

    if (showDatePicker) {
        val dateState = rememberDatePickerState(initialSelectedDateMillis = fecha)
        DatePickerDialog(
            onDismissRequest = { showDatePicker = false },
            confirmButton = {
                TextButton(onClick = {
                    fecha = dateState.selectedDateMillis?.let { withTime(it) } ?: fecha
                    showDatePicker = false
                }) { Text("Aceptar") }
            },
            dismissButton = { TextButton(onClick = { showDatePicker = false }) { Text("Cancelar") } }
        ) { DatePicker(state = dateState) }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column {
                Text("Agenda de exámenes", fontSize = 23.sp, fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onBackground)
                Text("No pierdas fechas ni fechas importantes", fontSize = 12.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            IconButton(
                onClick = { showEditor = true },
                modifier = Modifier
                    .clip(RoundedCornerShape(14.dp))
                    .background(IndigoPrimary)
            ) {
                Icon(Icons.Default.Add, contentDescription = "Nuevo evento", tint = Color.White)
            }
        }

        Spacer(Modifier.height(14.dp))

        MonthCalendar(
            month = currentMonth,
            eventos = eventos,
            onPreviousMonth = { currentMonth = currentMonth.minusMonths(1) },
            onNextMonth = { currentMonth = currentMonth.plusMonths(1) },
            onDateSelected = { selectedDate ->
                fecha = selectedDate.atTime(9, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
                showEditor = true
            }
        )

        Spacer(Modifier.height(14.dp))

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(18.dp),
            colors = CardDefaults.cardColors(containerColor = IndigoPrimary.copy(alpha = 0.12f))
        ) {
            Column(Modifier.padding(16.dp)) {
                Text("${pendientes.size} evento(s) pendiente(s)", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = IndigoPrimary)
                Spacer(Modifier.height(4.dp))
                if (proximo != null) {
                    Text("Próximo: ${proximo.titulo}", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onBackground)
                    Text("${diasHasta(proximo.fecha)} · ${fechaLabel(proximo.fecha)}", fontSize = 12.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    Text("Agrega tu próximo examen o evento para verlo aquí.", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        if (eventos.isEmpty()) {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
            ) {
                Column(Modifier.fillMaxWidth().padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Default.Event, contentDescription = null, tint = VioletAccent)
                    Spacer(Modifier.height(8.dp))
                    Text("Tu agenda está vacía", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onBackground)
                    Spacer(Modifier.height(4.dp))
                    Text("Crea un evento y tendrás aquí el tiempo que falta para prepararte.", fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(14.dp))
                    Button(onClick = { showEditor = true }, colors = ButtonDefaults.buttonColors(containerColor = IndigoPrimary)) {
                        Text("Agregar primer evento")
                    }
                }
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                eventos.forEach { evento ->
                    EventoCard(
                        evento = evento,
                        onToggle = { viewModel.toggleEvento(evento) },
                        onDelete = { viewModel.deleteEvento(evento) }
                    )
                }
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun MonthCalendar(
    month: YearMonth,
    eventos: List<EventoEntity>,
    onPreviousMonth: () -> Unit,
    onNextMonth: () -> Unit,
    onDateSelected: (LocalDate) -> Unit
) {
    val firstDayOffset = month.atDay(1).dayOfWeek.value - 1
    val daysInMonth = month.lengthOfMonth()
    val monthLabel = month.format(DateTimeFormatter.ofPattern("MMMM yyyy", Locale("es")))
    val today = LocalDate.now()

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Calendario", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = MaterialTheme.colorScheme.onBackground, modifier = Modifier.weight(1f))
                IconButton(onClick = onPreviousMonth) { Text("‹", fontSize = 25.sp, color = IndigoPrimary) }
                Text(monthLabel.replaceFirstChar { it.uppercase(Locale("es")) }, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                IconButton(onClick = onNextMonth) { Text("›", fontSize = 25.sp, color = IndigoPrimary) }
            }
            Spacer(Modifier.height(4.dp))
            Row(Modifier.fillMaxWidth()) {
                listOf("L", "M", "X", "J", "V", "S", "D").forEach { day ->
                    Text(day, modifier = Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Spacer(Modifier.height(4.dp))
            for (week in 0..5) {
                Row(Modifier.fillMaxWidth()) {
                    for (column in 0..6) {
                        val day = week * 7 + column - firstDayOffset + 1
                        if (day in 1..daysInMonth) {
                            val date = month.atDay(day)
                            val hasEvent = eventos.any { eventDate(it.fecha) == date }
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .aspectRatio(1f)
                                    .clip(RoundedCornerShape(10.dp))
                                    .clickable { onDateSelected(date) },
                                contentAlignment = Alignment.Center
                            ) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text(
                                        "$day",
                                        fontSize = 12.sp,
                                        fontWeight = if (date == today) FontWeight.ExtraBold else FontWeight.Normal,
                                        color = when {
                                            date == today -> Color.White
                                            hasEvent -> IndigoPrimary
                                            else -> MaterialTheme.colorScheme.onBackground
                                        },
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(50))
                                            .background(if (date == today) IndigoPrimary else Color.Transparent)
                                            .padding(horizontal = 7.dp, vertical = 4.dp)
                                    )
                                    if (hasEvent) {
                                        Spacer(Modifier.height(1.dp))
                                        Box(Modifier.size(4.dp).clip(RoundedCornerShape(50)).background(if (date == today) Color.White else WarningAmber))
                                    }
                                }
                            }
                        } else {
                            Spacer(Modifier.weight(1f))
                        }
                    }
                }
            }
            Spacer(Modifier.height(4.dp))
            Text("Toca un día para crear un evento", fontSize = 11.5.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

private fun eventDate(fecha: Long): LocalDate = java.time.Instant.ofEpochMilli(fecha).atZone(ZoneId.systemDefault()).toLocalDate()

@Composable
private fun EventoCard(
    evento: EventoEntity,
    onToggle: () -> Unit,
    onDelete: () -> Unit
) {
    val accent = when (evento.tipo) {
        "examen" -> DangerRed
        "entrega" -> WarningAmber
        else -> VioletAccent
    }
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = androidx.compose.foundation.BorderStroke(1.dp, accent.copy(alpha = 0.35f))
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            verticalAlignment = Alignment.Top
        ) {
            Column(
                modifier = Modifier
                    .width(52.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(accent.copy(alpha = 0.15f))
                    .padding(vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(evento.tipo.uppercase(Locale("es")), fontSize = 9.sp, fontWeight = FontWeight.Bold, color = accent)
                Text("${diasHasta(evento.fecha)}d", fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = accent)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(evento.titulo, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = MaterialTheme.colorScheme.onBackground)
                Text(fechaLabel(evento.fecha), fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (evento.materia.isNotBlank()) Text("📁 ${evento.materia}", fontSize = 12.sp, color = IndigoPrimary)
                if (evento.notas.isNotBlank()) {
                    Spacer(Modifier.height(4.dp))
                    Text(evento.notas, fontSize = 12.5.sp, lineHeight = 17.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Spacer(Modifier.height(8.dp))
                TextButton(onClick = onToggle) {
                    Text(if (evento.completado) "✓ Completado" else "Marcar como estudiado", color = if (evento.completado) SuccessGreen else accent)
                }
            }
            IconButton(onClick = onDelete) {
                Icon(Icons.Default.Delete, contentDescription = "Eliminar evento", tint = DangerRed.copy(alpha = 0.8f))
            }
        }
    }
}

private fun fechaLabel(fecha: Long): String = SimpleDateFormat("EEE d MMM · HH:mm", Locale("es")).format(Date(fecha))

private fun diasHasta(fecha: Long): String {
    val dias = ceil((fecha - System.currentTimeMillis()).coerceAtLeast(0L).toDouble() / 86_400_000.0).toInt()
    return when {
        dias <= 0 -> "Hoy"
        dias == 1 -> "Mañana"
        else -> "En $dias días"
    }
}

private fun withTime(selectedMillis: Long): Long = Calendar.getInstance().apply {
    timeInMillis = selectedMillis
    set(Calendar.HOUR_OF_DAY, 9)
    set(Calendar.MINUTE, 0)
    set(Calendar.SECOND, 0)
    set(Calendar.MILLISECOND, 0)
}.timeInMillis

