package com.example.claselab.data.model

import kotlinx.serialization.Serializable

@Serializable
data class MarcaModel(
    val seg: Int = 1,
    val t: Long = 0L,
    val label: String = ""
)

@Serializable
data class ConceptoModel(
    val termino: String = "",
    val definicion: String = ""
)

@Serializable
data class QuizPreguntaModel(
    val tipo: String = "opciones", // "opciones" or "vf"
    val pregunta: String = "",
    val opciones: List<String> = emptyList(),
    val correcta: Int = 0,
    val explicacion: String = ""
)

@Serializable
data class FlashcardModel(
    val frente: String = "",
    val reverso: String = ""
)

@Serializable
data class PreguntaExamenModel(
    val pregunta: String = "",
    val respuesta: String = ""
)

@Serializable
data class QuizIntentoModel(
    val fecha: String = "",
    val bien: Int = 0,
    val total: Int = 0
)

@Serializable
data class NotaPropiaModel(
    val id: String = "",
    val texto: String = "",
    val t: Long = 0L,
    val creada: Long = System.currentTimeMillis(),
    val adjuntos: List<String> = emptyList()
)

@Serializable
data class DominioModel(
    val quizMejor: Int? = null,
    val quizHistorial: List<QuizIntentoModel> = emptyList(),
    val tarjetasSabidas: List<Int> = emptyList()
)
