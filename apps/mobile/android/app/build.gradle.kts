import java.util.Base64

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

val journey = providers.gradleProperty("target").orNull?.endsWith("journey_test.dart") == true ||
    providers.environmentVariable("HULOG_JOURNEY").orNull == "true"

val staging = providers.environmentVariable("HULOG_STAGING").orNull == "true"
check(!staging || !journey) { "Integration tests and staging builds must be separate" }

fun signingValue(name: String): String =
    System.getenv(name)?.takeIf { it.isNotBlank() } ?: error("Missing staging signing setting: $name")

if (staging) {
    val defines = providers.gradleProperty("dart-defines").orNull.orEmpty()
        .split(",").filter { it.isNotEmpty() }.associate {
            val entry = String(Base64.getDecoder().decode(it), Charsets.UTF_8)
            entry.substringBefore("=") to entry.substringAfter("=")
        }
    check(defines["HULOG_ENV"] == "staging") { "Missing staging Dart configuration" }
    for (key in listOf("SUPABASE_URL", "HULOG_API")) {
        val approved = signingValue("STAGING_$key")
        check(approved.startsWith("https://") && defines[key] == approved) {
            "Unexpected staging origin: $key"
        }
    }
    check(!defines["SUPABASE_PUBLISHABLE_KEY"].isNullOrBlank()) { "Missing client key" }
}

android {
    namespace = "app.hulog.hulog"
    compileSdk = 36
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = when {
            journey -> "app.hulog.hulog.journey"
            staging -> "app.hulog.hulog.staging"
            else -> "app.hulog.hulog"
        }
        manifestPlaceholders["appLabel"] = when {
            journey -> "Hulog Journey"
            staging -> "Hulog Beta"
            else -> "hulog"
        }
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = 29
        targetSdk = 36
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (staging) {
            create("staging") {
                storeFile = file(signingValue("HULOG_KEYSTORE"))
                storePassword = signingValue("HULOG_STORE_PASSWORD")
                keyAlias = signingValue("HULOG_KEY_ALIAS")
                keyPassword = signingValue("HULOG_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            if (staging) {
                signingConfig = signingConfigs.getByName("staging")
            }
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
