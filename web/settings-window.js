(function(){
 const events=window.__TAURI__.event,root=document.querySelector('#settings-dialog');let serial=0,ready=false;const pending=new Map();
 const sameOptions=(select,items)=>select.options.length===items.length&&items.every((item,index)=>{const option=select.options[index];return option.value===item.value&&option.textContent===item.text&&option.disabled===item.disabled});
 const formBody=root.querySelector('.modal-body');formBody.inert=true;
 function send(el,type){if(!ready||!el.id||el.closest('#popup-style-editor'))return;const next=++serial;pending.set(el.id,next);events.emit('settings-edit',{serial:next,id:el.id,type,value:el.value,checked:el.checked}).catch(e=>window.notifyUser(String(e),{level:'error'}))}
 for(const type of ['input','change'])root.addEventListener(type,e=>{if(e.target.matches('input[id],select[id],textarea[id]'))send(e.target,type)});
 const commands=['choose-record-root','reset-record-root','open-record-root','copy-log','clear-log'];for(const id of commands)document.getElementById(id).onclick=()=>events.emit('settings-command',id);
 document.querySelector('#open-log').onclick=()=>document.querySelector('#log-dialog').showModal();document.querySelector('#close-log').onclick=()=>document.querySelector('#log-dialog').close();
 document.querySelector('#clear-log').onclick=async()=>{if(await window.confirmClear('清空运行日志？','本次运行的日志将被清空，且无法恢复。'))events.emit('settings-command','clear-log-confirmed')};
 root.addEventListener('pointerdown',event=>{if(document.body.classList.contains('recognition-active')&&event.target.closest('.lockable')){event.preventDefault();window.notifyUser('请停止识别后再修改设置')}});
 events.listen('settings-status',e=>window.notifyUser(e.payload.message,e.payload.options)).catch(()=>{});
 events.listen('settings-view',e=>{const view=e.payload||{};ready=true;formBody.inert=false;serial=Math.max(serial,view.ack||0);document.body.classList.toggle('recognition-active',!!view.locked);if(view.language)window.i18n?.set(view.language,false);for(const item of view.controls||[]){const el=document.getElementById(item.id);if(!el||pending.get(item.id)>(view.ack||0))continue;pending.delete(item.id);if(item.options&&!sameOptions(el,item.options)){el.replaceChildren(...item.options.map(o=>{const option=new Option(o.text,o.value);option.disabled=o.disabled;return option}))}if(el.value!==item.value)el.value=item.value;if(el.checked!==item.checked)el.checked=item.checked;if(el.disabled!==!!item.disabled)el.disabled=!!item.disabled}for(const [id,text]of Object.entries(view.content||{})){const el=document.getElementById(id);if(el&&el.textContent!==text)el.textContent=text}window.uiLanguagePicker?.sync();const styles=window.SpeechPopupStyle.clean(view.styles),presets=window.SpeechPopupStyle.cleanPresets(view.presets);if(window.popupStyleEditor.base()!==JSON.stringify({styles,presets}))window.popupStyleEditor.read(styles,presets)}).then(()=>events.emit('settings-request')).catch(e=>window.notifyUser('设置窗口连接失败：'+e,{level:'error'}));
 const saves=new Map();let saveSerial=0;
 events.listen('settings-style-result',e=>{const value=e.payload,pending=saves.get(value?.request);if(!pending)return;saves.delete(value.request);clearTimeout(pending.timer);value.ok?pending.resolve():pending.reject(new Error(value.message))}).catch(()=>{});
 window.popupStyleEditor.onChange=(styles,presets,expected)=>new Promise((resolve,reject)=>{const request=String(Date.now())+'-'+(++saveSerial),timer=setTimeout(()=>{saves.delete(request);reject(new Error('保存窗口设置超时，请重试'))},12000);saves.set(request,{resolve,reject,timer});events.emit('settings-style-edit',{styles,presets,expected,request}).catch(error=>{clearTimeout(timer);saves.delete(request);reject(error)})});
 const page=new URLSearchParams(location.search).get('page');if(page)window.speechSettings.select(page);
 // Reopening the existing window can select the caller's current page.
 events.listen('settings-page',e=>window.speechSettings.select(e.payload)).catch(()=>{});
 const kind=new URLSearchParams(location.search).get('kind');if(kind)window.popupStyleEditor.setKind(kind);
 events.listen('settings-kind',e=>window.popupStyleEditor.setKind(e.payload)).catch(()=>{});
 let closing=false;window.beforeWindowClose=async()=>{if(closing)return false;closing=true;try{if(await window.popupStyleEditor.beforeClose())await window.__TAURI__.core.invoke('close_settings_window')}finally{closing=false}return false};
 events.listen('settings-close-request',()=>window.beforeWindowClose()).catch(()=>{});
})();
