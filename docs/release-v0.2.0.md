## Realtime Speech v0.2.0

新增 Arch Linux x86_64 便携测试版，Windows 更新到最新跨平台实现。修复 README 记录与导出截图的灰色留白，重新生成两张与实际窗口尺寸一致的界面示例。

### 下载与安装

程序包按平台选择，模型继续复用：

| 程序包 | 用途 |
| --- | --- |
| `RealtimeSpeech-v0.2.0-windows-x64-cpu.zip` | Windows CPU 轻量版；已有 NVIDIA 运行库时也可作为更新包 |
| `RealtimeSpeech-v0.2.0-windows-x64.zip` | Windows 完整程序包，附带 NVIDIA 运行库 |
| `RealtimeSpeech-v0.2.0-arch-linux-x64.tar.gz` | Arch Linux x86_64 CPU 便携测试版，含 Python、GTK 与 WebKit 运行库 |

**已有用户：保留 `models`、`app-config.json`、`exports`。Windows 轻量版覆盖更新时，也请保留已有的 `worker/_internal/nvidia`。**

首次使用还需下载并解压到同一位置，合并 `RealtimeSpeech` 文件夹：

- [通用模型 v1](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-models-core-v1.zip)：tiny、small 及中英日翻译模型，两个平台共用。
- [large-v3-turbo v1](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-model-large-v3-turbo-v1.zip)：按需下载，粤语识别必需。

Windows 运行 `realtime-speech.exe`；Linux 运行 `./RealtimeSpeech.sh`。模型没有变更，无需重复下载。GitHub 自动生成的 Source code 文件只包含源码。

### 改进

- Linux 支持麦克风、系统声音、识别与翻译、连续录音、剪贴板、小窗、托盘及配置导出。
- Linux 采用父进程管道及 pidfd 管理模型进程，主程序强制退出时释放模型。
- 为冻结的 Python 进程补上 multiprocessing 启动支持，修复 Linux 实时采集中的辅助进程启动错误。
- 设置与帮助图标去掉外框并放大；关闭主窗口的行为采用紧凑下拉框。
- 更新跨平台构建说明及模型来源说明。

### 验证与范围

已验证本地识别、四个翻译方向、系统声音采集、暂停后继续写入同一个录音文件、模型退出清理，以及独立虚拟显示中的剪贴板与窗口功能。

Linux 当前在 Arch x86_64 上验证，默认使用 CPU；其他发行版、旧版 glibc 和 Wayland 置顶行为尚未全面验证。Windows 需要 WebView2 及适配的音频/显卡驱动。

附件含 SHA-256 校验值；发布包不包含个人配置、录音或识别记录。自有源码采用 MIT，第三方模型和运行库保留其许可。

FFmpeg / PyAV 源码继续使用 [v0.1.0 构建材料](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-build-materials-v0.1.0.zip)。Linux 的精简 LGPL 构建配方见本版本的 `tools/build_linux_audio.sh`。
