#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{io::{BufRead,BufReader,Write},process::{Child,Command,Stdio},sync::Mutex,os::windows::process::CommandExt};
use tauri::{Emitter,Manager,State};
struct Worker(Mutex<Option<Child>>);
struct TranslatorProcess { child: Child, stdout: BufReader<std::process::ChildStdout> }
struct TranslatorWorker(Mutex<Option<TranslatorProcess>>);
#[tauri::command]
async fn translate_text(app:tauri::AppHandle, direction:String, text:String) -> Result<String,String> {
 if !["en-zh","zh-en","en-yue","yue-en"].contains(&direction.as_str()) || text.chars().count()>2000 {return Err("翻译参数无效".into());}
 tauri::async_runtime::spawn_blocking(move || {
  let state=app.state::<TranslatorWorker>();
  let mut guard=state.0.lock().map_err(|e|e.to_string())?;
  if guard.is_none() {
   let (worker,_)=worker_paths("tiny")?;
   let model_direction=match direction.as_str(){"en-yue"=>"en-zh","yue-en"=>"zh-en",_=>direction.as_str()};
   let model=worker.parent().and_then(|p|p.parent()).ok_or("无法定位翻译模型")?.join("models").join(format!("opus-mt-{model_direction}"));
   if !model.join("model.bin").is_file(){return Err("未找到本地翻译模型，请保持便携版文件夹完整".into());}
   let mut child=Command::new(worker).arg("--translation-worker").env("PYTHONIOENCODING","utf-8").creation_flags(0x08000000).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e|e.to_string())?;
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
  tauri::WebviewWindowBuilder::new(&app,"translation",tauri::WebviewUrl::App("translation.html".into())).title("实时翻译").inner_size(720.0,540.0).min_inner_size(420.0,300.0).build().map_err(|e|e.to_string())?;
 } Ok(true)
}

fn app_directory() -> Result<std::path::PathBuf,String> {
 std::env::current_exe().map_err(|e|e.to_string())?.parent().map(|p|p.to_path_buf()).ok_or("无法定位程序目录".into())
}
#[tauri::command]
fn load_settings() -> Result<serde_json::Value,String> {
 let dir=app_directory()?;
 std::fs::create_dir_all(dir.join("exports")).map_err(|e|format!("无法创建导出目录：{e}"))?;
 let path=dir.join("app-config.json");
 if !path.exists(){return Ok(serde_json::json!({}));}
 let data=std::fs::read(&path).map_err(|e|format!("读取配置失败：{e}"))?;
 if data.len()>65536{return Err("配置文件过大".into());}
 let value:serde_json::Value=serde_json::from_slice(&data).map_err(|e|format!("配置文件格式错误：{e}"))?;
 if !value.is_object(){return Err("配置文件格式错误".into());} Ok(value)
}
#[tauri::command]
fn save_settings(settings:serde_json::Value) -> Result<(),String> {
 if !settings.is_object(){return Err("配置无效".into());}
 let content=serde_json::to_vec_pretty(&settings).map_err(|e|e.to_string())?;
 if content.len()>65536{return Err("配置过大".into());}
 static NEXT:std::sync::atomic::AtomicU64=std::sync::atomic::AtomicU64::new(0);
 let dir=app_directory()?;let path=dir.join("app-config.json");
 let suffix=NEXT.fetch_add(1,std::sync::atomic::Ordering::Relaxed);
 let temp=dir.join(format!(".app-config-{}-{suffix}.tmp",std::process::id()));
 std::fs::write(&temp,content).map_err(|e|format!("保存配置失败：{e}"))?;
 if let Err(e)=std::fs::rename(&temp,&path){let _=std::fs::remove_file(&temp);return Err(format!("保存配置失败：{e}"));}Ok(())
}

fn worker_paths(model_name: &str) -> Result<(std::path::PathBuf,std::path::PathBuf),String> {
 if !["tiny", "small", "large-v3-turbo"].contains(&model_name) {return Err("不支持的模型".into());}
 let dir=std::env::current_exe().map_err(|e|e.to_string())?.parent().ok_or("无法定位程序目录")?.to_path_buf();
 let worker=dir.join("worker").join("whisper-worker.exe"); let model=dir.join("models").join(format!("faster-whisper-{model_name}"));
 if !worker.is_file() || !model.join("model.bin").is_file() {return Err("未找到本地识别组件或模型，请保持便携版文件夹完整".into());} Ok((worker,model))
}
#[tauri::command]
async fn list_sources() -> Result<serde_json::Value,String> {
 tauri::async_runtime::spawn_blocking(move || {
  let (worker,_)=worker_paths("tiny")?;
  let o=Command::new(worker).arg("--list-devices").env("PYTHONIOENCODING","utf-8").creation_flags(0x08000000).output().map_err(|e|e.to_string())?;
  let v:serde_json::Value=serde_json::from_slice(&o.stdout).map_err(|e|format!("无法读取设备列表: {e}"))?;
  if !o.status.success(){return Err(v["message"].as_str().unwrap_or("获取音频设备失败").into())} Ok(v)
 }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
fn start(app:tauri::AppHandle, state:State<Worker>,sources:Vec<serde_json::Value>,translate:bool,language:String,script:String,context:String,model_name:String,device:String,precision:String,beam:u8,interval:f32) -> Result<(),String> {
 if !["auto","zh","yue","en","ja"].contains(&language.as_str()) || !["simplified","traditional","original"].contains(&script.as_str()) || context.chars().count()>500 {return Err("语言或上下文设置无效".into());}
 if language=="yue" && model_name!="large-v3-turbo" {return Err("粤语识别需要 large-v3-turbo 模型".into());}
 if !["cpu","cuda"].contains(&device.as_str()) || !["int8","float32","float16","int8_float16"].contains(&precision.as_str()) || ![1,3,5].contains(&beam) || ![0.5,1.0,2.0,3.0,5.0].contains(&interval) {return Err("高级设置无效".into());}
 if sources.is_empty() || sources.len()>8 {return Err("请选择 1 到 8 个音频来源".into());}
 for source in &sources {
  let kind=source["kind"].as_str().unwrap_or("");
  if !["microphone","loopback"].contains(&kind) || source["id"].as_str().unwrap_or("").is_empty() || source["name"].as_str().unwrap_or("").is_empty() {return Err("音频来源无效".into());}
 }
 let sources_json=serde_json::to_string(&sources).map_err(|e|e.to_string())?;
 let mut guard=state.0.lock().map_err(|e|e.to_string())?;
 if guard.is_some(){return Err("识别服务已经启动".into());}
 let (worker,model)=worker_paths(&model_name)?;
 let mut child=Command::new(worker).args([sources_json,if translate {"translate".to_string()} else {"transcribe".to_string()},language,script,context,device,precision,beam.to_string(),interval.to_string()]).env("WHISPER_MODEL",model).env("PYTHONIOENCODING","utf-8").env("HF_HUB_OFFLINE","1").env("TRANSFORMERS_OFFLINE","1").creation_flags(0x08000000).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e|e.to_string())?;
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
fn cleanup(state:State<Worker>) {if let Ok(mut g)=state.0.lock(){if let Some(mut c)=g.take(){if c.try_wait().ok().flatten().is_none(){let _=c.kill();}let _=c.wait();}}}
#[tauri::command]
async fn toggle_transcript(app:tauri::AppHandle) -> Result<bool,String> {
 if let Some(window)=app.get_webview_window("transcript") {
  window.close().map_err(|e|e.to_string())?;
  Ok(false)
 } else {
  tauri::WebviewWindowBuilder::new(&app,"transcript",tauri::WebviewUrl::App("transcript.html".into()))
   .title("识别文字").inner_size(680.0,420.0).min_inner_size(320.0,180.0)
   .always_on_top(true).build().map_err(|e|e.to_string())?;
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
  tauri::WebviewWindowBuilder::new(&app,"history",tauri::WebviewUrl::App("history.html".into()))
   .title("识别记录与导出").inner_size(850.0,620.0).min_inner_size(540.0,360.0)
   .build().map_err(|e|e.to_string())?;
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
  let (title,name)=if kind.as_deref()==Some("translation") {("导出译文","翻译记录")} else {("导出识别记录","语音识别记录")};
  let path=rfd::FileDialog::new().set_directory(export_dir).set_title(title).set_file_name(format!("{name}.{extension}")).add_filter(label,&[extension]).save_file();
  match path { Some(path)=> {write_export_file(&path,&content,format=="txt").map_err(|e|format!("保存失败：{e}"))?;Ok(Some(path.to_string_lossy().into_owned()))}, None=>Ok(None) }
 }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn copy_text(text:String) -> Result<(),String> {
 tauri::async_runtime::spawn_blocking(move || {
  let mut p=Command::new("clip.exe").creation_flags(0x08000000).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|e|e.to_string())?;
  let mut bytes=vec![0xff,0xfe]; for word in text.encode_utf16(){bytes.extend_from_slice(&word.to_le_bytes());}
  p.stdin.take().ok_or("无法打开剪贴板")?.write_all(&bytes).map_err(|e|e.to_string())?;
  if p.wait().map_err(|e|e.to_string())?.success(){Ok(())}else{Err("复制失败，请重试".into())}
 }).await.map_err(|e|e.to_string())?
}
fn main(){tauri::Builder::default().manage(Worker(Mutex::new(None))).manage(TranslatorWorker(Mutex::new(None))).invoke_handler(tauri::generate_handler![load_settings,save_settings,list_sources,start,request_stop,cleanup,copy_text,toggle_transcript,toggle_history,toggle_translation,set_window_pin,translate_text,save_export]).on_window_event(|w,e| {if let tauri::WindowEvent::Destroyed=e {if w.label()=="main" {for label in ["transcript","history","translation"] {if let Some(other)=w.app_handle().get_webview_window(label) {let _=other.close();}}let s=w.state::<Worker>(); cleanup(s); if let Ok(mut g)=w.state::<TranslatorWorker>().0.lock(){if let Some(mut p)=g.take(){let _=p.child.kill();let _=p.child.wait();}}} else if w.label()=="transcript" {let _=w.app_handle().emit("transcript-window-closed",());} else if w.label()=="history" {let _=w.app_handle().emit("history-window-closed",());} else if w.label()=="translation" {let _=w.app_handle().emit("translation-window-closed",());}}}).run(tauri::generate_context!()).expect("启动失败");}

#[cfg(test)]
mod tests {
 use super::write_export_file;
 #[test]
 fn exports_unicode_with_correct_encoding() {
  let path=std::env::temp_dir().join(format!("speech-export-test-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
  write_export_file(&path,"中文\nEnglish",true).unwrap();
  assert_eq!(std::fs::read(&path).unwrap(),[vec![0xef,0xbb,0xbf],"中文\nEnglish".as_bytes().to_vec()].concat());
  write_export_file(&path,"{\"内容\":\"你好\"}",false).unwrap();
  assert_eq!(std::fs::read(&path).unwrap(),"{\"内容\":\"你好\"}".as_bytes());
  std::fs::remove_file(&path).unwrap();
 }
}
