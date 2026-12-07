## Realtime Speech v0.3.0

Windows 与 Arch Linux 同步更新：重构小窗和设置界面，加入窗口样式实时预览、命名预设、独立设置窗口与窗口位置记忆，修复多语言和预设保存交互。

### 下载与更新

| 程序包 | 用途 |
| --- | --- |
| `RealtimeSpeech-v0.3.0-windows-x64-cpu.zip` | Windows 轻量版；已有 NVIDIA 运行库时也可用于更新 |
| `RealtimeSpeech-v0.3.0-windows-x64.zip` | Windows 完整版，附带 NVIDIA 运行库 |
| `RealtimeSpeech-v0.3.0-arch-linux-x64.tar.gz` | Arch Linux x86_64 CPU 便携版，含 Python、GTK / WebKit 运行库 |

**已有用户只需更新程序。保留 `models`、`app-config.json`、`window-state.json`、`exports` 和个人预设。** Windows 轻量版覆盖更新时，请同时保留已有的 `worker/_internal/nvidia`。

**模型未变，继续使用 v0.1.0 的模型包，不重复上传权重：**

- [通用模型 v1](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-models-core-v1.zip)：tiny、small 及中英日翻译模型，两个平台共用。
- [large-v3-turbo v1](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-model-large-v3-turbo-v1.zip)：按需下载，粤语识别必需。

首次使用将程序包和所需模型包解压到同一位置，合并 `RealtimeSpeech` 文件夹。Windows 运行 `realtime-speech.exe`，Linux 运行 `./RealtimeSpeech.sh`。GitHub 的 Source code 附件只含源码。

### 主要更新

- 识别、翻译、记录导出小窗采用紧凑图标工具栏；识别小窗加入模型选择、开始 / 暂停、预加载、录音时长和自动复制控件。
- 设置按功能分页，可在独立窗口打开；窗口显示页提供真实小窗预览与控件拖动排序。
- 支持窗口、原文、译文和控件的颜色、透明度、字体及尺寸设置，包含完全透明预设；小窗支持 Ctrl + 滚轮缩放。
- 修正重复边框和顶部横线，使用单层页面边框；支持隐藏时间与音频来源、沉浸显示及置顶。
- 命名样式支持新建、复制、更新、重命名与导入导出。复制名称默认加 `_copy`；外观未变时禁用“更新预设”。
- 保存时可选择“仅更新预设”“更新预设并应用”或“仅应用当前样式”；× / Esc 可返回编辑，提示消息不再遮挡保存按钮。
- 主窗口及小窗分别记忆位置和尺寸，并提供重置选项；录音设置加入直接打开保存文件夹的按钮。
- 补齐简体中文、繁体中文、英语与日语的界面说明、动态错误提示及窗口标题。
- README 更新为当前界面截图，并说明模型复用、设置与迁移方法。

### 验证与运行范围

已验证本地识别、四个中英日翻译方向、模型预加载 / 退出清理、录音连续写入，以及四种语言下的界面与原生标题。Linux 在独立 Xvfb / D-Bus 环境检查主窗口、三种小窗和独立设置窗口，并验证虚拟系统音频、便携目录迁移及单实例启动。

Linux 当前在 Arch x86_64 上验证，默认使用 CPU；其他发行版、旧版 glibc 及 Wayland 置顶行为尚未全面验证。Windows 需要 WebView2 和适配的驱动。中文与日语互译经英语中转，粤语翻译属于试验功能。

附件提供 SHA-256 与清单，不包含个人配置、录音或识别记录。自有源码采用 MIT；模型、运行库和其他组件保留其许可。FFmpeg / PyAV 依赖未变，继续使用 [v0.1.0 构建材料](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-build-materials-v0.1.0.zip)。

### English

Windows and Arch Linux update together with compact pop-outs, redesigned settings, live appearance previews, reusable style presets, independent settings windows, remembered window positions, and localization fixes. Keep existing models and user data when updating. The unchanged v1 model downloads above are shared by both platforms.
