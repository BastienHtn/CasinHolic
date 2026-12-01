plugins {
    id("com.android.application")
}

// Adresse de l'écran TV ouverte par l'appli (modifiable au build : -PcasinholicUrl=https://...)
val casinholicUrl: String = (project.findProperty("casinholicUrl") as String?) ?: "https://casinholic.onrender.com/"

android {
    namespace = "com.casinholic.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.casinholic.tv"
        minSdk = 21
        targetSdk = 35
        versionCode = ((project.findProperty("versionCode") as String?) ?: "1").toInt()
        versionName = "1.0"
        buildConfigField("String", "HOST_URL", "\"$casinholicUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        // L'APK « debug » est signé automatiquement : il s'installe directement sur la TV.
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
