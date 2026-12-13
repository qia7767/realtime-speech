"""Build three independent ZIP files; never package developer user data."""
import argparse
import concurrent.futures
import hashlib
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PREFIX = Path('RealtimeSpeech')
LIMIT = 2 * 1024 ** 3


def digest(path):
    result = hashlib.sha256()
    with path.open('rb') as file:
        while block := file.read(4 * 1024 * 1024):
            result.update(block)
    return result.hexdigest()


def archive(path, files, reuse_existing=False):
    if path.exists():
        if not reuse_existing:
            raise RuntimeError(f'Archive already exists: {path}')
        with zipfile.ZipFile(path) as existing:
            expected = {(PREFIX / relative).as_posix(): source.stat().st_size for source, relative in files}
            actual = {item.filename: item.file_size for item in existing.infolist()}
            if actual != expected:
                raise RuntimeError(f'Existing archive differs or is incomplete: {path}')
            model_manifest = next((source for source, relative in files if relative.as_posix() == 'models-manifest.json'), None)
            if model_manifest and existing.read('RealtimeSpeech/models-manifest.json') != model_manifest.read_bytes():
                raise RuntimeError(f'Model manifest differs: {path}')
    else:
        with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED, compresslevel=5, strict_timestamps=False) as output:
            for source, relative in files:
                if source.is_symlink() or source.is_junction():
                    raise RuntimeError(f'Unexpected link: {source}')
                output.write(source, (PREFIX / relative).as_posix())
    if path.stat().st_size >= LIMIT:
        raise RuntimeError(f'GitHub asset exceeds 2 GiB: {path}')
    with zipfile.ZipFile(path) as check:
        bad = check.testzip()
        if bad:
            raise RuntimeError(f'Archive CRC failed: {bad}')
    result = {'name': path.name, 'size': path.stat().st_size, 'sha256': digest(path)}
    print(json.dumps(result), flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app', type=Path, required=True)
    parser.add_argument('--version', default='0.1.0')
    parser.add_argument('--reuse-existing', action='store_true', help='validate and retain completed ZIPs when resuming')
    args = parser.parse_args()
    app = args.app.resolve()
    destination = ROOT / 'releases' / 'archive' / ('v' + args.version)
    if not destination.resolve().is_relative_to((ROOT / 'releases/archive').resolve()):
        parser.error('version must stay within releases/archive')
    if (destination / 'release-manifest.json').exists():
        parser.error('Completed release retained; use a new version instead of replacing its manifest')
    destination.mkdir(parents=True, exist_ok=True)
    app_files = [(app / 'realtime-speech.exe', Path('realtime-speech.exe'))]
    app_files += [(p, p.relative_to(app)) for p in (app / 'worker').rglob('*') if p.is_file()]
    for name in ('README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'MODEL_SOURCES.md'):
        app_files.append((ROOT / name, Path(name)))
    app_files += [(p, p.relative_to(ROOT)) for p in (ROOT / 'licenses').rglob('*') if p.is_file()]
    app_files += [(p, p.relative_to(ROOT)) for p in (ROOT / 'docs').rglob('*') if p.is_file()]
    for source, relative in app_files:
        if relative.name == 'app-config.json' or 'exports' in relative.parts or '.cache' in relative.parts:
            raise RuntimeError(f'Private data in application package: {source}')
    core, turbo, manifest = [], [], []
    for source in (app / 'models').rglob('*'):
        if not source.is_file() or '.cache' in source.parts:
            continue
        relative = source.relative_to(app)
        entry = {'path': relative.as_posix(), 'size': source.stat().st_size, 'sha256': digest(source)}
        manifest.append(entry)
        (turbo if 'faster-whisper-large-v3-turbo' in relative.parts else core).append((source, relative))
    model_manifest = destination / 'models-manifest.json'
    model_manifest.write_text(json.dumps({'version': 1, 'files': manifest}, indent=2), encoding='utf-8')
    for files in (core, turbo):
        files.extend([(ROOT / 'MODEL_SOURCES.md', Path('MODEL_SOURCES.md')),
            (model_manifest, Path('models-manifest.json'))])
        files.extend((p, p.relative_to(ROOT)) for p in (ROOT / 'licenses' / 'models').rglob('*') if p.is_file())
        files.extend((p, p.relative_to(ROOT)) for p in (ROOT / 'licenses' / 'upstream').rglob('*') if p.is_file())
    jobs = [
        (destination / f'RealtimeSpeech-v{args.version}-windows-x64.zip', app_files),
        (destination / 'RealtimeSpeech-models-core-v1.zip', core),
        (destination / 'RealtimeSpeech-model-large-v3-turbo-v1.zip', turbo),
    ]
    cpu_files = [(source, relative) for source, relative in app_files if not (
        len(relative.parts) >= 3 and relative.parts[:3] == ('worker', '_internal', 'nvidia'))]
    jobs.append((destination / f'RealtimeSpeech-v{args.version}-windows-x64-cpu.zip', cpu_files))
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda job: archive(*job, reuse_existing=args.reuse_existing), jobs))
    (destination / 'SHA256SUMS.txt').write_text(''.join(f"{item['sha256']}  {item['name']}\n" for item in results), encoding='ascii')
    (destination / 'release-manifest.json').write_text(json.dumps({'version': args.version, 'assets': results}, indent=2), encoding='utf-8')
    print('Release packages verified; configuration, recordings and caches excluded', flush=True)


if __name__ == '__main__':
    main()
