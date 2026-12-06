use std::process::Command;

pub trait BackgroundCommand { fn background(&mut self) -> &mut Self; }
impl BackgroundCommand for Command {
    fn background(&mut self) -> &mut Self {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            self.creation_flags(0x08000000);
        }
        self
    }
}
pub fn worker_name() -> &'static str {
    if cfg!(windows) { "whisper-worker.exe" } else { "whisper-worker" }
}
// The transparent client surface owns the popup's single border and rounded corners.
// Windows 11 otherwise adds a second DWM outline when native shadows are enabled.
pub fn prepare_popup_frame(_window: &tauri::WebviewWindow) {
    #[cfg(windows)]
    if ["transcript", "translation", "history"].contains(&_window.label()) {
        use windows_sys::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND};
        if let Ok(hwnd) = _window.hwnd() {
            let border = DWMWA_COLOR_NONE;
            let corners = DWMWCP_DONOTROUND;
            // Older Windows versions reject these optional attributes; the CSS surface still works.
            unsafe {
                let _ = DwmSetWindowAttribute(hwnd.0 as _, DWMWA_BORDER_COLOR as u32, &border as *const _ as _, std::mem::size_of_val(&border) as u32);
                let _ = DwmSetWindowAttribute(hwnd.0 as _, DWMWA_WINDOW_CORNER_PREFERENCE as u32, &corners as *const _ as _, std::mem::size_of_val(&corners) as u32);
            }
        }
    }
}
pub fn open_folder(path: &std::path::Path) -> Result<(), String> {
    let executable = if cfg!(windows) { "explorer.exe" } else { "xdg-open" };
    Command::new(executable).arg(path).background().spawn().map_err(|e| e.to_string())?;
    Ok(())
}
