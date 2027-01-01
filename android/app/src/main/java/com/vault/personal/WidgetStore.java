package com.vault.personal;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.HashSet;
import java.util.Set;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class WidgetStore {

    static final String ACCOUNTS = "accounts";
    static final String CARDS = "cards";
    static final String AT = "at";
    static final String BALANCES = "balances";
    static final String ALL_ITEMS = "*";
    static final String TOTAL = "total";
    static final String CARD_TOTAL = "cardTotal";

    private static final String PREFS = "vault_widgets";
    private static final String ENABLED = "enabled";
    private static final String SHOW_AMOUNTS = "show_amounts";
    private static final String ITEM = "item_";
    private static final String KEY_ALIAS = "vault_widgets";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int IV_LENGTH = 12;
    private static final int MAX_ITEMS = 200;
    private static final int MAX_TEXT = 80;

    private final Context context;
    private final SharedPreferences prefs;
    private final File file;

    WidgetStore(Context context) {
        this.context = context.getApplicationContext();
        prefs = this.context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        file = new File(this.context.getNoBackupFilesDir(), "widgets.bin");
    }

    boolean isEnabled() {
        return prefs.getBoolean(ENABLED, false);
    }

    boolean showsAmounts() {
        return isEnabled() && prefs.getBoolean(SHOW_AMOUNTS, false);
    }

    void setOptions(boolean enabled, boolean showAmounts) {
        synchronized (WidgetStore.class) {
            prefs.edit().putBoolean(ENABLED, enabled).putBoolean(SHOW_AMOUNTS, enabled && showAmounts).commit();
            trim();
        }
    }

    int[] widgetIds(Class<?> provider) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, provider));
    }

    int widgetCount() {
        return widgetIds(BankWidget.class).length + widgetIds(CardWidget.class).length + widgetIds(BalancesWidget.class).length;
    }

    String itemFor(int widgetId) {
        return prefs.getString(ITEM + widgetId, null);
    }

    Set<String> selected() {
        Set<String> items = new HashSet<>();
        for (int id : widgetIds(BankWidget.class)) if (itemFor(id) != null) items.add(itemFor(id));
        for (int id : widgetIds(CardWidget.class)) if (itemFor(id) != null) items.add(itemFor(id));
        if (widgetIds(BalancesWidget.class).length > 0) items.add(ALL_ITEMS);
        return items;
    }

    void choose(int widgetId, String itemId) {
        prefs.edit().putString(ITEM + widgetId, itemId).commit();
        trim();
    }

    void forget(int[] widgetIds) {
        SharedPreferences.Editor editor = prefs.edit();
        for (int id : widgetIds) editor.remove(ITEM + id);
        editor.commit();
        if (widgetCount() == 0) deleteSnapshot();
        else trim();
    }

    void write(JSONObject snapshot) throws GeneralSecurityException, IOException, JSONException {
        synchronized (WidgetStore.class) {
            if (!isEnabled()) return;
            boolean amounts = showsAmounts();
            Set<String> selected = selected();
            JSONObject clean = new JSONObject();
            clean.put(ACCOUNTS, cleanItems(snapshot.optJSONArray(ACCOUNTS), amounts, selected));
            if (amounts && selected.contains(ALL_ITEMS)) for (String field : new String[] { TOTAL, CARD_TOTAL }) copy(snapshot, clean, field);
            if (snapshot.optLong(AT) > 0) clean.put(AT, snapshot.optLong(AT));
            clean.put(CARDS, cleanItems(snapshot.optJSONArray(CARDS), amounts, selected));

            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] sealed = cipher.doFinal(clean.toString().getBytes(StandardCharsets.UTF_8));
            File pending = pendingFile();
            try (FileOutputStream output = new FileOutputStream(pending)) {
                output.write(cipher.getIV());
                output.write(sealed);
                output.getFD().sync();
            }
            if (!pending.renameTo(file)) {
                pending.delete();
                throw new IOException("Widget data could not be stored");
            }
        }
    }

    JSONObject read() {
        synchronized (WidgetStore.class) {
            if (!isEnabled() || !file.isFile()) return null;
            try {
                byte[] bytes = new byte[(int) file.length()];
                try (DataInputStream input = new DataInputStream(new FileInputStream(file))) {
                    input.readFully(bytes);
                }
                if (bytes.length <= IV_LENGTH) return null;
                Cipher cipher = Cipher.getInstance(TRANSFORMATION);
                cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, bytes, 0, IV_LENGTH));
                byte[] plain = cipher.doFinal(bytes, IV_LENGTH, bytes.length - IV_LENGTH);
                return new JSONObject(new String(plain, StandardCharsets.UTF_8));
            } catch (GeneralSecurityException | IOException | JSONException | RuntimeException error) {
                return null;
            }
        }
    }

    void deleteSnapshot() {
        synchronized (WidgetStore.class) {
            file.delete();
            pendingFile().delete();
            try {
                KeyStore store = KeyStore.getInstance("AndroidKeyStore");
                store.load(null);
                store.deleteEntry(KEY_ALIAS);
            } catch (GeneralSecurityException | IOException ignored) {}
        }
    }

    static JSONObject find(JSONObject snapshot, String kind, String itemId) {
        JSONArray items = snapshot == null || itemId == null ? null : snapshot.optJSONArray(kind);
        if (items == null) return null;
        for (int index = 0; index < items.length(); index++) {
            JSONObject item = items.optJSONObject(index);
            if (item != null && itemId.equals(item.optString("id"))) return item;
        }
        return null;
    }

    private File pendingFile() {
        return new File(file.getPath() + ".tmp");
    }

    private void trim() {
        synchronized (WidgetStore.class) {
            JSONObject current = read();
            if (current == null) {
                deleteSnapshot();
                return;
            }
            try {
                write(current);
            } catch (GeneralSecurityException | IOException | JSONException | RuntimeException error) {
                deleteSnapshot();
            }
        }
    }

    private static JSONArray cleanItems(JSONArray items, boolean amounts, Set<String> selected) throws JSONException {
        JSONArray clean = new JSONArray();
        boolean all = selected.contains(ALL_ITEMS);
        if (items == null) return clean;
        for (int index = 0; index < items.length() && index < MAX_ITEMS; index++) {
            JSONObject item = items.optJSONObject(index);
            if (item == null || item.optString("id").isEmpty()) continue;
            String id = item.getString("id");
            String digits = item.optString("last4").replaceAll("\\D", "");
            JSONObject entry = new JSONObject();
            entry.put("id", id);
            entry.put("last4", digits.substring(Math.max(0, digits.length() - 4)));
            for (String field : new String[] { "label", "bank", "state", "dueOn", "updatedOn", "autopay", "brand", "mark" }) copy(item, entry, field);
            if (amounts && (all || selected.contains(id))) copy(item, entry, "amount");
            if (amounts && all) for (String field : new String[] { "used", "limit", "percent" }) copy(item, entry, field);
            clean.put(entry);
        }
        return clean;
    }

    private static void copy(JSONObject from, JSONObject to, String field) throws JSONException {
        String value = from.optString(field);
        if (!value.isEmpty()) to.put(field, value.length() > MAX_TEXT ? value.substring(0, MAX_TEXT) : value);
    }

    private static SecretKey key() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(KEY_ALIAS, null);
        if (existing != null) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(
            new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        );
        return generator.generateKey();
    }
}
