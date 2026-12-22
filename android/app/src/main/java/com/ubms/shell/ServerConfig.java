package com.ubms.shell;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

/**
 * The two addresses the app can reach the uBMS server on, and the office
 * certificate the person chose to trust.
 *   office  – https://192.168.x.x:8443 on the office Wi-Fi (own certificate)
 *   outside – https://ubms.example.com through the fixed tunnel (normal certificate)
 */
final class ServerConfig {
    private static final String PREFS = "server";
    private final SharedPreferences prefs;

    ServerConfig(Context ctx) {
        prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    String office() { return prefs.getString("office", ""); }
    String outside() { return prefs.getString("outside", ""); }
    String officePin() { return prefs.getString("officePin", ""); }
    String lastGood() { return prefs.getString("lastGood", ""); }
    String settingsPin() { return prefs.getString("settingsPin", ""); }

    boolean isSet() { return !office().isEmpty() || !outside().isEmpty(); }

    void save(String office, String outside, String officePin, String settingsPin) {
        prefs.edit()
            .putString("office", office)
            .putString("outside", outside)
            .putString("officePin", officePin)
            .putString("settingsPin", settingsPin)
            .apply();
    }

    void setLastGood(String base) { prefs.edit().putString("lastGood", base).apply(); }

    /** Addresses to try, the one that worked last time first. */
    String[] candidates() {
        String a = office(), b = outside(), last = lastGood();
        if (!last.isEmpty() && last.equals(b)) { String t = a; a = b; b = t; }
        if (a.isEmpty()) return b.isEmpty() ? new String[0] : new String[] { b };
        if (b.isEmpty()) return new String[] { a };
        return new String[] { a, b };
    }

    /**
     * "192.168.1.5"            → https://192.168.1.5:8443
     * "ubms.example.com"       → https://ubms.example.com
     * "http://192.168.1.5:8080" stays as typed (camera will not work on http)
     */
    static String normalise(String input) {
        String s = input == null ? "" : input.trim();
        if (s.isEmpty()) return "";
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        if (!s.contains("://")) {
            String host = s.split("[:/]")[0];
            boolean ip = host.matches("\\d{1,3}(\\.\\d{1,3}){3}") || host.equals("localhost");
            s = "https://" + s + (ip && !s.contains(":") ? ":8443" : "");
        }
        Uri u = Uri.parse(s);
        if (u.getHost() == null || u.getHost().isEmpty()) return "";
        String port = u.getPort() > 0 ? ":" + u.getPort() : "";
        return u.getScheme() + "://" + u.getHost() + port;
    }

    /** Same scheme, host and port as one of the saved addresses? */
    boolean isOurs(String url) {
        if (url == null) return false;
        String origin = originOf(url);
        return !origin.isEmpty() && (origin.equals(originOf(office())) || origin.equals(originOf(outside())));
    }

    static String originOf(String url) {
        try {
            Uri u = Uri.parse(url);
            if (u.getHost() == null) return "";
            int port = u.getPort();
            if (port < 0) port = "https".equals(u.getScheme()) ? 443 : 80;
            return u.getScheme() + "://" + u.getHost().toLowerCase() + ":" + port;
        } catch (Exception e) {
            return "";
        }
    }
}
