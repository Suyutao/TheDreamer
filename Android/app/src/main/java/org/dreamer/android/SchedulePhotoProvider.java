package org.dreamer.android;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.List;

public final class SchedulePhotoProvider extends ContentProvider {
    private static final String AUTHORITY = "org.dreamer.android.schedule-photo";
    private static final String NAME = "photo-[0-9a-f-]{36}\\.jpg";

    static Uri uri(String name) {
        if (name == null || !name.matches(NAME)) throw new IllegalArgumentException("Invalid capture");
        return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath(name).build();
    }

    static File file(Context context, Uri uri) {
        List<String> parts = uri.getPathSegments();
        if (!"content".equals(uri.getScheme()) || !AUTHORITY.equals(uri.getAuthority())
                || parts.size() != 1 || !parts.get(0).matches(NAME))
            throw new IllegalArgumentException("Invalid capture URI");
        return new File(context.getCacheDir(), parts.get(0));
    }

    static Uri create(Context context, String name) throws IOException {
        Uri uri = uri(name);
        if (!file(context, uri).createNewFile()) throw new IOException("Cannot create capture");
        return uri;
    }

    static void prune(Context context, String pending) {
        File[] photos = context.getCacheDir().listFiles((dir, name) -> name.matches(NAME));
        if (photos == null) return;
        for (File photo : photos) {
            if (!photo.getName().equals(pending))
                photo.delete();
        }
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { file(getContext(), uri); return "image/jpeg"; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File target = file(getContext(), uri);
        if (!target.isFile()) throw new FileNotFoundException("Capture unavailable");
        return ParcelFileDescriptor.open(target, ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
        File target = file(getContext(), uri);
        String[] columns = projection == null ? new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : projection;
        MatrixCursor cursor = new MatrixCursor(columns);
        if (target.isFile()) {
            Object[] values = new Object[columns.length];
            for (int i = 0; i < columns.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(columns[i])) values[i] = "课表.jpg";
                else if (OpenableColumns.SIZE.equals(columns[i])) values[i] = target.length();
            }
            cursor.addRow(values);
        }
        return cursor;
    }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
}
