// Resize only the device pane; leave enough room for the transcript and controls.
(function(){
 const list=document.getElementById('source'),box=list?.closest('.source'),main=box?.parentElement;
 if(!list||!box||!main)return;
 const output=document.getElementById('transcript'),grip=document.createElement('div');grip.id='source-resizer';grip.className='source-resizer';grip.tabIndex=0;grip.setAttribute('role','separator');grip.setAttribute('aria-orientation','horizontal');grip.setAttribute('aria-controls','source');grip.title='拖动调整音频来源区域高度；双击恢复默认';grip.setAttribute('aria-label','调整音频来源区域高度');box.append(grip);
 const DEFAULT=180,MAX=600;let preferred=DEFAULT,maximum=MAX,frame=0,drag=null;
 const number=value=>Number.parseFloat(value)||0;
 function fit(){
  frame=0;const empty=!list.children.length;grip.hidden=empty;if(empty)return;
  const css=getComputedStyle(main),space=main.clientHeight-number(css.paddingTop)-number(css.paddingBottom);
  let used=0;for(const child of main.children){if(child===box||child===output||getComputedStyle(child).display==='none')continue;const style=getComputedStyle(child);used+=child.getBoundingClientRect().height+number(style.marginTop)+number(style.marginBottom)}
  const reserve=output&&getComputedStyle(output).display!=='none'?Math.max(64,number(getComputedStyle(output).minHeight)):0;
  const chrome=box.getBoundingClientRect().height-list.getBoundingClientRect().height;
  maximum=Math.max(36,Math.min(MAX,Math.floor(space-used-reserve-chrome)));
  const height=Math.max(36,Math.min(preferred,maximum)),value=height+'px';if(list.style.getPropertyValue('--source-list-height')!==value)list.style.setProperty('--source-list-height',value);
  grip.setAttribute('aria-valuemin','36');grip.setAttribute('aria-valuemax',String(maximum));grip.setAttribute('aria-valuenow',String(height));
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(fit)}
 function change(value){preferred=Math.max(36,Math.min(maximum,MAX,Math.round(value)));fit()}
 function save(){window.speechSourceLayout.onChange?.(preferred)}
 function finish(cancel=false){if(!drag)return;const current=drag;drag=null;if(cancel)preferred=current.preferred;document.body.classList.remove('source-resizing');if(grip.hasPointerCapture(current.id))grip.releasePointerCapture(current.id);fit();if(!cancel&&preferred!==current.preferred)save()}
 grip.addEventListener('pointerdown',event=>{if(event.button!==0||drag)return;event.preventDefault();drag={id:event.pointerId,y:event.clientY,height:list.getBoundingClientRect().height,preferred};grip.setPointerCapture(event.pointerId);document.body.classList.add('source-resizing')});
 grip.addEventListener('pointermove',event=>{if(drag?.id===event.pointerId)change(drag.height+event.clientY-drag.y)});
 grip.addEventListener('pointerup',event=>{if(drag?.id===event.pointerId)finish()});grip.addEventListener('pointercancel',()=>finish(true));grip.addEventListener('lostpointercapture',()=>finish(true));
 grip.addEventListener('dblclick',()=>{preferred=DEFAULT;fit();save()});
 grip.addEventListener('keydown',event=>{if(event.key==='Escape'&&drag){event.preventDefault();finish(true);return}if(!['ArrowUp','ArrowDown','Home'].includes(event.key))return;event.preventDefault();if(event.key==='Home')preferred=DEFAULT;else change(list.getBoundingClientRect().height+(event.key==='ArrowUp'?-1:1)*(event.shiftKey?32:16));fit();save()});
 const observer=new ResizeObserver(schedule);observer.observe(main);for(const child of main.children)if(child!==box&&child!==output)observer.observe(child);
 new MutationObserver(schedule).observe(list,{childList:true,subtree:true});window.addEventListener('resize',schedule);window.addEventListener('ui-language-changed',schedule);
 window.speechSourceLayout={preferredHeight:()=>preferred,restore(value){if(Number.isFinite(value)&&value>=36&&value<=MAX)preferred=Math.round(value);schedule()},onChange:null};schedule();
})();
