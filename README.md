<p align="center">
  <img src="docs/branding/realtime-speech-logo.png" alt="Realtime Speech 项目图标" width="96" height="96">
</p>

<h1 align="center">Realtime Speech</h1>

<p align="center"><strong>使用本地模型的实时语音识别与翻译工具</strong></p>
<p align="center">Offline real-time speech recognition and translation, with portable desktop apps for Windows and Arch Linux.</p>

<p align="center">
  <a href="https://github.com/qia7767/realtime-speech/releases/latest"><img src="https://img.shields.io/github/v/release/qia7767/realtime-speech?label=release&amp;color=2563eb" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a" alt="源码许可证：MIT"></a>
  <a href="#支持的平台"><img src="https://img.shields.io/badge/platform-Windows%20%7C%20Arch%20Linux-475569" alt="支持 Windows 与 Arch Linux"></a>
</p>

Realtime Speech 将语音识别、实时翻译、录音和文本导出整合在一个便携桌面应用中。支持同时采集麦克风与系统声音，在主窗口或置顶小窗中查看滚动字幕，点击即可复制。

项目基于 Tauri 2、faster-whisper 和 CTranslate2，使用 Whisper 识别语音、OPUS-MT 翻译文本。模型保存在本地，识别与翻译无需连接服务器；程序包自带 Python 运行时，无需另行安装 Python。

## 目录

- [下载与安装](#下载与安装)
- [使用说明](#使用说明)
- [功能介绍](#功能介绍)
- [支持的平台](#支持的平台)
- [从源码构建](#从源码构建)
- [常见问题](#常见问题)
- [许可证与致谢](#许可证与致谢)

## 下载与安装

前往 [最新 Release](https://github.com/qia7767/realtime-speech/releases/latest) 下载。**首次使用需要「程序包 + 模型包」**；GitHub 自动生成的 Source code 附件仅包含源码，不能直接运行。

### 选择程序包

当前发布版本为 **v0.3.0**，按系统与计算设备选择一个程序包：

| 平台 / 版本 | 下载 | 适用情况 |
| --- | --- | --- |
| Windows x64 · CPU 轻量版 | [windows-x64-cpu.zip](https://github.com/qia7767/realtime-speech/releases/download/v0.3.0/RealtimeSpeech-v0.3.0-windows-x64-cpu.zip) | 使用 CPU，或电脑已有兼容的 NVIDIA 运行库 |
| Windows x64 · NVIDIA 运行库版 | [windows-x64.zip](https://github.com/qia7767/realtime-speech/releases/download/v0.3.0/RealtimeSpeech-v0.3.0-windows-x64.zip) | 随程序携带 NVIDIA 运行库，模型需另下；GPU 加速仍需兼容显卡与驱动 |
| Arch Linux x86_64 · CPU 测试版 | [arch-linux-x64.tar.gz](https://github.com/qia7767/realtime-speech/releases/download/v0.3.0/RealtimeSpeech-v0.3.0-arch-linux-x64.tar.gz) | 已包含 Python、GTK 与 WebKit 运行库；其他发行版尚未验证 |

### 准备本地模型

Windows 与 Linux 共用模型包。**v0.3.0 继续复用 v0.1.0 发布的 v1 模型包，已有模型无需重新下载。**

| 模型包 | 包含内容 | 是否需要 |
| --- | --- | --- |
| [通用模型 v1](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-models-core-v1.zip) | Whisper tiny、small，以及中英日翻译模型 | 首次使用必需 |
| [large-v3-turbo v1](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-model-large-v3-turbo-v1.zip) | large-v3-turbo 识别模型 | 粤语识别必需；其他语言可按需选用 |

### 解压与启动

1. 下载所选程序包、通用模型包，以及按需选用的 turbo 模型包。
2. **全部解压到同一位置**，合并其中的 `RealtimeSpeech` 文件夹，让 `models` 与程序位于同一目录。
3. Windows 双击 `realtime-speech.exe`；Linux 在该目录运行 `./RealtimeSpeech.sh`。

目录结构示意如下，启动文件随平台不同：

```text
RealtimeSpeech/
├── realtime-speech.exe                  # Windows 启动入口
├── RealtimeSpeech.sh                    # Linux 启动入口
├── worker/
├── models/
│   ├── faster-whisper-tiny/
│   ├── faster-whisper-small/
│   ├── faster-whisper-large-v3-turbo/    # 可选；粤语必需
│   └── opus-mt-*/
├── LICENSE
└── licenses/
```

Windows 需要 WebView2 Runtime；Linux 还需可用的桌面与音频服务。具体要求见 [支持的平台](#支持的平台)。发布包不包含开发者的配置、录音、窗口位置或识别记录。

每次发布提供 `SHA256SUMS.txt`，可与下载文件的校验值比对：

```powershell
# Windows 示例
Get-FileHash .\RealtimeSpeech-v0.3.0-windows-x64-cpu.zip -Algorithm SHA256
```

```sh
# Linux：在程序包与 SHA256SUMS.txt 所在目录执行
sha256sum --check --ignore-missing SHA256SUMS.txt
```

## 使用说明

### 识别与翻译

1. 在「音频来源」勾选麦克风或系统播放设备，最多同时选择 8 路；识别期间也可增减已列出的来源。
2. 选择「语音语言」，点击「开始识别」。可随时暂停、继续或停止；也可先加载模型，再开始采集。
3. 查看滚动预览，停顿后生成正式记录。点击一行可复制，选中文字后可用 `Ctrl+C` 或右键复制；开启自动复制后，会复制最新完成的原文。
4. 需要译文时打开翻译窗口，选择源语言与目标语言并开启翻译。识别小窗也可开启双语显示，届时会按当前翻译设置自动启用翻译。

关闭翻译窗口后，翻译仍会继续运行；需要停止时请使用翻译开关。主窗口顶部的齿轮打开设置，问号打开使用说明，图标按钮可悬停查看用途。

### 录音与导出

录音按钮可提前进入待机状态，**只有识别运行时才写入音频**。暂停后继续录音会写入同一 WAV 文件，每个音频来源分别保存；停止识别会完成当前录音，按钮仍可保持待机。保存目录可在设置中更改，也可一键打开。

打开「导出」窗口，勾选需要的记录并导出为 TXT 或 JSON；可选择包含当前预览及译文。关闭双语导出时只导出原文，清空记录前会要求确认。

**识别文本和运行日志仅保存在本次运行的内存中，不会自动保存文本。关闭程序或清空前，请先导出需要保留的内容。**

### 数据保存与迁移

| 位置 | 内容 |
| --- | --- |
| `models/` | 本地识别与翻译模型 |
| `app-config.json` | 程序设置与命名样式预设 |
| `window-state.json` | 各窗口的尺寸与位置 |
| `exports/` | 文本、译文和样式的默认导出目录，可在保存时另选位置 |
| `exports/recordings/` | 默认录音目录，可在设置中更改 |

迁移到其他同平台电脑时，复制整个 `RealtimeSpeech` 文件夹。自定义到其他位置的录音、导出文件和个人预设，也请一并保留。

更新前退出程序并备份用户数据，再合并新程序包中的文件。保留 `models`、`app-config.json`、`window-state.json`、`exports` 和个人预设。Windows 已有用户通常只需更新轻量程序包；使用 NVIDIA 加速时，同时保留原来的 `worker/_internal/nvidia`。模型变更会在发布说明中单独注明。

## 功能介绍

### 使用场景

- **游戏语音与听力辅助**：采集系统播放声音，在置顶小窗中查看日语等语音的转写，方便查词、跟读和摘录台词。
- **视频与课程笔记**：播放视频或课程时查看滚动字幕，选取需要的片段复制，或在结束后导出记录。
- **会议与口述记录**：选择麦克风或系统声音，将语音整理为带时间戳的记录，按需同时录音、翻译与导出。

![游戏语音转写示例：在游戏画面上方使用置顶小窗查看日语识别结果](docs/screenshots/game-transcription.png)

上图由用户提供：游戏画面中的中文字幕为游戏自身内容，右侧小窗展示 Realtime Speech 采集系统声音后生成的日语转写。

### 多路识别与实时翻译

| 功能 | 说明 |
| --- | --- |
| 多路音频 | 同时采集麦克风和系统播放声音，每路分别识别并标记来源 |
| 滚动预览 | 说话期间持续更新预览，停顿后生成带时间戳的正式记录 |
| 语音语言 | 中文简体、中文繁体、粤语、英语、日语与自动检测；粤语使用 large-v3-turbo |
| 本地翻译 | 中英、日英双向翻译，以及经英语中转的中日互译；粤语翻译复用中文模型，属于试验功能 |
| 复制与导出 | 整行点击复制、选词复制、自动复制最新原文，以及勾选记录导出 |
| 识别设置 | 模型、CPU / GPU、计算精度、识别精度、0.5–20 秒自定义预览间隔与上下文提示 |

上下文提示可填写人名、术语或场景词，上限 500 字，可保存最多 30 条提示词。各窗口的文字大小可独立调节。

![主界面：多路音频来源、语音语言与识别控制](docs/screenshots/main.png)

### 独立小窗与样式预设

识别、翻译和记录导出小窗采用紧凑图标工具栏，支持置顶、沉浸显示、隐藏时间与来源，以及 `Ctrl + 滚轮` 调整文字大小。识别小窗可直接控制开始、暂停、模型预加载、录音和自动复制。

在「设置 → 窗口显示」中，可通过实时预览分别调整窗口、原文、译文及控件的颜色、透明度、字体和尺寸，并拖动调整控件顺序。内置完全透明、深色和纸张样式；支持新建、复制、更新、重命名及导入导出预设，设置页也可在独立窗口中打开。

命名预设修改后，保存时可选择仅更新预设、更新并应用，或仅应用当前样式；未修改外观时「更新预设」保持禁用。复制样式的默认名称使用 `_copy` 后缀。

![窗口显示设置：小窗实时预览与样式预设](docs/screenshots/appearance.png)

### 记录导出、窗口记忆与托盘

导出窗口支持逐条选择记录、包含预览、双语显示与导出。下图使用三条双语示例记录：

![记录与导出：勾选需要的双语记录](docs/screenshots/history.png)

主窗口与各小窗可分别记忆尺寸和位置，在「设置 → 通用 → 窗口与托盘」中可关闭记忆或重置位置。更换显示器或缩放比例后，窗口会调整到可见区域。

关闭主窗口时默认退出，也可设置为隐藏到托盘继续运行。托盘提供主窗口、识别小窗、翻译、记录导出、设置、帮助和退出入口；重复启动会恢复已有实例。界面支持简体中文、繁体中文、英语和日语。

主界面、窗口样式和记录导出的三张界面截图使用示例设备与演示文字；游戏语音转写场景使用用户提供的截图。

## 支持的平台

| 平台 | 计算设备 | 运行要求与验证范围 |
| --- | --- | --- |
| Windows x64 | CPU / NVIDIA GPU | 需要 WebView2 Runtime、可用音频设备及相应麦克风权限；GPU 加速需要兼容的 NVIDIA 显卡和驱动 |
| Arch Linux x86_64 | 默认 CPU | 便携测试包包含 Python、GTK 与 WebKit 运行库；仍依赖系统 glibc、桌面会话、显卡驱动与音频服务，未附带 NVIDIA 运行库 |

Linux 音频使用 PulseAudio 协议，可连接 PulseAudio 或 PipeWire 的 `pipewire-pulse` 服务。托盘显示取决于桌面环境的 StatusNotifier 支持，Wayland 置顶行为受合成器限制。其他发行版和旧版 glibc 尚未验证，详见 [Linux 使用与构建说明](docs/LINUX.md)。

v0.3.0 已验证 Windows / Linux 本地转写、四个中英日直接翻译方向、模型预加载及退出清理。Linux 另验证了虚拟系统音频采集、暂停后写入同一录音、便携目录迁移和重复启动。界面检查覆盖主窗口、三种小窗及独立设置窗口，包含四种界面语言与原生标题切换；测试使用合成音频、演示文字和独立显示环境。

## 从源码构建

### Windows

需要 Node.js、Rust 与 MSVC 构建工具、Python 3.12，以及 WebView2 Runtime。在项目根目录执行：

```powershell
npm ci
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

将所需模型放到根目录 `models/`，至少准备 `faster-whisper-tiny/model.bin`。默认 PyAV wheel 可能附带 GPL 视频编码器，需按 [发布与重建](docs/RELEASING.md) 准备本项目使用的 LGPL 音频依赖，再通过运行库检查并构建。

```powershell
.venv\Scripts\python.exe tools/verify_audio_runtime.py
.\build-portable.ps1
```

构建先在 `build-temp/` 完成，再生成 `releases/preview/` 下带唯一版本号的 Windows 预览目录，位置见该目录的「最新预览说明」。默认使用 `stage-test-models.py` 创建 NTFS 硬链接复用模型，共享模型视为只读。需要独立模型文件时，可使用 `build-portable.ps1 -Standalone`；本地目录约定见 [版本目录说明](docs/VERSION_DIRECTORIES.md)，公开发布所需的许可收集、打包与验证步骤见 [发布与重建](docs/RELEASING.md)。

### Linux

构建目标为 Arch Linux x86_64，依赖、LGPL 音频构建与打包步骤见 [Linux 使用与构建说明](docs/LINUX.md)。便携目录默认输出到 `releases/preview/` 下独立的 Arch Linux 版本目录，由 `RealtimeSpeech.sh` 启动。

模型目录与来源见 [模型来源与许可](MODEL_SOURCES.md)，本次版本的改动与验证详情见 [v0.3.0 发布说明](docs/release-v0.3.0.md)。

### 本地构建与交付目录

| 目录 | 用途 |
| --- | --- |
| `build-temp/` | 按平台隔离的编译缓存、未完成的 staging 与临时脚本 |
| `releases/preview/<唯一版本>/` | 完成基本检查的预览版，附版本说明与构建来源 |
| `releases/archive/v<版本>/` | 准备上传或已上传的发布包、版本清单与校验值 |
| `releases/user/<版本-平台>/` | 日常使用的便携程序，保留各自配置与数据 |

这些是开发时在本机生成的目录，不随源码提交。通过 GitHub Release 下载的便携包仍使用前文的 `RealtimeSpeech/` 结构。迁移记录、版本流转及回退方法见 [版本目录说明](docs/VERSION_DIRECTORIES.md)。

## 常见问题

### 新电脑只下载 windows-x64.zip 就有全部功能吗？

还需要模型。`RealtimeSpeech-v0.3.0-windows-x64.zip` 包含程序、Python 运行时和 NVIDIA 运行库，不包含模型权重；如需包含当前全部模型及粤语能力，请同时下载「通用模型 v1」和「large-v3-turbo v1」，与程序包合并解压。三个包的下载链接见 [下载与安装](#下载与安装)。

Windows 需要可用的 [WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2)。使用 CPU 即可运行识别与翻译；GPU 加速另外需要兼容的 NVIDIA 显卡与驱动，驱动不随 ZIP 提供。程序和模型准备好后，识别与翻译可在本地离线运行，无需安装 Python。

### 更新程序时，是否需要重新下载模型？

不需要。当前两个平台继续使用 v1 模型包，保留已有 `models` 即可。程序包和模型包分开发行，是为了让后续更新无需重复下载大体积权重；如模型发生变化，会在发布说明中注明。

### 为什么开始识别时需要等待？

首次识别需要加载模型，可先点击「加载模型」，就绪后再开始采集。设置中可选择停止识别后保留主动加载的模型，减少再次启动的等待时间。较大的模型通常更慢，也需要更多内存或显存。

### 预览或翻译有延迟，之前的片段会被丢弃吗？

正式翻译片段会排队处理，不会因队列积压而主动丢弃；默认根据 CPU 和队列动态调整并发，最多 4 个进程。滚动预览仅保留最新内容。持续输入快于处理速度时，正式译文的等待时间和内存占用会增加。

预览间隔控制刷新请求的节奏，实际延迟还取决于模型、硬件和同时识别的音频来源数量。

### 为什么静音时偶尔出现文字，或同音词识别不准确？

Whisper 可能在静音、背景噪声或上下文不足时误识别。可检查所选来源，指定语音语言，补充场景提示词，或尝试更准确的模型。识别与翻译结果仍需结合原始音频核对；粤语翻译和中日中转翻译尤其如此。

## 许可证与致谢

本项目自有源码使用 [MIT License](LICENSE)。模型、FFmpeg、NVIDIA 运行库及其他第三方组件保留各自的许可，详见 [第三方组件说明](THIRD_PARTY_NOTICES.md) 和 [模型来源与许可](MODEL_SOURCES.md)。模型权重不提交到 Git，通过独立 Release 附件分发；FFmpeg / PyAV 的对应源码和构建材料见 [发布与重建](docs/RELEASING.md)。

感谢以下项目与模型提供者：

- [OpenAI Whisper](https://github.com/openai/whisper)：语音识别模型。
- [faster-whisper](https://github.com/SYSTRAN/faster-whisper) 与 [CTranslate2](https://github.com/OpenNMT/CTranslate2)：本地推理与模型运行。
- [OPUS-MT / Helsinki-NLP](https://github.com/Helsinki-NLP/Opus-MT)：翻译模型；各格式转换仓库及署名见 [模型来源](MODEL_SOURCES.md)。
- [Tauri](https://github.com/tauri-apps/tauri)：桌面应用框架。
- [PaperBridge](https://github.com/qia7767/PaperBridge)：小窗与设置界面的设计参考。

Realtime Speech 从此前的 [silk-converter](https://github.com/qia7767/silk-converter) 开发工作中独立出来，现使用独立代码仓库维护。
