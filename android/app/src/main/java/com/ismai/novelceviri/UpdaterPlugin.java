package com.ismai.novelceviri;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Uygulamanın kendini GitHub'daki yeni sürüme güncellemesi. Dosya burada iner ve özeti doğrulanır; Android ayrıca
 * imzanın yüklü uygulamayla aynı olduğunu denetler. Kurulum uygulamayı kapatır: ne zaman kurulacağına updater.js karar verir.
 */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {

    private static final String TAG = "Updater";
    private static final String RELEASES = "https://github.com/ismailesatucmak/NovelApp/releases/download/";
    private static final String PREFS = "guncelleme";
    private static final String ASK_KEY = "onayIsteyenSurum"; // sessiz kurulamadığı görülen sürüm
    private static final int TIMEOUT_MS = 20000;
    private static final long MAX_BYTES = 200L * 1024 * 1024;

    private static UpdaterPlugin active;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile boolean isStarted = true;

    @Override
    public void load() {
        active = this;
        worker.execute(this::deleteOldFiles);
    }

    @Override
    protected void handleOnStart() {
        isStarted = true;
    }

    @Override
    protected void handleOnStop() {
        isStarted = false;
    }

    @Override
    protected void handleOnDestroy() {
        if (active == this) active = null;
        worker.shutdown();
    }

    /** → { versionCode, versionName, canInstall, canBeSilent, askedVersion } */
    @PluginMethod
    public void getInfo(PluginCall call) {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            call.resolve(new JSObject()
                .put("versionCode", codeOf(info))
                .put("versionName", info.versionName)
                .put("canInstall", canInstall())
                .put("canBeSilent", Build.VERSION.SDK_INT >= Build.VERSION_CODES.S)
                .put("askedVersion", prefs(getContext()).getLong(ASK_KEY, 0)));
        } catch (PackageManager.NameNotFoundException e) {
            call.reject(e.getMessage());
        }
    }

    /** { url, sha256, size, versionCode } — dosya zaten inmiş ve sağlamsa yeniden inmez */
    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url", "");
        String sha256 = call.getString("sha256", "");
        long size = call.getInt("size", 0);
        int versionCode = call.getInt("versionCode", 0);
        if (!url.startsWith(RELEASES) || versionCode <= 0 || size <= 0 || size > MAX_BYTES) {
            call.reject("Geçersiz güncelleme bilgisi");
            return;
        }
        worker.execute(() -> {
            File file = fileOf(versionCode);
            File part = new File(file.getPath() + ".part");
            try {
                if (!(file.length() == size && sha256.equalsIgnoreCase(hashOf(file)))) {
                    fetch(url, part, size);
                    if (!sha256.equalsIgnoreCase(hashOf(part))) throw new IOException("Dosyanın özeti tutmuyor");
                    if (!part.renameTo(file)) throw new IOException("Dosya kaydedilemedi");
                }
                PackageInfo info = getContext().getPackageManager().getPackageArchiveInfo(file.getPath(), 0);
                boolean isOurs = info != null && getContext().getPackageName().equals(info.packageName) && codeOf(info) == versionCode;
                if (!isOurs) throw new IOException("Dosya bu uygulamanın o sürümü değil");
                call.resolve();
            } catch (Exception e) {
                file.delete();
                part.delete();
                call.reject(e.getMessage());
            }
        });
    }

    /** Bu uygulamanın başka uygulama kurma izni: kullanıcı ayar ekranında bir kez açar */
    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Uri self = Uri.parse("package:" + getContext().getPackageName());
            getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, self));
        }
        call.resolve();
    }

    /** { versionCode, inBackground } → { started }. Arka planda kurarken kullanıcı dönmüşse ya da dosya seçiyorsa kurulmaz. */
    @PluginMethod
    public void install(PluginCall call) {
        int versionCode = call.getInt("versionCode", 0);
        boolean inBackground = Boolean.TRUE.equals(call.getBoolean("inBackground", false));
        worker.execute(() -> {
            PackageInstaller installer = getContext().getPackageManager().getPackageInstaller();
            for (PackageInstaller.SessionInfo old : installer.getMySessions()) abandon(installer, old.getSessionId());
            int id = -1;
            try {
                File file = fileOf(versionCode);
                if (!file.exists()) throw new IOException("Güncelleme dosyası yok");
                id = installer.createSession(sessionParams(file.length()));
                try (PackageInstaller.Session session = installer.openSession(id)) {
                    copy(file, session);
                    if (inBackground && !isAway()) {
                        session.abandon();
                        call.resolve(new JSObject().put("started", false));
                        return;
                    }
                    session.commit(statusReceiver(getContext(), id, versionCode));
                }
                call.resolve(new JSObject().put("started", true));
            } catch (Exception e) {
                if (id >= 0) abandon(installer, id);
                call.reject(e.getMessage());
            }
        });
    }

    private boolean isAway() {
        return !isStarted && !(getActivity() instanceof MainActivity && ((MainActivity) getActivity()).isInOtherScreen());
    }

    private PackageInstaller.SessionParams sessionParams(long size) {
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(getContext().getPackageName());
        params.setSize(size);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        return params;
    }

    private static android.content.IntentSender statusReceiver(Context context, int id, int versionCode) {
        Intent intent = new Intent(context, StatusReceiver.class).putExtra("versionCode", versionCode);
        // Android sonucu bu niyete yazar: değiştirilebilir olmalı. Alıcı dışarıya kapalıdır.
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
        return PendingIntent.getBroadcast(context, id, intent, flags).getIntentSender();
    }

    private static void copy(File file, PackageInstaller.Session session) throws IOException {
        try (InputStream in = new FileInputStream(file); OutputStream out = session.openWrite("base.apk", 0, file.length())) {
            pump(in, out, file.length());
            session.fsync(out);
        }
    }

    private static void fetch(String url, File target, long size) throws IOException {
        File dir = target.getParentFile();
        if (dir != null && !dir.isDirectory() && !dir.mkdirs()) throw new IOException("Klasör açılamadı");
        HttpURLConnection http = (HttpURLConnection) new URL(url).openConnection();
        http.setConnectTimeout(TIMEOUT_MS);
        http.setReadTimeout(TIMEOUT_MS);
        http.setRequestProperty("User-Agent", "NovelCeviri");
        try {
            if (http.getResponseCode() != HttpURLConnection.HTTP_OK) throw new IOException("HTTP " + http.getResponseCode());
            try (InputStream in = http.getInputStream(); OutputStream out = new FileOutputStream(target)) {
                pump(in, out, size);
            }
        } finally {
            http.disconnect();
        }
    }

    private static void pump(InputStream in, OutputStream out, long limit) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        long total = 0;
        for (int n; (n = in.read(buffer)) > 0; ) {
            total += n;
            if (total > limit) throw new IOException("Dosya beklenenden büyük");
            out.write(buffer, 0, n);
        }
    }

    private static String hashOf(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[64 * 1024];
            for (int n; (n = in.read(buffer)) > 0; ) digest.update(buffer, 0, n);
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : digest.digest()) hex.append(String.format(java.util.Locale.ROOT, "%02x", b));
        return hex.toString();
    }

    private File fileOf(int versionCode) {
        return new File(new File(getContext().getCacheDir(), "guncelleme"), versionCode + ".apk");
    }

    /** Kurulmuş ya da eskimiş sürümlerin dosyaları yer kaplamasın */
    private void deleteOldFiles() {
        File[] files = new File(getContext().getCacheDir(), "guncelleme").listFiles();
        if (files == null) return;
        try {
            long current = codeOf(getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0));
            for (File file : files) {
                String code = file.getName().replace(".apk", "");
                boolean isNewer = code.matches("\\d{1,9}") && Integer.parseInt(code) > current;
                if (!isNewer && !file.delete()) Log.w(TAG, "silinemedi: " + file.getName());
            }
        } catch (PackageManager.NameNotFoundException e) {
            Log.w(TAG, e);
        }
    }

    private boolean canInstall() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls();
    }

    private static long codeOf(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
    }

    private static void abandon(PackageInstaller installer, int id) {
        try {
            installer.abandonSession(id);
        } catch (RuntimeException e) {
            Log.w(TAG, "oturum kapatılamadı", e);
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Kurulumun sonucu. Başarılı güncellemede uygulama zaten kapanmıştır. */
    public static class StatusReceiver extends BroadcastReceiver {

        @Override
        public void onReceive(Context context, Intent intent) {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_SUCCESS) return;
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                askUser(context, intent);
                return;
            }
            Log.w(TAG, "kurulamadı: " + status + " " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            // Bu sürüm bir daha kendiliğinden denenmez; kullanıcı düğmeye basarsa denenir
            prefs(context).edit().putLong(ASK_KEY, intent.getIntExtra("versionCode", 0)).apply();
            notifyStatus(status == PackageInstaller.STATUS_FAILURE_ABORTED ? "cancelled" : "failed");
        }

        @SuppressWarnings("deprecation")
        private void askUser(Context context, Intent intent) {
            prefs(context).edit().putLong(ASK_KEY, intent.getIntExtra("versionCode", 0)).apply();
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            UpdaterPlugin plugin = active;
            if (plugin != null && plugin.isStarted && confirm != null) {
                plugin.getActivity().startActivity(confirm);
                return;
            }
            // Arka plandayken pencere açılamaz: uygulama açılınca "Kur" düğmesi görünür
            abandon(context.getPackageManager().getPackageInstaller(), intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1));
            notifyStatus("needsTap");
        }

        private void notifyStatus(String status) {
            if (active != null) active.notifyListeners("status", new JSObject().put("status", status));
        }
    }
}
