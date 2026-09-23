package com.example.claselab.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.claselab.ui.theme.IndigoPrimary
import com.example.claselab.ui.theme.VioletAccent
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClaseLabTopBar(
    isDarkTheme: Boolean,
    onToggleTheme: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier
) {
    TopAppBar(
        modifier = modifier,
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = MaterialTheme.colorScheme.background,
            titleContentColor = MaterialTheme.colorScheme.onBackground
        ),
        title = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier
                        .size(38.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(
                            Brush.linearGradient(listOf(IndigoPrimary, VioletAccent))
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Text(text = "🎙️", fontSize = 18.sp)
                }
                Spacer(modifier = Modifier.width(10.dp))
                androidx.compose.foundation.layout.Column {
                    Text(
                        text = "ClaseLab",
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 18.sp,
                        color = MaterialTheme.colorScheme.onBackground
                    )
                    Text(
                        text = "Graba · Resume · Estudia",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        },
        actions = {
            IconButton(onClick = onToggleTheme) {
                Icon(
                    imageVector = if (isDarkTheme) Icons.Default.LightMode else Icons.Default.DarkMode,
                    contentDescription = "Cambiar tema",
                    tint = MaterialTheme.colorScheme.onBackground
                )
            }
            IconButton(onClick = onOpenSettings) {
                Icon(
                    imageVector = Icons.Default.Settings,
                    contentDescription = "Ajustes",
                    tint = MaterialTheme.colorScheme.onBackground
                )
            }
        }
    )
}

@Composable
fun ClaseLabBottomNav(
    currentRoute: String,
    onNavigate: (String) -> Unit
) {
    NavigationBar(
        containerColor = MaterialTheme.colorScheme.surface,
        tonalElevation = 8.dp
    ) {
        val items = listOf(
            Triple("grabar", "Grabar", "🎙️"),
            Triple("clases", "Clases", "📚"),
            Triple("agenda", "Agenda", "🗓️"),
            Triple("ajustes", "Ajustes", "⚙️")
        )

        items.forEach { (route, label, emoji) ->
            val selected = currentRoute == route
            NavigationBarItem(
                selected = selected,
                onClick = { onNavigate(route) },
                icon = {
                    Text(
                        text = emoji,
                        fontSize = if (selected) 22.sp else 18.sp
                    )
                },
                label = {
                    Text(
                        text = label,
                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                        fontSize = 12.sp
                    )
                },
                colors = NavigationBarItemDefaults.colors(
                    indicatorColor = IndigoPrimary.copy(alpha = 0.2f),
                    selectedTextColor = MaterialTheme.colorScheme.primary,
                    unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant
                )
            )
        }
    }
}

@Composable
fun StatusBadge(estado: String, modifier: Modifier = Modifier) {
    val (text, bgColor, textColor) = when (estado) {
        "estudio" -> Triple("con estudio", VioletAccent.copy(alpha = 0.2f), VioletAccent)
        "transcrita" -> Triple("transcrita", Color(0xFF22C55E).copy(alpha = 0.2f), Color(0xFF22C55E))
        "transcribiendo" -> Triple("transcribiendo…", Color(0xFFF59E0B).copy(alpha = 0.2f), Color(0xFFF59E0B))
        else -> Triple("sin transcribir", MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.15f), MaterialTheme.colorScheme.onSurfaceVariant)
    }

    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(50),
        color = bgColor
    ) {
        Text(
            text = text,
            color = textColor,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp)
        )
    }
}

fun fmtDur(ms: Long): String {
    val totalSec = ms / 1000
    val min = totalSec / 60
    val hours = min / 60
    return if (hours > 0) {
        "${hours} h ${min % 60} min"
    } else {
        "${maxOf(1L, min)} min"
    }
}

fun fmtReloj(ms: Long): String {
    val s = ms / 1000
    val m = s / 60
    val h = m / 60
    val mm = (m % 60).toString().padStart(2, '0')
    val ss = (s % 60).toString().padStart(2, '0')
    return if (h > 0) "$h:$mm:$ss" else "$mm:$ss"
}

fun fmtFecha(epoch: Long): String {
    val d = Date(epoch)
    val today = Date()
    val isToday = SimpleDateFormat("yyyyMMdd", Locale.ROOT).format(d) == SimpleDateFormat("yyyyMMdd", Locale.ROOT).format(today)
    val hourFmt = SimpleDateFormat("HH:mm", Locale("es")).format(d)
    return if (isToday) {
        "hoy $hourFmt"
    } else {
        "${SimpleDateFormat("d MMM", Locale("es")).format(d)} · $hourFmt"
    }
}
