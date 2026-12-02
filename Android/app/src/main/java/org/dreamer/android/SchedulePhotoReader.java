package org.dreamer.android;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.ColorSpace;
import android.graphics.ImageDecoder;
import android.graphics.Rect;
import android.net.Uri;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.ByteBuffer;
import java.nio.FloatBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Collections;

final class SchedulePhotoReader {
    private static final int MAX_PHOTO_SIDE = 1920;
    private static final int MAX_LINES = 360;
    private static final int MAX_IMAGE_BYTES = 32_000_000;
    private static final float[] DET_MEAN = {0.485f, 0.456f, 0.406f};
    private static final float[] DET_STD = {0.229f, 0.224f, 0.225f};
    private static final float[] REC_MEAN = {0.5f, 0.5f, 0.5f};

    static Bitmap decode(Context context, Uri uri, File capture) throws IOException {
        if (capture != null && (capture.length() == 0 || capture.length() > MAX_IMAGE_BYTES))
            throw new IOException("Capture size out of bounds");
        ImageDecoder.Source source = capture == null
            ? ImageDecoder.createSource(ByteBuffer.wrap(EncryptedFile.readBounded(
                context.getContentResolver().openInputStream(uri), MAX_IMAGE_BYTES))) : ImageDecoder.createSource(capture);
        try {
            return ImageDecoder.decodeBitmap(source, (decoder, info, ignored) -> {
                int width = info.getSize().getWidth(), height = info.getSize().getHeight();
                if (width < 32 || height < 32 || Math.max(width, height) > 32000
                        || (long)width * height > 110_000_000)
                    throw new IllegalArgumentException("Image dimensions out of bounds");
                float scale = Math.min(1f, (float)MAX_PHOTO_SIDE / Math.max(width, height));
                decoder.setTargetSize(Math.round(width * scale), Math.round(height * scale));
                decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB));
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            });
        } finally {
            if (capture != null) capture.delete();
        }
    }

    static JSONObject read(Context context, Uri uri, File capture) throws Exception {
        Bitmap photo = decode(context, uri, capture);
        try { return recognize(context, photo); }
        finally { photo.recycle(); }
    }

    static JSONObject recognize(Context context, Bitmap photo) throws Exception {
        List<String> alphabet = new ArrayList<>();
        try (BufferedReader dictionary = new BufferedReader(new InputStreamReader(
                context.getAssets().open("ocr/characters.txt"), StandardCharsets.UTF_8))) {
            for (String line; (line = dictionary.readLine()) != null;) alphabet.add(line);
        }
        OrtEnvironment environment = OrtEnvironment.getEnvironment();
        environment.setTelemetry(false);
        try (OrtSession.SessionOptions options = new OrtSession.SessionOptions()) {
            options.setIntraOpNumThreads(2);
            options.setInterOpNumThreads(1);
            List<Rect> boxes;
            try (OrtSession detector = environment.createSession(asset(context, "det.onnx"), options)) {
                boxes = detect(environment, detector, photo);
            }
            JSONArray lines = new JSONArray();
            int width = photo.getWidth(), height = photo.getHeight();
            if (boxes.isEmpty()) return new JSONObject().put("lines", lines).put("preview", preview(photo));
            try (OrtSession recognizer = environment.createSession(asset(context, "rec.onnx"), options)) {
                for (Rect box : boxes) {
                    if (Thread.currentThread().isInterrupted()) throw new InterruptedException();
                    Bitmap crop = Bitmap.createBitmap(photo, box.left, box.top, box.width(), box.height());
                    try {
                        JSONObject line = recognizeLine(environment, recognizer, crop, alphabet);
                        if (line != null) {
                            line.put("x", (double)box.left / width).put("y", (double)box.top / height)
                                .put("w", (double)box.width() / width).put("h", (double)box.height() / height);
                            lines.put(line);
                        }
                    } finally { if (crop != photo) crop.recycle(); }
                }
            }
            return new JSONObject().put("lines", lines).put("preview", preview(photo));
        }
    }

    private static byte[] asset(Context context, String name) throws IOException {
        return EncryptedFile.readBounded(context.getAssets().open("ocr/" + name), 22_000_000);
    }

    private static String preview(Bitmap photo) {
        float scale = Math.min(1f, 960f / Math.max(photo.getWidth(), photo.getHeight()));
        Bitmap thumb = Bitmap.createScaledBitmap(photo,
            Math.max(1, Math.round(photo.getWidth() * scale)), Math.max(1, Math.round(photo.getHeight() * scale)), true);
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (!thumb.compress(Bitmap.CompressFormat.JPEG, 72, out)) return "";
            return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } finally { if (thumb != photo) thumb.recycle(); }
    }

    private static List<Rect> detect(OrtEnvironment env, OrtSession detector, Bitmap photo) throws Exception {
        int width = photo.getWidth(), height = photo.getHeight();
        float scale = Math.min(1.75f, 1440f / Math.max(width, height));
        int modelWidth = Math.max(32, Math.round(width * scale / 32) * 32);
        int modelHeight = Math.max(32, Math.round(height * scale / 32) * 32);
        Bitmap input = Bitmap.createScaledBitmap(photo, modelWidth, modelHeight, true);
        try (OnnxTensor tensor = tensor(env, input, modelWidth, DET_MEAN, DET_STD);
             OrtSession.Result result = detector.run(Collections.singletonMap(detector.getInputNames().iterator().next(), tensor))) {
            float[][] map = ((float[][][][])result.get(0).getValue())[0][0];
            return components(map, width, height);
        } finally { if (input != photo) input.recycle(); }
    }

    private static List<Rect> components(float[][] map, int width, int height) throws IOException {
        int rows = map.length, cols = map[0].length;
        boolean[] visited = new boolean[rows * cols];
        int[] queue = new int[visited.length];
        List<Rect> boxes = new ArrayList<>();
        for (int y = 0; y < rows; y++) {
            for (int x = 0; x < cols; x++) {
                int index = y * cols + x;
                if (visited[index] || map[y][x] < 0.3f) continue;
                visited[index] = true;
                queue[0] = index;
                int tail = 1, left = x, right = x, top = y, bottom = y;
                float sum = 0;
                for (int head = 0; head < tail; head++) {
                    int current = queue[head], cy = current / cols, cx = current % cols;
                    left = Math.min(left, cx);
                    right = Math.max(right, cx);
                    top = Math.min(top, cy);
                    bottom = Math.max(bottom, cy);
                    sum += map[cy][cx];
                    if (cx > 0) tail = enqueue(map, visited, queue, tail, cx - 1, cy, cols);
                    if (cx + 1 < cols) tail = enqueue(map, visited, queue, tail, cx + 1, cy, cols);
                    if (cy > 0) tail = enqueue(map, visited, queue, tail, cx, cy - 1, cols);
                    if (cy + 1 < rows) tail = enqueue(map, visited, queue, tail, cx, cy + 1, cols);
                }
                int w = right - left + 1, h = bottom - top + 1;
                if (w < 3 || h < 3 || tail < 10 || sum / tail < 0.5f || w > cols * 0.96f || h > rows * 0.24f)
                    continue;
                float pad = Math.max(2, 0.64f * w * h / (w + h));
                Rect box = new Rect(Math.max(0, (int)((left - pad) * width / cols)),
                    Math.max(0, (int)((top - pad) * height / rows)),
                    Math.min(width, (int)Math.ceil((right + 1 + pad) * width / cols)),
                    Math.min(height, (int)Math.ceil((bottom + 1 + pad) * height / rows)));
                if (box.width() > 2 && box.height() > 2) boxes.add(box);
                if (boxes.size() > MAX_LINES) throw new IOException("Too many text lines");
            }
        }
        boxes.sort(Comparator.comparingInt((Rect box) -> box.top).thenComparingInt(box -> box.left));
        return boxes;
    }

    private static int enqueue(float[][] map, boolean[] visited, int[] queue, int tail, int x, int y, int cols) {
        int index = y * cols + x;
        if (!visited[index] && map[y][x] >= 0.3f) {
            visited[index] = true;
            queue[tail++] = index;
        }
        return tail;
    }

    private static JSONObject recognizeLine(OrtEnvironment env, OrtSession session, Bitmap crop,
            List<String> alphabet) throws Exception {
        int width = Math.max(1, Math.min(960, (int)Math.ceil(48.0 * crop.getWidth() / crop.getHeight())));
        Bitmap scaled = Bitmap.createScaledBitmap(crop, width, 48, true);
        try (OnnxTensor tensor = tensor(env, scaled, Math.max(width, 320), REC_MEAN, REC_MEAN);
             OrtSession.Result result = session.run(Collections.singletonMap(session.getInputNames().iterator().next(), tensor))) {
            float[][] scores = ((float[][][])result.get(0).getValue())[0];
            StringBuilder text = new StringBuilder();
            int previous = -1, count = 0;
            float confidence = 0;
            for (float[] step : scores) {
                int best = 0;
                for (int i = 1; i < step.length; i++) {
                    if (step[i] > step[best]) best = i;
                }
                if (best != 0 && best != previous && best <= alphabet.size()) {
                    text.append(alphabet.get(best - 1));
                    confidence += step[best];
                    count++;
                }
                previous = best;
            }
            String value = text.toString().trim();
            return value.isEmpty() ? null : new JSONObject().put("text", value)
                .put("score", Math.max(0, Math.min(1, confidence / count)));
        } finally { if (scaled != crop) scaled.recycle(); }
    }

    private static OnnxTensor tensor(OrtEnvironment env, Bitmap image, int width,
            float[] mean, float[] deviation) throws Exception {
        int height = image.getHeight(), imageWidth = image.getWidth(), plane = width * height;
        int[] pixels = new int[imageWidth * height];
        image.getPixels(pixels, 0, imageWidth, 0, 0, imageWidth, height);
        float[] values = new float[plane * 3];
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < imageWidth; x++) {
                int pixel = pixels[y * imageWidth + x];
                int alpha = pixel >>> 24;
                for (int c = 0; c < 3; c++) {
                    int channel = (pixel >>> (8 * c)) & 255;
                    float opaque = (channel * alpha + 255 * (255 - alpha)) / 65025f;
                    values[c * plane + y * width + x] = (opaque - mean[c]) / deviation[c];
                }
            }
        }
        return OnnxTensor.createTensor(env, FloatBuffer.wrap(values), new long[]{1, 3, height, width});
    }
}
