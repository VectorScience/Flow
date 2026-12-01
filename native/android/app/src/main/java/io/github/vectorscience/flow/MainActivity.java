package io.github.vectorscience.flow;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.WebViewAssetLoader;

import java.io.IOException;
import java.net.URLConnection;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String DOMAIN = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + DOMAIN;
    private static final int OPEN_BOOKS = 1;

    private WebView reader;
    private ValueCallback<Uri[]> fileChooser;
    private AppUpdates updates;
    private BackupWriter backup;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
                .setDomain(DOMAIN)
                .addPathHandler("/", this::readAsset)
                .build();
        reader = new WebView(this);
        reader.getSettings().setJavaScriptEnabled(true);
        reader.getSettings().setDomStorageEnabled(true);
        reader.getSettings().setAllowFileAccess(false);
        reader.getSettings().setAllowContentAccess(false);
        reader.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assets.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && DOMAIN.equals(uri.getEncodedAuthority())) {
                    return false;
                }
                if (!request.isForMainFrame()) return false;
                if (request.hasGesture() && ("https".equals(uri.getScheme()) || "mailto".equals(uri.getScheme()))) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (ActivityNotFoundException ignored) {
                        // This device has no app for the link.
                    }
                }
                return true;
            }
        });
        reader.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileChooser != null) fileChooser.onReceiveValue(null);
                fileChooser = callback;
                try {
                    startActivityForResult(params.createIntent(), OPEN_BOOKS);
                } catch (ActivityNotFoundException unavailable) {
                    fileChooser = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });

        backup = new BackupWriter(this, reader);
        if (!BuildConfig.DEBUG) updates = new AppUpdates(this);
        root.addView(reader, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        ViewCompat.requestApplyInsets(root);
        reader.loadUrl(ORIGIN + "/");
    }

    private WebResourceResponse readAsset(String name) {
        if (name.isEmpty()) name = "index.html";
        if (name.equals("_") || name.equals("_/")) name = "_.html";
        String mime = name.endsWith(".mjs") ? "text/javascript" : URLConnection.guessContentTypeFromName(name);
        try {
            return new WebResourceResponse(mime == null ? "application/octet-stream" : mime,
                    null, getAssets().open(name));
        } catch (IOException missing) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(), null);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (updates != null) updates.resume();
    }

    @Override
    protected void onPause() {
        if (updates != null) updates.pause();
        super.onPause();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == OPEN_BOOKS && fileChooser != null) {
            ValueCallback<Uri[]> callback = fileChooser;
            fileChooser = null;
            callback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        } else if (request == BackupWriter.SAVE_BACKUP) {
            backup.selected(result, data);
        } else if (request == AppUpdates.ALLOW_INSTALL && updates != null) {
            updates.installIfAllowed();
        }
    }

    @Override
    public void onBackPressed() {
        if (reader.canGoBack()) reader.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (updates != null) updates.close();
        backup.close();
        if (fileChooser != null) fileChooser.onReceiveValue(null);
        ((FrameLayout) reader.getParent()).removeView(reader);
        reader.destroy();
        super.onDestroy();
    }
}
