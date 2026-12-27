package com.ismai.novelceviri;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.MissingResourceException;
import java.util.Set;
import org.json.JSONException;

/**
 * Sesli okuma: telefonun kendi konuşma motoru (TextToSpeech).
 * Sadece telefonda kurulu, internetsiz çalışan sesler kullanılır; hiçbir ses kendiliğinden indirilmez.
 */
@CapacitorPlugin(name = "ReadAloud")
public class ReadAloudPlugin extends Plugin {

    private static final String EVENT = "speech";
    private static final String TTS_SETTINGS = "com.android.settings.TTS_SETTINGS";

    private final List<PluginCall> waiting = new ArrayList<>(); // motor hazır olana kadar bekleyen istekler
    private TextToSpeech tts;
    private boolean ready;
    private volatile String voiceLang; // sesi seçilmiş dil: ses listesini sormak yavaş, her cümle atlamada yinelenmesin
    private volatile boolean speaking;
    private volatile int session;
    private AudioFocusRequest focusRequest; // Android 8+
    private boolean noisyRegistered;

    private final AudioManager.OnAudioFocusChangeListener focusListener = (change) -> {
        if (change < 0) interrupt(); // telefon geldi ya da başka bir uygulama ses çalmaya başladı
    };

    // Kulaklık çıkınca okuma hoparlörden sürmesin
    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            interrupt();
        }
    };

    // ---------- Uygulamadan çağrılanlar ----------

    /** { lang } → { available } */
    @PluginMethod
    public void status(PluginCall call) {
        withEngine(call);
    }

    /** { session, lang, rate, from, items: [metin] } — cümleler sıraya konur, her biri başlayınca olay gönderilir */
    @PluginMethod
    public void speak(PluginCall call) {
        withEngine(call);
    }

    @PluginMethod
    public synchronized void stop(PluginCall call) {
        stopSpeaking();
        call.resolve();
    }

    /** Telefonun ses ayarları: eksik sesi kullanıcı kendisi kurar */
    @PluginMethod
    public void openSettings(PluginCall call) {
        closeEngine(); // kullanıcı motoru ya da sesi değiştirebilir; dönünce yeniden bağlanılır
        try {
            getActivity().startActivity(new Intent(TTS_SETTINGS));
        } catch (RuntimeException e) {
            getActivity().startActivity(new Intent(android.provider.Settings.ACTION_SETTINGS));
        }
        call.resolve();
    }

    // ---------- Motor ----------

    private synchronized void withEngine(PluginCall call) {
        if (ready) {
            run(call);
            return;
        }
        waiting.add(call);
        // Motor yoksa yanıt daha kurucu bitmeden gelebilir; sıraya koyarak tts'in atanmış olması sağlanır
        if (tts == null) tts = new TextToSpeech(getContext(), (status) -> getBridge().execute(() -> onInit(status)));
    }

    private synchronized void onInit(int status) {
        List<PluginCall> calls = new ArrayList<>(waiting);
        waiting.clear();
        if (status != TextToSpeech.SUCCESS || tts == null) {
            if (tts != null) tts.shutdown();
            tts = null; // kullanıcı motoru kurup dönerse yeniden denenebilsin
            for (PluginCall call : calls) call.reject("Konuşma motoru yok", "NO_ENGINE");
            return;
        }
        ready = true;
        tts.setAudioAttributes(speechAttributes());
        tts.setOnUtteranceProgressListener(new Listener());
        for (PluginCall call : calls) run(call);
    }

    private void run(PluginCall call) {
        try {
            if ("speak".equals(call.getMethodName())) speakNow(call);
            else call.resolve(new JSObject().put("available", useVoice(call.getString("lang", ""))));
        } catch (JSONException | RuntimeException e) {
            call.reject("Sesli okuma başlatılamadı: " + e.getMessage(), "FAILED");
        }
    }

    private void speakNow(PluginCall call) throws JSONException {
        tts.stop();
        if (!useVoice(call.getString("lang", ""))) {
            stopSpeaking();
            call.reject("Bu dil için ses yok", "NO_VOICE");
            return;
        }
        if (!requestFocus()) {
            stopSpeaking();
            call.reject("Ses şu an başka bir uygulamada", "BUSY");
            return;
        }
        session = call.getInt("session", 0);
        int from = call.getInt("from", 0);
        JSArray items = call.getArray("items", new JSArray());
        tts.setSpeechRate(call.getFloat("rate", 1f));
        speaking = true;
        for (int i = 0; i < items.length(); i++) {
            int result = tts.speak(items.getString(i), TextToSpeech.QUEUE_ADD, new Bundle(), session + ":" + (from + i));
            if (result == TextToSpeech.ERROR) {
                stopSpeaking();
                call.reject("Konuşma motoru yanıt vermedi", "FAILED");
                return;
            }
        }
        registerNoisy();
        call.resolve();
    }

    // Dile uygun, telefonda kurulu ve internetsiz çalışan sesi seçer
    private boolean useVoice(String tag) {
        if (tag.equals(voiceLang)) return true;
        boolean found = findVoice(tag);
        voiceLang = found ? tag : null;
        return found;
    }

    private boolean findVoice(String tag) {
        Locale wanted = Locale.forLanguageTag(tag);
        Set<Voice> voices = null;
        try {
            voices = tts.getVoices();
        } catch (RuntimeException e) {
            // Bazı motorlar ses listesi vermez; aşağıda dil sorgusuyla devam edilir
        }
        if (voices == null || voices.isEmpty()) {
            return tts.isLanguageAvailable(wanted) >= TextToSpeech.LANG_AVAILABLE
                && tts.setLanguage(wanted) >= TextToSpeech.LANG_AVAILABLE;
        }
        Voice preferred = tts.getDefaultVoice(); // motora sorulur ve yavaştır: döngüde her ses için yeniden sorma
        Voice best = null;
        int bestScore = -1;
        for (Voice voice : voices) {
            if (!isUsable(voice, wanted)) continue;
            int score = score(voice, wanted, preferred);
            if (score > bestScore) {
                best = voice;
                bestScore = score;
            }
        }
        return best != null && tts.setVoice(best) == TextToSpeech.SUCCESS;
    }

    private static boolean isUsable(Voice voice, Locale wanted) {
        Set<String> features = voice.getFeatures();
        boolean missing = features != null && features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
        return !missing && !voice.isNetworkConnectionRequired() && iso3(voice.getLocale()).equals(iso3(wanted));
    }

    // Önce istenen ülke, sonra kullanıcının telefon ayarında seçtiği ses, sonra telefonun ülkesi, sonra kalite
    private static int score(Voice voice, Locale wanted, Voice preferred) {
        String country = voice.getLocale().getCountry();
        int score = voice.getQuality();
        if (!wanted.getCountry().isEmpty() && wanted.getCountry().equalsIgnoreCase(country)) score += 4000;
        if (preferred != null && preferred.getName().equals(voice.getName())) score += 2000;
        if (Locale.getDefault().getCountry().equalsIgnoreCase(country)) score += 1000;
        return score;
    }

    private static String iso3(Locale locale) {
        try {
            return locale.getISO3Language();
        } catch (MissingResourceException e) {
            return locale.getLanguage();
        }
    }

    // ---------- Durdurma ----------

    private synchronized void stopSpeaking() {
        speaking = false;
        // Motor açılırken vazgeçildiyse okuma sonradan başlamasın
        for (PluginCall call : new ArrayList<>(waiting)) {
            if (!"speak".equals(call.getMethodName())) continue;
            waiting.remove(call);
            call.reject("Durduruldu", "STOPPED");
        }
        if (tts != null) tts.stop();
        abandonFocus();
        if (noisyRegistered) {
            getContext().unregisterReceiver(noisyReceiver);
            noisyRegistered = false;
        }
    }

    // Kullanıcı durdurmadı: ekrandaki düğme de "duraklatıldı"ya dönsün
    private void interrupt() {
        if (!speaking) return;
        stopSpeaking();
        send("interrupted", -1, -1);
    }

    @Override
    protected void handleOnStop() {
        interrupt();
        voiceLang = null; // telefon ayarlarında ses değişmiş olabilir
    }

    @Override
    protected void handleOnDestroy() {
        closeEngine();
    }

    private synchronized void closeEngine() {
        stopSpeaking();
        if (tts != null) tts.shutdown();
        tts = null;
        ready = false;
        voiceLang = null;
    }

    // ---------- Ses odağı ----------

    private static AudioAttributes speechAttributes() {
        return new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build();
    }

    private AudioManager audio() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    @SuppressWarnings("deprecation") // Android 7 için eski çağrı
    private boolean requestFocus() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return audio().requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
                == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        }
        if (focusRequest == null) {
            focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(speechAttributes())
                .setWillPauseWhenDucked(true)
                .setOnAudioFocusChangeListener(focusListener)
                .build();
        }
        return audio().requestAudioFocus(focusRequest) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }

    @SuppressWarnings("deprecation")
    private void abandonFocus() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) audio().abandonAudioFocus(focusListener);
        else if (focusRequest != null) audio().abandonAudioFocusRequest(focusRequest);
    }

    private void registerNoisy() {
        if (noisyRegistered) return;
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        ContextCompat.registerReceiver(getContext(), noisyReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        noisyRegistered = true;
    }

    // ---------- Olaylar ----------

    private void send(String type, int index, int offset) {
        notifyListeners(EVENT, new JSObject().put("type", type).put("session", session).put("index", index).put("offset", offset));
    }

    private class Listener extends UtteranceProgressListener {

        // Eski bir okumadan geç gelen olaylar yok sayılır
        private void forward(String type, String id, int offset) {
            String[] parts = id.split(":");
            if (speaking && Integer.parseInt(parts[0]) == session) send(type, Integer.parseInt(parts[1]), offset);
        }

        @Override
        public void onStart(String id) {
            forward("start", id, 0);
        }

        @Override
        public void onRangeStart(String id, int start, int end, int frame) {
            forward("range", id, start);
        }

        @Override
        public void onDone(String id) {
            forward("done", id, 0);
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onError(String id) {
            forward("error", id, 0);
        }

        @Override
        public void onError(String id, int code) {
            forward("error", id, code);
        }
    }
}
