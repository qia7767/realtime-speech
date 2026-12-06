(function(){
 const type=document.body.dataset.popup,key=type==='transcript'?'popout':type||'main';
 if(document.body.dataset.settingsWindow)return;
 const result=document.querySelector(type==='history'?'#records':type?'#results':'#transcript');if(!result)return;
 const property=type==='translation'?'--translation-scale':type==='history'?'--history-scale':'--transcript-scale';
 let value=100,requested=null,timer,lastWheel=0;
 function paint(){result.style.setProperty(property,String(value/100));document.querySelectorAll('.popup-font-value').forEach(el=>el.textContent=value+'%')}
 function flush(){clearTimeout(timer);timer=null;if(requested!==null)window.__TAURI__.event.emit('text-scale-change',{key,value:requested}).catch(()=>{})}
 function set(next){value=Math.max(70,Math.min(200,Math.round(next)));requested=value;paint();clearTimeout(timer);timer=setTimeout(flush,80)}
 document.addEventListener('wheel',event=>{if(!event.ctrlKey||event.altKey||event.metaKey||!event.deltaY||!document.hasFocus())return;event.preventDefault();if(document.querySelector('dialog[open]'))return;const now=performance.now();if(now-lastWheel<50)return;lastWheel=now;set(value+(event.deltaY<0?10:-10))},{passive:false});
 document.addEventListener('click',event=>{const step=event.target.closest('[data-font-step]');if(step)set(value+Number(step.dataset.fontStep)*10);if(event.target.closest('[data-font-reset]'))set(100)});
 document.addEventListener('keydown',event=>{if(!event.ctrlKey||event.altKey||event.metaKey||document.querySelector('dialog[open]')||event.target.closest('input,textarea,[contenteditable]'))return;if(['0','+','=','-'].includes(event.key)){event.preventDefault();set(event.key==='0'?100:value+(event.key==='-'?-10:10))}});
 window.__TAURI__.event.listen('transcript-sync',event=>{const next=event.payload?.textScales?.[key];if(!Number.isFinite(next)||next<70||next>200)return;if(requested!==null&&next!==requested){paint();return}value=next;requested=null;paint()}).catch(()=>{});
 window.addEventListener('popup-controls-mounted',paint);window.addEventListener('blur',flush);window.addEventListener('pagehide',flush);window.speechTextZoom={set,flush,get:()=>value};paint();
})();
