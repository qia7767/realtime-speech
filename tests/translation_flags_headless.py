"""Verify the visible language-direction flags using a headless browser."""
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
if not EDGE.is_file():raise SystemExit('Headless Edge is unavailable; translation flag check not run')
html=(ROOT/'web'/'translation.html').read_text(encoding='utf-8')
html=re.sub(r'<script\s+src="[^"]+"\s*></script>','',html)
html=html.replace('<head>','<head><base href="'+(ROOT/'web').as_uri()+'/">',1)
results=queue.Queue()
class Receiver(BaseHTTPRequestHandler):
 def do_POST(self):results.put(json.loads(self.rfile.read(int(self.headers['Content-Length']))));self.send_response(204);self.end_headers()
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),Receiver)
threading.Thread(target=server.serve_forever,daemon=True).start()
bootstrap='''<script>window.testListeners={};window.notifyUser=()=>{};window.__TAURI__={core:{invoke:()=>Promise.resolve()},event:{listen:(n,f)=>{window.testListeners[n]=f;return Promise.resolve()},emit:()=>Promise.resolve()}};</script><script src="traditional-map.js"></script><script src="japanese-map.js"></script><script src="i18n.js"></script><script src="translation-languages.js"></script><script src="translation.js"></script>'''
probe='''<script>window.addEventListener('load',async()=>{await document.fonts.ready;testListeners['translation-state']({payload:{enabled:false,direction:'zh-en',source:'zh',sourceVariant:'zh-Hant'}});testListeners['transcript-sync']({payload:{lines:[{key:'1',time:'00:01',source:'Mic',translation:'Hello',translation_direction:'zh-en',translation_source_variant:'zh-Hant'},{key:'2',time:'00:02',source:'Mic',translation:'你好',translation_direction:'ja-zh',translation_source_variant:'ja'},{key:'3',time:'00:03',source:'Mic',translation:'こんにちは',translation_direction:'yue-ja',translation_source_variant:'yue'}],previews:[]}});const directions=[...document.querySelectorAll('.language-inline-direction')].map(node=>({flags:[...node.querySelectorAll('img')].map(img=>img.getAttribute('src')),text:node.textContent}));const state=[...document.querySelectorAll('#state img')].map(img=>img.getAttribute('src'));const pickers=[...document.querySelectorAll('.translation-picker .language-flag')].map(img=>img.getAttribute('src'));fetch('http://127.0.0.1:PORT/',{method:'POST',body:JSON.stringify({directions,state,pickers})}).catch(()=>{})});</script>'''.replace('PORT',str(server.server_port))
html=html.replace('</body>',bootstrap+probe+'</body>')
with tempfile.TemporaryDirectory(prefix='speech-translation-flags-',ignore_cleanup_errors=True) as temp:
 fixture=Path(temp)/'index.html';fixture.write_text(html,encoding='utf-8')
 command=[str(EDGE),'--headless','--disable-gpu','--disable-web-security','--no-first-run','--disable-extensions','--no-default-browser-check','--window-size=900,800','--user-data-dir='+str(Path(temp)/'profile'),'--virtual-time-budget=3000','--dump-dom',fixture.as_uri()]
 if os.environ.get('SPEECH_TRANSLATION_FLAGS_SCREENSHOT'):command.insert(-1,'--screenshot='+str(Path(os.environ['SPEECH_TRANSLATION_FLAGS_SCREENSHOT']).resolve()))
 process=subprocess.run(command,capture_output=True,timeout=45,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 if process.returncode:raise AssertionError(process.stderr[-1000:])
 result=results.get(timeout=8)
 assert [item['flags'] for item in result['directions']]==[['flags/hk.svg','flags/us.svg'],['flags/jp.svg','flags/cn.svg'],['flags/hk.svg','flags/jp.svg']],result
 assert result['state']==['flags/hk.svg'],result
 assert 'flags/auto.svg' in result['pickers'] and 'flags/jp.svg' in result['pickers'],result
 print('Translation direction, source status and picker flags render correctly')
server.shutdown()
