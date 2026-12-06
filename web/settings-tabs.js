(function(){
 const dialog=document.querySelector('#settings-dialog');
 if(!dialog)return;
 const tabs=[...dialog.querySelectorAll('[data-settings-page]')],body=dialog.querySelector('.modal-body');
 function select(page,focus=false){
  const selected=tabs.find(tab=>tab.dataset.settingsPage===page);if(!selected)return;
  for(const tab of tabs){const active=tab===selected;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;document.getElementById(tab.getAttribute('aria-controls')).hidden=!active}
  body.scrollTop=0;
  dialog.dataset.page=page;
  dialog.dispatchEvent(new CustomEvent('settings-page-changed',{detail:page}));
  if(focus){selected.focus();selected.scrollIntoView({block:'nearest',inline:'nearest'})}
 }
 tabs.forEach((tab,index)=>{
  tab.addEventListener('click',()=>select(tab.dataset.settingsPage));
  tab.addEventListener('keydown',event=>{
   let next;if(event.key==='ArrowRight')next=(index+1)%tabs.length;else if(event.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=tabs.length-1;else return;
   event.preventDefault();select(tabs[next].dataset.settingsPage,true);
  });
 });
 window.speechSettings={select};
})();
