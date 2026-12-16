# Realtime Speech v0.4.0

Windows 正式版，整合 preview.59 的模型管理、上下文预设、预览显示和设置窗口修复。

## 下载与更新

| 程序包 | 用途 |
| --- | --- |
| `RealtimeSpeech-v0.4.0-windows-x64-cpu.zip` | CPU 轻量版；更新时可保留已有 NVIDIA 运行库 |
| `RealtimeSpeech-v0.4.0-windows-x64.zip` | 附带 NVIDIA 运行库的完整版，仍需兼容的显卡与驱动 |

两个程序包均不重复附带模型。首次使用可在「设置 → 模型列表」勾选模型并安装；也可将下列离线模型包解压到程序目录，合并 `RealtimeSpeech` 文件夹。

- [通用模型 v1](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-models-core-v1.zip)：tiny、small 和中英日翻译模型。
- [large-v3-turbo v1](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-model-large-v3-turbo-v1.zip)：较高精度识别，支持粤语。

**已有模型无需重下。** 更新前退出程序并备份，合并新程序包，保留 `models`、`app-config.json`、`window-state.json`、`exports` 和个人预设。使用轻量包更新 GPU 版本时，同时保留 `worker/_internal/nvidia`。

本次只更新 Windows。Linux 用户继续使用 [Arch Linux v0.3.0](https://github.com/qia7767/realtime-speech/releases/download/v0.3.0/RealtimeSpeech-v0.3.0-arch-linux-x64.tar.gz)。GitHub 的 Source code 附件只包含源码。

## 主要变化

- 新增模型管理列表：6 种 Whisper 识别模型、4 个 OPUS-MT 翻译方向，支持搜索、批量安装及移入回收目录。
- 支持 Hugging Face / HF Mirror 下载源、1–8 下载线程、进度显示、暂停、续传、取消及文件校验；实际下载并发受服务器能力影响。
- 上下文提示改为命名预设，支持新建、复制、更新和删除；每条内容最多 500 字，最多 30 组。修复原生通信字段排序导致的删除／保存冲突误报，保留真实并发保护和保存失败回滚。
- 为滚动预览文字提供独立的颜色、不透明度、字体和字号设置，和正式文本分别管理。
- 识别队列优先保留正式片段，预览任务按音源保留最新项，减少旧预览积压。
- 音频来源区域支持拖动调整高度；设置字段采用合理宽度，缩小窗口时保留文本区域。
- 修复独立设置窗口预览空白、控件重复重建和闪烁；补齐四种界面语言，模型加载使用旋转状态提示。
- 主界面与独立设置窗口的最小化、最大化和关闭按钮统一为设置页面样式。

## 验证与运行要求

发布前检查包括原生测试、下载器的本地 HTTP 校验／暂停／续传测试、预设同步与回滚、四种语言、三种小窗和独立设置窗口的无头交互，以及冻结 worker 的预加载／退出、四个翻译方向和合成音频离线转写。实际桌面交互继续由用户检查，不主动采集用户音频。

Windows x64 需要系统 WebView2。GPU 加速需要兼容的 NVIDIA 显卡与驱动；附带运行库不代表每台电脑都可使用 GPU。中文与日语互译经英语中转，粤语翻译属于试验功能。

附件附 SHA-256 清单和构建来源记录，不包含开发者配置、录音或识别记录。自有源码采用 MIT，第三方组件和模型保留各自许可。音频运行库未变，继续复用 [v0.1.0 构建材料](https://github.com/qia7767/realtime-speech/releases/download/v0.1.0/RealtimeSpeech-build-materials-v0.1.0.zip)。

## English

Windows v0.4.0 adds model downloads and batch management, named context presets, independent preview text styles, and more responsive settings synchronization. It fixes false preset conflicts and blank detached previews. Keep existing models and user data when updating. The unchanged v1 model packages remain available above; Arch Linux remains at v0.3.0.
