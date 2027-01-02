package com.ismai.novelceviri;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

/**
 * Sesli okuma sürerken uygulamayı ekran kapalıyken de ayakta tutar; bildirim, kilit ekranı ve kulaklık düğmelerini gösterir.
 * Neyin okunacağına karar vermez: düğmeler ReadAloudPlugin üzerinden sayfadaki koda (read-aloud.js) iletilir.
 */
public class ReadAloudService extends Service {

    private static final String TAG = "ReadAloud";
    private static final String CHANNEL = "read-aloud";
    private static final int NOTIFICATION_ID = 1;
    private static final long SENTENCE_LIMIT_MS = 10 * 60_000L; // her cümlede yenilenir; takılan okuma pili tüketmesin
    private static final long PAUSED_LIMIT_MS = 10 * 60_000L; // duraklatılıp unutulan okuma kapanır
    private static final long HELD_LIMIT_MS = 2 * 60 * 60_000L; // telefon görüşmesi bitince sürecek

    private static final int SILENCE_RATE = 8000;
    private static final int SILENCE_FRAMES = SILENCE_RATE / 5;

    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static volatile ReadAloudService instance;
    private static Info info; // sadece ana iş parçacığında

    private final Runnable expire = () -> {
        ReadAloudPlugin.onSessionExpired();
        finish();
    };
    private MediaSession session;
    private PowerManager.WakeLock wakeLock;
    private AudioTrack silence;

    private static class Info {

        final boolean isPlaying;
        final boolean isHeld;
        final String title;
        final String text;

        Info(boolean isPlaying, boolean isHeld, String title, String text) {
            this.isPlaying = isPlaying;
            this.isHeld = isHeld;
            this.title = title;
            this.text = text;
        }
    }

    // ---------- Eklentinin çağırdıkları ----------

    static void show(Context context, boolean isPlaying, boolean isHeld, String title, String text) {
        MAIN.post(() -> {
            info = new Info(isPlaying, isHeld, title, text);
            if (instance != null) {
                instance.refresh();
                return;
            }
            if (!isPlaying) return;
            try {
                // Okuma ekrandayken başlar; startForegroundService'in "hemen bildirim göster" zorunluluğu gerekmez
                context.startService(new Intent(context, ReadAloudService.class));
            } catch (IllegalStateException e) {
                Log.w(TAG, "Arka planda okuma başlatılamadı", e);
            }
        });
    }

    static void end(Context context) {
        MAIN.post(() -> {
            info = null;
            if (instance != null) instance.finish();
            else context.stopService(new Intent(context, ReadAloudService.class));
        });
    }

    static boolean isRunning() {
        return instance != null;
    }

    /** Her cümlenin başında: işlemci uyanık kalsın */
    static void stayAwake() {
        MAIN.post(() -> {
            if (instance != null && info != null && info.isPlaying) instance.wakeLock.acquire(SENTENCE_LIMIT_MS);
        });
    }

    // ---------- Yaşam döngüsü ----------

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        wakeLock = ((PowerManager) getSystemService(Context.POWER_SERVICE)).newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK, "NovelCeviri:sesli-okuma");
        wakeLock.setReferenceCounted(false);
        session = new MediaSession(this, TAG);
        session.setCallback(new Buttons());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Sesli okuma", NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            notifications().createNotificationChannel(channel);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String command = intent == null ? null : intent.getAction();
        if (command != null && instance != null) {
            ReadAloudPlugin.onCommand(command);
            return START_NOT_STICKY;
        }
        if (info == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            updateSession();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIFICATION_ID, notification());
            }
            session.setActive(true);
            instance = this;
            claimButtons();
            refresh();
        } catch (IllegalStateException | SecurityException e) {
            Log.w(TAG, "Arka planda okuma başlatılamadı", e);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    /** Uygulama son uygulamalardan kaydırılıp kapatıldı */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        ReadAloudPlugin.onSessionExpired();
        finish();
    }

    @Override
    public void onDestroy() {
        boolean wasRunning = instance == this;
        if (wasRunning) instance = null;
        MAIN.removeCallbacks(expire);
        if (wakeLock.isHeld()) wakeLock.release();
        session.release();
        if (silence != null) silence.release();
        if (wasRunning) ReadAloudPlugin.onSessionExpired(); // sistem durdurdu: okuma bildirimsiz sürmesin
        ReadAloudPlugin.onSessionEnded();
        super.onDestroy();
    }

    private void finish() {
        instance = null;
        MAIN.removeCallbacks(expire);
        stopForeground(true);
        stopSelf();
    }

    // ---------- Bildirim ve kilit ekranı ----------

    private void refresh() {
        MAIN.removeCallbacks(expire);
        if (info.isPlaying) {
            wakeLock.acquire(SENTENCE_LIMIT_MS);
        } else {
            if (wakeLock.isHeld()) wakeLock.release();
            MAIN.postDelayed(expire, info.isHeld ? HELD_LIMIT_MS : PAUSED_LIMIT_MS);
        }
        updateSession();
        notifications().notify(NOTIFICATION_ID, notification());
    }

    /**
     * Android kulaklık düğmesini en son ses çalan uygulamaya verir; konuşmayı ise motorun kendisi çalar.
     * Çok kısa bir sessizlik çalınca düğmeler bu uygulamaya gelir.
     */
    private void claimButtons() {
        try {
            silence = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build())
                .setAudioFormat(new AudioFormat.Builder()
                    .setSampleRate(SILENCE_RATE)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build())
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(SILENCE_FRAMES * 2)
                .build();
            silence.write(new short[SILENCE_FRAMES], 0, SILENCE_FRAMES);
            silence.play();
        } catch (RuntimeException e) {
            Log.w(TAG, "Kulaklık düğmesi alınamadı", e); // okuma yine sürer
        }
    }

    private void updateSession() {
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, info.title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, info.text)
            .build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP)
            .addCustomAction("stop", "Kapat", R.drawable.ic_ra_close)
            .setState(info.isPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
            .build());
    }

    @SuppressWarnings("deprecation") // Android 7'de kanal yoktur
    private Notification notification() {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL)
            : new Notification.Builder(this);
        return builder
            .setSmallIcon(R.drawable.ic_ra_speaker)
            .setContentTitle(info.title)
            .setContentText(info.text)
            .setContentIntent(openApp())
            .setDeleteIntent(command("stop"))
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setShowWhen(false)
            .setOngoing(info.isPlaying)
            .addAction(action(R.drawable.ic_ra_prev, "Önceki cümle", "prev"))
            .addAction(info.isPlaying
                ? action(R.drawable.ic_ra_pause, "Duraklat", "pause")
                : action(R.drawable.ic_ra_play, "Sürdür", "play"))
            .addAction(action(R.drawable.ic_ra_next, "Sonraki cümle", "next"))
            .addAction(action(R.drawable.ic_ra_close, "Kapat", "stop"))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
            .build();
    }

    private Notification.Action action(int icon, String label, String command) {
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), label, command(command)).build();
    }

    private PendingIntent command(String command) {
        Intent intent = new Intent(this, ReadAloudService.class).setAction(command);
        return PendingIntent.getService(this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private PendingIntent openApp() {
        Intent intent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        return PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private NotificationManager notifications() {
        return (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    }

    // Kilit ekranı, kulaklık ve saat düğmeleri
    private static class Buttons extends MediaSession.Callback {

        @Override
        public void onPlay() {
            ReadAloudPlugin.onCommand("play");
        }

        @Override
        public void onPause() {
            ReadAloudPlugin.onCommand("pause");
        }

        @Override
        public void onSkipToNext() {
            ReadAloudPlugin.onCommand("next");
        }

        @Override
        public void onSkipToPrevious() {
            ReadAloudPlugin.onCommand("prev");
        }

        @Override
        public void onStop() {
            ReadAloudPlugin.onCommand("stop");
        }

        @Override
        public void onCustomAction(String action, Bundle extras) {
            ReadAloudPlugin.onCommand(action);
        }
    }
}
