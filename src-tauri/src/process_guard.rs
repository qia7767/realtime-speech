//! Keep model workers tied to the desktop process, including on forced exit.
use std::{io, mem::size_of, os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle}, process::Child};
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, TerminateJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};

pub struct ProcessJob { handle: OwnedHandle }

impl ProcessJob {
    pub fn new() -> io::Result<Self> {
        let handle = unsafe { CreateJobObjectW(std::ptr::null(), std::ptr::null()) };
        if handle.is_null() { return Err(io::Error::last_os_error()); }
        let handle = unsafe { OwnedHandle::from_raw_handle(handle.cast()) };
        let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let ok = unsafe { SetInformationJobObject(handle.as_raw_handle().cast(), JobObjectExtendedLimitInformation, (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(), size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32) };
        if ok == 0 { return Err(io::Error::last_os_error()); }
        Ok(Self { handle })
    }

    pub fn attach(&self, child: &Child) -> io::Result<()> {
        let ok = unsafe { AssignProcessToJobObject(self.handle.as_raw_handle().cast(), child.as_raw_handle().cast()) };
        if ok == 0 { Err(io::Error::last_os_error()) } else { Ok(()) }
    }

    pub fn terminate_all(&self) -> io::Result<()> {
        let ok = unsafe { TerminateJobObject(self.handle.as_raw_handle().cast(), 1) };
        if ok == 0 { Err(io::Error::last_os_error()) } else { Ok(()) }
    }
}

#[cfg(test)]
mod tests {
    use super::ProcessJob;
    use std::{io::{BufRead, BufReader, Write}, os::windows::io::FromRawHandle, os::windows::process::CommandExt, process::{Command, Stdio}, time::Duration};
    use windows_sys::Win32::{Foundation::WAIT_OBJECT_0, System::Threading::{OpenProcess, TerminateProcess, WaitForSingleObject, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE}};

    #[test]
    fn job_terminates_when_parent_is_killed() {
        const ENV_KEY: &str = "REALTIME_SPEECH_JOB_TEST";
        if std::env::var_os(ENV_KEY).is_some() {
            let job = ProcessJob::new().unwrap();
            let child = Command::new("powershell.exe").args(["-NoProfile", "-NonInteractive", "-Command", "Start-Sleep -Seconds 60"]).creation_flags(0x08000000).spawn().unwrap();
            job.attach(&child).unwrap();
            println!("JOB_TEST_CHILD_PID={}", child.id());
            std::io::stdout().flush().unwrap();
            std::thread::sleep(Duration::from_secs(60));
            return;
        }
        let mut helper = Command::new(std::env::current_exe().unwrap()).args(["--exact", "process_guard::tests::job_terminates_when_parent_is_killed", "--nocapture"]).env(ENV_KEY, "1").creation_flags(0x08000000).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().unwrap();
        let stdout = helper.stdout.take().unwrap();
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || { for line in BufReader::new(stdout).lines().flatten() { if let Some((_,pid))=line.split_once("JOB_TEST_CHILD_PID=") { let _=tx.send(pid.trim().parse::<u32>()); break; } } });
        let pid = match rx.recv_timeout(Duration::from_secs(15)) { Ok(Ok(pid)) => pid, other => { let _=helper.kill();let _=helper.wait();panic!("helper did not start child: {other:?}") } };
        let raw = unsafe { OpenProcess(PROCESS_SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE, 0, pid) };
        if raw.is_null() { let _=helper.kill();let _=helper.wait();panic!("could not open test child") }
        let child_handle = unsafe { std::os::windows::io::OwnedHandle::from_raw_handle(raw.cast()) };
        helper.kill().unwrap();helper.wait().unwrap();
        let finished = unsafe { WaitForSingleObject(std::os::windows::io::AsRawHandle::as_raw_handle(&child_handle).cast(), 5000) };
        if finished != WAIT_OBJECT_0 { unsafe { TerminateProcess(std::os::windows::io::AsRawHandle::as_raw_handle(&child_handle).cast(), 1); } }
        assert_eq!(finished, WAIT_OBJECT_0, "worker outlived its force-terminated parent");
    }

    #[test]
    fn force_exit_releases_real_preloaded_model() {
        const WORKER_KEY: &str = "REALTIME_SPEECH_REAL_WORKER_TEST";
        const MODEL_KEY: &str = "REALTIME_SPEECH_REAL_MODEL_TEST";
        const HELPER_KEY: &str = "REALTIME_SPEECH_REAL_WORKER_HELPER";
        let (Some(worker),Some(model))=(std::env::var_os(WORKER_KEY),std::env::var_os(MODEL_KEY)) else { return };
        if std::env::var_os(HELPER_KEY).is_some() {
            let job=ProcessJob::new().unwrap();
            let mut child=Command::new(worker).args(["--preload","cpu","int8"]).env("WHISPER_MODEL",model).env("HF_HUB_OFFLINE","1").env("TRANSFORMERS_OFFLINE","1").env("PYTHONIOENCODING","utf-8").creation_flags(0x08000000).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().unwrap();
            job.attach(&child).unwrap();
            let stdout=child.stdout.take().unwrap();let mut loaded=false;
            for line in BufReader::new(stdout).lines().flatten(){
                let value:serde_json::Value=serde_json::from_str(&line).unwrap_or_default();
                if value["type"]=="error" {panic!("real model failed to load: {value}")}
                if value["type"]=="model_loaded"{loaded=true;break}
            }
            assert!(loaded,"model worker exited before loading");
            println!("REAL_WORKER_PID={}",child.id());std::io::stdout().flush().unwrap();
            std::thread::sleep(Duration::from_secs(60));return;
        }
        let mut helper=Command::new(std::env::current_exe().unwrap()).args(["--exact","process_guard::tests::force_exit_releases_real_preloaded_model","--nocapture"]).env(HELPER_KEY,"1").creation_flags(0x08000000).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().unwrap();
        let stdout=helper.stdout.take().unwrap();let(tx,rx)=std::sync::mpsc::channel();
        std::thread::spawn(move||{for line in BufReader::new(stdout).lines().flatten(){if let Some((_,pid))=line.split_once("REAL_WORKER_PID="){let _=tx.send(pid.trim().parse::<u32>());break}}});
        let pid=match rx.recv_timeout(Duration::from_secs(45)){Ok(Ok(pid))=>pid,other=>{let _=helper.kill();let _=helper.wait();panic!("real model did not load: {other:?}")}};
        let raw=unsafe{OpenProcess(PROCESS_SYNCHRONIZE|PROCESS_QUERY_LIMITED_INFORMATION|PROCESS_TERMINATE,0,pid)};
        if raw.is_null(){let _=helper.kill();let _=helper.wait();panic!("could not open real model worker")}
        let handle=unsafe{std::os::windows::io::OwnedHandle::from_raw_handle(raw.cast())};
        helper.kill().unwrap();helper.wait().unwrap();
        let finished=unsafe{WaitForSingleObject(std::os::windows::io::AsRawHandle::as_raw_handle(&handle).cast(),5000)};
        if finished!=WAIT_OBJECT_0{unsafe{TerminateProcess(std::os::windows::io::AsRawHandle::as_raw_handle(&handle).cast(),1);}}
        assert_eq!(finished,WAIT_OBJECT_0,"real model worker outlived its terminated parent");
    }
}
