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
 async function assertEnglishChrome(page){
  const missing=await evaluate(`(()=>{const result=new Set(),skip='#transcript,#results,#records,#log-content,#context-preview,#context-preset,#source .source-option,script,style,textarea,.speech-font-input';const root=document.body,walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);for(let n=walk.nextNode();n;n=walk.nextNode()){const p=n.parentElement;if(p.closest(skip)||!p.getClientRects().length)continue;const text=n.nodeValue.trim();if(/[\\u3400-\\u9fff]/u.test(text))result.add(text)}for(const el of root.querySelectorAll('[title],[aria-label],[placeholder],[aria-description]')){if(el.closest(skip)||!el.getClientRects().length)continue;for(const key of ['title','aria-label','placeholder','aria-description']){const text=el.getAttribute(key);if(/[\\u3400-\\u9fff]/u.test(text||''))result.add(key+': '+text)}}return [...result]})()`);
  assert.deepEqual(missing,[],'Untranslated interface text in '+page);
 }
 async function load(file,width,height){
  let html=await fs.readFile(path.join(root,'web',file),'utf8');html=html.replace('<head>','<head><base href="'+pathToFileURL(path.join(root,'web')).href+'/">'+bootstrap);
  const fixture=path.join(temp,file);await fs.writeFile(fixture,html);
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:pathToFileURL(fixture).href});
  for(let i=0;i<100;i++){if(await evaluate(`document.readyState==='complete'&&${file==='index.html'?"!!window.speechSettings":"document.querySelectorAll('#results .line,#results .row,#records .row').length>=2"}`))break;if(i===99)throw Error('Page did not initialize: '+file);await sleep(80)}
  await evaluate('document.fonts.ready');
 }
 async function screenshot(name){await evaluate("document.querySelectorAll('.toast-dock').forEach(el=>el.replaceChildren())");await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');const result=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await fs.writeFile(path.join(output,name+'.png'),Buffer.from(result.data,'base64'));return result.data}
 for(const [file,width,height]of[['transcript.html',680,420],['translation.html',720,540],['history.html',850,500]]){
  await load(file,width,height);
  await evaluate("(()=>{const value=window.SpeechPopupStyle.defaults();for(const fn of demoHandlers.get('popup-style')||[])fn({payload:value})})()");
  if(file==='transcript.html')await evaluate("document.querySelector('#bilingual').click()");
  await screenshot(file.replace('.html',''));
  assert(await evaluate("(()=>{const surface=document.querySelector('.popup-surface'),s=getComputedStyle(surface),b=getComputedStyle(document.body);return document.querySelectorAll('.popup-surface').length===1&&b.borderTopWidth==='0px'&&b.backgroundColor==='rgba(0, 0, 0, 0)'&&s.borderTopWidth==='1px'&&s.borderRadius==='9px'&&surface.getBoundingClientRect().width===innerWidth-12&&surface.getBoundingClientRect().left===6})()"),'Popup painted more than one outer frame');
  await evaluate(`(()=>{const value=window.SpeechPopupStyle.defaults();value['${file.replace('.html','')}'].shadow=false;for(const fn of demoHandlers.get('popup-style')||[])fn({payload:value})})()`);
  assert(await evaluate("(()=>{const surface=document.querySelector('.popup-surface'),r=surface.getBoundingClientRect();return r.left===0&&r.width===innerWidth&&getComputedStyle(surface).boxShadow==='none'})()"),'Shadow off left a gutter or shadow');
  await evaluate(`(()=>{const value=window.SpeechPopupStyle.defaults();for(const fn of demoHandlers.get('popup-style')||[])fn({payload:value});document.body.dataset.windowMaximized='true'})()`);
  assert(await evaluate("(()=>{const surface=document.querySelector('.popup-surface'),r=surface.getBoundingClientRect(),s=getComputedStyle(surface);return r.left===0&&r.width===innerWidth&&s.boxShadow==='none'&&s.borderRadius==='0px'})()"),'Maximized window retained floating shadow gutters');
  await evaluate("document.body.dataset.windowMaximized='false'");


  if(file==='translation.html'){
   await evaluate("for(const fn of demoHandlers.get('translation-state')||[])fn({payload:{enabled:false,source:'zh',sourceVariant:'zh-Hans',direction:'zh-en'}})");
   for(const id of ['translation-source','translation-target']){await evaluate(`document.querySelector('#${id}-trigger').click()`);assert(await evaluate(`(()=>{const menu=document.querySelector('#${id}-menu'),r=menu.getBoundingClientRect(),point=document.elementFromPoint(r.left+r.width/2,r.top+40);return !menu.hidden&&menu.contains(point)})()`),'Translation menu clipped: '+id);await evaluate(`document.querySelector('#${id}-trigger').click()`)}
  }
  for(const lang of['zh-CN','zh-TW','en','ja'])for(const [w,h,scale]of[[width,height,100],[file==='transcript.html'?320:file==='translation.html'?420:540,320,200]]){
   await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
   await evaluate(`(()=>{window.i18n.set('${lang}',false);const box=document.querySelector('#results,#records');box.style.setProperty('--transcript-scale',${scale/100});box.style.setProperty('--translation-scale',${scale/100});box.style.setProperty('--history-scale',${scale/100});})()`);
   if(lang==='en')await assertEnglishChrome(file);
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
  await evaluate(`(()=>{const S=window.SpeechPopupStyle,value=S.defaults(),style=S.preset('${file.replace('.html','')}','paper');style.immersiveDefault=true;value['${file.replace('.html','')}']=style;for(const fn of demoHandlers.get('popup-style')||[])fn({payload:value})})()`);
  await call('Emulation.setDefaultBackgroundColorOverride',{color:{r:0,g:0,b:0,a:0}});const png=await screenshot('paper-immersive-'+file.replace('.html',''));
  const pixels=await evaluate(`(async()=>{const picture=new Image();picture.src=${JSON.stringify('data:image/png;base64,'+png)};await picture.decode();const canvas=document.createElement('canvas');canvas.width=picture.width;canvas.height=picture.height;const ctx=canvas.getContext('2d');ctx.drawImage(picture,0,0);const top=ctx.getImageData(0,0,canvas.width,1).data;return {clearTop:Array.from({length:canvas.width},(_,x)=>top[x*4+3]).every(a=>a===0),edge:[...ctx.getImageData(6,Math.floor(canvas.height/2),1,1).data],inside:[...ctx.getImageData(7,Math.floor(canvas.height/2),1,1).data]}})()`);
  assert(pixels.clearTop,'A horizontal stroke was drawn above the rounded surface: '+file);assert.deepEqual(pixels.edge,[222,211,185,255]);assert.deepEqual(pixels.inside,[255,250,240,255]);await call('Emulation.setDefaultBackgroundColorOverride',{});
  for(const opacity of [0,50]){
   await evaluate(`(()=>{const S=window.SpeechPopupStyle,value=S.defaults(),style=S.preset('${file.replace('.html','')}','paper');style.immersiveDefault=true;style.backgroundOpacity=0;style.borderOpacity=${opacity};value['${file.replace('.html','')}']=style;for(const fn of demoHandlers.get('popup-style')||[])fn({payload:value})})()`);
   await call('Emulation.setDefaultBackgroundColorOverride',{color:{r:0,g:0,b:0,a:0}});await screenshot('border-'+opacity+'-'+file.replace('.html',''));await call('Emulation.setDefaultBackgroundColorOverride',{});
  }

  await evaluate(`(()=>{const S=window.SpeechPopupStyle,value=S.defaults();value['${file.replace('.html','')}']=S.preset('${file.replace('.html','')}','transparent');for(const fn of demoHandlers.get('popup-style')||[])fn({payload:value})})()`);
  assert.equal(await evaluate('document.body.dataset.immersive'),'true');
  assert(await evaluate("(()=>{const rgba=x=>getComputedStyle(x).backgroundColor;return rgba(document.querySelector('.popup-surface'))==='rgba(255, 255, 255, 0)'&&[...document.querySelectorAll('.line,.translation,.row,.preview')].every(el=>rgba(el).endsWith(', 0)'))})()"));
  await call('Emulation.setDefaultBackgroundColorOverride',{color:{r:0,g:0,b:0,a:0}});const transparentPng=await screenshot('transparent-'+file.replace('.html',''));
  assert(await evaluate(`(async()=>{const picture=new Image();picture.src=${JSON.stringify('data:image/png;base64,'+transparentPng)};await picture.decode();const canvas=document.createElement('canvas');canvas.width=picture.width;canvas.height=picture.height;const ctx=canvas.getContext('2d');ctx.drawImage(picture,0,0);const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;for(let x=0;x<canvas.width;x++)if(data[x*4+3]||data[((canvas.height-1)*canvas.width+x)*4+3])return false;for(let y=0;y<canvas.height;y++)if(data[(y*canvas.width)*4+3]||data[(y*canvas.width+canvas.width-1)*4+3])return false;return true})()`),'Fully transparent preset retained an edge: '+file);await call('Emulation.setDefaultBackgroundColorOverride',{});
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");assert.equal(await evaluate('document.body.dataset.immersive'),'false');
 }
 await load('index.html',960,700);
 await evaluate("document.querySelector('#source').innerHTML='<div class=source-group>麦克风</div>'+Array.from({length:14},(_,i)=>'<label class=source-option><input type=checkbox><span>很长的音频设备名称 / Microphone array device '+i+'</span></label>').join('');document.querySelector('#transcript').innerHTML=Array.from({length:40},(_,i)=>'<div class=line>识别内容 '+i+'</div>').join('')");
 for(const lang of ['zh-CN','zh-TW','en','ja'])for(const [width,height]of [[960,700],[960,620],[775,456],[650,560],[520,440]]){
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await evaluate(`window.i18n.set('${lang}',false)`);await sleep(40);
  if(lang==='en')await assertEnglishChrome('main');
  const m=JSON.parse(await evaluate("JSON.stringify((()=>{const main=document.querySelector('body>main').getBoundingClientRect(),out=document.querySelector('#transcript'),r=out.getBoundingClientRect(),controls=[...document.querySelectorAll('body>main>.toolbar>button,body>main>.toolbar-options button,#language-trigger,#refresh,body>main>.toolbar-options>.auto,.window-controls>button')].filter(el=>el.getClientRects().length).map(el=>{const b=el.getBoundingClientRect();return {id:el.id,inside:b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth,bottom:b.bottom}});return {width:innerWidth,height:innerHeight,lang:document.documentElement.lang,scrollHeight:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth,output:r.toJSON(),main:main.toJSON(),controls,source:document.querySelector('#source').getBoundingClientRect().toJSON(),outputScroll:out.scrollHeight}})())"));
  assert(m.scrollHeight<=height+1&&m.scrollWidth<=width+1,JSON.stringify(m));assert(m.controls.every(c=>c.inside),JSON.stringify(m));assert(m.output.height>=64&&m.output.bottom<=m.main.bottom-9,JSON.stringify(m));assert(m.controls.every(c=>c.bottom<=m.output.top),JSON.stringify(m));assert(Math.abs(m.main.left-(width-m.main.right))<1&&Math.abs(height-m.main.bottom-6)<1,JSON.stringify(m));assert(m.outputScroll>m.output.height,JSON.stringify(m));reports.push(m);
 }
 await screenshot('main-compact');
 await call('Emulation.setDeviceMetricsOverride',{width:960,height:760,deviceScaleFactor:1,mobile:false});await evaluate("window.i18n.set('zh-CN',false);document.querySelector('#open-settings').click()");
 await evaluate("window.speechSettings.select('windows')");await sleep(180);
 assert(await evaluate("(()=>{const host=document.querySelector('.appearance-preview-host'),r=host.getBoundingClientRect();return r.width>300&&r.height>80&&host.querySelector('iframe').contentDocument.querySelectorAll('.utterance').length===2})()"),'Preview disappeared after opening a previously hidden settings tab');
 for(const language of ['en','zh-TW','ja','zh-CN']){
  await evaluate(`window.speechSettings.select('recognition');window.i18n.set('${language}',false)`);await sleep(40);await evaluate("window.speechSettings.select('windows')");await sleep(100);
  assert(await evaluate("(()=>{const host=document.querySelector('.appearance-preview-host'),r=host.getBoundingClientRect(),frame=host.querySelector('iframe');return r.width>300&&r.height>80&&frame.contentDocument.querySelectorAll('.popup-surface').length===1})()"),'Preview failed after language or tab switch: '+language);
 }
 await evaluate("window.speechSettings.select('recognition')");

 await screenshot('settings-recognition');
 for(const lang of['zh-CN','zh-TW','en','ja'])for(const page of['recognition','translation','windows','recording','general']){
  await evaluate(`window.i18n.set('${lang}',false);window.speechSettings.select('${page}')`);
  if(lang==='en')await assertEnglishChrome('settings-'+page);
  const m=await evaluate(`JSON.stringify({lang:document.documentElement.lang,page:'${page}',active:[...document.querySelectorAll('.settings-tab[aria-selected=true]')].map(x=>x.dataset.settingsPage),panels:[...document.querySelectorAll('.settings-panel')].filter(x=>!x.hidden).map(x=>x.id),visible:[...document.querySelectorAll('#settings-panel-${page} input,#settings-panel-${page} select')].filter(x=>!x.hidden&&x.getClientRects().length&&!x.closest('.appearance-table-host')).every(x=>{const r=x.getBoundingClientRect(),body=document.querySelector('#settings-dialog .modal-body').getBoundingClientRect();return r.left>=body.left&&r.right<=body.right+1})})`);
  const r=JSON.parse(m);assert.deepEqual(r.active,[page]);assert.deepEqual(r.panels,['settings-panel-'+page]);assert(r.visible,m);reports.push(r);
 }
 await evaluate("window.i18n.set('zh-CN',false);window.speechSettings.select('recording')");await screenshot('settings-recording');
 await evaluate("window.i18n.set('zh-CN',false);window.speechSettings.select('windows')");await screenshot('settings-windows');
 await evaluate("(()=>{const box=document.querySelector('#settings-dialog .modal-body'),editor=document.querySelector('#popup-style-editor');box.scrollTop=editor.getBoundingClientRect().top-box.getBoundingClientRect().top+box.scrollTop-16})()");await screenshot('settings-appearance');
 await evaluate("document.querySelector('#settings-tab-windows').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))");
 assert.equal(await evaluate("document.querySelector('.settings-tab[aria-selected=true]').dataset.settingsPage"),'recording');
 await evaluate("document.querySelector('#close-settings').click()");assert.equal(await evaluate("document.querySelector('#settings-dialog').open"),false);
 // The same prompt must be visible above the embedded settings dialog as well.
 await evaluate("(async()=>{const S=window.SpeechPopupStyle;await window.setPopupStyles(S.defaults(),[{kind:'transcript',name:'Main preset',style:S.defaults().transcript}],true);document.querySelector('#open-settings').click();window.speechSettings.select('windows');const select=document.querySelector('#appearance-preset');select.value='saved:0';select.dispatchEvent(new Event('change'));const input=document.querySelector('.appearance-fields[data-side=window] input[data-field=border]');input.value='#abcdef';input.dispatchEvent(new Event('input'));input.dispatchEvent(new Event('change'));document.querySelector('[data-action=save]').click()})()");
 await sleep(100);assert(await evaluate("!!document.querySelector('#style-save-dialog:modal')&&document.querySelectorAll('[data-style-save]').length===3"));
 assert(await evaluate("(()=>{const dialog=document.querySelector('#style-save-dialog'),r=dialog.getBoundingClientRect();return dialog.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})()"),'Save prompt was hidden behind embedded settings');
 await evaluate("window.notifyUser('Keep this toast');document.querySelector('.style-choice-close').click()");await sleep(80);assert(await evaluate("document.querySelector('#settings-dialog').open&&!document.querySelector('#style-save-dialog')&&document.querySelector('#toastDock').isConnected&&window.popupStyleEditor.isDirty()"));
 assert.deepEqual(errors,[]);
 await fs.writeFile(path.join(output,'layout-report.json'),JSON.stringify(reports,null,2));
 console.log('PASS: three floating windows at minimum widths and 200% text; five settings pages, four languages, keyboard navigation and close controls');
 console.log('Previews:',output);
}finally{socket?.close();browser.kill();await sleep(250);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:300}).catch(()=>{})}
