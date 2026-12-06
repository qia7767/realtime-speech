use serde_json::{json, Value};
use std::{collections::HashSet, sync::Mutex};
use tauri::{LogicalSize, Manager, PhysicalPosition};

const LABELS: [&str; 5] = ["main", "transcript", "translation", "history", "settings"];
struct Geometry {
    records: Value,
    main: bool,
    popups: bool,
    tracked: HashSet<String>,
    revision: u64,
    writing: bool,
}
pub struct WindowGeometry(Mutex<Geometry>);
impl Default for WindowGeometry {
    fn default() -> Self {
        Self(Mutex::new(Geometry {
            records: json!({}),
            main: true,
            popups: true,
            tracked: HashSet::new(),
            revision: 0,
            writing: false,
        }))
    }
}
fn path() -> Result<std::path::PathBuf, String> {
    Ok(crate::app_directory()?.join("window-state.json"))
}
fn write(records: &Value) -> Result<(), String> {
    let path = path()?;
    let temp = path.with_extension("json.tmp");
    std::fs::write(
        &temp,
        serde_json::to_vec_pretty(records).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(temp, path).map_err(|e| e.to_string())
}
fn enabled(g: &Geometry, label: &str) -> bool {
    if label == "main" {
        g.main
    } else {
        g.popups
    }
}
fn defaults(label: &str) -> (f64, f64) {
    match label {
        "transcript" => (680., 420.),
        "translation" => (720., 540.),
        "history" => (850., 620.),
        "settings" => (1240., 820.),
        _ => (960., 700.),
    }
}
fn minimum(label: &str) -> (f64, f64) {
    match label {
        "transcript" => (320., 180.),
        "translation" => (420., 300.),
        "history" => (540., 360.),
        "settings" => (620., 440.),
        _ => (520., 440.),
    }
}
// A saved physical origin plus logical content size survives DPI changes and monitor removal.
fn clamp(
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    area: (f64, f64, f64, f64),
    scale: f64,
    min: (f64, f64),
) -> (i32, i32, f64, f64) {
    let (left, top, aw, ah) = area;
    let w = w.max(min.0).min(aw / scale);
    let h = h.max(min.1).min(ah / scale);
    (
        x.max(left).min(left + aw - w * scale) as i32,
        y.max(top).min(top + ah - h * scale) as i32,
        w,
        h,
    )
}
fn valid(record: &Value) -> Option<(f64, f64, f64, f64)> {
    let v = (
        record["x"].as_f64()?,
        record["y"].as_f64()?,
        record["width"].as_f64()?,
        record["height"].as_f64()?,
    );
    if [v.0, v.1, v.2, v.3].iter().all(|n| n.is_finite())
        && v.0.abs() < 1_000_000.
        && v.1.abs() < 1_000_000.
        && (100.0..=20000.).contains(&v.2)
        && (100.0..=20000.).contains(&v.3)
    {
        Some(v)
    } else {
        None
    }
}
fn place(window: &tauri::WebviewWindow, record: Option<&Value>) -> Result<(), String> {
    let saved = record.and_then(valid);
    let (width, height) = defaults(window.label());
    let monitors = window.available_monitors().map_err(|e| e.to_string())?;
    let origin = saved
        .map(|(x, y, _, _)| (x, y))
        .or_else(|| {
            window
                .outer_position()
                .ok()
                .map(|p| (p.x as f64, p.y as f64))
        })
        .unwrap_or((0., 0.));
    let scale = record
        .and_then(|r| r["scale"].as_f64())
        .filter(|s| (0.5..=8.).contains(s))
        .unwrap_or_else(|| window.scale_factor().unwrap_or(1.));
    let center = (
        origin.0 + saved.map(|r| r.2).unwrap_or(width) * scale / 2.,
        origin.1 + saved.map(|r| r.3).unwrap_or(height) * scale / 2.,
    );
    if let Some(monitor) = monitors.iter().min_by(|a, b| {
        let score = |m: &tauri::Monitor| {
            let a = m.work_area();
            let x = center
                .0
                .max(a.position.x as f64)
                .min(a.position.x as f64 + a.size.width as f64);
            let y = center
                .1
                .max(a.position.y as f64)
                .min(a.position.y as f64 + a.size.height as f64);
            (center.0 - x).powi(2) + (center.1 - y).powi(2)
        };
        score(a).total_cmp(&score(b))
    }) {
        let a = monitor.work_area();
        let area = (
            a.position.x as f64,
            a.position.y as f64,
            a.size.width as f64,
            a.size.height as f64,
        );
        let (x, y, w, h) = saved.unwrap_or((
            area.0 + (area.2 - width * monitor.scale_factor()) / 2.,
            area.1 + (area.3 - height * monitor.scale_factor()) / 2.,
            width,
            height,
        ));
        let (x, y, w, h) = clamp(
            x,
            y,
            w,
            h,
            area,
            monitor.scale_factor(),
            minimum(window.label()),
        );
        window
            .set_size(LogicalSize::new(w, h))
            .map_err(|e| e.to_string())?;
        window
            .set_position(PhysicalPosition::new(x, y))
            .map_err(|e| e.to_string())?;
    } else {
        window
            .set_size(LogicalSize::new(
                saved.map(|v| v.2).unwrap_or(width),
                saved.map(|v| v.3).unwrap_or(height),
            ))
            .map_err(|e| e.to_string())?;
        window.center().map_err(|e| e.to_string())?
    }
    if record.is_some_and(|r| r["maximized"] == true) {
        window.maximize().map_err(|e| e.to_string())?
    }
    Ok(())
}
pub fn apply_settings(app: &tauri::AppHandle, value: &Value) {
    if let Some(state) = app.try_state::<WindowGeometry>() {
        if let Ok(mut g) = state.0.lock() {
            g.main = value["rememberMainWindow"].as_bool().unwrap_or(true);
            g.popups = value["rememberPopupWindows"].as_bool().unwrap_or(true)
        }
    }
}
pub fn setup(app: &tauri::AppHandle) {
    if let Ok(data) = path().and_then(|p| std::fs::read(p).map_err(|e| e.to_string())) {
        if data.len() <= 32768 {
            if let Ok(value) = serde_json::from_slice::<Value>(&data) {
                if value.is_object() {
                    let state = app.state::<WindowGeometry>();
                    let mut g = state.0.lock().unwrap();
                    for label in LABELS {
                        if valid(&value[label]).is_some() {
                            g.records[label] = value[label].clone()
                        }
                    }
                }
            }
        }
    }
    apply_settings(app, &crate::load_settings().unwrap_or(json!({})));
    if let Some(main) = app.get_webview_window("main") {
        restore(&main)
    }
}
pub fn restore(window: &tauri::WebviewWindow) {
    crate::platform::prepare_popup_frame(window);
    let state = window.state::<WindowGeometry>();
    let saved = {
        let g = state.0.lock().unwrap();
        if enabled(&g, window.label()) {
            g.records.get(window.label()).cloned()
        } else {
            None
        }
    };
    let _ = place(window, saved.as_ref());
    state
        .0
        .lock()
        .unwrap()
        .tracked
        .insert(window.label().into());
    capture(&window.as_ref().window());
    let _ = window.show();
}
pub fn forget(app: &tauri::AppHandle, label: &str) {
    if let Some(state) = app.try_state::<WindowGeometry>() {
        state.0.lock().unwrap().tracked.remove(label);
    }
}
pub fn capture(window: &tauri::Window) {
    let Some(state) = window.app_handle().try_state::<WindowGeometry>() else {
        return;
    };
    if !LABELS.contains(&window.label()) || window.is_minimized().unwrap_or(true) {
        return;
    }
    let mut g = state.0.lock().unwrap();
    if !g.tracked.contains(window.label()) || !enabled(&g, window.label()) {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    if maximized {
        if let Some(record) = g.records.get_mut(window.label()) {
            record["maximized"] = json!(true)
        } else {
            return;
        }
    } else {
        let (Ok(position), Ok(size), Ok(scale)) = (
            window.outer_position(),
            window.inner_size(),
            window.scale_factor(),
        ) else {
            return;
        };
        if size.width < 100 || size.height < 100 || position.x <= -32000 || position.y <= -32000 {
            return;
        }
        g.records[window.label()] = json!({"x":position.x,"y":position.y,"width":size.width as f64/scale,"height":size.height as f64/scale,"scale":scale,"maximized":false});
    }
    g.revision += 1;
    if g.writing {
        return;
    }
    g.writing = true;
    let app = window.app_handle().clone();
    drop(g);
    std::thread::spawn(move || loop {
        let revision = app.state::<WindowGeometry>().0.lock().unwrap().revision;
        std::thread::sleep(std::time::Duration::from_millis(350));
        let state = app.state::<WindowGeometry>();
        let mut g = state.0.lock().unwrap();
        if revision != g.revision {
            continue;
        }
        let _ = write(&g.records);
        g.writing = false;
        break;
    });
}
pub fn flush(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<WindowGeometry>() {
        let g = state.0.lock().unwrap();
        let _ = write(&g.records);
    }
}
#[tauri::command]
pub fn reset_window_geometry(app: tauri::AppHandle, kind: String) -> Result<(), String> {
    let labels: Vec<_> = match kind.as_str() {
        "main" => vec!["main"],
        "popups" => LABELS[1..].to_vec(),
        "all" => LABELS.to_vec(),
        _ => return Err("窗口类型无效".into()),
    };
    let state = app.state::<WindowGeometry>();
    {
        let mut g = state.0.lock().unwrap();
        for label in &labels {
            g.records.as_object_mut().unwrap().remove(*label);
            g.tracked.remove(*label);
        }
        write(&g.records)?;
    }
    for label in labels {
        if let Some(window) = app.get_webview_window(label) {
            window.unmaximize().map_err(|e| e.to_string())?;
            place(&window, None)?;
            state.0.lock().unwrap().tracked.insert(label.into());
        }
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn clamps_missing_monitor_and_dpi() {
        assert_eq!(
            clamp(
                -2000.,
                -100.,
                960.,
                700.,
                (0., 0., 1920., 1040.),
                1.5,
                (320., 240.)
            ),
            (0, 0, 960., 1040. / 1.5)
        );
        assert_eq!(
            clamp(
                9000.,
                9000.,
                680.,
                420.,
                (-1920., 0., 1920., 1040.),
                1.,
                (320., 180.)
            ),
            (-680, 620, 680., 420.)
        );
    }
    #[test]
    fn rejects_corrupt_and_offscreen_minimized_records() {
        assert!(valid(&json!({"x":0,"y":0,"width":0,"height":700})).is_none());
        assert!(valid(&json!({"x":-1920,"y":20,"width":680,"height":420})).is_some());
        assert!(valid(&json!({"x":10000000,"y":20,"width":680,"height":420})).is_none());
    }
    #[test]
    fn preferences_default_to_remember() {
        let g = WindowGeometry::default();
        let g = g.0.lock().unwrap();
        assert!(enabled(&g, "main") && enabled(&g, "transcript"));
    }
}
