package com.ubms.shell;

import android.content.Context;
import android.media.AudioAttributes;
import android.speech.tts.TextToSpeech;

import java.util.Locale;

/**
 * Spoken greetings on the gate tablet ("Good morning, Meet"), using the
 * tablet's own text-to-speech voice. Indian English when the tablet has it.
 */
final class Speaker {
    private TextToSpeech tts;
    private volatile boolean ready;

    Speaker(Context ctx) {
        tts = new TextToSpeech(ctx.getApplicationContext(), status -> {
            if (status != TextToSpeech.SUCCESS || tts == null) return;
            Locale[] wanted = { new Locale("en", "IN"), Locale.UK, Locale.US, Locale.ENGLISH };
            for (Locale l : wanted) {
                int r = tts.setLanguage(l);
                if (r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED) break;
            }
            tts.setSpeechRate(0.95f);
            tts.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build());
            ready = true;
        });
    }

    boolean ready() { return ready; }

    void speak(String text) {
        if (!ready || tts == null || text == null) return;
        String t = text.trim();
        if (t.isEmpty()) return;
        if (t.length() > 300) t = t.substring(0, 300);
        tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, "ubms-" + System.nanoTime());
    }

    void stop() { if (tts != null) tts.stop(); }

    void shutdown() {
        ready = false;
        if (tts != null) { tts.shutdown(); tts = null; }
    }
}
