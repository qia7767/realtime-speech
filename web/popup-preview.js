(function(){
 const S=window.SpeechPopupStyle;
 window.SpeechAppearancePreview=class{
  constructor(host){this.host=host;this.frame=document.createElement('iframe');this.frame.className='appearance-preview-frame';this.frame.title='小窗实时预览';this.frame.tabIndex=-1;host.append(this.frame);this.resize=new ResizeObserver(()=>this.fit());this.resize.observe(host.parentElement)}
  destroy(){this.disposed=true;this.resize.disconnect();this.frame.onload=null;this.frame.remove()}
  async show(kind,style){this.style=style;if(this.kind!==kind){this.kind=kind;const markup=window.SpeechPopupTemplates[kind].replace('<head>','<head><base href="'+new URL('.',document.baseURI).href+'">');this.ready=new Promise(resolve=>{this.frame.onload=()=>{if(this.disposed||!this.frame.contentDocument?.querySelector('#results,#records'))return;this.renderSamples();resolve()}});this.frame.srcdoc=markup}await this.ready;if(this.disposed)return;S.apply(this.frame.contentDocument.body,this.style,{kind:this.kind});this.fit()}
  renderSamples(){const doc=this.frame.contentDocument,body=doc.body;const controls=S.mount(body,this.kind);for(const id of ['capture-toggle','model-load','record-audio','auto-copy']){const button=controls.get(id);if(button)button.disabled=false}const model=controls.get('model-select')?.querySelector('select');if(model)model.value='small';const container=doc.querySelector('#results,#records');container.replaceChildren();const n=(tag,cls,text)=>{const el=doc.createElement(tag);el.className=cls;if(text)el.textContent=text;return el};
   const t=s=>window.i18n?.text(s)||s;for(const [index,[text,translation]]of [['科学连接彼此。','Science connects us.'],['现在可以预览你的窗口样式。','Preview your window appearance here.']].entries()){
    if(index===1){const row=n('div','preview');row.append(n('span','preview-meta','12:30:01 · '+t('系统声音')+'  '),n('span','preview-text',t('实时预览文字会显示在这里。')));container.append(row);continue}
    if(this.kind==='transcript'){const utterance=n('div','utterance'),line=n('div','line'),content=n('span','');content.append(n('span','source',t('系统声音')+' · Test'),n('span','text',text));line.append(n('span','time','12:30:0'+index),content);utterance.append(line,n('div','translation',translation));container.append(utterance)}
    else if(this.kind==='translation'){const row=n('div','row');row.append(n('span','meta','12:30:0'+index+' · '+t('系统声音')),n('span','',translation));container.append(row)}
    else{const row=n('div','row'),check=n('input','');check.type='checkbox';check.checked=true;const content=n('div','row-content');content.append(n('div','meta','12:30:0'+index+' · '+t('系统声音')),n('div','',text),n('div','translation',translation));row.append(check,content);container.append(row)}
   }
   const walker=doc.createTreeWalker(body,NodeFilter.SHOW_TEXT);for(let node=walker.nextNode();node;node=walker.nextNode()){if(node.parentElement.closest('#results,#records'))continue;node.nodeValue=t(node.nodeValue)}
   this.frame.style.height='188px';
  }
  fit(){if(this.disposed||!this.style)return;const width=this.style.previewWidth,available=this.host.parentElement.clientWidth;if(available<=0)return;this.host.style.width=Math.min(width,available)+'px';this.frame.style.width=width+'px';const ratio=Math.min(1,available/width);this.frame.style.transform='scale('+ratio+')';this.host.style.height=188*ratio+'px';this.host.dataset.transparency=String(this.style.backgroundOpacity<100);this.host.style.boxShadow='none'}
 };
})();
