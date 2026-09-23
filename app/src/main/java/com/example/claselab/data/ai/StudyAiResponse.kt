package com.example.claselab.data.ai

import com.example.claselab.data.model.ConceptoModel
import com.example.claselab.data.model.FlashcardModel
import com.example.claselab.data.model.PreguntaExamenModel
import com.example.claselab.data.model.QuizPreguntaModel
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class StudyAiResponse(
    val resumen: String = "",
    @SerialName("puntos_clave")
    val puntosClave: List<String> = emptyList(),
    val conceptos: List<ConceptoModel> = emptyList(),
    @SerialName("notas_md")
    val notasMd: String = "",
    val quiz: List<QuizPreguntaModel> = emptyList(),
    val flashcards: List<FlashcardModel> = emptyList(),
    @SerialName("preguntas_examen")
    val preguntasExamen: List<PreguntaExamenModel> = emptyList(),
    @SerialName("errores_comunes")
    val erroresComunes: List<String> = emptyList()
)
