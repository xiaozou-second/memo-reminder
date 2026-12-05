# WebView 通过反射调用 @JavascriptInterface 方法，必须保留方法名与注解。
-keepattributes *Annotation*,JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Android 组件由系统按 Manifest 反射实例化，保留类与全部成员。
-keep class com.memoreminder.app.MainActivity { *; }
-keep class com.memoreminder.app.ReminderActivity { *; }
-keep class com.memoreminder.app.AlarmReceiver { *; }
-keep class com.memoreminder.app.BootReceiver { *; }
-keep class com.memoreminder.app.KeepAliveService { *; }
-keep class com.memoreminder.app.MainActivity$NativeBridge { *; }

# 防御性保留 Parcelable 的 CREATOR（当前未使用，便于以后扩展）。
-keepclassmembers class * implements android.os.Parcelable {
    public static final android.os.Parcelable$Creator *;
}
