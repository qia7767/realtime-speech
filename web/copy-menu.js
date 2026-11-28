(function(){
 const menu=document.createElement('div');menu.className='copy-context-menu';menu.hidden=true;menu.setAttribute('role','menu');
 const button=document.createElement('button');button.type='button';button.className='copy-context-action';button.setAttribute('role','menuitem');
 const label=document.createElement('span'),shortcut=document.createElement('span');shortcut.className='copy-context-shortcut';shortcut.textContent='Ctrl+C';button.append(label,shortcut);menu.append(button);
 let selectedText='';
 function dismiss(){menu.hidden=true;selectedText=''}
 function selectedAt(event){
  const target=event.target?.nodeType===1?event.target:event.target?.parentElement;
  const field=target?.closest?.('input,textarea');
  if(field){
   if(field.type==='password'||document.activeElement!==field)return '';
   const start=field.selectionStart,end=field.selectionEnd;
   return Number.isInteger(start)&&Number.isInteger(end)&&end>start?field.value.slice(start,end):'';
  }
  const selection=window.getSelection();if(!selection||selection.isCollapsed||!selection.rangeCount)return '';
  const text=selection.toString();if(!text)return '';
  const range=selection.getRangeAt(0),rects=Array.from(range.getClientRects());
  const keyboard=event.clientX===0&&event.clientY===0;
  if(!keyboard&&!rects.some(r=>event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom))return '';
  if(keyboard&&target&&!range.intersectsNode(target))return '';
  return text;
 }
 document.addEventListener('contextmenu',event=>{
  dismiss();const text=selectedAt(event);if(!text)return;
  event.preventDefault();selectedText=text;label.textContent=window.i18n?.text?.('复制')||'复制';
  const dialogs=document.querySelectorAll('dialog:modal'),host=dialogs.length?dialogs[dialogs.length-1]:document.body;host.append(menu);menu.hidden=false;
  const rect=menu.getBoundingClientRect(),boundary=host===document.body?{left:0,top:0,right:window.innerWidth,bottom:window.innerHeight}:host.getBoundingClientRect();
  const x=event.clientX||boundary.left+12,y=event.clientY||boundary.top+12;
  menu.style.left=Math.max(boundary.left+6,Math.min(x,boundary.right-rect.width-6))+'px';menu.style.top=Math.max(boundary.top+6,Math.min(y,boundary.bottom-rect.height-6))+'px';
  if(event.clientX===0&&event.clientY===0)button.focus({preventScroll:true});
 },true);
 menu.addEventListener('mousedown',event=>event.preventDefault());
 button.addEventListener('click',async()=>{const text=selectedText;if(!text)return;dismiss();try{await window.__TAURI__.core.invoke('copy_text',{text});window.notifyUser?.('已复制到剪贴板',{level:'success'})}catch(error){window.notifyUser?.('复制失败：'+error,{level:'error'})}});
 document.addEventListener('pointerdown',event=>{if(!menu.hidden&&!menu.contains(event.target))dismiss()},true);
 document.addEventListener('keydown',event=>{if(!menu.hidden&&event.key==='Escape'){dismiss();event.preventDefault()}},true);
 window.addEventListener('resize',dismiss);document.addEventListener('scroll',dismiss,true);
})();
