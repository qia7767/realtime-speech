(function(){
 const select=document.querySelector('#direction'),picker=document.querySelector('#direction-picker'),trigger=document.querySelector('#direction-trigger'),menu=document.querySelector('#direction-menu'),from=document.querySelector('#direction-from-flag'),to=document.querySelector('#direction-to-flag'),current=document.querySelector('#direction-current'),zhFlag=document.querySelector('#zh-direction-flag'),zhLabel=document.querySelector('#zh-direction-label');
 const options=[...menu.querySelectorAll('.language-option')];let variant='zh-Hans';
 function sync(value){if(value)variant=value;const traditional=variant==='zh-Hant',zh=traditional?'中文（繁體）':'中文（简体）',zhIcon=traditional?'hk':'cn';zhFlag.src='flags/'+zhIcon+'.svg';zhLabel.textContent=zh+' → 英语';const styles={'zh-en':[zhIcon,'us',zh+' → 英语'],'en-zh':['us','cn','英语 → 中文（简体）'],'yue-en':['hk','us','粤语 → 英语（试验）'],'en-yue':['us','hk','英语 → 粤语（试验）']},chosen=styles[select.value]||styles['zh-en'];from.src='flags/'+chosen[0]+'.svg';to.src='flags/'+chosen[1]+'.svg';current.textContent=chosen[2];for(const option of options){const active=option.dataset.value===select.value;option.setAttribute('aria-selected',String(active));option.tabIndex=active?0:-1}}
 function close(focus=false){menu.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus()}
 function open(){if(trigger.disabled)return;menu.hidden=false;trigger.setAttribute('aria-expanded','true');(options.find(option=>option.dataset.value===select.value)||options[0]).focus()}
 trigger.addEventListener('click',()=>menu.hidden?open():close());trigger.addEventListener('keydown',event=>{if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();open()}});
 for(const [index,option] of options.entries()){
  option.addEventListener('click',()=>{if(select.value!==option.dataset.value){select.value=option.dataset.value;select.dispatchEvent(new Event('change',{bubbles:true}))}sync();close(true)});
  option.addEventListener('keydown',event=>{let next=index;if(event.key==='ArrowDown')next=(index+1)%options.length;else if(event.key==='ArrowUp')next=(index+options.length-1)%options.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=options.length-1;else if(event.key==='Escape'){event.preventDefault();close(true);return}else if(event.key==='Tab'){close();return}else return;event.preventDefault();options[next].focus()});
 }
 document.addEventListener('click',event=>{if(!picker.contains(event.target)&&!menu.hidden)close()});select.addEventListener('change',()=>sync());
 window.translationDirectionPicker={sync,setDisabled(disabled){trigger.disabled=disabled;if(disabled)close()}};sync();
})();
