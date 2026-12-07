# Realtime Speech

本地实时语音识别与翻译。基于 Tauri 2、faster-whisper 和 CTranslate2，提供 Windows x64 便携版和 Arch Linux x86_64 便携测试版。

Offline real-time speech recognition and translation with local models. Windows x64 portable release and Arch Linux x86_64 portable preview.

![主界面](docs/screenshots/main.png)

## 下载与解压

前往 [Releases](https://github.com/qia7767/realtime-speech/releases/latest)。首次使用选择对应平台的程序包，再下载通用模型和所需的 turbo 模型，**全部解压到同一位置**，合并其中的 `RealtimeSpeech` 文件夹：

| 附件 | 内容 | 是否需要 |
| --- | --- | --- |
| `RealtimeSpeech-v0.3.0-windows-x64-cpu.zip` | 轻量程序与运行时，不附带 NVIDIA 显卡库 | 程序包二选一，CPU 用户推荐 |
| `RealtimeSpeech-v0.3.0-windows-x64.zip` | 程序、运行时及 NVIDIA 显卡库 | 需要自带 GPU 依赖时选它 |
| `RealtimeSpeech-v0.3.0-arch-linux-x64.tar.gz` | Arch Linux x86_64 CPU 便携测试版，包含 GTK / WebKit / Python 运行库 | Linux 用户选择 |
| [RealtimeSpeech-models-core-v1.zip](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-models-core-v1.zip) | tiny、small，以及中英日翻译模型 | 必需 |
| [RealtimeSpeech-model-large-v3-turbo-v1.zip](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-model-large-v3-turbo-v1.zip) | large-v3-turbo 识别模型 | 粤语必需；其他语言按需 |

下载一个平台的程序包和两个模型包，可获得包含全部模型的便携版。**v0.3.0 继续使用 v0.1.0 的 v1 模型包**，已有模型无需重新下载。Windows 程序为独立 ZIP；Linux 程序为 TAR.GZ，解压后都使用 `RealtimeSpeech` 文件夹。

```text
RealtimeSpeech/
├── realtime-speech.exe
├── worker/
├── models/
│   ├── faster-whisper-tiny/
│   ├── faster-whisper-small/
│   ├── faster-whisper-large-v3-turbo/
│   └── opus-mt-*/
├── LICENSE
└── licenses/
```

Windows 运行 `realtime-speech.exe`；Linux 运行 `./RealtimeSpeech.sh`。无需安装 Python，识别和翻译不连接服务器。Windows 需要 WebView2 Runtime、可用音频设备及相应麦克风权限；GPU 加速需要兼容的 NVIDIA 显卡与驱动。GPU 完整版的 NVIDIA 运行库按其自身许可提供；轻量版可直接使用 CPU，也可使用电脑上自行安装的兼容运行库。

Linux 首次使用也需将模型 ZIP 解压到同一位置，合并 `RealtimeSpeech/models`。当前 Linux 版本在 Arch x86_64 上验证，其他发行版及旧版 glibc 尚未验证，详见 [Linux 说明](docs/LINUX.md)。

Release 提供 `SHA256SUMS.txt`，可用 `Get-FileHash 文件名 -Algorithm SHA256` 校验下载内容。GitHub 自动生成的 Source code 压缩包仅含源码，不能直接作为便携程序运行。

## 更新与迁移

Windows 后续更新通常只需下载新的**轻量程序包**，覆盖应用程序及 `worker`；保留已有 `models`、`app-config.json`、`window-state.json`、`exports`，以及 GPU 完整版留下的 `worker/_internal/nvidia`。模型变更时会在发布说明中单独标明。

Linux 更新时覆盖新程序包中的文件，保留 `models`、`app-config.json`、`window-state.json` 和 `exports`。

迁移到其他同平台电脑时复制整个 `RealtimeSpeech` 文件夹。更新时也请保留自行保存的样式预设。发布包不包含开发者的配置、录音、窗口位置或识别记录。

## 使用

- 勾选一个或多个麦克风、系统播放设备，最多 8 路；运行中可增减已列出的来源。
- 选择语音语言，点击开始识别；可暂停、继续和停止，也可提前加载模型。
- 灰色文字为滚动预览，停顿后形成正式记录。模型可能误识别或在静音时产生幻觉，请结合音频核对。
- 点击一行可复制，选词后可 Ctrl+C 或右键复制；可自动复制最新完成的原文。
- 翻译支持中英、日英双向及中日互译；中日翻译经英语中转。粤语识别使用 large-v3-turbo，粤语翻译复用中文模型，属于试验功能。
- 翻译正式片段排队处理，默认根据 CPU 和队列自动调整并发，最多 4 个进程；预览仅保留最新内容，积压时会产生延迟。
- 识别小窗可置顶、切换双语；翻译窗口关闭后翻译继续运行，需要停止时请使用翻译开关。
- 主窗口顶部的齿轮打开设置，问号打开使用说明。图标按钮可悬停查看名称。

## 录音与导出

开启录音按钮后，仅在识别运行时写入音频；暂停后继续写入同一 WAV。每个来源分别保存。停止识别会完成录音，按钮仍可保持待机。默认保存到 `exports/recordings`，也可在设置中更改。

识别文本和运行日志只保存在本次运行的内存中，**不会自动保存文本**。关闭程序或清空前，请使用导出窗口选取记录，导出 TXT 或 JSON。可选择包含预览及译文；关闭双语导出时只包含原文。清空操作需确认。

![记录与导出：三条双语示例记录，可勾选导出](docs/screenshots/history.png)

截图使用示例文本与示例设备，不包含个人录音或识别记录。

## 小窗与样式

识别、翻译和记录导出小窗使用紧凑图标工具栏，支持置顶、沉浸显示、隐藏时间与来源、Ctrl + 滚轮调整文字大小。识别小窗可控制开始、暂停、模型预加载、录音和自动复制；开启双语显示时会按当前翻译设置自动启用翻译。

“设置 → 窗口显示”提供实时预览，可分别调整窗口、原文、译文与各控件的颜色、透明度、字体和尺寸，拖动调整控件顺序。内置完全透明、深色和纸张样式，也可创建、复制、重命名及导入导出预设。设置可以在独立窗口中打开。

![窗口样式设置与实时预览](docs/screenshots/appearance.png)

## 设置与托盘

界面支持简体中文、繁体中文、英语和日语。可设置识别语言、模型、CPU / GPU、计算精度、识别精度、自定义预览间隔（0.5–20 秒）、上下文提示和各窗口文字大小。上下文提示上限 500 字，可保存最多 30 条。

配置保存在程序旁的 `app-config.json`。窗口尺寸与位置保存在同目录的 `window-state.json`，各窗口独立记忆；可在“设置 → 通用 → 窗口与托盘”分别关闭记忆，或重置主窗口、小窗及全部窗口。换显示器或缩放比例后会调整到可见区域。关闭主窗口时默认退出，可在设置中选择隐藏到托盘继续运行。托盘提供主窗口、识别小窗、翻译、记录与导出、设置、帮助和退出入口。重复启动会恢复已有实例。

录音设置中的文件夹按钮可直接打开当前保存目录，识别与录音期间也可使用。样式的更新、复制和重命名会保存到预设库；点击“保存设置”应用到小窗；选中命名预设并修改外观后，保存时可选择“仅更新预设”“更新预设并应用”或“仅应用当前样式”，右上角 × 或 Esc 可返回编辑。若已先点击“更新预设”，保存时不再重复提示。未修改外观或恢复到预设原值时，“更新预设”保持禁用；更新成功后会再次禁用。复制名称默认使用 `_copy` 后缀。

## 开发

以下为 Windows 构建说明，需要 Node.js、Rust / MSVC、Python 3.12 和 WebView2。安装前端依赖、Python 依赖并准备模型：

```powershell
npm ci
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

**公开发布前需使用 LGPL 音频依赖构建**，参见 [发布与重建](docs/RELEASING.md)。`build-portable.ps1` 会检查音频运行库，然后构建 worker 与桌面程序。

```powershell
.venv\Scripts\python.exe tools/verify_audio_runtime.py
.\build-portable.ps1
```

`models` 为模型原始目录。测试版使用 `stage-test-models.py` 创建 NTFS 硬链接，不重复占用模型空间；共享模型视为只读。ZIP 发布包写入完整文件内容，解压后可独立迁移。

Linux 便携版的启动方式、构建方法及已验证范围见 [Linux 说明](docs/LINUX.md)。当前在 Arch Linux x86_64 上验证，尚未验证其他发行版；使用 `RealtimeSpeech.sh` 启动。

## 验证范围

v0.3.0 已验证 Windows / Linux 的本地转写、四个中英日翻译方向、模型预加载与退出清理。Linux 另验证了虚拟系统音频采集、暂停后写入同一录音、便携目录迁移和重复启动。界面检查覆盖主窗口、三种小窗及独立设置窗口，包含四种界面语言及原生标题切换。测试使用合成音频、演示文字和独立显示环境。

## 致谢与许可

本项目自有源码使用 [MIT License](LICENSE)。模型、FFmpeg、NVIDIA 运行库和其他第三方组件保留各自的许可，详见 [第三方说明](THIRD_PARTY_NOTICES.md) 和 [模型来源](MODEL_SOURCES.md)。模型权重未提交到 Git，只通过 Release 分发。

感谢 [OpenAI Whisper](https://github.com/openai/whisper)、[faster-whisper](https://github.com/SYSTRAN/faster-whisper)、[CTranslate2](https://github.com/OpenNMT/CTranslate2)、[OPUS-MT / Helsinki-NLP](https://github.com/Helsinki-NLP/Opus-MT)、[Tauri](https://github.com/tauri-apps/tauri) 及各个模型转换仓库。

Realtime Speech 从此前的 [silk-converter](https://github.com/qia7767/silk-converter) 开发工作中独立出来；两个项目用途和代码仓库独立。
