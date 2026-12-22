# The web pages call these methods by name
-keepclassmembers class com.ubms.shell.NativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
