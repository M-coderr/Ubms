package com.ubms.shell;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.WebStorage;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * Server addresses, trusting the office server's certificate, and signing
 * this device out. Opened on first start, from the "Can't reach" screen,
 * and on the gate tablet by holding the clock for 3 seconds.
 */
public class SettingsActivity extends Activity {
    static final String EXTRA_FIRST_RUN = "firstRun";
    static final String EXTRA_SIGNED_OUT = "signedOut";

    private ServerConfig cfg;
    private EditText office, outside, settingsPin;
    private TextView status;
    private Button save;
    private String pin;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        cfg = new ServerConfig(this);
        pin = cfg.officePin();
        boolean face = "face".equals(BuildConfig.APP_KIND);

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(22);
        box.setPadding(pad, pad, pad, pad);

        box.addView(title(getString(R.string.app_name) + " — server"));
        box.addView(note("uBMS " + BuildConfig.VERSION_NAME + ". The screens come from your uBMS server, so they update when the server is updated."));

        box.addView(label("Office Wi-Fi address"));
        office = field(cfg.office(), "e.g. 192.168.1.5  (shown in the uBMS server window)");
        box.addView(office);
        box.addView(label("Outside address (optional)"));
        outside = field(cfg.outside(), "e.g. ubms.yourcompany.com");
        box.addView(outside);
        box.addView(note("The app tries the office address first, then the outside one."));

        if (face) {
            box.addView(label("Settings PIN for this tablet (optional)"));
            settingsPin = field(cfg.settingsPin(), "4–8 digits; asked before these settings open");
            settingsPin.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
            box.addView(settingsPin);
        }

        if (!pin.isEmpty()) box.addView(note("Trusted office server check code: " + Pinning.checkCode(pin)));

        status = note("");
        box.addView(status);

        save = button("Test & save", true);
        save.setOnClickListener(v -> testAndSave());
        box.addView(save);

        if (!getIntent().getBooleanExtra(EXTRA_FIRST_RUN, false)) {
            Button signOut = button(face ? "Sign this tablet out" : "Sign out of this phone", false);
            signOut.setOnClickListener(v -> confirmSignOut());
            box.addView(signOut);
            Button cancel = button("Cancel", false);
            cancel.setOnClickListener(v -> { setResult(RESULT_CANCELED); finish(); });
            box.addView(cancel);
        }

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(getColor(R.color.paper));
        scroll.addView(box);
        scroll.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets b = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
            v.setPadding(b.left, b.top, b.right, b.bottom);
            return WindowInsets.CONSUMED;
        });
        setContentView(scroll);
    }

    private void testAndSave() {
        final String a = ServerConfig.normalise(office.getText().toString());
        final String b = ServerConfig.normalise(outside.getText().toString());
        if (a.isEmpty() && b.isEmpty()) { status.setText("Enter at least one address."); return; }
        office.setText(a);
        outside.setText(b);
        save.setEnabled(false);
        status.setText("Testing…");
        new Thread(() -> {
            Pinning.Result ra = a.isEmpty() ? null : Pinning.probe(a, pin, 5000);
            Pinning.Result rb = b.isEmpty() ? null : Pinning.probe(b, pin, 6000);
            runOnUiThread(() -> afterTest(a, b, ra, rb));
        }, "test").start();
    }

    private void afterTest(String a, String b, Pinning.Result ra, Pinning.Result rb) {
        save.setEnabled(true);
        // a certificate we have not trusted yet: show its check code first
        Pinning.Result untrusted = ra != null && !ra.untrustedFp.isEmpty() ? ra : rb != null && !rb.untrustedFp.isEmpty() ? rb : null;
        if (untrusted != null) {
            final String fp = untrusted.untrustedFp;
            new AlertDialog.Builder(this)
                .setTitle("Trust this uBMS server?")
                .setMessage("Check code:\n\n" + Pinning.checkCode(fp) + "\n\nIt must match the \"App check code\" in the uBMS server window. If it does not match, press Cancel.")
                .setPositiveButton("It matches", (d, w) -> { pin = fp; testAndSave(); })
                .setNegativeButton("Cancel", null)
                .show();
            return;
        }
        StringBuilder sb = new StringBuilder();
        if (ra != null) sb.append("Office: ").append(ra.ok ? "OK" : ra.error).append('\n');
        if (rb != null) sb.append("Outside: ").append(rb.ok ? "OK" : rb.error).append('\n');
        if ((!a.isEmpty() && a.startsWith("http://")) || (!b.isEmpty() && b.startsWith("http://"))) {
            sb.append("Note: the camera (face punch) needs an https address.\n");
        }
        status.setText(sb.toString().trim());
        boolean anyOk = (ra != null && ra.ok) || (rb != null && rb.ok);
        if (anyOk) { store(a, b); return; }
        new AlertDialog.Builder(this)
            .setTitle("Server not reached")
            .setMessage(sb.toString().trim() + "\n\nSave these addresses anyway?")
            .setPositiveButton("Save anyway", (d, w) -> store(a, b))
            .setNegativeButton("Back", null)
            .show();
    }

    private void store(String a, String b) {
        String sp = settingsPin == null ? cfg.settingsPin() : settingsPin.getText().toString().trim();
        cfg.save(a, b, pin, sp);
        setResult(RESULT_OK);
        finish();
    }

    private void confirmSignOut() {
        new AlertDialog.Builder(this)
            .setTitle("Sign out?")
            .setMessage("The login saved on this device is removed. The server addresses stay.")
            .setPositiveButton("Sign out", (d, w) -> {
                CookieManager.getInstance().removeAllCookies(ok -> {
                    CookieManager.getInstance().flush();
                    WebStorage.getInstance().deleteAllData();
                    setResult(RESULT_OK, new Intent().putExtra(EXTRA_SIGNED_OUT, true));
                    finish();
                });
            })
            .setNegativeButton("Cancel", null)
            .show();
    }

    // ------------------------------------------------------------------ views
    private TextView title(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(22);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setTextColor(getColor(R.color.ink));
        return t;
    }

    private TextView label(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(14);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setTextColor(getColor(R.color.ink));
        t.setPadding(0, dp(16), 0, dp(4));
        return t;
    }

    private TextView note(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(13);
        t.setTextColor(getColor(R.color.muted));
        t.setPadding(0, dp(6), 0, dp(2));
        return t;
    }

    private EditText field(String value, String hint) {
        EditText e = new EditText(this);
        e.setText(value);
        e.setHint(hint);
        e.setSingleLine(true);
        e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        e.setTextColor(getColor(R.color.ink));
        e.setBackgroundColor(Color.WHITE);
        e.setPadding(dp(12), dp(12), dp(12), dp(12));
        return e;
    }

    private Button button(String text, boolean primary) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(16);
        b.setGravity(Gravity.CENTER);
        b.setTextColor(primary ? Color.WHITE : getColor(R.color.ink));
        b.setBackgroundColor(primary ? getColor(R.color.ink) : Color.WHITE);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(52));
        lp.topMargin = dp(14);
        b.setLayoutParams(lp);
        return b;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
