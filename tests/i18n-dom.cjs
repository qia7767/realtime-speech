const fs=require('fs'),vm=require('vm'),assert=require('assert');
class Element{
 constructor(tag,id='',classes=[]){this.nodeType=1;this.tagName=tag.toUpperCase();this.id=id;this.classes=classes;this.children=[];this.attrs={};this.dataset={};this.value='';this.parentElement=null}
 append(...nodes){for(const node of nodes){node.parentElement=this;this.children.push(node)}}
 matches(selector){if(selector==='.empty')return this.classes.includes('empty');if(selector==='#context-preset option[value=""]')return this.tagName==='OPTION'&&this.value===''&&this.parentElement?.id==='context-preset';return false}
 closest(selectors){const parts=selectors.split(',');for(let n=this;n;n=n.parentElement)for(const s of parts){if(s[0]==='#'&&n.id===s.slice(1))return n;if(s[0]==='.'&&n.classes.includes(s.slice(1)))return n;if(n.tagName.toLowerCase()===s)return n}return null}
 hasAttribute(k){return Object.hasOwn(this.attrs,k)}getAttribute(k){return this.attrs[k]}setAttribute(k,v){this.attrs[k]=v}
}
class Text{constructor(value){this.nodeType=3;this.nodeValue=value;this.parentElement=null}}
const body=new Element('body'),textarea=new Element('textarea'),preset=new Element('select','context-preset'),placeholder=new Element('option'),userOption=new Element('option'),results=new Element('div','results'),empty=new Element('div','',['empty']),line=new Element('div','',['line']);
textarea.setAttribute('placeholder','可选，如：网吧、开店、投资');placeholder.value='';placeholder.append(new Text('选择已保存的提示词'));userOption.value='开始识别';userOption.append(new Text('开始识别'));preset.append(placeholder,userOption);empty.append(new Text('识别结果会显示在这里'));line.append(new Text('开始识别'));results.append(empty,line);body.append(textarea,preset,results);
const flattened=root=>root.children.flatMap(n=>n.nodeType===1?[n,...flattened(n)]:[n]);let start,observer,events=[],nativeTitles=[],changed=0;
const document={title:'识别文字',body,documentElement:{},readyState:'loading',addEventListener(_,fn){start=fn},createTreeWalker(root){const nodes=flattened(root);let i=0;return{nextNode(){return nodes[i++]||null}}}};
const window={traditionalMap:{识:'識',别:'別',语:'語'},japaneseMap:{'识别文字':'認識テキスト'},dispatchEvent(){changed++},__TAURI__:{window:{getCurrentWindow(){return{setTitle:async title=>nativeTitles.push(title)}}},event:{listen:async()=>{},emit:async(name,value)=>events.push([name,value])}}};
class Observer{constructor(cb){observer=cb}observe(){}}class Event{constructor(type){this.type=type}}
vm.runInNewContext(fs.readFileSync('web/i18n.js','utf8'),{window,document,Event,MutationObserver:Observer,NodeFilter:{SHOW_ELEMENT:1,SHOW_TEXT:4},Map,WeakMap});start();
window.i18n.set('en',false);
assert.equal(textarea.getAttribute('placeholder'),'Optional, e.g. names or technical terms');
assert.equal(placeholder.children[0].nodeValue,'Select a saved hint');
assert.equal(userOption.children[0].nodeValue,'开始识别');
assert.equal(empty.children[0].nodeValue,'Transcripts appear here');
assert.equal(line.children[0].nodeValue,'开始识别');
assert.equal(document.title,'Transcript');assert.deepEqual(nativeTitles,['Transcript']);
const newEmpty=new Element('div','',['empty']);newEmpty.parentElement=results;newEmpty.append(new Text('识别结果会显示在这里'));observer([{type:'childList',addedNodes:[newEmpty]}]);assert.equal(newEmpty.children[0].nodeValue,'Transcripts appear here');
window.i18n.set('en',false);assert.equal(changed,1);assert.equal(nativeTitles.length,1);
window.i18n.set('ja',false);assert.equal(document.title,'認識テキスト');
window.i18n.set('zh-CN',false);assert.equal(document.title,'识别文字');assert.equal(textarea.getAttribute('placeholder'),'可选，如：网吧、开店、投资');assert.equal(userOption.children[0].nodeValue,'开始识别');
assert.equal(window.i18n.source('系统声音 · Device'), '系统声音 · Device');
window.i18n.set('en',false);assert.equal(window.i18n.source('系统声音 · Device'), 'System audio · Device');
setImmediate(()=>{assert(events.some(([name])=>name==='ui-language-request'));console.log('Localized native titles, placeholders, empty states and protected user text OK')});
