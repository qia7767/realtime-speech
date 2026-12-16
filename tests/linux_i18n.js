// Injected only by the Linux native test, on its private Xvfb display.
window.speechLinuxLocaleCheck=async function(label){
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const until=async check=>{const end=Date.now()+6000;while(Date.now()<end){if(await check())return;await pause(50)}throw Error('Timed out: '+label+' '+report.phase)};
 const titles={
  main:['Realtime Speech','Realtime Speech','Realtime Speech','Realtime Speech'],
  transcript:['识别文字','識別文字','Transcript','認識テキスト'],
  translation:['实时翻译','實時翻譯','Live translation','リアルタイム翻訳'],
  history:['识别记录与导出','識別記錄與導出','Records and export','認識履歴とエクスポート'],
  settings:['设置','設定','Settings','設定']
 };
 const report={label,locales:[],phase:'initialization'};
 try{
  await until(()=>window.i18n&&(document.querySelector('.popup-toolbar')||window.speechSettings));
  if(label==='settings')await until(()=>!document.querySelector('#settings-dialog .modal-body').inert);
  const native=window.__TAURI__.window.getCurrentWindow();
  for(const [index,language]of ['zh-CN','zh-TW','en','ja'].entries()){
   report.phase=language+' title';
   await window.__TAURI__.event.emit('linux-set-language',language);
   await until(async()=>{const title=await native.title();return window.i18n.get()===language&&document.documentElement.lang===language&&document.title===titles[label][index]&&title===titles[label][index]});
   if(document.documentElement.lang!==language)throw Error('HTML language mismatch');
   if(label==='main'||label==='settings'){
    if(label==='main'&&!document.querySelector('#settings-dialog').open)document.querySelector('#open-settings').click();
    for(const page of ['recognition','translation','windows','recording','general']){
     report.phase=language+' '+page;
     window.speechSettings.select(page);await pause(30);
     if(document.querySelector('.settings-tab[aria-selected=true]').dataset.settingsPage!==page)throw Error('Settings page mismatch');
     if(page==='windows')await until(()=>{const host=document.querySelector('.appearance-preview-host'),r=host.getBoundingClientRect();return r.width>100&&r.height>30&&host.querySelector('iframe').contentDocument?.querySelector('.popup-surface')});
    }
    window.speechSettings.select('windows');
   }
   if(language==='en'&&label==='translation'&&document.querySelector('#export-translations').getAttribute('aria-label')!=='Export translations')throw Error('Untranslated export label');
   if(language==='ja'&&window.i18n.text('设置窗口连接失败：E42')!=='設定ウィンドウに接続できません：E42')throw Error('Untranslated runtime error');
   report.locales.push({language,title:document.title,nativeTitle:await native.title()});
  }
  if(label==='main'||label==='settings'){
   const select=document.querySelector('#appearance-preset');select.value='paper';select.dispatchEvent(new Event('change'));
   const update=()=>document.querySelector('[data-preset-action=update]');
   if(!update().disabled)throw Error('Unchanged preset update is enabled');
   const input=document.querySelector('.appearance-fields[data-side=window] input[data-field=background]'),original=input.value;
   const edit=value=>{input.value=value;input.dispatchEvent(new Event('input'));input.dispatchEvent(new Event('change'))};
   edit('#123456');if(update().disabled)throw Error('Changed preset update is disabled');
   edit(original);if(!update().disabled)throw Error('Reverted preset update is enabled');
  }
 }catch(error){report.error=String(error)}
 await window.__TAURI__.event.emit('linux-locale-result',report);
};
