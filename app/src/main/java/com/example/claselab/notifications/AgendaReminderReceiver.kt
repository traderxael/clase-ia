package com.example.claselab.notifications

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.example.claselab.MainActivity
import com.example.claselab.R
import com.example.claselab.data.model.EventoEntity
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object AgendaNotifier {
    private const val CHANNEL_ID = "claselab_agenda"
    private const val EXTRA_ID = "evento_id"
    private const val EXTRA_TITLE = "evento_titulo"
    private const val EXTRA_DATE = "evento_fecha"
    private const val EXTRA_MATTER = "evento_materia"

    fun schedule(context: Context, evento: EventoEntity) {
        val triggerAt = evento.fecha - 24 * 60 * 60 * 1000L
        if (triggerAt <= System.currentTimeMillis()) return
        val pendingIntent = pendingIntent(context, evento)
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent)
    }

    fun cancel(context: Context, eventoId: String) {
        val intent = Intent(context, AgendaReminderReceiver::class.java)
        val pendingIntent = PendingIntent.getBroadcast(
            context,
            eventoId.hashCode(),
            intent,
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        if (pendingIntent != null) {
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            alarmManager.cancel(pendingIntent)
            pendingIntent.cancel()
        }
    }

    private fun pendingIntent(context: Context, evento: EventoEntity): PendingIntent {
        val intent = Intent(context, AgendaReminderReceiver::class.java)
            .putExtra(EXTRA_ID, evento.id)
            .putExtra(EXTRA_TITLE, evento.titulo)
            .putExtra(EXTRA_DATE, evento.fecha)
            .putExtra(EXTRA_MATTER, evento.materia)
        return PendingIntent.getBroadcast(
            context,
            evento.id.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}

class AgendaReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        createChannel(context)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) return

        val title = intent.getStringExtra("evento_titulo") ?: "Evento próximo"
        val fecha = intent.getLongExtra("evento_fecha", System.currentTimeMillis())
        val materia = intent.getStringExtra("evento_materia").orEmpty()
        val dateText = SimpleDateFormat("EEE d MMM · HH:mm", Locale("es")).format(Date(fecha))
        val openIntent = PendingIntent.getActivity(
            context,
            intent.getStringExtra("evento_id")?.hashCode() ?: 0,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(context, AgendaReminderReceiver.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Mañana: $title")
            .setContentText(listOf(dateText, materia).filter { it.isNotBlank() }.joinToString(" · "))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(openIntent)
            .build()
        NotificationManagerCompat.from(context).notify(title.hashCode(), notification)
    }

    companion object {
        const val CHANNEL_ID = "claselab_agenda"

        fun createChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "Agenda de exámenes",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply { description = "Avisos de exámenes, entregas y eventos" }
                context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
            }
        }
    }
}
