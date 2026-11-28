"""Stage local models into a test folder with hard links, or copies for release."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import uuid

ROOT = Path(__file__).resolve().parent
DIST = (ROOT / 'dist').resolve()
MODEL_ROOT = ROOT / 'models'
MODELS = ('faster-whisper-tiny', 'faster-whisper-small', 'faster-whisper-large-v3-turbo', 'opus-mt-en-zh', 'opus-mt-zh-en', 'opus-mt-ja-en', 'opus-mt-en-ja')


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda: f.read(4 * 1024 * 1024), b''):
            h.update(block)
    return h.digest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', help='test or release folder under dist')
    parser.add_argument('--standalone', action='store_true', help='make independent model copies for distribution')
    args = parser.parse_args()
    dest = Path(args.destination).resolve()
    if dest.parent != DIST or not dest.name.startswith('portable'):
        parser.error('destination must be a portable folder directly under dist')
    if not (MODEL_ROOT / MODELS[0] / 'model.bin').is_file():
        parser.error('tiny model is missing')
    count = 0
    for name in MODELS:
        source_dir = MODEL_ROOT / name
        if not (source_dir / 'model.bin').is_file():
            continue
        for src in source_dir.rglob('*'):
            if not src.is_file() or src.is_symlink() or '.cache' in src.relative_to(source_dir).parts:
                continue
            dst = dest / 'models' / name / src.relative_to(source_dir)
            dst.parent.mkdir(parents=True, exist_ok=True)
            if dst.exists():
                if not args.standalone and os.path.samefile(src, dst):
                    continue
                if src.stat().st_size != dst.stat().st_size or digest(src) != digest(dst):
                    raise RuntimeError(f'目标模型不同，保留已有文件：{dst}')
            temp = dst.with_name(dst.name + '.stage-' + uuid.uuid4().hex)
            try:
                if args.standalone:
                    shutil.copy2(src, temp)
                else:
                    os.link(src, temp)
                os.replace(temp, dst)
            finally:
                if temp.exists():
                    temp.unlink()
            count += 1
    print(f"Staged {count} model files ({'independent copies' if args.standalone else 'shared hard links'})")

if __name__ == '__main__':
    main()
