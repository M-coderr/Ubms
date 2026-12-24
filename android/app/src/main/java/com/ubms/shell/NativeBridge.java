package com.ubms.shell;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.OutputStream;

/**
 * window.uBMSNative in the web pages (see js/native.js on the server).
 * Every call is refused unless the page on screen is from our own server.
 */
final class NativeBridge {
    private final MainActivity activity;

    NativeBridge(MainActivity activity) { this.activity = activity; }

    private boolean allowed() { return activity.pageIsOurs(); }

    @JavascriptInterface
    public String info() {
        try {
            JSONObject o = new JSONObject();
            o.put("app", BuildConfig.APP_KIND);
            o.put("version", BuildConfig.VERSION_NAME);
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    /** Says a short greeting aloud (gate kiosk). */
    @JavascriptInterface
    public void speak(String text) {
        if (!allowed()) return;
        Speaker s = activity.speaker();
        if (s != null) s.speak(text);
    }

    /** Same, with the voice, pitch and speed chosen by the page (JSON, see Speaker). */
    @JavascriptInterface
    public void speakWith(String text, String style) {
        if (!allowed()) return;
        Speaker s = activity.speaker();
        if (s != null) s.speak(text, style);
    }

    /** The tablet's English voices as JSON: { engine, voices: [{ name, lang, net, installed }] }. */
    @JavascriptInterface
    public String voices() {
        Speaker s = activity.speaker();
        return s == null || !s.ready() ? "{}" : s.voicesJson();
    }

    /** Is the tablet's voice ready? If not, the page uses the browser's own voice. */
    @JavascriptInterface
    public boolean canSpeak() {
        Speaker s = activity.speaker();
        return s != null && s.ready();
    }

    @JavascriptInterface
    public void printPage(String jobName) {
        if (!allowed()) return;
        activity.runOnUiThread(() -> {
            WebView web = activity.webView();
            if (web == null) return;
            PrintManager pm = (PrintManager) activity.getSystemService(android.content.Context.PRINT_SERVICE);
            String name = clean(jobName);
            pm.print(name, web.createPrintDocumentAdapter(name), new PrintAttributes.Builder().build());
        });
    }

    /** Prints a page made in a hidden frame (payslips, letters, reports). */
    @JavascriptInterface
    public void printHtml(String html, String jobName) {
        if (!allowed()) return;
        final String base = activity.currentBase();
        activity.runOnUiThread(() -> {
            final WebView printer = new WebView(activity);
            activity.keepPrinter(printer);
            printer.getSettings().setJavaScriptEnabled(false);
            printer.setWebViewClient(new WebViewClient() {
                private boolean done;
                @Override public void onPageFinished(WebView view, String url) {
                    if (done) return;
                    done = true;
                    PrintManager pm = (PrintManager) activity.getSystemService(android.content.Context.PRINT_SERVICE);
                    String name = clean(jobName);
                    pm.print(name, view.createPrintDocumentAdapter(name), new PrintAttributes.Builder().build());
                }
            });
            printer.loadDataWithBaseURL(base + "/", html, "text/html", "utf-8", null);
        });
    }

    /** Saves a file (CSV and the like) to Downloads/uBMS. */
    @JavascriptInterface
    public void saveFile(String name, String mime, String base64) {
        if (!allowed()) return;
        final String fileName = clean(name);
        try {
            byte[] data = Base64.decode(base64, Base64.DEFAULT);
            ContentResolver cr = activity.getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
            v.put(MediaStore.Downloads.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
            v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/uBMS");
            Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new IllegalStateException("Downloads folder not available");
            try (OutputStream out = cr.openOutputStream(uri)) { out.write(data); }
            activity.runOnUiThread(() -> {
                Toast.makeText(activity, "Saved to Downloads/uBMS/" + fileName, Toast.LENGTH_LONG).show();
                try {
                    Intent open = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    activity.startActivity(Intent.createChooser(open, "Open " + fileName));
                } catch (Exception ignored) { /* no app to open it: the toast says where it is */ }
            });
        } catch (Exception e) {
            activity.runOnUiThread(() -> Toast.makeText(activity, "Could not save " + fileName + ": " + e.getMessage(), Toast.LENGTH_LONG).show());
        }
    }

    @JavascriptInterface
    public void openSettings() {
        if (!allowed()) return;
        activity.runOnUiThread(activity::openSettingsGuarded);
    }

    @JavascriptInterface
    public void openExternal(String url) {
        if (!allowed() || url == null || !(url.startsWith("https://") || url.startsWith("http://") || url.startsWith("tel:") || url.startsWith("mailto:"))) return;
        activity.runOnUiThread(() -> {
            try { activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) { }
        });
    }

    private static String clean(String s) {
        String n = s == null ? "" : s.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]+", " ").trim();
        if (n.isEmpty()) n = "uBMS";
        return n.length() > 120 ? n.substring(0, 120) : n;
    }
}
