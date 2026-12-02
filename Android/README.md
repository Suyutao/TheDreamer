The Dreamer 安卓版

The Dreamer 是一款面向学生的学习记录与分析工具。安卓版基于 Suyutao 开发的 The Dreamer iOS 项目移植，所参考的原项目提交编号为 011c539。

原项目提交地址  
https://github.com/Suyutao/TheDreamer/commit/011c539baa5e1f088a5e55ebddfc7bda56c56672

功能

1. 课表管理。创建和编辑课表，设置课程、星期、节次和上课时间。
2. 照片导入课表。直接拍摄课表或从相册选择照片，在手机上识别并生成待核对的课表草稿。
3. 课表文件导入。支持 The Dreamer 和黑板贴的 JSON 课表文件，以及 CSES v1 的 YAML 课表文件。CSES 文件可使用 .yaml、.yml 或 .cses 扩展名。
4. 成绩记录与数据分析。记录考试和练习成绩，查看统计图表。切换分析的时间范围时，选中滑块会移动到对应选项。

安装

从 GitHub 的 Releases 页面下载 TheDreamer-Android-v1.1.0-arm64-v8a.apk。此安装包适用于 Android 10（API 29）及以上、支持 arm64-v8a 的设备。

安装包内置了文字检测和识别模型，因此体积比早期安卓版本更大。本版本的测试覆盖有限，实际使用中可能遇到尚未发现的问题。

导入课表

在应用中打开课程表，进入管理课程与课程表，在导入区域选择以下入口之一。

1. 拍摄课程表。打开系统相机拍摄纸质课表。
2. 从相册导入课程表。打开 Android 系统文件选择器，选择已有的课表图片。
3. 导入课程表文件。选择受支持的 JSON 或 CSES 课表文件。

使用照片导入时，应用会先识别图中文字，再结合文字位置、星期表头和时间行生成课表草稿。导入前请核对课程名称、星期、节次和上下课时间。若有无法确定或识别有误的项目，可在核对页面修正。确认后，应用会创建一份新课表。

离线处理与数据存储

照片识别在设备上完成，识别模型随应用安装。应用未声明 Android 的 INTERNET 权限，内置界面在 WebView 中运行，并配置为阻止网络加载。

从相册选图时，应用会请求系统文件选择器提供本地可用的图片。使用相机时，应用会在私有缓存中创建临时文件，并在系统相机返回时撤销访问授权，在解码完成或取消时清理临时文件。导入后的课表只保存整理出的课程数据，照片不会保存在课表里。

打开项目链接时，页面由外部浏览器处理。如果你将课程写入系统日历，日历账户可能根据自己的设置同步这些事件。手动导出的课表 JSON 文件可以直接读取。

从源码构建

在 Linux 上使用 Bash，从本目录运行 build.sh。需要准备以下工具和文件。

1. JDK，可使用 JDK 21。
2. Android SDK Platform 35 和 Android SDK Build Tools 35.0.0。
3. Python 3、esbuild、zip、unzip 和 sha256sum。
4. 一份用于签名 APK 的本地密钥库。如果需要由脚本下载构建依赖，还需要 curl。

在终端中设置 ANDROID_HOME 为 Android SDK 的安装目录，设置 DREAMER_KEYSTORE 为本地密钥库的路径，并通过环境变量 DREAMER_STORE_PASSWORD 提供密钥库密码。源码包不包含签名密钥或密码。

脚本默认使用 ANDROID_HOME 下的 build-tools/35.0.0 目录。工具安装在其他位置时，可通过 ANDROID_BUILD_TOOLS 指定其目录。如果密钥别名不是默认的 dreamer，请通过 DREAMER_KEY_ALIAS 指定实际别名。

要构建仅包含 arm64-v8a 原生库的安装包，请运行下面这条命令。

DREAMER_ANDROID_ABI=arm64-v8a bash ./build.sh

构建完成后，签名后的 APK 默认位于 build/TheDreamer-Android.apk。

构建使用 ONNX Runtime for Android 1.23.2 的 AAR。未指定本地 AAR 且构建目录没有缓存时，脚本会从 Maven Central 下载依赖。若已准备好同一份 AAR，可通过 DREAMER_ONNXRUNTIME_AAR 指定本地文件路径。脚本会校验 AAR 和用于打包的 OCR 文件的 SHA-256 摘要。

开源许可与第三方组件

安卓版项目代码采用 Apache License 2.0。许可条款见 LICENSE 文件，原项目署名及适用的声明见 NOTICE.md。

1. PaddleOCR PP-OCRv5 提供用于识别课表照片的文字检测和文字识别模型。模型使用 ONNX 格式，并按 Apache License 2.0 分发。许可文本见 ocr/PaddleOCR-LICENSE.txt。  
   文字检测模型来源 https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx  
   文字识别模型来源 https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec_onnx
2. ONNX Runtime for Android 1.23.2 用于在设备上运行模型。许可文本见 ocr/ONNXRuntime-LICENSE.txt，第三方声明见 ocr/ONNXRuntime-ThirdPartyNotices.txt。
3. js-yaml 用于解析 YAML 格式的课表文件。许可证见 app/src/main/assets/LICENSE-js-yaml.txt。

问题反馈

反馈时请附上应用版本、手机型号、Android 版本和可以重现问题的操作步骤。若问题与课表识别有关，请使用示例课表，或在分享前遮盖姓名、班级等个人信息。
