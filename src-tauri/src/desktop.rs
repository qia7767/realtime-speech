use std::sync::atomic::{AtomicBool,Ordering};
use tauri::{AppHandle,Emitter,Manager,menu::{Menu,MenuItem,PredefinedMenuItem},tray::{MouseButton,MouseButtonState,TrayIconBuilder,TrayIconEvent}};

#[derive(Default)]
pub struct DesktopSettings { close_to_tray:AtomicBool, tray_ready:AtomicBool }
struct TrayMenu { items:Vec<MenuItem<tauri::Wry>> }
const ITEM_IDS:[&str;7]=["tray-show","tray-transcript","tray-translation","tray-history","tray-settings","tray-help","tray-quit"];

fn labels(language:&str)->[&'static str;7] {
 match language {
  "en"=>["Show main window","Transcript window","Live translation","Records and export","Settings","Help","Exit"],
  "ja"=>["メイン画面を表示","認識ウィンドウ","リアルタイム翻訳","履歴とエクスポート","設定","使い方","終了"],
  "zh-TW"=>["顯示主視窗","識別小窗","即時翻譯","記錄與匯出","設定","使用說明","退出程式"],
  _=>["显示主窗口","识别小窗","实时翻译","记录与导出","设置","使用说明","退出程序"]
 }
}

pub fn show_main(app:&AppHandle){
 if app.state::<crate::ManagedProcesses>().closing.load(Ordering::SeqCst){return}
 if let Some(window)=app.get_webview_window("main"){let _=window.show();let _=window.unminimize();let _=window.set_focus();}
}

pub fn set_close_behavior(app:&AppHandle,behavior:&str)->Result<(),String>{
 if !["exit","tray"].contains(&behavior){return Err("关闭窗口行为无效".into())}
 let settings=app.state::<DesktopSettings>();
 if behavior=="tray"&&!settings.tray_ready.load(Ordering::SeqCst){return Err("系统托盘不可用，请选择退出程序".into())}
 settings.close_to_tray.store(behavior=="tray",Ordering::SeqCst);Ok(())
}

pub fn apply_settings(app:&AppHandle,settings:&serde_json::Value){
 let _=set_close_behavior(app,settings["closeBehavior"].as_str().unwrap_or("exit"));
 if let Some(menu)=app.try_state::<TrayMenu>(){for(item,label)in menu.items.iter().zip(labels(settings["uiLanguage"].as_str().unwrap_or("zh-CN"))){let _=item.set_text(label);}}
}

pub fn should_hide(app:&AppHandle)->bool {
 let settings=app.state::<DesktopSettings>();settings.close_to_tray.load(Ordering::SeqCst)&&settings.tray_ready.load(Ordering::SeqCst)
}

pub fn handle_menu(app:&AppHandle,id:&str){
 if app.state::<crate::ManagedProcesses>().closing.load(Ordering::SeqCst){return}
 match id {
  "tray-show"=>show_main(app),
  "tray-quit"=>crate::begin_shutdown(app.clone()),
  "tray-settings"|"tray-help"=>{show_main(app);let _=app.emit_to("main","tray-panel",if id=="tray-settings"{"settings"}else{"help"});},
  "tray-transcript"|"tray-translation"|"tray-history"=>{
   let label=match id{"tray-transcript"=>"transcript","tray-translation"=>"translation",_=>"history"};
   if let Some(window)=app.get_webview_window(label){let _=window.show();let _=window.unminimize();let _=window.set_focus();let _=app.emit_to("main","tray-window-opened",label);return}
   let app=app.clone();tauri::async_runtime::spawn(async move {
    if app.state::<crate::ManagedProcesses>().closing.load(Ordering::SeqCst){return}
    let result=match label{"transcript"=>crate::toggle_transcript(app.clone()).await,"translation"=>crate::toggle_translation(app.clone()).await,_=>crate::toggle_history(app.clone()).await};
    match result{Ok(true)=>{let _=app.emit_to("main","tray-window-opened",label);},Err(error)=>{show_main(&app);let _=app.emit("tray-error",error);},_=>()}
   });
  },
  _=>()
 }
}

pub fn setup(app:&mut tauri::App)->tauri::Result<()> {
 let settings=crate::load_settings().unwrap_or_else(|_|serde_json::json!({}));
 setup_with_settings(app,&settings)
}

fn setup_with_settings(app:&mut tauri::App,settings:&serde_json::Value)->tauri::Result<()> {
 let items=ITEM_IDS.into_iter().zip(labels(settings["uiLanguage"].as_str().unwrap_or("zh-CN"))).map(|(id,label)|MenuItem::with_id(app,id,label,true,None::<&str>)).collect::<tauri::Result<Vec<_>>>()?;
 let settings_separator=PredefinedMenuItem::separator(app)?;let exit_separator=PredefinedMenuItem::separator(app)?;
 let menu=Menu::with_items(app,&[&items[0],&items[1],&items[2],&items[3],&settings_separator,&items[4],&items[5],&exit_separator,&items[6]])?;
 TrayIconBuilder::with_id("main-tray")
  .icon(tauri::include_image!("icons/icon.png"))
  .tooltip("Realtime Speech")
  .menu(&menu).show_menu_on_left_click(false)
  .on_menu_event(|app,event|handle_menu(app,event.id.as_ref()))
  .on_tray_icon_event(|tray,event|{if matches!(event,TrayIconEvent::Click{button:MouseButton::Left,button_state:MouseButtonState::Up,..}|TrayIconEvent::DoubleClick{button:MouseButton::Left,..}){show_main(tray.app_handle());}})
  .build(app)?;
 app.manage(TrayMenu{items});app.state::<DesktopSettings>().tray_ready.store(true,Ordering::SeqCst);
 apply_settings(app.handle(),settings);Ok(())
}

#[cfg(all(test,windows))]
mod tests {
 use super::*;
 use std::{os::windows::process::CommandExt,process::{Command,Stdio},sync::{Arc,Mutex,atomic::AtomicUsize},time::{Duration,Instant,SystemTime,UNIX_EPOCH}};

 #[test]
 fn tray_close_preserves_app_and_explicit_exit_shuts_down() {
  const TEST_DIR:&str="REALTIME_SPEECH_TRAY_TEST_DIR";
  if let Some(dir)=std::env::var_os(TEST_DIR){
   let dir=std::path::PathBuf::from(dir);let mode=std::env::var("REALTIME_SPEECH_TRAY_TEST_MODE").unwrap();
   let closes=Arc::new(AtomicUsize::new(0));let observed=closes.clone();
   let mut context=tauri::generate_context!();context.config_mut().identifier=format!("app.realtimespeech.test.tray{}",std::process::id());context.config_mut().app.windows.clear();
   tauri::Builder::default().any_thread()
    .manage(crate::ManagedProcesses::new()).manage(DesktopSettings::default())
    .manage(crate::Worker(Mutex::new(None),Mutex::new(None)))
    .manage(crate::WarmWorker(Mutex::new(None)))
    .on_window_event(move |window,event|{if matches!(event,tauri::WindowEvent::CloseRequested{..}){observed.fetch_add(1,Ordering::SeqCst);}crate::handle_window_event(window,event);})
    .setup(move |app|{
     setup_with_settings(app,&serde_json::json!({"closeBehavior":"tray","uiLanguage":"en"}))?;
     assert!(app.tray_by_id("main-tray").is_some());
     assert_eq!(app.state::<TrayMenu>().items.iter().map(|item|item.text().unwrap()).collect::<Vec<_>>(),labels("en"));
     apply_settings(app.handle(),&serde_json::json!({"closeBehavior":"tray","uiLanguage":"ja"}));
     assert_eq!(app.state::<TrayMenu>().items.iter().map(|item|item.text().unwrap()).collect::<Vec<_>>(),labels("ja"));
     assert!(set_close_behavior(app.handle(),"invalid").is_err());assert!(should_hide(app.handle()));
     let main=tauri::WebviewWindowBuilder::new(app,"main",tauri::WebviewUrl::External("about:blank".parse().unwrap())).visible(false).skip_taskbar(true).build()?;
     let handle=app.handle().clone();
     std::thread::spawn(move ||{
      std::thread::sleep(Duration::from_millis(250));main.close().unwrap();
      std::thread::sleep(Duration::from_millis(350));
      let check=handle.clone();handle.run_on_main_thread(move ||{
       assert!(closes.load(Ordering::SeqCst)>0,"main close was not observed");
       let main=check.get_webview_window("main").expect("tray close destroyed the main window");
       assert!(!main.is_visible().unwrap());assert!(!check.state::<crate::ManagedProcesses>().closing.load(Ordering::SeqCst));
       std::fs::write(dir.join("hidden"),b"retained").unwrap();
       if mode=="menu"{handle_menu(&check,"tray-quit");}else{set_close_behavior(&check,"exit").unwrap();main.close().unwrap();}
      }).unwrap();
     });Ok(())
    }).run(context).unwrap();return;
  }
  for mode in ["menu","close"]{
   let stamp=SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
   let dir=std::env::temp_dir().join(format!("speech-tray-test-{}-{stamp}",std::process::id()));std::fs::create_dir(&dir).unwrap();
   let log=std::fs::File::create(dir.join("helper.log")).unwrap();
   let mut child=Command::new(std::env::current_exe().unwrap()).args(["--exact","desktop::tests::tray_close_preserves_app_and_explicit_exit_shuts_down","--nocapture"])
    .env(TEST_DIR,&dir).env("REALTIME_SPEECH_TRAY_TEST_MODE",mode).creation_flags(0x08000000).stdout(Stdio::from(log.try_clone().unwrap())).stderr(Stdio::from(log)).spawn().unwrap();
   let deadline=Instant::now()+Duration::from_secs(15);
   let success=loop{if let Some(status)=child.try_wait().unwrap(){break status.success()}if Instant::now()>deadline{let _=child.kill();let _=child.wait();break false}std::thread::sleep(Duration::from_millis(40));};
   assert!(success,"{mode}: {}",std::fs::read_to_string(dir.join("helper.log")).unwrap());
   assert_eq!(std::fs::read(dir.join("hidden")).unwrap(),b"retained");
   std::fs::remove_file(dir.join("hidden")).unwrap();std::fs::remove_file(dir.join("helper.log")).unwrap();std::fs::remove_dir(dir).unwrap();
  }
 }
}
