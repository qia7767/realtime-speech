#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
ROOT="$PWD"
VENDOR="$ROOT/build/linux-audio"
PYTHON="$ROOT/.venv/bin/python"
mkdir -p "$VENDOR/ffmpeg-src" "$VENDOR/wheels"
cd "$VENDOR"
printf '%s  %s\n' ee2536d2c8937ff8e40460e3b9d28cf6d7441b885fb35dd00340af0e79aec986 ffmpeg-a8029b6528.tar.gz 7f1e71ff621b66253333926f948e00faae11d855b2442133c65128bca64cdeb3 av-17.1.0.tar.gz | sha256sum -c -
tar -xf ffmpeg-a8029b6528.tar.gz -C ffmpeg-src --strip-components=1
cd ffmpeg-src
./configure --prefix="$VENDOR/ffmpeg" --disable-static --enable-shared --enable-pic \
  --disable-doc --disable-programs --disable-network --disable-autodetect \
  --disable-x86asm --disable-gpl --disable-nonfree --disable-everything \
  --enable-avcodec --enable-avformat --enable-avutil --enable-avdevice \
  --enable-avfilter --enable-swresample --enable-swscale --enable-protocol=file \
  --enable-demuxer=wav,mp3,aac,flac,ogg,mov,matroska,ac3,eac3,aiff,pcm_s16le,pcm_f32le \
  --enable-decoder=aac,aac_fixed,aac_latm,ac3,eac3,alac,flac,mp1,mp1float,mp2,mp2float,mp3,mp3float,opus,vorbis,pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_s32be,pcm_f32le,pcm_f32be,pcm_u8,pcm_alaw,pcm_mulaw \
  --enable-parser=aac,aac_latm,ac3,flac,mpegaudio,opus,vorbis \
  --enable-filter=abuffer,abuffersink,aformat,anull,aresample
make -j"${SPEECH_BUILD_JOBS:-4}"
make install
cd "$ROOT"
export PKG_CONFIG_PATH="$VENDOR/ffmpeg/lib/pkgconfig"
export LD_LIBRARY_PATH="$VENDOR/ffmpeg/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
"$PYTHON" -m pip wheel --no-build-isolation --no-deps "$VENDOR/av-17.1.0.tar.gz" -w "$VENDOR/wheels"
"$PYTHON" -m pip install --no-deps --force-reinstall "$VENDOR"/wheels/av-17.1.0-*.whl
"$PYTHON" tools/repair_linux_audio.py
"$PYTHON" tools/verify_audio_runtime.py
