const fs=require('fs'),vm=require('vm'),assert=require('assert');
class Element{constructor(){this.disabled=false;this.attrs={}}setAttribute(k,v){this.attrs[k]=v}}
const elements=Object.fromEntries(['window-minimize','window-maximize','window-close'].map(id=>[id,new Element()]));
const body={dataset:{}};
let maximized=false,fail=false,resize,languageChanged,language='en';const calls=[],notices=[];
const native={isMaximized:async()=>maximized,minimize:async()=>calls.push('minimize'),toggleMaximize:async()=>{if(fail)throw new Error('denied');calls.push('maximize');maximized=!maximized},close:async()=>calls.push('close'),onResized:async cb=>{resize=cb}};
const window={__TAURI__:{window:{getCurrentWindow:()=>native}},i18n:{text:text=>language+':'+text},notifyUser:message=>notices.push(message),addEventListener:(name,cb)=>{if(name==='ui-language-changed')languageChanged=cb}};
vm.runInNewContext(fs.readFileSync('web/window-chrome.js','utf8'),{window,document:{body,querySelector:selector=>elements[selector.slice(1)]},console});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 await tick();const max=elements['window-maximize'];assert.equal(max.attrs['data-maximized'],'false');
 await elements['window-minimize'].onclick();await max.onclick();assert.equal(max.attrs['data-maximized'],'true');assert.equal(max.title,'en:还原窗口');assert.equal(body.dataset.windowMaximized,'true');
 maximized=false;await resize();assert.equal(max.attrs['data-maximized'],'false');assert.equal(body.dataset.windowMaximized,'false');
 language='ja';await languageChanged();assert.equal(max.title,'ja:最大化窗口');
 fail=true;await max.onclick();assert(!max.disabled);assert.equal(max.attrs['data-maximized'],'false');assert(notices[0].startsWith('窗口操作失败：'));
 await elements['window-close'].onclick();assert.deepEqual(calls,['minimize','maximize','close']);
 const html=fs.readFileSync('web/transcript.html','utf8');assert(html.includes('data-tauri-drag-region="deep"'));assert(html.includes('data-tauri-drag-region="false"'));
 console.log('Compact title bar actions, resize state, localization and error recovery OK');
})().catch(error=>{console.error(error);process.exitCode=1});
