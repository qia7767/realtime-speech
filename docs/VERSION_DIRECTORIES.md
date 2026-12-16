# 本地版本目录

本项目遵循 `E:\gadgets\项目开发与二次开发规范.md`。运行与下载以各目录的说明为准；本机产物、模型和用户数据不提交到 Git。

| 用途 | 目录 |
| --- | --- |
| Windows 正式发布包 v0.4.0 | `releases/archive/v0.4.0/` |
| Windows 日常使用版 v0.4.0 | `releases/user/v0.4.0-windows-x64/` |
| 发布基线 preview.59 | `releases/preview/v0.3.0-preview.59-windows-x64/`，历史预览清理后可在 trash 中查找 |
| Arch Linux 已发布包 v0.3.0 | `releases/archive/v0.3.0/` |
| 共用模型 v1 与初版构建材料 | `releases/archive/v0.1.0/` |

v0.4.0 基于 Windows preview.59 整理。旧 v0.3.0 归档及 Linux 包保持原样，两个平台本次没有同时更新。

```text
realtime-speech/
├── build-temp/
│   ├── scripts/              # 临时操作与分析脚本
│   ├── staging/              # 构建与验证暂存
│   ├── cargo/                # 后续 Rust 缓存，按平台隔离
│   └── pyinstaller/          # 后续 worker 构建缓存
├── models/                   # 只读复用的共享模型
└── releases/
    ├── preview/              # 唯一版本号的预览版及最新预览说明
    ├── archive/              # 准备上传或已上传的发布附件
    └── user/                 # 日常使用版本及当前使用说明
```

## 构建与验证

- Windows 运行对应目录内的 `realtime-speech.exe`，Linux 运行 `RealtimeSpeech.sh`。
- `build-portable.ps1` 默认生成带 UTC 标识的独立预览目录，可用 `-PreviewVersion` 指定唯一名称；已有目标不覆盖。
- `build-linux.sh` 默认生成独立 Arch Linux x86_64 预览目录，显式目标也不能覆盖已有版本。
- 先在 `build-temp/staging` 完成构建和检查，再交付到版本目录，记录时间、源码状态、测试结果和限制。编译通过不代表已人工验证桌面操作或音频。
- `tools/build_update_release.py` 使用新版本号生成程序更新包；已发布的文件和清单不得重新生成替换。模型未变时复用既有模型附件。
- 测试阶段默认不制作压缩包；正式打包和 GitHub 发布按用户指示执行。

## 数据继承与回退

新使用版独立复制上一使用版的 `app-config.json`、`window-state.json`、个人预设和 `exports`，校验后交付。旧版保留作回退，不覆盖正在运行的程序；自定义录音和导出目录仍使用用户选择的位置。

不同程序目录可能共享单实例机制与模型，切换前先退出另一版本。识别文本可能仅在内存中，关闭前由用户导出。

本机通过 `stage-test-models.py` 创建 NTFS 硬链接复用模型，共享模型视为只读。对外程序包与离线模型包包含完整文件内容，不依赖本机硬链接路径；程序包排除个人配置、录音、导出和缓存。

## 清理与历史缓存

新版本验证后，旧预览、备份和无用缓存统一移至 `E:\gadgets\trash`。移动前检查路径、运行状态和用户数据，保留清单与必要的 SHA-256；不直接删除，不覆盖 trash 中已有内容。

仍在使用的共享模型、构建依赖、许可证和正式归档保留。历史 `target-portable`、`.venv`、`node_modules` 等目录仍有构建依赖，不能仅因较旧就移动。

2026-12-13 的目录迁移清单位于 `build-temp/directory-migration-20261213/`，原发布附件的内容和校验值保持不变。
