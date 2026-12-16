"""Exercise silent capture, plausible speech and low-confidence rejection."""
import ast
import json
import os
import pathlib
import runpy
import subprocess
import sys
import tempfile
import time
import types
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

if len(sys.argv) > 1 and sys.argv[1] == 'child':
    import numpy as np

    class Device:
        id = 'test'
        name = 'Test'
        isloopback = True

        def recorder(self, **kwargs): return self
        def __enter__(self): return self
        def __exit__(self, *args): pass
        def record(self, numframes):
            self.n = getattr(self, 'n', 0) + 1
            time.sleep(.01)
            if self.n == 20:
                print(json.dumps({'type': 'silence_done'}), flush=True)
            if self.n == 31:
                print(json.dumps({'type': 'capture_test_done'}), flush=True)
            level = .02 if self.n in (21, 22, 26, 27) else .0001
            return np.full((numframes, 2), level, dtype=np.float32)

    sound = types.ModuleType('soundcard')
    sound.all_microphones = lambda **kwargs: [Device()]
    sys.modules['soundcard'] = sound
    package = types.ModuleType('faster_whisper')
    package.__path__ = []

    class Model:
        def __init__(self, *args, **kwargs): self.count = 0
        def transcribe(self, *args, **kwargs):
            self.count += 1
            with open(os.environ['PROMPT_LOG'], 'a', encoding='utf-8') as f:
                f.write(json.dumps(kwargs.get('initial_prompt'), ensure_ascii=False) + '\n')
            # An actual utterance containing the suspect phrase must not be blocked.
            segment = types.SimpleNamespace(text='字幕by索兰娅', start=0.0,
                                            no_speech_prob=.1 if self.count == 1 else .9,
                                            avg_logprob=-.2 if self.count == 1 else -.7)
            return iter([segment]), None

    package.WhisperModel = Model
    vad = types.ModuleType('faster_whisper.vad')
    vad.VadOptions = lambda **kwargs: None
    # Deliberately make VAD treat even silence as speech, testing the gate.
    vad.get_speech_timestamps = lambda *args, **kwargs: [{}]
    sys.modules['faster_whisper'] = package
    sys.modules['faster_whisper.vad'] = vad
    source = json.dumps([{'kind': 'loopback', 'id': 'test', 'name': 'Test'}])
    sys.argv = ['whisper_worker.py', source, 'transcribe', 'zh', 'simplified', '自定义提示', 'cpu', 'int8', '1', '5']
    runpy.run_path('whisper_worker.py', run_name='__main__')
    sys.exit()

import numpy as np
tree = ast.parse(pathlib.Path('whisper_worker.py').read_text(encoding='utf-8'))
names = {'has_audible_signal', 'likely_speech_segment', 'recent_context'}
module = ast.Module(body=[n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in names], type_ignores=[])
scope = {'np': np}
exec(compile(module, 'whisper_worker.py', 'exec'), scope)
assert not scope['has_audible_signal'](np.zeros(8000, dtype=np.float32))
assert not scope['has_audible_signal'](np.full(8000, .0001, dtype=np.float32))
assert scope['has_audible_signal'](np.full(8000, .02, dtype=np.float32))
assert not scope['has_audible_signal'](np.full(8000, np.nan, dtype=np.float32))
assert scope['recent_context']({0: (100, '先前语音')}, 0, 115) == '先前语音'
assert scope['recent_context']({0: (100, '先前语音')}, 0, 116) == ''
assert scope['recent_context']({0: (100, '先前语音')}, 1, 101) == ''

with tempfile.TemporaryDirectory() as tmp:
    env = os.environ.copy()
    env['WHISPER_MODEL'] = 'fake'
    env['PROMPT_LOG'] = str(pathlib.Path(tmp) / 'prompts')
    process = subprocess.Popen([sys.executable, __file__, 'child'], stdin=subprocess.PIPE,
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                               encoding='utf-8', env=env)
    rows = []
    try:
        for line in process.stdout:
            row = json.loads(line)
            rows.append(row)
            assert row['type'] != 'error', row
            if row['type'] == 'silence_done':
                assert not pathlib.Path(env['PROMPT_LOG']).exists(), 'silence was sent for transcription'
            if row['type'] == 'capture_test_done':
                process.stdin.write('{"action":"stop"}\n')
                process.stdin.flush()
            if row['type'] == 'finished': break
        process.stdin.close()
        assert process.wait(timeout=15) == 0, process.stderr.read()
        results = [row for row in rows if row['type'] == 'result']
        assert len(results) == 1 and results[0]['text'] == '字幕by索兰娅', results
        prompts = [json.loads(line) for line in pathlib.Path(env['PROMPT_LOG']).read_text(encoding='utf-8').splitlines()]
        assert prompts == ['自定义提示', '自定义提示 字幕by索兰娅'], prompts
    finally:
        if process.poll() is None:
            process.kill()
            process.wait()
print('Silence guard, speech preservation, confidence filter and context expiry OK')
