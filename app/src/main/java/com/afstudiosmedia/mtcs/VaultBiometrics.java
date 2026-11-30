package com.afstudiosmedia.mtcs;

import android.app.Activity;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.function.Consumer;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Android 11+ shortcut for the existing vault passphrase. */
@androidx.annotation.RequiresApi(30)
final class VaultBiometrics {
    private static final String ALIAS = "mtcs-vault-biometric-v1";
    private static final String ENVELOPE = "encrypted-passphrase";
    private static final int STRONG = BiometricManager.Authenticators.BIOMETRIC_STRONG;
    private final Activity activity;
    private final SharedPreferences preferences;
    private CancellationSignal prompt;

    VaultBiometrics(Activity activity) {
        this.activity = activity;
        preferences = activity.getSharedPreferences("mtcs-biometric", Activity.MODE_PRIVATE);
    }

    String status() {
        BiometricManager manager = activity.getSystemService(BiometricManager.class);
        if (manager == null || manager.canAuthenticate(STRONG) != BiometricManager.BIOMETRIC_SUCCESS) return "unavailable";
        return preferences.contains(ENVELOPE) ? "enabled" : "available";
    }

    private KeyStore store() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        return store;
    }

    private SecretKey newKey() throws Exception {
        KeyGenerator key = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        key.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setUserAuthenticationRequired(true)
                .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
                .setInvalidatedByBiometricEnrollment(true).build());
        return key.generateKey();
    }

    void authenticate(String secret, Consumer<String> unlocked, Consumer<String> error) {
        if (prompt != null) { error.accept("A biometric prompt is already open."); return; }
        String status = status();
        if ("unavailable".equals(status)) { error.accept("Set up a strong biometric in Android settings first."); return; }
        boolean enroll = secret != null;
        if (enroll != "available".equals(status)) { error.accept("The biometric setting changed. Reopen More or unlock with your passphrase."); return; }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            byte[] payload;
            if (enroll) {
                cipher.init(Cipher.ENCRYPT_MODE, newKey());
                payload = secret.getBytes(StandardCharsets.UTF_8);
            } else {
                String[] encoded = preferences.getString(ENVELOPE, "").split(":", -1);
                SecretKey key = (SecretKey) store().getKey(ALIAS, null);
                if (encoded.length != 2 || key == null) throw new KeyPermanentlyInvalidatedException();
                cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(encoded[0], Base64.NO_WRAP)));
                payload = Base64.decode(encoded[1], Base64.NO_WRAP);
            }
            CancellationSignal signal = new CancellationSignal();
            prompt = signal;
            BiometricPrompt dialog = new BiometricPrompt.Builder(activity)
                    .setTitle(enroll ? "Enable MTCS biometric unlock" : "Unlock MTCS")
                    .setAllowedAuthenticators(STRONG)
                    .setNegativeButton("Cancel", activity.getMainExecutor(), (d, button) -> signal.cancel())
                    .build();
            dialog.authenticate(new BiometricPrompt.CryptoObject(cipher), signal, activity.getMainExecutor(),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            try {
                                if (prompt != signal) return;
                                prompt = null;
                                Cipher authenticated = result.getCryptoObject().getCipher();
                                byte[] transformed = authenticated.doFinal(payload);
                                try {
                                    if (enroll) {
                                        String value = Base64.encodeToString(authenticated.getIV(), Base64.NO_WRAP) + ":"
                                                + Base64.encodeToString(transformed, Base64.NO_WRAP);
                                        if (!preferences.edit().putString(ENVELOPE, value).commit()) {
                                            throw new IllegalStateException();
                                        }
                                        unlocked.accept("");
                                    } else unlocked.accept(new String(transformed, StandardCharsets.UTF_8));
                                } finally { Arrays.fill(transformed, (byte) 0); }
                            } catch (Exception failure) {
                                error.accept("Biometric unlock could not complete. Use your vault passphrase.");
                            } finally { Arrays.fill(payload, (byte) 0); }
                        }

                        @Override public void onAuthenticationError(int code, CharSequence detail) {
                            Arrays.fill(payload, (byte) 0);
                            if (prompt == signal) {
                                prompt = null;
                                error.accept("Biometric unlock ended. You can use your vault passphrase.");
                            }
                        }
                    });
        } catch (KeyPermanentlyInvalidatedException invalidated) {
            clear();
            error.accept("Biometric enrollment changed. Unlock with your passphrase and set up biometrics again.");
        } catch (Exception failure) {
            cancel();
            error.accept("Biometric unlock is unavailable. Use your vault passphrase.");
        }
    }

    void cancel() {
        CancellationSignal current = prompt;
        prompt = null;
        if (current != null) current.cancel();
    }

    void clear() {
        cancel();
        preferences.edit().remove(ENVELOPE).apply();
        try { store().deleteEntry(ALIAS); } catch (Exception ignored) { }
    }
}
