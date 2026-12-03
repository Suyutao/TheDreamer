#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
: "${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK directory}"
tools_dir="${ANDROID_BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
build_dir="$PWD/build"
if [[ -n "${ANDROID_PLATFORM_JAR:-}" ]]; then platform="$ANDROID_PLATFORM_JAR"; fi
mkdir -p "$build_dir"/{generated,classes,dex,assets}
cp app/src/main/assets/* "$build_dir/assets/"
esbuild_tool="${ESBUILD:-esbuild}"
"$esbuild_tool" app/src/main/assets/{model,ui,records,schedule,photo,start}.js \
  --target=chrome74 --charset=utf8 --outdir="$build_dir/assets"
python3 bundle-assets.py "$build_dir/assets" "$build_dir/offline-assets"
runtime="$build_dir/onnxruntime-1.23.2.aar"
if [[ -n "${DREAMER_ONNXRUNTIME_AAR:-}" ]]; then
  runtime="$DREAMER_ONNXRUNTIME_AAR"
elif [[ ! -f "$runtime" ]]; then
  curl --fail --silent --show-error --location \
    'https://repo.maven.apache.org/maven2/com/microsoft/onnxruntime/onnxruntime-android/1.23.2/onnxruntime-android-1.23.2.aar' \
    --output "$runtime"
fi
echo "82048d1f462218adae4ba76477089ab0ba76093d84f733540066db1a8ba6b827  $runtime" | sha256sum --check --status
mkdir -p "$build_dir/runtime"
unzip -oq "$runtime" 'classes.jar' 'jni/*/*.so' -d "$build_dir/runtime"
rm -rf "$build_dir/runtime/lib"
mv "$build_dir/runtime/jni" "$build_dir/runtime/lib"
runtime_jar="$build_dir/runtime/classes.jar"
mkdir -p "$build_dir/offline-assets/ocr"
sha256sum --check --status ocr/SHA256SUMS
cp ocr/{det.onnx,rec.onnx,characters.txt,*LICENSE.txt,*Notices.txt} "$build_dir/offline-assets/ocr/"


"$tools_dir/aapt2" compile --dir app/src/main/res -o "$build_dir/resources.zip"
"$tools_dir/aapt2" link -I "$platform" --manifest app/src/main/AndroidManifest.xml \
  --java "$build_dir/generated" -A "$build_dir/offline-assets" -o "$build_dir/resources.apk" "$build_dir/resources.zip"
mapfile -t sources < <(find app/src/main/java "$build_dir/generated" -type f -name '*.java' | sort)
if command -v javac >/dev/null; then
  javac -source 11 -target 11 -Xlint:-options -Xlint:-deprecation -cp "$platform:$runtime_jar" -d "$build_dir/classes" "${sources[@]}"
else
  java -m jdk.compiler/com.sun.tools.javac.Main -source 11 -target 11 -Xlint:-options \
    -Xlint:-deprecation -cp "$platform:$runtime_jar" -d "$build_dir/classes" "${sources[@]}"
fi
mapfile -t classes < <(find "$build_dir/classes" -type f -name '*.class' | sort)
"$tools_dir/d8" --release --min-api 29 --lib "$platform" --output "$build_dir/dex" "${classes[@]}" "$runtime_jar"
cp "$build_dir/resources.apk" "$build_dir/unaligned.apk"
zip -jq "$build_dir/unaligned.apk" "$build_dir/dex/classes.dex"
abi_path=lib
if [[ -n "${DREAMER_ANDROID_ABI:-}" ]]; then
  case "$DREAMER_ANDROID_ABI" in
    arm64-v8a|armeabi-v7a|x86|x86_64) abi_path="lib/$DREAMER_ANDROID_ABI" ;;
    *) echo "Unsupported Android ABI: $DREAMER_ANDROID_ABI" >&2; exit 1 ;;
  esac
fi
(cd "$build_dir/runtime" && zip -q -r "$build_dir/unaligned.apk" "$abi_path")

"$tools_dir/zipalign" -f -P 16 4 "$build_dir/unaligned.apk" "$build_dir/aligned.apk"
: "${DREAMER_KEYSTORE:?Set DREAMER_KEYSTORE to the path of the signing keystore}"
: "${DREAMER_STORE_PASSWORD:?Set DREAMER_STORE_PASSWORD for the signing keystore}"
"$tools_dir/apksigner" sign --ks "$DREAMER_KEYSTORE" --ks-pass env:DREAMER_STORE_PASSWORD \
  --ks-key-alias "${DREAMER_KEY_ALIAS:-dreamer}" --out "${DREAMER_APK:-$build_dir/TheDreamer-Android.apk}" "$build_dir/aligned.apk"
"$tools_dir/apksigner" verify --verbose "${DREAMER_APK:-$build_dir/TheDreamer-Android.apk}"

