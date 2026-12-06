plugins {
    id("com.android.application")
}

val releaseKeystore = File(System.getProperty("user.home"), ".android/debug.keystore")

android {
    namespace = "com.memoreminder.app"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = "com.memoreminder.app"
        minSdk = 26
        targetSdk = 34
        versionCode = 9
        versionName = "1.3.5"
    }

    signingConfigs {
        create("release") {
            storeFile = releaseKeystore
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfig = signingConfigs.getByName("release")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = false
    }

    lint {
        abortOnError = false
    }
}

// release 缺少签名文件时给出可操作的清晰报错（不影响 assembleDebug）。
tasks.matching { it.name == "preReleaseBuild" }.configureEach {
    doFirst {
        if (!releaseKeystore.isFile) {
            throw GradleException(
                "找不到 release 签名用的 debug keystore: " + releaseKeystore.absolutePath +
                    "。可先用 keytool 生成: keytool -genkeypair -keystore \"" +
                    releaseKeystore.absolutePath +
                    "\" -alias androiddebugkey -storepass android -keypass android -keyalg RSA -validity 10000 -dname \"CN=Android Debug,O=Android,C=US\""
            )
        }
    }
}
