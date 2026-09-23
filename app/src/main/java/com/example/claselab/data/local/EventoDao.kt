package com.example.claselab.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.example.claselab.data.model.EventoEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface EventoDao {
    @Query("SELECT * FROM eventos ORDER BY completado ASC, fecha ASC")
    fun getAllEventos(): Flow<List<EventoEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertOrUpdate(evento: EventoEntity)

    @Query("DELETE FROM eventos WHERE id = :id")
    suspend fun deleteById(id: String)
}
