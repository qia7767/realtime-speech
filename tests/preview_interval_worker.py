"""Reject invalid preview intervals before model loading or audio capture."""
import json
import os
import subprocess
import sys

source=json.dumps([{'kind':'microphone','id':'unused','name':'Unused'}])
env=os.environ.copy();env['WHISPER_MODEL']='not-loaded'
for value in ('0.4','20.1','nan','inf','-inf'):
 args=[sys.executable,'whisper_worker.py',source,'transcribe','zh','simplified','','cpu','int8','1',value]
 run=subprocess.run(args,input='',capture_output=True,text=True,encoding='utf-8',env=env,timeout=15)
 events=[json.loads(line) for line in run.stdout.splitlines()]
 assert any(item.get('type')=='error' and '高级设置无效' in item.get('message','') for item in events),(value,events,run.stderr)
 assert not any(item.get('type')=='ready' for item in events),(value,events)
print('Invalid and non-finite preview intervals rejected before capture')
