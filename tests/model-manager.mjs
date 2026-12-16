// Real settings documents and the main controller, in an isolated headless browser.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=path.join(root,'build-temp/window-buttons-check');await fs.mkdir(output,{recursive:true});
const temp=await fs.mkdtemp(path.join(output,'browser-'));
const ids=['tiny','base','small','medium','large-v3','large-v3-turbo','en-zh','zh-en','ja-en','en-ja'];
const inventory={root:'E:/Portable/RealtimeSpeech/models',runtimes:[{id:'engine-cpu',device:'cpu',installed:true},{id:'engine-cuda',device:'cuda',installed:true}],models:ids.map((id,i)=>({id,kind:i<6?'recognition':'translation',directory:(i<6?'faster-whisper-':'opus-mt-')+id,status:[1,3,4].includes(i)?'missing':'installed',has_files:![1,3,4].includes(i),bytes:[1,3,4].includes(i)?0:78207726,download_bytes:78207726,files:6,missing:[]}))};
const mock=`<script>
top.testBus??=new Map();top.calls??=[];top.chromeCalls??=[];top.savedSettings??={uiLanguage:'zh-CN',context:'网吧，开店',contextPresets:['网吧，开店']};top.inventory??=${JSON.stringify(inventory)};
// Tauri transports event payloads through serde_json::Value, which reorders keys.
top.transportJSON??=value=>value===undefined?null:JSON.parse(JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item));
window.__TAURI__={core:{invoke:async(name,args)=>{top.calls.push({name,args});
 if(name==='load_settings')return top.savedSettings;
 if(name==='save_settings'){if(top.failSave)throw Error('Save failed');top.savedSettings=structuredClone(args.settings);return}
 if(name==='list_model_inventory'){if(top.failInventory)throw Error('Test read failure');return structuredClone(top.inventory)}
 if(name==='model_download_status')return top.downloadJob||{phase:'idle'};
 if(name==='install_selected_models'){top.downloadJob={model:args.modelIds[0],pending:args.modelIds.slice(1),phase:'downloading',file:'model.bin',threads:args.threads,configured_threads:args.threads,received:39103863,total:78207726,job_id:1+(top.downloadJob?.job_id||0)};for(const fn of top.testBus.get('model-download')||[])fn({payload:top.downloadJob});return {queued:args.modelIds}}
 if(name==='recycle_model_files'){if(args.modelIds.includes(top.nativeWarm))throw '请先卸载所选模型';for(const m of top.inventory.models)if(args.modelIds.includes(m.id))Object.assign(m,{status:'missing',has_files:false,bytes:0});for(const fn of top.testBus.get('models-changed')||[])fn({payload:{models:args.modelIds}});return {models:args.modelIds,recovery:'test/model-trash'}}
 if(name==='unload_model')top.nativeWarm=null;
 if(name==='control_model_download'){if(args.jobId!==top.downloadJob.job_id)throw '下载任务已变化，请重试';top.downloadJob={...top.downloadJob,phase:args.action==='pause'?'paused':args.action==='resume'?'downloading':'cancelled',...(args.action==='cancel'?{pending:[]}:{} )};for(const fn of top.testBus.get('model-download')||[])fn({payload:top.downloadJob});return structuredClone(top.downloadJob)}
 if(name==='cancel_model_download'){top.downloadJob={...top.downloadJob,phase:'cancelled'};for(const fn of top.testBus.get('model-download')||[])fn({payload:top.downloadJob})}
 if(name==='list_fonts')return ['Arial','Microsoft YaHei'];
 if(name==='list_sources')return {devices:[{id:'test',kind:'microphone',name:'Test microphone'}],cuda_available:true};
 if(name==='load_model'){top.nativeWarm=args.modelName;top.pendingModelToken=args.token;if(!top.holdModelReady)setTimeout(()=>{for(const fn of top.testBus.get('model-status')||[])fn({payload:{state:'ready',token:args.token}})},20);}
 if(name==='cleanup')return false;
 if(name==='request_stop')for(const fn of top.testBus.get('recognition')||[])fn({payload:{type:'finished'}});
 if(name==='open_settings_window'){const f=document.createElement('iframe');f.id='detached';f.src='settings.html?page='+args.page;f.style.cssText='position:fixed;inset:0;width:1120px;height:800px;border:0;z-index:9999';document.body.append(f)}
 if(name==='open_popup_window'){const f=document.createElement('iframe');f.id='resize-popup';f.src=args.kind+'.html';f.style.cssText='position:fixed;inset:0;width:720px;height:420px;border:0;z-index:50000';document.body.append(f)}
 return {};
}},event:{listen:async(name,fn)=>{const list=top.testBus.get(name)||[];list.push(fn);top.testBus.set(name,list);return()=>{}},emit:async(name,payload)=>{const transported=top.transportJSON(payload);for(const fn of top.testBus.get(name)||[])fn({payload:transported})}}};
</script>`;
const windowMock=`<script>window.__TAURI__.window={getCurrentWindow:()=>({setTitle:async()=>{},isMaximized:async()=>!!window.testMaximized,onResized:async()=>()=>{},minimize:async()=>{top.chromeCalls.push({action:'minimize'})},toggleMaximize:async()=>{window.testMaximized=!window.testMaximized;top.chromeCalls.push({action:'maximize'})},close:async()=>{top.chromeCalls.push({action:'close'})},startResizeDragging:async direction=>{top.chromeCalls.push({action:'resize',kind:document.body.dataset.popup,direction})}})};</script>`;
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,'web','.'+name);if(!file.startsWith(path.join(root,'web')+path.sep))throw Error('Path');let data=await fs.readFile(file);const ext=path.extname(file);if(ext==='.html')data=data.toString().replace('<head>','<head>'+mock+windowMock);res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'})[ext]||'application/octet-stream');res.end(data)}catch{res.statusCode=404;res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+path.join(temp,'profile'),'about:blank'],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let socket,closeBrowser;
try{
 let port;for(let i=0;i<600;i++){try{port=(await fs.readFile(path.join(temp,'profile/DevToolsActivePort'),'utf8')).split('\n')[0];break}catch{}await sleep(100)}assert(port);
 const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>socket.addEventListener('open',r,{once:true}));
 let serial=0;const pending=new Map(),errors=[];socket.addEventListener('message',event=>{const message=JSON.parse(event.data),request=pending.get(message.id);if(request){pending.delete(message.id);message.error?request.reject(Error(JSON.stringify(message.error))):request.resolve(message.result)}if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description||message.params.exceptionDetails.text)});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}))});
 closeBrowser=()=>call('Browser.close');
 const run=async expression=>{const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description);return result.result.value};
 const until=async expression=>{for(let i=0;i<120;i++){if(await run(expression))return;await sleep(50)}throw Error('Timed out: '+expression)};
 const screenshot=async (name,clip)=>{await run("document.querySelectorAll('#toastDock .toast').forEach(node=>node.remove());document.querySelector('#detached')?.contentDocument.querySelectorAll('#toastDock .toast').forEach(node=>node.remove())");const data=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,...(clip?{clip}:{})});await fs.writeFile(path.join(output,name+'.png'),Buffer.from(data.data,'base64'))};
 await call('Runtime.enable');await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});await call('Emulation.setDeviceMetricsOverride',{width:1200,height:820,deviceScaleFactor:1,mobile:false});await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/index.html`});await until("!!window.settingsBridge&&document.querySelector('#source input')");
 // The audio pane can be resized with a real pointer drag, and its preference is saved.
 await until("document.querySelector('#source-resizer')?.getAttribute('aria-valuenow')==='180'");
 const grip=await run("(()=>{const r=document.querySelector('#source-resizer').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',...grip});await call('Input.dispatchMouseEvent',{type:'mousePressed',...grip,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:grip.x,y:grip.y+60,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:grip.x,y:grip.y+60,button:'left',buttons:0,clickCount:1});
 await until("top.savedSettings.sourceListHeight===240");assert.equal(await run("Math.round(document.querySelector('#source').getBoundingClientRect().height)"),240);
 await run("document.querySelector('#language').value='ja';document.querySelector('#language').dispatchEvent(new Event('change',{bubbles:true}))");await sleep(60);assert(await run("document.querySelector('#language-picker').getBoundingClientRect().width<200"));
 await run("document.querySelector('#language').value='zh-Hans';document.querySelector('#language').dispatchEvent(new Event('change',{bubbles:true}))");
 for(const [width,height]of [[960,700],[650,600],[520,440]]){await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(120);assert(await run("document.documentElement.scrollHeight<=innerHeight+1&&document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector('#transcript').getBoundingClientRect().height>=63"),'main controls and transcript must fit');}
 await call('Emulation.setDeviceMetricsOverride',{width:1200,height:820,deviceScaleFactor:1,mobile:false});await sleep(120);assert.equal(await run("Math.round(document.querySelector('#source').getBoundingClientRect().height)"),240);
 await screenshot('main-adjustable-sources');
 assert.equal(await run("top.calls.filter(c=>c.name==='list_model_inventory').length"),0,'inventory should be lazy');
 await run("document.querySelector('#open-settings').click();window.speechSettings.select('models')");await until("document.querySelectorAll('.model-row').length===6");
 assert.equal(await run("document.querySelectorAll('.model-engine-row').length"),2);
 assert.equal(await run("document.querySelectorAll('.model-title svg,.model-purpose,.model-languages').length"),0);
 assert(await run("!!document.querySelector('.model-install-bar #model-download-source')&&!document.querySelector('.model-filter-row select')"));
 assert.equal(await run("document.querySelector('.model-table th:nth-child(2)').textContent"),'模型 / 组件');
 assert.equal(await run("document.querySelectorAll('.model-manager-footer').length"),0);
 // Visible upgraded selects and sliders stay bounded in both settings surfaces.
 await run("window.speechSettings.select('general')");
 assert.equal(await run("Math.round(document.querySelector('#close-behavior').closest('.speech-select').getBoundingClientRect().width)"),230);
 assert(await run("[...document.querySelectorAll('#settings-panel-general .scale-control')].every(e=>e.getBoundingClientRect().width<=400.5)"));
 await screenshot('general-fixed-width');await run("window.speechSettings.select('models')");
 await screenshot('recognition-models-zh-CN');
 await run("document.querySelector('[data-model-expand=small]').click()");assert.equal(await run("document.querySelector('[data-model-details=small]').hidden"),false);
 await run("document.querySelector('[data-model-details=small] .model-icon').click()");assert(await run("top.calls.some(c=>c.name==='open_models_folder'&&c.args.modelId==='small')"));
 assert(await run("document.querySelector('[data-model-action=install-selected]').disabled&&document.querySelector('[data-model-action=remove-selected]').disabled"));
 await run("document.querySelector('[data-select-model=base]').click();document.querySelector('[data-select-model=medium]').click();document.querySelector('#model-download-source').value='mirror';document.querySelector('#model-download-source').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#model-download-threads').value='2';document.querySelector('#model-download-threads').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('[data-model-action=install-selected]').click()");
 await until("top.calls.some(c=>c.name==='install_selected_models')&&top.savedSettings.modelDownloadSource==='mirror'");
 assert.deepEqual(await run("top.calls.find(c=>c.name==='install_selected_models').args"),{modelIds:['base','medium'],source:'mirror',threads:2});
 assert.equal(await run("document.querySelectorAll('.model-row [data-status=queued]').length"),2);
 assert.equal(await run("document.querySelector('.download-percent').textContent"),'50.0%');assert(await run("document.querySelector('.download-thread-count').textContent.includes('2 / 2')"));
 await run("document.querySelector('#model-download-threads').value='6';document.querySelector('#model-download-threads').dispatchEvent(new Event('change',{bubbles:true}))");await until("top.savedSettings.modelDownloadThreads===6");assert.equal(await run("top.downloadJob.configured_threads"),2,'current task keeps its original thread limit');
 await run("document.querySelector('[data-download-control=pause]').focus();document.querySelector('[data-download-control=pause]').click()");await until("top.downloadJob.phase==='paused'");assert.equal(await run("document.querySelector('[data-download-control=pause]').textContent"),'继续');
 await screenshot('download-paused');await run("document.querySelector('[data-download-control=pause]').click()");await until("top.downloadJob.phase==='downloading'");
 for(const [locale,label]of [['en','Download threads: 2 / 2'],['zh-TW','下載執行緒：2 / 2'],['ja','ダウンロードスレッド：2 / 2'],['zh-CN','下载线程：2 / 2']]){await run(`window.i18n.set(${JSON.stringify(locale)})`);await sleep(50);assert.equal(await run("document.querySelector('.download-thread-count').textContent"),label)}
 assert(await run("(()=>{const panel=document.querySelector('#settings-dialog .modal-body').getBoundingClientRect(),bar=document.querySelector('.model-install-bar').getBoundingClientRect();return bar.bottom<=panel.bottom&&bar.top>=panel.top})()"),'installation controls stay visible while progress is shown');await screenshot('download-active');await run("document.querySelector('[data-download-control=cancel]').click()");await until("top.downloadJob.phase==='cancelled'");

 await run("top.inventory.models.find(m=>m.id==='base').status='installed';top.downloadJob={...top.downloadJob,phase:'completed',pending:[],outcomes:[{model:'base',phase:'completed',job_id:1}]};for(const fn of top.testBus.get('model-download')||[])fn({payload:top.downloadJob})");await until("document.querySelector('[data-model-id=base] [data-status=installed]')");assert.equal(await run("document.querySelector('[data-select-model=base]').checked"),false);
 await run("document.querySelector('[data-model-filter=missing]').click()");assert.equal(await run("document.querySelectorAll('.model-row').length"),2);
 await run("document.querySelector('[data-model-filter=all]').click();window.search=document.querySelector('.model-search input');search.value='large';search.dispatchEvent(new Event('input'))");assert.equal(await run("document.querySelectorAll('.model-row').length"),2);
 await run("search.value='nomatch';search.dispatchEvent(new Event('input'))");assert(await run("!!document.querySelector('.model-empty')"));
 await run("search.value='';search.dispatchEvent(new Event('input'));top.failInventory=true;document.querySelector('[data-model-action=refresh]').click()");await until("!document.querySelector('.model-list-feedback').hidden");assert.equal(await run("document.querySelectorAll('.model-row').length"),6);
 await run("top.failInventory=false;document.querySelector('[data-model-action=refresh]').click()");
 // A destructive operation is confirmed, then routed through the authoritative controller.
 await run("document.querySelector('[data-select-model=tiny]').click();document.querySelector('[data-model-action=remove-selected]').click()");await until("document.querySelector('#confirm-clear-dialog').open");
 assert.equal(await run("top.calls.filter(c=>c.name==='recycle_model_files').length"),0);
 await run("document.querySelector('#confirm-clear-dialog').close('cancel')");await sleep(30);assert.equal(await run("top.calls.filter(c=>c.name==='recycle_model_files').length"),0);
 await run("document.querySelector('[data-select-model=medium]').click();document.querySelector('[data-model-action=remove-selected]').click()");await until("document.querySelector('#confirm-clear-dialog').open");await run("document.querySelector('#confirm-clear-dialog').close('confirm')");await until("document.querySelector('[data-model-id=tiny] [data-status=missing]')");
 // Invalid edits revert before they can alter the stored preference.
 await run("document.querySelector('#model-download-threads').value='99';document.querySelector('#model-download-threads').dispatchEvent(new Event('change',{bubbles:true}))");assert.equal(await run("document.querySelector('#model-download-threads').value"),'6');
 // Queued final translations survive toggling translation off, so removal must wait.
 await run("window.guardResults=[];window.__TAURI__.event.listen('capture-control-result',e=>guardResults.push(e.payload));translationQueue.set('pending-final',{text:'retained',final:true});window.__TAURI__.event.emit('capture-control',{request:'test-pending-removal',action:'delete-models',value:['en-zh']})");await until("guardResults.some(r=>r.request==='test-pending-removal')");assert.equal(await run("guardResults.find(r=>r.request==='test-pending-removal').ok"),false);assert(await run("guardResults.find(r=>r.request==='test-pending-removal').message.includes('翻译任务尚未结束')"));await run("translationQueue.clear()");
 await run("window.speechSettings.select('recognition')");await until("!document.querySelector('#recognition-model-load').disabled");
 assert.equal(await run("document.querySelector('#model').options.length"),6);
 assert.equal(await run("document.querySelectorAll('#recognition-open-models,#recognition-model-status').length"),0);
 assert(await run("document.querySelector('#model').closest('.speech-select').getBoundingClientRect().width<=300"));
 assert(await run("[...document.querySelectorAll('.recognition-parameters .setting-field')].every(f=>f.getBoundingClientRect().width<=221)"));
 // Legacy strings migrate to named presets without changing their contents.
 await until("top.savedSettings.contextPresets?.[0]?.content==='网吧，开店'");assert.equal(await run("top.savedSettings.contextPresets[0].name"),'网吧，开店');
 await run("document.querySelector('#new-context-preset').click()");await until("document.querySelector('#context').value===''&&document.querySelector('#context-preset-name').value===''");
 await run("window.editContext=(id,value)=>{const e=document.querySelector('#'+id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}))};editContext('context-preset-name','日语游戏');editContext('context','人名：千绘莉；术语：网络游戏。');document.querySelector('#save-preset').click()");await until("top.savedSettings.contextPresets.length===2&&document.querySelector('#save-preset').disabled");
 assert.equal(await run("top.savedSettings.contextPresets[1].name"),'日语游戏');
 await run("editContext('context','修改中')");assert.equal(await run("document.querySelector('#save-preset').disabled"),false);await run("editContext('context','人名：千绘莉；术语：网络游戏。')");assert.equal(await run("document.querySelector('#save-preset').disabled"),true);
 await run("editContext('context-preset-name','游戏术语');document.querySelector('#save-preset').click()");await until("top.savedSettings.contextPresets[1].name==='游戏术语'");
 await run("document.querySelector('#copy-context-preset').click()");await until("top.savedSettings.contextPresets.length===3&&document.querySelector('#context-preset-name').value==='游戏术语_copy'");
 await screenshot('context-presets');
 await run("document.querySelector('#delete-preset').click()");await until("!!document.querySelector('#appearance-confirm-dialog[open]')");await run("document.querySelector('#appearance-confirm-dialog form').requestSubmit(document.querySelector('#appearance-confirm-dialog button[value=confirm]'))");await until("top.savedSettings.contextPresets.length===2");assert.equal(await run("document.querySelector('#context').value"),'人名：千绘莉；术语：网络游戏。');
 await run("window.speechSettings.select('translation')");assert(await run("document.querySelector('#translation-parallelism').closest('.speech-select').getBoundingClientRect().width<=220"));await screenshot('translation-settings');await run("window.speechSettings.select('recognition')");

 await run("top.holdModelReady=true;document.querySelector('#recognition-model-load').click()");await until("document.querySelector('#recognition-model-load').dataset.state==='loading'");
 assert.equal(await run("getComputedStyle(document.querySelector('#recognition-model-load svg')).animationName"),'settings-model-spin');
 assert.equal(await run("getComputedStyle(document.querySelector('#model-load svg')).animationName"),'model-loading-spin');
 await screenshot('loading-model-spinner');
 await run("top.holdModelReady=false;window.__TAURI__.event.emit('model-status',{state:'ready',token:top.pendingModelToken})");await until("document.querySelector('#recognition-model-load').dataset.state==='ready'");
 await screenshot('recognition-settings-zh-CN');
 await run("document.querySelector('#recognition-model-load').click()");await until("document.querySelector('#recognition-model-load').dataset.state==='unloaded'");
 await run("window.speechSettings.select('models')");await until("document.querySelector('#settings-dialog').dataset.page==='models'");
 for(const [language,label,source]of [['en','Model / component','Download source'],['zh-TW','模型 / 元件','下載源'],['ja','モデル / コンポーネント','ダウンロード元'],['zh-CN','模型 / 组件','下载源']]){await run(`window.i18n.set(${JSON.stringify(language)})`);await sleep(80);assert.equal(await run("document.querySelector('.model-table th:nth-child(2)').textContent"),label);assert.equal(await run("document.querySelector('.model-source>span').textContent"),source);assert(!await run("document.querySelector('.model-manager').scrollWidth>document.querySelector('.model-manager').clientWidth"))}
 await run("document.querySelector('[data-model-category=translation]').click()");assert.equal(await run("document.querySelectorAll('.model-row').length"),4);assert.equal(await run("document.querySelectorAll('.model-engine-row').length"),1);await screenshot('translation-models-zh-CN');
 // Detached editor keeps model parameters and load state synchronized.
 await run("document.querySelector('#detach-settings').click()");await until("document.querySelector('#detached')?.contentDocument.querySelectorAll('.model-row').length===6&&!document.querySelector('#detached').contentDocument.querySelector('.modal-body').inert");
 await run("window.child=document.querySelector('#detached').contentWindow;window.form=child.document;child.speechSettings.select('recognition');form.querySelector('#model').value='large-v3-turbo';form.querySelector('#model').dispatchEvent(new child.Event('change',{bubbles:true}))");await until("document.querySelector('#model').value==='large-v3-turbo'&&top.savedSettings.model==='large-v3-turbo'");
 await run("child.speechSettings.select('models');form.querySelector('#model-download-threads').value='3';form.querySelector('#model-download-threads').dispatchEvent(new child.Event('change',{bubbles:true}))");await until("top.savedSettings.modelDownloadThreads===3&&document.querySelector('#model-download-threads').value==='3'");await run("child.speechSettings.select('recognition')");
 await run("form.querySelector('#context-preset-name').value='会议纪要';form.querySelector('#context-preset-name').dispatchEvent(new child.Event('input',{bubbles:true}));form.querySelector('#context').value='项目、交付、评审';form.querySelector('#context').dispatchEvent(new child.Event('input',{bubbles:true}));form.querySelector('#save-preset').click()");await until("top.savedSettings.contextPresets.some(p=>p.name==='会议纪要'&&p.content==='项目、交付、评审')&&document.querySelector('#context-preset-name').value==='会议纪要'");
 await run("top.failSave=true;form.querySelector('#context-preset-name').value='失败的重命名';form.querySelector('#context-preset-name').dispatchEvent(new child.Event('input',{bubbles:true}));form.querySelector('#save-preset').click()");await until("!form.querySelector('#save-preset').disabled&&!form.querySelector('#context-preset-name').readOnly");assert(await run("top.savedSettings.contextPresets.some(p=>p.name==='会议纪要')&&!top.savedSettings.contextPresets.some(p=>p.name==='失败的重命名')"));await run("top.failSave=false");
 // A saved preset can be deleted even after its draft name/content are cleared.
 await run("window.deletedContextId=form.querySelector('#context-preset').value;for(const id of ['context-preset-name','context']){const el=form.getElementById(id);el.value='';el.dispatchEvent(new child.Event('input',{bubbles:true}))}form.querySelector('#delete-preset').click()");await until("!!form.querySelector('#appearance-confirm-dialog[open]')");
 await run("form.querySelector('#appearance-confirm-dialog form').requestSubmit(form.querySelector('#appearance-confirm-dialog button[value=confirm]'))");await until("!top.savedSettings.contextPresets.some(p=>p.id===deletedContextId)");assert.equal(await run("form.querySelector('#context').value"),'');
 // Native JSON key sorting must not rebuild the preview or replace option nodes.
 await run("child.speechSettings.select('windows')");await until("!!form.querySelector('.appearance-preview-frame')?.contentDocument?.querySelector('.preview-text')");
 await run("window.stablePreview=form.querySelector('.appearance-preview-frame');window.stableOption=form.querySelector('#model option');form.querySelector('.modal-body').scrollTop=80;window.stableScroll=form.querySelector('.modal-body').scrollTop");
 for(let i=0;i<8;i++){await run("window.__TAURI__.event.emit('settings-request')");await sleep(40);}
 assert(await run("stablePreview===form.querySelector('.appearance-preview-frame')&&stablePreview.contentDocument.querySelector('.preview-text')&&stableOption===form.querySelector('#model option')&&form.querySelector('.modal-body').scrollTop===stableScroll"));
 for(const kind of ['translation','history','transcript']){await run(`child.popupStyleEditor.setKind(${JSON.stringify(kind)})`);await until("!!form.querySelector('.appearance-preview-frame')?.contentDocument?.querySelector('.preview-text')");}
 assert(await run("(()=>{const shape=(view,el)=>{const s=view.getComputedStyle(el);return [s.width,s.height,s.borderRadius,s.borderWidth,s.backgroundColor,s.color]},reference=JSON.stringify(shape(window,document.querySelector('#close-settings')));return [...document.querySelectorAll('body>.window-bar .window-control')].every(el=>JSON.stringify(shape(window,el))===reference)&&[...form.querySelectorAll('.settings-window-header .window-control')].every(el=>JSON.stringify(shape(child,el))===reference)})()"),'main and detached controls match the settings dialog');
 const closePoint=await run("(()=>{const r=form.querySelector('#window-close').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',...closePoint});await sleep(180);
 assert.deepEqual(await run("(()=>{const s=child.getComputedStyle(form.querySelector('#window-close'));return [s.backgroundColor,s.color]})()"),['rgb(255, 241, 242)','rgb(220, 82, 99)']);
 await screenshot('window-buttons-close-hover',{x:960,y:0,width:160,height:55,scale:2});
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:20,y:180});await sleep(150);
 await run("form.querySelector('.modal-body').scrollTop=0");await screenshot('detached-preview-stable');
 await run("child.speechSettings.select('recognition');window.stableOption=form.querySelector('#model option');form.querySelector('#model').closest('.speech-select').querySelector('.speech-select-trigger').click()");
 for(let i=0;i<4;i++)await run("window.__TAURI__.event.emit('settings-request')");
 assert(await run("stableOption===form.querySelector('#model option')&&form.querySelector('#model').closest('.speech-select').querySelector('.speech-select-trigger').getAttribute('aria-expanded')==='true'"));await run("child.SpeechSelect.close()");
 // A real concurrent library change remains protected against stale writes.
 await run("window.contextReplies=[];window.__TAURI__.event.listen('context-preset-result',e=>contextReplies.push(e.payload));window.contextBefore=JSON.stringify(top.savedSettings.contextPresets);window.__TAURI__.event.emit('context-preset-action',{request:'stale-context-test',action:'delete',id:top.savedSettings.contextPresets[0].id,name:'',content:'',expected:'[]'})");
 await until("contextReplies.some(r=>r.request==='stale-context-test')");assert.equal(await run("contextReplies.find(r=>r.request==='stale-context-test').ok"),false);assert(await run("JSON.stringify(top.savedSettings.contextPresets)===contextBefore"));
 await run("child.speechSettings.select('general')");
 for(const locale of ['zh-CN','en','zh-TW','ja']){await run(`child.i18n.set(${JSON.stringify(locale)})`);await sleep(60);assert.equal(await run("Math.round(form.querySelector('#close-behavior').closest('.speech-select').getBoundingClientRect().width)"),230);assert(await run("[...form.querySelectorAll('.scale-control')].every(e=>e.getBoundingClientRect().width<=400.5)"));}
 await screenshot('detached-general-fixed');await run("child.i18n.set('zh-CN');child.speechSettings.select('recognition')");
 assert.equal(await run("form.querySelectorAll('.window-bar,.window-title,.window-icon').length"),0);
 await run("form.querySelector('#window-minimize').click();form.querySelector('#window-maximize').click()");await until("form.body.dataset.windowMaximized==='true'");await run("form.querySelector('#window-maximize').click()");
 await run("document.querySelector('#start').click()");await until("document.body.classList.contains('recognition-active')");await until("form.querySelector('#model').disabled&&form.querySelector('#recognition-model-load').disabled");
 await run("document.querySelector('#start').click()");await until("!document.body.classList.contains('recognition-active')");
 await run("document.querySelector('#language').value='yue';document.querySelector('#language').dispatchEvent(new Event('change',{bubbles:true}));form.querySelector('#model').value='large-v3';form.querySelector('#model').dispatchEvent(new child.Event('change',{bubbles:true}))");await until("document.querySelector('#model').value==='large-v3'");
 await run("form.querySelector('#model').value='small';form.querySelector('#model').dispatchEvent(new child.Event('change',{bubbles:true}))");await sleep(180);assert.equal(await run("document.querySelector('#model').value"),'large-v3');
 await run("child.i18n.set('en');child.speechSettings.select('models')");await sleep(150);await screenshot('detached-models-en');
 await run("document.querySelector('#detached').remove();document.querySelector('#open-settings').click();window.i18n.set('en');window.speechSettings.select('models')");
 for(const [width,height]of [[720,650],[620,480]]){await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(150);assert(!await run("document.querySelector('.modal-body').scrollWidth>document.querySelector('.modal-body').clientWidth"));}
 await screenshot('compact-models-en');await run("document.querySelector('#close-settings').click()");
 for(const kind of ['transcript','translation','history']){
  await run(`window.__TAURI__.core.invoke('open_popup_window',{kind:${JSON.stringify(kind)}})`);await until("document.querySelector('#resize-popup')?.contentDocument.querySelectorAll('.popup-resize-edge').length===8");
  await run("window.pw=document.querySelector('#resize-popup').contentWindow;window.popup=pw.document");
  for(const shadow of ['false','true']){await run(`popup.body.dataset.popupShadow=${JSON.stringify(shadow)}`);await sleep(40);const positions=await run("(()=>{const s=popup.querySelector('.popup-surface').getBoundingClientRect();return [[s.left+s.width/2,s.top+1,'North'],[s.right-1,s.top+s.height/2,'East'],[s.left+s.width/2,s.bottom-1,'South'],[s.left+1,s.top+s.height/2,'West']].map(([x,y,d])=>[popup.elementFromPoint(x,y)?.dataset.resizeDirection,d])})()");for(const [actual,expected]of positions)assert.equal(actual,expected,kind+' '+shadow)}
  await run("pw.__TAURI__.event.emit('transcript-sync',{timeMode:'clock',lines:[],previews:[]});popup.body._speechControls.get('metadata').click()");await until("popup.querySelector('#popup-metadata-menu').matches(':popover-open')");
  assert.equal(await run("popup.querySelectorAll('#popup-metadata-menu [role=option]').length"),8);
  if(kind==='transcript'){await run("pw.__TAURI__.event.emit('transcript-sync',{timeMode:'clock',lines:[{key:'final',time:'12:00:00',text:'Confirmed',source:'Test'}],previews:[{key:'live',time:'12:00:01',text:'Live preview',source:'Test'}]})");assert.equal(await run("pw.getComputedStyle(popup.querySelector('.preview-text')).opacity"),'0.62');assert.equal(await run("pw.getComputedStyle(popup.querySelector('.text')).opacity"),'1');}
assert.equal(await run("popup.querySelectorAll('#popup-metadata-menu input,#popup-metadata-menu select').length"),0);
  await run("popup.querySelector('[data-prefix-value=source]').click()");await until(`top.savedSettings.popupStyles?.${kind}.showTimestamp===false&&top.savedSettings.popupStyles?.${kind}.showSource===true`);
  await run("popup.body._speechControls.get('metadata').click();popup.querySelector('[data-prefix-value=elapsed-source]').click()");await until(`top.savedSettings.popupStyles?.${kind}.showTimestamp===true&&top.savedSettings.timeMode==='elapsed'`);
  for(const [value,time,source,mode] of [['none',false,false],['source',false,true],['clock',true,false,'clock'],['wall',true,false,'wall'],['elapsed',true,false,'elapsed'],['clock-source',true,true,'clock'],['wall-source',true,true,'wall'],['elapsed-source',true,true,'elapsed']]){
   await run(`popup.body._speechControls.get('metadata').click();popup.querySelector('[data-prefix-value=${value}]').click()`);
   await until(`top.savedSettings.popupStyles?.${kind}.showTimestamp===${time}&&top.savedSettings.popupStyles?.${kind}.showSource===${source}&&${mode?`top.savedSettings.timeMode==='${mode}'`:'true'}`);
  }
  await run("popup.body._speechControls.get('metadata').click();popup.querySelector('[data-prefix-value=none]').click()");await until(`top.savedSettings.popupStyles?.${kind}.showMetadata===false`);
  await run("popup.body._speechControls.get('metadata').click();popup.querySelector('#popup-metadata-menu').dispatchEvent(new pw.KeyboardEvent('keydown',{key:'Home',bubbles:true}));popup.querySelector('#popup-metadata-menu').dispatchEvent(new pw.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));popup.querySelector('#popup-metadata-menu').dispatchEvent(new pw.KeyboardEvent('keydown',{key:'Enter',bubbles:true}))");await until(`top.savedSettings.popupStyles?.${kind}.showSource===true&&top.savedSettings.popupStyles?.${kind}.showTimestamp===false`);
  await run("popup.body._speechControls.get('metadata').click();popup.querySelector('#popup-metadata-menu').dispatchEvent(new pw.KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");assert.equal(await run("popup.querySelector('#popup-metadata-menu').matches(':popover-open')"),false);
  await run("popup.querySelector('#window-maximize').click()");await until("popup.body.dataset.windowMaximized==='true'");assert.equal(await run("popup.querySelector('.popup-resize-frame').getClientRects().length"),0);await run("document.querySelector('#resize-popup').remove()");
 }
 // Reproduce the user's disk-loaded single preset with blank draft fields.
 await run("window.speechSettings.select('recognition');restoreSettings(top.transportJSON({...top.savedSettings,contextPresets:[{content:'1',id:'single-saved',name:'1'}],contextPresetId:'single-saved',contextPresetName:'',context:''}));document.querySelector('#delete-preset').click()");await until("!!document.querySelector('#appearance-confirm-dialog[open]')");
 await run("document.querySelector('#appearance-confirm-dialog form').requestSubmit(document.querySelector('#appearance-confirm-dialog button[value=confirm]'))");await until("top.savedSettings.contextPresets.length===0");assert.equal(await run("top.savedSettings.context"),'');assert.equal(await run("document.querySelector('#context-preset').value"),'');assert.equal(await run("document.querySelector('#delete-preset').disabled"),true);
 assert.deepEqual(errors,[]);await fs.writeFile(path.join(output,'result.json'),JSON.stringify({passed:true,checks:['bulk selection/install/source persistence','confirmed recovery','engine inventory','six Whisper models','recognition settings and preload','detached sync and active locks','Cantonese models','four languages','responsive layout','eight prefix combinations and keyboard','native JSON key ordering and named context CRUD','delete sole preset with cleared draft','genuine concurrent edits rejected','stable detached preview and select nodes under repeated sync','model loading spinner','rounded window controls'],screenshots:(await fs.readdir(output)).filter(name=>name.endsWith('.png')).length},null,2));
 console.log('PASS: batch models, source footer, recovery confirmation, recognition settings, detached sync, four languages, eight prefix options');
}finally{if(closeBrowser)await Promise.race([closeBrowser().catch(()=>{}),sleep(1500)]);socket?.close();browser.kill();server.closeAllConnections();await new Promise(r=>server.close(r));}
