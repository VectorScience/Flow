package io.github.vectorscience.flow;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class BackupWriter {
    static final int SAVE_BACKUP = 2;
    private final Activity activity;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();
    private JavaScriptReplyProxy picker;
    private OutputStream output;
    private Uri destination;
    private boolean closed;

    BackupWriter(Activity activity, WebView webView) {
        this.activity = activity;
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(webView, "flowBackup", Collections.singleton(MainActivity.ORIGIN),
                    (view, message, origin, isMainFrame, reply) -> {
                        if (isMainFrame && !closed && message.getType() == WebMessageCompat.TYPE_STRING) {
                            receive(message.getData(), reply);
                        }
                    });
        }
    }

    private void receive(String message, JavaScriptReplyProxy reply) {
        if (message.startsWith("start:")) {
            String name = message.substring("start:".length());
            if (picker != null || !name.matches("flow_backup_[0-9]{8}\\.zip")) {
                reply.postMessage("error");
                return;
            }
            picker = reply;
            try {
                activity.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/zip")
                        .putExtra(Intent.EXTRA_TITLE, name), SAVE_BACKUP);
            } catch (RuntimeException unavailable) {
                picker = null;
                reply.postMessage("error");
            }
            return;
        }
        writer.execute(() -> {
            try {
                if (output == null) throw new IOException("No backup file is open");
                if (message.equals("finish")) {
                    output.close();
                    output = null;
                    destination = null;
                } else if (message.startsWith("data:") && message.length() <= 262149) {
                    output.write(Base64.decode(message.substring(5), Base64.NO_WRAP));
                } else {
                    throw new IOException("Invalid backup data");
                }
                reply(reply, "ok");
            } catch (IOException | IllegalArgumentException failure) {
                discardPartialBackup();
                reply(reply, "error");
            }
        });
    }

    void selected(int result, Intent data) {
        JavaScriptReplyProxy reply = picker;
        picker = null;
        if (reply == null) return;
        Uri selected = data == null ? null : data.getData();
        if (result != Activity.RESULT_OK || selected == null) {
            reply.postMessage("cancel");
            return;
        }
        writer.execute(() -> {
            discardPartialBackup();
            try {
                destination = selected;
                output = activity.getContentResolver().openOutputStream(selected, "wt");
                if (output == null) throw new IOException("Could not open the backup file");
                reply(reply, "ok");
            } catch (IOException | SecurityException failure) {
                discardPartialBackup();
                reply(reply, "error");
            }
        });
    }

    private void reply(JavaScriptReplyProxy target, String message) {
        activity.runOnUiThread(() -> {
            if (!closed) target.postMessage(message);
        });
    }

    private void discardPartialBackup() {
        if (output != null) {
            try {
                output.close();
            } catch (IOException ignored) {
                // The destination may have been disconnected.
            } finally {
                output = null;
            }
        }
        if (destination != null) {
            try {
                DocumentsContract.deleteDocument(activity.getContentResolver(), destination);
            } catch (IOException | RuntimeException ignored) {
                // The provider may not allow deleting documents.
            } finally {
                destination = null;
            }
        }
    }

    void close() {
        closed = true;
        writer.execute(this::discardPartialBackup);
        writer.shutdown();
    }
}
