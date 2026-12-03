package org.dreamer.android;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Events;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import java.util.TimeZone;

final class CalendarSync {
    private static final String MARKER = "dreamer-calendar:";
    private static final String OWNED = Events.CUSTOM_APP_PACKAGE + "=? AND " + Events.CUSTOM_APP_URI +
        "=? AND " + Events.DELETED + "=0";
    private static final String LEGACY = "(" + Events.CUSTOM_APP_PACKAGE + " IS NULL OR " +
        Events.CUSTOM_APP_PACKAGE + "='') AND " + Events.DELETED + "=0 AND " + Events.DTSTART +
        "=? AND " + Events.DTEND + "=? AND " + Events.TITLE + "=? AND " + nullable(Events.EVENT_LOCATION) +
        " AND " + nullable(Events.DESCRIPTION);

    private static String nullable(String column) {
        return "(" + column + "=? OR (" + column + " IS NULL AND ?=''))";
    }

    private static String marker(String key) { return MARKER + Uri.encode(key); }

    private static String[] legacyFields(String key, JSONObject record) {
        String signature = record.optString("signature");
        int end = signature.lastIndexOf('|');
        if (end < 0) return null;
        try {
            JSONObject row = new JSONObject(signature.substring(0, end));
            if (!key.equals(row.getString("key"))) return null;
            String location = row.optString("location");
            String teacher = row.optString("teacher");
            return new String[]{String.valueOf(row.getLong("start")), String.valueOf(row.getLong("end")),
                row.getString("title"), location, location, teacher, teacher};
        } catch (org.json.JSONException badRecord) { return null; }
    }

    private static long findOwned(ContentResolver resolver, String owner, String marker) {
        try (Cursor cursor = resolver.query(Events.CONTENT_URI, new String[]{Events._ID}, OWNED,
            new String[]{owner, marker}, Events._ID + " ASC")) {
            return cursor != null && cursor.moveToFirst() ? cursor.getLong(0) : -1;
        }
    }

    static final class Result {
        final String records;
        final String message;
        Result(String records, String message) { this.records = records; this.message = message; }
    }

    private static long calendarId(ContentResolver resolver) throws IOException {
        try (Cursor cursor = resolver.query(Calendars.CONTENT_URI, new String[]{Calendars._ID},
            Calendars.CALENDAR_ACCESS_LEVEL + ">=?", new String[]{String.valueOf(Calendars.CAL_ACCESS_CONTRIBUTOR)},
            Calendars.IS_PRIMARY + " DESC," + Calendars.VISIBLE + " DESC")) {
            if (cursor != null && cursor.moveToFirst()) return cursor.getLong(0);
        }
        throw new IOException("No writable calendar");
    }

    static Result update(Context context, String requested, String previous) {
        JSONObject result = new JSONObject();
        boolean failed = false;
        try {
            JSONArray rows = new JSONArray(requested);
            JSONObject prior = new JSONObject(previous);
            ContentResolver resolver = context.getContentResolver();
            Set<String> retained = new HashSet<>();
            long calendar = -1;
            String owner = context.getPackageName();
            for (int i = 0; i < rows.length(); i++) {
                JSONObject row = rows.getJSONObject(i);
                String key = row.getString("key");
                retained.add(key);
                JSONObject recorded = prior.optJSONObject(key);
                long event = recorded == null ? -1 : recorded.optLong("id", -1);
                String marker = marker(key);
                String zone = TimeZone.getDefault().getID();
                String signature = row.toString() + "|" + zone;
                if (recorded != null && signature.equals(recorded.optString("signature"))) {
                    result.put(key, recorded);
                    continue;
                }
                try {
                    ContentValues values = new ContentValues();
                    values.put(Events.TITLE, row.getString("title"));
                    values.put(Events.DTSTART, row.getLong("start"));
                    values.put(Events.DTEND, row.getLong("end"));
                    values.put(Events.EVENT_TIMEZONE, zone);
                    values.put(Events.EVENT_LOCATION, row.optString("location"));
                    values.put(Events.DESCRIPTION, row.optString("teacher"));
                    values.put(Events.CUSTOM_APP_PACKAGE, owner);
                    values.put(Events.CUSTOM_APP_URI, marker);
                    boolean updated = false;
                    String[] owned = {owner, marker};
                    if (event >= 0) {
                        Uri target = ContentUris.withAppendedId(Events.CONTENT_URI, event);
                        updated = resolver.update(target, values, OWNED, owned) > 0;
                        if (!updated && recorded != null && !recorded.optBoolean("marked")) {
                            String[] legacy = legacyFields(key, recorded);
                            if (legacy != null) updated = resolver.update(target, values, LEGACY, legacy) > 0;
                        }
                    }
                    if (!updated) {
                        event = findOwned(resolver, owner, marker);
                        if (event >= 0) updated = resolver.update(ContentUris.withAppendedId(Events.CONTENT_URI, event),
                            values, OWNED, owned) > 0;
                    }
                    if (!updated) {
                        if (calendar < 0) calendar = calendarId(resolver);
                        values.put(Events.CALENDAR_ID, calendar);
                        Uri created = resolver.insert(Events.CONTENT_URI, values);
                        if (created == null) throw new IOException("Event unavailable");
                        event = ContentUris.parseId(created);
                    }
                    result.put(key, new JSONObject().put("id", event).put("signature", signature).put("marked", true));
                } catch (Exception failure) {
                    failed = true;
                    if (recorded != null) result.put(key, recorded);
                    Log.w("Dreamer", "Calendar update unavailable");
                }
            }
            Iterator<String> keys = prior.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                if (retained.contains(key)) continue;
                JSONObject item = prior.optJSONObject(key);
                if (item == null) continue;
                try {
                    long id = item.getLong("id");
                    Uri event = ContentUris.withAppendedId(Events.CONTENT_URI, id);
                    int deleted = resolver.delete(event, OWNED, new String[]{owner, marker(key)});
                    if (deleted == 0 && !item.optBoolean("marked")) {
                        String[] legacy = legacyFields(key, item);
                        if (legacy != null) resolver.delete(event, LEGACY, legacy);
                    }
                } catch (Exception failure) {
                    result.put(key, item);
                    failed = true;
                    Log.w("Dreamer", "Calendar delete unavailable");
                }
            }
            return new Result(result.toString(), failed ? "部分课程无法同步，请检查是否有可写入的 Android 日历" : "");
        } catch (Exception failure) {
            Log.w("Dreamer", "Cannot synchronize calendar");
            return new Result(null, "无法同步系统日历");
        }
    }
}
