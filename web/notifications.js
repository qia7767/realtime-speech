(function(){
 const dock=document.querySelector('#toastDock');
 window.notifyUser=function(message,{level='info',detail='',forward=false,duration=3600}={}){
  if(!dock)return;
  const dialogs=document.querySelectorAll('dialog:modal');const target=dialogs.length?dialogs[dialogs.length-1]:document.body;if(dock.parentElement!==target)target.append(dock);
  const toast=document.createElement('div');toast.className=`toast ${level}`;toast.setAttribute('role',level==='error'?'alert':'status');
  const close=document.createElement('button');close.className='toast-close';close.type='button';close.setAttribute('aria-label','关闭提示');close.textContent='×';
  const title=document.createElement('div');title.className='toast-title';title.textContent=String(message);toast.append(close,title);
  if(detail){const info=document.createElement('div');info.className='toast-detail';info.textContent=String(detail);toast.append(info)}
  dock.append(toast);while(dock.children.length>4)dock.firstElementChild.remove();
  let timer;const dismiss=()=>{if(toast.classList.contains('fade-out'))return;clearTimeout(timer);toast.classList.add('fade-out');timer=setTimeout(()=>toast.remove(),450)};close.addEventListener('click',dismiss);timer=setTimeout(dismiss,level==='error'?Math.max(duration,6500):duration);
  if(forward)window.__TAURI__.event.emit('operation-status',{message:String(message),level}).catch(()=>{});
 };
})();
