# 本地版本目录

本项目按 `E:\gadgets\项目开发与二次开发规范.md` 管理本地构建与交付目录。2026-12-13 完成以下迁移，原有程序、发布附件、配置和录音保持原内容，没有重新打包或发布。

| 用途 | 当前目录 | 原目录 |
| --- | --- | --- |
| 最近保留的 Windows 预览版 | `releases/preview/v0.2.0-preview.49-windows-x64/` | `dist/portable-v49/` |
| 最新正式发布包 | `releases/archive/v0.3.0/` | `dist/releases/v0.3.0/` |
| 日常使用版（Windows） | `releases/user/v0.3.0-windows-x64/` | `dist/portable-release-v0.3.0/` |
| 仍在复用的模型与构建材料归档 | `releases/archive/v0.1.0/` | `dist/releases/v0.1.0/` |

```text
realtime-speech/
├── build-temp/
│   ├── scripts/              # 临时操作与分析脚本
│   ├── staging/              # 尚未交付的构建暂存
│   ├── cargo/                # 后续构建的 Rust 缓存，按平台隔离
│   └── pyinstaller/          # 后续构建的 worker 缓存，按平台隔离
├── models/                   # 保留并只读复用的共享模型
└── releases/
    ├── preview/
    │   ├── 最新预览说明.md
    │   └── v0.2.0-preview.49-windows-x64/
    ├── archive/
    │   ├── v0.1.0/           # 共用模型 v1 与 FFmpeg/PyAV 构建材料
    │   └── v0.3.0/           # Windows CPU / NVIDIA 与 Linux 发布包
    └── user/
        ├── 当前使用说明.md
        └── v0.3.0-windows-x64/
```

## 预览版与使用版

最近保留的预览版沿用 UI 测试编号 v49，其可执行文件内嵌版本为 **0.2.0**，因此命名为 `v0.2.0-preview.49-windows-x64`。它早于正式版 v0.3.0，不表示代码比正式版更新。

Windows 运行对应目录内的 `realtime-speech.exe`。v49 中原有的 `app-config.json`、`window-state.json`、`presets` 和 `exports` 全部随预览版原样保留；日常使用版保持原来的干净状态，没有自动继承或覆盖这些用户数据。

如需继承 v49 设置，先退出所有实例，备份使用版的现有设置，再按需**复制**预览版的配置、预设及导出文件到使用版，保留原预览目录作为回退。自定义到其他位置的录音和导出仍使用其原位置。两个版本都依赖系统 WebView2；目录不同不意味着单实例机制完全隔离，切换前应退出另一版本。

两个可运行目录继续以硬链接复用根目录 `models`，不要原地修改共享权重。迁移到其他电脑时，完整复制便携目录；ZIP 中的模型包包含完整文件内容，不依赖本机路径。

## 后续构建与归档

- `build-portable.ps1` 默认生成带 UTC 时间标识的独立 Windows 预览版本；可用 `-PreviewVersion` 指定唯一名称，必须以 `-windows-x64` 结尾。已有目标或暂存目录会拒绝覆盖。
- `build-linux.sh` 默认生成独立 Arch Linux x86_64 预览目录；使用 `--destination` 时也不能覆盖已有版本。
- 构建先在 `build-temp` 完成，再放入 `releases/preview`；附 `build-info.json` 和版本说明，记录源码状态。仅编译或文件检查通过不代表图形界面、音频识别与翻译已经验证。
- 更新包工具输出到 `releases/archive/v<版本>/`。已有完成版清单的目录禁止重建替换，请使用新版本。准备好的本地包仍需单独按用户指示上传。
- `stage-test-models.py` 支持新的预览、使用及 staging 目录，同时保留旧 `dist/portable*` 输入兼容；`share-test-models.py` 检查两类可运行版本，避免改动归档包。
- `build-temp` 与 `releases` 都属于本机产物，不提交到 Git。

## 历史缓存与清理

本次只迁移版本目录，没有强行移动现有 `.venv`、`node_modules`、`target-portable`、`build` 和 `dist/whisper-worker`。其中 `build/release-vendor` 与许可收集脚本仍有明确依赖，`target-portable` 保留旧的已验证增量缓存；移动它们可能使旧脚本失效或触发全量重建。

后续默认构建的 Rust / PyInstaller 中间文件改用 `build-temp`。用户显式设置 `CARGO_TARGET_DIR` 时尊重该进程设置。其他历史位置在确认不再使用后，再按清理规则移动到 `E:\gadgets\trash`，不直接删除。

目录迁移清单和文件校验结果位于 `build-temp/directory-migration-20261213/`。如需回退，退出程序，按清单将整个目录移回原位置；遇到已有文件不要覆盖。正式发布 ZIP、TAR.GZ 和原有校验清单本次未修改。
