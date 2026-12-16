"""Portable HTTP transfers with checked ranges and cooperative task controls."""
import concurrent.futures
import json
import os
from pathlib import Path
import re
import threading
import time
import urllib.request

CHUNK_SIZE = 4 * 1024 * 1024


class Cancelled(Exception):
    pass


class RangeUnavailable(Exception):
    pass


class DownloadControl:
    def __init__(self, cancel, emit=lambda _: None, threads=4):
        self.cancel = cancel
        self.emit = emit
        self.threads = threads
        self.condition = threading.Condition(threading.RLock())
        self.paused = False
        self.last = {'phase': 'connecting', 'received': 0, 'total': 0}
        self.last_sent = 0

    def checkpoint(self, stop=None):
        with self.condition:
            while True:
                if self.cancel.is_set():
                    raise Cancelled()
                if stop is not None and stop.is_set():
                    raise RangeUnavailable('Range transfer stopped')
                if not self.paused:
                    return
                self.condition.wait(.1)

    def publish(self, value, force=False):
        with self.condition:
            self.last.update(value)
            self.last['configured_threads'] = self.threads
            terminal = value.get('phase') in ('completed', 'error', 'cancelled')
            if terminal:
                self.paused = False
                self.condition.notify_all()
            now = time.monotonic()
            phase = self.last['phase']
            if self.paused or self.cancel.is_set() and not terminal:
                return
            if force or phase != 'downloading' or now - self.last_sent >= .2:
                self.last_sent = now
                self.emit(dict(self.last))

    def command(self, action):
        with self.condition:
            if action == 'cancel':
                self.cancel.set()
                self.condition.notify_all()
            elif action == 'pause' and self.last['phase'] not in ('installing', 'completed', 'cancelled', 'error'):
                self.paused = True
                self.emit({**self.last, 'phase': 'paused', 'configured_threads': self.threads})
            elif action == 'resume':
                self.paused = False
                self.condition.notify_all()
                self.emit({**self.last, 'configured_threads': self.threads})


def _folder(path):
    if path.is_symlink():
        raise ValueError('Invalid segment directory')
    path.mkdir(exist_ok=True)


def fetch_ranges(url, partial, size, opener, control, progress):
    """Return False for unsupported ranges; retained segments can resume later."""
    if control.threads == 1 or size < 2 * CHUNK_SIZE:
        return False
    control.checkpoint()
    headers = {'User-Agent': 'RealtimeSpeech/0.3 model-installer', 'Accept-Encoding': 'identity'}
    try:
        with opener.open(urllib.request.Request(url, headers={**headers, 'Range': 'bytes=0-0'}), timeout=15) as response:
            etag = response.headers.get('ETag', '')
            if response.status != 206 or response.headers.get('Content-Range') != f'bytes 0-0/{size}' or not etag or etag.startswith('W/'):
                return False
    except Cancelled:
        raise
    except Exception:
        return False
    folder = partial.with_name(partial.name + '.segments')
    manifest = {'url': url, 'size': size, 'etag': etag, 'chunk_size': CHUNK_SIZE}
    if folder.is_symlink():
        raise ValueError('Invalid segment directory')
    if folder.exists():
        try:
            saved = json.loads((folder / 'manifest.json').read_text(encoding='utf-8'))
        except (OSError, ValueError):
            saved = None
        if saved != manifest:
            folder.rename(folder.with_name(folder.name + '.stale-' + str(time.time_ns())))
    _folder(folder)
    marker = folder / 'manifest.json'
    if marker.is_symlink():
        raise ValueError('Invalid segment metadata')
    marker.write_text(json.dumps(manifest), encoding='utf-8')
    pieces = [(start, min(start + CHUNK_SIZE, size) - 1) for start in range(0, size, CHUNK_SIZE)]
    paths = {a: folder / f'{a}-{b}.part' for a, b in pieces}
    for path in paths.values():
        if path.is_symlink():
            raise ValueError('Invalid segment file')
    counts = {a: min(paths[a].stat().st_size, b - a + 1) if paths[a].exists() else 0 for a, b in pieces}
    # Migrate an existing single-stream prefix only when creating new segments.
    if partial.exists() and not any(counts.values()) and partial.stat().st_size <= size:
        with partial.open('rb') as source:
            for a, b in pieces:
                control.checkpoint()
                chunk = source.read(b - a + 1)
                if not chunk:
                    break
                paths[a].write_bytes(chunk)
                counts[a] = len(chunk)
    lock = threading.Lock()
    stop = threading.Event()
    running = set()

    def update(force=False):
        with lock:
            count, threads = sum(counts.values()), len(running)
        progress('downloading', count, threads=threads, transport='range', force=force)

    def worker(a, b):
        length = b - a + 1
        if paths[a].exists() and paths[a].stat().st_size > length:
            paths[a].rename(paths[a].with_name(paths[a].name + '.invalid-' + str(time.time_ns())))
            counts[a] = 0
        if counts[a] == length:
            return
        with lock:
            running.add(a)
        try:
            for attempt in range(3):
                control.checkpoint(stop)
                offset = paths[a].stat().st_size if paths[a].exists() else 0
                request = urllib.request.Request(url, headers={**headers, 'Range': f'bytes={a + offset}-{b}', 'If-Range': etag})
                try:
                    with opener.open(request, timeout=15) as response:
                        if response.status != 206 or response.headers.get('Content-Range') != f'bytes {a + offset}-{b}/{size}' or response.headers.get('ETag') != etag:
                            raise RangeUnavailable('Server does not provide stable ranges')
                        update(True)
                        with paths[a].open('ab' if offset else 'wb') as output:
                            while offset < length:
                                control.checkpoint(stop)
                                chunk = response.read(min(256 * 1024, length - offset))
                                if not chunk:
                                    raise OSError('Range transfer interrupted')
                                output.write(chunk)
                                output.flush()
                                offset += len(chunk)
                                with lock:
                                    counts[a] = offset
                                update()
                            if response.read(1):
                                raise RangeUnavailable('Server returned excess range data')
                    return
                except (Cancelled, RangeUnavailable):
                    raise
                except (OSError, ValueError):
                    if attempt == 2:
                        raise RangeUnavailable('Range connection failed')
                    control.checkpoint(stop)
        finally:
            with lock:
                running.discard(a)

    pool = concurrent.futures.ThreadPoolExecutor(max_workers=control.threads)
    try:
        jobs = [pool.submit(worker, a, b) for a, b in pieces if counts[a] < b - a + 1 or paths[a].stat().st_size > b - a + 1]
        while jobs:
            control.checkpoint(stop)
            done, _ = concurrent.futures.wait(jobs, timeout=.1, return_when=concurrent.futures.FIRST_COMPLETED)
            for job in done:
                job.result()
                jobs.remove(job)
        progress('merging', size, threads=0, transport='range', force=True)
        assembled = partial.with_name(partial.name + '.assembling')
        if assembled.is_symlink():
            raise ValueError('Invalid assembled model file')
        with assembled.open('wb') as output:
            for a, b in pieces:
                with paths[a].open('rb') as source:
                    left = b - a + 1
                    while left:
                        control.checkpoint()
                        data = source.read(min(left, 1024 * 1024))
                        if not data:
                            raise ValueError('Incomplete segment cache')
                        output.write(data)
                        left -= len(data)
        os.replace(assembled, partial)
        return True
    except RangeUnavailable:
        progress('connecting', partial.stat().st_size if partial.exists() else 0, threads=0, transport='stream', fallback=True, force=True)
        return False
    finally:
        stop.set()
        pool.shutdown(wait=True, cancel_futures=True)


def discard_segments(partial):
    """Remove only internal segment files after whole-file integrity succeeds."""
    folder = partial.with_name(partial.name + '.segments')
    if not folder.is_dir() or folder.is_symlink():
        return
    for file in folder.iterdir():
        if file.is_file() and not file.is_symlink() and (file.name == 'manifest.json' or re.fullmatch(r'\d+-\d+\.part', file.name)):
            file.unlink()
    try:
        folder.rmdir()
    except OSError:
        pass
