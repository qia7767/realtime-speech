(function(){
 const invoke=window.__TAURI__.core.invoke;
 for(const [id,kind]of Object.entries({'reset-main-window':'main','reset-popup-windows':'popups','reset-all-windows':'all'})){
  const button=document.getElementById(id);if(!button)continue;button.onclick=async()=>{button.disabled=true;try{await invoke('reset_window_geometry',{kind});window.notifyUser('窗口尺寸与位置已重置',{level:'success'})}catch(error){window.notifyUser('重置窗口失败：'+error,{level:'error'})}finally{button.disabled=false}};
 }
})();
