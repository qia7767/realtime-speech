# 开发与源码构建

本文面向从源码构建或准备发布的开发者。直接使用便携版请参阅 [下载与安装](../README.md#下载与安装)。以下构建命令均在项目根目录执行。

## Windows

需要 Node.js、Rust 与 MSVC 构建工具、Python 3.12，以及 WebView2 Runtime。安装前端与 Python 依赖：

```powershell
npm ci
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

将所需模型放到根目录 `models/`，至少准备 `faster-whisper-tiny/model.bin`。默认 PyAV wheel 可能附带 GPL 视频编码器，需按 [发布与重建](RELEASING.md) 准备本项目使用的 LGPL 音频依赖，再通过运行库检查并构建：

```powershell
.venv\Scripts\python.exe tools/verify_audio_runtime.py
.\build-portable.ps1
```

构建先在 `build-temp/` 完成，再生成 `releases/preview/` 下带唯一版本号的 Windows 预览目录，位置见该目录的「最新预览说明」。每个版本附构建时间、源码状态及基本检查结果；编译通过不代表已完成图形界面或音频测试。

默认使用 `stage-test-models.py` 创建 NTFS 硬链接复用模型，共享模型视为只读。需要独立模型文件用于迁移时，可改用：

```powershell
.\build-portable.ps1 -Standalone
```

本地目录约定见 [版本目录说明](VERSION_DIRECTORIES.md)。公开发布所需的许可收集、打包与验证步骤见 [发布与重建](RELEASING.md)。

## Linux

构建目标为 Arch Linux x86_64，依赖、LGPL 音频构建与完整步骤见 [Linux 源码构建说明](LINUX.md#构建)。便携目录默认输出到 `releases/preview/` 下独立的 Arch Linux 版本目录，由 `RealtimeSpeech.sh` 启动。

默认复用本地模型，构建和未完成的便携目录位于 `build-temp/`。需要独立模型文件时，按 Linux 文档使用 `--standalone-models`；已有版本目录不会被覆盖，也不会自动生成压缩包。

## 相关文档

- [版本目录说明](VERSION_DIRECTORIES.md)：预览、归档、日常使用版本及缓存的存放约定。
- [发布与重建](RELEASING.md)：音频依赖、第三方许可、发布包和校验步骤。
- [Linux 使用与构建说明](LINUX.md)：系统依赖、构建和后台验证。
- [模型来源与许可](../MODEL_SOURCES.md)：模型目录、上游来源及许可。
- [v0.3.0 发布说明](release-v0.3.0.md)：该版本的改动与验证详情。
