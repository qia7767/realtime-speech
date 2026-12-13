param([switch]$Standalone, [string]$PreviewVersion = '')
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$buildStarted = [DateTimeOffset]::UtcNow.ToString('o')
$baseVersion = (Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json).version
if (-not $PreviewVersion) { $PreviewVersion = "v$baseVersion-preview.$([DateTime]::UtcNow.ToString('yyyyMMddHHmmssfffffff'))-windows-x64" }
if ($PreviewVersion -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*-windows-x64$') { throw '预览版本名必须包含版本号并以 -windows-x64 结尾，不能包含路径分隔符' }
$previewRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'releases\preview'))
$final = [IO.Path]::GetFullPath((Join-Path $previewRoot $PreviewVersion))
$dest = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "build-temp\staging\$PreviewVersion"))
if (-not $final.StartsWith($previewRoot + '\', [StringComparison]::OrdinalIgnoreCase)) { throw '预览路径无效' }
if ((Test-Path -LiteralPath $final) -or (Test-Path -LiteralPath $dest)) { throw '已有版本或暂存目录将保留，请使用新的预览版本号' }
if (-not $env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR = Join-Path $PSScriptRoot 'build-temp\cargo\windows-x64' }
$env:PYINSTALLER_CONFIG_DIR = Join-Path $PSScriptRoot 'build-temp\pyinstaller\windows-x64\cache'
$workerDist = Join-Path $PSScriptRoot 'build-temp\pyinstaller\windows-x64\dist'
$workerWork = Join-Path $PSScriptRoot 'build-temp\pyinstaller\windows-x64\work'
$workerSpec = Join-Path $PSScriptRoot 'build-temp\pyinstaller\windows-x64\spec'
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (!(Test-Path $python)) { throw '请先创建 .venv 并安装 requirements.txt' }
if (!(Test-Path 'models\faster-whisper-tiny\model.bin')) { throw '请将 faster-whisper-tiny 模型放入 models 目录' }
& $python tools/verify_audio_runtime.py
if ($LASTEXITCODE -ne 0) { throw '请先按发布文档准备 LGPL 音频运行库' }
& $python -m PyInstaller --noconfirm --noupx --onedir --distpath $workerDist --workpath $workerWork --specpath $workerSpec --name whisper-worker --icon (Join-Path $PSScriptRoot 'src-tauri\icons\icon.ico') --collect-all faster_whisper --collect-all ctranslate2 --collect-all av --collect-all onnxruntime --collect-all tokenizers --collect-all soundcard --collect-all opencc --collect-all sentencepiece whisper_worker.py
if ($LASTEXITCODE -ne 0) { throw '识别组件打包失败' }
npm run build
if ($LASTEXITCODE -ne 0) { throw '桌面程序编译失败' }
$exe = if ($env:CARGO_TARGET_DIR) { Join-Path $env:CARGO_TARGET_DIR 'release\realtime-speech.exe' } else { 'src-tauri\target\release\realtime-speech.exe' }
New-Item -ItemType Directory -Force $dest, "$dest\worker", "$dest\models" | Out-Null
Copy-Item $exe "$dest\realtime-speech.exe" -Force
Copy-Item (Join-Path $workerDist 'whisper-worker\*') "$dest\worker" -Recurse -Force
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
foreach ($name in @('LICENSE', 'README.md', 'MODEL_SOURCES.md', 'THIRD_PARTY_NOTICES.md')) { Copy-Item -LiteralPath $name -Destination (Join-Path $dest $name) }
Copy-Item -LiteralPath 'licenses' -Destination (Join-Path $dest 'licenses') -Recurse
Copy-Item -LiteralPath 'docs' -Destination (Join-Path $dest 'docs') -Recurse
foreach ($required in @('realtime-speech.exe', 'worker\whisper-worker.exe', 'models\faster-whisper-tiny\model.bin')) {
    if (-not (Test-Path -LiteralPath (Join-Path $dest $required) -PathType Leaf)) { throw "便携目录不完整：$required" }
}
$sourceCommit = (& git rev-parse HEAD) -join ''
if ($LASTEXITCODE -ne 0) { throw '无法记录源码提交号' }
$sourceDirty = [bool](@(& git status --porcelain).Count)
@{ preview_version = $PreviewVersion; application_version = $baseVersion; platform = 'windows-x64'; build_started_utc = $buildStarted; build_completed_utc = [DateTimeOffset]::UtcNow.ToString('o'); source_commit = $sourceCommit; source_dirty = $sourceDirty; verification = '编译和文件完整性检查通过；图形界面与音频识别尚未验证'; executable_sha256 = (Get-FileHash -LiteralPath (Join-Path $dest 'realtime-speech.exe')).Hash } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $dest 'build-info.json') -Encoding utf8
@("# $PreviewVersion", '', '构建及文件完整性检查通过；图形界面和真实音频识别仍需检查。', '启动：realtime-speech.exe。模型默认复用项目 models，配置和录音保存在本版本目录。', '构建来源、时间与 SHA256 见 build-info.json。') | Set-Content -LiteralPath (Join-Path $dest '版本说明.md') -Encoding utf8
New-Item -ItemType Directory -Path $previewRoot -Force | Out-Null
if (Test-Path -LiteralPath $final) { throw '构建期间出现同名版本，保留暂存目录并停止，避免合并或覆盖' }
Move-Item -LiteralPath $dest -Destination $final
@('# 最新预览说明', '', "版本：$PreviewVersion", "生成时间（UTC）：$buildStarted", "目录：$PreviewVersion/", '启动：目录内 realtime-speech.exe。', '主要变化：按上述 Git 提交和工作区状态构建，具体变化需在交付前补充；详见版本内 build-info.json。', '已验证：编译、入口及模型文件完整性。', '待检查：图形界面、音频输入、识别、翻译与录音；不代表完整功能验证通过。') | Set-Content -LiteralPath (Join-Path $previewRoot '最新预览说明.md') -Encoding utf8
Write-Host "完成：$final"
