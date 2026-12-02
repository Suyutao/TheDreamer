# The Dreamer for Android

The Android port is based on [Suyutao/TheDreamer](https://github.com/Suyutao/TheDreamer) at iOS commit `011c539`. The Android source is provided under the Apache License 2.0. See LICENSE and NOTICE.md.

## Build

Use a Linux shell with JDK 17 or newer, Android SDK Platform 35, Android Build Tools 35 or newer, Python 3, esbuild, zip, unzip, and curl. Set `ANDROID_HOME`, `DREAMER_KEYSTORE`, `DREAMER_STORE_PASSWORD`, and `DREAMER_KEY_ALIAS` to your local tools and signing credentials, then run `./build.sh`. The keystore is yours and the source package contains no signing credentials.

The build downloads the pinned ONNX Runtime Android AAR on its first run and verifies its SHA-256 digest. To build without a network connection, supply the same AAR through `DREAMER_ONNXRUNTIME_AAR`. The OCR models are included in this source package.

For an ARM64-only APK, set `DREAMER_ANDROID_ABI=arm64-v8a` when building.

## Photo timetable import

Open **课程表 → 管理课程与课程表 → 导入**, then choose **拍摄课程表** or **从相册导入课程表**. The Android app recognizes text using bundled models, matches weekday and period headings, then shows the photo and a draft for review. If the headings or a cell position are unclear, choose the missing position manually. Review dates, recurring weeks and times before saving. The import creates a new timetable. The photo is excluded from the stored timetable.

Use **导入课程表文件** for The Dreamer and 黑板贴 JSON exports or CSES v1 files with `.yaml`, `.yml`, or `.cses` extensions.

The app has no Android INTERNET permission. The photo picker requests local files only. The camera receives temporary access to one file in app-private cache, with access revoked on return and the file deleted after decoding or cancellation. If Android terminates the process before cleanup, the app removes abandoned capture files at its next start. The preview is re-encoded in memory without original photo metadata.

## OCR components

- `ocr/det.onnx` comes from [PP-OCRv5_mobile_det_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx/tree/e6f4fa85f00e168c862bc462aebca69eef9b3d3d), Apache License 2.0.
- `ocr/rec.onnx` and `ocr/rec.yml` come from [PP-OCRv5_mobile_rec_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec_onnx/tree/ed152b8b495f84de93cda5709d768548a9127622), Apache License 2.0. The character list is the YAML recognition dictionary plus the space token.
- [ONNX Runtime for Android 1.23.2](https://central.sonatype.com/artifact/com.microsoft.onnxruntime/onnxruntime-android/1.23.2) is MIT-licensed. The runtime license and its third-party notices are in `ocr/`.

OCR runs entirely on the device. The app disables the runtime telemetry interface and blocks WebView network loads.
