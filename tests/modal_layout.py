"""Check scrollable dialogs and backdrop gestures in a headless browser."""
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
if not EDGE.is_file():raise SystemExit('Headless Edge unavailable; modal check not run')
html=(ROOT/'web'/'index.html').read_text(encoding='utf-8')
html=re.sub(r'<script\s+src="[^"]+"\s*></script>','',html).replace('<head>','<head><base href="'+(ROOT/'web').as_uri()+'/">',1)
results=queue.Queue()
class Receiver(BaseHTTPRequestHandler):
 def do_POST(self):results.put(json.loads(self.rfile.read(int(self.headers['Content-Length']))));self.send_response(204);self.end_headers()
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Receiver);threading.Thread(target=server.serve_forever,daemon=True).start()
bootstrap='''<script>window.__TAURI__={core:{invoke:async name=>name==='list_sources'?{devices:[]}:{}},event:{emit:()=>Promise.resolve(),listen:()=>Promise.resolve()}};</script><script src="traditional-map.js"></script><script src="japanese-map.js"></script><script src="i18n.js"></script><script src="notifications.js"></script><script src="main.js"></script><script src="settings-tabs.js"></script>'''
probe='''<script>window.addEventListener('load',async()=>{await document.fonts.ready;const results=[];for(const kind of ['settings','help']){document.querySelector('#open-'+kind).click();const dialog=document.querySelector('#'+kind+'-dialog'),body=dialog.querySelector('.modal-body'),header=dialog.querySelector('.modal-header'),close=document.querySelector('#close-'+kind),before=header.getBoundingClientRect().top;body.scrollTop=body.scrollHeight;const scrolled=body.scrollTop;const rect=dialog.getBoundingClientRect(),h=header.getBoundingClientRect(),b=body.getBoundingClientRect(),c=close.getBoundingClientRect();body.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:b.left+20,clientY:b.top+20}));const insideKept=dialog.open;dialog.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:rect.left+2,clientY:rect.top+2}));const paddingKept=dialog.open;dialog.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:rect.right+10,clientY:rect.top+20}));const singleKept=dialog.open;close.click();const buttonClosed=!dialog.open;dialog.showModal();dialog.dispatchEvent(new MouseEvent('dblclick',{bubbles:true,clientX:rect.right+10,clientY:rect.top+20}));const backdropClosed=!dialog.open;results.push({kind,insideKept,paddingKept,singleKept,buttonClosed,backdropClosed,headerStayed:Math.abs(h.top-before)<1,closeVisible:c.top>=rect.top&&c.bottom<=rect.bottom,scrollTop:scrolled,radius:getComputedStyle(dialog).borderTopRightRadius,overflow:getComputedStyle(dialog).overflow,scrollInset:rect.right-b.right,bottomInset:rect.bottom-b.bottom})}const dialog=document.querySelector('#settings-dialog');dialog.showModal();dialog.querySelector('.modal-body').scrollTop=99999;window.notifyUser('提示测试');await new Promise(resolve=>setTimeout(resolve,220));const toast=document.querySelector('.toast-dock .toast'),t=toast.getBoundingClientRect(),hit=document.elementFromPoint(t.left+t.width/2,t.top+t.height/2);fetch('http://127.0.0.1:PORT/',{method:'POST',body:JSON.stringify({results,toastVisible:!!hit&&(hit===toast||toast.contains(hit))})}).catch(()=>{})});</script>'''.replace('PORT',str(server.server_port))
html=html.replace('</body>',bootstrap+probe+'</body>')
with tempfile.TemporaryDirectory(prefix='speech-modal-',ignore_cleanup_errors=True) as temp:
 fixture=Path(temp)/'index.html';fixture.write_text(html,encoding='utf-8')
 command=[str(EDGE),'--headless','--disable-gpu','--disable-web-security','--no-first-run','--disable-extensions','--no-default-browser-check','--window-size=960,560','--user-data-dir='+str(Path(temp)/'profile'),'--virtual-time-budget=3000','--dump-dom',fixture.as_uri()]
 # Dialog close events and toast transitions need real animation frames.
 command=[arg for arg in command if not arg.startswith('--virtual-time-budget') and arg!='--dump-dom']
 command.insert(-1,'--remote-debugging-port=0')
 process=subprocess.Popen(command,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 try:result=results.get(timeout=20)
 finally:process.terminate();process.wait(timeout=10)
 for item in result['results']:
  assert all(item[key] for key in ('insideKept','paddingKept','singleKept','buttonClosed','backdropClosed','headerStayed','closeVisible')),item
  assert item['radius']=='12px' and item['overflow']==('clip' if item['kind']=='settings' else 'hidden') and item['scrollInset']>=6 and item['bottomInset']>=6,item
  assert item['scrollTop']>0,item
 assert result['toastVisible'],result
 print('Settings and help keep rounded edges, visible close controls and safe backdrop dismissal')
server.shutdown()
