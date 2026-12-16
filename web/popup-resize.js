// Match the resize targets to the visible surface, including shadowed pop-outs.
(function(){
 if(!document.body.dataset.popup||!window.__TAURI__?.core)return;
 const layer=document.createElement('div');layer.className='popup-resize-frame';layer.setAttribute('aria-hidden','true');
 for(const direction of ['North','NorthEast','East','SouthEast','South','SouthWest','West','NorthWest']){
  const edge=document.createElement('div');edge.className='popup-resize-edge';edge.dataset.resizeDirection=direction;
  edge.addEventListener('pointerdown',async event=>{
   if(event.button!==0||document.body.dataset.windowMaximized==='true')return;
   event.preventDefault();event.stopPropagation();window.speechHoverTips?.hide();
   try{const native=window.__TAURI__.window?.getCurrentWindow?.();if(native?.startResizeDragging)await native.startResizeDragging(direction);else await window.__TAURI__.core.invoke('plugin:window|start_resize_dragging',{value:direction})}
   catch(error){window.notifyUser?.('窗口操作失败：'+error,{level:'error'})}
  });layer.append(edge);
 }
 document.body.append(layer);
 window.addEventListener('popup-controls-mounted',()=>{if(layer.parentElement!==document.body)document.body.append(layer)});
})();
