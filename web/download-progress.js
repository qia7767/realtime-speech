// Persistent progress nodes keep controls focusable while transfer events arrive.
(function(){
 const tr=t=>window.i18n?.text(t)||t,fmt=(t,...v)=>tr(t).replace(/\{(\d+)\}/g,(_,i)=>v[i]??'');
 const phases={connecting:'正在连接',downloading:'正在下载',paused:'已暂停，下载进度已保留',pausing:'正在暂停…',resuming:'正在继续…',cancelling:'正在取消…',merging:'正在合并分段',verifying:'正在校验',installing:'正在安装',completed:'模型已安装',cancelled:'模型下载已取消',error:'模型下载失败'};
 const active=p=>['connecting','downloading','paused','pausing','resuming','cancelling','merging','verifying','installing'].includes(p);
 function bytes(n){n=Math.max(0,Number(n)||0);const unit=n>=1024**3?'GiB':n>=1024**2?'MiB':n>=1024?'KiB':'B';return new Intl.NumberFormat('en',{maximumFractionDigits:unit==='B'?0:1}).format(n/({GiB:1024**3,MiB:1024**2,KiB:1024,B:1}[unit]))+' '+unit}
 window.SpeechDownloadProgress={mount(host,control,retry){
  host.innerHTML='<div class="download-heading"><strong class="download-model"></strong><span class="download-thread-count"></span></div><div class="download-detail"><span class="download-phase" role="status"></span><code class="download-file"></code><span class="download-waiting"></span></div><div class="download-meter"><progress></progress><span class="download-percent"></span></div><div class="download-bottom"><span class="download-bytes"></span><span class="download-fallback"></span><div class="download-controls"><button type="button" data-download-control="pause"></button><button type="button" data-download-control="cancel"></button><button type="button" data-download-control="retry"></button></div></div><p class="download-error"></p>';
  const $=s=>host.querySelector(s),pause=$('[data-download-control=pause]'),cancel=$('[data-download-control=cancel]'),again=$('[data-download-control=retry]');
  let snapshot={phase:'idle'},pending=false;
  async function run(action){if(pending)return;pending=true;render(snapshot);try{if(action==='retry')await retry(snapshot.model);else await control(action,snapshot.job_id)}catch(e){window.notifyUser('无法控制下载任务',{level:'error',detail:tr(String(e.message||e))})}finally{pending=false;render(snapshot)}}
  pause.onclick=()=>run(snapshot.phase==='paused'?'resume':'pause');cancel.onclick=()=>run('cancel');again.onclick=()=>run('retry');
  function render(value){snapshot=value;const phase=value.phase,working=active(phase),limit=Number(value.configured_threads)||4,count=Number(value.threads),known=Number.isInteger(count)&&count>0&&phase==='downloading',received=Math.max(0,Number(value.received)||0),total=Math.max(0,Number(value.total)||0),percent=total?Math.min(100,Math.max(0,received/total*100)):0;
   host.hidden=phase==='idle';host.dataset.phase=phase;if(host.hidden)return;
   $('.download-model').textContent=value.model||'';const threads=$('.download-thread-count');threads.hidden=!working;threads.textContent=known?fmt('下载线程：{0} / {1}',count,limit):fmt('下载线程上限：{0}',limit);threads.title=fmt('实际下载线程：{0}；本次任务上限：{1}。不支持分段时使用单线程。',known?count:0,limit);
   $('.download-phase').textContent=tr(phases[phase]||'等待下载');$('.download-file').textContent=value.file||'';$('.download-file').title=value.file||'';$('.download-waiting').textContent=value.pending?.length?fmt('等待下载 {0} 项',value.pending.length):'';
   const progress=$('progress');progress.setAttribute('aria-label',tr('模型下载进度'));progress.max=total||1;if(total)progress.value=Math.min(received,total);else progress.removeAttribute('value');$('.download-percent').textContent=total?percent.toFixed(1)+'%':'—';$('.download-bytes').textContent=bytes(received)+(total?' / '+bytes(total):'');$('.download-fallback').textContent=value.fallback&&phase==='downloading'?tr('下载源使用单线程'):'';
   pause.hidden=cancel.hidden=!working;again.hidden=!['error','cancelled'].includes(phase);pause.textContent=tr(phase==='paused'?'继续':'暂停');cancel.textContent=tr('取消');again.textContent=tr('重试下载');cancel.title=tr('取消当前及排队任务，保留下载进度');pause.title=tr(phase==='paused'?'继续当前下载':'暂停并保留下载进度');
   pause.disabled=pending||['pausing','resuming','cancelling','installing'].includes(phase);cancel.disabled=pending||['cancelling','installing'].includes(phase);again.disabled=pending;pause.setAttribute('aria-busy',String(['pausing','resuming'].includes(phase)));cancel.setAttribute('aria-busy',String(phase==='cancelling'));
   $('.download-error').textContent=phase==='error'?String(value.message||''):'';$('.download-error').hidden=phase!=='error';
  }
  render(snapshot);return {render};
 }};
})();
