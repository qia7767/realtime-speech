"""Verified model installation. No recognition imports, credentials or shell commands."""
import hashlib
import json
import os
from pathlib import Path
import sys
import tarfile
import threading
import time
import urllib.request
from model_transfer import Cancelled, DownloadControl, fetch_ranges, discard_segments


def digest(path, spec, cancel):
    result = hashlib.sha256() if 'sha256' in spec else hashlib.sha1()
    if 'git_sha1' in spec:
        result.update(f"blob {spec['size']}\0".encode())
    size = 0
    with path.open('rb') as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b''):
            if hasattr(cancel, 'checkpoint'):
                cancel.checkpoint()
            elif cancel.is_set():
                raise Cancelled()
            size += len(chunk)
            result.update(chunk)
    return size == spec['size'] and result.hexdigest() == spec.get('sha256', spec.get('git_sha1'))


def install(model, root, source, cancel, emit, opener=None, threads=4, control=None):
    if type(threads) is not int or not 1 <= threads <= 8:
        raise ValueError('Download threads must be between 1 and 8')
    control = control or DownloadControl(cancel, emit, threads)
    if Path(root).is_symlink():
        raise ValueError('Shared model directory is read-only; use a standalone portable model folder')
    root = Path(root).resolve()
    directory = model['directory']
    if Path(directory).name != directory or directory.startswith('.'):
        raise ValueError('Invalid model directory')
    root.mkdir(parents=True, exist_ok=True)
    work = root / '.downloads' / directory
    work.mkdir(parents=True, exist_ok=True)
    if work.is_symlink() or (root / '.downloads').is_symlink():
        raise ValueError('Invalid download directory')
    payload = work / 'ready'
    payload.mkdir(exist_ok=True)
    if payload.is_symlink():
        raise ValueError('Invalid installation directory')
    files = model['files']
    total = sum(file['size'] for file in files)
    downloaded = 0
    opener = opener or urllib.request.build_opener()
    endpoint = {'huggingface': 'https://huggingface.co', 'mirror': 'https://hf-mirror.com'}[source]
    def progress(phase, name='', current=0, force=False, **details):
        control.publish({'phase': phase, 'file': name, 'received': downloaded + current, 'total': total, **details}, force)

    for spec in files:
        control.checkpoint()
        name = spec['name']
        if Path(name).name != name or name.startswith('.'):
            raise ValueError('Invalid model filename')
        path = work / name
        partial = work / (name + '.part')
        if path.is_symlink() or partial.is_symlink():
            raise ValueError('Invalid model file')
        if path.exists() and digest(path, spec, control):
            downloaded += spec['size']
            continue
        offset = partial.stat().st_size if partial.exists() else 0
        if offset > spec['size']:
            offset = 0
        url = endpoint + '/' + model['repo'] + '/resolve/' + model['revision'] + '/' + name
        progress('connecting', name, offset, threads=0, transport='', fallback=False)
        if offset == spec['size'] and digest(partial, spec, control):
            discard_segments(partial)
            os.replace(partial, path)
            downloaded += spec['size']
            continue
        if offset == spec['size']:
            os.replace(partial, work / (name + '.invalid-' + str(time.time_ns())))
            offset = 0
        headers = {'User-Agent': 'RealtimeSpeech/0.3 model-installer'}
        if offset:
            headers['Range'] = f'bytes={offset}-'
        ranged = fetch_ranges(url, partial, spec['size'], opener, control,
            lambda phase, count, **details: progress(phase, name, count, **details))
        if not ranged:
            control.checkpoint()
            with opener.open(urllib.request.Request(url, headers={**headers, 'Accept-Encoding':'identity'}), timeout=15) as response:
                if offset and response.status != 206:
                    offset = 0
                if offset and not response.headers.get('Content-Range', '').startswith(f'bytes {offset}-'):
                    raise ValueError('Download server returned an invalid resume range')
                progress('downloading', name, offset, threads=1, transport='stream', force=True)
                with partial.open('ab' if offset else 'wb') as output:
                    received = offset
                    while True:
                        control.checkpoint()
                        chunk = response.read(256 * 1024)
                        if not chunk:
                            break
                        received += len(chunk)
                        if received > spec['size']:
                            raise ValueError('Downloaded file exceeds its expected size')
                        output.write(chunk)
                        output.flush()
                        progress('downloading', name, received, threads=1, transport='stream')
        received = partial.stat().st_size
        progress('verifying', name, received, threads=0)
        if not digest(partial, spec, control):
            # Retain the bad download separately; a retry starts cleanly.
            os.replace(partial, work / (name + '.invalid-' + str(time.time_ns())))
            segments = partial.with_name(partial.name + '.segments')
            if segments.is_dir() and not segments.is_symlink():
                segments.rename(segments.with_name(segments.name + '.invalid-' + str(time.time_ns())))
            raise ValueError('Model checksum mismatch')
        discard_segments(partial)
        os.replace(partial, path)
        downloaded += spec['size']
    progress('verifying', threads=0)
    if model.get('archive'):
        expected = {file['name']: file for file in model['extracted']}
        seen = set()
        with tarfile.open(work / files[0]['name'], 'r:gz') as archive:
            for member in archive:
                control.checkpoint()
                name = Path(member.name).name
                if name not in expected:
                    continue
                if not member.isfile() or name in seen or member.size != expected[name]['size']:
                    raise ValueError('Invalid model archive')
                target = payload / name
                if target.is_symlink():
                    raise ValueError('Invalid staged model file')
                with archive.extractfile(member) as source_file, target.open('wb') as output:
                    while chunk := source_file.read(1024 * 1024):
                        control.checkpoint()
                        output.write(chunk)
                if not digest(target, expected[name], control):
                    raise ValueError('Extracted model checksum mismatch')
                seen.add(name)
        if seen != set(expected):
            raise ValueError('Model archive is missing required files')
    else:
        for spec in files:
            control.checkpoint()
            destination = payload / spec['name']
            if destination.is_symlink():
                raise ValueError('Invalid staged model file')
            if destination.exists():
                destination.unlink()
            # Downloads and ready files share one copy on disk.
            os.link(work / spec['name'], destination)
    notice = f"Model: {model['repo']}\nRevision: {model['revision']}\nSource: https://huggingface.co/{model['repo']}\nLicense: {model['license']}\nSee MODEL_SOURCES.md and licenses/ in the application folder for attribution and terms.\n"
    (payload / 'README.md').write_text(notice, encoding='utf-8')
    control.checkpoint()
    progress('installing', threads=0)
    destination = root / directory
    if destination.is_symlink():
        raise ValueError('Refusing to replace a shared model-directory link')
    backup = None
    if destination.exists():
        # Keep any incomplete user files; never overwrite shared model hard links.
        backup = root / '.install-backups' / (directory + '-' + str(time.time_ns()))
        if backup.parent.is_symlink():
            raise ValueError('Invalid model backup directory')
        backup.parent.mkdir(exist_ok=True)
        os.replace(destination, backup)
    try:
        os.replace(payload, destination)
    except Exception:
        if backup:
            os.replace(backup, destination)
        raise
    progress('completed')


def main(args):
    model_id, root, source = args[:3]
    threads = int(args[3]) if len(args)>3 else 4
    from model_catalog import CATALOG
    model = CATALOG[model_id]
    cancel = threading.Event()

    def emit(data):
        print(json.dumps({'model': model_id, **data}, ensure_ascii=False), flush=True)
    control = DownloadControl(cancel, emit, threads)

    def commands():
        for line in sys.stdin:
            try:
                action = json.loads(line).get('action')
                if action in ('cancel','pause','resume'):
                    control.command(action)
            except (ValueError, AttributeError):
                pass
        control.command('cancel')

    threading.Thread(target=commands, daemon=True).start()
    try:
        install(model, root, source, cancel, emit, threads=threads, control=control)
    except Cancelled:
        control.publish({'phase': 'cancelled'})
    except Exception as error:
        if cancel.is_set():
            control.publish({'phase': 'cancelled'})
            return 0
        control.publish({'phase': 'error', 'message': str(error)})
        return 1
    return 0
