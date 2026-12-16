import json, os, pathlib, queue, runpy, subprocess, sys, tempfile, threading, time, types, wave
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
if len(sys.argv)>1 and sys.argv[1]=='child':
 import numpy as np
 class Device:
  id='test';name='Test';isloopback=False
  def recorder(self,**kw):return self
  def __enter__(self):return self
  def __exit__(self,*a):pass
  def record(self,numframes):time.sleep(.02);return np.full((numframes,2),.2,dtype=np.float32)
 sound=types.ModuleType('soundcard');sound.all_microphones=lambda **kw:[Device()];sys.modules['soundcard']=sound
 pkg=types.ModuleType('faster_whisper');pkg.__path__=[]
 class Model:
  def __init__(self,*a,**kw):
   with open(os.environ['MODEL_COUNT'],'a') as f:f.write('1')
  def transcribe(self,*a,**kw):return iter([types.SimpleNamespace(text='test',start=0.0)]),None
 pkg.WhisperModel=Model;vad=types.ModuleType('faster_whisper.vad');vad.VadOptions=lambda **kw:None;vad.get_speech_timestamps=lambda x,**kw:[{}]
 sys.modules['faster_whisper']=pkg;sys.modules['faster_whisper.vad']=vad
 sys.argv=['whisper_worker.py','--preload','cpu','int8'];runpy.run_path('whisper_worker.py',run_name='__main__');sys.exit()
with tempfile.TemporaryDirectory() as tmp:
 env=os.environ.copy();env['WHISPER_MODEL']='fake';env['MODEL_COUNT']=str(pathlib.Path(tmp)/'count')
 p=subprocess.Popen([sys.executable,__file__,'child'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',env=env)
 output=queue.Queue();observed=[]
 threading.Thread(target=lambda:[output.put(json.loads(line)) for line in p.stdout],daemon=True).start()
 def wait(kind):
  deadline=time.monotonic()+12
  while time.monotonic()<deadline:
   item=output.get(timeout=max(.1,deadline-time.monotonic()));observed.append(item)
   if item['type']=='error':raise AssertionError(item)
   if item['type']==kind:return item
  raise AssertionError('timeout '+kind)
 def send(obj):p.stdin.write(json.dumps(obj)+'\n');p.stdin.flush()
 wait('model_loaded');assert pathlib.Path(env['MODEL_COUNT']).read_text()=='1'
 sources=json.dumps([{'kind':'microphone','id':'test','name':'Test'}]);send({'action':'start','args':[sources,'transcribe','zh','simplified','','cpu','int8','1','0.5',tmp,'0']})
 wait('ready');wait('capturing');time.sleep(.1);assert not list(pathlib.Path(tmp).glob('*.wav'))
 send({'action':'record','enabled':True});wait('recording_started');time.sleep(.1)
 send({'action':'pause'});wait('paused');wait('recording_stopped');time.sleep(.1)
 send({'action':'resume'});wait('resumed');wait('recording_started');time.sleep(.1)
 send({'action':'record','enabled':False});wait('recording_saved');assert len(list(pathlib.Path(tmp).glob('*.wav')))==1
 send({'action':'record','enabled':True});wait('recording_started');time.sleep(.1);send({'action':'stop'});wait('recording_saved');wait('finished')
 assert len(list(pathlib.Path(tmp).glob('*.wav')))==2
 session2=str(pathlib.Path(tmp)/'session2');send({'action':'start','args':[sources,'transcribe','zh','simplified','','cpu','int8','1','0.5',session2,'1']});wait('ready');wait('capturing');wait('recording_started');send({'action':'shutdown'});p.stdin.close();wait('recording_saved');wait('finished');assert p.wait(timeout=5)==0;assert len(list(pathlib.Path(session2).glob('*.wav')))==1
 assert pathlib.Path(env['MODEL_COUNT']).read_text()=='1'
 with wave.open(str(pathlib.Path(tmp)/'source-01-part-001.wav'),'rb') as f:assert f.getnchannels()==1 and f.getframerate()==16000 and f.getnframes()>0
print('Persistent preload, pause/resume, recording and graceful shutdown OK')
