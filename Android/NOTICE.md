The Dreamer 安卓版署名与声明

原项目

The Dreamer  
Copyright 2025 Suyutao

本应用基于 Suyutao 设计和开发的 The Dreamer 原项目移植，延续由学生打造、为学生服务的理念。安卓版以原 iOS 项目的提交 011c539 为基础，适配了 Android 平台。1.1.0 新增了离线照片导入课表和数据分析页面的时间范围切换动画。

原 iOS 项目包含源自 Apple 示例代码的组件。原始 Apple 代码的版权归 Apple Inc. 所有，版权年份为 2024 年。详细署名见原项目的 ACKNOWLEDGEMENTS.md。

原项目地址  
https://github.com/Suyutao/TheDreamer

安卓版本使用的第三方组件

1. PaddleOCR PP-OCRv5 用于离线照片文字识别。随附的文字检测和识别模型采用 Apache License 2.0。
2. ONNX Runtime for Android 1.23.2 用于在安卓设备上运行识别模型，采用 MIT License。许可证和第三方声明位于 ocr 文件夹。
3. js-yaml 用于读取 YAML 格式的课表文件。许可证位于 app/src/main/assets/LICENSE-js-yaml.txt。

安卓版源码采用 Apache License 2.0，完整条款见 LICENSE 文件。构建方法和识别模型来源见 README.md。
