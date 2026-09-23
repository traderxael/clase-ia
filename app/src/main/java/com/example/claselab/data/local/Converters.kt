package com.example.claselab.data.local

import androidx.room.TypeConverter
import com.example.claselab.data.model.ConceptoModel
import com.example.claselab.data.model.FlashcardModel
import com.example.claselab.data.model.MarcaModel
import com.example.claselab.data.model.NotaPropiaModel
import com.example.claselab.data.model.PreguntaExamenModel
import com.example.claselab.data.model.QuizIntentoModel
import com.example.claselab.data.model.QuizPreguntaModel
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class Converters {
    private val json = Json { ignoreUnknownKeys = true }

    @TypeConverter
    fun fromStringList(value: List<String>?): String = json.encodeToString(value ?: emptyList())

    @TypeConverter
    fun toStringList(value: String?): List<String> =
        if (value.isNullOrEmpty()) emptyList() else try { json.decodeFromString(value) } catch (e: Exception) { emptyList() }

    @TypeConverter
    fun fromIntList(value: List<Int>?): String = json.encodeToString(value ?: emptyList())

    @TypeConverter
    fun toIntList(value: String?): List<Int> =
        if (value.isNullOrEmpty()) emptyList() else try { json.decodeFromString(value) } catch (e: Exception) { emptyList() }

    @TypeConverter
    fun fromMarcaList(value: List<MarcaModel>?): String = json.encodeToString(value ?: emptyList())

    @TypeConverter
    fun toMarcaList(value: String?): List<MarcaModel> =
        if (value.isNullOrEmpty()) emptyList() else try { json.decodeFromString(value) } catch (e: Exception) { emptyList() }

    @TypeConverter
    fun fromConceptoList(value: List<ConceptoModel>?): String = json.encodeToString(value ?: emptyList())

    @TypeConverter
    fun toConceptoList(value: String?): List<ConceptoModel> =
        if (value.isNullOrEmpty()) emptyList() else try { json.decodeFromString(value) } catch (e: Exception) { emptyList() }

    @TypeConverter
    fun fromQuizPreguntaList(value: List<QuizPreguntaModel>?): String = json.encodeToString(value ?: emptyList())

    @TypeConverter
    fun toQuizPreguntaList(value: String?): List<QuizPreguntaModel> =
        if (value.isNullOrEmpty()) emptyList() else try { json.decodeFromString(value) } catch (e: Exception) { emptyList() }

    @TypeConverter
    fun fromFlashcardList(value: List<FlashcardModel>?): String = json.encodeToString(value ?: emptyList())

    @TypeConverter
    fun toFlashcardList(value: String?): List<FlashcardModel> =
        if (value.isNullOrEmpty()) emptyList() else try { json.decodeFromString(value) } catch (e: Exception) { emptyList() }

    @TypeConverter
    fun fromPreguntaExamenList(value: List<PreguntaExamenModel>?): String = json.encodeToString(value ?: emptyList())

    @TypeConverter
    fun toPreguntaExamenList(value: String?): List<PreguntaExamenModel> =
        if (value.isNullOrEmpty()) emptyList() else try { json.decodeFromString(value) } catch (e: Exception) { emptyList() }

    @TypeConverter
    fun fromQuizIntentoList(value: List<QuizIntentoModel>?): String = json.encodeToString(value ?: emptyList())

    @TypeConverter
    fun toQuizIntentoList(value: String?): List<QuizIntentoModel> =
        if (value.isNullOrEmpty()) emptyList() else try { json.decodeFromString(value) } catch (e: Exception) { emptyList() }

    @TypeConverter
    fun fromNotaPropiaList(value: List<NotaPropiaModel>?): String = json.encodeToString(value ?: emptyList())

    @TypeConverter
    fun toNotaPropiaList(value: String?): List<NotaPropiaModel> =
        if (value.isNullOrEmpty()) emptyList() else try { json.decodeFromString(value) } catch (e: Exception) { emptyList() }
}
