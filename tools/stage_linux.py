"""Build an unpacked Linux portable folder; development models use hard links."""
import argparse
import json
import importlib.metadata
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
BASE_LIBS = re.compile(r'^(ld-linux|lib(c|m|pthread|dl|rt|resolv|util|anl)\.so)')
MODELS = ('faster-whisper-tiny', 'faster-whisper-small', 'faster-whisper-large-v3-turbo', 'opus-mt-en-zh', 'opus-mt-zh-en', 'opus-mt-ja-en', 'opus-mt-en-ja')


def linked_libraries(path):
    result = subprocess.run(['ldd', str(path)], capture_output=True, text=True, env=dict(os.environ, LC_ALL='C'))
    if 'not found' in result.stdout:
        raise RuntimeError(f'Unresolved native dependencies for {path}: {result.stdout}')
    return [Path(x) for x in re.findall(r'(?:=>\s+|^\s*)(/\S+)\s+\(', result.stdout, re.M)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--destination', type=Path, default=ROOT / 'dist/portable-linux')
    parser.add_argument('--models', type=Path, default=ROOT / 'models')
    parser.add_argument('--standalone-models', action='store_true')
    args = parser.parse_args()
    if sys.platform != 'linux':
        parser.error('Run on the Linux build computer')
    dest = args.destination.resolve()
    if dest.exists():
        parser.error('Use a new destination; existing user data is never overwritten')
    binary = ROOT / 'src-tauri/target/release/realtime-speech'
    worker = ROOT / 'dist/whisper-worker'
    if not binary.is_file() or not (worker / 'whisper-worker').is_file():
        parser.error('Build the Tauri binary and frozen worker first')
    model_root = args.models.resolve()
    if not (model_root / 'faster-whisper-tiny/model.bin').is_file():
        parser.error('The local tiny model is required')
    dest.mkdir(parents=True)
    shutil.copy2(binary, dest / 'realtime-speech')
    shutil.copytree(worker, dest / 'worker', symlinks=True)
    for src in (p for name in MODELS for p in (model_root / name).rglob('*')):
        if not src.is_file() or '.cache' in src.relative_to(model_root).parts:
            continue
        dst = dest / 'models' / src.relative_to(model_root)
        dst.parent.mkdir(parents=True, exist_ok=True)
        if args.standalone_models:
            shutil.copy2(src, dst)
        else:
            os.link(src.resolve(), dst)
    runtime = dest / 'runtime'
    libdir = runtime / 'lib'
    libdir.mkdir(parents=True)
    pending = [binary, Path('/usr/lib/libpulse.so.0')]
    webkit = Path('/usr/lib/webkit2gtk-4.1')
    if not webkit.is_dir():
        raise RuntimeError('WebKitGTK 4.1 runtime not found')
    shutil.copytree(webkit, runtime / 'webkit2gtk-4.1', symlinks=True)
    pending.extend(p for p in webkit.rglob('*') if p.is_file() and p.name != 'jsc')
    for prefix, target in [('/usr/lib/gio/modules', runtime / 'gio/modules'), ('/usr/lib/pulseaudio', libdir / 'pulseaudio')]:
        directory = Path(prefix)
        if directory.is_dir():
            shutil.copytree(directory, target, symlinks=True)
            pending.extend(directory.glob('*.so*'))
    for name in ('libayatana-appindicator3.so.1', 'libayatana-indicator3.so.7', 'libdbusmenu-gtk3.so.4'):
        if (Path('/usr/lib') / name).exists():
            pending.append(Path('/usr/lib') / name)
    copied = set()
    owners = set()
    while pending:
        path = pending.pop()
        if path.name in copied or not path.is_file():
            continue
        if path != binary:
            shutil.copy2(path, libdir / path.name, follow_symlinks=True)
        copied.add(path.name)
        owner = subprocess.run(['pacman', '-Qoq', str(path)], capture_output=True, text=True)
        owners.update(owner.stdout.split())
        pending.extend(p for p in linked_libraries(path) if not BASE_LIBS.match(p.name))
    schemas = Path('/usr/share/glib-2.0/schemas')
    if schemas.is_dir():
        shutil.copytree(schemas, runtime / 'share/glib-2.0/schemas')
    # Keep executable-relative paths for models, app-config.json and exports.
    launcher = dest / 'RealtimeSpeech.sh'
    launcher.write_text('''#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
export LD_LIBRARY_PATH="$ROOT/runtime/lib:$ROOT/runtime/lib/pulseaudio${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export GIO_EXTRA_MODULES="$ROOT/runtime/gio/modules"
export GSETTINGS_SCHEMA_DIR="$ROOT/runtime/share/glib-2.0/schemas"
export WEBKIT_EXEC_PATH="$ROOT/runtime/webkit2gtk-4.1"
export WEBKIT_INJECTED_BUNDLE_PATH="$ROOT/runtime/webkit2gtk-4.1/injected-bundle"
export HF_HUB_OFFLINE=1
export TRANSFORMERS_OFFLINE=1
exec "$ROOT/realtime-speech" "$@"
''', encoding='utf-8')
    launcher.chmod(0o755)
    for name in ('LICENSE', 'README.md', 'MODEL_SOURCES.md', 'THIRD_PARTY_NOTICES.md'):
        shutil.copy2(ROOT / name, dest / name)
    shutil.copy2(ROOT / 'docs/LINUX.md', dest / 'LINUX.md')
    shutil.copytree(ROOT / 'licenses', dest / 'licenses', dirs_exist_ok=True)
    cargo=json.loads(subprocess.check_output(['cargo','metadata','--offline','--locked','--manifest-path',str(ROOT/'src-tauri/Cargo.toml'),'--format-version','1','--filter-platform','x86_64-unknown-linux-gnu'],text=True))
    reachable={item['id'] for item in cargo['resolve']['nodes']}
    for package in cargo['packages']:
        if package['id'] not in reachable or package['name']=='realtime-speech':continue
        directory=Path(package['manifest_path']).parent
        notices=[p for p in directory.iterdir() if p.is_file() and p.name.lower().startswith(('license','copying','notice'))]
        if package.get('license_file'):notices.append(directory/package['license_file'])
        for notice in notices:
            if notice.is_file() and notice.resolve().is_relative_to(directory.resolve()):
                target=dest/'licenses/rust-linux'/(package['name']+'-'+package['version'])/notice.name
                target.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(notice,target)
    for distribution in importlib.metadata.distributions():
        folder = dest / 'licenses/python-linux' / (distribution.metadata['Name'] + '-' + distribution.version)
        for item in distribution.files or ():
            lowered = str(item).lower()
            if '.dist-info/' not in lowered or not any(word in lowered for word in ('license', 'copying', '/metadata')):
                continue
            src = Path(distribution.locate_file(item))
            if src.is_file():
                target = folder / Path(*item.parts[1:])
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, target)
    python_license = Path('/usr/share/licenses/python/LICENSE')
    if python_license.is_file():
        shutil.copy2(python_license, dest / 'licenses/python-linux/PYTHON-LICENSE.txt')
    for owner in sorted(owners):
        notice = Path('/usr/share/licenses') / owner
        if notice.is_dir():
            shutil.copytree(notice, dest / 'licenses/linux' / owner, symlinks=False, dirs_exist_ok=True)
    (dest / 'linux-runtime.json').write_text(json.dumps({'build_system': Path('/etc/os-release').read_text(), 'kernel': os.uname().release, 'native_libraries': sorted(copied), 'packages': sorted(owners), 'models': 'copied' if args.standalone_models else 'shared hard links for local testing', 'compatibility': 'Built and tested on Arch Linux x86_64; older glibc distributions are not yet validated'}, indent=2), encoding='utf-8')
    print(dest)


if __name__ == '__main__':
    main()
