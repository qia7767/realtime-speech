import json,os,queue,runpy,subprocess,sys,threading,time,types
if len(sys.argv)>1 and sys.argv[1]=='child':
 import numpy as np
 class Device:
  id='test';name='Test';isloopback=False
  def recorder(self,**kw):return self
  def __enter__(self):return self
  def __exit__(self,*a):pass
  def record(self,numframes):
   self.n=getattr(self,'n',0)+1
   if self.n==1400:print(json.dumps({'type':'capture_test_done'}),flush=True)
   time.sleep(.0002)
   return np.full((numframes,2),.2,dtype=np.float32)
 sound=types.ModuleType('soundcard');sound.all_microphones=lambda **kw:[Device()];sys.modules['soundcard']=sound
 pkg=types.ModuleType('faster_whisper');pkg.__path__=[]
 class Model:
  def __init__(self,*a,**kw):pass
  def transcribe(self,*a,**kw):time.sleep(.06);return iter([types.SimpleNamespace(text='result',start=0.0)]),None
 pkg.WhisperModel=Model;vad=types.ModuleType('faster_whisper.vad');vad.VadOptions=lambda **kw:None;vad.get_speech_timestamps=lambda x,**kw:[{}]
 sys.modules['faster_whisper']=pkg;sys.modules['faster_whisper.vad']=vad
 sys.argv=['whisper_worker.py',json.dumps([{'kind':'microphone','id':'test','name':'Test'}]),'transcribe','zh','simplified','','cpu','int8','1','5'];runpy.run_path('whisper_worker.py',run_name='__main__');sys.exit()
env=os.environ.copy();env['WHISPER_MODEL']='fake';p=subprocess.Popen([sys.executable,__file__,'child'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',env=env);rows=[]
try:
 for line in p.stdout:
  row=json.loads(line);rows.append(row)
  if row['type']=='capture_test_done':p.stdin.write('{"action":"stop"}\n');p.stdin.flush()
  if row['type']=='finished':break
 p.stdin.close();assert p.wait(timeout=20)==0
 assert len([x for x in rows if x['type']=='result'])>=35, len([x for x in rows if x['type']=='result'])
 assert not any(x['type']=='error' and '丢弃' in x.get('message','') for x in rows)
 print('More than 30 queued final audio segments processed without dropping')
finally:
 if p.poll() is None:p.kill();p.wait()
