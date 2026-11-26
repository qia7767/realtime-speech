const pinButton=document.querySelector('#pin-window');
let pinned=pinButton.getAttribute('aria-pressed')==='true';
function updatePin(){pinButton.setAttribute('aria-pressed',String(pinned));pinButton.title=pinned?'取消窗口置顶':'窗口置顶';pinButton.setAttribute('aria-label',pinButton.title);}
updatePin();
pinButton.onclick=async()=>{pinButton.disabled=true;try{await window.__TAURI__.core.invoke('set_window_pin',{pinned:!pinned});pinned=!pinned;updatePin();window.notifyUser(pinned?'窗口已置顶':'窗口已取消置顶',{level:'success'});}catch(e){window.notifyUser('窗口置顶设置失败：'+e,{level:'error'})}finally{pinButton.disabled=false}};
