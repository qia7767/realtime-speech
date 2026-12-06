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
 if(name==='save_settings'){top.savedSettings=JSON.parse(JSON.stringify(args.settings));return}
 if(name==='list_sources')return {devices:[{id:'test',kind:'microphone',name:'Test microphone'}],cuda_available:true};
 if(name==='open_settings_window'){const frame=document.createElement('iframe');frame.id='detached';frame.src='settings.html?page='+args.page;frame.style.cssText='position:fixed;inset:0;width:1020px;height:760px;border:0;z-index:9999';document.body.append(frame);return}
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
 await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1100,height:820,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/index.html`});await until("!!window.settingsBridge&&document.querySelector('#source input')");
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
 await run("child.speechSettings.select('windows');const fields=form.querySelectorAll('#popup-style-editor .style-fields input[type=color]');fields[0].value='#fffaed';fields[0].dispatchEvent(new child.Event('input'));fields[1].value='#d9cba9';fields[1].dispatchEvent(new child.Event('input'))");await sleep(150);
 assert.equal(await run('window.getPopupStyles().styles.transcript.background'),'#fffaed');assert.equal(await run('window.getPopupStyles().styles.transcript.border'),'#d9cba9');
 await run("form.querySelector('.style-presets input[type=text]').value='Reading';[...form.querySelectorAll('.style-presets button')].find(b=>b.textContent==='保存预设').click()");await sleep(650);
 assert.equal(await run('top.savedSettings.popupStylePresets[0].name'),'Reading');assert.equal(await run('top.savedSettings.popupStyles.transcript.background'),'#fffaed');
 await run(`(()=>{const input=form.querySelector('.style-presets input[type=file]'),file=new child.File([JSON.stringify({format:'realtime-speech-popup-style',version:1,kind:'transcript',style:{background:'#edf6ff',source:{size:21}}})],'reading.json',{type:'application/json'});Object.defineProperty(input,'files',{configurable:true,value:[file]});input.dispatchEvent(new child.Event('change'))})()`);
 await until("window.getPopupStyles().styles.transcript.background==='#edf6ff'");assert.equal(await run('window.getPopupStyles().styles.transcript.source.size'),21);
 await run("[...form.querySelectorAll('.style-presets button')].find(b=>b.textContent==='导出样式').click()");await sleep(60);assert(await run("top.calls.some(c=>c.name==='save_export'&&JSON.parse(c.args.content).format==='realtime-speech-popup-style')"));
 await run("(()=>{const S=child.SpeechPopupStyle,value=S.clean({transcript:{background:'invalid',backgroundOpacity:-10,source:{size:10000},controls:[{id:'window-close',visible:false},{id:'bilingual',visible:false},{id:'bilingual',visible:true}]}}).transcript;if(value.background!=='#ffffff'||value.backgroundOpacity!==20||value.source.size!==48||value.controls.filter(c=>c.id==='bilingual').length!==1||value.controls.some(c=>c.id==='window-close'))throw Error('Style validation failed')})()");
 await run("document.querySelector('#start').click()");await until("form.querySelector('#model').disabled");
 const activeModel=await run("document.querySelector('#model').value");await run("edit('model','small')");await sleep(100);assert.equal(await run("document.querySelector('#model').value"),activeModel);assert(await run("form.querySelector('#toastDock').textContent.includes('请停止识别后再修改设置')"));
 await run("document.querySelector('#start').click()");await until("!form.querySelector('#model').disabled");
 for(const lang of ['en','zh-TW','ja','zh-CN']){await run(`child.speechSettings.select('general');edit('ui-language','${lang}')`);await until(`form.documentElement.lang==='${lang}'&&document.documentElement.lang==='${lang}'`);assert(await run("form.documentElement.scrollWidth<=child.innerWidth&&form.querySelector('#settings-dialog .modal-body').getBoundingClientRect().bottom<=child.innerHeight"))}
 await run("child.speechSettings.select('windows');form.querySelector('.modal-body').scrollTop=330;form.querySelector('#toastDock').replaceChildren()");await sleep(100);
 const image=await call('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width:1020,height:760,scale:1}});await fs.writeFile(path.join(root,'build/floating-preview/settings-detached.png'),Buffer.from(image.data,'base64'));
 assert.deepEqual(errors,[]);console.log('PASS: detached settings synchronize edits, model parameters, rapid typing, font scales, style presets and four languages; live recognition rejects locked edits');
}finally{socket?.close();browser.kill();await new Promise(r=>server.close(r));await sleep(200);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:300}).catch(()=>{})}
