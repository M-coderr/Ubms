package com.ubms.shell;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;

import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

/**
 * Trust for the office server's own certificate: accepted only when its
 * SHA-256 fingerprint is the one the person confirmed in Settings. Normal
 * (public) certificates, such as the outside address, are checked as usual.
 */
final class Pinning {
    private Pinning() {}

    static String fingerprint(X509Certificate cert) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(cert.getEncoded());
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format("%02X", b));
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    /** The short code the server window prints: first 16 hex digits in groups of 4. */
    static String checkCode(String fp) {
        if (fp == null || fp.length() < 16) return "";
        return fp.substring(0, 4) + " " + fp.substring(4, 8) + " " + fp.substring(8, 12) + " " + fp.substring(12, 16);
    }

    static final class Result {
        boolean ok;               // server answered
        String untrustedFp = "";  // certificate seen but not trusted yet
        String error = "";
    }

    private static final class PinTrust implements X509TrustManager {
        final X509TrustManager system;
        final String pin;
        String seen = "";
        boolean pinned;

        PinTrust(String pin) throws Exception {
            TrustManagerFactory f = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            f.init((KeyStore) null);
            X509TrustManager sys = null;
            for (TrustManager t : f.getTrustManagers()) if (t instanceof X509TrustManager) sys = (X509TrustManager) t;
            system = sys;
            this.pin = pin == null ? "" : pin;
        }

        @Override public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            throw new CertificateException("not used");
        }

        @Override public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
            seen = fingerprint(chain[0]);
            if (!pin.isEmpty() && pin.equalsIgnoreCase(seen)) { pinned = true; return; }
            system.checkServerTrusted(chain, authType);
        }

        @Override public X509Certificate[] getAcceptedIssuers() { return system.getAcceptedIssuers(); }
    }

    /** Can we reach base/api/auth/me? Runs on a background thread. */
    static Result probe(String base, String pin, int timeoutMs) {
        Result r = new Result();
        HttpURLConnection c = null;
        PinTrust trust = null;
        try {
            c = (HttpURLConnection) new URL(base + "/api/auth/me").openConnection();
            if (c instanceof HttpsURLConnection) {
                final PinTrust t = new PinTrust(pin);
                trust = t;
                SSLContext ssl = SSLContext.getInstance("TLS");
                ssl.init(null, new TrustManager[] { t }, null);
                HttpsURLConnection h = (HttpsURLConnection) c;
                h.setSSLSocketFactory(ssl.getSocketFactory());
                final HostnameVerifier normal = HttpsURLConnection.getDefaultHostnameVerifier();
                // the office certificate is trusted by fingerprint, not by name
                h.setHostnameVerifier((host, session) -> t.pinned || normal.verify(host, session));
            }
            c.setConnectTimeout(timeoutMs);
            c.setReadTimeout(timeoutMs);
            c.setRequestProperty("X-Ubms", "1");
            int code = c.getResponseCode();
            try (InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream()) { if (in != null) while (in.read() != -1) { /* drain */ } }
            r.ok = code > 0 && code < 500;
            if (!r.ok) r.error = "Server answered " + code;
        } catch (Exception e) {
            if (trust != null && !trust.seen.isEmpty() && !trust.pinned) {
                r.untrustedFp = trust.seen;
                r.error = "Server certificate not trusted yet";
            } else {
                r.error = e.getClass().getSimpleName() + (e.getMessage() != null ? ": " + e.getMessage() : "");
            }
        } finally {
            if (c != null) c.disconnect();
        }
        return r;
    }
}
