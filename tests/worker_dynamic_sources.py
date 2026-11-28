"""Exercise source add/remove/re-add while recording and preserving queued speech."""
import json, os, pathlib, queue, runpy, subprocess, sys, tempfile, threading, time, types, wave

if len(sys.argv)>1 and sys.argv[1]=='child':
 import numpy as np
 class Device:
  def __init__(self,id):self.id=id;self.name=id;self.isloopback=False
  def recorder(self,**kwargs):return self
  def __enter__(self):return self
  def __exit__(self,*args):pass
  def record(self,numframes):time.sleep(.03);return np.full((numframes,2),.2,dtype=np.float32)
 sound=types.ModuleType('soundcard');sound.all_microphones=lambda **kwargs:[Device('a'),Device('b')];sys.modules['soundcard']=sound
 package=types.ModuleType('faster_whisper');package.__path__=[]
 class Model:
  def __init__(self,*args,**kwargs):pass
  def transcribe(self,*args,**kwargs):return iter([types.SimpleNamespace(text='speech',start=0.0)]),None
 package.WhisperModel=Model;vad=types.ModuleType('faster_whisper.vad');vad.VadOptions=lambda **kwargs:None;vad.get_speech_timestamps=lambda *args,**kwargs:[{}]
 sys.modules['faster_whisper']=package;sys.modules['faster_whisper.vad']=vad
 sys.argv=['whisper_worker.py','--preload','cpu','int8'];runpy.run_path('whisper_worker.py',run_name='__main__');sys.exit()

def source(id):return {'kind':'microphone','id':id,'name':id.upper()}
with tempfile.TemporaryDirectory() as tmp:
 env=os.environ.copy();env['WHISPER_MODEL']='fake'
 p=subprocess.Popen([sys.executable,__file__,'child'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',env=env)
 output=queue.Queue();observed=[]
 threading.Thread(target=lambda:[output.put(json.loads(line)) for line in p.stdout],daemon=True).start()
 def wait(kind,**fields):
  end=time.monotonic()+12
  while time.monotonic()<end:
   item=output.get(timeout=max(.1,end-time.monotonic()));observed.append(item)
   if item['type']=='error':raise AssertionError(item)
   if item['type']==kind and all(item.get(k)==v for k,v in fields.items()):return item
  raise AssertionError('timeout '+kind)
 def send(obj):p.stdin.write(json.dumps(obj)+'\n');p.stdin.flush()
 try:
  wait('model_loaded');send({'action':'start','args':[json.dumps([source('a')]),'transcribe','zh','simplified','','cpu','int8','1','1.3',tmp,'1']})
  wait('capturing',source='A');wait('recording_started',source_index=0)
  send({'action':'set_sources','sources':[source('a'),source('b')]});wait('capturing',source='B');wait('recording_started',source_index=1)
  send({'action':'set_sources','sources':[source('b')]});wait('recording_saved',source_index=0)
  send({'action':'set_sources','sources':[source('a'),source('b')]});wait('capturing',source='A');wait('recording_started',source_index=2)
  send({'action':'set_sources','sources':[source('a'),source('b'),source('bad')]});wait('source_failed',id='bad')
  send({'action':'pause'});wait('paused');send({'action':'resume'});wait('resumed')
  send({'action':'stop'});wait('finished');p.stdin.close();assert p.wait(timeout=15)==0
  manifest=json.loads((pathlib.Path(tmp)/'sources.json').read_text(encoding='utf-8'));assert [s['name'] for s in manifest['sources']]==['A','B','A','BAD']
  files=list(pathlib.Path(tmp).glob('*.wav'));assert len(files)==3,files
  for file in files:
   with wave.open(str(file),'rb') as f:assert f.getnframes()>0
  assert {x['source'] for x in observed if x['type']=='result'}=={'A','B'}
 finally:
  if p.poll() is None:p.kill();p.wait()
print('Dynamic sources, recording preservation, speech flush and device failure OK')
