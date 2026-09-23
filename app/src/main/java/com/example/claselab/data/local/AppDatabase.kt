package com.example.claselab.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.TypeConverters
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.example.claselab.data.model.ClaseEntity
import com.example.claselab.data.model.EventoEntity

@Database(entities = [ClaseEntity::class, EventoEntity::class], version = 2, exportSchema = false)
@TypeConverters(Converters::class)
abstract class AppDatabase : RoomDatabase() {
    abstract fun claseDao(): ClaseDao
    abstract fun eventoDao(): EventoDao

    companion object {
        private val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE clases ADD COLUMN notasPropias TEXT NOT NULL DEFAULT '[]'")
                db.execSQL("ALTER TABLE clases ADD COLUMN ultimoRepaso INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE clases ADD COLUMN proximoRepaso INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE clases ADD COLUMN intervaloDias INTEGER NOT NULL DEFAULT 0")
                db.execSQL("ALTER TABLE clases ADD COLUMN repasosCompletados INTEGER NOT NULL DEFAULT 0")
                db.execSQL("CREATE TABLE IF NOT EXISTS eventos (id TEXT NOT NULL, titulo TEXT NOT NULL, fecha INTEGER NOT NULL, tipo TEXT NOT NULL, materia TEXT NOT NULL, notas TEXT NOT NULL, completado INTEGER NOT NULL, PRIMARY KEY(id))")
            }
        }
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getDatabase(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                val instance = Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "claselab_database"
                ).addMigrations(MIGRATION_1_2).build()
                INSTANCE = instance
                instance
            }
        }
    }
}
