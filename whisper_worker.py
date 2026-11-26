"""Local Whisper capture worker; JSON lines on stdin/stdout."""
import ctypes
import datetime
import json
import os
import queue
import sys
import threading
import time
from pathlib import Path
import ctranslate2

import numpy as np
import soundcard as sc
from faster_whisper import WhisperModel
from faster_whisper.vad import get_speech_timestamps, VadOptions
from opencc import OpenCC

sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8")
_dll_handles = []
def configure_cuda():
    root = Path(getattr(sys, '_MEIPASS', Path(sys.executable).parent.parent / 'Lib' / 'site-packages'))
    for name in ('cublas', 'cudnn'):
        path = root / 'nvidia' / name / 'bin'
        if path.is_dir():
            os.environ["PATH"] = str(path) + os.pathsep + os.environ.get("PATH", "")
            _dll_handles.append(os.add_dll_directory(str(path)))
    try:
        ctypes.WinDLL('cublas64_12.dll')
        ctypes.WinDLL('cudnn64_9.dll')
        return ctranslate2.get_cuda_device_count() > 0
    except (OSError, RuntimeError):
        return False

_output_lock = threading.Lock()
def emit(obj):
    with _output_lock:
        print(json.dumps(obj, ensure_ascii=False), flush=True)

def sources():
    devices = [{'kind': 'microphone', 'id': d.id, 'name': d.name} for d in sc.all_microphones()]
    devices += [{'kind': 'loopback', 'id': d.id, 'name': d.name} for d in sc.all_speakers()]
    return devices

if '--translation-worker' in sys.argv:
    import sentencepiece as spm
    translators = {}
    model_root = Path(sys.executable).resolve().parent.parent / 'models' if getattr(sys, 'frozen', False) else Path(__file__).resolve().parent / 'models'
    for line in sys.stdin:
        try:
            request = json.loads(line)
            direction = request['direction']
            if direction not in ('en-zh', 'zh-en', 'en-yue', 'yue-en'):
                raise ValueError('不支持的翻译方向')
            model_direction = 'en-zh' if direction == 'en-yue' else 'zh-en' if direction == 'yue-en' else direction
            if model_direction not in translators:
                model_path = model_root / ('opus-mt-' + model_direction)
                translator = ctranslate2.Translator(str(model_path), device='cpu', compute_type='int8')
                source_tokenizer = spm.SentencePieceProcessor(model_file=str(model_path / 'source.spm'))
                target_tokenizer = spm.SentencePieceProcessor(model_file=str(model_path / 'target.spm'))
                translators[model_direction] = translator, source_tokenizer, target_tokenizer
            translator, source_tokenizer, target_tokenizer = translators[model_direction]
            text = request['text'][:2000]
            tokens = source_tokenizer.encode(text, out_type=str)
            if direction in ('en-zh', 'en-yue'):
                tokens.insert(0, '>>yue_Hant<<' if direction == 'en-yue' else '>>cmn_Hans<<')
            result = translator.translate_batch([tokens], beam_size=3, max_decoding_length=256)[0]
            output = target_tokenizer.decode(result.hypotheses[0])
            emit({'text': output})
        except Exception as exc:
            emit({'error': str(exc)})
    sys.exit(0)

if '--list-devices' in sys.argv:
    try:
        emit({'type': 'devices', 'devices': sources(), 'cuda_available': configure_cuda()})
    except Exception as e:
        emit({'type': 'error', 'message': str(e)})
        sys.exit(1)
    sys.exit(0)

try:
    selected = json.loads(sys.argv[1])
    if not isinstance(selected, list) or not 1 <= len(selected) <= 8:
        raise ValueError('请选择 1 到 8 个音频来源')
    if any(not isinstance(d, dict) or d.get('kind') not in ('microphone', 'loopback') or not isinstance(d.get('id'), str) or not isinstance(d.get('name'), str) for d in selected):
        raise ValueError('音频来源参数无效')
    if len({(d['kind'], d['id']) for d in selected}) != len(selected):
        raise ValueError('音频来源重复')
    translate = len(sys.argv) > 2 and sys.argv[2] == 'translate'
    language = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] in ('zh', 'yue', 'en', 'ja') else None
    script = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] in ('simplified', 'traditional', 'original') else 'simplified'
    hint = sys.argv[5][:500] if len(sys.argv) > 5 else ''
    device = sys.argv[6] if len(sys.argv) > 6 else 'cpu'
    precision = sys.argv[7] if len(sys.argv) > 7 else 'int8'
    beam = int(sys.argv[8]) if len(sys.argv) > 8 else 1
    interval = float(sys.argv[9]) if len(sys.argv) > 9 else 2
    allowed = {'cpu': ('int8', 'float32'), 'cuda': ('float16', 'int8_float16', 'float32')}
    if device not in allowed or precision not in allowed[device] or beam not in (1, 3, 5) or interval not in (0.5, 1, 2, 3, 5):
        raise ValueError('高级设置无效')
    if device == 'cuda' and not configure_cuda():
        raise RuntimeError('NVIDIA 显卡或 CUDA/cuDNN 运行库不可用，请选择 CPU 或检查驱动')
    converter = OpenCC('t2s' if script == 'simplified' else 's2t') if script != 'original' else None
    model = WhisperModel(os.environ['WHISPER_MODEL'], device=device, compute_type=precision, local_files_only=True)
    emit({'type': 'ready'})
except Exception as e:
    emit({'type': 'error', 'message': str(e)})
    sys.exit(1)

session_started = time.time()
stop = threading.Event()
chunks = queue.Queue(maxsize=30)
preview_pending = [threading.Event() for _ in selected]

def capture(source_index, source):
    kind, device_id, source_name = source["kind"], source["id"], source["name"]
    pending = preview_pending[source_index]
    # WASAPI's COM initialization is per-thread.
    result = ctypes.windll.ole32.CoInitializeEx(None, 0)
    com_owned = result in (0, 1)
    try:
        available = sc.all_microphones(include_loopback=(kind == 'loopback'))
        device = next((d for d in available if d.id == device_id and bool(d.isloopback) == (kind == 'loopback')), None)
        if device is None:
            raise RuntimeError('音频设备不存在或已断开，请刷新列表')
        options = VadOptions(threshold=0.5, min_speech_duration_ms=96, min_silence_duration_ms=160, speech_pad_ms=0)
        frame_samples, rate = 8000, 16000
        speech_parts, pre_roll = [], []
        in_speech, silent, start_time = False, 0, None
        utterance_id, last_preview = 0, 0
        with device.recorder(samplerate=rate, channels=2, blocksize=frame_samples) as recorder:
            emit({'type': 'capturing', 'source': source_name, 'source_index': source_index})
            while not stop.is_set():
                frame = np.asarray(recorder.record(numframes=frame_samples), dtype=np.float32)
                if frame.ndim == 2:
                    frame = frame.mean(axis=1)
                if not len(frame):
                    continue
                found = bool(get_speech_timestamps(frame, vad_options=options, sampling_rate=rate))
                if found:
                    if not in_speech:
                        in_speech = True
                        utterance_id += 1
                        last_preview = 0
                        start_time = time.time() - (sum(len(x) for x in pre_roll) + len(frame)) / rate
                        speech_parts = pre_roll
                        pre_roll = []
                    speech_parts.append(frame)
                    silent = 0
                elif in_speech:
                    speech_parts.append(frame)
                    silent += len(frame)
                else:
                    pre_roll.append(frame)
                    pre_roll = pre_roll[-1:]
                duration = sum(len(x) for x in speech_parts)
                if in_speech and silent < rate and duration >= rate * interval and duration - last_preview >= rate * interval and not pending.is_set():
                    try:
                        pending.set()
                        chunks.put_nowait(('preview', source_index, utterance_id, start_time, np.concatenate(speech_parts)))
                        last_preview = duration
                    except queue.Full:
                        pending.clear()
                if in_speech and (silent >= rate or duration >= rate * 20):
                    try:
                        chunks.put_nowait(('final', source_index, utterance_id, start_time, np.concatenate(speech_parts)))
                    except queue.Full:
                        emit({'type': 'error', 'message': f'{source_name}：识别速度跟不上录音，已丢弃一段语音'})
                    in_speech, speech_parts, pre_roll, silent = False, [], [], 0
            if in_speech and speech_parts:
                chunks.put(('final', source_index, utterance_id, start_time, np.concatenate(speech_parts)))
    except Exception as e:
        emit({'type': 'error', 'message': f'{source_name}：{e}'})
    finally:
        if com_owned:
            ctypes.windll.ole32.CoUninitialize()

def transcribe():
    contexts = {}
    try:
        while True:
            item = chunks.get()
            if item is None:
                break
            mode, source_index, utterance_number, stamp, audio = item
            utterance_id = f'{source_index}:{utterance_number}'
            source_name = selected[source_index]['name']
            context = contexts.get(source_index, '')
            prompt = ' '.join(part for part in (hint, context[-250:]) if part) or None
            try:
                segments, _ = model.transcribe(audio, language=language, beam_size=1 if mode == 'preview' else beam, vad_filter=False, condition_on_previous_text=False, initial_prompt=prompt)
                segments = list(segments)
                text = ''.join(segment.text for segment in segments).strip()
                if converter:
                    text = converter.convert(text)
                if not text:
                    if mode == 'final':
                        emit({'type': 'preview_clear', 'id': utterance_id})
                    continue
                moment = stamp + segments[0].start
                t = datetime.datetime.fromtimestamp(moment).strftime('%H:%M:%S')
                emit({'type': 'preview' if mode == 'preview' else 'result', 'id': utterance_id, 'timestamp': t, 'epoch_ms': round(moment * 1000), 'elapsed_ms': max(0, round((moment - session_started) * 1000)), 'text': text, 'source': source_name})
                if mode == 'final':
                    contexts[source_index] = (context + ' ' + text)[-500:]
                if translate:
                    try:
                        translations, _ = model.transcribe(audio, language=language, task='translate', beam_size=1 if mode == 'preview' else beam, vad_filter=False, condition_on_previous_text=False)
                        emit({'type': 'preview_translation' if mode == 'preview' else 'translation', 'id': utterance_id, 'text': ''.join(segment.text for segment in translations).strip()})
                    except Exception as exc:

                        if mode == 'final':
                            emit({'type': 'translation_error', 'id': utterance_id, 'message': str(exc)})
            finally:
                if mode == 'preview':
                    preview_pending[source_index].clear()
    except Exception as e:
        emit({'type': 'error', 'message': str(e)})
        stop.set()
    finally:
        emit({'type': 'finished'})

capture_threads = [threading.Thread(target=capture, args=(index, source), daemon=True) for index, source in enumerate(selected)]
transcribe_thread = threading.Thread(target=transcribe, daemon=True)
transcribe_thread.start()
for thread in capture_threads:
    thread.start()
def finish_capture():
    for thread in capture_threads:
        thread.join()
    chunks.put(None)
threading.Thread(target=finish_capture, daemon=True).start()

for line in sys.stdin:
    try:
        if json.loads(line).get('action') == 'stop':
            stop.set()
            break
    except (ValueError, AttributeError):
        pass
else:
    stop.set()
for thread in capture_threads:
    thread.join(timeout=5)
transcribe_thread.join(timeout=60)
