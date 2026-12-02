package org.dreamer.android;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Atomic, authenticated storage for private data and temporary exports. */
final class EncryptedFile {
    private static final String ALIAS = "org.dreamer.android.local-data.v1";
    private static final byte[] HEADER = {'T', 'D', 'E', 1};
    private static final int IV_LENGTH = 12;
    private static final int TAG_LENGTH = 16;
    private static final Object LOCK = new Object();
    private final AtomicFile file;
    private final int limit;

    EncryptedFile(File path, int limit) {
        this.file = new AtomicFile(path);
        this.limit = limit;
    }

    static byte[] readBounded(InputStream stream, int limit) throws IOException {
        if (stream == null) throw new IOException("No input stream");
        try (InputStream input = stream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            for (int count; (count = input.read(buffer)) != -1;) {
                if (count > limit - output.size()) throw new IOException("Size limit exceeded");
                output.write(buffer, 0, count);
            }
            return output.toByteArray();
        }
    }

    static boolean exists(AtomicFile value) {
        File path = value.getBaseFile();
        return path.exists() || new File(path.getPath() + ".bak").exists();
    }

    byte[] read() throws IOException {
        synchronized (LOCK) {
            byte[] sealed;
            try {
                sealed = readBounded(file.openRead(), limit + HEADER.length + IV_LENGTH + TAG_LENGTH);
            } catch (FileNotFoundException missing) {
                if (!exists(file)) return null;
                throw missing;
            }
            int prefix = HEADER.length + IV_LENGTH;
            if (sealed.length < prefix + TAG_LENGTH ||
                !Arrays.equals(HEADER, Arrays.copyOf(sealed, HEADER.length))) {
                throw new IOException("Invalid encrypted file");
            }
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(
                    TAG_LENGTH * 8, sealed, HEADER.length, IV_LENGTH));
                authenticate(cipher);
                return cipher.doFinal(sealed, prefix, sealed.length - prefix);
            } catch (GeneralSecurityException failure) {
                throw new IOException("Cannot read encrypted file", failure);
            }
        }
    }

    void write(byte[] plain) throws IOException {
        if (plain.length > limit) throw new IOException("Size limit exceeded");
        synchronized (LOCK) {
            FileOutputStream output = null;
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, key(true));
                authenticate(cipher);
                byte[] iv = cipher.getIV();
                if (iv.length != IV_LENGTH) throw new GeneralSecurityException("Unexpected IV size");
                byte[] sealed = cipher.doFinal(plain);
                output = file.startWrite();
                output.write(HEADER);
                output.write(iv);
                output.write(sealed);
                output.getFD().sync();
                file.finishWrite(output);
                output = null;
                if (!exists(file)) throw new IOException("Encrypted file was not committed");
            } catch (GeneralSecurityException failure) {
                throw new IOException("Cannot encrypt file", failure);
            } finally {
                if (output != null) file.failWrite(output);
            }
        }
    }

    void delete() {
        synchronized (LOCK) { file.delete(); }
    }

    private void authenticate(Cipher cipher) {
        cipher.updateAAD(HEADER);
        cipher.updateAAD(file.getBaseFile().getName().getBytes(StandardCharsets.UTF_8));
    }

    private static SecretKey key(boolean create) throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(ALIAS, null);
        if (existing != null) return existing;
        if (!create) throw new GeneralSecurityException("Local encryption key unavailable");
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }
}
