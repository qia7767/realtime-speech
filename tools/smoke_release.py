"""Exercise a staged release without opening windows or capturing user audio."""
import argparse
import json
import os
from pathlib import Path
import queue
import subprocess
import sys
import threading


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app', type=Path, required=True)
    parser.add_argument('--audio', type=Path, required=True)
    args = parser.parse_args()
    app = args.app.resolve()
    worker = app / 'worker' / ('whisper-worker.exe' if sys.platform == 'win32' else 'whisper-worker')
    env = dict(os.environ, HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1',
        WHISPER_MODEL=str(app / 'models' / 'faster-whisper-tiny'), PYTHONIOENCODING='utf-8')
    flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
    probe = subprocess.run([str(worker), '--list-devices'], capture_output=True, text=True,
        encoding='utf-8', env=env, timeout=30, creationflags=flags)
    assert probe.returncode == 0, probe.stderr
    assert isinstance(json.loads(probe.stdout)['devices'], list)
    child = subprocess.Popen([str(worker), '--preload', 'cpu', 'int8'], stdin=subprocess.PIPE,
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding='utf-8', env=env, creationflags=flags)
    messages = queue.Queue()
    threading.Thread(target=lambda: [messages.put(json.loads(line)) for line in child.stdout], daemon=True).start()
    try:
        ready = messages.get(timeout=90)
        assert ready['type'] == 'model_loaded', ready
        child.stdin.write('{"action":"shutdown"}\n')
        child.stdin.flush()
        child.stdin.close()
        assert child.wait(timeout=10) == 0
    finally:
        if child.poll() is None:
            child.kill()
            child.wait()
    tests = [('zh-en', '你好，欢迎使用语音识别。'), ('en-zh', 'Hello world.'),
        ('ja-en', 'こんにちは世界。'), ('en-ja', 'Hello world.')]
    requests = ''.join(json.dumps({'direction': direction, 'text': text}, ensure_ascii=False) + '\n' for direction, text in tests)
    translated = subprocess.run([str(worker), '--translation-worker'], input=requests,
        capture_output=True, text=True, encoding='utf-8', env=env, timeout=120, creationflags=flags)
    assert translated.returncode == 0, translated.stderr
    results = [json.loads(line) for line in translated.stdout.splitlines()]
    assert len(results) == len(tests), results
    assert all(isinstance(item.get('text'), str) and item['text'].strip() for item in results), results
    from faster_whisper import WhisperModel
    model = WhisperModel(str(app / 'models' / 'faster-whisper-tiny'), device='cpu', compute_type='int8', local_files_only=True)
    segments, _ = model.transcribe(str(args.audio.resolve()), language='en', beam_size=3)
    text = ' '.join(segment.text for segment in segments).strip()
    assert 'speech' in text.lower() and 'test' in text.lower(), text
    print('PASS: staged device enumeration, frozen model preload/shutdown, four translation directions, LGPL audio decode and real local recognition')
    print('Synthetic fixture transcript:', text)


if __name__ == '__main__':
    main()
