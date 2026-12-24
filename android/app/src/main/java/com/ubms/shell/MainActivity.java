package com.ubms.shell;

import android.Manifest;
import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.admin.DevicePolicyManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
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
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.security.cert.X509Certificate;
import java.util.Arrays;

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
    private boolean probing;           // addresses still being checked in the background
    private Pinning.Result[] probeResults;
    private String[] probeList;
    private ObjectAnimator pulse;
    private TextView loadingText;
    private Speaker speaker;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        cfg = new ServerConfig(this);
        isFace = "face".equals(BuildConfig.APP_KIND);
        if (isFace) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            speaker = new Speaker(this); // greetings on punch; starts while the page loads
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.night));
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
            showMessage("Set up uBMS", "Enter the server address to start.", "", false);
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

            @Override public void onPageCommitVisible(WebView view, String url) {
                // the page has painted: show it now rather than after every script loads
                if (cfg.isOurs(url) && !mainFrameFailed) hideCover();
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
                    if (!isCurrent(error.getUrl())) return; // an earlier attempt, already replaced
                    mainFrameFailed = true;
                    if (probing) return; // the background check decides what to show
                    showMessage("Server not trusted", "The office server's certificate has changed. Open Settings and check the code shown in the uBMS server window.", "", true);
                }
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (!req.isForMainFrame() || !isCurrent(req.getUrl().toString())) return;
                mainFrameFailed = true;
                if (probing) return; // the background check decides what to show
                showMessage("Can't reach uBMS", "Check the Wi-Fi or mobile data, and that the uBMS server is running.", String.valueOf(err.getDescription()), true);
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
    /**
     * Opens the address that worked last time straight away, and meanwhile
     * checks every saved address at the same time. If the last one no longer
     * answers (for example the tablet left the office Wi-Fi), the next one
     * that does is opened instead, without waiting for the page to time out.
     */
    private void connect() {
        final int run = ++connectRun;
        final String[] list = cfg.candidates();
        if (list.length == 0) { showMessage("Set up uBMS", "No server address saved yet.", "", true); return; }
        final String last = cfg.lastGood();
        final boolean direct = !last.isEmpty() && Arrays.asList(list).contains(last);
        showLoading(direct ? "Opening " + getString(R.string.app_name) + "…" : "Finding the uBMS server…");
        probing = true;
        probeList = list;
        probeResults = new Pinning.Result[list.length];
        base = "";
        if (direct) open(last);
        final String pin = cfg.officePin();
        for (int i = 0; i < list.length; i++) {
            final int k = i;
            new Thread(() -> {
                Pinning.Result r = Pinning.probe(list[k], pin, 3500);
                runOnUiThread(() -> {
                    if (run != connectRun) return;
                    probeResults[k] = r;
                    decide();
                });
            }, "probe-" + k).start();
        }
    }

    /** The first address in preference order that answered wins; earlier ones must have failed. */
    private void decide() {
        if (!probing) return;
        for (int i = 0; i < probeList.length; i++) {
            Pinning.Result r = probeResults[i];
            if (r == null) return; // still waiting for a preferred address
            if (r.ok) {
                probing = false;
                if (!probeList[i].equals(base) || mainFrameFailed) open(probeList[i]);
                else if (loadingText != null) loadingText.setText("Loading screens…");
                return;
            }
        }
        probing = false;
        boolean untrusted = false;
        StringBuilder why = new StringBuilder();
        for (int i = 0; i < probeList.length; i++) {
            if (!probeResults[i].untrustedFp.isEmpty()) untrusted = true;
            if (why.length() > 0) why.append('\n');
            why.append(probeList[i]).append("  —  ").append(probeResults[i].error);
        }
        if (cover == null && !mainFrameFailed) return; // the page is up after all
        web.stopLoading();
        if (untrusted) showMessage("Server not trusted", "The office server's certificate is new or has changed. Open Settings, press Test & save, and compare the check code with the uBMS server window.", why.toString(), true);
        else showMessage("Can't reach uBMS", "Check the Wi-Fi or mobile data, and that the uBMS server is running.", why.toString(), true);
    }

    private void open(String b) {
        base = b;
        mainFrameFailed = false;
        cfg.setLastGood(b);
        web.loadUrl(b + BuildConfig.START_PATH);
    }

    /** Is this URL on the address being opened now (not one tried earlier)? */
    private boolean isCurrent(String url) {
        return !base.isEmpty() && ServerConfig.originOf(url).equals(ServerConfig.originOf(base));
    }

    String currentBase() { return base; }
    WebView webView() { return web; }
    boolean pageIsOurs() { return cfg.isOurs(pageUrl); }
    void keepPrinter(WebView w) { printer = w; }
    Speaker speaker() { return speaker; }

    private void openOutside(Uri uri) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) { }
    }

    // ------------------------------------------------------------------ cover screens
    // Shown while connecting and when something is wrong. Same colours and
    // icon as the start-up splash, so opening the app looks like one screen.
    private void showLoading(String label) {
        LinearLayout box = coverBox();
        ImageView logo = logo(false);
        box.addView(logo);
        box.addView(text(getString(R.string.app_name), 26, true, Color.WHITE, 22));
        loadingText = text(label, 15, false, getColor(R.color.slate), 6);
        box.addView(loadingText);
        ProgressBar bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setIndeterminate(true);
        bar.setIndeterminateTintList(ColorStateList.valueOf(getColor(R.color.good)));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(180), dp(4));
        lp.topMargin = dp(26);
        box.addView(bar, lp);
        setCover(wrap(box));
        pulse = ObjectAnimator.ofPropertyValuesHolder(logo,
            PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.06f),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.06f));
        pulse.setDuration(900);
        pulse.setRepeatMode(ValueAnimator.REVERSE);
        pulse.setRepeatCount(ValueAnimator.INFINITE);
        pulse.start();
    }

    private void showMessage(String title, String detail, String technical, boolean withButtons) {
        LinearLayout box = coverBox();
        box.addView(logo(true));
        box.addView(text(title, 24, true, Color.WHITE, 22));
        TextView d = text(detail, 16, false, getColor(R.color.slate), 8);
        d.setMaxWidth(dp(460));
        d.setLineSpacing(0, 1.15f);
        box.addView(d);
        if (technical != null && !technical.isEmpty()) {
            TextView t = text(technical, 12, false, getColor(R.color.muted), 14);
            t.setTypeface(Typeface.MONOSPACE);
            t.setMaxWidth(dp(520));
            box.addView(t);
        }
        if (withButtons) {
            Button retry = button("Try again", true);
            retry.setOnClickListener(v -> connect());
            Button settings = button("Settings", false);
            settings.setOnClickListener(v -> openSettingsGuarded());
            LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams) retry.getLayoutParams();
            lp.topMargin = dp(28);
            box.addView(retry);
            box.addView(settings);
        }
        setCover(wrap(box));
    }

    private LinearLayout coverBox() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        int pad = dp(28);
        box.setPadding(pad, pad, pad, pad);
        return box;
    }

    /** Full-screen background with the version in the corner. */
    private View wrap(LinearLayout box) {
        FrameLayout f = new FrameLayout(this);
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[] { getColor(R.color.ink), getColor(R.color.night) });
        f.setBackground(bg);
        f.setClickable(true);
        f.addView(box, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        TextView v = text("v" + BuildConfig.VERSION_NAME, 12, false, getColor(R.color.muted), 0);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        lp.bottomMargin = dp(18);
        f.addView(v, lp);
        return f;
    }

    private ImageView logo(boolean problem) {
        ImageView i = new ImageView(this);
        i.setImageResource(R.drawable.ic_launcher_foreground);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(getColor(R.color.card));
        circle.setStroke(dp(2), getColor(problem ? R.color.bad : R.color.card_edge));
        i.setBackground(circle);
        i.setLayoutParams(new LinearLayout.LayoutParams(dp(132), dp(132)));
        return i;
    }

    private TextView text(String s, int sp, boolean bold, int color, int topDp) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        if (bold) t.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        t.setPadding(0, dp(topDp), 0, 0);
        return t;
    }

    private Button button(String label, boolean primary) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        b.setTextColor(primary ? getColor(R.color.night) : Color.WHITE);
        b.setStateListAnimator(null);
        GradientDrawable shape = new GradientDrawable();
        shape.setCornerRadius(dp(14));
        shape.setColor(primary ? getColor(R.color.good) : Color.TRANSPARENT);
        if (!primary) shape.setStroke(dp(1), getColor(R.color.card_edge));
        b.setBackground(shape);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(260), dp(54));
        lp.topMargin = dp(12);
        b.setLayoutParams(lp);
        return b;
    }

    private void setCover(View v) {
        stopPulse();
        if (cover != null) root.removeView(cover);
        cover = v;
        root.addView(v, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void hideCover() {
        if (cover == null) return;
        stopPulse();
        final View c = cover;
        cover = null;
        loadingText = null;
        c.animate().alpha(0f).setDuration(220).withEndAction(() -> root.removeView(c)).start();
    }

    private void stopPulse() {
        if (pulse != null) { pulse.cancel(); pulse = null; }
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
        if (speaker != null) speaker.shutdown();
        web.destroy();
        super.onDestroy();
    }
}
