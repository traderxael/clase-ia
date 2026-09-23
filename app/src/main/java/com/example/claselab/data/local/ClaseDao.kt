package com.example.claselab.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.example.claselab.data.model.ClaseEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface ClaseDao {
    @Query("SELECT * FROM clases ORDER BY fecha DESC")
    fun getAllClases(): Flow<List<ClaseEntity>>

    @Query("SELECT * FROM clases WHERE id = :id")
    fun getClaseById(id: String): Flow<ClaseEntity?>

    @Query("SELECT * FROM clases WHERE id = :id")
    suspend fun getClaseByIdSync(id: String): ClaseEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertOrUpdate(clase: ClaseEntity)

    @Query("DELETE FROM clases WHERE id = :id")
    suspend fun deleteById(id: String)
}
