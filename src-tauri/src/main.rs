#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[cfg(windows)]
mod process_guard;
#[cfg(target_os="linux")]
#[path="process_guard_linux.rs"]
mod process_guard;
mod platform;
use platform::BackgroundCommand;
mod desktop;
mod font_families;
mod model_inventory;
mod model_downloads;
mod window_geometry;
use std::{io::{BufRead,BufReader,Write},process::{Child,Command,Stdio},sync::Mutex};
use tauri::{Emitter,Manager,State};
struct ManagedProcesses { job:Result<process_guard::ProcessJob,String>, closing:std::sync::atomic::AtomicBool }
impl ManagedProcesses {
 fn new()->Self {Self{job:process_guard::ProcessJob::new().map_err(|e|e.to_string()),closing:std::sync::atomic::AtomicBool::new(false)}}
 fn spawn(&self,command:&mut Command)->Result<Child,String> {
  use std::sync::atomic::Ordering;
  if self.closing.load(Ordering::SeqCst){return Err("程序正在关闭".into())}
  let job=self.job.as_ref().map_err(|e|format!("无法启用模型进程退出保护：{e}"))?;
  #[cfg(target_os="linux")]
  job.prepare(command);
  let mut child=command.spawn().map_err(|e|e.to_string())?;
  if let Err(e)=job.attach(&child){let _=child.kill();let _=child.wait();return Err(format!("无法设置模型进程退出保护：{e}"))}
  if self.closing.load(Ordering::SeqCst){let _=child.kill();let _=child.wait();return Err("程序正在关闭".into())}
  Ok(child)
 }
 fn terminate(&self){if let Ok(job)=&self.job{let _=job.terminate_all();}}
}
struct Worker(Mutex<Option<Child>>, Mutex<Option<WarmMeta>>);
struct WarmMeta { key:(String,String,String), ready:std::sync::Arc<std::sync::atomic::AtomicBool>, started:std::sync::Arc<std::sync::atomic::AtomicBool>, cancelled:std::sync::Arc<std::sync::atomic::AtomicBool> }
struct WarmModel { child:Child, key:(String,String,String), ready:std::sync::Arc<std::sync::atomic::AtomicBool>, started:std::sync::Arc<std::sync::atomic::AtomicBool>, cancelled:std::sync::Arc<std::sync::atomic::AtomicBool> }
struct WarmWorker(Mutex<Option<WarmModel>>);
#[tauri::command]
fn load_model(app:tauri::AppHandle, state:State<WarmWorker>, worker:State<Worker>, model_name:String, device:String, precision:String, token:u64) -> Result<(),String> {
 use std::sync::{Arc,atomic::{AtomicBool,Ordering}};
 if worker.0.lock().map_err(|e|e.to_string())?.is_some(){return Err("请停止识别后再加载模型".into());}
 let allowed=match device.as_str(){"cpu"=>["int8","float32"].contains(&precision.as_str()),"cuda"=>["float16","int8_float16","float32"].contains(&precision.as_str()),_=>false};if !allowed{return Err("计算设备或精度无效".into());}
 let (worker_path,model)=worker_paths(&model_name)?;
 let mut slot=state.0.lock().map_err(|e|e.to_string())?;
 if let Some(mut old)=slot.take(){old.cancelled.store(true,Ordering::SeqCst);let _=old.child.kill();let _=old.child.wait();}
 let mut command=Command::new(worker_path);command.args(["--preload",&device,&precision]).env("WHISPER_MODEL",model).env("PYTHONIOENCODING","utf-8").env("HF_HUB_OFFLINE","1").env("TRANSFORMERS_OFFLINE","1").background().stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
 let mut child=app.state::<ManagedProcesses>().spawn(&mut command)?;
 if let Some(stderr)=child.stderr.take(){std::thread::spawn(move||{for line in BufReader::new(stderr).lines(){if line.is_err(){break}}});}
 let stdout=child.stdout.take().ok_or("无法读取识别组件输出")?;
 let ready=Arc::new(AtomicBool::new(false));let started=Arc::new(AtomicBool::new(false));let cancelled=Arc::new(AtomicBool::new(false));
 let (r,t,c)=(ready.clone(),started.clone(),cancelled.clone());
 std::thread::spawn(move||{let mut failed=false;for line in BufReader::new(stdout).lines(){let Ok(line)=line else{break};let Ok(v)=serde_json::from_str::<serde_json::Value>(&line) else{continue};if c.load(Ordering::SeqCst){continue}if v["type"]=="model_loaded"{r.store(true,Ordering::SeqCst);let _=app.emit("model-status",serde_json::json!({"state":"ready","token":token}));}else if !t.load(Ordering::SeqCst){if v["type"]=="error"{failed=true;let _=app.emit("model-status",serde_json::json!({"state":"error","message":v["message"],"token":token}));}}else{let _=app.emit("recognition",v);}}
  if !c.load(Ordering::SeqCst){if t.load(Ordering::SeqCst){let _=app.emit("recognition",serde_json::json!({"type":"disconnected"}));}else if !failed{let _=app.emit("model-status",serde_json::json!({"state":"error","message":"模型加载进程已退出","token":token}));}}
 });
 *slot=Some(WarmModel{child,key:(model_name,device,precision),ready,started,cancelled});Ok(())
}
#[tauri::command]
fn unload_model(state:State<WarmWorker>){use std::sync::atomic::Ordering;if let Ok(mut slot)=state.0.lock(){if let Some(mut model)=slot.take(){model.cancelled.store(true,Ordering::SeqCst);let _=model.child.kill();let _=model.child.wait();}}}

struct TranslatorProcess { child: Child, stdout: BufReader<std::process::ChildStdout> }
struct TranslatorWorker([Mutex<Option<TranslatorProcess>>;4]);
#[tauri::command]
async fn translate_text(app:tauri::AppHandle, direction:String, text:String, worker_slot:usize) -> Result<String,String> {
 if !["en-zh","zh-en","en-yue","yue-en","ja-en","en-ja","ja-zh","zh-ja","yue-ja","ja-yue"].contains(&direction.as_str()) || text.chars().count()>2000 || worker_slot>=4 {return Err("翻译参数无效".into());}
 tauri::async_runtime::spawn_blocking(move || {
  let state=app.state::<TranslatorWorker>();
  let mut guard=state.0[worker_slot].lock().map_err(|e|e.to_string())?;
  if guard.is_none() {
   let worker=worker_program()?;
   let model_direction=match direction.as_str(){"en-yue"=>"en-zh","yue-en"=>"zh-en","ja-zh"|"ja-yue"=>"ja-en","zh-ja"|"yue-ja"=>"zh-en",_=>direction.as_str()};
   let model=worker.parent().and_then(|p|p.parent()).ok_or("无法定位翻译模型")?.join("models").join(format!("opus-mt-{model_direction}"));
   if !model.join("model.bin").is_file(){return Err("未找到本地翻译模型，请保持便携版文件夹完整".into());}
   let mut command=Command::new(worker);command.arg("--translation-worker").env("PYTHONIOENCODING","utf-8").background().stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
   let mut child=app.state::<ManagedProcesses>().spawn(&mut command)?;
   let stdout=BufReader::new(child.stdout.take().ok_or("无法读取翻译进程输出")?);
   *guard=Some(TranslatorProcess{child,stdout});
  }
  let process=guard.as_mut().unwrap();
  let request=serde_json::json!({"direction":direction,"text":text});
  let result=(|| -> Result<String,String> {
   let input=process.child.stdin.as_mut().ok_or("翻译进程不可用")?;
   writeln!(input,"{request}").and_then(|_|input.flush()).map_err(|e|e.to_string())?;
   let mut line=String::new();
   if process.stdout.read_line(&mut line).map_err(|e|e.to_string())?==0{return Err("翻译进程已退出".into());}
   let value:serde_json::Value=serde_json::from_str(&line).map_err(|e|e.to_string())?;
   if let Some(error)=value["error"].as_str(){return Err(error.into());}
   value["text"].as_str().map(str::to_owned).ok_or("翻译结果无效".into())
  })();
  if result.is_err(){if let Some(mut p)=guard.take(){let _=p.child.kill();let _=p.child.wait();}}
  result
 }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn toggle_translation(app:tauri::AppHandle) -> Result<bool,String> {
 if let Some(window)=app.get_webview_window("translation") {window.set_focus().map_err(|e|e.to_string())?;} else {
  let window=tauri::WebviewWindowBuilder::new(&app,"translation",tauri::WebviewUrl::App("translation.html".into())).title("实时翻译").theme(Some(tauri::Theme::Light)).decorations(false).transparent(true).shadow(false).inner_size(720.0,540.0).min_inner_size(420.0,300.0).visible(false).build().map_err(|e|e.to_string())?;window_geometry::restore(&window);
 } Ok(true)
}

#[tauri::command]
async fn open_settings_window(app:tauri::AppHandle,page:String,kind:Option<String>)->Result<(),String>{
 if !["recognition","translation","models","windows","recording","general"].contains(&page.as_str()){return Err("设置页面无效".into())}
 let kind=kind.filter(|k|["transcript","translation","history"].contains(&k.as_str())).unwrap_or_else(||"transcript".into());
 if let Some(window)=app.get_webview_window("settings") {window.show().map_err(|e|e.to_string())?;window.unminimize().map_err(|e|e.to_string())?;window.set_focus().map_err(|e|e.to_string())?;window.emit("settings-page",page).map_err(|e|e.to_string())?;window.emit("settings-kind",kind).map_err(|e|e.to_string())?;}else{
  let window=tauri::WebviewWindowBuilder::new(&app,"settings",tauri::WebviewUrl::App(format!("settings.html?page={page}&kind={kind}").into())).title("设置").theme(Some(tauri::Theme::Light)).decorations(false).shadow(true).inner_size(1240.0,820.0).min_inner_size(620.0,440.0).visible(false).build().map_err(|e|e.to_string())?;window_geometry::restore(&window);
 }Ok(())
}
#[tauri::command]
fn close_settings_window(window:tauri::WebviewWindow)->Result<(),String>{if window.label()!="settings"{return Err("设置窗口无效".into())}window_geometry::capture(&window.as_ref().window());window_geometry::flush(window.app_handle());window.destroy().map_err(|e|e.to_string())}
#[tauri::command]
async fn list_fonts()->Result<Vec<String>,String>{tauri::async_runtime::spawn_blocking(font_families::installed).await.map_err(|e|e.to_string())}
#[tauri::command]
async fn list_model_inventory()->Result<serde_json::Value,String>{
 let root=app_directory()?.join("models");
 tauri::async_runtime::spawn_blocking(move||model_inventory::inspect(&root)).await.map_err(|e|e.to_string())
}
#[tauri::command]
fn open_models_folder(model_id:Option<String>)->Result<(),String>{
 let root=app_directory()?.join("models");if model_id.is_none(){std::fs::create_dir_all(&root).map_err(|e|e.to_string())?;}let path=model_inventory::folder(&root,model_id.as_deref())?;
 platform::open_folder(&path)
}
#[tauri::command]
fn recycle_model_files(app:tauri::AppHandle,model_ids:Vec<String>,release_translations:bool)->Result<serde_json::Value,String>{
 let root=app_directory()?;
 let worker=app.state::<Worker>();let active=worker.0.try_lock().map_err(|_|"请停止识别后再删除识别模型")?;
 let warm=app.state::<WarmWorker>();let loaded=warm.0.try_lock().map_err(|_|"请先卸载所选模型")?;
 let recognition=model_ids.iter().any(|id|["tiny","base","small","medium","large-v3","large-v3-turbo"].contains(&id.as_str()));
 if recognition&&active.is_some(){return Err("请停止识别后再删除识别模型".into())}
 if loaded.as_ref().is_some_and(|model|model_ids.contains(&model.key.0)){return Err("请先卸载所选模型".into())}
 let translation=model_ids.iter().any(|id|["en-zh","zh-en","ja-en","en-ja"].contains(&id.as_str()));
 if translation&&!release_translations{return Err("请先关闭翻译后再删除翻译模型".into())}
 let translators=app.state::<TranslatorWorker>();let mut guards=Vec::new();
 if translation{for slot in &translators.0{guards.push(slot.try_lock().map_err(|_|"翻译任务尚未结束，请稍后重试")?);}}
 let result=app.state::<model_downloads::Downloads>().while_unqueued(&model_ids,||{
  for guard in &mut guards{if let Some(mut process)=guard.take(){let _=process.child.kill();let _=process.child.wait();}}
  model_inventory::recycle(&root.join("models"),&root.join("exports/model-trash"),&model_ids)
 })?;
 let _=app.emit("models-changed",&result);Ok(result)
}
#[tauri::command]
async fn open_popup_window(app:tauri::AppHandle,kind:String)->Result<(),String>{
 if !["transcript","translation","history"].contains(&kind.as_str()){return Err("小窗类型无效".into())}
 if let Some(window)=app.get_webview_window(&kind){window.show().map_err(|e|e.to_string())?;window.unminimize().map_err(|e|e.to_string())?;window.set_focus().map_err(|e|e.to_string())?;}else{match kind.as_str(){"transcript"=>toggle_transcript(app.clone()).await?,"translation"=>toggle_translation(app.clone()).await?,_=>toggle_history(app.clone()).await?};}
 app.emit_to("main","tray-window-opened",kind).map_err(|e|e.to_string())?;Ok(())
}
#[tauri::command]
fn set_popup_shadow(window:tauri::WebviewWindow,shadow:bool)->Result<(),String>{
 if !["transcript","translation","history"].contains(&window.label()){return Err("此窗口不支持样式调整".into())}
 // Keep the command compatible with older frontends; the requested shadow is drawn by CSS.
 // Native undecorated shadows add a separate 1px white frame, even with DWM border color hidden.
 let _=shadow;window.set_shadow(false).map_err(|e|e.to_string())?;platform::prepare_popup_frame(&window);Ok(())
}

fn app_directory() -> Result<std::path::PathBuf,String> {
 #[cfg(test)]
 if let Some(path)=std::env::var_os("REALTIME_SPEECH_TEST_ROOT"){return Ok(path.into())}

 std::env::current_exe().map_err(|e|e.to_string())?.parent().map(|p|p.to_path_buf()).ok_or("无法定位程序目录".into())
}
#[tauri::command]
fn load_settings() -> Result<serde_json::Value,String> {
 let dir=app_directory()?;
 std::fs::create_dir_all(dir.join("exports")).map_err(|e|format!("无法创建导出目录：{e}"))?;
 let path=dir.join("app-config.json");
 if !path.exists(){return Ok(serde_json::json!({}));}
 let data=std::fs::read(&path).map_err(|e|format!("读取配置失败：{e}"))?;
 if data.len()>262144{return Err("配置文件过大".into());}
 let value:serde_json::Value=serde_json::from_slice(&data).map_err(|e|format!("配置文件格式错误：{e}"))?;
 if !value.is_object(){return Err("配置文件格式错误".into());} Ok(value)
}
#[tauri::command]
fn save_settings(app:tauri::AppHandle,settings:serde_json::Value) -> Result<(),String> {
 if !settings.is_object(){return Err("配置无效".into());}
 if !["exit","tray"].contains(&settings["closeBehavior"].as_str().unwrap_or("exit")){return Err("关闭窗口行为无效".into())}
 let content=serde_json::to_vec_pretty(&settings).map_err(|e|e.to_string())?;
 if content.len()>262144{return Err("配置过大".into());}
 static NEXT:std::sync::atomic::AtomicU64=std::sync::atomic::AtomicU64::new(0);
 let dir=app_directory()?;let path=dir.join("app-config.json");
 let suffix=NEXT.fetch_add(1,std::sync::atomic::Ordering::Relaxed);
 let temp=dir.join(format!(".app-config-{}-{suffix}.tmp",std::process::id()));
 std::fs::write(&temp,content).map_err(|e|format!("保存配置失败：{e}"))?;
 if let Err(e)=std::fs::rename(&temp,&path){let _=std::fs::remove_file(&temp);return Err(format!("保存配置失败：{e}"));}desktop::apply_settings(&app,&settings);window_geometry::apply_settings(&app,&settings);Ok(())
}
#[tauri::command]
fn set_close_behavior(app:tauri::AppHandle,behavior:String)->Result<(),String>{desktop::set_close_behavior(&app,&behavior)}

fn worker_paths(model_name: &str) -> Result<(std::path::PathBuf,std::path::PathBuf),String> {
 if !["tiny", "base", "small", "medium", "large-v3", "large-v3-turbo"].contains(&model_name) {return Err("不支持的模型".into());}
 let dir=app_directory()?;
 let worker=dir.join("worker").join(platform::worker_name()); let model=dir.join("models").join(format!("faster-whisper-{model_name}"));
 if !worker.is_file() {return Err("未找到本地识别组件，请保持便携版文件夹完整".into());}if !model.join("model.bin").is_file(){return Err("请先在设置的模型列表中下载识别模型".into());} Ok((worker,model))
}
fn worker_program()->Result<std::path::PathBuf,String>{let worker=app_directory()?.join("worker").join(platform::worker_name());if !worker.is_file(){return Err("未找到本地识别组件，请保持便携版文件夹完整".into())}Ok(worker)}
#[tauri::command]
async fn list_sources(app:tauri::AppHandle) -> Result<serde_json::Value,String> {
 tauri::async_runtime::spawn_blocking(move || {
  let worker=worker_program()?;
  let mut command=Command::new(worker);command.arg("--list-devices").env("PYTHONIOENCODING","utf-8").background().stdout(Stdio::piped()).stderr(Stdio::piped());
  let o=app.state::<ManagedProcesses>().spawn(&mut command)?.wait_with_output().map_err(|e|e.to_string())?;
  let v:serde_json::Value=serde_json::from_slice(&o.stdout).map_err(|e|format!("无法读取设备列表: {e}"))?;
  if !o.status.success(){return Err(v["message"].as_str().unwrap_or("获取音频设备失败").into())} Ok(v)
 }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
fn start(app:tauri::AppHandle, state:State<Worker>,warm:State<WarmWorker>,sources:Vec<serde_json::Value>,translate:bool,language:String,script:String,context:String,model_name:String,device:String,precision:String,beam:u8,interval:f32,record:bool,record_root:String) -> Result<(),String> {
 if app.state::<ManagedProcesses>().closing.load(std::sync::atomic::Ordering::SeqCst){return Err("程序正在关闭".into())}
 if !["auto","zh","yue","en","ja"].contains(&language.as_str()) || !["simplified","traditional","original"].contains(&script.as_str()) || context.chars().count()>500 {return Err("语言或上下文设置无效".into());}
 if language=="yue" && !["large-v3","large-v3-turbo"].contains(&model_name.as_str()) {return Err("粤语识别需要 large-v3 或 large-v3-turbo 模型".into());}
 if !["cpu","cuda"].contains(&device.as_str()) || !["int8","float32","float16","int8_float16"].contains(&precision.as_str()) || ![1,3,5].contains(&beam) || !interval.is_finite() || !(0.5..=20.0).contains(&interval) {return Err("高级设置无效".into());}
 if sources.is_empty() || sources.len()>8 {return Err("请选择 1 到 8 个音频来源".into());}
 for source in &sources {
  let kind=source["kind"].as_str().unwrap_or("");
  if !["microphone","loopback"].contains(&kind) || source["id"].as_str().unwrap_or("").is_empty() || source["name"].as_str().unwrap_or("").is_empty() {return Err("音频来源无效".into());}
 }
 let sources_json=serde_json::to_string(&sources).map_err(|e|e.to_string())?;
 let root=if record_root.is_empty(){app_directory()?.join("exports").join("recordings")}else{let p=std::path::PathBuf::from(record_root);if !p.is_absolute(){return Err("录音目录必须为绝对路径".into());}p};
 let stamp=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e|e.to_string())?.as_nanos();
 let recording_dir=root.join(format!("session-{stamp}-{}",std::process::id())).to_string_lossy().into_owned();

 let mut guard=state.0.lock().map_err(|e|e.to_string())?;
 if guard.is_some(){return Err("识别服务已经启动".into());}
 let (worker,model)=worker_paths(&model_name)?;
 let mut warmed=warm.0.lock().map_err(|e|e.to_string())?;
 if let Some(mut prepared)=warmed.take(){
  use std::sync::atomic::Ordering;
  if prepared.key!=(model_name.clone(),device.clone(),precision.clone()) || !prepared.ready.load(Ordering::SeqCst) || prepared.child.try_wait().map_err(|e|e.to_string())?.is_some(){prepared.cancelled.store(true,Ordering::SeqCst);let _=prepared.child.kill();let _=prepared.child.wait();return Err("预加载模型不可用或设置已改变，请重新加载模型".into());}
  let args=vec![sources_json.clone(),if translate {"translate".to_string()} else {"transcribe".to_string()},language.clone(),script.clone(),context.clone(),device.clone(),precision.clone(),beam.to_string(),interval.to_string(),recording_dir.clone(),if record {"1".into()}else{"0".into()}];
  let request=serde_json::json!({"action":"start","args":args});prepared.started.store(true,Ordering::SeqCst);
  let input=prepared.child.stdin.as_mut().ok_or("预加载组件不可用")?;
  if let Err(e)=writeln!(input,"{request}").and_then(|_|input.flush()){prepared.cancelled.store(true,Ordering::SeqCst);let _=prepared.child.kill();let _=prepared.child.wait();return Err(format!("启动预加载模型失败：{e}"));}
  let meta=WarmMeta{key:prepared.key,ready:prepared.ready,started:prepared.started,cancelled:prepared.cancelled};
  *state.1.lock().map_err(|e|e.to_string())?=Some(meta);*guard=Some(prepared.child);return Ok(());
 }
 drop(warmed);
 let mut command=Command::new(worker);command.args([sources_json,if translate {"translate".to_string()} else {"transcribe".to_string()},language,script,context,device,precision,beam.to_string(),interval.to_string(),recording_dir,if record {"1".into()}else{"0".into()}]).env("WHISPER_MODEL",model).env("PYTHONIOENCODING","utf-8").env("HF_HUB_OFFLINE","1").env("TRANSFORMERS_OFFLINE","1").background().stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
 let mut child=app.state::<ManagedProcesses>().spawn(&mut command)?;
 let stderr=child.stderr.take();
 if let Some(stderr)=stderr {let diagnostic_app=app.clone(); std::thread::spawn(move || {for (index,line) in BufReader::new(stderr).lines().enumerate() {match line {Ok(line)=>{if index<100 {let text:String=line.chars().take(1000).collect();let _=diagnostic_app.emit("worker-diagnostic",text);}},Err(_)=>break}}});}
 let stdout=child.stdout.take().ok_or("无法读取识别服务输出")?;
 std::thread::spawn(move || {for line in BufReader::new(stdout).lines() {match line {Ok(line)=>{if let Ok(v)=serde_json::from_str::<serde_json::Value>(&line){let _=app.emit("recognition",v);}},Err(_)=>break}} let _=app.emit("recognition",serde_json::json!({"type":"disconnected"}));});
 *guard=Some(child); Ok(())
}
#[tauri::command]
fn request_stop(state:State<Worker>) -> Result<(),String> {
 let mut g=state.0.lock().map_err(|e|e.to_string())?;
 let c=g.as_mut().ok_or("识别服务未启动")?;
 let stdin=c.stdin.as_mut().ok_or("识别服务不可用")?;
 writeln!(stdin,"{{\"action\":\"stop\"}}").and_then(|_|stdin.flush()).map_err(|e|e.to_string())
}
#[tauri::command]
fn set_recognition_paused(state:State<Worker>,paused:bool) -> Result<(),String> {
 let mut guard=state.0.lock().map_err(|e|e.to_string())?;let child=guard.as_mut().ok_or("识别服务未启动")?;let input=child.stdin.as_mut().ok_or("识别服务不可用")?;
 let action=if paused {"pause"} else {"resume"};writeln!(input,"{{\"action\":\"{action}\"}}").and_then(|_|input.flush()).map_err(|e|e.to_string())
}
#[tauri::command]
fn set_audio_sources(state:State<Worker>,sources:Vec<serde_json::Value>) -> Result<(),String> {
 if sources.is_empty() || sources.len()>8 {return Err("请选择 1 到 8 个音频来源".into());}
 let mut seen=std::collections::HashSet::new();
 for source in &sources {
  let kind=source["kind"].as_str().unwrap_or("");let id=source["id"].as_str().unwrap_or("");
  if !["microphone","loopback"].contains(&kind) || id.is_empty() || source["name"].as_str().unwrap_or("").is_empty() || !seen.insert((kind,id)){return Err("音频来源无效或重复".into());}
 }
 let mut guard=state.0.lock().map_err(|e|e.to_string())?;let child=guard.as_mut().ok_or("识别服务未启动")?;let input=child.stdin.as_mut().ok_or("识别服务不可用")?;
 writeln!(input,"{}",serde_json::json!({"action":"set_sources","sources":sources})).and_then(|_|input.flush()).map_err(|e|e.to_string())
}
#[tauri::command]
fn open_recordings(record_root:String) -> Result<(),String> {
 let path=if record_root.is_empty(){app_directory()?.join("exports").join("recordings")}else{let p=std::path::PathBuf::from(record_root);if !p.is_absolute(){return Err("录音目录无效".into());}p};std::fs::create_dir_all(&path).map_err(|e|e.to_string())?;
 platform::open_folder(&path)
}
#[tauri::command]
fn set_recording(state:State<Worker>,enabled:bool) -> Result<(),String> {
 let mut guard=state.0.lock().map_err(|e|e.to_string())?;let child=guard.as_mut().ok_or("识别服务未启动")?;let input=child.stdin.as_mut().ok_or("识别服务不可用")?;
 writeln!(input,"{{\"action\":\"record\",\"enabled\":{enabled}}}").and_then(|_|input.flush()).map_err(|e|e.to_string())
}
#[tauri::command]
async fn choose_recording_folder() -> Result<Option<String>,String> {
 tauri::async_runtime::spawn_blocking(move||Ok(rfd::FileDialog::new().set_title("选择录音保存文件夹").pick_folder().map(|p|p.to_string_lossy().into_owned()))).await.map_err(|e|e.to_string())?
}
#[tauri::command]
fn cleanup(state:State<Worker>,warm:State<WarmWorker>,keep_model:bool) -> bool {
 use std::sync::atomic::Ordering;
 let Ok(mut guard)=state.0.lock() else{return false};let Some(mut child)=guard.take() else{return false};
 let meta=state.1.lock().ok().and_then(|mut x|x.take());
 if let Some(meta)=meta {if keep_model && child.try_wait().ok().flatten().is_none(){if let Ok(mut slot)=warm.0.lock(){meta.started.store(false,Ordering::SeqCst);*slot=Some(WarmModel{child,key:meta.key,ready:meta.ready,started:meta.started,cancelled:meta.cancelled});return true}}meta.cancelled.store(true,Ordering::SeqCst);}
 let _=child.kill();let _=child.wait();false
}
fn kill_active(state:&Worker){if let Ok(mut g)=state.0.lock(){if let Some(mut c)=g.take(){
 if let Some(input)=c.stdin.as_mut(){let _=writeln!(input,"{{\"action\":\"shutdown\"}}");let _=input.flush();}
 drop(c.stdin.take());
 let deadline=std::time::Instant::now()+std::time::Duration::from_secs(5);
 while std::time::Instant::now()<deadline {if c.try_wait().ok().flatten().is_some(){return}std::thread::sleep(std::time::Duration::from_millis(50));}
 let _=c.kill();let _=c.wait();}}}
fn begin_shutdown(app:tauri::AppHandle){
 use std::sync::atomic::Ordering;
 if app.state::<ManagedProcesses>().closing.swap(true,Ordering::SeqCst){return}
 for window in app.webview_windows().values(){window_geometry::capture(&window.as_ref().window());}window_geometry::flush(&app);
 let _=app.emit("shutdown-started",());
 std::thread::spawn(move || {
  kill_active(&app.state::<Worker>());
  unload_model(app.state::<WarmWorker>());
  app.state::<ManagedProcesses>().terminate();
  app.exit(0);
 });
}
#[tauri::command]
async fn toggle_transcript(app:tauri::AppHandle) -> Result<bool,String> {
 if let Some(window)=app.get_webview_window("transcript") {
  window.close().map_err(|e|e.to_string())?;
  Ok(false)
 } else {
  let window=tauri::WebviewWindowBuilder::new(&app,"transcript",tauri::WebviewUrl::App("transcript.html".into()))
   .title("识别文字").theme(Some(tauri::Theme::Light)).decorations(false).transparent(true).shadow(false).inner_size(680.0,420.0).min_inner_size(320.0,180.0)
   .always_on_top(true).visible(false).build().map_err(|e|e.to_string())?;window_geometry::restore(&window);
  Ok(true)
 }
}
#[tauri::command]
fn set_window_pin(window:tauri::WebviewWindow,pinned:bool) -> Result<(),String> {
 if !["transcript","translation"].contains(&window.label()) {return Err("此窗口不支持置顶".into());}
 window.set_always_on_top(pinned).map_err(|e|e.to_string())
}
#[tauri::command]
async fn toggle_history(app:tauri::AppHandle) -> Result<bool,String> {
 if let Some(window)=app.get_webview_window("history") {
  window.set_focus().map_err(|e|e.to_string())?;
  Ok(true)
 } else {
  let window=tauri::WebviewWindowBuilder::new(&app,"history",tauri::WebviewUrl::App("history.html".into()))
   .title("识别记录与导出").theme(Some(tauri::Theme::Light)).decorations(false).transparent(true).shadow(false).inner_size(850.0,620.0).min_inner_size(540.0,360.0)
   .visible(false).build().map_err(|e|e.to_string())?;window_geometry::restore(&window);
  Ok(true)
 }
}
fn write_export_file(path: &std::path::Path, content: &str, bom: bool) -> std::io::Result<()> {
 let mut file=std::fs::File::create(path)?;
 if bom {file.write_all(&[0xef,0xbb,0xbf])?;}
 file.write_all(content.as_bytes())?;
 file.flush()
}
#[tauri::command]
async fn save_export(content:String,format:String,kind:Option<String>) -> Result<Option<String>,String> {
 if !["txt","json"].contains(&format.as_str()) {return Err("不支持的导出格式".into());}
 tauri::async_runtime::spawn_blocking(move || {
  let export_dir=app_directory()?.join("exports");
  std::fs::create_dir_all(&export_dir).map_err(|e|format!("无法创建导出目录：{e}"))?;
  let (label,extension)=if format=="json" {("JSON 文件","json")} else {("文本文件","txt")};
  let (title,name)=match kind.as_deref(){Some("translation")=>("导出译文","翻译记录"),Some("style")=>("导出样式","窗口样式"),_=>("导出识别记录","语音识别记录")};
  let path=rfd::FileDialog::new().set_directory(export_dir).set_title(title).set_file_name(format!("{name}.{extension}")).add_filter(label,&[extension]).save_file();
  match path { Some(path)=> {write_export_file(&path,&content,format=="txt").map_err(|e|format!("保存失败：{e}"))?;Ok(Some(path.to_string_lossy().into_owned()))}, None=>Ok(None) }
 }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn copy_text(app:tauri::AppHandle,text:String) -> Result<(),String> {
 #[cfg(windows)]
 {
  let _=app;
  tauri::async_runtime::spawn_blocking(move || {
   let mut p=Command::new("clip.exe").background().stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|e|e.to_string())?;
   let mut bytes=vec![0xff,0xfe];for word in text.encode_utf16(){bytes.extend_from_slice(&word.to_le_bytes());}
   p.stdin.take().ok_or("无法打开剪贴板")?.write_all(&bytes).map_err(|e|e.to_string())?;
   if p.wait().map_err(|e|e.to_string())?.success(){Ok(())}else{Err("复制失败，请重试".into())}
  }).await.map_err(|e|e.to_string())?
 }
 #[cfg(target_os="linux")]
 {
  let(tx,rx)=std::sync::mpsc::sync_channel(1);
  app.run_on_main_thread(move || {
   let clipboard=gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD);
   clipboard.set_text(&text);clipboard.store();let _=tx.send(());
  }).map_err(|e|e.to_string())?;
  tauri::async_runtime::spawn_blocking(move ||rx.recv_timeout(std::time::Duration::from_secs(5)).map_err(|e|e.to_string())).await.map_err(|e|e.to_string())?
 }
}

fn handle_window_event(w:&tauri::Window,e:&tauri::WindowEvent){
   if matches!(e,tauri::WindowEvent::Moved(_)|tauri::WindowEvent::Resized(_)|tauri::WindowEvent::ScaleFactorChanged{..}){window_geometry::capture(w);}
   if let tauri::WindowEvent::CloseRequested{api,..}=e {
    window_geometry::capture(w);window_geometry::flush(w.app_handle());
    if w.label()=="settings"&&!w.state::<ManagedProcesses>().closing.load(std::sync::atomic::Ordering::SeqCst){api.prevent_close();let _=w.emit("settings-close-request",());}
    if w.label()=="main" {api.prevent_close();if desktop::should_hide(w.app_handle())&&!w.state::<ManagedProcesses>().closing.load(std::sync::atomic::Ordering::SeqCst){if let Err(error)=w.hide(){let _=w.app_handle().emit("tray-error",error.to_string());}}else{begin_shutdown(w.app_handle().clone());}}
   }
   if let tauri::WindowEvent::Destroyed=e {
    window_geometry::forget(w.app_handle(),w.label());
    if w.label()=="main" {
     use std::sync::atomic::Ordering;
     let managed=w.state::<ManagedProcesses>();managed.closing.store(true,Ordering::SeqCst);managed.terminate();
     for label in ["transcript","history","translation","settings"] {if let Some(other)=w.app_handle().get_webview_window(label) {let _=other.close();}}
    } else if w.label()=="transcript" {let _=w.app_handle().emit("transcript-window-closed",());}
    else if w.label()=="history" {let _=w.app_handle().emit("history-window-closed",());}
    else if w.label()=="translation" {let _=w.app_handle().emit("translation-window-closed",());}
    else if w.label()=="settings" {let _=w.app_handle().emit("settings-window-closed",());}
   }
  }
fn app_builder()->tauri::Builder<tauri::Wry>{
 tauri::Builder::default()
  .plugin(tauri_plugin_single_instance::init(|app,_,_|{
   if app.try_state::<ManagedProcesses>().is_some_and(|state|state.closing.load(std::sync::atomic::Ordering::SeqCst)){return}
   desktop::show_main(app);let _=app.emit("instance-activated",());
  }))
  .manage(ManagedProcesses::new())
  .manage(desktop::DesktopSettings::default())
  .manage(window_geometry::WindowGeometry::default())
  .manage(Worker(Mutex::new(None),Mutex::new(None)))
  .manage(WarmWorker(Mutex::new(None)))
  .manage(model_downloads::Downloads::default())
  .manage(TranslatorWorker([Mutex::new(None),Mutex::new(None),Mutex::new(None),Mutex::new(None)]))
  .setup(|app|{window_geometry::setup(app.handle());desktop::setup(app)?;Ok(())})
  .invoke_handler(tauri::generate_handler![load_settings,save_settings,window_geometry::reset_window_geometry,set_close_behavior,load_model,unload_model,list_sources,start,request_stop,set_recognition_paused,set_audio_sources,set_recording,choose_recording_folder,open_recordings,cleanup,copy_text,toggle_transcript,toggle_history,toggle_translation,set_window_pin,set_popup_shadow,open_settings_window,close_settings_window,open_popup_window,list_fonts,list_model_inventory,open_models_folder,model_downloads::model_download_status,model_downloads::start_model_download,model_downloads::install_selected_models,recycle_model_files,model_downloads::cancel_model_download,model_downloads::control_model_download,translate_text,save_export])
  .on_window_event(handle_window_event)
}
fn main(){app_builder().run(tauri::generate_context!()).expect("启动失败");
}

#[cfg(test)]
mod tests {
 use super::{kill_active,write_export_file,Worker};
 use crate::platform::BackgroundCommand;
 #[test]
 fn exports_unicode_with_correct_encoding() {
  let path=std::env::temp_dir().join(format!("speech-export-test-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
  write_export_file(&path,"中文\nEnglish",true).unwrap();
  assert_eq!(std::fs::read(&path).unwrap(),[vec![0xef,0xbb,0xbf],"中文\nEnglish".as_bytes().to_vec()].concat());
  write_export_file(&path,"{\"内容\":\"你好\"}",false).unwrap();
  assert_eq!(std::fs::read(&path).unwrap(),"{\"内容\":\"你好\"}".as_bytes());
  std::fs::remove_file(&path).unwrap();
 }
 #[test]
 fn shutdown_waits_for_recording_worker_to_finish() {
  use std::{io::BufRead,process::{Command,Stdio},sync::Mutex,time::{Duration,SystemTime,UNIX_EPOCH}};
  const ENV_KEY:&str="REALTIME_SPEECH_SHUTDOWN_TEST";
  if let Some(path)=std::env::var_os(ENV_KEY){
   let line=std::io::stdin().lock().lines().next().unwrap().unwrap();
   if line.contains("\"action\":\"shutdown\""){std::fs::write(path,b"flushed").unwrap();std::thread::sleep(Duration::from_millis(80));}
   return
  }
  let path=std::env::temp_dir().join(format!("speech-close-test-{}-{}",std::process::id(),SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
  let child=Command::new(std::env::current_exe().unwrap()).args(["--exact","tests::shutdown_waits_for_recording_worker_to_finish","--nocapture"]).env(ENV_KEY,&path).background().stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap();
  let worker=Worker(Mutex::new(Some(child)),Mutex::new(None));kill_active(&worker);
  assert_eq!(std::fs::read(&path).unwrap(),b"flushed");assert!(worker.0.lock().unwrap().is_none());
  std::fs::remove_file(path).unwrap();
 }
 #[test]
 #[cfg(windows)]
 fn duplicate_launch_is_forwarded_without_a_second_app() {
  use std::{process::{Child,Command,Stdio},time::{Duration,Instant,SystemTime,UNIX_EPOCH}};
  const DIR_KEY:&str="REALTIME_SPEECH_INSTANCE_TEST_DIR";
  if let Some(dir)=std::env::var_os(DIR_KEY){
   let dir=std::path::PathBuf::from(dir);let ready=dir.join("ready");let activated=dir.join("activated");
   let mut context=tauri::generate_context!();context.config_mut().identifier=std::env::var("REALTIME_SPEECH_INSTANCE_TEST_ID").unwrap();context.config_mut().app.windows.clear();
   tauri::Builder::default().any_thread()
    .plugin(tauri_plugin_single_instance::init(move |app,_,_|{std::fs::write(&activated,b"forwarded").unwrap();app.exit(0);}))
    .setup(move |_|{std::fs::write(&ready,std::process::id().to_string()).unwrap();Ok(())})
    .run(context).unwrap();return;
  }
  let stamp=SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
  let dir=std::env::temp_dir().join(format!("speech-instance-test-{}-{stamp}",std::process::id()));std::fs::create_dir(&dir).unwrap();
  let id=format!("app.realtimespeech.test.instance{}x{stamp}",std::process::id());
  let spawn=||Command::new(std::env::current_exe().unwrap()).args(["--exact","tests::duplicate_launch_is_forwarded_without_a_second_app","--nocapture"]).env(DIR_KEY,&dir).env("REALTIME_SPEECH_INSTANCE_TEST_ID",&id).background().stdout(Stdio::null()).stderr(Stdio::null()).spawn().unwrap();
  let wait_exit=|child:&mut Child|{let deadline=Instant::now()+Duration::from_secs(15);while Instant::now()<deadline{if let Some(status)=child.try_wait().unwrap(){return status.success()}std::thread::sleep(Duration::from_millis(40));}let _=child.kill();let _=child.wait();false};
  let wait_ready=|child:&mut Child|{let deadline=Instant::now()+Duration::from_secs(15);while Instant::now()<deadline{if dir.join("ready").is_file(){return true}if child.try_wait().unwrap().is_some(){return false}std::thread::sleep(Duration::from_millis(40));}false};
  let mut first=spawn();
  if !wait_ready(&mut first){let _=first.kill();let _=first.wait();panic!("primary instance did not become ready")}
  let first_pid=first.id();let mut second=spawn();let second_ok=wait_exit(&mut second);let first_ok=wait_exit(&mut first);
  assert!(second_ok&&first_ok,"instance processes did not exit as expected");
  assert_eq!(std::fs::read_to_string(dir.join("ready")).unwrap(),first_pid.to_string(),"second instance reached app setup");
  assert_eq!(std::fs::read(dir.join("activated")).unwrap(),b"forwarded");
  std::fs::remove_file(dir.join("ready")).unwrap();let mut restarted=spawn();
  let restarted_ok=wait_ready(&mut restarted);let _=restarted.kill();let _=restarted.wait();assert!(restarted_ok,"instance lock was not released after exit");
  std::fs::remove_file(dir.join("ready")).unwrap();std::fs::remove_file(dir.join("activated")).unwrap();std::fs::remove_dir(dir).unwrap();
 }
}

#[cfg(all(test,target_os="linux"))]
#[path="linux_ui_test.rs"]
mod linux_ui_test;
