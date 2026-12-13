"""Share identical model files between local test versions using NTFS hard links.

Safe to run repeatedly; different model contents and locked files are preserved.
A hard-linked model must be treated as immutable. Replace a file atomically when
updating a model, and distribute portable archives with actual file contents.
"""
import argparse
import hashlib
import os
from pathlib import Path
import uuid

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / 'models'
DIST = ROOT / 'dist'
NAMES = ('faster-whisper-tiny', 'faster-whisper-small', 'faster-whisper-large-v3-turbo', 'opus-mt-en-zh', 'opus-mt-zh-en', 'opus-mt-ja-en', 'opus-mt-en-ja')


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda: f.read(4 * 1024 * 1024), b''):
            h.update(block)
    return h.digest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='replace verified duplicates with hard links')
    args = parser.parse_args()
    source_hashes = {}
    linked = already = different = failed = saved = 0
    errors = []
    versions = list(DIST.glob('portable*'))
    versions += list((ROOT / 'releases/preview').glob('*'))
    versions += list((ROOT / 'releases/user').glob('*'))
    for version in sorted(versions):
        if not version.is_dir() or version.is_symlink():
            continue
        model_dir = version / 'models'
        if not model_dir.is_dir() or model_dir.is_symlink():
            continue
        for name in NAMES:
            directory = model_dir / name
            if not directory.is_dir() or directory.is_symlink():
                continue
            for target in directory.rglob('*'):
                if not target.is_file() or target.is_symlink():
                    continue
                relative = target.relative_to(model_dir)
                source = MODELS / relative
                if not source.is_file() or source.is_symlink():
                    continue
                try:
                    if os.path.samefile(source, target):
                        already += 1
                        continue
                    if source.stat().st_size != target.stat().st_size:
                        different += 1
                        continue
                    if relative not in source_hashes:
                        source_hashes[relative] = digest(source)
                    if digest(target) != source_hashes[relative]:
                        different += 1
                        continue
                    if args.apply:
                        # Create a verified replacement first, then atomically replace
                        # just this file. No directory traversal or recursive deletion.
                        temp = target.with_name(target.name + '.shared-' + uuid.uuid4().hex)
                        try:
                            os.link(source, temp)
                            os.replace(temp, target)
                        finally:
                            if temp.exists():
                                temp.unlink()
                    linked += 1
                    saved += source.stat().st_size
                except OSError as exc:
                    failed += 1
                    errors.append(f'{version.name}/{relative}: {exc}')
    print(f"{'Linked' if args.apply else 'Can link'}: {linked}; already shared: {already}; different: {different}; unavailable: {failed}")
    print(f"{'Reclaimed' if args.apply else 'Potential savings'}: {saved / 1024**3:.2f} GiB")
    for error in errors:
        print(error)
    if failed:
        raise SystemExit(1)

if __name__ == '__main__':
    main()
