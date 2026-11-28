#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
python="${SPEECH_PYTHON:-.venv/bin/python}"
"$python" tools/verify_audio_runtime.py
"$python" -m PyInstaller --noconfirm --noupx --onedir --name whisper-worker \
  --collect-all faster_whisper --collect-all ctranslate2 --collect-all av \
  --collect-all onnxruntime --collect-all tokenizers --collect-all soundcard \
  --collect-all opencc --collect-all sentencepiece \
  --add-binary '/usr/lib/libpulse.so.0:.' whisper_worker.py
cargo build --release --manifest-path src-tauri/Cargo.toml
"$python" tools/stage_linux.py "$@"
