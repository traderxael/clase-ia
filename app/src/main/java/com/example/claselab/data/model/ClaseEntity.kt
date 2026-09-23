package com.example.claselab.data.model

import androidx.room.Entity
import androidx.room.PrimaryKey
import kotlinx.serialization.Serializable

@Entity(tableName = "clases")
@Serializable
data class ClaseEntity(
    @PrimaryKey
    val id: String,
    val titulo: String,
    val fecha: Long = System.currentTimeMillis(),
    val duracion: Long = 0L,
    val audioPath: String? = null,
    val audioSegments: List<String> = emptyList(),
    val marcas: List<MarcaModel> = emptyList(),
    val transcripcion: String = "",
    val idioma: String = "",
    val resumen: String = "",
    val puntosClave: List<String> = emptyList(),
    val conceptos: List<ConceptoModel> = emptyList(),
    val notasMd: String = "",
    val quiz: List<QuizPreguntaModel> = emptyList(),
    val flashcards: List<FlashcardModel> = emptyList(),
    val preguntasExamen: List<PreguntaExamenModel> = emptyList(),
    val erroresComunes: List<String> = emptyList(),
    val notasPropias: List<NotaPropiaModel> = emptyList(),
    val materia: String = "",
    val favorito: Boolean = false,
    val estado: String = "grabada", // "grabada", "transcribiendo", "transcrita", "estudio"
    val quizMejor: Int? = null,
    val quizHistorial: List<QuizIntentoModel> = emptyList(),
    val tarjetasSabidas: List<Int> = emptyList(),
    val ultimoRepaso: Long = 0L,
    val proximoRepaso: Long = 0L,
    val intervaloDias: Int = 0,
    val repasosCompletados: Int = 0
)
