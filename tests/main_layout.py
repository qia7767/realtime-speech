"""Check the main window layout in a separate, headless Edge process."""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import queue
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer

ROOT=Path(__file__).resolve().parent.parent
EDGE=Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
if not EDGE.is_file():
 raise SystemExit('Headless Edge is unavailable; layout check not run')

html=(ROOT/'web'/'index.html').read_text(encoding='utf-8')
html=re.sub(r'<script\s+src="[^"]+"\s*></script>','',html)
html=html.replace('<head>','<head><base href="'+(ROOT/'web').as_uri()+'/">',1)
devices='<div class="source-group microphone">麦克风</div>'+''.join('<label class="source-option microphone"><input type="checkbox"><span>Microphone array device '+str(i)+'</span></label>' for i in range(4))+'<div class="source-group loopback">系统声音</div>'+''.join('<label class="source-option loopback"><input type="checkbox"><span>System speaker device '+str(i)+'</span></label>' for i in range(5))
html=html.replace('<fieldset id="source" class="source-list" aria-label="音频来源"></fieldset>','<fieldset id="source" class="source-list" aria-label="音频来源">'+devices+'</fieldset>')
bootstrap='''<script>window.__TAURI__={event:{emit:()=>Promise.resolve(),listen:()=>Promise.resolve()}};</script><script src="traditional-map.js"></script><script src="japanese-map.js"></script><script src="i18n.js"></script>'''
results=queue.Queue()
class Receiver(BaseHTTPRequestHandler):
 def do_POST(self):
  results.put(json.loads(self.rfile.read(int(self.headers['Content-Length']))));self.send_response(204);self.end_headers()
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Receiver)
threading.Thread(target=server.serve_forever,daemon=True).start()
probe='''<script>window.addEventListener('load',async()=>{await document.fonts.ready;if(location.hash==='#en')window.i18n.set('en',false);const main=document.querySelector('main').getBoundingClientRect(),title=document.querySelector('.source').getBoundingClientRect(),output=document.querySelector('#transcript').getBoundingClientRect(),source=document.querySelector('#source'),checks=[...document.querySelectorAll('main .toolbar button'),document.querySelector('#time-mode'),document.querySelector('#record'),document.querySelector('#auto')].map(x=>{const r=x.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth});const values={width:innerWidth,height:innerHeight,scrollHeight:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth,mainLeft:main.left,mainRight:innerWidth-main.right,headerHeight:document.querySelector('.window-bar').getBoundingClientRect().height,mainTop:main.top,mainBottom:innerHeight-main.bottom,contentTop:title.top-main.top,contentBottom:main.bottom-output.bottom,outputHeight:output.height,outputBottom:output.bottom,sourceScroll:source.scrollHeight,sourceHeight:source.clientHeight,controlsVisible:checks.every(Boolean)};fetch('http://127.0.0.1:PORT/',{method:'POST',body:JSON.stringify(values)}).catch(()=>{})});</script>'''.replace('PORT',str(server.server_port))
html=html.replace('</body>',bootstrap+probe+'</body>')
with tempfile.TemporaryDirectory(prefix='speech-layout-',ignore_cleanup_errors=True) as temp:
 fixture=Path(temp)/'index.html';fixture.write_text(html,encoding='utf-8')
 for language,size in (('zh','960,800'),('en','960,800'),('zh-small','650,690')):
  command=[str(EDGE),'--headless','--disable-gpu','--disable-web-security','--no-first-run','--disable-extensions','--no-default-browser-check','--window-size='+size,'--force-device-scale-factor=1','--user-data-dir='+str(Path(temp)/('profile-'+language)),'--virtual-time-budget=3000','--dump-dom',fixture.as_uri()+('#en' if language=='en' else '')]
  screenshot_dir=os.environ.get('SPEECH_LAYOUT_SHOT_DIR')
  if screenshot_dir:
   Path(screenshot_dir).mkdir(parents=True,exist_ok=True)
   command.insert(-1,'--screenshot='+str(Path(screenshot_dir).resolve()/(language+'.png')))
  result=subprocess.run(command,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=45,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  if result.returncode:raise AssertionError((language,result.returncode,result.stderr[-1200:]))
  values=results.get(timeout=8)
  if language=='zh-small':
   assert values['scrollWidth']<=values['width']+1 and values['scrollHeight']<=values['height']+1 and values['outputHeight']>=64 and values['outputBottom']<=values['height']-16,values
   print(language,values)
   continue
  assert values['width']>=900 and values['height']>620,values
  assert values['scrollHeight']<=values['height']+1,(language,values)
  assert values['controlsVisible'],(language,values)
  assert values['outputHeight']>=120,(language,values)
  assert abs(values['mainLeft']-values['mainRight'])<=1 and abs(values['mainTop']-values['headerHeight']-values['mainBottom'])<=1,(language,values)
  assert abs(values['contentTop']-values['contentBottom'])<=1,(language,values)
  print(language,values)
server.shutdown()
print('Main window fits with balanced margins in Chinese and English')
