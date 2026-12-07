//! Run with an isolated Xvfb display and D-Bus session; never use the active desktop.
use super::*;
use tauri::Listener;
use std::{path::PathBuf, sync::mpsc, time::Duration};

#[test]
fn linux_gui_and_model_integration() {
    let Some(root) = std::env::var_os("REALTIME_SPEECH_TEST_ROOT") else { return; };
    let root = PathBuf::from(root);
    let (tx, rx) = mpsc::sync_channel(1);
    let mut context = tauri::generate_context!();
    context.config_mut().identifier = format!("app.realtimespeech.linux.test{}", std::process::id());
    let outcome = std::sync::Arc::new(Mutex::new(None));
    let outcome_copy = outcome.clone();
    app_builder().any_thread()
        .on_page_load(|window, page| {
            if page.event() == tauri::webview::PageLoadEvent::Finished {
                window.eval(include_str!("../../tests/linux_i18n.js")).unwrap();
            }
            if window.label() == "main" && page.event() == tauri::webview::PageLoadEvent::Finished {
                window.eval(r#"setTimeout(async()=>{
                  try {
                    window.i18n.set('en',false);
                    document.querySelector('#open-settings').click();
                    const settings=document.querySelector('#settings-dialog');
                    const visible=settings.open;
                    document.querySelector('#close-settings').click();
                    document.querySelector('#open-help').click();
                    const help=document.querySelector('#help-dialog').open;
                    document.querySelector('#close-help').click();
                    await window.__TAURI__.core.invoke('copy_text',{text:'中文 English 日本語'});
                    await window.__TAURI__.event.emit('linux-ui-ready',{settings:visible,help,language:document.documentElement.lang,closeHidden:!settings.open,title:document.title});
                  } catch(e) { await window.__TAURI__.event.emit('linux-ui-ready',{error:String(e)}); }
                },1200);"#).unwrap();
            }
        })
        .setup(move |app| {
            window_geometry::setup(app.handle());
            desktop::setup(app)?;
            app.listen("linux-ui-ready", move |event| { let _ = tx.send(event.payload().to_owned()); });
            let app = app.handle().clone();
            let language_app=app.clone();
            app.listen("linux-set-language",move |event|{
                if let Ok(language)=serde_json::from_str::<String>(event.payload()) {
                    if ["zh-CN","zh-TW","en","ja"].contains(&language.as_str()) {
                        if let Some(main)=language_app.get_webview_window("main") {
                            let _=main.eval(format!("(()=>{{const select=document.querySelector('#ui-language');select.value={language:?};select.dispatchEvent(new Event('change',{{bubbles:true}}))}})()"));
                        }
                    }
                }
            });
            tauri::async_runtime::spawn(async move {
                let result: Result<(), String> = async {
                    let payload = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(30))).await.map_err(|e|e.to_string())?.map_err(|e|e.to_string())?;
                    let data: serde_json::Value = serde_json::from_str(&payload).map_err(|e|e.to_string())?;
                    if data["settings"] != true || data["help"] != true || data["closeHidden"] != true || data["language"] != "en" || data["title"] != "Realtime Speech" { return Err(format!("Frontend: {data}")); }
                    let (clip_tx, clip_rx) = mpsc::sync_channel(1);
                    app.run_on_main_thread(move || {
                        let text = gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD).wait_for_text();
                        let _ = clip_tx.send(text.map(|x|x.to_string()));
                    }).map_err(|e|e.to_string())?;
                    let clipboard = tauri::async_runtime::spawn_blocking(move ||clip_rx.recv_timeout(Duration::from_secs(5))).await.map_err(|e|e.to_string())?.map_err(|e|e.to_string())?;
                    if clipboard.as_deref() != Some("中文 English 日本語") { return Err(format!("Clipboard: {clipboard:?}")); }
                    toggle_transcript(app.clone()).await?;
                    toggle_translation(app.clone()).await?;
                    toggle_history(app.clone()).await?;
                    open_settings_window(app.clone(),"windows".into(),Some("transcript".into())).await?;
                    for label in ["transcript", "translation", "history"] { if app.get_webview_window(label).is_none() { return Err(format!("Missing {label}")); } }
                    let (locale_tx,locale_rx)=mpsc::channel();
                    app.listen("linux-locale-result",move |event|{let _=locale_tx.send(event.payload().to_owned());});
                    let locale_rx=std::sync::Arc::new(Mutex::new(locale_rx));
                    let mut locale_reports=Vec::new();
                    for label in ["main","transcript","translation","history","settings"] {
                        let window=app.get_webview_window(label).unwrap();
                        window.set_focus().map_err(|e|e.to_string())?;
                        window.eval(include_str!("../../tests/linux_i18n.js")).map_err(|e|e.to_string())?;
                        window.eval(format!("window.speechLinuxLocaleCheck({label:?})")).map_err(|e|e.to_string())?;
                        let receiver=locale_rx.clone();
                        let report=tauri::async_runtime::spawn_blocking(move||receiver.lock().unwrap().recv_timeout(Duration::from_secs(45))).await.map_err(|e|e.to_string())?.map_err(|e|e.to_string())?;
                        let report:serde_json::Value=serde_json::from_str(&report).map_err(|e|e.to_string())?;
                        if report["label"]!=label || report["error"].is_string() || report["locales"].as_array().map_or(0,Vec::len)!=4 {return Err(format!("Locale check: {report}"));}
                        locale_reports.push(report);
                    }
                    std::fs::write(root.join("linux-locales.json"),serde_json::to_vec_pretty(&locale_reports).unwrap()).map_err(|e|e.to_string())?;
                    let window=app.get_webview_window("transcript").unwrap();
                    set_window_pin(window.clone(),false)?;set_window_pin(window,true)?;
                    save_settings(app.clone(),serde_json::json!({"uiLanguage":"en","closeBehavior":"tray"}))?;
                    if load_settings()?["closeBehavior"] != "tray" {return Err("Settings did not persist".into());}
                    let (ready_tx,ready_rx)=mpsc::sync_channel(1);
                    app.listen("model-status",move |event|{let _=ready_tx.send(event.payload().to_owned());});
                    load_model(app.clone(),app.state::<WarmWorker>(),app.state::<Worker>(),"tiny".into(),"cpu".into(),"int8".into(),77)?;
                    let message=tauri::async_runtime::spawn_blocking(move||ready_rx.recv_timeout(Duration::from_secs(60))).await.map_err(|e|e.to_string())?.map_err(|e|e.to_string())?;
                    let ready:serde_json::Value=serde_json::from_str(&message).map_err(|e|e.to_string())?;
                    if ready["state"]!="ready"{return Err(format!("Preload: {ready}"));}
                    unload_model(app.state::<WarmWorker>());
                    write_export_file(&root.join("exports/gui-test.txt"),"中文\nEnglish",true).map_err(|e|e.to_string())?;
                    Ok(())
                }.await;
                std::fs::write(root.join("gui-result.json"),serde_json::to_vec_pretty(&serde_json::json!({"ok":result.is_ok(),"error":result.as_ref().err()})).unwrap()).unwrap();
                *outcome_copy.lock().unwrap()=Some(result);
                begin_shutdown(app);
            });
            Ok(())
        }).run(context).unwrap();
    assert_eq!(outcome.lock().unwrap().take().expect("test did not finish"),Ok(()));
}
