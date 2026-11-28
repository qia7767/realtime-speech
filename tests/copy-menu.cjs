const fs=require('fs'),vm=require('vm'),assert=require('assert');
class Element{
 constructor(tag='div'){this.nodeType=1;this.tagName=tag.toUpperCase();this.children=[];this.listeners={};this.attrs={};this.style={};this.hidden=false;this.textContent='';this.parentElement=null}
 setAttribute(k,v){this.attrs[k]=v}append(...nodes){for(const n of nodes){if(n.parentElement)n.parentElement.children=n.parentElement.children.filter(x=>x!==n);n.parentElement=this;this.children.push(n)}}
 addEventListener(k,fn){this.listeners[k]=fn}contains(node){return node===this||this.children.some(x=>x.contains(node))}closest(selector){return selector==='input,textarea'&&['INPUT','TEXTAREA'].includes(this.tagName)?this:null}
 getBoundingClientRect(){return {left:0,top:0,right:400,bottom:300,width:150,height:40}}focus(){this.focused=true}
}
const listeners={},body=new Element('body'),dialog=new Element('dialog'),target=new Element('h1'),field=new Element('textarea');let modal=false,selected=true,copied=[],notices=[],language='zh-CN';
body.append(target,field);field.value='甲乙丙丁';field.selectionStart=1;field.selectionEnd=3;
const selection={get isCollapsed(){return !selected},rangeCount:1,toString:()=>selected?'选择的文本':'',getRangeAt:()=>({getClientRects:()=>[{left:10,right:120,top:10,bottom:30}],intersectsNode:()=>true})};
const document={body,activeElement:null,createElement:tag=>new Element(tag),querySelectorAll:()=>modal?[dialog]:[],addEventListener:(name,cb)=>listeners[name]=cb};
const window={innerWidth:400,innerHeight:300,getSelection:()=>selection,i18n:{text:()=>language==='en'?'Copy':'复制'},notifyUser:(message,opts)=>notices.push({message,opts}),addEventListener(){},__TAURI__:{core:{invoke:async(name,args)=>{assert.equal(name,'copy_text');copied.push(args.text)}}}};
vm.runInNewContext(fs.readFileSync('web/copy-menu.js','utf8'),{window,document,Array,Number});
const rightClick=(el,x=30,y=20)=>{const event={target:el,clientX:x,clientY:y,preventDefault(){this.prevented=true}};listeners.contextmenu(event);return event};
(async()=>{
 let event=rightClick(target);assert(event.prevented);let menu=body.children.find(x=>x.className==='copy-context-menu');assert(menu&&!menu.hidden);assert.equal(menu.children.length,1);assert.equal(menu.children[0].children[0].textContent,'复制');assert(selected);
 await menu.children[0].listeners.click();assert.deepEqual(copied,['选择的文本']);assert(menu.hidden);assert(selected);assert(notices.some(n=>n.message==='已复制到剪贴板'));
 event=rightClick(target,300,200);assert(!event.prevented);assert(menu.hidden);
 selected=false;event=rightClick(target);assert(!event.prevented);assert(menu.hidden);
 document.activeElement=field;event=rightClick(field);assert(event.prevented);await menu.children[0].listeners.click();assert.equal(copied.at(-1),'乙丙');
 field.type='password';assert(!rightClick(field).prevented);field.type='text';
 selected=true;language='en';modal=true;event=rightClick(target);assert(event.prevented);assert.equal(menu.parentElement,dialog);assert.equal(menu.children[0].children[0].textContent,'Copy');
 let escaped=false;listeners.keydown({key:'Escape',preventDefault(){escaped=true}});assert(escaped&&menu.hidden);
 for(const name of ['index','translation','transcript','history']){const html=fs.readFileSync(`web/${name}.html`,'utf8');assert(html.includes('src="copy-menu.js"'));assert(html.includes('href="copy-menu.css"'))}
 console.log('Selection-only copy menu, editable fields, modal, localization and preservation OK');
})().catch(e=>{console.error(e);process.exitCode=1});
