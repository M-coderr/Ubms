package com.ubms.shell;

import android.content.Context;
import android.media.AudioAttributes;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Locale;
import java.util.Set;

/**
 * Spoken greetings on the gate tablet ("Good morning, Meet") with the
 * tablet's own text-to-speech. Which voice, pitch and speed to use comes
 * from the page (the uBMS server), so the voice can be changed without a
 * new APK.
 */
final class Speaker {
    private TextToSpeech tts;
    private volatile boolean ready;
    private String lastStyle = "";

    Speaker(Context ctx) {
        tts = new TextToSpeech(ctx.getApplicationContext(), status -> {
            if (status != TextToSpeech.SUCCESS || tts == null) return;
            tts.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build());
            apply(new JSONObject());
            ready = true;
        });
    }

    boolean ready() { return ready; }

    void speak(String text) { speak(text, null); }

    /**
     * style (JSON, all optional):
     *   lang   "en-GB"                      language and country
     *   voices ["en-gb-x-rjs-local", …]     preferred voice names, in order
     *   avoid  ["gba", "gbc", "gbg"]        parts of names to skip (female voices)
     *   pitch  0.85   rate 0.92
     */
    void speak(String text, String style) {
        if (!ready || tts == null || text == null) return;
        String t = text.trim();
        if (t.isEmpty()) return;
        if (t.length() > 300) t = t.substring(0, 300);
        String s = style == null ? "" : style;
        if (!s.equals(lastStyle)) {
            try { apply(s.isEmpty() ? new JSONObject() : new JSONObject(s)); } catch (Exception ignored) { }
            lastStyle = s;
        }
        tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, "ubms-" + System.nanoTime());
    }

    private void apply(JSONObject o) {
        Locale want = Locale.forLanguageTag(o.optString("lang", "en-IN"));
        tts.setPitch((float) clamp(o.optDouble("pitch", 1.0), 0.5, 2.0));
        tts.setSpeechRate((float) clamp(o.optDouble("rate", 0.95), 0.5, 2.0));
        Voice v = pickVoice(want, o.optJSONArray("voices"), o.optJSONArray("avoid"));
        if (v != null) {
            tts.setVoice(v);
            return;
        }
        Locale[] fallbacks = { want, new Locale("en", "IN"), Locale.UK, Locale.US, Locale.ENGLISH };
        for (Locale l : fallbacks) {
            int r = tts.setLanguage(l);
            if (r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED) break;
        }
    }

    /** A preferred voice by name, else an offline voice in the language that is not on the avoid list. */
    private Voice pickVoice(Locale want, JSONArray names, JSONArray avoid) {
        Set<Voice> all;
        try { all = tts.getVoices(); } catch (Exception e) { return null; }
        if (all == null || all.isEmpty()) return null;
        if (names != null) {
            for (int i = 0; i < names.length(); i++) {
                String n = names.optString(i).toLowerCase(Locale.ROOT);
                for (Voice v : all) if (v.getName().toLowerCase(Locale.ROOT).equals(n) && usable(v)) return v;
            }
        }
        Voice best = null;
        for (Voice v : all) {
            Locale l = v.getLocale();
            if (!l.getLanguage().equals(want.getLanguage())) continue;
            if (!want.getCountry().isEmpty() && !want.getCountry().equalsIgnoreCase(l.getCountry())) continue;
            if (!usable(v) || avoided(v, avoid)) continue;
            if (best == null || better(v, best)) best = v;
        }
        return best;
    }

    /** Offline voices first (the gate may lose internet), then the higher quality. */
    private static boolean better(Voice a, Voice b) {
        boolean aOff = !a.isNetworkConnectionRequired(), bOff = !b.isNetworkConnectionRequired();
        if (aOff != bOff) return aOff;
        return a.getQuality() > b.getQuality();
    }

    private static boolean usable(Voice v) {
        Set<String> f = v.getFeatures();
        return f == null || !f.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
    }

    private static boolean avoided(Voice v, JSONArray avoid) {
        if (avoid == null) return false;
        String n = v.getName().toLowerCase(Locale.ROOT);
        for (int i = 0; i < avoid.length(); i++) if (n.contains(avoid.optString(i).toLowerCase(Locale.ROOT))) return true;
        return false;
    }

    private static double clamp(double x, double lo, double hi) { return Math.max(lo, Math.min(hi, x)); }

    void stop() { if (tts != null) tts.stop(); }

    void shutdown() {
        ready = false;
        if (tts != null) { tts.shutdown(); tts = null; }
    }
}
