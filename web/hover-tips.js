(function(){
 const tip=document.createElement('div');tip.id='speech-hover-tip';tip.className='speech-hover-tip';tip.setAttribute('role','tooltip');tip.hidden=true;
 const held=new Map();let hovered=null,focused=null,owner=null,timer,blocked;
 const text=el=>el?(held.get(el)??el.getAttribute('title')??(el.matches('button')&&!el.textContent.trim()?el.getAttribute('aria-label'):'')??''):'';
 const find=node=>{for(let el=node?.nodeType===1?node:node?.parentElement;el;el=el.parentElement){if(el.closest('[role=listbox]'))return null;if(text(el).trim())return el}return null};
 function hide(){clearTimeout(timer);tip.hidden=true;if(owner){const ids=(owner.getAttribute('aria-describedby')||'').split(/\s+/).filter(id=>id&&id!==tip.id);if(ids.length)owner.setAttribute('aria-describedby',ids.join(' '));else owner.removeAttribute('aria-describedby')}owner=null}
 function position(){if(!owner?.isConnected){hide();return}const r=owner.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;tip.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+(r.width-w)/2))+'px';tip.style.top=Math.max(8,r.bottom+h+14<innerHeight?r.bottom+7:r.top-h-7)+'px'}
 function show(el){if(!el?.isConnected||el===blocked||!document.hasFocus()||el.getAttribute('aria-expanded')==='true')return;const value=text(el);if(!value.trim())return;const host=el.closest('dialog:modal')||document.body;if(tip.parentElement!==host)host.append(tip);owner=el;tip.textContent=value;tip.hidden=false;tip.style.maxWidth=Math.min(320,innerWidth-16)+'px';const ids=new Set((el.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));ids.add(tip.id);el.setAttribute('aria-describedby',[...ids].join(' '));position()}
 function schedule(){hide();const next=hovered||focused;if(next&&next!==blocked)timer=setTimeout(()=>show(next),400)}
 function restore(el){const value=held.get(el);held.delete(el);if(value)el.setAttribute('title',value)}
 function pointer(node){const path=new Set();for(let el=node?.nodeType===1?node:null;el;el=el.parentElement)if(held.has(el)||el.hasAttribute('title'))path.add(el);for(const el of held.keys())if(!path.has(el))restore(el);for(const el of path){const title=el.getAttribute('title');if(title!==null){held.set(el,title);el.removeAttribute('title')}}const next=find(node);if(next!==hovered){hovered=next;blocked=null;schedule()}}
 document.addEventListener('pointerover',e=>pointer(e.target),true);document.addEventListener('pointerout',e=>pointer(e.relatedTarget),true);document.addEventListener('pointerdown',()=>{blocked=hovered;hide()},true);
 document.addEventListener('focusin',e=>{focused=e.target.matches?.(':focus-visible')?find(e.target):null;if(!hovered)schedule()});document.addEventListener('focusout',()=>{focused=null;if(!hovered)hide()});
 document.addEventListener('scroll',hide,true);document.addEventListener('wheel',hide,{passive:true,capture:true});window.addEventListener('resize',hide);window.addEventListener('blur',()=>{hide();hovered=focused=null;for(const el of [...held.keys()])restore(el)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!tip.hidden){e.preventDefault();e.stopImmediatePropagation();blocked=owner;hide()}},true);
 window.addEventListener('ui-language-changed',()=>{hide();hovered=focused=null;for(const el of [...held.keys()])restore(el)});
 new MutationObserver(records=>{for(const record of records){const el=record.target;if(!held.has(el))continue;const title=el.getAttribute('title');if(title!==null){held.set(el,title);el.removeAttribute('title');if(owner===el&&!tip.hidden){tip.textContent=title;position()}}}}).observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['title']});
 window.speechHoverTips={hide,text};
})();
