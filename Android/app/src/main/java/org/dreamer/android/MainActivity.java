package org.dreamer.android;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.CalendarContract;
import android.provider.OpenableColumns;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String LOCAL_PAGE = "file:///android_asset/offline.html";
    private static final long STARTUP_TIMEOUT_MS = 20_000;
    private static final int OPEN = 21, EXPORT = 22, NOTIFICATIONS = 23, CALENDAR = 24;
    private static final int PICK_PHOTO = 25, CAPTURE_PHOTO = 26;
    private static final int CAPTURE_GRANTS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final int DOCUMENT_LIMIT = 2_000_000;
    private static final Set<String> LICENSES = new HashSet<>(Arrays.asList(
        "LICENSE.txt", "NOTICE.txt", "LICENSE-js-yaml.txt", "ocr/PaddleOCR-LICENSE.txt",
        "ocr/ONNXRuntime-LICENSE.txt", "ocr/ONNXRuntime-ThirdPartyNotices.txt"));
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable startupTimeout = () -> showStartup("界面启动时间较长，可以重试。", true);
    private FrameLayout root;
    private LinearLayout startup;
    private TextView startupText;
    private Button retry;
    private ProgressBar progress;
    private WebView web;
    private StudyData database;
    private String pendingExport;
    private String importReference = "";
    private String pendingImport;
    private final ExecutorService photoWorker = Executors.newSingleThreadExecutor();
    private boolean readingPhoto;
    private String pendingCapture;
    private String pendingPhoto;
    private boolean pageLoaded;
    private boolean choosingFile;
    private volatile boolean closed;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        choosingFile = state != null && state.getBoolean("choosingFile");
        pendingExport = state == null ? null : state.getString("pendingExport");
        importReference = state == null ? "" : state.getString("importReference", "");
        pendingCapture = state == null ? null : state.getString("pendingCapture");
        SchedulePhotoProvider.prune(this, pendingCapture);
        database = new StudyData(this);
        root = new FrameLayout(this);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                    android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                android.graphics.Insets keyboard = insets.getInsets(android.view.WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard.bottom));
                return insets;
            });
        }
        createStartupView();
        colors();
        showStartup("正在打开 The Dreamer…", false);
        root.post(this::openInterface);
    }

    private void createStartupView() {
        startup = new LinearLayout(this);
        startup.setOrientation(LinearLayout.VERTICAL);
        startup.setGravity(Gravity.CENTER);
        int padding = (int)(24 * getResources().getDisplayMetrics().density);
        startup.setPadding(padding, padding, padding, padding);
        startupText = new TextView(this);
        startupText.setTextSize(17);
        startupText.setGravity(Gravity.CENTER);
        progress = new ProgressBar(this);
        retry = new Button(this);
        retry.setText("重新打开");
        retry.setOnClickListener(button -> openInterface());
        startup.addView(progress);
        startup.addView(startupText);
        startup.addView(retry);
        root.addView(startup, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    }

    private void showStartup(String message, boolean failed) {
        if (closed) return;
        startupText.setText(message);
        retry.setVisibility(failed ? View.VISIBLE : View.GONE);
        progress.setVisibility(failed ? View.GONE : View.VISIBLE);
        if (failed) startupText.announceForAccessibility(message);
        startup.setVisibility(View.VISIBLE);
    }

    private void openInterface() {
        if (closed) return;
        main.removeCallbacks(startupTimeout);
        destroyWebView();
        showStartup("正在打开 The Dreamer…", false);
        try {
            initializeWebView();
        } catch (RuntimeException | LinkageError failure) {
            destroyWebView();
            Log.w("Dreamer", "Cannot initialize offline interface");
            showStartup("无法启动 Android 系统 WebView。请检查它是否已启用，然后重试。", true);
        }
    }

    private void initializeWebView() {
        web = new WebView(this);
        web.setBackgroundColor(surfaceColor());
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccessFromFileURLs(false);
        web.getSettings().setAllowUniversalAccessFromFileURLs(false);
        web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.getSettings().setBlockNetworkLoads(true);
        web.getSettings().setSupportMultipleWindows(false);
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        web.addJavascriptInterface(new LocalBridge(web), "DreamerAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view == web) {
                    main.removeCallbacks(startupTimeout);
                    destroyWebView();
                    showStartup("界面已中断，可以重新打开。", true);
                }
                return true;
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return true; }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                // Android's packaged asset loader serves the built-in entry point.
                if (request.isForMainFrame() && "GET".equals(request.getMethod()) && LOCAL_PAGE.equals(request.getUrl().toString())) {
                    return null;
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null,
                    new ByteArrayInputStream(new byte[0]));
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (view == web && request.isForMainFrame() && !pageLoaded) {
                    main.removeCallbacks(startupTimeout);
                    Log.w("Dreamer", "Cannot load offline asset (" + error.getErrorCode() + ")");
                    showStartup("无法读取内置界面，可以重新打开。", true);
                }
            }
        });
        root.addView(web, 0, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        main.postDelayed(startupTimeout, STARTUP_TIMEOUT_MS);
        web.loadUrl(LOCAL_PAGE);
    }

    private void destroyWebView() {
        pageLoaded = false;
        WebView old = web;
        web = null;
        if (old != null) {
            root.removeView(old);
            old.removeJavascriptInterface("DreamerAndroid");
            old.destroy();
        }
    }

    private boolean darkMode() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private int surfaceColor() {
        return Color.parseColor(darkMode() ? "#101014" : "#F2F2F7");
    }

    private void colors() {
        boolean dark = darkMode();
        int surface = surfaceColor();
        root.setBackgroundColor(surface);
        startup.setBackgroundColor(surface);
        startupText.setTextColor(dark ? Color.WHITE : Color.BLACK);
        if (web != null) web.setBackgroundColor(surface);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(surface));
        getWindow().setStatusBarColor(surface);
        getWindow().setNavigationBarColor(surface);
        getWindow().getDecorView().setSystemUiVisibility(dark ? 0 :
            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }

    @Override public void onConfigurationChanged(Configuration config) { super.onConfigurationChanged(config); colors(); }
    @Override public void onSaveInstanceState(Bundle state) {
        state.putBoolean("choosingFile", choosingFile);
        state.putString("pendingCapture", pendingCapture);
        state.putString("pendingExport", pendingExport);
        state.putString("importReference", importReference);
        super.onSaveInstanceState(state);
    }
    @Override protected void onResume() { super.onResume(); refresh(); }
    @Override public void onBackPressed() {
        if (web == null || !pageLoaded) { super.onBackPressed(); return; }
        web.evaluateJavascript("typeof androidBack === 'function' && androidBack()", value -> {
            if (!"true".equals(value) && !closed) super.onBackPressed();
        });
    }
    @Override protected void onDestroy() {
        closed = true;
        io.shutdown();
        photoWorker.shutdownNow();
        if (isFinishing() && pendingCapture != null) {
            Uri capture = SchedulePhotoProvider.uri(pendingCapture);
            revokeUriPermission(capture, CAPTURE_GRANTS);
            SchedulePhotoProvider.file(this, capture).delete();
        }
        main.removeCallbacks(startupTimeout);
        destroyWebView();
        super.onDestroy();
    }

    private void js(String command) {
        runOnUiThread(() -> { if (!closed && web != null) web.evaluateJavascript(command, null); });
    }
    private void deliverImport() {
        if (pageLoaded && pendingImport != null) {
            String command = pendingImport;
            pendingImport = null;
            js(command);
        }
    }

    private void refresh() { js("window.androidScheduleRefresh && androidScheduleRefresh()"); }
    private void toast(String message) { js("window.androidMessage && androidMessage(" + JSONObject.quote(message) + ")"); }
    private EncryptedFile exportFile(String name) {
        if (name == null || !name.matches("schedule-[0-9a-f-]{36}\\.enc")) return null;
        return new EncryptedFile(new File(getCacheDir(), name), DOCUMENT_LIMIT);
    }

    private static String read(InputStream stream, int limit) throws IOException {
        return new String(EncryptedFile.readBounded(stream, limit), StandardCharsets.UTF_8);
    }

    private boolean document(Intent intent, int request) {
        if (choosingFile) return false;
        try {
            startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), request);
            choosingFile = true;
            return true;
        } catch (ActivityNotFoundException | SecurityException failure) {
            toast("设备上没有可用的文件选择器");
            return false;
        }
    }

    private void choosePhoto(boolean camera) {
        if (closed) return;
        if (choosingFile || readingPhoto) {
            photoResult(null, "请先完成正在进行的操作");
            return;
        }
        if (!camera) {
            if (!document(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*")
                .putExtra(Intent.EXTRA_LOCAL_ONLY, true), PICK_PHOTO))
                photoResult(null, "无法打开图片选择器");
            return;
        }
        Uri capture = null;
        try {
            pendingCapture = "photo-" + UUID.randomUUID() + ".jpg";
            capture = SchedulePhotoProvider.create(this, pendingCapture);
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, capture);
            intent.setClipData(ClipData.newRawUri("课表", capture));
            intent.addFlags(CAPTURE_GRANTS);
            startActivityForResult(intent, CAPTURE_PHOTO);
            choosingFile = true;
        } catch (IOException | RuntimeException failure) {
            pendingCapture = null;
            if (capture != null) {
                revokeUriPermission(capture, CAPTURE_GRANTS);
                SchedulePhotoProvider.file(this, capture).delete();
            }
            photoResult(null, "无法打开相机，可以从相册选择");
        }
    }

    private void readPhoto(int request, int result, Intent intent) {
        choosingFile = false;
        Uri capture = request == CAPTURE_PHOTO && pendingCapture != null
            ? SchedulePhotoProvider.uri(pendingCapture) : null;
        pendingCapture = null;
        if (capture != null) revokeUriPermission(capture, CAPTURE_GRANTS);
        File temporary = capture == null ? null : SchedulePhotoProvider.file(this, capture);
        Uri selected = capture != null ? capture : intent == null ? null : intent.getData();
        if (result != RESULT_OK || selected == null || !"content".equals(selected.getScheme())) {
            if (temporary != null) temporary.delete();
            photoResult(null, result == RESULT_OK ? "无法读取所选图片" : "");
            return;
        }
        readingPhoto = true;
        js("window.androidPhotoProgress && androidPhotoProgress()");
        photoWorker.execute(() -> {
            JSONObject draft = null;
            String error = "";
            try {
                draft = SchedulePhotoReader.read(this, selected, temporary);
            } catch (Exception | LinkageError failure) {
                error = "没有读清课表。请选一张完整、清晰的照片，或重新拍摄";
            } finally {
                if (temporary != null) temporary.delete();
            }
            JSONObject outcome = draft;
            String notice = error;
            runOnUiThread(() -> {
                readingPhoto = false;
                if (!closed) photoResult(outcome, notice);
            });
        });
    }

    private void photoResult(JSONObject draft, String error) {
        pendingPhoto = "window.androidSchedulePhoto && androidSchedulePhoto("
            + (draft == null ? "null" : "JSON.parse(" + JSONObject.quote(draft.toString()) + ")") + "," + JSONObject.quote(error) + ")";
        deliverPhoto();
    }

    private void deliverPhoto() {
        if (pageLoaded && pendingPhoto != null) {
            String command = pendingPhoto;
            pendingPhoto = null;
            js(command);
        }
    }

    @Override public void onActivityResult(int request, int result, Intent intent) {
        super.onActivityResult(request, result, intent);
        if (request == PICK_PHOTO || request == CAPTURE_PHOTO) {
            readPhoto(request, result, intent);
            return;
        }
        if (request != OPEN && request != EXPORT) return;
        choosingFile = false;
        EncryptedFile export = request == EXPORT ? exportFile(pendingExport) : null;
        String reference = importReference;
        if (request == OPEN) importReference = "";
        if (request == EXPORT) pendingExport = null;
        Uri uri = result == RESULT_OK && intent != null ? intent.getData() : null;
        if (uri == null || !"content".equals(uri.getScheme()) || (request == EXPORT && export == null)) {
            if (export != null) export.delete();
            if (result == RESULT_OK) toast("无法打开所选文件");
            return;
        }
        io.execute(() -> {
            try {
                if (request == OPEN) {
                    String name = "课程表";
                    try (Cursor cursor = getContentResolver().query(uri,
                        new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                        if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) name = cursor.getString(0);
                    }
                    String contents = read(getContentResolver().openInputStream(uri), DOCUMENT_LIMIT);
                    String command = "window.androidDocument && androidDocument(" + JSONObject.quote(name) +
                        "," + JSONObject.quote(contents) + "," + JSONObject.quote(reference) + ")";
                    runOnUiThread(() -> {
                        if (closed) return;
                        pendingImport = command;
                        deliverImport();
                    });
                } else {
                    byte[] contents = export.read();
                    if (contents == null) throw new IOException("Missing export snapshot");
                    try (OutputStream output = getContentResolver().openOutputStream(uri, "wt")) {
                        if (output == null) throw new IOException("No output stream");
                        output.write(contents);
                    }
                    toast("课程表已导出");
                }
            } catch (IOException | RuntimeException failure) {
                Log.w("Dreamer", "Document transfer unavailable");
                toast(request == OPEN ? "读取失败，请检查文件大小和格式" : "导出失败，请重试");
            } finally {
                if (export != null) export.delete();
            }
        });
    }

    private boolean permitted(String permission) { return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED; }
    private boolean calendarAccess() { return permitted(Manifest.permission.READ_CALENDAR) && permitted(Manifest.permission.WRITE_CALENDAR); }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(request, permissions, grants);
        if (request == NOTIFICATIONS && Build.VERSION.SDK_INT >= 33 && !permitted(Manifest.permission.POST_NOTIFICATIONS))
            toast("可在 Android 设置中允许课程通知");
        if (request == CALENDAR && !calendarAccess()) toast("请允许日历权限以同步课程");
        if (request == CALENDAR || request == NOTIFICATIONS) refresh();
    }

    public final class LocalBridge {
        private final WebView owner;

        LocalBridge(WebView owner) { this.owner = owner; }

        @JavascriptInterface public void interfaceReady() {
            runOnUiThread(() -> {
                if (closed || web != owner || pageLoaded) return;
                pageLoaded = true;
                Log.i("Dreamer", "Bundled interface ready");
                main.removeCallbacks(startupTimeout);
                startup.setVisibility(View.GONE);
                if (readingPhoto) js("window.androidPhotoProgress && androidPhotoProgress()");
                deliverImport();
                deliverPhoto();
            });
        }

        @JavascriptInterface public String readData() {
            try { return database.read(); }
            catch (IOException failure) { return "{\"error\":\"read\"}"; }
        }

        @JavascriptInterface public String writeData(String contents) {
            if (contents == null) return "无法保存空数据";
            try {
                database.write(contents);
                return "";
            } catch (IOException failure) {
                return "无法写入加密存储，请检查设备是否已解锁及剩余空间";
            }
        }

        @JavascriptInterface public String licenseText(String path) {
            if (!LICENSES.contains(path)) return "";
            try { return read(getAssets().open(path), 400_000); }
            catch (IOException failure) { return "无法读取许可证"; }
        }
        @JavascriptInterface public void chooseSchedulePhoto(boolean camera) {
            runOnUiThread(() -> choosePhoto(camera));
        }

        @JavascriptInterface public void openDocument(String reference) {
            runOnUiThread(() -> {
                if (document(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*")
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true), OPEN)) {
                    importReference = reference == null ? "" : reference;
                }
            });
        }
        @JavascriptInterface public void saveDocument(String name, String contents) {
            if (name == null || contents == null) return;
            runOnUiThread(() -> {
                if (choosingFile) return;
                byte[] bytes = contents.getBytes(StandardCharsets.UTF_8);
                if (bytes.length > DOCUMENT_LIMIT) {
                    toast("课程表文件超过 2 MB，无法导出");
                    return;
                }
                String filename = "schedule-" + UUID.randomUUID() + ".enc";
                EncryptedFile export = exportFile(filename);
                try {
                    export.write(bytes);
                    pendingExport = filename;
                    if (!document(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json")
                        .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                        .putExtra(Intent.EXTRA_TITLE, name.replace('/', '_').replace('\\', '_')), EXPORT)) {
                        pendingExport = null;
                        export.delete();
                    }
                } catch (IOException failure) {
                    export.delete();
                    toast("暂时无法准备导出文件");
                }
            });
        }
        @JavascriptInterface public void requestNotifications() {
            if (Build.VERSION.SDK_INT < 33) return;
            runOnUiThread(() -> {
                if (!permitted(Manifest.permission.POST_NOTIFICATIONS))
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATIONS);
            });
        }
        @JavascriptInterface public void requestExactReminders() {
            runOnUiThread(() -> {
                AlarmManager alarms = getSystemService(AlarmManager.class);
                if (Build.VERSION.SDK_INT < 31 || (alarms != null && alarms.canScheduleExactAlarms())) {
                    toast("系统已允许精确提醒");
                    return;
                }
                try {
                    startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:" + getPackageName())));
                } catch (ActivityNotFoundException failure) {
                    toast("可在 Android 设置中允许精确提醒");
                }
            });
        }
        @JavascriptInterface public void setReminders(String payload) {
            runOnUiThread(() -> CourseReminders.replace(MainActivity.this, payload));
        }
        @JavascriptInterface public void requestCalendar() {
            runOnUiThread(() -> {
                if (!calendarAccess()) requestPermissions(
                    new String[]{Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR}, CALENDAR);
                else refresh();
            });
        }
        @JavascriptInterface public void syncCalendar(String requested, String previous) {
            if (!calendarAccess()) { js("window.androidCalendarResult && androidCalendarResult(null,'')"); return; }
            if (closed) return;
            io.execute(() -> {
                CalendarSync.Result result = CalendarSync.update(MainActivity.this, requested, previous);
                js("window.androidCalendarResult && androidCalendarResult(" +
                    (result.records == null ? "null" : JSONObject.quote(result.records)) + "," + JSONObject.quote(result.message) + ")");
            });
        }
        @JavascriptInterface public void openLink(String value) {
            runOnUiThread(() -> {
                if (!"https://github.com/Suyutao/TheDreamer".equals(value) &&
                    !"https://github.com/Suyutao/TheDreamer/blob/main/CONTRIBUTING_zh.md".equals(value)) return;
                Uri uri = Uri.parse(value);
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                catch (ActivityNotFoundException failure) { toast("设备上没有可用的浏览器"); }
            });
        }
        @JavascriptInterface public void openEvent(String title, String location, String teacher, long start, long end) {
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
                    .putExtra(CalendarContract.Events.TITLE, title).putExtra(CalendarContract.Events.EVENT_LOCATION, location)
                    .putExtra(CalendarContract.Events.DESCRIPTION, teacher)
                    .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, start).putExtra(CalendarContract.EXTRA_EVENT_END_TIME, end);
                try { startActivity(intent); }
                catch (ActivityNotFoundException failure) { toast("设备上没有可用的日历应用"); }
            });
        }
    }
}
