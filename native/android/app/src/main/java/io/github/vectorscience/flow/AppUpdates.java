package io.github.vectorscience.flow;

import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

final class AppUpdates {
    static final int ALLOW_INSTALL = 3;
    private static final long INTERVAL = 6 * 60 * 60 * 1000L;
    private static final String APK = "FlowReader-android.apk";
    private static final Pattern TAG = Pattern.compile("v[1-9][0-9]{0,3}\\.(0|[1-9][0-9]{0,2})\\.(0|[1-9][0-9]{0,2})");
    private static final String REPOSITORY = BuildConfig.RELEASE_REPOSITORY;
    private static final String LATEST = "https://api.github.com/repos/" + REPOSITORY + "/releases/latest";

    private final MainActivity activity;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable check = this::checkForUpdate;
    private final Set<String> offered = new HashSet<>();
    private long nextCheck;
    private boolean foreground;
    private boolean closed;
    private File pending;
    private String pendingTag;

    AppUpdates(MainActivity activity) {
        this.activity = activity;
    }

    void resume() {
        foreground = true;
        offerUpdate();
        main.postDelayed(check, Math.max(0, nextCheck - SystemClock.elapsedRealtime()));
    }

    void pause() {
        foreground = false;
        main.removeCallbacks(check);
    }

    void close() {
        closed = true;
        pause();
        worker.shutdownNow();
    }

    private void checkForUpdate() {
        nextCheck = SystemClock.elapsedRealtime() + INTERVAL;
        main.postDelayed(check, INTERVAL);
        worker.execute(() -> {
            try {
                JSONObject release = fetchRelease();
                String tag = release.getString("tag_name");
                if (!TAG.matcher(tag).matches() || versionCode(tag) <= BuildConfig.VERSION_CODE) return;
                JSONArray assets = release.getJSONArray("assets");
                for (int index = 0; index < assets.length(); index++) {
                    JSONObject asset = assets.getJSONObject(index);
                    if (!APK.equals(asset.optString("name"))) continue;
                    File apk = download(tag, asset);
                    main.post(() -> {
                        if (closed) return;
                        pending = apk;
                        pendingTag = tag;
                        offerUpdate();
                    });
                    return;
                }
            } catch (Exception failure) {
                Log.w("FlowReader", "Could not check for an app update", failure);
            }
        });
    }

    private static JSONObject fetchRelease() throws Exception {
        HttpsURLConnection connection = connect(LATEST);
        connection.setRequestProperty("Accept", "application/vnd.github+json");
        try (InputStream input = connection.getInputStream();
             ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) bytes.write(buffer, 0, count);
            return new JSONObject(bytes.toString(StandardCharsets.UTF_8.name()));
        } finally {
            connection.disconnect();
        }
    }

    private File download(String tag, JSONObject asset) throws Exception {
        String address = "https://github.com/" + REPOSITORY + "/releases/download/" + tag + "/" + APK;
        String digest = asset.getString("digest");
        long size = asset.getLong("size");
        if (!address.equals(asset.getString("browser_download_url"))
                || !digest.matches("sha256:[0-9a-f]{64}") || size <= 0) {
            throw new IOException("Invalid GitHub release asset");
        }

        File directory = new File(activity.getCacheDir(), "updates");
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Cannot create update cache");
        File apk = new File(directory, tag + ".apk");
        if (apk.isFile() && apk.length() == size && digest.equals(hashFile(apk))) {
            verifyPackage(apk, tag);
            return apk;
        }

        File staging = File.createTempFile("flow-", ".apk", directory);
        HttpsURLConnection connection = connect(address);
        try {
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            long written = 0;
            try (InputStream input = connection.getInputStream();
                 FileOutputStream output = new FileOutputStream(staging)) {
                byte[] buffer = new byte[65536];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    written += count;
                    if (written > size || Thread.currentThread().isInterrupted()) {
                        throw new IOException("Update download aborted");
                    }
                    output.write(buffer, 0, count);
                    hash.update(buffer, 0, count);
                }
            }
            if (written != size || !digest.equals(hex(hash))) throw new IOException("Update checksum mismatch");
            verifyPackage(staging, tag);
            if (!staging.renameTo(apk)) throw new IOException("Cannot store downloaded update");
            File[] older = directory.listFiles(file -> file.getName().startsWith("v")
                    && file.getName().endsWith(".apk") && !file.equals(apk));
            if (older != null) for (File file : older) file.delete();
            return apk;
        } finally {
            connection.disconnect();
            staging.delete();
        }
    }

    private void verifyPackage(File apk, String tag) throws Exception {
        PackageManager manager = activity.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo update = manager.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
        PackageInfo installed = manager.getPackageInfo(activity.getPackageName(), flags);
        if (update == null || !installed.packageName.equals(update.packageName)
                || !tag.substring(1).equals(update.versionName) || versionCode(tag) != update.versionCode
                || !signatures(installed).equals(signatures(update)) || signatures(update).isEmpty()) {
            throw new IOException("APK does not match this installation");
        }
    }

    private static Set<android.content.pm.Signature> signatures(PackageInfo info) {
        android.content.pm.Signature[] signers = Build.VERSION.SDK_INT >= 28
                ? (info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners())
                : info.signatures;
        Set<android.content.pm.Signature> result = new HashSet<>();
        if (signers != null) Collections.addAll(result, signers);
        return result;
    }

    private static long versionCode(String tag) {
        String[] parts = tag.substring(1).split("\\.");
        return Long.parseLong(parts[0]) * 1000000 + Long.parseLong(parts[1]) * 1000 + Long.parseLong(parts[2]);
    }

    private static String hashFile(File file) throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[65536];
            int count;
            while ((count = input.read(buffer)) != -1) hash.update(buffer, 0, count);
        }
        return hex(hash);
    }

    private static String hex(MessageDigest hash) {
        StringBuilder result = new StringBuilder("sha256:");
        for (byte value : hash.digest()) result.append(String.format(Locale.ROOT, "%02x", value & 0xff));
        return result.toString();
    }

    private static HttpsURLConnection connect(String address) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        connection.setRequestProperty("User-Agent", "FlowReader/" + BuildConfig.VERSION_NAME);
        return connection;
    }

    private void offerUpdate() {
        if (!foreground || pending == null || !offered.add(pendingTag)) return;
        new AlertDialog.Builder(activity)
                .setTitle(text("Flow Reader 更新已就绪", "A Flow Reader update is ready"))
                .setMessage(text("下载完成。你现在可以安装 ", "Downloaded and ready to install: ") + pendingTag)
                .setNegativeButton(text("稍后", "Later"), null)
                .setPositiveButton(text("安装", "Install"), (dialog, which) -> requestInstall())
                .show();
    }

    private void requestInstall() {
        try {
            if (activity.getPackageManager().canRequestPackageInstalls()) {
                installIfAllowed();
            } else {
                activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + activity.getPackageName())), ALLOW_INSTALL);
            }
        } catch (RuntimeException unavailable) {
            showInstallError();
        }
    }

    void installIfAllowed() {
        if (pending == null || !activity.getPackageManager().canRequestPackageInstalls()) return;
        try {
            Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".updates", pending);
            activity.startActivity(new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (RuntimeException unavailable) {
            showInstallError();
        }
    }

    private void showInstallError() {
        Toast.makeText(activity, text("无法打开系统安装程序。", "Could not open the Android installer."),
                Toast.LENGTH_LONG).show();
    }

    private static String text(String chinese, String english) {
        return Locale.getDefault().getLanguage().equals("zh") ? chinese : english;
    }
}
