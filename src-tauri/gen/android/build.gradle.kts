buildscript {
    repositories {
        google()
        mavenCentral()
    }
    dependencies {
        classpath("com.android.tools.build:gradle:8.11.0")
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:1.9.25")
    }
}

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

// The Android Gradle plugin would otherwise ask for its own default (35.0.0).
// 36.1.0 is the version of DOCS/ARCHITECTURE.md VB-P.1.4 and of the shared Tauri 2 tools on ct112.
subprojects {
    plugins.withId("com.android.base") {
        extensions.configure<com.android.build.gradle.BaseExtension>("android") {
            buildToolsVersion = "36.1.0"
        }
    }
}

tasks.register("clean").configure {
    delete("build")
}
