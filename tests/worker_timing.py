import os,sys,types,threading,time,io,json,runpy,subprocess,pathlib
if len(sys.argv)>1 and sys.argv[1]=='child':
 import numpy as np
 class Device:
  id='test';name='Test';isloopback=False
  def recorder(self,**kw):return self
  def __enter__(self):return self
  def __exit__(self,*a):pass
  def record(self,numframes):
   time.sleep(.02);self.n=getattr(self,'n',0)+1
   return np.full((numframes,2), 0.3 if self.n<=5 else 0,dtype=np.float32)
 sound=types.ModuleType('soundcard');sound.all_microphones=lambda **kw:[Device()];sys.modules['soundcard']=sound
 pkg=types.ModuleType('faster_whisper');pkg.__path__=[]
 class Model:
  def __init__(self,*a,**kw):pass
  def transcribe(self,*a,**kw):return iter([types.SimpleNamespace(text='测试',start=0.0)]),None
 pkg.WhisperModel=Model;vad=types.ModuleType('faster_whisper.vad');vad.VadOptions=lambda **kw:None;vad.get_speech_timestamps=lambda x,**kw:[{}] if np.max(x)>.1 else []
 sys.modules['faster_whisper']=pkg;sys.modules['faster_whisper.vad']=vad
 sys.argv=['whisper_worker.py',json.dumps([{'kind':'microphone','id':'test','name':'Test'}]),'transcribe','zh','simplified','','cpu','int8','1','2']
 runpy.run_path('whisper_worker.py',run_name='__main__');sys.exit()
env=os.environ.copy();env['WHISPER_MODEL']='test';p=subprocess.Popen([sys.executable,__file__,'child'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',env=env)
first=json.loads(p.stdout.readline());assert first['type']=='ready'; assert json.loads(p.stdout.readline())['type']=='capturing';rows=[]
while True:
 row=json.loads(p.stdout.readline());rows.append(row)
 if row['type']=='result':break
p.stdin.write('{"action":"stop"}\n');p.stdin.flush();out,err=p.communicate(timeout=15);rows.extend(json.loads(x) for x in out.splitlines());result=next(x for x in rows if x['type']=='result');assert isinstance(result['epoch_ms'],int) and abs(result['epoch_ms']-time.time()*1000)<10000 and result['elapsed_ms']>=0 and result['source']=='Test';assert rows[-1]['type']=='finished';print('Worker emits wall and elapsed timestamps; stop finishes')
