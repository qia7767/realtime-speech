# Third-party notices

The project's own source is MIT licensed. This does **not** replace the licenses
of bundled libraries, NVIDIA redistributables, or model weights.

The portable distribution retains component license texts in `licenses/` and
a version inventory in `licenses/inventory.json`. Unmodified upstream model
cards, attribution and model licenses are described in [MODEL_SOURCES.md](MODEL_SOURCES.md).

## Application and recognition engine

- Tauri and its Rust dependencies: generally MIT, Apache-2.0 and other licenses;
  see the per-crate license files and inventory.
- faster-whisper and CTranslate2: MIT.
- Whisper models: MIT, originally provided by OpenAI; conversion model cards
  identify their respective conversion publishers.
- SoundCard and PyAV source: BSD-3-Clause.
- OpenCC reimplementation and SentencePiece: Apache-2.0.
- Python, NumPy, ONNX Runtime and other Python dependencies retain their own
  license and third-party notices collected in `licenses/python`.
  The complete Python runtime distribution notice is also supplied as
  `PYTHON-RUNTIME-LICENSE.txt` beside the downloadable release archives.
- PyInstaller has an exception allowing distribution of the packaged program
  under its own license; its license text is retained in the notices.

## Audio runtime (LGPL)

The public Windows package uses a locally built PyAV 17.1.0 wheel linked to the
**LGPL shared** FFmpeg 8.1 build, without x264/x265, GPL or nonfree build flags.
It does not redistribute the video-codec libraries from the default PyPI wheel.

FFmpeg libraries remain separate DLL files. You may replace them with compatible
modified versions for your own use; see [docs/RELEASING.md](docs/RELEASING.md) for
rebuilding PyAV, packaging DLLs and rebuilding the worker. No restriction on
reverse engineering for debugging modifications to LGPL components is imposed
by this project's MIT license.

- FFmpeg source: <https://github.com/FFmpeg/FFmpeg>
- FFmpeg build recipes and upstream dependency sources:
  <https://github.com/FFmpeg-Builds/FFmpeg-Builds>
- FFmpeg LGPLv3 text and GNU GPLv3 text incorporated by it are in `licenses/`.
- Release build inputs, versions, hashes and source links accompany the release.

## NVIDIA runtime

The GPU-enabled application package contains unmodified redistributable CUDA cuBLAS
12.4.5.8 and cuDNN 9.1.1.17 runtime DLLs from NVIDIA's Python distributions.
They are **not MIT or open-source licensed**. Their original NVIDIA license
agreements are included in `licenses/python/nvidia-*`. GPU use requires a
compatible NVIDIA GPU and driver. NVIDIA is not an author or endorser of this
application. The CPU application archive does not include these DLLs; its
notices also document the optional GPU runtime for users upgrading an existing
GPU-enabled installation.

## Translation models

Helsinki-NLP / University of Helsinki Language Technology Research Group provides
the OPUS-MT / Tatoeba models. Converted weights used here are published by
Sams200 and playto-mt. CC-BY-4.0 and Apache-2.0 attribution, source links and
model-card notices are retained. See [MODEL_SOURCES.md](MODEL_SOURCES.md).
