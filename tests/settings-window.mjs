// Real main and detached settings pages share a mock Tauri event bus in headless Edge.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),temp=await fs.mkdtemp(path.join(os.tmpdir(),'speech-settings-'));
assert.equal(path.dirname(temp),path.resolve(os.tmpdir()));assert(path.basename(temp).startsWith('speech-settings-'));
const mock=`<script>
top.testBus??=new Map();top.savedSettings??={uiLanguage:'zh-CN'};top.calls??=[];
window.__TAURI__={core:{invoke:async(name,args)=>{top.calls.push({name,args});
 if(name==='load_settings')return top.savedSettings;
 if(name==='save_settings'){if(top.failSave)throw Error('Test save failure');top.savedSettings=JSON.parse(JSON.stringify(args.settings));return}
 if(name==='list_fonts')return ['Arial','Microsoft YaHei','Noto Sans CJK SC'];
 if(name==='open_popup_window'){const doc=top.document,id='popout-'+args.kind;if(doc.getElementById(id))return;const frame=doc.createElement('iframe');frame.id=id;frame.src=args.kind+'.html';frame.style.cssText='position:fixed;left:0;top:0;width:850px;height:550px;border:0;z-index:20000';doc.body.append(frame);return}
 if(name==='load_model')setTimeout(()=>{for(const fn of top.testBus.get('model-status')||[])fn({payload:{state:'ready',token:args.token}})},20);
 if(name==='start')setTimeout(()=>{for(const fn of top.testBus.get('recognition')||[])fn({payload:{type:'capturing'}});if(args.record)for(const fn of top.testBus.get('recognition')||[])fn({payload:{type:'recording_started',source_index:0}})},10);
 if(name==='set_recognition_paused'){for(const fn of top.testBus.get('recognition')||[])fn({payload:{type:args.paused?'paused':'resumed'}});if(!args.paused&&top.document.querySelector('#record').getAttribute('aria-pressed')==='true')for(const fn of top.testBus.get('recognition')||[])fn({payload:{type:'recording_started',source_index:0}})}
 if(name==='list_sources')return {devices:[{id:'test',kind:'microphone',name:'Test microphone'}],cuda_available:true};
 if(name==='open_settings_window'){const frame=document.createElement('iframe');frame.id='detached';frame.src='settings.html?page='+args.page;frame.style.cssText='position:fixed;inset:0;width:1240px;height:1000px;border:0;z-index:9999';document.body.append(frame);return}
 if(name==='request_stop'){for(const fn of top.testBus.get('recognition')||[])fn({payload:{type:'finished'}})}
 if(name==='cleanup')return false;return {};
}},event:{listen:async(name,fn)=>{const list=top.testBus.get(name)||[];list.push(fn);top.testBus.set(name,list);return()=>{}},emit:async(name,payload)=>{for(const fn of top.testBus.get(name)||[])fn({payload})}}};
</script>`;
const server=http.createServer(async(req,res)=>{try{const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,'web','.'+pathname);if(!file.startsWith(path.join(root,'web')+path.sep))throw Error('Path');let data=await fs.readFile(file);const type=path.extname(file);if(type==='.html')data=data.toString().replace('<head>','<head>'+mock);res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'})[type]||'application/octet-stream');res.end(data)}catch{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+path.join(temp,'profile'),'about:blank'],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 let port;for(let i=0;i<100;i++){try{port=(await fs.readFile(path.join(temp,'profile/DevToolsActivePort'),'utf8')).split('\n')[0];break}catch{}await sleep(100)}assert(port);
 const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>socket.addEventListener('open',r,{once:true}));
 let serial=0;const pending=new Map(),errors=[];socket.addEventListener('message',event=>{const message=JSON.parse(event.data),request=pending.get(message.id);if(request){pending.delete(message.id);message.error?request.reject(Error(JSON.stringify(message.error))):request.resolve(message.result)}if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description||message.params.exceptionDetails.text)});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))});
 const run=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description);return r.result.value};
 const until=async expression=>{for(let i=0;i<100;i++){if(await run(expression))return;await sleep(50)}throw Error('Timed out: '+expression)};
 await call('Runtime.enable');await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});await call('Emulation.setDeviceMetricsOverride',{width:1300,height:1060,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/index.html`});await until("!!window.settingsBridge&&document.querySelector('#source input')");
 await run("document.querySelector('#open-settings').click();window.speechSettings.select('windows');document.querySelector('#detach-settings').click()");
 await until("document.querySelector('#detached')?.contentWindow.popupStyleEditor&&!document.querySelector('#detached').contentDocument.querySelector('#settings-dialog').inert");
 await run("window.child=document.querySelector('#detached').contentWindow;window.form=child.document;window.edit=(id,value,type='change')=>{const el=form.getElementById(id);el.value=value;el.dispatchEvent(new child.Event(type,{bubbles:true}))}");
 assert.equal(await run("document.querySelector('#settings-dialog').open"),false);
 assert.equal(await run("form.querySelector('.settings-tab[aria-selected=true]').dataset.settingsPage"),'windows');
 assert.equal(await run("form.querySelectorAll('#settings-title,#open-settings,#open-help').length"),0);
 await run("child.speechSettings.select('recognition');edit('model','tiny');edit('interval','0.5');edit('context','First hint','input');edit('context','Final hint','input')");await sleep(650);
 assert.equal(await run("document.querySelector('#context').value"),'Final hint');assert.equal(await run('top.savedSettings.context'),'Final hint');assert.equal(await run('top.savedSettings.modelSettings.tiny.interval'),'0.5');
 await run("edit('text-scale-popout-number','145')");await sleep(100);assert.equal(await run("document.querySelector('#text-scale-popout-number').value"),'145');
 await run("document.querySelector('#text-scale-popout-number').value='120';document.querySelector('#text-scale-popout-number').dispatchEvent(new Event('change'))");await until("form.querySelector('#text-scale-popout-number').value==='120'");
 await run("child.speechSettings.select('windows');(()=>{const body=form.querySelector('.modal-body'),table=form.querySelector('.appearance-table'),preview=form.querySelector('.appearance-preview');body.scrollTop+=table.getBoundingClientRect().top-body.getBoundingClientRect().top-preview.offsetHeight-15})()");await sleep(100);
 await until("!!form.querySelector('.appearance-preview-host').style.height");
 for(let i=0;i<2;i++){await run("(()=>{const body=form.querySelector('.modal-body'),row=form.querySelector('tr[data-control=drag]'),preview=form.querySelector('.appearance-preview');body.scrollTop+=row.getBoundingClientRect().top-preview.getBoundingClientRect().bottom-20})()");await sleep(60)}
 await run("window.dragEvents=[];for(const type of ['pointerdown','pointermove','pointerup','lostpointercapture'])form.addEventListener(type,e=>dragEvents.push({type,target:e.target.closest?.('tr')?.dataset.control||e.target.tagName,y:e.clientY}),true)");
 const dragPoints=await run("JSON.stringify((()=>{const a=form.querySelector('tr[data-control=drag] .appearance-grip').getBoundingClientRect(),b=form.querySelector('tr[data-control=capture-toggle]').getBoundingClientRect();return {x:a.left+a.width/2,y:a.top+a.height/2,toX:a.left+a.width/2,toY:b.top+b.height*.8}})())");
 const point=JSON.parse(dragPoints);await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y});await call('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',buttons:1,clickCount:1});for(let i=1;i<=8;i++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x+(point.toX-point.x)*i/8,y:point.y+(point.toY-point.y)*i/8,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.toX,y:point.toY,button:'left',buttons:0,clickCount:1});
 assert.equal(await run('child.popupStyleEditor.values().styles.transcript.controls[0].id'),'capture-toggle',await run('JSON.stringify({events:dragEvents,point:'+dragPoints+'})'));
 await run("document.querySelector('#detached').style.width='760px'");await sleep(80);
 for(let i=0;i<2;i++){await run("(()=>{const body=form.querySelector('.modal-body'),row=form.querySelector('tr[data-control=capture-toggle]'),preview=form.querySelector('.appearance-preview');body.scrollTop+=row.getBoundingClientRect().top-preview.getBoundingClientRect().bottom-20})()");await sleep(60)}
 assert(await run("(()=>{const table=form.querySelector('.appearance-table-host');return table.scrollWidth>table.clientWidth})()"));
 const wheel=JSON.parse(await run("JSON.stringify((()=>{const r=form.querySelector('tr[data-control=capture-toggle]').getBoundingClientRect();return {x:r.left+110,y:r.top+r.height/2,before:form.querySelector('.modal-body').scrollTop}})())"));
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:wheel.x,y:wheel.y});await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:wheel.x,y:wheel.y,deltaX:0,deltaY:180});await until(`form.querySelector('.modal-body').scrollTop>${wheel.before}+20`);
 assert(await run("(()=>{const label=form.querySelector('.appearance-control-name');return label.children[1].classList.contains('appearance-control-symbol')&&label.children[2].tagName==='SPAN'})()"));
 await run("(()=>{const width=form.querySelector('.appearance-preview-heading input');width.value='1800';width.dispatchEvent(new child.Event('input'))})()");await sleep(100);
 assert(await run("(()=>{const host=form.querySelector('.appearance-preview-host'),frame=host.querySelector('iframe'),a=host.getBoundingClientRect(),b=frame.getBoundingClientRect();return Math.abs(a.bottom-b.bottom)<1&&Math.abs(a.right-b.right)<1&&child.getComputedStyle(host).backgroundImage==='none'})()"));
 await run("document.querySelector('#detached').style.width='1240px';(()=>{const width=form.querySelector('.appearance-preview-heading input');width.value='680';width.dispatchEvent(new child.Event('input'))})()");await sleep(80);
 await run("child.speechSettings.select('windows');window.styleInput=(side,key,value)=>{const e=form.querySelector('.appearance-fields[data-side='+side+'] [data-field='+key+']');e.value=value;e.dispatchEvent(new child.Event('input'));e.dispatchEvent(new child.Event('change'))};styleInput('window','background','#fffaed');styleInput('window','border','#d9cba9')");await sleep(100);
 assert.equal(await run('window.getPopupStyles().styles.transcript.background'),'#ffffff');assert(await run('child.popupStyleEditor.isDirty()'));
 await until("!!form.querySelector('.appearance-preview-frame').contentDocument?.querySelector('.popup-toolbar')");
 assert.equal(await run("form.querySelector('.appearance-preview-frame').contentDocument.body.style.getPropertyValue('--popup-background')"),'rgba(255,250,237,1)');
 await run("(()=>{const row=form.querySelector('tr[data-control=bilingual]'),width=row.querySelector('input[type=number]'),align=row.querySelector('select');width.value='125';width.dispatchEvent(new child.Event('input'));width.dispatchEvent(new child.Event('change'));align.value='left';align.dispatchEvent(new child.Event('change'))})()");await sleep(60);
 assert.equal(await run("form.querySelector('.appearance-preview-frame').contentDocument.querySelector('[data-style-control=bilingual]').style.width"),'125px');
 assert.equal(await run("form.querySelector('.appearance-preview-frame').contentDocument.querySelector('[data-style-control=bilingual]').dataset.align"),'left');
 assert(await run("[...form.querySelectorAll('[data-style-field=font] option')].some(o=>o.value==='Microsoft YaHei')"));
 await run("form.querySelector('[data-action=undo]').click();form.querySelector('[data-action=undo]').click()");
 await run("form.querySelector('[data-action=undo]').click()");assert.equal(await run('child.popupStyleEditor.values().styles.transcript.border'),'#dce5ef');await run("form.querySelector('[data-action=redo]').click()");
 await run("form.querySelector('[data-preset-action=new]').click()");await until("!!form.querySelector('#appearance-confirm-dialog[open]')");
 await run("const ask=form.querySelector('#appearance-confirm-dialog');ask.querySelector('input').value='Reading';ask.querySelector('form').requestSubmit(ask.querySelector('button[value=confirm]'))");await sleep(60);
 await run("form.querySelector('[data-action=save]').click()");await until("!child.popupStyleEditor.isDirty()");assert.equal(await run('top.savedSettings.popupStylePresets[0].name'),'Reading');assert.equal(await run('top.savedSettings.popupStyles.transcript.background'),'#fffaed');
 await run("styleInput('window','background','#edf6ff');top.failSave=true;form.querySelector('[data-action=save]').click()");await until("!form.querySelector('#popup-style-editor').inert");assert(await run('child.popupStyleEditor.isDirty()'));assert.equal(await run('window.getPopupStyles().styles.transcript.background'),'#fffaed');await run('top.failSave=false');
 await run("form.querySelector('[data-action=save]').click()");await until("!child.popupStyleEditor.isDirty()");assert.equal(await run('top.savedSettings.popupStyles.transcript.background'),'#edf6ff');
 await run(`(()=>{const input=form.querySelector('#appearance-import'),file=new child.File([JSON.stringify({format:'realtime-speech-popup-style',version:1,kind:'transcript',style:{background:'#eeeeee',source:{size:21}}})],'reading.json',{type:'application/json'});Object.defineProperty(input,'files',{configurable:true,value:[file]});input.dispatchEvent(new child.Event('change'))})()`);
 await until("child.popupStyleEditor.values().styles.transcript.source.size===21");assert.equal(await run('window.getPopupStyles().styles.transcript.source.size'),14);await run("form.querySelector('[data-action=save]').click()");await until('!child.popupStyleEditor.isDirty()');
 await run("form.querySelector('[data-preset-action=export]').click()");await sleep(60);assert(await run("top.calls.some(c=>c.name==='save_export'&&JSON.parse(c.args.content).version===2)"));
 await run("edit('appearance-preset','transparent')");assert.equal(await run('child.popupStyleEditor.values().styles.transcript.backgroundOpacity'),0);assert.equal(await run('child.popupStyleEditor.values().styles.transcript.source.borderOpacity'),0);
 await run("form.querySelector('[data-action=save]').click()");await until('!child.popupStyleEditor.isDirty()');assert.equal(await run('top.savedSettings.popupStyles.transcript.immersiveDefault'),true);
 await run("(()=>{const S=child.SpeechPopupStyle,value=S.clean({transcript:{background:'invalid',backgroundOpacity:-10,source:{size:10000},controls:[{id:'close',visible:false},{id:'bilingual',visible:false},{id:'bilingual',visible:true}]}}).transcript;if(value.background!=='#ffffff'||value.backgroundOpacity!==0||value.source.size!==200||value.controls.filter(c=>c.id==='bilingual').length!==1||!value.controls.find(c=>c.id==='close').visible)throw Error('Style validation failed')})()");
 await run("document.querySelector('#start').click()");await until("form.querySelector('#model').disabled");
 const activeModel=await run("document.querySelector('#model').value");await run("edit('model','small')");await sleep(100);assert.equal(await run("document.querySelector('#model').value"),activeModel);assert(await run("form.querySelector('#toastDock').textContent.includes('请停止识别后再修改设置')"));
 await run("document.querySelector('#start').click()");await until("!form.querySelector('#model').disabled");
 for(const lang of ['en','zh-TW','ja','zh-CN']){await run(`child.speechSettings.select('general');edit('ui-language','${lang}')`);await until(`form.documentElement.lang==='${lang}'&&document.documentElement.lang==='${lang}'`);assert(await run("form.documentElement.scrollWidth<=child.innerWidth&&form.querySelector('#settings-dialog .modal-body').getBoundingClientRect().bottom<=child.innerHeight"))}
 await run("child.__TAURI__.event.emit('text-scale-change',{key:'translation',value:140});child.__TAURI__.event.emit('popup-metadata-change',{kind:'transcript',visible:false})");await until('top.savedSettings.textScales.translation===140');assert.equal(await run('top.savedSettings.popupStyles.transcript.showMetadata'),false);
 await run("child.speechSettings.select('windows');edit('appearance-preset','default');window.closePromise=child.beforeWindowClose();void 0");await until("!!form.querySelector('#appearance-confirm-dialog[open]')");await run("(()=>{const ask=form.querySelector('#appearance-confirm-dialog');ask.querySelector('form').requestSubmit(ask.querySelector('button[value=cancel]'))})()");await run('window.closePromise');assert(await run('child.popupStyleEditor.isDirty()'));assert(!await run("top.calls.some(c=>c.name==='close_settings_window')"));
 await run("form.querySelector('.modal-body').scrollTop=0;form.querySelector('#toastDock').replaceChildren()");await sleep(100);
 const image=await call('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width:1240,height:1000,scale:1}});await fs.writeFile(path.join(root,'build/floating-preview/settings-detached.png'),Buffer.from(image.data,'base64'));
 await run("window.__TAURI__.core.invoke('open_popup_window',{kind:'transcript'});void 0");await until("!!document.querySelector('#popout-transcript')?.contentWindow.speechToolbar");await run("window.pop=document.querySelector('#popout-transcript').contentWindow;window.pd=pop.document;window.control=id=>pd.querySelector('[data-style-control='+id+']');pd.dispatchEvent(new pop.KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");await until("!control('capture-toggle').disabled");
 assert.equal(await run("pd.querySelectorAll('.window-title').length"),0);
 assert.equal(await run("control('model-select').querySelectorAll('svg').length"),0);
 assert.equal(await run("control('font').getBoundingClientRect().width"),76);
 assert.equal(await run("child.SpeechPopupStyle.clean({transcript:{toolbarVersion:2,controls:[{id:'font',width:104}]}}).transcript.controls.find(c=>c.id==='font').width"),76);
 assert.equal(await run("child.SpeechPopupStyle.clean({transcript:{toolbarVersion:2,controls:[{id:'font',width:130}]}}).transcript.controls.find(c=>c.id==='font').width"),130);
 await run("control('model-select').querySelector('.speech-select-trigger').click();control('model-select').querySelector('[role=option][data-value=small]').click()");await until("document.querySelector('#model').value==='small'");
 await run("control('model-load').click()");await until("control('model-load').classList.contains('is-loaded')");assert.equal(await run("top.calls.filter(c=>c.name==='load_model').length"),1);
 await run("control('record-audio').click();control('auto-copy').click()");await until("control('record-audio').getAttribute('aria-pressed')==='true'&&control('auto-copy').getAttribute('aria-pressed')==='true'");
 assert(!await run("top.calls.some(c=>c.name==='set_recording')"));await run("control('capture-toggle').click()");await until("control('capture-toggle').classList.contains('is-running')&&control('record-audio').classList.contains('is-recording')");assert(await run("control('model-select').querySelector('select').disabled"));
 assert.equal(await run("control('record-audio').dataset.recordingState"),'recording');assert(await run("control('model-select').querySelector('.speech-select-trigger').disabled"));
 assert(await run("pop.getComputedStyle(control('record-audio').querySelector('svg')).fill!=='none'"));
 assert.equal(await run("pop.getComputedStyle(control('record-audio').querySelector('svg')).animationName"),'transcript-record');
 assert.equal(await run("pop.getComputedStyle(control('record-audio').querySelector('.record-duration')).animationName"),'none');
 assert(await run("parseFloat(pop.getComputedStyle(control('record-audio').querySelector('.record-duration')).fontSize)>=12"));
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});assert.equal(await run("pop.getComputedStyle(control('record-audio').querySelector('svg')).animationName"),'none');await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await run("control('capture-pause').click()");await until("control('capture-pause').getAttribute('aria-pressed')==='true'");assert(!await run("control('record-audio').classList.contains('is-recording')"));assert.equal(await run("control('record-audio').getAttribute('aria-pressed')"),'true');
 assert.equal(await run("control('record-audio').dataset.recordingState"),'paused');assert.equal(await run("pop.getComputedStyle(control('record-audio').querySelector('svg')).animationName"),'none');
 await run("control('capture-pause').click()");await until("control('capture-pause').getAttribute('aria-pressed')==='false'");await run("control('capture-toggle').click()");await until("!control('capture-toggle').classList.contains('is-running')");
 await run("pd.querySelector('#bilingual').click()");await until("pd.querySelector('#bilingual').getAttribute('aria-pressed')==='true'");assert.equal(await run("document.querySelector('#translation-window').getAttribute('aria-pressed')"),'true');assert.equal(await run("document.querySelector('#popout-translation')"),null);assert(!await run("pd.querySelector('#toastDock').textContent.includes('请先在翻译窗口开启翻译')"));
 await run("control('translation-open').click()");await until("!!document.querySelector('#popout-translation')?.contentWindow.speechToolbar");await run("window.td=document.querySelector('#popout-translation').contentDocument");assert.equal(await run("td.querySelectorAll('.window-title').length"),0);assert(await run("!!td.querySelector('#toggle svg')"));
 assert.equal(await run("td.querySelector('[data-style-control=model-select]').querySelectorAll('svg').length"),0);
 assert.equal(await run("td.querySelector('[data-style-control=model-select] .speech-select').className"),await run("control('model-select').querySelector('.speech-select').className"));
 assert.equal(await run("td.querySelector('[data-style-control=language-row]').style.width"),'240px');
 assert.equal(await run("td.querySelector('[data-style-control=drag]').style.order"),'0');
 assert.equal(await run("child.SpeechPopupStyle.clean({translation:{toolbarVersion:2,controls:[{id:'translation-toggle'},{id:'drag',align:'right'},{id:'language-row',width:270}]}}).translation.controls[0].id"),'drag');
 assert.equal(await run("child.SpeechPopupStyle.clean({translation:{toolbarVersion:2,controls:[{id:'language-row',width:320}]}}).translation.controls.find(c=>c.id==='language-row').width"),320);
 assert.equal(await run("child.SpeechPopupStyle.defaults().translation.controls.find(c=>c.id==='font').width"),104);
 await run("td.querySelector('#toggle').click()");await until("td.querySelector('#toggle').getAttribute('aria-pressed')==='false'");await run("(()=>{const select=td.querySelector('#translation-target');select.value='ja';select.dispatchEvent(new Event('change'))})()");await sleep(60);await run("pd.querySelector('#bilingual').click()");await until("pd.querySelector('#bilingual').getAttribute('aria-pressed')==='false'");await run("pd.querySelector('#bilingual').click()");await until("td.querySelector('#toggle').getAttribute('aria-pressed')==='true'");assert(await run("!!td.querySelector('#toggle svg')"));await sleep(450);assert.equal(await run('top.savedSettings.translationDirection'),'zh-ja');
 await call('Emulation.setFocusEmulationEnabled',{enabled:true});await run("pop.focus();control('auto-copy').focus();control('auto-copy').dispatchEvent(new pop.PointerEvent('pointerover',{bubbles:true}))");await until("!!pd.querySelector('#speech-hover-tip:not([hidden])')");assert(!await run("control('auto-copy').hasAttribute('title')"));assert(await run("pd.querySelector('#speech-hover-tip').textContent.length>0"));

 // Import the actual distributable transparent presets and verify their rendered surfaces.
 for(const kind of ['transcript','translation','history']){
  const json=await fs.readFile(path.join(root,'docs/presets','fully-transparent-'+kind+'.json'),'utf8');
  await run(`child.speechSettings.select('windows');child.popupStyleEditor.setKind('${kind}');(()=>{const input=form.querySelector('#appearance-import'),file=new child.File([${JSON.stringify(json)}],'transparent.json',{type:'application/json'});Object.defineProperty(input,'files',{configurable:true,value:[file]});input.dispatchEvent(new child.Event('change'))})()`);
  await until(`child.popupStyleEditor.values().styles['${kind}'].shadow===false&&child.popupStyleEditor.values().styles['${kind}'].backgroundOpacity===0`);
  await until("(()=>{const body=form.querySelector('.appearance-preview-frame').contentDocument?.body;return body?.dataset.popupShadow==='false'&&body.querySelector('.popup-surface')&&child.getComputedStyle(body.querySelector('.popup-surface')).boxShadow==='none'})()");
  assert(await run(`(()=>{const s=child.popupStyleEditor.values().styles['${kind}'];return s.borderOpacity===0&&!s.showMetadata&&s.immersiveDefault&&s.controls.every(c=>c.backgroundOpacity===0&&c.borderOpacity===0)})()`));
 }
 // All selectors, including dynamically generated settings controls, share the rounded menu.
 await run("child.speechSettings.select('general');form.querySelector('#remember-main-window').click();form.querySelector('#remember-popup-windows').click()");await sleep(600);
 assert.equal(await run('top.savedSettings.rememberMainWindow'),false);assert.equal(await run('top.savedSettings.rememberPopupWindows'),false);
 await run("form.querySelector('#reset-popup-windows').click()");await until("top.calls.some(c=>c.name==='reset_window_geometry'&&c.args.kind==='popups')");
 await run("child.speechSettings.select('windows');window.fontSelect=form.querySelector('select[data-style-field=font]');window.fontBox=fontSelect.closest('.speech-select');window.fontInput=fontBox.querySelector('input');fontBox.scrollIntoView({block:'center'});fontInput.focus();fontInput.value='Microsft';fontInput.dispatchEvent(new child.Event('input',{bubbles:true}))");
 await until("!!fontBox.querySelector('[role=option]')");assert.equal(await run("fontBox.querySelector('[role=option]').dataset.value"),'Microsoft YaHei');
 assert(await run("(()=>{const r=fontBox.querySelector('.speech-options').getBoundingClientRect(),hit=form.elementFromPoint(r.left+10,r.top+12);return fontBox.querySelector('.speech-options').contains(hit)&&r.bottom<=child.innerHeight})()"));
 await run("fontInput.dispatchEvent(new child.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}))");assert.equal(await run('fontSelect.value'),'Microsoft YaHei');assert.equal(await run("fontBox.querySelector('.speech-options').hidden"),true);
 await run("fontInput.click()");assert(await run("[...fontBox.querySelectorAll('.speech-option-group')].some(n=>n.textContent==='最近使用的字体')"));assert(await run("fontBox.querySelector('[data-value=\"Microsoft YaHei\"] span').style.fontFamily.includes('Microsoft YaHei')"));
 await run("fontBox.querySelector('.speech-font-remove').click()");assert(!await run("fontBox.querySelector('.speech-font-remove')"));
 await run("fontInput.value='zzzznoavailablefont';fontInput.dispatchEvent(new child.Event('input',{bubbles:true}));fontInput.dispatchEvent(new child.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))");assert.equal(await run('fontSelect.value'),'Microsoft YaHei');assert.equal(await run('fontInput.value'),'Microsoft YaHei');
 assert.equal(await run("[...form.querySelectorAll('select')].filter(el=>!el.hidden&&!el.multiple).length"),0);
 await run("form.querySelector('.appearance-cancel').click()");
 assert.deepEqual(errors,[]);console.log('PASS: pointer drag, settings drafts and rollback, presets, runtime locks, popup recognition/model/recording/clipboard controls, automatic bilingual translation and custom tooltips');
}finally{socket?.close();browser.kill();await new Promise(r=>server.close(r));await sleep(200);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:300}).catch(()=>{})}
