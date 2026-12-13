# Realtime Speech 图标

2026-12-13 设计更新。图标以蓝色和青色的两段对话形状组成抽象的 S，呼应 Speech、语音转写和语言交流。保留透明背景，供浅色和深色界面使用；不包含文字，便于在标题栏、托盘和应用图标中缩小展示。

- `realtime-speech-logo.png`：原始透明 PNG，供 README 与后续图标生成使用。
- `../../src-tauri/icons/icon.png`：桌面 / 托盘使用的 PNG 图标。
- `../../src-tauri/icons/icon.ico`：包含多种尺寸的 Windows 图标。
- `../../web/assets/realtime-speech.png`：主窗口和小窗标题栏使用的 64px PNG。

图标由 **AI 助手的内置 image_gen 工具**设计生成。这里的“内置”指 AI 助手提供的工具，**不是 Realtime Speech 的功能、模型或运行依赖**，也不随便携包安装。程序只加载已经导出的 PNG、ICO 静态图标，显示图标无需联网或配置图像生成 API 密钥。

应用图标尺寸与 ICO 由项目安装的 Tauri CLI 在本地生成；下面的命令只转换图标格式和尺寸，不调用图像生成 API：

```powershell
node node_modules/@tauri-apps/cli/tauri.js icon docs/branding/realtime-speech-logo.png --output build-temp/branding/native-icons
```

从上述输出中取 `icon.ico` 和 `128x128@2x.png` 分别作为源码内的 ICO 与 PNG，`64x64.png` 用于前端。生成目录中的其他平台文件暂不接入本项目。修改主窗口或小窗的图标引用后，运行 `node tools/build-settings.mjs` 同步独立设置窗口与实时预览模板。

本次仅更新源码资源；已经发布的 v0.3.0 包和当前可运行目录保持原内容，新图标需要下次构建才能出现在程序中。

## 生成提示词

设计工具：AI 助手提供的内置 image_gen，`transparent_background=true`，未使用 API / CLI 回退。以下提示词仅记录设计过程，不由程序执行。

```text
Use case: logo-brand. Asset type: a production-ready icon mark for the portable desktop application Realtime Speech, used for local speech recognition, live transcription and translation. Primary request: redesign the current dated generic audio-equalizer icon as a fresh, distinctive and simple modern application emblem. Create exactly ONE symbol, not a sheet of options. Subject: two clean interlocking rounded speech ribbons forming a compact flowing abstract S, suggesting spoken sound turning into written text. The negative-space cut between the two speech forms should be bold, deliberate and unmistakable; a small speech tail is integrated into the outer silhouette. Style: precise vector-like geometry, flat shapes with restrained tonal depth, polished professional desktop-software identity, balanced optical proportions, no fussy decoration. Palette: rich cobalt/royal blue for the main shape with a restrained turquoise accent for the second speech form, readable on both white and dark app surfaces. Composition: square canvas, symbol centered and occupying about 80 percent of the canvas, generous clean transparent padding; strong silhouette and thick simple geometry so it remains legible at 16/24/32 pixels. Background: genuinely transparent alpha, no tile, no frame, no rounded-square backing, no cast shadow. Text: none. Avoid: lettering, wordmarks, flags, microphone or headphone clip art, old vertical equalizer bars, rainbow gradients, chrome/metal effects, cartoon mascots, 3D mockups, interface screenshots, comparison boards, watermarks. The attached game screenshot is unrelated to the logo and must not be used as a reference.
```
