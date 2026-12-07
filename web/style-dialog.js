// Style confirmations use the same layout and interaction rules as PaperBridge.
(function(){
 let queue=Promise.resolve(),sequence=0;
 const tr=text=>window.i18n?.text(text)||text;
 function show(message,options={}){return new Promise(resolve=>{
  const dialog=document.createElement('dialog'),form=document.createElement('form'),heading=document.createElement('h2');
  dialog.className='style-confirm-dialog'+(options.actions?' style-choice-dialog':'');
  dialog.id=options.actions?'style-save-dialog':'appearance-confirm-dialog';form.method='dialog';
  heading.id='style-confirm-title-'+(++sequence);heading.textContent=tr(options.title||'确认操作');dialog.setAttribute('aria-labelledby',heading.id);form.append(heading);
  if(message){const text=document.createElement('p');text.id='style-confirm-description-'+sequence;text.textContent=tr(message);dialog.setAttribute('aria-describedby',text.id);form.append(text)}
  let input;
  if(options.input!==undefined){const label=document.createElement('label');label.textContent=tr('预设名称');input=document.createElement('input');input.type='text';input.required=true;input.maxLength=64;input.value=options.input;input.setAttribute('aria-label',tr('预设名称'));label.append(input);form.append(label)}
  if(options.preview){const preview=document.createElement('blockquote');preview.textContent=options.preview;preview.dataset.i18nIgnore='';form.append(preview)}
  const actions=document.createElement('div');actions.className='style-confirm-actions';const previous=document.activeElement;let done=false;
  function finish(value){if(done)return;done=true;const dock=document.getElementById('toastDock');if(dock&&dialog.contains(dock)){const parents=[...document.querySelectorAll('dialog:modal')].filter(el=>el!==dialog);(parents.at(-1)||document.body).append(dock)}dialog.close();dialog.remove();if(previous?.isConnected)previous.focus({preventScroll:true});resolve(value)}
  if(options.actions){
   actions.classList.add('style-action-choices');const close=document.createElement('button');close.type='button';close.className='style-choice-close appearance-save-cancel';close.title=tr('返回编辑');close.setAttribute('aria-label',tr('返回编辑'));close.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';close.onclick=()=>finish(null);form.append(close);
   for(const choice of options.actions){const button=document.createElement('button');button.type='button';button.dataset.styleSave=choice.value;button.dataset.choice=choice.value;button.className=choice.primary?'primary':'secondary';button.textContent=tr(choice.label);if(choice.description){button.title=tr(choice.description);button.setAttribute('aria-description',tr(choice.description))}button.onclick=()=>finish(choice.value);actions.append(button)}
  }else{
   const cancel=document.createElement('button'),ok=document.createElement('button');cancel.type=ok.type='submit';cancel.className='secondary';cancel.value='cancel';cancel.formNoValidate=true;cancel.textContent=tr('取消');ok.value='confirm';ok.className=options.danger?'primary style-confirm-danger':'primary';ok.textContent=tr(options.confirmLabel||'确认');actions.append(cancel,ok);
   form.addEventListener('submit',event=>{event.preventDefault();if(event.submitter?.value!=='confirm'){finish(null);return}if(input&&!input.value.trim()){input.focus();return}finish(input?input.value.trim():true)});
   if(input)input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();ok.click()}});
  }
  form.append(actions);dialog.append(form);dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null)});document.body.append(dialog);dialog.showModal();(options.actions?dialog.querySelector('.style-choice-close'):input||actions.firstElementChild).focus();input?.select();
 })}
 function open(message,options){const result=queue.then(()=>show(message,options));queue=result.catch(()=>{});return result}
 window.SpeechStyleDialog={actions:(message,options)=>open(message,options),ask:async(message,options)=>!!await open(message,options),prompt:(title,value='',options={})=>open('',{title,input:value,confirmLabel:'保存预设',...options})};
})();
