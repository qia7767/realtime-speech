# 发布与重建

## 更新包与平台版本

v0.4.0 将 Windows preview.59 整理为正式版，Linux 当前已发布包仍为 v0.3.0。新发布的程序版本和附件名必须一致；发布前同步 package.json、package-lock.json、Cargo.toml、Cargo.lock 和 tauri.conf.json。

Windows 和 Linux 程序单独更新，模型继续链接 v0.1.0 的两个 v1 附件，不重复压缩或上传权重。发布说明中保留模型及构建材料的直接下载链接。

本地目录现统一为 `releases/preview`、`releases/archive` 和 `releases/user`，见 [本地版本目录](VERSION_DIRECTORIES.md)。已发布 v0.3.0 附件保留在 `releases/archive/v0.3.0`，不可重新生成替换。后续新版本在干净 staging 验证后，运行 `tools/build_update_release.py --app` 指向确认好的版本目录，`--version` 指定新版本号；Linux 构建机另加 `--linux`。输出位于 `releases/archive/v<版本>`；Windows 为 CPU / NVIDIA 两种 ZIP，Linux 为保留权限与相对链接的 TAR.GZ，均使用 `RealtimeSpeech/` 根目录。本地打包不代表已上传。

`node tools/render_readme_screenshots.mjs` 从实际前端页面和示例数据生成 README 图片，使用匹配的视口与内容尺寸，并检查画布边界。该命令仅启动隔离的无头 Edge，不控制当前桌面窗口。

以下保留首发构建材料与模型包的复现说明。

首个公开版本：`v0.1.0`，对应本地 UI 测试版 v37；面向 Windows x64。
发布者在本机完成了图形界面的无头测试、worker 控制测试、模型预加载、
四个翻译方向测试及合成音频的真实离线转写测试。

## 音频依赖

普通 PyPI PyAV wheel 可能附带 x264/x265。公开包采用单独构建的 PyAV 17.1.0，
配合 FFmpeg 8.1 LGPL shared 构建，避免把这些视频编码库包含进发布运行时。

构建所用的 FFmpeg 版本为 `n8.1.3-41-ga8029b6528-20261127`。
FFmpeg 源码版本：<https://github.com/FFmpeg/FFmpeg/tree/a8029b6528>。
第三方依赖及构建配方：<https://github.com/FFmpeg-Builds/FFmpeg-Builds>。
FFmpeg 下载文件的 SHA-256 为：

```text
f815bd988d18a84e91f220ef544a9741e7b8db805ec8baf2e881ddf5cd6457b6
```

Release 的 build-materials 附件保留了实际使用的 FFmpeg 开发包、PyAV 源码、
修复后的 wheel、源码与输入哈希，供复现和 LGPL 组件替换使用。

准备 Python 3.12、MSVC、FFmpeg shared 头文件和 import libraries；假设 FFmpeg
位于 `build/vendor/ffmpeg`，PyAV 17.1.0 源码位于 `build/vendor/av-17.1.0`：

```powershell
.venv\Scripts\python.exe -m pip install Cython wheel delvewheel
# 在 PyAV 源码目录执行，使用上述虚拟环境的 Python：
python setup.py build_ext --ffmpeg-dir=完整的FFmpeg目录 bdist_wheel
# 回到项目根目录，替换以下 wheel 路径为实际生成结果：
.venv\Scripts\python.exe -m delvewheel repair --add-path build/vendor/ffmpeg/bin --wheel-dir build/wheels build/vendor/av-17.1.0/dist/av-17.1.0-cp311-abi3-win_amd64.whl
.venv\Scripts\python.exe -m pip install --force-reinstall --no-deps build/wheels/av-17.1.0-cp311-abi3-win_amd64.whl
.venv\Scripts\python.exe tools/verify_audio_runtime.py
```

`verify_audio_runtime.py` 同时检查构建选项和实际 DLL，拒绝 GPL / nonfree 选项
或 x264/x265 文件。不能只根据 DLL 自报的许可字符串判断。

FFmpeg 以独立 DLL 形式加载。修改 LGPL 组件时，可以重新构建并用 delvewheel
生成新的 wheel，再重新打包 worker；不要求保留原 DLL 的哈希文件名。
`requirements-lock.txt` 记录本次构建依赖，PyAV 必须以这里的 LGPL wheel 覆盖。

## 构建和验证

```powershell
npm ci
.\build-portable.ps1
.venv\Scripts\python.exe tests/worker_controls.py
.venv\Scripts\python.exe tests/silence_guard.py
# 使用自行生成的测试音频，不录入用户声音：
# 将 $previewApp 设置为「最新预览说明」中对应的目录。
.venv\Scripts\python.exe tools/smoke_release.py --app $previewApp --audio test.wav
```

构建脚本禁用 UPX。Windows 便携程序仍需系统提供 WebView2 和适配的驱动。

## 打包

准备一份干净的 staging 目录，仅放程序、worker、模型，不放用户配置与录音。
准备 Cargo dependency metadata，再运行许可收集及打包工具：

```powershell
cargo metadata --manifest-path src-tauri/Cargo.toml --format-version 1 --locked --filter-platform x86_64-pc-windows-msvc > build/release-cargo-metadata.json
.venv\Scripts\python.exe tools/collect_release_licenses.py
# 首发构建示例；已有版本不能覆盖，请指定新的版本号。
.venv\Scripts\python.exe tools/build_release.py --app $previewApp --version $newVersion
```

打包结果位于 `releases/archive/v<版本>`。首发版本包含 CPU 轻量程序包、GPU 完整程序包及两个模型包；后续版本复用既有模型包。工具会进行 CRC 校验、计算 SHA-256，
并检查每个 ZIP 小于 GitHub Release 的 2 GiB 单附件限制。
程序包、通用模型和 turbo 模型分别压缩，内部使用同一个 `RealtimeSpeech/` 目录。
ZIP 中包含模型的完整字节，不依赖本机硬链接目标。

发布前检查：

- 所有需要的许可证、模型卡和来源说明已包含。
- 不包含 `app-config.json`、`exports`、缓存、token 或个人录音。
- 先在草稿 Release 上传附件和校验清单，检查附件大小与哈希，再公开 Release。
- 模型未变时，后续发行说明可继续链接首发模型包；用户只需更新程序。
