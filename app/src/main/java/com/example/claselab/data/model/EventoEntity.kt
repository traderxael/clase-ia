package com.example.claselab.data.model

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "eventos")
data class EventoEntity(
    @PrimaryKey val id: String,
    val titulo: String,
    val fecha: Long,
    val tipo: String = "examen",
    val materia: String = "",
    val notas: String = "",
    val completado: Boolean = false
)
