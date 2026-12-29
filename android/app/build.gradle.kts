import java.util.Properties

plugins {
    id("com.android.application")
}

val appVersion = providers.gradleProperty("tivitube.version").get()

// Not in the repository: without it the release build is not signed.
val signing = Properties().apply { rootProject.file("keystore.properties").takeIf { it.exists() }?.inputStream()?.use(::load) }

android {
    namespace = "app.tivitube"
    compileSdk {
        version = release(37) { minorApiLevel = 2 }
    }

    defaultConfig {
        // Android knows an installed app by this id: a new one would lose the sign-in and the updates
        applicationId = "app.tivitube"
        minSdk = 26
        targetSdk = 37
        versionName = appVersion
        // 0.1.0 -> 100, 1.2.3 -> 10203
        versionCode = appVersion.split(".").fold(0) { n, part -> n * 100 + part.toInt() }
    }
    signingConfigs {
        if (signing.isNotEmpty()) create("release") {
            storeFile = rootProject.file(signing.getProperty("file"))
            storePassword = signing.getProperty("password")
            keyAlias = "tivitube"
            keyPassword = signing.getProperty("password")
        }
    }
    buildTypes {
        // Stands beside the real app
        debug { applicationIdSuffix = ".debug" }
        release { signingConfig = signingConfigs.findByName("release") }
    }
    buildFeatures { buildConfig = true }
    // The pages, built by `pnpm run pack:android`
    sourceSets["main"].assets.srcDir(rootProject.file("../dist/android"))
}

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
}
