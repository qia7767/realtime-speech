use std::{collections::VecDeque, io::{BufRead, BufReader, Write}, process::{Child, Command, Stdio}, sync::Mutex};
use serde_json::{json, Value};
use tauri::{Emitter, Manager, State};
use crate::platform::BackgroundCommand;

pub struct Downloads(Mutex<Task>);
struct Pending { model: String, source: String, threads: u8 }
struct Task { child: Option<Child>, serial: u64, status: Value, cancelled: bool, requested: Option<&'static str>, pending: VecDeque<Pending>, outcomes: Vec<Value> }
impl Default for Downloads {
    fn default() -> Self { Self(Mutex::new(Task { child: None, serial: 0, status: json!({"phase":"idle"}), cancelled: false, requested:None, pending: VecDeque::new(), outcomes: Vec::new() })) }
}
impl Task { fn view(&self)->Value {let mut value=self.status.clone();if self.child.is_some(){if let Some(phase)=self.requested{value["phase"]=json!(phase)}}value["pending"]=json!(self.pending.iter().map(|item|&item.model).collect::<Vec<_>>());value["outcomes"]=json!(self.outcomes);value} }
impl Downloads {
    pub fn while_unqueued<T>(&self,ids:&[String],action:impl FnOnce()->Result<T,String>)->Result<T,String>{
        let task=self.0.lock().map_err(|e|e.to_string())?;
        if (task.child.is_some()&&ids.iter().any(|id|task.status["model"]==id.as_str()))||task.pending.iter().any(|item|ids.contains(&item.model)){return Err("请先取消所选模型的下载".into())}
        action()
    }
}
pub fn catalog() -> Value { serde_json::from_str(include_str!("../../model-download-catalog.json")).expect("model catalog") }

#[tauri::command]
pub fn model_download_status(state: State<Downloads>) -> Result<Value, String> {
    Ok(state.0.lock().map_err(|e|e.to_string())?.view())
}

#[tauri::command]
pub fn start_model_download(app: tauri::AppHandle, state: State<Downloads>, model_id: String, source: String) -> Result<(), String> {
    install_selected_models(app,state,vec![model_id],source,None).map(|_|())
}

#[tauri::command]
pub fn install_selected_models(app:tauri::AppHandle,state:State<Downloads>,model_ids:Vec<String>,source:String,threads:Option<u8>)->Result<Value,String>{
    let threads=threads.unwrap_or(4);if !(1..=8).contains(&threads){return Err("下载线程数应为 1–8".into())}
    let available=catalog();
    if model_ids.is_empty()||model_ids.len()>available.as_object().map_or(0,|v|v.len())||!["huggingface","mirror"].contains(&source.as_str())||model_ids.iter().any(|id|available.get(id).is_none()){return Err("模型选项无效".into())}
    let snapshot=crate::model_inventory::inspect(&crate::app_directory()?.join("models"));
    let installed=snapshot["models"].as_array().ok_or("模型目录无效")?;
    let mut queued=Vec::new();
    {
        let mut task=state.0.lock().map_err(|e|e.to_string())?;
        for id in model_ids {
            if installed.iter().any(|m|m["id"]==id&&m["status"]=="installed")||task.pending.iter().any(|m|m.model==id)||(task.child.is_some()&&task.status["model"]==id){continue}
            task.pending.push_back(Pending{model:id.clone(),source:source.clone(),threads});queued.push(id);
        }
        let _=app.emit("model-download",task.view());
    }
    launch_next(app)?;
    Ok(json!({"queued":queued}))
}

fn launch_next(app:tauri::AppHandle)->Result<(),String>{
    let state=app.state::<Downloads>();
    let mut task = state.0.lock().map_err(|e|e.to_string())?;
    if task.child.is_some(){return Ok(())}
    let root=crate::app_directory()?.join("models");
    let installed=crate::model_inventory::inspect(&root);
    let next=loop{let Some(item)=task.pending.pop_front() else {let _=app.emit("model-download",task.view());return Ok(())};if !installed["models"].as_array().is_some_and(|models|models.iter().any(|m|m["id"]==item.model&&m["status"]=="installed")){break item}};
    let model_id=next.model;let source=next.source;let threads=next.threads;
    let worker=crate::worker_program().map_err(|error|{task.pending.clear();task.status=json!({"phase":"error","model":model_id,"message":error});let _=app.emit("model-download",task.view());error})?;
    let mut command = Command::new(worker);
    command.arg("--install-model").arg(&model_id).arg(root).arg(source).arg(threads.to_string()).env("PYTHONIOENCODING","utf-8")
        .background().stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    let mut child = app.state::<crate::ManagedProcesses>().spawn(&mut command).map_err(|error|{task.pending.clear();task.status=json!({"phase":"error","model":model_id,"message":error});let _=app.emit("model-download",task.view());error})?;
    let stdout = child.stdout.take().ok_or("无法读取下载进度")?;
    task.serial += 1; let serial = task.serial;
    task.cancelled = false;
    task.requested=None;
    task.status = json!({"phase":"connecting","model":model_id,"received":0,"total":0,"job_id":serial,"configured_threads":threads});
    let _ = app.emit("model-download",task.view());
    task.child = Some(child);
    let reader_app=app.clone();
    std::thread::spawn(move|| {
        let app=reader_app;
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            let Ok(mut value) = serde_json::from_str::<Value>(&line) else { continue };
            if !["connecting","downloading","merging","verifying","installing","paused","completed","cancelled","error"].contains(&value["phase"].as_str().unwrap_or("")) { continue; }
            let state = app.state::<Downloads>();
            let Ok(mut task) = state.0.lock() else { break };
            if task.serial != serial { break; }
            value["model"] = json!(model_id);
            value["job_id"] = json!(serial);
            value["configured_threads"]=json!(threads);
            if task.requested==Some("pausing")&&value["phase"]=="paused"||task.requested==Some("resuming")&&value["phase"]!="paused"{task.requested=None;}
            task.status = value;
            if !["completed","cancelled","error"].contains(&task.status["phase"].as_str().unwrap_or("")) { let _ = app.emit("model-download",task.view()); }
        }
        {
        let state = app.state::<Downloads>();
        if let Ok(mut task) = state.0.lock() {
            if task.serial != serial { return; }
            if let Some(mut child) = task.child.take() { let _ = child.wait(); }
            task.requested=None;
            if !["completed","cancelled","error"].contains(&task.status["phase"].as_str().unwrap_or("")) {
                task.status = if task.cancelled { json!({"model":model_id,"phase":"cancelled"}) }
                    else { json!({"model":model_id,"phase":"error","message":"模型下载进程已退出"}) };
            }
            let outcome=task.status.clone();task.outcomes.push(outcome);if task.outcomes.len()>20{task.outcomes.remove(0);}
            let _ = app.emit("model-download",task.view());
        };
        }
        if let Err(error)=launch_next(app.clone()){let _=app.emit("model-download",json!({"phase":"error","model":model_id,"message":error}));}
    });
    Ok(())
}

#[tauri::command]
pub fn cancel_model_download(app: tauri::AppHandle, state: State<Downloads>) -> Result<(), String> {
    cancel_download(app,state,None).map(|_|())
}

fn cancel_download(app:tauri::AppHandle,state:State<Downloads>,expected:Option<u64>)->Result<Value,String>{
    let mut task = state.0.lock().map_err(|e|e.to_string())?;
    if expected.is_some_and(|id|id!=task.serial||task.child.is_none()){return Err("下载任务已变化，请重试".into())}
    if task.child.is_some()&&task.status["phase"]=="installing"{return Err("正在安装，请等待完成".into())}
    task.pending.clear();
    task.cancelled = true;
    task.requested=Some("cancelling");
    if let Some(child) = task.child.as_mut() { if let Some(input) = child.stdin.as_mut() { let _ = writeln!(input,"{{\"action\":\"cancel\"}}"); let _ = input.flush(); } }
    let serial = task.serial;
    let value=task.view();let _=app.emit("model-download",&value);
    std::thread::spawn(move|| { std::thread::sleep(std::time::Duration::from_secs(2));let state=app.state::<Downloads>();if let Ok(mut task)=state.0.lock(){if task.serial==serial&&task.cancelled {if let Some(child)=task.child.as_mut(){let _=child.kill();}}}; });
    Ok(value)
}

#[tauri::command]
pub fn control_model_download(app:tauri::AppHandle,state:State<Downloads>,job_id:u64,action:String)->Result<Value,String>{
    if action=="cancel"{return cancel_download(app,state,Some(job_id))}
    if !["pause","resume"].contains(&action.as_str()){return Err("下载操作无效".into())}
    let mut task=state.0.lock().map_err(|e|e.to_string())?;
    if task.serial!=job_id||task.child.is_none(){return Err("下载任务已变化，请重试".into())}
    if task.cancelled||["installing","completed","error","cancelled"].contains(&task.status["phase"].as_str().unwrap_or("")){return Err("当前状态下无法执行此操作".into())}
    let child=task.child.as_mut().ok_or("下载任务已结束")?;let input=child.stdin.as_mut().ok_or("下载控制不可用")?;
    writeln!(input,"{}",json!({"action":action})).and_then(|_|input.flush()).map_err(|e|e.to_string())?;
    task.requested=Some(if action=="pause"{"pausing"}else{"resuming"});let value=task.view();let _=app.emit("model-download",&value);Ok(value)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn queued_models_cannot_be_recycled_but_other_models_can() {
        let downloads=Downloads::default();
        downloads.0.lock().unwrap().pending.push_back(Pending{model:"medium".into(),source:"mirror".into(),threads:4});
        let mut moved=false;
        assert!(downloads.while_unqueued(&["medium".into()],||{moved=true;Ok(())}).is_err());assert!(!moved);
        assert!(downloads.while_unqueued(&["tiny".into()],||{moved=true;Ok(())}).is_ok());assert!(moved);
        let view=downloads.0.lock().unwrap().view();assert_eq!(view["pending"],json!(["medium"]));
    }
}
