# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# Native shared asset plugin is registered by its class name from Rust;
# Tauri invokes the annotated command/callback and argument setters reflectively.
-keep class mba.robin.helloword.SharedAssetsPlugin { *; }
-keep class mba.robin.helloword.SharedAssetsArgs { *; }

# L.47.3 (Android): ONNX Runtime's native library finds its Java classes and
# their constructors by name (TensorInfo, OnnxTensor, MapInfo, SequenceInfo,
# OrtException …) and the package ships no keep rules of its own, so the
# release build's shrinker must leave the whole package as it is.
-keep class ai.onnxruntime.** { *; }

# L.47.3 (Android): the native voice plugin is registered by its class name from
# Rust, and Tauri calls its commands and fills its argument classes reflectively.
-keep class mba.robin.helloword.KokoroNativePlugin { *; }
-keep class mba.robin.helloword.KokoroControlArgs { *; }
-keep class mba.robin.helloword.KokoroSynthesizeArgs { *; }
