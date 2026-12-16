//! Inspect portable model files without loading weights or contacting a server.
use std::{fs, path::{Path, PathBuf}};
use serde_json::{json, Value};

struct Model {
    id: &'static str,
    directory: &'static str,
    kind: &'static str,
    required: &'static [&'static str],
}

const WHISPER: &[&str] = &["model.bin", "config.json", "tokenizer.json", "vocabulary.txt"];
const WHISPER_V3: &[&str] = &["model.bin", "config.json", "tokenizer.json", "vocabulary.json", "preprocessor_config.json"];
const OPUS: &[&str] = &["model.bin", "config.json", "shared_vocabulary.json", "source.spm", "target.spm"];
const MODELS: &[Model] = &[
    Model { id: "tiny", directory: "faster-whisper-tiny", kind: "recognition", required: WHISPER },
    Model { id: "base", directory: "faster-whisper-base", kind: "recognition", required: WHISPER },
    Model { id: "small", directory: "faster-whisper-small", kind: "recognition", required: WHISPER },
    Model { id: "medium", directory: "faster-whisper-medium", kind: "recognition", required: WHISPER },
    Model { id: "large-v3", directory: "faster-whisper-large-v3", kind: "recognition", required: WHISPER_V3 },
    Model { id: "large-v3-turbo", directory: "faster-whisper-large-v3-turbo", kind: "recognition", required: WHISPER_V3 },
    Model { id: "en-zh", directory: "opus-mt-en-zh", kind: "translation", required: OPUS },
    Model { id: "zh-en", directory: "opus-mt-zh-en", kind: "translation", required: OPUS },
    Model { id: "ja-en", directory: "opus-mt-ja-en", kind: "translation", required: OPUS },
    Model { id: "en-ja", directory: "opus-mt-en-ja", kind: "translation", required: OPUS },
];

fn disk_usage(path: &Path) -> std::io::Result<(u64, u64)> {
    let mut bytes = 0_u64;
    let mut files = 0_u64;
    for entry in fs::read_dir(path)? {
        let entry = entry?;
        if entry.file_name() == ".cache" { continue; }
        let kind = entry.file_type()?;
        // A shared models root may be a symlink. Do not recurse through links
        // inside a model, which could lead outside it or form a cycle.
        if kind.is_dir() {
            let (size, count) = disk_usage(&entry.path())?;
            bytes = bytes.saturating_add(size);
            files = files.saturating_add(count);
        } else if entry.path().is_file() {
            bytes = bytes.saturating_add(fs::metadata(entry.path())?.len());
            files = files.saturating_add(1);
        }
    }
    Ok((bytes, files))
}

pub fn inspect(root: &Path) -> Value {
    let catalog: Value = serde_json::from_str(include_str!("../../model-download-catalog.json")).expect("model catalog");
    let models: Vec<Value> = MODELS.iter().map(|model| {
        let path = root.join(model.directory);
        let missing: Vec<&str> = model.required.iter().copied().filter(|name| {
            !fs::metadata(path.join(name)).is_ok_and(|meta| meta.is_file() && meta.len() > 0)
        }).collect();
        let (bytes, files, readable) = match disk_usage(&path) {
            Ok((bytes, files)) => (bytes, files, true),
            Err(_) => (0, 0, false),
        };
        let status = if !path.exists() { "missing" }
            else if !readable { "unavailable" }
            else if !missing.is_empty() { "incomplete" }
            else { "installed" };
        let spec = &catalog[model.id];
        let download_bytes: u64 = spec["files"].as_array().map(|files|files.iter().filter_map(|f|f["size"].as_u64()).sum()).unwrap_or(0);
        let cache=root.join(".downloads").join(model.directory);
        let cached_bytes=if cache.is_symlink(){0}else{disk_usage(&cache).map_or(0,|(bytes,_)|bytes)};
        json!({"id": model.id, "directory": model.directory, "kind": model.kind,
            "download_bytes":download_bytes,"repository":spec["repo"],"revision":spec["revision"],
            "has_files":path.exists(),"cached_bytes":cached_bytes,
            "status": status, "bytes": bytes, "files": files, "missing": missing})
    }).collect();
    let worker = root.parent().unwrap_or(root).join("worker");
    let core = worker.join("_internal/ctranslate2");
    let cpu = worker.join(if cfg!(windows) {"whisper-worker.exe"} else {"whisper-worker"}).is_file()
        && fs::read_dir(&core).is_ok_and(|entries|entries.flatten().any(|e|e.file_name().to_string_lossy().starts_with("_ext")));
    let library_present = |folder:&Path|fs::read_dir(folder).is_ok_and(|entries|entries.flatten().any(|e|e.path().is_file()));
    let cuda = ["bin","lib"].iter().any(|dir|library_present(&worker.join(format!("_internal/nvidia/cublas/{dir}"))))
        && ["bin","lib"].iter().any(|dir|library_present(&worker.join(format!("_internal/nvidia/cudnn/{dir}"))));
    json!({"root": root.to_string_lossy(), "models": models,"runtimes":[
        {"id":"engine-cpu","kind":"engine","device":"cpu","installed":cpu},
        {"id":"engine-cuda","kind":"engine","device":"cuda","installed":cuda}]})
}

/// Move model directories into a portable recovery directory. Model files may
/// be shared hard links, so never rewrite weights or traverse directory links.
pub fn recycle(root:&Path, recovery:&Path, ids:&[String])->Result<Value,String>{
    if ids.is_empty() || ids.len()>MODELS.len(){return Err("请选择模型".into())}
    if fs::symlink_metadata(root).is_ok_and(|m|m.file_type().is_symlink()){return Err("共享模型目录为只读，不能删除".into())}
    let mut sources=Vec::new();let mut seen=std::collections::HashSet::new();
    for id in ids {
        let spec=MODELS.iter().find(|m|m.id==id).ok_or("模型选项无效")?;
        if !seen.insert(id){continue}
        for path in [root.join(spec.directory),root.join(".downloads").join(spec.directory)]{
            if !path.exists(){continue}
            let meta=fs::symlink_metadata(&path).map_err(|e|e.to_string())?;
            if !meta.is_dir() || meta.file_type().is_symlink() || path.parent().is_some_and(|p|p.is_symlink()){return Err("共享模型目录为只读，不能删除".into())}
            sources.push((id.clone(),path));
        }
    }
    if sources.is_empty(){return Err("所选模型文件不存在".into())}
    for path in [recovery,recovery.parent().unwrap_or(recovery)]{if fs::symlink_metadata(path).is_ok_and(|m|m.file_type().is_symlink()){return Err("模型回收目录无效".into())}}
    let stamp=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e|e.to_string())?.as_nanos();
    let session=recovery.join(format!("models-{stamp}"));fs::create_dir_all(&session).map_err(|e|e.to_string())?;
    let cache_target=session.join("download-cache");fs::create_dir_all(&cache_target).map_err(|e|e.to_string())?;
    let mut moved:Vec<(String,PathBuf,PathBuf)>=Vec::new();
    for (id,source) in sources {
        let parent=if source.parent()==Some(root){session.clone()}else{cache_target.clone()};
        let target=parent.join(source.file_name().ok_or("模型目录无效")?);
        if let Err(error)=fs::rename(&source,&target){for (_,from,to) in moved.iter().rev(){let _=fs::rename(to,from);}return Err(format!("无法移动模型文件：{error}"))}
        moved.push((id,source,target));
    }
    let records:Vec<Value>=moved.iter().map(|(id,source,target)|json!({"id":id,"source":source.to_string_lossy(),"destination":target.to_string_lossy()})).collect();
    if let Err(error)=fs::write(session.join("recovery.json"),serde_json::to_vec_pretty(&records).map_err(|e|e.to_string())?){for (_,from,to) in moved.iter().rev(){let _=fs::rename(to,from);}return Err(error.to_string())}
    let deleted:std::collections::BTreeSet<_>=moved.iter().map(|(id,_,_)|id).collect();
    Ok(json!({"models":deleted,"recovery":session.to_string_lossy()}))
}

pub fn folder(root: &Path, id: Option<&str>) -> Result<PathBuf, String> {
    let path = match id {
        None => root.to_path_buf(),
        Some(id) => root.join(MODELS.iter().find(|model| model.id == id)
            .ok_or("模型选项无效")?.directory),
    };
    if !path.is_dir() { return Err("未找到模型文件夹".into()); }
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recycle_preflights_ids_and_preserves_shared_weights_and_download_cache() {
        let base=std::env::temp_dir().join(format!("speech-model-recycle-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let root=base.join("models");let recovery=base.join("exports/model-trash");
        let tiny=root.join("faster-whisper-tiny");let cache=root.join(".downloads/faster-whisper-tiny");
        fs::create_dir_all(&tiny).unwrap();fs::create_dir_all(&cache).unwrap();
        let shared=base.join("shared.bin");fs::write(&shared,b"immutable shared weights").unwrap();fs::hard_link(&shared,tiny.join("model.bin")).unwrap();fs::write(cache.join("model.bin.part"),b"partial").unwrap();
        assert!(recycle(&root,&recovery,&["tiny".into(),"../../outside".into()]).is_err());assert!(tiny.is_dir());
        let result=recycle(&root,&recovery,&["tiny".into(),"tiny".into()]).unwrap();
        assert_eq!(result["models"],json!(["tiny"]));assert!(!tiny.exists());assert!(!cache.exists());
        let session=PathBuf::from(result["recovery"].as_str().unwrap());assert!(session.join("recovery.json").is_file());assert!(session.join("download-cache/faster-whisper-tiny/model.bin.part").is_file());
        assert_eq!(fs::read(&shared).unwrap(),b"immutable shared weights");assert_eq!(fs::read(session.join("faster-whisper-tiny/model.bin")).unwrap(),fs::read(&shared).unwrap());
        assert!(base.file_name().unwrap().to_string_lossy().starts_with("speech-model-recycle-"));fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn distinguishes_missing_incomplete_and_installed_without_reading_weights() {
        let root = std::env::temp_dir().join(format!("speech-model-inventory-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir_all(&root).unwrap();
        assert_eq!(inspect(&root)["models"][0]["status"], "missing");
        let tiny = root.join("faster-whisper-tiny");
        fs::create_dir_all(tiny.join(".cache/download")).unwrap();
        fs::write(tiny.join(".cache/download/ignored"), [0; 99]).unwrap();
        for name in WHISPER { fs::write(tiny.join(name), [1; 4]).unwrap(); }
        let snapshot = inspect(&root);
        assert_eq!(snapshot["models"][0]["status"], "installed");
        assert_eq!(snapshot["models"][0]["bytes"], 16);
        assert_eq!(snapshot["models"][0]["files"], 4);
        assert!(snapshot["models"][0]["missing"].as_array().unwrap().is_empty());
        fs::write(tiny.join("tokenizer.json"), []).unwrap();
        let snapshot = inspect(&root);
        assert_eq!(snapshot["models"][0]["status"], "incomplete");
        assert_eq!(snapshot["models"][0]["missing"], json!(["tokenizer.json"]));
        let translation = root.join("opus-mt-en-zh");
        fs::create_dir_all(&translation).unwrap();
        for name in OPUS { fs::write(translation.join(name), [1]).unwrap(); }
        assert!(inspect(&root)["models"].as_array().unwrap().iter().any(|model|model["id"]=="en-zh"&&model["status"]=="installed"));
        let turbo = root.join("faster-whisper-large-v3-turbo");
        fs::create_dir_all(&turbo).unwrap();
        for name in WHISPER_V3.iter().filter(|name| **name != "preprocessor_config.json") { fs::write(turbo.join(name), [1]).unwrap(); }
        assert!(inspect(&root)["models"].as_array().unwrap().iter().any(|model|model["id"]=="large-v3-turbo"&&model["missing"]==json!(["preprocessor_config.json"])));
        assert!(folder(&root, Some("../../outside")).is_err());
        assert!(folder(&root, Some("small")).is_err());
        assert_eq!(folder(&root, Some("tiny")).unwrap(), tiny);
        // Only this unique, verified test fixture is removed, never user models.
        assert!(root.file_name().unwrap().to_string_lossy().starts_with("speech-model-inventory-"));
        fs::remove_dir_all(root).unwrap();
    }
}
