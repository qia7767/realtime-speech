param([switch]$Standalone)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (!(Test-Path $python)) { throw '请先创建 .venv 并安装 requirements.txt' }
if (!(Test-Path 'models\faster-whisper-tiny\model.bin')) { throw '请将 faster-whisper-tiny 模型放入 models 目录' }
& $python tools/verify_audio_runtime.py
if ($LASTEXITCODE -ne 0) { throw '请先按发布文档准备 LGPL 音频运行库' }
& $python -m PyInstaller --noconfirm --noupx --onedir --name whisper-worker --collect-all faster_whisper --collect-all ctranslate2 --collect-all av --collect-all onnxruntime --collect-all tokenizers --collect-all soundcard --collect-all opencc --collect-all sentencepiece whisper_worker.py
if ($LASTEXITCODE -ne 0) { throw '识别组件打包失败' }
npm run build
if ($LASTEXITCODE -ne 0) { throw '桌面程序编译失败' }
$exe = if ($env:CARGO_TARGET_DIR) { Join-Path $env:CARGO_TARGET_DIR 'release\realtime-speech.exe' } else { 'src-tauri\target\release\realtime-speech.exe' }
$dest = 'dist\portable'
New-Item -ItemType Directory -Force $dest, "$dest\worker", "$dest\models" | Out-Null
Copy-Item $exe "$dest\realtime-speech.exe" -Force
Copy-Item 'dist\whisper-worker\*' "$dest\worker" -Recurse -Force
foreach ($library in @('cublas', 'cudnn')) {
  $source = Join-Path $PSScriptRoot ".venv\Lib\site-packages\nvidia\$library\bin"
  if (Test-Path $source) {
    $target = Join-Path $dest "worker\_internal\nvidia\$library\bin"
    New-Item -ItemType Directory -Force $target | Out-Null
    Copy-Item (Join-Path $source '*.dll') $target -Force
  }
}
$stageArgs = @('stage-test-models.py', $dest)
if ($Standalone) { $stageArgs += '--standalone' }
& $python @stageArgs
if ($LASTEXITCODE -ne 0) { throw '模型准备失败' }
Write-Host "完成：$((Resolve-Path $dest).Path)"
