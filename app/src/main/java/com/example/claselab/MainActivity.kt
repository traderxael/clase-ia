package com.example.claselab

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.claselab.ui.components.ClaseLabBottomNav
import com.example.claselab.ui.components.ClaseLabTopBar
import com.example.claselab.ui.screens.AgendaScreen
import com.example.claselab.ui.screens.ClassDetailScreen
import com.example.claselab.ui.screens.HomeScreen
import com.example.claselab.ui.screens.ClassesListScreen
import com.example.claselab.ui.screens.RecorderScreen
import com.example.claselab.ui.screens.SettingsScreen
import com.example.claselab.ui.theme.ClaseLabTheme
import com.example.claselab.ui.viewmodel.ClaseLabViewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        setContent {
            val viewModel: ClaseLabViewModel = viewModel()
            val themeState by viewModel.theme.collectAsState()
            val isDarkTheme = themeState == "dark"

            val context = LocalContext.current

            var hasMicPermission by remember {
                mutableStateOf(
                    ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED
                )
            }

            val permissionLauncher = rememberLauncherForActivityResult(
                contract = ActivityResultContracts.RequestPermission()
            ) { isGranted ->
                hasMicPermission = isGranted
                if (!isGranted) {
                    Toast.makeText(context, "Se necesita permiso de micrófono para grabar clases.", Toast.LENGTH_LONG).show()
                }
            }

            val notificationPermissionLauncher = rememberLauncherForActivityResult(
                contract = ActivityResultContracts.RequestPermission()
            ) { }

            LaunchedEffect(Unit) {
                if (!hasMicPermission) {
                    permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                    ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                ) {
                    notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            }

            LaunchedEffect(viewModel) {
                viewModel.toastEvent.collect { message ->
                    Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
                }
            }

            ClaseLabTheme(darkTheme = isDarkTheme) {
                ClaseLabApp(
                    viewModel = viewModel,
                    isDarkTheme = isDarkTheme,
                    onToggleTheme = {
                        viewModel.setTheme(if (isDarkTheme) "light" else "dark")
                    }
                )
            }
        }
    }
}

@Composable
fun ClaseLabApp(
    viewModel: ClaseLabViewModel,
    isDarkTheme: Boolean,
    onToggleTheme: () -> Unit
) {
    var currentScreen by remember { mutableStateOf("inicio") }
    val selectedClaseId by viewModel.selectedClaseId.collectAsState()

    LaunchedEffect(selectedClaseId) {
        if (selectedClaseId != null) {
            currentScreen = "detalle"
        }
    }

    BackHandler(enabled = currentScreen == "detalle") {
        viewModel.selectClase(null)
        currentScreen = "clases"
    }

    Scaffold(
        topBar = {
            if (currentScreen != "detalle") {
                ClaseLabTopBar(
                    isDarkTheme = isDarkTheme,
                    onToggleTheme = onToggleTheme,
                    onOpenSettings = { currentScreen = "ajustes" }
                )
            }
        },
        bottomBar = {
            if (currentScreen != "detalle") {
                ClaseLabBottomNav(
                    currentRoute = currentScreen,
                    onNavigate = { route ->
                        currentScreen = route
                    }
                )
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            when (currentScreen) {
                "inicio" -> HomeScreen(
                    viewModel = viewModel,
                    onNavigateToAgenda = { currentScreen = "agenda" },
                    onNavigateToClasses = { currentScreen = "clases" },
                    onNavigateToRecord = { currentScreen = "grabar" },
                    onNavigateToDetail = { currentScreen = "detalle" }
                )
                "grabar" -> RecorderScreen(
                    viewModel = viewModel,
                    onNavigateToSettings = { currentScreen = "ajustes" }
                )
                "clases" -> ClassesListScreen(
                    viewModel = viewModel,
                    onNavigateToDetail = { currentScreen = "detalle" },
                    onNavigateToRecord = { currentScreen = "grabar" }
                )
                "agenda" -> AgendaScreen(viewModel = viewModel)
                "detalle" -> ClassDetailScreen(
                    viewModel = viewModel,
                    onNavigateBack = {
                        viewModel.selectClase(null)
                        currentScreen = "clases"
                    }
                )
                "ajustes" -> SettingsScreen(
                    viewModel = viewModel
                )
            }
        }
    }
}
