// The main window remains the sole settings owner; detached editors send edits.
(function(){
 const root=document.querySelector('#settings-dialog'),events=window.__TAURI__.event;if(!root||document.body.dataset.settingsWindow)return;
 let open=false,timer,ack=0;
 const controls=()=>[...root.querySelectorAll('input[id],select[id],textarea[id]')].filter(el=>!el.closest('#popup-style-editor'));
 function sync(){if(!open)return;const content={};for(const id of ['hardware-hint','context-count','log-content']){const el=document.getElementById(id);if(el)content[id]=el.textContent}events.emit('settings-view',{ack,language:window.i18n?.get(),locked:document.body.classList.contains('recognition-active'),controls:controls().map(el=>({id:el.id,value:el.value,checked:el.checked,disabled:el.disabled,options:el.tagName==='SELECT'?[...el.options].map(o=>({value:o.value,text:o.textContent,disabled:o.disabled})):undefined})),content,...window.getPopupStyles?.()}).catch(()=>{})}
 function schedule(){if(open){clearTimeout(timer);timer=setTimeout(sync,40)}}
 window.settingsBridge={sync:schedule};
 events.listen('settings-request',()=>{open=true;sync()}).catch(()=>{});
 events.listen('settings-window-closed',()=>{open=false}).catch(()=>{});
 events.listen('settings-edit',e=>{const edit=e.payload||{};if(!Number.isSafeInteger(edit.serial)||edit.serial<=ack)return;ack=edit.serial;const el=controls().find(el=>el.id===edit.id);if(!el||!['input','change','click'].includes(edit.type)){sync();return}if(el.disabled||(document.body.classList.contains('recognition-active')&&el.closest('.lockable'))){window.notifyUser('请停止识别后再修改设置');sync();return}if(el.tagName==='SELECT'&&![...el.options].some(o=>o.value===edit.value&&!o.disabled)){sync();return}if(el.type==='checkbox')el.checked=!!edit.checked;else el.value=String(edit.value??'').slice(0,el.maxLength>0?el.maxLength:1000);el.dispatchEvent(new Event(edit.type,{bubbles:true}));schedule()}).catch(()=>{});
 events.listen('settings-command',e=>{const id=e.payload;if(id==='clear-log-confirmed'){window.clearRuntimeLog();schedule();return}if(!['save-preset','delete-preset','choose-record-root','reset-record-root','open-record-root','copy-log'].includes(id))return;const el=document.getElementById(id);if(el?.disabled||(document.body.classList.contains('recognition-active')&&el?.closest('.lockable'))){window.notifyUser('请停止识别后再修改设置');return}el?.click();schedule()}).catch(()=>{});
 events.listen('settings-style-edit',async e=>{const v=e.payload||{};try{await window.setPopupStyles(v.styles,v.presets,true,v.expected);events.emit('settings-style-result',{request:v.request,ok:true}).catch(()=>{})}catch(error){events.emit('settings-style-result',{request:v.request,ok:false,message:error.message||String(error)}).catch(()=>{})}schedule()}).catch(()=>{});
 new MutationObserver(schedule).observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled']});
 new MutationObserver(schedule).observe(document.body,{attributes:true,attributeFilter:['class']});
 new MutationObserver(schedule).observe(document.querySelector('#log-content'),{childList:true,characterData:true,subtree:true});
 root.addEventListener('input',schedule);root.addEventListener('change',schedule);window.addEventListener('ui-language-changed',schedule);
 const notify=window.notifyUser;window.notifyUser=(message,options={})=>{notify(message,options);if(open)events.emit('settings-status',{message,options:{...options,forward:false}}).catch(()=>{})};
 document.querySelector('#detach-settings').onclick=async()=>{try{await window.__TAURI__.core.invoke('open_settings_window',{page:root.querySelector('.settings-tab[aria-selected=true]').dataset.settingsPage});root.close()}catch(e){window.notifyUser('无法打开设置窗口：'+e,{level:'error'})}};
})();
