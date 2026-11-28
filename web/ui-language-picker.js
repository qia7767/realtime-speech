(function(){
 const select=document.querySelector('#ui-language'),picker=document.querySelector('#ui-language-picker'),trigger=document.querySelector('#ui-language-trigger'),menu=document.querySelector('#ui-language-menu'),flag=document.querySelector('#ui-language-flag'),current=document.querySelector('#ui-language-current');
 const options=[...menu.querySelectorAll('.language-option')];
 function sync(){const selected=options.find(option=>option.dataset.value===select.value)||options[0];flag.src='flags/'+selected.dataset.icon+'.svg';current.textContent=selected.dataset.label;for(const option of options){const active=option===selected;option.setAttribute('aria-selected',String(active));option.tabIndex=active?0:-1}}
 function close(focus=false){menu.hidden=true;trigger.setAttribute('aria-expanded','false');picker.classList.remove('open-up');if(focus)trigger.focus()}
 function open(){if(trigger.disabled)return;menu.hidden=false;trigger.setAttribute('aria-expanded','true');picker.classList.remove('open-up');const boundary=picker.closest('.modal-body')||picker.closest('dialog');if(boundary&&menu.getBoundingClientRect().bottom>boundary.getBoundingClientRect().bottom-8)picker.classList.add('open-up');(options.find(option=>option.dataset.value===select.value)||options[0]).focus()}
 function choose(option){if(select.value!==option.dataset.value){select.value=option.dataset.value;select.dispatchEvent(new Event('change',{bubbles:true}))}sync();close(true)}
 trigger.addEventListener('click',()=>menu.hidden?open():close());
 trigger.addEventListener('keydown',event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();open()}});
 for(const [index,option] of options.entries()){
  option.addEventListener('click',()=>choose(option));
  option.addEventListener('keydown',event=>{let next=index;if(event.key==='ArrowDown')next=(index+1)%options.length;else if(event.key==='ArrowUp')next=(index+options.length-1)%options.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=options.length-1;else if(event.key==='Escape'){event.preventDefault();close(true);return}else if(event.key==='Tab'){close();return}else return;event.preventDefault();options[next].focus()});
 }
 document.addEventListener('click',event=>{if(!picker.contains(event.target)&&!menu.hidden)close()});
 select.addEventListener('change',sync);window.addEventListener('ui-language-changed',sync);window.uiLanguagePicker={sync};sync();
})();
