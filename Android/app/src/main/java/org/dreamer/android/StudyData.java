package org.dreamer.android;

import android.content.Context;
import android.util.AtomicFile;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

final class StudyData {
    private static final int LIMIT = 24_000_000;
    private static final Object LOCK = new Object();
    private final AtomicFile legacy;
    private final EncryptedFile current;

    StudyData(Context context) {
        legacy = new AtomicFile(new File(context.getFilesDir(), "data-v1.json"));
        current = new EncryptedFile(new File(context.getNoBackupFilesDir(), "study-data.enc"), LIMIT);
    }

    String read() throws IOException {
        synchronized (LOCK) {
            byte[] contents = current.read();
            if (contents != null) {
                legacy.delete();
                return new String(contents, StandardCharsets.UTF_8);
            }
            if (!EncryptedFile.exists(legacy)) return "";
            byte[] original = EncryptedFile.readBounded(legacy.openRead(), LIMIT);
            String document = new String(original, StandardCharsets.UTF_8);
            try {
                JSONObject json = new JSONObject(document);
                if (json.optInt("version") != 1) throw new JSONException("Unrecognized data version");
                json.getJSONArray("subjects");
                json.getJSONArray("exams");
                json.getJSONArray("tables");
            } catch (JSONException failure) {
                throw new IOException("Existing data is unreadable", failure);
            }
            current.write(original);
            if (!Arrays.equals(original, current.read())) throw new IOException("Migration was not committed");
            legacy.delete();
            return document;
        }
    }

    void write(String document) throws IOException {
        byte[] contents = document.getBytes(StandardCharsets.UTF_8);
        synchronized (LOCK) {
            current.write(contents);
            if (EncryptedFile.exists(legacy)) {
                if (!Arrays.equals(contents, current.read())) throw new IOException("Migration was not committed");
                legacy.delete();
            }
        }
    }
}
