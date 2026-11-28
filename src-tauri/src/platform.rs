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
pub fn open_folder(path: &std::path::Path) -> Result<(), String> {
    let executable = if cfg!(windows) { "explorer.exe" } else { "xdg-open" };
    Command::new(executable).arg(path).background().spawn().map_err(|e| e.to_string())?;
    Ok(())
}
