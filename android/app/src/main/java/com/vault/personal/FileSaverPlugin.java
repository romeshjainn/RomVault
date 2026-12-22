package com.vault.personal;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.annotation.RequiresApi;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "FileSaver")
public class FileSaverPlugin extends Plugin {

    private static final int MAX_NAME = 120;
    private static final int MAX_ENCODED = 90 * 1024 * 1024;

    @PluginMethod
    public void save(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            if (!SmsReaderPlugin.isVaultPage(getBridge())) {
                call.reject("Not available on this page", "forbidden");
                return;
            }
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                call.reject("Saving files needs Android 10 or newer", "unsupported");
                return;
            }
            getBridge().execute(() -> store(call));
        });
    }

    @RequiresApi(Build.VERSION_CODES.Q)
    private void store(PluginCall call) {
        String data = call.getString("data");
        if (data == null || data.length() > MAX_ENCODED) {
            call.reject("The file could not be saved", "invalid");
            return;
        }
        ContentResolver resolver = getContext().getContentResolver();
        Uri target = null;
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName(call.getString("name")));
            values.put(MediaStore.MediaColumns.MIME_TYPE, call.getString("mimeType", "application/octet-stream"));
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            target = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (target == null) throw new IOException("Downloads is unavailable");
            try (OutputStream output = resolver.openOutputStream(target)) {
                if (output == null) throw new IOException("Downloads is unavailable");
                output.write(bytes);
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            if (resolver.update(target, done, null, null) != 1) throw new IOException("The file could not be published");
            call.resolve();
        } catch (IOException | RuntimeException | OutOfMemoryError error) {
            discard(resolver, target);
            call.reject("The file could not be saved", "failed");
        }
    }

    private static void discard(ContentResolver resolver, Uri target) {
        if (target == null) return;
        try {
            resolver.delete(target, null, null);
        } catch (RuntimeException ignored) {}
    }

    static String safeName(String name) {
        String clean = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").replaceAll("^[.\\s]+", "").trim();
        if (clean.isEmpty()) return "vault-file";
        if (clean.length() <= MAX_NAME) return clean;
        int dot = clean.lastIndexOf('.');
        String extension = dot > 0 && clean.length() - dot <= 10 ? clean.substring(dot) : "";
        return clean.substring(0, MAX_NAME - extension.length()) + extension;
    }
}
