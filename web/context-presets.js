// Named prompt presets. The main window owns persistence; dialogs stay local.
(function(){
 const tr=t=>window.i18n?.text(t)||t;
 function clean(value){const result=[],ids=new Set();for(const [i,item]of (Array.isArray(value)?value:[]).entries()){
  let name,content,id;if(typeof item==='string'){content=item;name=item.split(/\r?\n/)[0].trim().slice(0,28)||'上下文预设';id='legacy-'+i}else if(item&&typeof item==='object'){({name,content,id}=item)}else continue;
  if(typeof name!=='string'||typeof content!=='string'||content.length>500||!name.trim())continue;
  id=typeof id==='string'&&/^[\w-]{1,96}$/.test(id)?id:'preset-'+i;while(ids.has(id))id+='x';ids.add(id);result.push({id,name:name.trim().slice(0,64),content});if(result.length===30)break;
 }return result}
 // Compare preset values in a fixed field order, independent of native JSON keys.
 const signature=value=>JSON.stringify(clean(value).map(({id,name,content})=>[id,name,content]));
 window.SpeechContextPresets={clean,signature};
 const select=document.querySelector('#context-preset'),name=document.querySelector('#context-preset-name'),content=document.querySelector('#context');if(!name)return;
 const events=window.__TAURI__.event,root=document.querySelector('#settings-dialog'),state=document.querySelector('#context-preset-state');let view={presets:[],ready:false},busy=false,bypass=false,serial=0;const pending=new Map();
 const buttons={new:document.querySelector('#new-context-preset'),copy:document.querySelector('#copy-context-preset'),save:document.querySelector('#save-preset'),delete:document.querySelector('#delete-preset')};
 function selected(){return view.presets.find(p=>p.id===(view.selected||''))}
 function dirty(){const p=selected();return p?name.value.trim()!==p.name||content.value!==p.content:!!name.value.trim()}
 function render(){const p=selected(),changed=dirty(),locked=busy||view.busy||!view.ready||document.body.classList.contains('recognition-active');name.readOnly=content.readOnly=locked;document.querySelector('#open-context-editor').disabled=locked;select.disabled=locked||!view.presets.length;buttons.new.disabled=locked;buttons.copy.disabled=locked||!name.value.trim();buttons.save.disabled=locked||!name.value.trim()||!changed;buttons.delete.disabled=locked||!p;buttons.new.textContent=tr('新建');buttons.new.title=tr('新建上下文预设');buttons.copy.textContent=tr('复制');buttons.copy.title=tr('复制预设');buttons.delete.textContent=tr('删除');buttons.delete.title=tr('删除上下文预设');buttons.save.textContent=tr(p?'更新':'保存');buttons.save.title=tr(p?'更新预设':'保存预设');state.textContent=tr(changed?p?'尚未更新预设':'未保存预设':p?'已保存':'临时提示');state.dataset.dirty=String(changed);}
 async function perform(action){if(busy)return false;busy=true;render();const request='context-'+Date.now()+'-'+(++serial);try{return await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(request);reject(Error(tr('操作超时，请重试')))},12000);pending.set(request,{resolve,reject,timer});events.emit('context-preset-action',{request,action,id:view.selected||'',name:name.value,content:content.value,expected:signature(view.presets)}).catch(error=>{pending.delete(request);clearTimeout(timer);reject(error)})})}catch(e){window.notifyUser(e.message||String(e),{level:'error'});return false}finally{busy=false;render()}}
 buttons.new.onclick=async()=>{if((content.value||name.value)&&dirty()&&!await window.SpeechStyleDialog.ask('新建预设将清空当前编辑，已保存的预设会保留。',{title:'新建上下文预设'}))return;await perform('new')};
 buttons.copy.onclick=()=>perform('copy');buttons.save.onclick=()=>perform('save');buttons.delete.onclick=async()=>{if(await window.SpeechStyleDialog.ask('删除这个上下文预设？当前提示内容会保留。',{title:'删除上下文预设',danger:true,preview:selected()?.name}))await perform('delete')};
 select.addEventListener('change',async event=>{if(bypass||event.contextPresetConfirmed)return;if(!dirty())return;event.stopImmediatePropagation();event.stopPropagation();const target=select.value;select.value=view.selected||'';const actions=[...(name.value.trim()?[{value:'save',label:'保存预设并切换',primary:true}]:[]),{value:'discard',label:'直接切换预设'}];const choice=await window.SpeechStyleDialog.actions('当前编辑尚未保存到预设。',{title:'切换上下文预设',actions});if(!choice||choice==='save'&&!await perform('save'))return;bypass=true;select.value=target;select.dispatchEvent(new Event('change',{bubbles:true}));bypass=false;});
 for(const input of [name,content])input.addEventListener('input',render);
 events.listen('context-presets-view',e=>{if(!Array.isArray(e.payload?.presets))return;view=e.payload;render()}).then(()=>events.emit('context-presets-request')).catch(()=>{});
 events.listen('context-preset-result',e=>{const v=e.payload,p=pending.get(v?.request);if(!p)return;pending.delete(v.request);clearTimeout(p.timer);v.ok?p.resolve(true):p.reject(Error(tr(v.message)))}).catch(()=>{});
 events.listen('settings-view',()=>queueMicrotask(render)).catch(()=>{});window.addEventListener('ui-language-changed',render);new MutationObserver(render).observe(document.body,{attributes:true,attributeFilter:['class']});root.addEventListener('input',render);render();
})();
