(function(){
 const tr=value=>window.i18n?.text(value)||value;
 window.SpeechMetadata={fill(el,time,source,extra=''){const key=JSON.stringify([time,source,extra]);if(el.dataset.prefixKey===key)return;el.dataset.prefixKey=key;const t=document.createElement('span'),s=document.createElement('span');t.className='meta-time';t.textContent=time;s.className='meta-source';s.textContent=source?'['+source+']':'';el.replaceChildren(t,s);if(extra){const e=document.createElement('span');e.className='meta-extra';e.textContent=extra;el.append(e)}}};
 const kind=document.body.dataset.popup;if(!kind)return;
 const choices=[
  {value:'none',label:'不显示',time:false,source:false},
  {value:'source',label:'仅音频来源',time:false,source:true},
  {value:'clock',label:'仅时间',time:true,source:false,mode:'clock'},
  {value:'wall',label:'仅日期与时间',time:true,source:false,mode:'wall'},
  {value:'elapsed',label:'仅识别时长',time:true,source:false,mode:'elapsed'},
  {value:'clock-source',label:'时间＋音频来源',time:true,source:true,mode:'clock'},
  {value:'wall-source',label:'日期与时间＋音频来源',time:true,source:true,mode:'wall'},
  {value:'elapsed-source',label:'识别时长＋音频来源',time:true,source:true,mode:'elapsed'}
 ];
 const menu=document.createElement('div');menu.className='metadata-menu speech-options';menu.setAttribute('popover','auto');menu.setAttribute('role','listbox');menu.setAttribute('aria-label','前置文字');menu.id='popup-metadata-menu';
 let trigger,mode='clock';
 function value(){const s=document.body._speechStyle;if(!s?.showMetadata)return 'none';const time=s.showTimestamp!==false,source=s.showSource!==false;return time?mode+(source?'-source':''):source?'source':'none'}
 function sync(){const selected=value();for(const choice of choices){choice.caption.textContent=tr(choice.label);choice.button.setAttribute('aria-selected',String(choice.value===selected));choice.button.tabIndex=choice.value===selected?0:-1}if(trigger)trigger.title=tr('前置文字')+' · '+tr(choices.find(choice=>choice.value===selected)?.label||'不显示')}
 function place(){if(!trigger)return;const r=trigger.getBoundingClientRect(),width=Math.min(280,innerWidth-12),below=innerHeight-r.bottom-8,above=r.top-8,up=below<180&&above>below;menu.style.width=width+'px';menu.style.maxHeight=Math.max(64,Math.min(300,up?above:below))+'px';menu.style.left=Math.max(6,Math.min(innerWidth-width-6,r.right-width))+'px';const height=menu.getBoundingClientRect().height;menu.style.top=Math.max(6,Math.min(innerHeight-height-6,up?r.top-height-5:r.bottom+5))+'px'}
 function close(focus=false){if(menu.matches(':popover-open'))menu.hidePopover();if(focus)trigger?.focus()}
 function open(){sync();menu.showPopover();place();const selected=choices.find(choice=>choice.value===value())||choices[0];selected.button.focus({preventScroll:true});selected.button.scrollIntoView({block:'nearest'})}
 function choose(choice){const s=document.body._speechStyle;if(!s)return;if(choice.mode)mode=choice.mode;Object.assign(s,{showTimestamp:choice.time,showSource:choice.source,showMetadata:choice.time||choice.source});window.SpeechPopupStyle.apply(document.body,s,{immersive:document.body.dataset.immersive==='true'});sync();close(true);window.__TAURI__.event.emit('popup-metadata-options',{kind,showTimestamp:choice.time,showSource:choice.source,...(choice.mode?{mode:choice.mode}:{})}).catch(()=>{})}
 for(const choice of choices){const button=document.createElement('button'),caption=document.createElement('span');button.type='button';button.className='speech-option metadata-option';button.dataset.prefixValue=choice.value;button.setAttribute('role','option');button.append(caption);choice.button=button;choice.caption=caption;button.onclick=()=>choose(choice);menu.append(button)}document.body.append(menu);
 menu.addEventListener('keydown',event=>{let index=choices.findIndex(choice=>choice.button===document.activeElement);if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);return}if(event.key==='Tab'){close();return}if(['Enter',' '].includes(event.key)&&index>=0){event.preventDefault();choose(choices[index]);return}if(event.key==='ArrowDown')index=(index+1)%choices.length;else if(event.key==='ArrowUp')index=(index+choices.length-1)%choices.length;else if(event.key==='Home')index=0;else if(event.key==='End')index=choices.length-1;else return;event.preventDefault();choices[index].button.focus();choices[index].button.scrollIntoView({block:'nearest'})});
 function bind(){trigger=document.body._speechControls?.get('metadata');if(!trigger)return;trigger.setAttribute('aria-label',tr('前置文字'));trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-controls',menu.id);trigger.onclick=()=>menu.matches(':popover-open')?close():open();trigger.onkeydown=event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();open()}};sync()}
 menu.addEventListener('toggle',()=>trigger?.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));
 window.__TAURI__.event.listen('transcript-sync',event=>{if(['wall','clock','elapsed'].includes(event.payload?.timeMode)){mode=event.payload.timeMode;sync()}}).catch(()=>{});
 window.addEventListener('popup-controls-mounted',bind);window.addEventListener('ui-language-changed',bind);window.addEventListener('resize',()=>{if(menu.matches(':popover-open'))place()});
})();
