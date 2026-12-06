// Exercise real frontend pages in an isolated headless browser, without desktop control.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'speech-floating-'));
assert.equal(path.dirname(path.resolve(temp)),path.resolve(os.tmpdir()));
assert(path.basename(temp).startsWith('speech-floating-'));
const output=path.join(root,'build/floating-preview');await fs.mkdir(output,{recursive:true});
const browser=spawn(process.env.SPEECH_EDGE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless','--disable-gpu','--no-first-run','--disable-extensions','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+path.join(temp,'profile'),'about:blank'],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let socket;
try{
 let port;
 for(let i=0;i<100;i++){try{port=(await fs.readFile(path.join(temp,'profile/DevToolsActivePort'),'utf8')).split('\n')[0];break}catch{}await sleep(100)}
 assert(port,'Headless Edge did not start');
 const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();
 socket=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})});
 let serial=0;const pending=new Map(),errors=[];
 socket.addEventListener('message',event=>{const message=JSON.parse(event.data),request=pending.get(message.id);if(request){pending.delete(message.id);message.error?request.reject(Error(JSON.stringify(message.error))):request.resolve(message.result)}if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description||message.params.exceptionDetails.text)});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))});
 const evaluate=async expression=>{const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description);return result.result.value};
 await call('Runtime.enable');
 await call('Emulation.setFocusEmulationEnabled',{enabled:true});
 const sample={textScales:{main:100,popout:100,translation:100,history:100},lines:[{key:'demo:1',time:'12:30:03',source:'麦克风 · 示例设备',text:'你好，欢迎使用实时语音识别。',translation:'Hello, welcome to Realtime Speech.',translation_direction:'zh-en'},{key:'demo:2',time:'12:30:08',source:'系统声音 · 示例设备',text:'点击这一行即可复制，也可以选择需要的文字。',translation:'Click a line to copy it, or select just the text you need.',translation_direction:'zh-en'}],previews:[{key:'demo:3',time:'12:30:12',source:'麦克风 · 示例设备',text:'新的语音正在形成预览',translation:'New speech is appearing in the preview',translation_direction:'zh-en'}]};
 const bootstrap=`<script>window.demoHandlers=new Map();window.demoCalls=[];window.__TAURI__={core:{invoke:async(name,args)=>{demoCalls.push({name,args});return name==='list_sources'?{devices:[{id:'demo-mic',kind:'microphone',name:'示例麦克风'}],cuda_available:false}:name==='load_settings'?{uiLanguage:'zh-CN',timeMode:'clock'}:{};}},event:{listen:async(name,fn)=>{const list=demoHandlers.get(name)||[];list.push(fn);demoHandlers.set(name,list);return()=>{}},emit:async(name,payload)=>{if(name==='transcript-request'||name==='translation-request'){for(const fn of demoHandlers.get('translation-state')||[])fn({payload:{enabled:true,source:'zh',sourceVariant:'zh-Hans',direction:'zh-en'}});for(const fn of demoHandlers.get('transcript-sync')||[])fn({payload:${JSON.stringify(sample)}});}else for(const fn of demoHandlers.get(name)||[])fn({payload})}}};</script>`;
 const reports=[];
 async function load(file,width,height){
  let html=await fs.readFile(path.join(root,'web',file),'utf8');html=html.replace('<head>','<head><base href="'+pathToFileURL(path.join(root,'web')).href+'/">'+bootstrap);
  const fixture=path.join(temp,file);await fs.writeFile(fixture,html);
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:pathToFileURL(fixture).href});
  for(let i=0;i<100;i++){if(await evaluate(`document.readyState==='complete'&&${file==='index.html'?"!!window.speechSettings":"document.querySelectorAll('#results .line,#results .row,#records .row').length>=2"}`))break;if(i===99)throw Error('Page did not initialize: '+file);await sleep(80)}
  await evaluate('document.fonts.ready');
 }
 async function screenshot(name){await evaluate("document.querySelectorAll('.toast-dock').forEach(el=>el.replaceChildren())");await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');const result=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await fs.writeFile(path.join(output,name+'.png'),Buffer.from(result.data,'base64'))}
 for(const [file,width,height]of[['transcript.html',680,420],['translation.html',720,540],['history.html',850,500]]){
  await load(file,width,height);
  await evaluate("(()=>{const value=window.SpeechPopupStyle.defaults();for(const fn of demoHandlers.get('popup-style')||[])fn({payload:value})})()");
  if(file==='transcript.html')await evaluate("document.querySelector('#bilingual').click()");
  await screenshot(file.replace('.html',''));
  if(file==='translation.html'){
   await evaluate("for(const fn of demoHandlers.get('translation-state')||[])fn({payload:{enabled:false,source:'zh',sourceVariant:'zh-Hans',direction:'zh-en'}})");
   for(const id of ['translation-source','translation-target']){await evaluate(`document.querySelector('#${id}-trigger').click()`);assert(await evaluate(`(()=>{const menu=document.querySelector('#${id}-menu'),r=menu.getBoundingClientRect(),point=document.elementFromPoint(r.left+r.width/2,r.top+40);return !menu.hidden&&menu.contains(point)})()`),'Translation menu clipped: '+id);await evaluate(`document.querySelector('#${id}-trigger').click()`)}
  }
  for(const lang of['zh-CN','zh-TW','en','ja'])for(const [w,h,scale]of[[width,height,100],[file==='transcript.html'?320:file==='translation.html'?420:540,320,200]]){
   await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
   await evaluate(`(()=>{window.i18n.set('${lang}',false);const box=document.querySelector('#results,#records');box.style.setProperty('--transcript-scale',${scale/100});box.style.setProperty('--translation-scale',${scale/100});box.style.setProperty('--history-scale',${scale/100});})()`);
   const data=await evaluate(`JSON.stringify({page:'${file}',lang:document.documentElement.lang,width:innerWidth,scroll:document.documentElement.scrollWidth,controls:[...document.querySelectorAll('.popup-toolbar button')].filter(el=>el.getClientRects().length).map(el=>{const r=el.getBoundingClientRect();return {id:el.id,inside:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight}}),reading:document.querySelector('#results,#records').getBoundingClientRect().toJSON()})`);
   const cluster=await evaluate("JSON.stringify(['window-minimize','window-maximize','window-close'].map(id=>document.getElementById(id).getBoundingClientRect().toJSON()))");const [min,max,close]=JSON.parse(cluster);assert(Math.abs(min.top-close.top)<1&&Math.abs(max.top-close.top)<1,'Window buttons wrapped: '+cluster);assert(Math.abs(min.right+3-max.left)<1&&Math.abs(max.right+3-close.left)<1,'Window controls out of order: '+cluster);
   const m=JSON.parse(data);assert(m.scroll<=m.width+1,JSON.stringify(m));assert(m.controls.every(x=>x.inside),JSON.stringify(m));assert(m.reading.height>=80&&m.reading.bottom<=h,JSON.stringify(m));reports.push(m);
  }
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await evaluate("window.i18n.set('zh-CN',false);document.querySelector('[data-style-control=metadata]').click()");
  assert.equal(await evaluate("document.body.dataset.showMetadata"),'false');
  assert(await evaluate("[...document.querySelectorAll('.time,.source,.meta,.preview-meta')].every(el=>getComputedStyle(el).display==='none')"));
  await evaluate("window.speechTextZoom.set(100);window.speechTextZoom.flush();document.dispatchEvent(new WheelEvent('wheel',{ctrlKey:true,deltaY:-120,bubbles:true,cancelable:true}))");await sleep(110);
  assert.equal(await evaluate("window.speechTextZoom.get()"),110);
  await evaluate("window.speechTextZoom.set(200);document.dispatchEvent(new WheelEvent('wheel',{ctrlKey:true,deltaY:-120,bubbles:true,cancelable:true}))");await sleep(110);assert.equal(await evaluate('window.speechTextZoom.get()'),200);
  await evaluate("window.speechTextZoom.set(100)");
  await evaluate(`(()=>{const S=window.SpeechPopupStyle,value=S.defaults();value['${file.replace('.html','')}']=S.preset('${file.replace('.html','')}','transparent');for(const fn of demoHandlers.get('popup-style')||[])fn({payload:value})})()`);
  assert.equal(await evaluate('document.body.dataset.immersive'),'true');
  assert(await evaluate("(()=>{const rgba=x=>getComputedStyle(x).backgroundColor;return rgba(document.body)==='rgba(255, 255, 255, 0)'&&[...document.querySelectorAll('.line,.translation,.row,.preview')].every(el=>rgba(el).endsWith(', 0)'))})()"));
  await screenshot('transparent-'+file.replace('.html',''));
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");assert.equal(await evaluate('document.body.dataset.immersive'),'false');
 }
 await load('index.html',960,760);await evaluate("document.querySelector('#open-settings').click()");
 await screenshot('settings-recognition');
 for(const lang of['zh-CN','zh-TW','en','ja'])for(const page of['recognition','translation','windows','recording','general']){
  await evaluate(`window.i18n.set('${lang}',false);window.speechSettings.select('${page}')`);
  const m=await evaluate(`JSON.stringify({lang:document.documentElement.lang,page:'${page}',active:[...document.querySelectorAll('.settings-tab[aria-selected=true]')].map(x=>x.dataset.settingsPage),panels:[...document.querySelectorAll('.settings-panel')].filter(x=>!x.hidden).map(x=>x.id),visible:[...document.querySelectorAll('#settings-panel-${page} input,#settings-panel-${page} select')].filter(x=>!x.hidden&&x.getClientRects().length&&!x.closest('.appearance-table-host')).every(x=>{const r=x.getBoundingClientRect(),body=document.querySelector('#settings-dialog .modal-body').getBoundingClientRect();return r.left>=body.left&&r.right<=body.right+1})})`);
  const r=JSON.parse(m);assert.deepEqual(r.active,[page]);assert.deepEqual(r.panels,['settings-panel-'+page]);assert(r.visible,m);reports.push(r);
 }
 await evaluate("window.i18n.set('zh-CN',false);window.speechSettings.select('windows')");await screenshot('settings-windows');
 await evaluate("(()=>{const box=document.querySelector('#settings-dialog .modal-body'),editor=document.querySelector('#popup-style-editor');box.scrollTop=editor.getBoundingClientRect().top-box.getBoundingClientRect().top+box.scrollTop-16})()");await screenshot('settings-appearance');
 await evaluate("document.querySelector('#settings-tab-windows').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))");
 assert.equal(await evaluate("document.querySelector('.settings-tab[aria-selected=true]').dataset.settingsPage"),'recording');
 await evaluate("document.querySelector('#close-settings').click()");assert.equal(await evaluate("document.querySelector('#settings-dialog').open"),false);
 assert.deepEqual(errors,[]);
 await fs.writeFile(path.join(output,'layout-report.json'),JSON.stringify(reports,null,2));
 console.log('PASS: three floating windows at minimum widths and 200% text; five settings pages, four languages, keyboard navigation and close controls');
 console.log('Previews:',output);
}finally{socket?.close();browser.kill();await sleep(250);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:300}).catch(()=>{})}
