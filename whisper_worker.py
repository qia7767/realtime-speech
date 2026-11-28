"""Local Whisper capture worker; JSON lines on stdin/stdout."""
import ctypes
import datetime
import json
import math
import os
import queue
import sys
import threading
import time
import traceback
import wave
from pathlib import Path
if getattr(sys, 'frozen', False):
    # Dispatch resource-tracker / spawn helpers before reading recognition arguments.
    from multiprocessing import freeze_support
    freeze_support()

# Linux: EOF on an inherited pipe tracks the desktop process, even on SIGKILL.
def watch_parent():
    value = os.environ.pop('REALTIME_SPEECH_PARENT_FD', None)
    if sys.platform != 'linux' or value is None:
        return
    fd = int(value)
    os.set_inheritable(fd, False)
    def wait():
        try:
            while os.read(fd, 1):
                pass
        finally:
            os._exit(1)
    threading.Thread(target=wait, daemon=True, name='desktop-lifetime').start()

watch_parent()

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
    if sys.platform != 'win32':
        try:
            return ctranslate2.get_cuda_device_count() > 0
        except (OSError, RuntimeError):
            return False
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

def has_audible_signal(frame):
    # Recording remains untouched; this only gates speech recognition.
    return bool(np.isfinite(frame).all() and np.mean(np.square(frame, dtype=np.float64)) >= 0.0005 ** 2)


def likely_speech_segment(segment):
    # Retain confident quiet speech while rejecting low-confidence silence.
    no_speech = getattr(segment, 'no_speech_prob', None)
    logprob = getattr(segment, 'avg_logprob', None)
    return not (no_speech is not None and logprob is not None and no_speech > 0.6 and logprob < -0.5)


def recent_context(contexts, source_index, stamp):
    previous_end, context = contexts.get(source_index, (0, ''))
    return context if stamp - previous_end <= 15 else ''


def validate_sources(selected):
    if not isinstance(selected, list) or not 1 <= len(selected) <= 8:
        raise ValueError('请选择 1 到 8 个音频来源')
    if any(not isinstance(d, dict) or d.get('kind') not in ('microphone', 'loopback') or not isinstance(d.get('id'), str) or not d['id'] or not isinstance(d.get('name'), str) or not d['name'] for d in selected):
        raise ValueError('音频来源参数无效')
    if len({(d['kind'], d['id']) for d in selected}) != len(selected):
        raise ValueError('音频来源重复')


def sources():
    devices = [{'kind': 'microphone', 'id': d.id, 'name': d.name} for d in sc.all_microphones()]
    loopbacks = [d for d in sc.all_microphones(include_loopback=True) if d.isloopback] if sys.platform == 'linux' else sc.all_speakers()
    devices += [{'kind': 'loopback', 'id': d.id, 'name': d.name} for d in loopbacks]
    return devices

if '--translation-worker' in sys.argv:
    import sentencepiece as spm
    translators = {}
    model_root = Path(sys.executable).resolve().parent.parent / 'models' if getattr(sys, 'frozen', False) else Path(__file__).resolve().parent / 'models'
    for line in sys.stdin:
        try:
            request = json.loads(line)
            direction = request['direction']
            routes = {'en-zh':['en-zh'],'zh-en':['zh-en'],'en-yue':['en-yue'],'yue-en':['yue-en'],
                      'ja-en':['ja-en'],'en-ja':['en-ja'],'ja-zh':['ja-en','en-zh'],
                      'zh-ja':['zh-en','en-ja'],'yue-ja':['yue-en','en-ja'],'ja-yue':['ja-en','en-yue']}
            if direction not in routes: raise ValueError('不支持的翻译方向')
            output = request['text'][:2000]
            for step in routes[direction]:
                model_direction = 'en-zh' if step == 'en-yue' else 'zh-en' if step == 'yue-en' else step
                if model_direction not in translators:
                    model_path = model_root / ('opus-mt-' + model_direction)
                    translator = ctranslate2.Translator(str(model_path), device='cpu', compute_type='int8', intra_threads=2)
                    source_tokenizer = spm.SentencePieceProcessor(model_file=str(model_path / 'source.spm'))
                    target_tokenizer = spm.SentencePieceProcessor(model_file=str(model_path / 'target.spm'))
                    translators[model_direction] = translator, source_tokenizer, target_tokenizer
                translator, source_tokenizer, target_tokenizer = translators[model_direction]
                tokens = source_tokenizer.encode(output, out_type=str)
                if step in ('en-zh', 'en-yue'):
                    tokens.insert(0, '>>yue_Hant<<' if step == 'en-yue' else '>>cmn_Hans<<')
                if step in ('ja-en','en-ja'): tokens.append('</s>')
                result = translator.translate_batch([tokens], beam_size=3, max_decoding_length=256, repetition_penalty=1.1, no_repeat_ngram_size=3)[0]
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

preloaded_model = None
persistent = len(sys.argv) > 1 and sys.argv[1] == '--preload'
if persistent:
    try:
        preload_device, preload_precision = sys.argv[2:4]
        allowed = {'cpu': ('int8', 'float32'), 'cuda': ('float16', 'int8_float16', 'float32')}
        if preload_device not in allowed or preload_precision not in allowed[preload_device]:
            raise ValueError('计算设备或精度无效')
        if preload_device == 'cuda' and not configure_cuda():
            raise RuntimeError('NVIDIA 显卡或 CUDA/cuDNN 运行库不可用')
        preloaded_model = WhisperModel(os.environ['WHISPER_MODEL'], device=preload_device, compute_type=preload_precision, local_files_only=True)
        emit({'type': 'model_loaded'})
    except Exception as e:
        emit({'type': 'error', 'message': str(e)})
        sys.exit(1)

commands = queue.Queue()
def read_commands():
    for line in sys.stdin:
        try:
            value = json.loads(line)
            if isinstance(value, dict): commands.put(value)
        except (ValueError, AttributeError):
            pass
    commands.put({'action': 'shutdown'})
threading.Thread(target=read_commands, daemon=True).start()

def run_session(args):
    global preloaded_model
    sys.argv = [sys.argv[0], *args]
    try:
        selected = json.loads(sys.argv[1])
        validate_sources(selected)
        translate = len(sys.argv) > 2 and sys.argv[2] == 'translate'
        language = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] in ('zh', 'yue', 'en', 'ja') else None
        script = sys.argv[4] if len(sys.argv) > 4 and sys.argv[4] in ('simplified', 'traditional', 'original') else 'simplified'
        hint = sys.argv[5][:500] if len(sys.argv) > 5 else ''
        device = sys.argv[6] if len(sys.argv) > 6 else 'cpu'
        precision = sys.argv[7] if len(sys.argv) > 7 else 'int8'
        beam = int(sys.argv[8]) if len(sys.argv) > 8 else 1
        interval = float(sys.argv[9]) if len(sys.argv) > 9 else 2
        recording_dir = sys.argv[10] if len(sys.argv) > 10 else ''
        initially_recording = len(sys.argv) > 11 and sys.argv[11] == '1'
        allowed = {'cpu': ('int8', 'float32'), 'cuda': ('float16', 'int8_float16', 'float32')}
        if device not in allowed or precision not in allowed[device] or beam not in (1, 3, 5) or not math.isfinite(interval) or not 0.5 <= interval <= 20:
            raise ValueError('高级设置无效')
        if preloaded_model is None and device == 'cuda' and not configure_cuda():
            raise RuntimeError('NVIDIA 显卡或 CUDA/cuDNN 运行库不可用，请选择 CPU 或检查驱动')
        converter = OpenCC('t2s' if script == 'simplified' else 's2t') if script != 'original' else None
        model = preloaded_model or WhisperModel(os.environ['WHISPER_MODEL'], device=device, compute_type=precision, local_files_only=True)
        emit({'type': 'ready'})
    except Exception as e:
        traceback.print_exc(file=sys.stderr)
        emit({'type': 'error', 'message': str(e)})
        emit({'type': 'finished'})
        return

    session_started = time.time()
    stop = threading.Event()
    paused = threading.Event()
    recording_enabled = threading.Event()
    if initially_recording: recording_enabled.set()
    recording_lock = threading.Lock()
    # Keep final segments even when inference is slower than capture.
    chunks = queue.Queue()
    preview_pending = [threading.Event() for _ in selected]

    def capture(source_index, source, source_stop):
        kind, device_id, source_name = source["kind"], source["id"], source["name"]
        pending = preview_pending[source_index]
        # WASAPI's COM initialization is per-thread.
        result = ctypes.windll.ole32.CoInitializeEx(None, 0) if sys.platform == 'win32' else None
        com_owned = result in (0, 1)
        wav = None
        recording_path = None
        recorded_frames = 0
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
            part = 0
            was_writing = False
            def close_recording():
                nonlocal wav, recording_path, recorded_frames, was_writing
                if not wav: return
                try:
                    wav.close()
                    if recorded_frames: emit({'type': 'recording_saved', 'source': source_name, 'source_index': source_index, 'path': recording_path})
                except Exception as exc:
                    emit({'type': 'error', 'message': f'{source_name}：录音保存失败：{exc}'})
                finally:
                    wav = None
                    recorded_frames = 0
                    if was_writing: emit({'type': 'recording_stopped', 'source_index': source_index})
                    was_writing = False
            with device.recorder(samplerate=rate, channels=2, blocksize=frame_samples) as recorder:
                emit({'type': 'capturing', 'source': source_name, 'source_index': source_index})
                while not stop.is_set() and not source_stop.is_set():
                    frame = np.asarray(recorder.record(numframes=frame_samples), dtype=np.float32)
                    if frame.ndim == 2:
                        frame = frame.mean(axis=1)
                    if not len(frame):
                        continue
                    should_record = bool(recording_dir) and recording_enabled.is_set() and not paused.is_set() and not stop.is_set()
                    if should_record and not wav:
                        try:
                            with recording_lock:
                                target = Path(recording_dir)
                                target.mkdir(parents=True, exist_ok=True)
                                manifest = target / 'sources.json'
                                manifest.write_text(json.dumps({'sources': [{'index': i+1, 'name': x['name'], 'kind': x['kind']} for i, x in enumerate(selected)]}, ensure_ascii=False, indent=2), encoding='utf-8')
                            part += 1
                            recording_path = str(target / f'source-{source_index + 1:02d}-part-{part:03d}.wav')
                            wav = wave.open(recording_path, 'wb')
                            wav.setnchannels(1); wav.setsampwidth(2); wav.setframerate(rate)
                            was_writing = True
                            emit({'type': 'recording_started', 'source_index': source_index})
                        except Exception as exc:
                            if wav:
                                try: wav.close()
                                except Exception: pass
                            wav = None
                            recording_enabled.clear()
                            emit({'type': 'error', 'message': f'{source_name}：无法开始录音：{exc}'})
                    elif should_record and wav and not was_writing:
                        was_writing = True
                        emit({'type': 'recording_started', 'source_index': source_index})
                    elif not should_record and wav and not recording_enabled.is_set():
                        close_recording()
                    elif not should_record and wav and was_writing:
                        was_writing = False
                        emit({'type': 'recording_stopped', 'source_index': source_index})
                    if wav and should_record:
                        try:
                            wav.writeframesraw((np.clip(frame, -1, 1) * 32767).astype('<i2').tobytes())
                            recorded_frames += len(frame)
                        except Exception as exc:
                            try: wav.close()
                            except Exception: pass
                            wav = None
                            was_writing = False
                            emit({'type': 'recording_stopped', 'source_index': source_index})
                            emit({'type': 'error', 'message': f'{source_name}：录音保存失败：{exc}'})
                    if paused.is_set():
                        if in_speech and speech_parts:
                            chunks.put(('final', source_index, utterance_id, start_time, np.concatenate(speech_parts)))
                        in_speech, speech_parts, pre_roll, silent = False, [], [], 0
                        continue
                    found = has_audible_signal(frame) and bool(get_speech_timestamps(frame, vad_options=options, sampling_rate=rate))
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
                            backlog = chunks.qsize()
                            if backlog >= 20 and backlog % 20 == 0: emit({'type': 'backlog', 'count': backlog})
                        except queue.Full:
                            emit({'type': 'error', 'message': f'{source_name}：识别速度跟不上录音，已丢弃一段语音'})
                        in_speech, speech_parts, pre_roll, silent = False, [], [], 0
                if in_speech and speech_parts:
                    chunks.put(('final', source_index, utterance_id, start_time, np.concatenate(speech_parts)))
        except Exception as e:
            emit({'type': 'source_failed', 'source_index': source_index, 'kind': kind, 'id': device_id, 'source': source_name, 'message': str(e)})
        finally:
            if wav:
                close_recording()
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
                # Do not prime unrelated speech with text from a long silence ago.
                context = recent_context(contexts, source_index, stamp)
                prompt = ' '.join(part for part in (hint, context[-250:]) if part) or None
                try:
                    segments, _ = model.transcribe(audio, language=language, beam_size=1 if mode == 'preview' else beam, vad_filter=False, condition_on_previous_text=False, initial_prompt=prompt)
                    segments = [segment for segment in segments if likely_speech_segment(segment)]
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
                        contexts[source_index] = (stamp + len(audio) / 16000, (context + ' ' + text).strip()[-500:])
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
            traceback.print_exc(file=sys.stderr)
            emit({'type': 'error', 'message': str(e)})
            stop.set()
        finally:
            pass

    capture_threads = []
    active_sources = {}
    retiring_sources = {}
    def start_source(index, source):
        key = (source['kind'], source['id'])
        prior = retiring_sources.pop(key, None)
        if prior and prior.is_alive():
            prior.join(timeout=2)
            if prior.is_alive():
                retiring_sources[key] = prior
                emit({'type': 'source_failed', 'source_index': index, 'kind': key[0], 'id': key[1], 'source': source['name'], 'message': '音频设备仍在停止，请稍后重试'})
                return
        source_stop = threading.Event()
        thread = threading.Thread(target=capture, args=(index, source, source_stop), daemon=True)
        capture_threads.append(thread)
        active_sources[key] = (source_stop, thread)
        thread.start()

    transcribe_thread = threading.Thread(target=transcribe, daemon=True)
    transcribe_thread.start()
    for index, source in enumerate(selected):
        start_source(index, source)

    while transcribe_thread.is_alive():
        try:
            command = commands.get(timeout=.1)
        except queue.Empty:
            continue
        action = command.get('action')
        if action in ('stop', 'shutdown'):
            stop.set()
            break
        if action == 'pause':
            paused.set()
            emit({'type': 'paused'})
        elif action == 'resume':
            paused.clear()
            emit({'type': 'resumed'})
        elif action == 'record':
            if command.get('enabled'): recording_enabled.set()
            else: recording_enabled.clear()
        elif action == 'set_sources':
            try:
                desired = command.get('sources')
                validate_sources(desired)
                wanted = {(source['kind'], source['id']): source for source in desired}
                for key, (source_stop, thread) in list(active_sources.items()):
                    if key not in wanted or not thread.is_alive():
                        source_stop.set()
                        retiring_sources[key] = thread
                        del active_sources[key]
                for key, source in wanted.items():
                    if key in active_sources:
                        continue
                    with recording_lock:
                        index = len(selected)
                        selected.append(source)
                        preview_pending.append(threading.Event())
                        if recording_dir and (Path(recording_dir) / 'sources.json').exists():
                            (Path(recording_dir) / 'sources.json').write_text(json.dumps({'sources': [{'index': i+1, 'name': x['name'], 'kind': x['kind']} for i, x in enumerate(selected)]}, ensure_ascii=False, indent=2), encoding='utf-8')
                    start_source(index, source)
            except Exception as exc:
                emit({'type': 'error', 'message': f'更新音频来源失败：{exc}'})
    stop.set()
    for thread in capture_threads:
        thread.join(timeout=5)
    if any(thread.is_alive() for thread in capture_threads):
        emit({'type': 'error', 'message': '音频设备未能及时停止，识别组件将退出'})
        os._exit(1)
    chunks.put(None)
    transcribe_thread.join()
    emit({'type': 'finished'})

if persistent:
    while True:
        request = commands.get()
        if request.get('action') == 'shutdown': break
        if request.get('action') != 'start': continue
        args = request.get('args')
        if not isinstance(args, list) or len(args) not in (9, 10, 11) or any(not isinstance(a, str) for a in args) or args[5:7] != [preload_device, preload_precision]:
            emit({'type': 'error', 'message': '识别启动参数无效'});emit({'type': 'finished'});continue
        run_session(args)
else:
    run_session(sys.argv[1:])
