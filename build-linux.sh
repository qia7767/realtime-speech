#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
python="${SPEECH_PYTHON:-.venv/bin/python}"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/build-temp/cargo/arch-linux-x64}"
export PYINSTALLER_CONFIG_DIR="$PWD/build-temp/pyinstaller/arch-linux-x64/cache"
export SPEECH_BUILD_STARTED_UTC="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
"$python" tools/verify_audio_runtime.py
"$python" -m PyInstaller --noconfirm --noupx --onedir --name whisper-worker \
  --distpath build-temp/pyinstaller/arch-linux-x64/dist \
  --workpath build-temp/pyinstaller/arch-linux-x64/work \
  --specpath build-temp/pyinstaller/arch-linux-x64/spec \
  --collect-all faster_whisper --collect-all ctranslate2 --collect-all av \
  --collect-all onnxruntime --collect-all tokenizers --collect-all soundcard \
  --collect-all opencc --collect-all sentencepiece \
  --add-binary '/usr/lib/libpulse.so.0:.' whisper_worker.py
cargo build --release --manifest-path src-tauri/Cargo.toml
"$python" tools/stage_linux.py "$@"
