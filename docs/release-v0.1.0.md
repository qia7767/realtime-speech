## Realtime Speech v0.1.0

首个公开 Windows x64 便携版，包含本地识别、实时预览、可选录音及中英日翻译。
无需安装 Python，音频和模型在本机处理。界面支持简体中文、繁体中文、英语和日语。

### 下载哪个文件

1. **程序包二选一**：
   - `RealtimeSpeech-v0.1.0-windows-x64-cpu.zip`：轻量程序与运行时，CPU 使用推荐。
   - `RealtimeSpeech-v0.1.0-windows-x64.zip`：附带 NVIDIA cuBLAS / cuDNN 依赖的完整程序包。
2. **下载通用模型**：`RealtimeSpeech-models-core-v1.zip`，包含 tiny、small 和四个中英日翻译模型。
3. **按需下载 turbo 模型**：`RealtimeSpeech-model-large-v3-turbo-v1.zip`，粤语必需，其他语言按需。

将选中的 ZIP **解压到同一位置，合并 `RealtimeSpeech` 文件夹**，然后运行其中的 `realtime-speech.exe`。
所有模型均已包含在对应附件中，不需要运行时连接模型服务器。每个文件都是普通 ZIP，无需分卷解压工具。
完整模型集合需要“一个程序包 + 两个模型包”，无需同时下载两种程序包。

`SHA256SUMS.txt` 可校验下载文件；`models-manifest.json` 记录模型内的每个文件和 SHA-256。
`RealtimeSpeech-build-materials-v0.1.0.zip` 为开发者提供 LGPL 音频库构建输入与源码，普通用户无需下载。
GitHub 的 Source code ZIP/TAR 是源码，不是可直接运行的程序包。

### 功能

- 最多 8 路麦克风或系统声音，可在识别中增减已列出的来源。
- 流式预览、停顿分段、点击整行复制、选词复制和自动复制最新原文。
- 模型预加载、CPU / NVIDIA GPU 设置、自定义预览间隔、上下文提示。
- 识别、翻译小窗与置顶；各窗口文字大小独立调节。
- 暂停后继续写入同一录音文件，按来源分别保存 WAV。
- 可勾选记录导出 TXT / JSON，选择是否包含预览和译文。
- 多语言界面、紧凑图标按钮、系统托盘、单实例及模型进程退出清理。

### 使用与更新

- 需要 Windows x64、WebView2 Runtime 和音频设备权限；GPU 加速还需要兼容显卡与驱动。
- 语音识别及翻译可能误识别；灰色预览会随上下文变化，长时间积压时会延迟。
- 中日翻译经英语中转；粤语翻译复用中文翻译模型，为试验功能。
- 识别文本默认只在本次运行内存中，退出前请主动导出。
- 不附带个人配置、录音或识别记录。模型和第三方组件保持原许可，自有源码采用 MIT。
- 更新时优先使用轻量程序包，保留 `models`、`app-config.json`、`exports` 和原有 `worker/_internal/nvidia`，无需每次重下模型或显卡库。

后续模型未变时将继续复用 v1 模型包。Linux 版本尚未发布。

### 验证

已完成多语言界面与按钮交互检查、记录勾选及双语导出、模型预加载/退出、
四个翻译方向，以及合成测试音频的实际解码和本地识别。
公开音频运行库为单独构建的 LGPL FFmpeg / PyAV，不包含默认 PyPI wheel 的 x264/x265 视频编码库。
