const fs=require('fs'),vm=require('vm'),assert=require('assert');
let created=0,replacements=0,copied=[];
class Element{
 constructor(){this.children=[];this.style={setProperty(){}};this.listeners={};this.textContent='';this.scrollHeight=1;this.scrollTop=0;this.clientHeight=1;this.value=''}
 append(...items){this.children.push(...items)}
 replaceChildren(...items){replacements++;this.children=items}
 setAttribute(){}addEventListener(type,handler){this.listeners[type]=handler}
}
const ids=['translation-source','translation-target','toggle','state','results','toggle-translations','copy-translations','clear-translations','export-translations'];
const els=Object.fromEntries(ids.map(id=>[id,new Element()]));const callbacks={};
const document={querySelector:s=>els[s.slice(1)],createElement:()=>{created++;return new Element()},addEventListener(){}};
const window={getSelection:()=>({isCollapsed:true,toString:()=>''}),notifyUser(){},__TAURI__:{core:{invoke:async(name,args)=>{if(name==='copy_text')copied.push(args.text)}},event:{listen:async(name,fn)=>callbacks[name]=fn,emit:async()=>{}}}};
vm.runInNewContext(fs.readFileSync('web/translation.js','utf8'),{window,document,Map,Set,console});
(async()=>{
 await new Promise(resolve=>setImmediate(resolve));
 const lines=Array.from({length:300},(_,i)=>({key:String(i),time:'00:01',source:'音频',translation:`Line ${i}`,translation_direction:'zh-en'}));
 const update=()=>callbacks['transcript-sync']({payload:{lines,previews:[]}});
 update();const first=els.results.children[0],createdAtStart=created,replacedAtStart=replacements;
 for(let i=0;i<10;i++)update();
 assert.equal(created,createdAtStart,'unchanged snapshots must not recreate rows');
 assert.equal(replacements,replacedAtStart,'unchanged snapshots must not replace the result tree');
 lines[0]={...lines[0],translation:'Changed'};update();assert.strictEqual(els.results.children[0],first);assert.equal(first.children[1].textContent,'Changed');
 await first.listeners.click();assert.deepEqual(copied,['Changed']);
 lines.push({key:'new',time:'00:02',source:'音频',translation:'New'});update();assert.strictEqual(els.results.children[0],first);assert.equal(created,createdAtStart+4);
 console.log('Translation snapshots reuse 300 rows; updates and copy remain current');
})().catch(error=>{console.error(error);process.exitCode=1});
