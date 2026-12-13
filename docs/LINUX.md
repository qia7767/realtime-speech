# Linux 便携测试版

Linux 与 Windows 共用前端、识别、翻译和配置格式。当前 Linux 构建目标为 **Arch Linux x86_64**；其他发行版和旧版 glibc 尚未验证。

在便携目录中运行 `./RealtimeSpeech.sh`，也可在文件管理器中将此脚本作为程序执行。请保留程序旁的 `worker`、`runtime` 和 `models` 文件夹。

音频使用 PulseAudio 协议，可连接 PulseAudio 或 PipeWire 的 `pipewire-pulse` 服务。麦克风对应输入设备，系统声音对应输出设备的 monitor。CPU 为默认计算设备；没有为 Linux 测试版附带 NVIDIA 运行库。

支持识别、滚动预览、中英日翻译、粤语模型、暂停与录音、复制、记录导出、独立窗口、多语言界面及托盘。托盘图标能否显示取决于桌面环境的 StatusNotifier 支持。Wayland 下窗口置顶受合成器限制，需要实际桌面确认。

配置仍保存在 `app-config.json`，录音默认位于 `exports/recordings`。迁移时复制整个目录；模型是普通文件，本机开发测试使用硬链接节约空间。不要直接修改共享模型。

## 构建

准备 Rust、Python 以及 Tauri 的 Linux 系统依赖，参照 [Tauri 官方说明](https://v2.tauri.app/start/prerequisites/#linux)。Arch 构建脚本使用系统的 WebKitGTK 4.1、GTK 3 和 libpulse，再把对应运行库收集到便携目录。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-linux-lock.txt
# 将模型放到 models，或为已有的共享模型目录建立符号链接。
# 若音频检查发现默认 PyAV wheel 带有 GPL 视频库，先准备 LGPL 构建：
# 将 docs/build-materials.json 中对应的 FFmpeg 源码及 PyAV 源码包
# 放到 build/linux-audio/（两份源码与 Windows 发布材料相同）。
.venv/bin/python -m pip install Cython patchelf
bash tools/build_linux_audio.sh
bash build-linux.sh
```

`tools/verify_audio_runtime.py` 会拒绝包含 GPL 视频编码器的音频运行库。系统 glibc、桌面会话、显卡驱动和音频服务仍由运行电脑提供；这不是旧版 Linux 的通用构建。

输出为 `releases/preview/` 下带唯一版本号的 Arch Linux 目录，具体位置见 `releases/preview/最新预览说明.md`。构建中间文件及未完成的便携目录放在 `build-temp/`。默认通过硬链接复用模型。分发前需要独立模型文件时使用 `bash build-linux.sh --standalone-models`。脚本不会覆盖已有目录，也不会自动生成压缩包。目录分类见 [本地版本目录](VERSION_DIRECTORIES.md)。

## 后台验证

使用合成语音测试，无需在实际桌面打开窗口：

```sh
# 将此变量设置为「最新预览说明」中对应的完整目录。
preview_app="releases/preview/你的版本目录"
.venv/bin/python tools/smoke_release.py --app "$preview_app" --audio test-speech.wav
.venv/bin/python tests/linux_audio.py --app "$preview_app" --audio test-speech.wav
cargo test --release --manifest-path src-tauri/Cargo.toml -- --skip linux_gui_and_model_integration
```

第二项创建临时虚拟音频输出，定向播放合成语音，完成后移除。图形界面集成测试 `linux_gui_and_model_integration` 需要独立的 Xvfb 和 D-Bus 会话，并将 `REALTIME_SPEECH_TEST_ROOT` 指向仅供测试的目录；不要使用正在运行的程序目录或现有用户配置。
