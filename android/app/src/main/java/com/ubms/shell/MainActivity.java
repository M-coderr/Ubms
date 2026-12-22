package com.ubms.shell;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.admin.DevicePolicyManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.security.cert.X509Certificate;

/**
 * The whole app: a full-screen view of the uBMS server's screens, with the
 * camera, file picker, printing and downloads wired to Android.
 * The screens themselves come from the server, so updating the server
 * updates every phone and tablet without reinstalling the app.
 */
public class MainActivity extends Activity {
    private static final int REQ_SETTINGS = 1;
    private static final int REQ_FILE = 2;
    private static final int REQ_CAMERA = 3;

    private ServerConfig cfg;
    private FrameLayout root;
    private WebView web;
    private View cover;
    private String base = "";
    private volatile String pageUrl = "";
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingCamera;
    private WebView printer;
    private boolean isFace;
    private int connectRun;
    private boolean mainFrameFailed;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        cfg = new ServerConfig(this);
        isFace = "face".equals(BuildConfig.APP_KIND);
        if (isFace) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.paper));
        web = buildWebView();
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
            v.setPadding(bars.left, isFace ? 0 : bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        });

        if (!cfg.isSet()) {
            startActivityForResult(new Intent(this, SettingsActivity.class).putExtra(SettingsActivity.EXTRA_FIRST_RUN, true), REQ_SETTINGS);
            showMessage("Set up uBMS", "Enter the server address to start.", false);
        } else {
            connect();
        }
    }

    // ------------------------------------------------------------------ web view
    @SuppressLint("SetJavaScriptEnabled")
    private WebView buildWebView() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebView w = new WebView(this);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setUserAgentString(s.getUserAgentString() + " uBMSApp/" + BuildConfig.VERSION_NAME + " (" + BuildConfig.APP_KIND + ")");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, false);
        w.addJavascriptInterface(new NativeBridge(this), "uBMSNative");

        w.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (cfg.isOurs(url)) return false;
                openOutside(req.getUrl());
                return true;
            }

            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                pageUrl = url;
                mainFrameFailed = false;
            }

            @Override public void onPageFinished(WebView view, String url) {
                pageUrl = url;
                if (cfg.isOurs(url) && !mainFrameFailed) hideCover();
            }

            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                X509Certificate cert = error.getCertificate() != null ? error.getCertificate().getX509Certificate() : null;
                String pin = cfg.officePin();
                if (cert != null && !pin.isEmpty() && pin.equalsIgnoreCase(Pinning.fingerprint(cert)) && cfg.isOurs(error.getUrl())) {
                    handler.proceed();
                } else {
                    handler.cancel();
                    mainFrameFailed = true;
                    showMessage("Server not trusted", "The office server's certificate has changed. Open Settings and check the code shown in the uBMS server window.", true);
                }
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (!req.isForMainFrame()) return;
                mainFrameFailed = true;
                showMessage("Can't reach uBMS", "Check the Wi-Fi or mobile data, and that the uBMS server is running.\n(" + err.getDescription() + ")", true);
            }
        });

        w.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> handlePermission(request));
            }

            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });
        return w;
    }

    private void handlePermission(PermissionRequest request) {
        boolean wantsCamera = false;
        for (String r : request.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) wantsCamera = true;
        if (!wantsCamera || !cfg.isOurs(request.getOrigin().toString())) { request.deny(); return; }
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
        } else {
            if (pendingCamera != null) pendingCamera.deny();
            pendingCamera = request;
            requestPermissions(new String[] { Manifest.permission.CAMERA }, REQ_CAMERA);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code != REQ_CAMERA || pendingCamera == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            pendingCamera.grant(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
        } else {
            pendingCamera.deny();
        }
        pendingCamera = null;
    }

    // ------------------------------------------------------------------ connecting
    /** Tries the office address, then the outside one, and opens the first that answers. */
    private void connect() {
        final int run = ++connectRun;
        showLoading();
        final String[] list = cfg.candidates();
        final String pin = cfg.officePin();
        new Thread(() -> {
            StringBuilder why = new StringBuilder();
            boolean untrusted = false;
            for (String b : list) {
                Pinning.Result r = Pinning.probe(b, pin, 4000);
                if (r.ok) {
                    runOnUiThread(() -> { if (run == connectRun) open(b); });
                    return;
                }
                if (!r.untrustedFp.isEmpty()) untrusted = true;
                why.append("\n• ").append(b).append(" — ").append(r.error);
            }
            final boolean u = untrusted;
            runOnUiThread(() -> {
                if (run != connectRun) return;
                if (list.length == 0) showMessage("Set up uBMS", "No server address saved yet.", true);
                else if (u) showMessage("Server not trusted", "The office server's certificate is new or has changed. Open Settings, press Test & save, and compare the check code with the uBMS server window." + why, true);
                else showMessage("Can't reach uBMS", "Check the Wi-Fi or mobile data, and that the uBMS server is running." + why, true);
            });
        }, "connect").start();
    }

    private void open(String b) {
        base = b;
        cfg.setLastGood(b);
        web.loadUrl(b + BuildConfig.START_PATH);
    }

    String currentBase() { return base; }
    WebView webView() { return web; }
    boolean pageIsOurs() { return cfg.isOurs(pageUrl); }
    void keepPrinter(WebView w) { printer = w; }

    private void openOutside(Uri uri) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) { }
    }

    // ------------------------------------------------------------------ cover screens
    private void showLoading() {
        LinearLayout box = coverBox();
        ProgressBar p = new ProgressBar(this);
        box.addView(p);
        box.addView(text("Connecting to uBMS…", 17, true));
        setCover(box);
    }

    private void showMessage(String title, String detail, boolean withButtons) {
        LinearLayout box = coverBox();
        box.addView(text(title, 22, true));
        TextView d = text(detail, 15, false);
        d.setTextColor(getColor(R.color.muted));
        box.addView(d);
        if (withButtons) {
            Button retry = button("Try again", true);
            retry.setOnClickListener(v -> connect());
            Button settings = button("Settings", false);
            settings.setOnClickListener(v -> openSettingsGuarded());
            box.addView(retry);
            box.addView(settings);
        }
        setCover(box);
    }

    private LinearLayout coverBox() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        int pad = dp(28);
        box.setPadding(pad, pad, pad, pad);
        box.setBackgroundColor(getColor(R.color.paper));
        box.setClickable(true);
        return box;
    }

    private TextView text(String s, int sp, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(getColor(R.color.ink));
        t.setGravity(Gravity.CENTER);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setPadding(0, dp(10), 0, dp(6));
        return t;
    }

    private Button button(String label, boolean primary) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTextColor(primary ? Color.WHITE : getColor(R.color.ink));
        b.setBackgroundColor(primary ? getColor(R.color.ink) : Color.WHITE);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(240), dp(52));
        lp.topMargin = dp(12);
        b.setLayoutParams(lp);
        return b;
    }

    private void setCover(View v) {
        if (cover != null) root.removeView(cover);
        cover = v;
        root.addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void hideCover() {
        if (cover != null) { root.removeView(cover); cover = null; }
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    // ------------------------------------------------------------------ settings
    /** On the gate tablet the settings can be protected by a PIN. */
    void openSettingsGuarded() {
        String pin = cfg.settingsPin();
        if (pin.isEmpty()) { startActivityForResult(new Intent(this, SettingsActivity.class), REQ_SETTINGS); return; }
        EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        input.setHint("Settings PIN");
        new AlertDialog.Builder(this)
            .setTitle("Settings PIN")
            .setView(input)
            .setPositiveButton("Open", (d, w) -> {
                if (pin.equals(input.getText().toString())) startActivityForResult(new Intent(this, SettingsActivity.class), REQ_SETTINGS);
                else new AlertDialog.Builder(this).setMessage("Wrong PIN").setPositiveButton("OK", null).show();
            })
            .setNegativeButton("Cancel", null)
            .show();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == REQ_FILE) {
            if (fileCallback != null) fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileCallback = null;
        } else if (code == REQ_SETTINGS) {
            if (result == RESULT_OK) {
                if (data != null && data.getBooleanExtra(SettingsActivity.EXTRA_SIGNED_OUT, false)) {
                    web.clearCache(false);
                    web.loadUrl("about:blank");
                }
                connect();
            } else if (!cfg.isSet()) {
                finish();
            }
        }
    }

    // ------------------------------------------------------------------ life cycle
    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (isFace) {
            hideSystemBars();
            DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
            if (dpm != null && dpm.isLockTaskPermitted(getPackageName())) {
                try { startLockTask(); } catch (Exception ignored) { }
            }
        }
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        web.onPause();
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && isFace) hideSystemBars();
    }

    private void hideSystemBars() {
        WindowInsetsController c = getWindow().getInsetsController();
        if (c == null) return;
        c.hide(WindowInsets.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (cover == null && web.canGoBack()) { web.goBack(); return; }
        if (isFace) return; // the gate tablet stays on the kiosk
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (printer != null) printer.destroy();
        web.destroy();
        super.onDestroy();
    }
}
