"""Exercise the interface-language flag picker in a separate headless window."""
import json
import os
from pathlib import Path
import queue
import re
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer

ROOT=Path(__file__).resolve().parent.parent
EDGE=Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
if not EDGE.is_file():raise SystemExit('Headless Edge is unavailable; flag picker check not run')
html=(ROOT/'web'/'index.html').read_text(encoding='utf-8')
html=re.sub(r'<script\s+src="[^"]+"\s*></script>','',html)
html=html.replace('<head>','<head><base href="'+(ROOT/'web').as_uri()+'/">',1)
results=queue.Queue()
class Receiver(BaseHTTPRequestHandler):
 def do_POST(self):results.put(json.loads(self.rfile.read(int(self.headers['Content-Length']))));self.send_response(204);self.end_headers()
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Receiver)
threading.Thread(target=server.serve_forever,daemon=True).start()
bootstrap='''<script>window.__TAURI__={event:{emit:()=>Promise.resolve(),listen:()=>Promise.resolve()}};</script><script src="traditional-map.js"></script><script src="japanese-map.js"></script><script src="i18n.js"></script><script src="ui-language-picker.js"></script><script src="settings-tabs.js"></script>'''
probe='''<script>window.addEventListener('load',async()=>{await document.fonts.ready;const dialog=document.querySelector('#settings-dialog'),select=document.querySelector('#ui-language'),trigger=document.querySelector('#ui-language-trigger'),menu=document.querySelector('#ui-language-menu'),flag=document.querySelector('#ui-language-flag'),picker=document.querySelector('#ui-language-picker');select.addEventListener('change',()=>window.i18n.set(select.value,false));dialog.showModal();window.speechSettings.select('general');picker.scrollIntoView({block:'center'});const items=[...menu.querySelectorAll('[role=option]')],choices=[];for(const option of items){trigger.click();option.click();choices.push({value:select.value,flag:flag.getAttribute('src'),name:document.querySelector('#ui-language-current').textContent,tray:[...document.querySelector('#close-behavior').options].map(item=>item.textContent)})}await new Promise(resolve=>setTimeout(resolve,20));trigger.click();const note=document.querySelector('.model-note').textContent;const m=menu.getBoundingClientRect(),d=dialog.querySelector('.modal-body').getBoundingClientRect(),options=[...menu.querySelectorAll('img')].map(img=>({src:img.getAttribute('src'),loaded:img.complete&&img.naturalWidth>0}));const result={choices,options,note,inside:m.top>=d.top&&m.bottom<=d.bottom,open:!menu.hidden};fetch('http://127.0.0.1:PORT/',{method:'POST',body:JSON.stringify(result)}).catch(()=>{})});</script>'''.replace('PORT',str(server.server_port))
html=html.replace('</body>',bootstrap+probe+'</body>')
with tempfile.TemporaryDirectory(prefix='speech-flags-',ignore_cleanup_errors=True) as temp:
 fixture=Path(temp)/'index.html';fixture.write_text(html,encoding='utf-8')
 command=[str(EDGE),'--headless','--disable-gpu','--disable-web-security','--no-first-run','--disable-extensions','--no-default-browser-check','--window-size=1000,900','--user-data-dir='+str(Path(temp)/'profile'),'--virtual-time-budget=3000','--dump-dom',fixture.as_uri()]
 if os.environ.get('SPEECH_FLAGS_SCREENSHOT'):command.insert(-1,'--screenshot='+str(Path(os.environ['SPEECH_FLAGS_SCREENSHOT']).resolve()))
 process=subprocess.run(command,capture_output=True,timeout=45,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 if process.returncode:raise AssertionError(process.stderr[-1000:])
 result=results.get(timeout=8)
 assert [(item['value'],item['flag']) for item in result['choices']]==[('zh-CN','flags/cn.svg'),('zh-TW','flags/hk.svg'),('en','flags/us.svg'),('ja','flags/jp.svg')],result
 assert [item['tray'] for item in result['choices']]==[['最小化到托盘','退出程序'],['最小化到系統匣','退出程式'],['Minimize to tray','Exit application'],['トレイに最小化','アプリを終了']],result
 assert result['inside'] and result['open'] and all(item['loaded'] for item in result['options']),result
 assert '中国語' in result['note'] and '広東語' in result['note'],result
 print('Flag picker opens within settings; all four SVGs load and choices stay synchronized')
server.shutdown()
