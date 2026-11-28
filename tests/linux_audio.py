"""Exercise frozen Linux capture on an isolated virtual sink using synthetic speech."""
import argparse
import json
import os
from pathlib import Path
import queue
import subprocess
import tempfile
import threading
import time
import wave


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app', type=Path, required=True)
    parser.add_argument('--audio', type=Path, required=True)
    args = parser.parse_args()
    app = args.app.resolve()
    worker = app / 'worker/whisper-worker'
    sink = 'realtime_speech_test_' + str(os.getpid())
    module = subprocess.check_output(['pactl', 'load-module', 'module-null-sink', 'sink_name=' + sink], text=True).strip()
    child = None
    parent_read, parent_write = os.pipe()
    try:
        env = dict(os.environ, WHISPER_MODEL=str(app / 'models/faster-whisper-tiny'), REALTIME_SPEECH_PARENT_FD=str(parent_read), HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1')
        listing = subprocess.run([str(worker), '--list-devices'], capture_output=True, text=True, timeout=30)
        assert listing.returncode == 0, listing.stderr
        devices = json.loads(listing.stdout)['devices']
        source = next(x for x in devices if x['kind'] == 'loopback' and sink in x['id'])
        assert isinstance(source['id'], str)
        child = subprocess.Popen([str(worker), '--preload', 'cpu', 'int8'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env, pass_fds=(parent_read,))
        os.close(parent_read); parent_read = -1
        messages = queue.Queue()
        diagnostics = []
        threading.Thread(target=lambda: [messages.put(json.loads(line)) for line in child.stdout], daemon=True).start()
        threading.Thread(target=lambda: [diagnostics.append(line) for line in child.stderr], daemon=True).start()
        observed = []
        def wait(kind, timeout=45):
            end = time.monotonic() + timeout
            while time.monotonic() < end:
                try:
                    item = messages.get(timeout=max(.1, end-time.monotonic()))
                except queue.Empty:
                    raise AssertionError((kind, observed[-10:], diagnostics[-10:]))
                observed.append(item)
                if item.get('type') == 'error':
                    raise AssertionError((item, diagnostics[-50:], observed[-8:]))
                if item.get('type') == kind:
                    return item
            raise AssertionError(('Timeout', kind))
        def send(item):
            child.stdin.write(json.dumps(item) + '\n'); child.stdin.flush()
        wait('model_loaded')
        with tempfile.TemporaryDirectory(prefix='speech-recording-test-') as temp:
            send({'action':'start','args':[json.dumps([source]),'transcribe','en','original','','cpu','int8','1','0.5',temp,'1']})
            wait('capturing'); wait('recording_started')
            subprocess.run(['paplay', '--device='+sink, str(args.audio.resolve())], check=True, timeout=25)
            result = wait('result')
            assert 'speech' in result['text'].lower() and 'test' in result['text'].lower(), result
            send({'action':'pause'}); wait('paused'); wait('recording_stopped')
            send({'action':'resume'}); wait('resumed'); wait('recording_started')
            send({'action':'stop'}); wait('recording_saved'); wait('finished')
            files = list(Path(temp).glob('*.wav'))
            assert len(files) == 1, files
            with wave.open(str(files[0])) as audio:
                assert audio.getnchannels()==1 and audio.getframerate()==16000 and audio.getnframes()>16000
        # Real preloaded worker must exit when the parent pipe closes, even with stdin open.
        os.close(parent_write); parent_write=-1
        assert child.wait(timeout=8) == 1
        print('PASS: virtual system-audio capture, real speech recognition, pause/resume to one WAV, parent-death cleanup')
        print('Synthetic transcript:', result['text'])
    finally:
        if child is not None and child.poll() is None:
            child.kill(); child.wait()
        for fd in (parent_read,parent_write):
            if fd>=0: os.close(fd)
        subprocess.run(['pactl','unload-module',module],check=True)


if __name__=='__main__':main()
