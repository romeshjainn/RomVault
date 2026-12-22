package com.vault.personal;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "BiometricVault")
public class BiometricVaultPlugin extends Plugin {

    private static final String PREFS = "vault_biometric";
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_STRONG;

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String alias(String userId) {
        return "vault.bio." + userId.replaceAll("[^A-Za-z0-9]", "");
    }

    private static String safeId(String userId) {
        return userId.replaceAll("[^A-Za-z0-9]", "");
    }

    private KeyStore keyStore() throws Exception {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        return store;
    }

    private void deleteKey(String userId) {
        try {
            KeyStore store = keyStore();
            String name = alias(userId);
            if (store.containsAlias(name)) store.deleteEntry(name);
        } catch (Exception ignored) {}
    }

    private void wipe(String userId) {
        String id = safeId(userId);
        prefs().edit().remove("ct_" + id).remove("iv_" + id).remove("meta_" + id).apply();
        deleteKey(userId);
    }

    private SecretKey createKey(String userId) throws Exception {
        deleteKey(userId);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(
            alias(userId),
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        }
        generator.init(spec.build());
        return generator.generateKey();
    }

    private static String errorCode(int code) {
        switch (code) {
            case BiometricPrompt.ERROR_USER_CANCELED:
            case BiometricPrompt.ERROR_NEGATIVE_BUTTON:
            case BiometricPrompt.ERROR_CANCELED:
                return "cancelled";
            case BiometricPrompt.ERROR_LOCKOUT:
            case BiometricPrompt.ERROR_LOCKOUT_PERMANENT:
                return "lockout";
            case BiometricPrompt.ERROR_NO_BIOMETRICS:
            case BiometricPrompt.ERROR_HW_NOT_PRESENT:
            case BiometricPrompt.ERROR_HW_UNAVAILABLE:
            case BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL:
                return "unavailable";
            default:
                return "failed";
        }
    }

    private interface CryptoResult {
        void done(Cipher cipher) throws Exception;
    }

    private void authenticate(PluginCall call, Cipher cipher, String title, String subtitle, String negative, CryptoResult result) {
        if (!(getActivity() instanceof FragmentActivity)) {
            call.reject("unavailable", "unavailable");
            return;
        }
        FragmentActivity activity = (FragmentActivity) getActivity();
        activity.runOnUiThread(() -> {
            BiometricPrompt prompt = new BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(activity),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationError(int code, @NonNull CharSequence message) {
                        String mapped = errorCode(code);
                        call.reject(mapped, mapped);
                    }

                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult auth) {
                        try {
                            BiometricPrompt.CryptoObject crypto = auth.getCryptoObject();
                            if (crypto == null || crypto.getCipher() == null) {
                                call.reject("failed", "failed");
                                return;
                            }
                            result.done(crypto.getCipher());
                        } catch (Exception e) {
                            call.reject("failed", "failed");
                        }
                    }
                }
            );
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setNegativeButtonText(negative)
                .setAllowedAuthenticators(AUTHENTICATORS)
                .setConfirmationRequired(false)
                .build();
            prompt.authenticate(info, new BiometricPrompt.CryptoObject(cipher));
        });
    }

    private void onVaultPage(PluginCall call, Runnable action) {
        getBridge().executeOnMainThread(() -> {
            if (!SmsReaderPlugin.isVaultPage(getBridge())) {
                call.reject("unavailable", "unavailable");
                return;
            }
            getBridge().execute(action);
        });
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        int status = BiometricManager.from(getContext()).canAuthenticate(AUTHENTICATORS);
        JSObject out = new JSObject();
        out.put("available", status == BiometricManager.BIOMETRIC_SUCCESS);
        call.resolve(out);
    }

    @PluginMethod
    public void isEnrolled(PluginCall call) {
        onVaultPage(call, () -> runIsEnrolled(call));
    }

    private void runIsEnrolled(PluginCall call) {
        String userId = call.getString("userId");
        if (userId == null) {
            call.reject("failed", "failed");
            return;
        }
        String id = safeId(userId);
        boolean enrolled = prefs().contains("ct_" + id) && prefs().contains("iv_" + id);
        JSObject out = new JSObject();
        out.put("enrolled", enrolled);
        call.resolve(out);
    }

    @PluginMethod
    public void enroll(PluginCall call) {
        onVaultPage(call, () -> runEnroll(call));
    }

    private void runEnroll(PluginCall call) {
        String userId = call.getString("userId");
        String secret = call.getString("secret");
        String meta = call.getString("meta");
        if (userId == null || secret == null || meta == null) {
            call.reject("failed", "failed");
            return;
        }
        try {
            byte[] plain = Base64.decode(secret, Base64.NO_WRAP | Base64.URL_SAFE);
            SecretKey key = createKey(userId);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, key);
            authenticate(call, cipher, "Turn on biometric unlock", "Confirm it's you to finish setup", "Cancel", done -> {
                byte[] sealed;
                try {
                    sealed = done.doFinal(plain);
                } finally {
                    java.util.Arrays.fill(plain, (byte) 0);
                }
                String id = safeId(userId);
                prefs()
                    .edit()
                    .putString("ct_" + id, Base64.encodeToString(sealed, Base64.NO_WRAP))
                    .putString("iv_" + id, Base64.encodeToString(done.getIV(), Base64.NO_WRAP))
                    .putString("meta_" + id, meta)
                    .apply();
                call.resolve();
            });
        } catch (Exception e) {
            deleteKey(userId);
            call.reject("failed", "failed");
        }
    }

    @PluginMethod
    public void readMeta(PluginCall call) {
        onVaultPage(call, () -> runReadMeta(call));
    }

    private void runReadMeta(PluginCall call) {
        String userId = call.getString("userId");
        if (userId == null) {
            call.reject("failed", "failed");
            return;
        }
        JSObject out = new JSObject();
        out.put("meta", prefs().getString("meta_" + safeId(userId), null));
        call.resolve(out);
    }

    @PluginMethod
    public void unlock(PluginCall call) {
        onVaultPage(call, () -> runUnlock(call));
    }

    private void runUnlock(PluginCall call) {
        String userId = call.getString("userId");
        if (userId == null) {
            call.reject("failed", "failed");
            return;
        }
        String id = safeId(userId);
        String ct = prefs().getString("ct_" + id, null);
        String iv = prefs().getString("iv_" + id, null);
        if (ct == null || iv == null) {
            call.reject("not_enrolled", "not_enrolled");
            return;
        }
        try {
            SecretKey key = (SecretKey) keyStore().getKey(alias(userId), null);
            if (key == null) {
                wipe(userId);
                call.reject("invalidated", "invalidated");
                return;
            }
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            authenticate(call, cipher, "Unlock Vault", "Confirm it's you to open your vault", "Use master password", done -> {
                byte[] plain = done.doFinal(Base64.decode(ct, Base64.NO_WRAP));
                JSObject out = new JSObject();
                out.put("secret", Base64.encodeToString(plain, Base64.NO_WRAP | Base64.URL_SAFE | Base64.NO_PADDING));
                java.util.Arrays.fill(plain, (byte) 0);
                call.resolve(out);
            });
        } catch (KeyPermanentlyInvalidatedException e) {
            wipe(userId);
            call.reject("invalidated", "invalidated");
        } catch (Exception e) {
            call.reject("failed", "failed");
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        onVaultPage(call, () -> runClear(call));
    }

    private void runClear(PluginCall call) {
        String userId = call.getString("userId");
        if (userId != null) wipe(userId);
        call.resolve();
    }
}
