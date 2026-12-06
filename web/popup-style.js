// Appearance schema and renderer shared by real pop-outs and the settings preview.
(function(){
 const kinds=['transcript','translation','history'];
 const definitions={
  drag:['拖动手柄',16,'left'],title:['窗口标题',82,'left'],metadata:['时间与来源',28,'right'],immersive:['沉浸模式',28,'right'],settings:['小窗设置',28,'right'],font:['文字大小',104,'right'],
  bilingual:['双语显示',84,'right'],'pin-window':['窗口置顶',28,'right'],minimize:['最小化窗口',27,'right'],maximize:['最大化窗口',27,'right'],close:['关闭窗口',27,'right'],
  'translation-toggle':['开启翻译',88,'left'],'language-row':['翻译语言',270,'left'],'toggle-text':['隐藏译文',28,'right'],'copy-translations':['复制全部译文',28,'right'],'clear-translations':['清空译文',28,'right'],'export-translations':['导出 TXT',28,'right'],
  export:['导出所选',88,'right'],'open-recordings':['录音文件夹',28,'right'],format:['导出格式',142,'left'],'include-preview':['包含当前预览',110,'left'],'history-bilingual':['双语显示',72,'left'],'select-all':['全选',58,'left']
 };
 const controls={transcript:['drag','title','bilingual','metadata','font','immersive','settings','pin-window','minimize','maximize','close'],translation:['drag','title','language-row','translation-toggle','metadata','immersive','settings','toggle-text','copy-translations','clear-translations','export-translations','font','pin-window','minimize','maximize','close'],history:['drag','title','format','include-preview','history-bilingual','select-all','export','open-recordings','metadata','font','immersive','settings','minimize','maximize','close']};
 const color=(v,f)=>/^#[\da-f]{6}$/i.test(v||'')?v.toLowerCase():f;
 const num=(v,f,min,max)=>typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):f;
 function bounds(id){return id==='language-row'?[220,700]:id==='title'?[36,260]:['format','font','translation-toggle','export','bilingual','include-preview','history-bilingual','select-all'].includes(id)?[48,260]:id==='drag'?[12,40]:[24,80]}
 function defaults(){return Object.fromEntries(kinds.map(kind=>[kind,{
  background:'#ffffff',backgroundOpacity:100,border:'#dce5ef',borderOpacity:100,shadow:true,showMetadata:true,immersiveDefault:false,immersiveScrollbars:false,textShadow:false,previewWidth:{transcript:680,translation:720,history:850}[kind],
  source:{color:'#243650',opacity:100,font:'',size:14,background:'#ffffff',backgroundOpacity:100,border:'#dce5ef',borderOpacity:100},
  target:{color:'#516780',opacity:100,font:'',size:14,background:'#f8fafc',backgroundOpacity:100,border:'#dce5ef',borderOpacity:100},
  controls:controls[kind].map(id=>({id,visible:!(id==='title'&&kind==='transcript')&&(id!=='font'||kind==='transcript'),width:definitions[id][1],align:definitions[id][2],background:'',backgroundOpacity:100,border:'',borderOpacity:100,color:''}))
 }]))}
 function clean(input){
  const out=defaults();
  for(const kind of kinds){const v=input?.[kind]||{},s=out[kind];
   for(const key of ['background','border'])s[key]=color(v[key],s[key]);
   for(const key of ['backgroundOpacity','borderOpacity'])s[key]=num(v[key],100,0,100);
   s.shadow=v.shadow!==false;s.showMetadata=v.showMetadata!==false;s.immersiveDefault=v.immersiveDefault===true;s.immersiveScrollbars=v.immersiveScrollbars===true;s.textShadow=v.textShadow===true;s.previewWidth=num(v.previewWidth,s.previewWidth,320,1800);
   for(const side of ['source','target']){const a=v[side]||{},b=s[side];for(const key of ['color','background','border'])b[key]=color(a[key],b[key]);for(const key of ['opacity','backgroundOpacity','borderOpacity'])b[key]=num(a[key],100,0,100);b.size=num(a.size,14,10,200);b.font=String(a.font||'').replace(/[\x00-\x1f"'\\;]/g,'').slice(0,80)}
   const incoming=Array.isArray(v.controls)?v.controls:[],seen=new Set(),rows=[];
   for(const c of [...incoming,...s.controls]){if(!c||!controls[kind].includes(c.id)||seen.has(c.id))continue;seen.add(c.id);const base=s.controls.find(r=>r.id===c.id),[lo,hi]=bounds(c.id);rows.push({...base,visible:c.id==='close'||c.visible!==false,width:num(c.width,base.width,lo,hi),align:c.id==='close'?'right':c.align==='left'?'left':c.align==='right'?'right':base.align,background:color(c.background,''),backgroundOpacity:num(c.backgroundOpacity,num(c.opacity,100,0,100),0,100),border:color(c.border,''),borderOpacity:num(c.borderOpacity,100,0,100),color:color(c.color,'')})}
   s.controls=[...rows.filter(c=>c.id!=='close'),rows.find(c=>c.id==='close')];
  }return out;
 }
 function rgba(c,opacity=100){const v=c.slice(1);return `rgba(${parseInt(v.slice(0,2),16)},${parseInt(v.slice(2,4),16)},${parseInt(v.slice(4,6),16)},${opacity/100})`}
 const paths={drag:'M8 5h.01M8 12h.01M8 19h.01M15 5h.01M15 12h.01M15 19h.01',immersive:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 9h8M8 13h8M8 17h5',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M9 3h6l1 3 3 1 2 5-2 2v4l-5 3-3-1-3 1-5-3v-4l-2-2 2-5 3-1z',pin:'m16 3 5 5-3 1-3 6-3-3-6 6m3-9 6-3z',copy:'M9 9h12v12H9z M15 6V3H3v12h3',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',reset:'M4 10a8 8 0 1 1 1 8 M4 3v7h7',window:'M14 3h7v7m0-7L11 13M10 5H4v15h15v-6'};
 const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]||paths.settings}"/></svg>`;
 function cleanPresets(value){return Array.isArray(value)?value.filter(p=>p&&kinds.includes(p.kind)&&typeof p.name==='string'&&p.name.trim()).slice(0,24).map(p=>({kind:p.kind,name:p.name.trim().slice(0,40),style:clean({[p.kind]:p.style})[p.kind]})):[]}
 function preset(kind,name){const s=defaults()[kind];
  if(name==='dark'){s.background='#17212f';s.border='#364354';for(const side of ['source','target']){s[side].color=side==='source'?'#e2e8f0':'#b9d2f5';s[side].background=side==='source'?'#17212f':'#202d40';s[side].border='#364354'}}
  if(name==='paper'){s.background='#fffaf0';s.border='#ded3b9';s.source.background='#fffaf0';s.target.background='#f5efdf';s.source.border=s.target.border='#ded3b9'}
  if(name==='transparent'){s.backgroundOpacity=0;s.borderOpacity=0;s.shadow=false;s.showMetadata=false;s.immersiveDefault=true;s.textShadow=true;for(const side of ['source','target']){s[side].backgroundOpacity=0;s[side].borderOpacity=0;s[side].color='#ffffff'}for(const c of s.controls){c.background='#ffffff';c.backgroundOpacity=0;c.border='#ffffff';c.borderOpacity=0;c.color='#ffffff'}}return s;
 }
 function mount(root,kind){
  if(root._speechControls)return root._speechControls;const doc=root.ownerDocument,bar=root.querySelector('.window-bar');if(!bar)return new Map();
  const map=new Map(),add=(id,el)=>{if(el){el.dataset.styleControl=id;map.set(id,el)}};
  const button=(id,label,svg)=>{const b=doc.createElement('button');b.type='button';b.className='popup-vector';b.title=label;b.setAttribute('aria-label',label);b.innerHTML=icon(svg);add(id,b);return b};
  const grip=doc.createElement('span');grip.className='popup-drag-grip';grip.setAttribute('data-tauri-drag-region','');grip.title='拖动窗口';grip.innerHTML=icon('drag');add('drag',grip);root.querySelector('.drag-grip')?.remove();
  add('title',root.querySelector('.window-title'));for(const [id,selector]of Object.entries({bilingual:'#bilingual','pin-window':'#pin-window',minimize:'#window-minimize',maximize:'#window-maximize',close:'#window-close','translation-toggle':'#toggle','language-row':'.language-row','toggle-text':'#toggle-translations','copy-translations':'#copy-translations','clear-translations':'#clear-translations','export-translations':'#export-translations',export:'#export','open-recordings':'#open-recordings'})){if(controls[kind].includes(id))add(id,root.querySelector(selector))}
  if(kind==='history')for(const [id,selector]of Object.entries({format:'#format','include-preview':'#previews','history-bilingual':'#bilingual','select-all':'#select-all'}))add(id,root.querySelector(selector)?.closest('label'));
  button('immersive','沉浸模式','immersive');button('settings','小窗设置','settings');const metadata=button('metadata','显示时间与来源','immersive');metadata.innerHTML='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const font=doc.createElement('div');font.className='popup-font';font.innerHTML='<button type="button" data-font-step="-1" title="缩小文字" aria-label="缩小文字">−</button><button type="button" class="popup-font-value" data-font-reset title="重置文字大小" aria-label="重置文字大小">100%</button><button type="button" data-font-step="1" title="放大文字" aria-label="放大文字">+</button>';add('font',font);
  const spacer=doc.createElement('span');spacer.className='popup-toolbar-space';spacer.setAttribute('data-tauri-drag-region','');
  bar.replaceChildren(...map.values(),spacer);bar.classList.add('popup-toolbar');bar.setAttribute('data-tauri-drag-region','');
  root.querySelector('.translation-toolbar')?.remove();if(kind==='history'){const status=root.querySelector('#status');status?.classList.add('popup-history-status');const original=root.querySelector('.bar');if(original&&status){original.replaceChildren(status);original.removeAttribute('data-style-control')}}
  root._speechControls=map;return map;
 }
 function apply(root,style,{immersive=style.immersiveDefault,kind=root.dataset.popup}={}){
  root.dataset.immersive=String(immersive);root.dataset.immersiveScrollbars=String(style.immersiveScrollbars);root.dataset.textShadow=String(style.textShadow);root.dataset.showMetadata=String(style.showMetadata);
  root.style.setProperty('--popup-background',rgba(style.background,style.backgroundOpacity));root.style.setProperty('--popup-border',rgba(style.border,style.borderOpacity));
  for(const side of ['source','target']){const s=style[side];for(const [key,value]of Object.entries({color:rgba(s.color,s.opacity),bg:rgba(s.background,s.backgroundOpacity),border:rgba(s.border,s.borderOpacity),font:s.font?`"${s.font}",sans-serif`:'inherit',size:s.size+'px'}))root.style.setProperty('--popup-'+side+'-'+key,value)}
  const map=mount(root,kind);for(const [index,c]of style.controls.entries()){const el=map.get(c.id);if(!el)continue;el.classList.toggle('style-hidden',!c.visible&&c.id!=='close');el.dataset.align=c.align;el.dataset.customBackground=String(!!c.background);el.dataset.customBorder=String(!!c.border);el.style.order=String((c.align==='right'?1000:0)+index);el.style.width=c.width+'px';el.style.flex='0 1 '+c.width+'px';el.style.minWidth=bounds(c.id)[0]+'px';el.style.maxWidth=c.width+'px';el.style.setProperty('--control-bg',c.background?rgba(c.background,c.backgroundOpacity):'transparent');el.style.setProperty('--control-border',c.border?rgba(c.border,c.borderOpacity):'transparent');el.style.setProperty('--control-color',c.color||'');if(c.id==='close'){el.style.order='3000';root.style.setProperty('--popup-close-width',c.width+'px')}}
  const bar=root.querySelector('.popup-toolbar');if(bar)bar.querySelector('.popup-toolbar-space').style.order='999';
  map.get('immersive')?.setAttribute('aria-pressed',String(immersive));map.get('metadata')?.setAttribute('aria-pressed',String(style.showMetadata));root._speechStyle=style;
 }
 window.SpeechPopupStyle={kinds,controls,definitions,bounds,defaults,clean,cleanPresets,preset,rgba,icon,mount,apply};
 const kind=document.body?.dataset.popup;
 if(kind){let shadow,immersive,defaultImmersive;const map=mount(document.body,kind),events=window.__TAURI__.event;
  const accept=value=>{const style=clean(value)[kind];if(defaultImmersive!==style.immersiveDefault){immersive=style.immersiveDefault;defaultImmersive=style.immersiveDefault}apply(document.body,style,{immersive});window.dispatchEvent(new Event('popup-controls-mounted'));if(shadow!==style.shadow){shadow=style.shadow;window.__TAURI__.core.invoke('set_popup_shadow',{shadow}).catch(()=>{})}};
  map.get('immersive').onclick=()=>{immersive=!immersive;apply(document.body,document.body._speechStyle,{immersive})};
  map.get('settings').onclick=()=>window.__TAURI__.core.invoke('open_settings_window',{page:'windows',kind}).catch(e=>window.notifyUser(String(e),{level:'error'}));
  map.get('metadata').onclick=()=>{const style=document.body._speechStyle;style.showMetadata=!style.showMetadata;apply(document.body,style,{immersive});events.emit('popup-metadata-change',{kind,visible:style.showMetadata}).catch(()=>{})};
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&immersive&&!document.querySelector('dialog[open]')){e.preventDefault();immersive=false;apply(document.body,document.body._speechStyle,{immersive})}});
  accept(defaults());events.listen('popup-style',e=>accept(e.payload)).then(()=>events.emit('popup-style-request')).catch(()=>{});
 }
})();
