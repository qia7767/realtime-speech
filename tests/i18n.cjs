const fs=require('fs'),vm=require('vm'),assert=require('assert');let emitted=[],eventHandler;const doc={title:'实时语音识别',body:null,documentElement:{lang:''},readyState:'loading',addEventListener(n,f){eventHandler=f}};const window={japaneseMap:{'开始识别':'認識開始'},traditionalMap:{语:'語',识:'識',别:'別'},dispatchEvent(){},__TAURI__:{event:{emit:async(n,v)=>emitted.push([n,v])}}};class Event{constructor(type){this.type=type}}
vm.runInNewContext(fs.readFileSync('web/window-display-messages.js','utf8'),{window});
vm.runInNewContext(fs.readFileSync('web/i18n.js','utf8'),{window,document:doc,Event,Map,WeakMap});window.i18n.set('en');assert.equal(window.i18n.text('开始识别'),'Start recognition');assert.equal(doc.documentElement.lang,'en');window.i18n.set('zh-TW');assert.equal(window.i18n.text('语音识别'),'語音識別');window.i18n.set('ja');assert.equal(window.i18n.text('开始识别'),'認識開始');window.i18n.set('zh-CN');assert.equal(window.i18n.text('开始识别'),'开始识别');assert.equal(emitted.length,4);
const diagnostic='path=/tmp/个人数据 model=small error=42';
for(const [language,label,prefix] of [
 ['zh-CN','导出译文','设置窗口连接失败：'],
 ['zh-TW','匯出譯文','設定視窗連線失敗：'],
 ['en','Export translations','Settings window connection failed: '],
 ['ja','訳文をエクスポート','設定ウィンドウに接続できません：']
]){
 window.i18n.set(language,false);
 assert.equal(window.i18n.text('导出译文'),label);
 assert.equal(window.i18n.text('设置窗口连接失败：'+diagnostic),prefix+diagnostic);
}
window.i18n.set('en',false);assert.equal(window.i18n.text('请将语音语言设为英语'),'Set the spoken language to English');
window.i18n.set('ja',false);assert.equal(window.i18n.text('识别任务积压 12 段，正在依次处理'),'認識処理が 12 件待機中です。順番に処理します');assert.equal(window.i18n.text('加载模型失败：'+diagnostic),'モデルを読み込めません：'+diagnostic);
assert.equal(emitted.length,4);console.log('Four interface languages, broadcast, export labels and localized runtime errors OK');
