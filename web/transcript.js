const {invoke}=window.__TAURI__.core, {listen,emit}=window.__TAURI__.event;
const results=document.querySelector('#results');
const lines=new Map(),previews=new Map();
function selected(){const s=window.getSelection();return !!s&&!s.isCollapsed&&s.toString().length>0}
function enableCopy(el,getText){el.tabIndex=0;el.setAttribute('role','button');const copy=async()=>{if(selected())return;const text=getText();if(!text)return;try{await invoke('copy_text',{text});window.notifyUser('已复制到剪贴板',{level:'success',forward:true});}catch(e){window.notifyUser('复制失败：'+e,{level:'error',forward:true})}};el.addEventListener('click',copy);el.addEventListener('keydown',e=>{if(e.key==='Enter')copy()});}
function selectionInside(el){const s=window.getSelection();return !!s&&!s.isCollapsed&&(el.contains(s.anchorNode)||el.contains(s.focusNode));}
let latestSnapshot=null,bilingual=false,translationEnabled=false;const bilingualButton=document.querySelector('#bilingual');
let bilingualPending=false;
bilingualButton.onclick=async()=>{if(bilingualPending)return;bilingualPending=true;try{if(!bilingual&&!translationEnabled){if(window.speechToolbar)await window.speechToolbar.ensureTranslation();else await emit('capture-control',{request:'bilingual',action:'bilingual'})}bilingual=!bilingual;bilingualButton.setAttribute('aria-pressed',String(bilingual));window.notifyUser(bilingual?'已开启双语显示':'已关闭双语显示',{level:'success',forward:true});if(latestSnapshot&&!selected())sync(latestSnapshot)}catch(e){window.notifyUser(e.message||String(e),{level:'error',forward:true})}finally{bilingualPending=false}};
function textIfChanged(el,text){if(el.textContent!==text)el.textContent=text}
function sync(snapshot){
 latestSnapshot=snapshot;const scale=Number(snapshot.textScales?.popout??snapshot.textScale);if(Number.isFinite(scale)&&scale>=70&&scale<=200)results.style.setProperty('--transcript-scale',String(scale/100));
 const atBottom=results.scrollHeight-results.scrollTop-results.clientHeight<60;
 const wantedLines=new Set(snapshot.lines.map(x=>x.key)),wantedPreviews=new Set(snapshot.previews.map(x=>x.key));
 for(const [key,item] of lines){if(!wantedLines.has(key)){item.container.remove();lines.delete(key)}}
 for(const [key,item] of previews){if(!wantedPreviews.has(key)&&!selectionInside(item.el)){item.el.remove();previews.delete(key)}}
 const empty=results.querySelector('.empty');if((snapshot.lines.length||snapshot.previews.length)&&empty)empty.remove();
 if(!snapshot.lines.length&&!snapshot.previews.length&&!empty){const n=document.createElement('div');n.className='empty';n.textContent='识别结果会显示在这里';results.append(n)}
 for(const v of snapshot.lines){let item=lines.get(v.key);if(!item){const container=document.createElement('div'),line=document.createElement('div'),time=document.createElement('span'),content=document.createElement('span'),source=document.createElement('span'),text=document.createElement('span'),translation=document.createElement('div');container.className='utterance';line.className='line';time.className='time';source.className='source';text.className='text';translation.className='translation';content.append(source,text);line.append(time,content);container.append(line,translation);item={container,time,source,text,translation,value:v};enableCopy(line,()=>item.value.text);enableCopy(translation,()=>item.value.translation);results.append(container);lines.set(v.key,item)}item.value=v;textIfChanged(item.time,v.time);textIfChanged(item.source,window.i18n?.source?.(v.source)||(v.source||'音频'));textIfChanged(item.text,v.text);textIfChanged(item.translation,v.translation||'');item.translation.style.display=bilingual&&v.translation?'block':'none';}
 for(const v of snapshot.previews){let item=previews.get(v.key);if(!item){let el=document.createElement('div');el.className='preview';el.title='点击复制预览原文；选中文字可局部复制';const meta=document.createElement('span'),body=document.createElement('span');meta.className='preview-meta';body.className='preview-text';el.append(meta,body);item={el,meta,body,displayedText:v.text};enableCopy(el,()=>item.displayedText);previews.set(v.key,item);results.append(el)}if(!selectionInside(item.el)){const sourceName=window.i18n?.source?.(v.source)||(v.source||'音频');if(window.SpeechMetadata)window.SpeechMetadata.fill(item.meta,v.time,sourceName);else textIfChanged(item.meta,`${v.time}  [${sourceName}] `);textIfChanged(item.body,v.text+' …'+(bilingual&&v.translation?'  /  '+v.translation+' …':''));item.displayedText=v.text;}}
 if(atBottom)results.scrollTop=results.scrollHeight;
}
document.addEventListener('selectionchange',()=>{if(latestSnapshot&&!selected())sync(latestSnapshot)});
window.addEventListener?.('ui-language-changed',()=>{if(latestSnapshot&&!selected())sync(latestSnapshot)});
listen('translation-state',e=>{translationEnabled=!!e.payload.enabled}).catch(()=>{});
listen('transcript-sync',e=>sync(e.payload)).then(()=>emit('transcript-request')).catch(e=>{results.textContent='文字窗口连接失败：'+e});
