(function(){
 const native=window.__TAURI__.window?.getCurrentWindow?.();
 if(!native)return;
 const minimize=document.querySelector('#window-minimize'),maximize=document.querySelector('#window-maximize'),close=document.querySelector('#window-close');
 let refreshSerial=0;
 async function refresh(){
  const serial=++refreshSerial;
  try{
   const expanded=await native.isMaximized();if(serial!==refreshSerial)return;
   if(document.body)document.body.dataset.windowMaximized=String(expanded);
   maximize.setAttribute('data-maximized',String(expanded));
   const label=window.i18n?.text?.(expanded?'还原窗口':'最大化窗口')||(expanded?'还原窗口':'最大化窗口');
   maximize.title=label;maximize.setAttribute('aria-label',label);
  }catch(error){console.warn('Window state unavailable',error)}
 }
 async function run(button,action){
  if(button.disabled)return;button.disabled=true;
  try{await action();await refresh()}
  catch(error){window.notifyUser('窗口操作失败：'+error,{level:'error'})}
  finally{button.disabled=false}
 }
 minimize.onclick=()=>run(minimize,()=>native.minimize());
 maximize.onclick=()=>run(maximize,()=>native.toggleMaximize());
 close.onclick=()=>run(close,async()=>{window.speechTextZoom?.flush();if(window.beforeWindowClose&&await window.beforeWindowClose()===false)return;await native.close()});
 native.onResized(refresh).catch(error=>console.warn('Window resize listener unavailable',error));
 window.addEventListener('ui-language-changed',refresh);refresh();
})();
