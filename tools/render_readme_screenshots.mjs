// Render the actual application pages with synthetic examples in isolated headless Edge.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {pathToFileURL,fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const edge=process.env.SPEECH_EDGE||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'speech-readme-'));
if(path.dirname(path.resolve(temp))!==path.resolve(os.tmpdir())||!path.basename(temp).startsWith('speech-readme-'))throw Error('Unexpected temporary screenshot directory');
const child=spawn(edge,['--headless','--disable-gpu','--no-first-run','--disable-extensions','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+path.join(temp,'profile'),'about:blank'],{windowsHide:true,stdio:'ignore'});
let ws;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try{
 let port;
 for(let i=0;i<100;i++){try{port=(await fs.readFile(path.join(temp,'profile','DevToolsActivePort'),'utf8')).split('\n')[0];break}catch{}await sleep(100)}
 if(!port)throw Error('Headless Edge did not start');
 const tabs=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
 ws=new WebSocket(tabs.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let serial=0;const pending=new Map();
 ws.addEventListener('message',event=>{const msg=JSON.parse(event.data);const entry=pending.get(msg.id);if(entry){pending.delete(msg.id);msg.error?entry.reject(Error(JSON.stringify(msg.error))):entry.resolve(msg.result)}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 const lines=[
  {key:'demo:1',id:'0:1',time:'00:00:03',text:'你好，欢迎使用实时语音识别。',translation:'Hello, welcome to Realtime Speech.',source:'麦克风 · 示例设备'},
  {key:'demo:2',id:'0:2',time:'00:00:07',text:'识别完成后，可以选择记录并导出。',translation:'Once recognition is complete, select records to export.',source:'系统声音 · 示例设备'},
  {key:'demo:3',id:'0:3',time:'00:00:12',text:'程序和模型保存在本地，也可以一起迁移。',translation:'The application and models are stored locally and can be moved together.',source:'麦克风 · 示例设备'}
 ];
 for(const [kind,width,height] of [['main',1040,700],['history',960,510],['appearance',1240,940]]){
  const filename=kind==='history'?'history.html':'index.html';
  const bootstrap=`<script>const demoHandlers=new Map();window.__TAURI__={core:{invoke:async(name)=>name==='list_sources'?{devices:[{id:'demo-mic',kind:'microphone',name:'麦克风阵列（示例设备）'},{id:'demo-speaker',kind:'loopback',name:'扬声器（示例设备）'}],cuda_available:false}:name==='load_settings'?{uiLanguage:'zh-CN',timeMode:'elapsed'}:{}},event:{listen:async(name,fn)=>{const list=demoHandlers.get(name)||[];list.push(fn);demoHandlers.set(name,list);return()=>{}},emit:async(name,payload)=>{if(name==='transcript-request')for(const fn of demoHandlers.get('transcript-sync')||[])fn({payload:{lines:${JSON.stringify(lines)},previews:[]}});else for(const fn of demoHandlers.get(name)||[])fn({payload})}}};</script>`;
  let html=await fs.readFile(path.join(root,'web',filename),'utf8');
  html=html.replace('<head>','<head><base href="'+pathToFileURL(path.join(root,'web')).href+'/">'+bootstrap);
  const fixture=path.join(temp,filename);await fs.writeFile(fixture,html);
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:pathToFileURL(fixture).href});
  for(let i=0;i<100;i++){
   const probe=await call('Runtime.evaluate',{expression:`document.readyState==='complete' && ${kind==='history'?"document.querySelectorAll('#records .row').length===3":"document.querySelectorAll('#source input').length===2"}`,returnByValue:true});
   if(probe.result.value)break;if(i===99)throw Error('Screenshot page did not initialize: '+kind);await sleep(100);
  }
  await call('Runtime.evaluate',{expression:'document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))',awaitPromise:true});
  await call('Runtime.evaluate',{expression:"document.querySelectorAll('.toast-dock').forEach(el=>el.replaceChildren())"});
  const metrics=await call('Runtime.evaluate',{expression:'JSON.stringify({width:innerWidth,height:innerHeight,body:document.body.getBoundingClientRect().toJSON(),scrollWidth:document.documentElement.scrollWidth})',returnByValue:true});
  const m=JSON.parse(metrics.result.value);
  if(m.width!==width||m.height!==height||m.body.width!==width||m.body.height!==height||m.scrollWidth>width)throw Error('Viewport/content mismatch: '+JSON.stringify(m));
  let clip;
  if(kind==='appearance'){
   await call('Runtime.evaluate',{expression:"document.querySelector('#open-settings').click();window.speechSettings.select('windows');(()=>{const select=document.querySelector('#appearance-preset');select.value='paper';select.dispatchEvent(new Event('change'))})()"});
   for(let i=0;i<100;i++){const ready=await call('Runtime.evaluate',{expression:"(()=>{const frame=document.querySelector('.appearance-preview-frame');return frame?.contentDocument?.querySelector('.popup-surface')&&parseFloat(frame.parentElement.style.height)>30})()",returnByValue:true});if(ready.result.value)break;if(i===99)throw Error('Appearance preview did not initialize');await sleep(60)}
   await call('Runtime.evaluate',{expression:'document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))',awaitPromise:true});
   const bounds=await call('Runtime.evaluate',{expression:"JSON.stringify(document.querySelector('#settings-dialog').getBoundingClientRect().toJSON())",returnByValue:true});
   const r=JSON.parse(bounds.result.value);if(r.x<0||r.y<0||r.right>width||r.bottom>height)throw Error('Appearance dialog exceeds viewport');clip={x:r.x,y:r.y,width:r.width,height:r.height,scale:1};
  }
  const screenshot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,...(clip?{clip}:{})});
  await fs.writeFile(path.join(root,'docs/screenshots',kind+'.png'),Buffer.from(screenshot.data,'base64'));
  console.log(kind,width+'x'+height,'captured with matching content bounds');
 }
}finally{
 ws?.close();child.kill();await sleep(250);
 await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:300}).catch(()=>{});
}
