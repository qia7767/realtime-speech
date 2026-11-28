//! Parent pipe watches process lifetime, rather than the spawning thread's lifetime.
use std::{io, os::fd::{AsRawFd, FromRawFd, OwnedFd}, os::unix::process::CommandExt, process::{Child, Command}, sync::Mutex};

pub struct ProcessJob {
    read: OwnedFd,
    _write: OwnedFd,
    workers: Mutex<Vec<OwnedFd>>,
}
impl ProcessJob {
    pub fn new() -> io::Result<Self> {
        let mut fds = [-1; 2];
        if unsafe { libc::pipe2(fds.as_mut_ptr(), libc::O_CLOEXEC) } != 0 { return Err(io::Error::last_os_error()); }
        Ok(Self { read: unsafe { OwnedFd::from_raw_fd(fds[0]) }, _write: unsafe { OwnedFd::from_raw_fd(fds[1]) }, workers: Mutex::new(Vec::new()) })
    }
    pub fn prepare(&self, command: &mut Command) {
        let fd = self.read.as_raw_fd();
        command.env("REALTIME_SPEECH_PARENT_FD", fd.to_string());
        unsafe { command.pre_exec(move || {
            if libc::fcntl(fd, libc::F_SETFD, 0) < 0 { return Err(io::Error::last_os_error()); }
            Ok(())
        }); }
    }
    pub fn attach(&self, child: &Child) -> io::Result<()> {
        let fd = unsafe { libc::syscall(libc::SYS_pidfd_open, child.id(), 0) } as i32;
        if fd < 0 { return Err(io::Error::last_os_error()); }
        let fd = unsafe { OwnedFd::from_raw_fd(fd) };
        let mut workers = self.workers.lock().map_err(|_| io::Error::other("worker lock poisoned"))?;
        workers.retain(|worker| {
            let mut poll = libc::pollfd { fd: worker.as_raw_fd(), events: libc::POLLIN, revents: 0 };
            (unsafe { libc::poll(&mut poll, 1, 0) }) == 0
        });
        workers.push(fd);
        Ok(())
    }
    pub fn terminate_all(&self) -> io::Result<()> {
        let mut workers = self.workers.lock().map_err(|_| io::Error::other("worker lock poisoned"))?;
        for fd in workers.drain(..) {
            // pidfds prevent signaling an unrelated process after PID reuse.
            unsafe { libc::syscall(libc::SYS_pidfd_send_signal, fd.as_raw_fd(), libc::SIGKILL, std::ptr::null::<libc::siginfo_t>(), 0); }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{io::{BufRead, BufReader, Write}, process::Stdio, time::Duration};

    fn reader(job: &ProcessJob) -> Child {
        let mut command = Command::new("python3");
        command.args(["-c", "import os; os.read(int(os.environ['REALTIME_SPEECH_PARENT_FD']), 1)"]);
        job.prepare(&mut command);
        let child = command.spawn().unwrap();
        job.attach(&child).unwrap();
        child
    }

    #[test]
    fn worker_survives_spawning_thread_and_can_be_terminated() {
        let job = std::sync::Arc::new(ProcessJob::new().unwrap());
        let other = job.clone();
        let mut child = std::thread::spawn(move || reader(&other)).join().unwrap();
        std::thread::sleep(Duration::from_millis(150));
        assert!(child.try_wait().unwrap().is_none());
        job.terminate_all().unwrap();
        assert!(!child.wait().unwrap().success());
    }

    #[test]
    fn worker_exits_when_desktop_is_force_killed() {
        const KEY: &str = "REALTIME_SPEECH_LINUX_GUARD_TEST";
        if std::env::var_os(KEY).is_some() {
            let job = ProcessJob::new().unwrap();
            let child = reader(&job);
            println!("WORKER_PID={}", child.id());
            std::io::stdout().flush().unwrap();
            std::thread::sleep(Duration::from_secs(30));
            return;
        }
        let mut helper = Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "process_guard::tests::worker_exits_when_desktop_is_force_killed", "--nocapture"])
            .env(KEY, "1").stdout(Stdio::piped()).spawn().unwrap();
        let output = helper.stdout.take().unwrap();
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            for line in BufReader::new(output).lines().map_while(Result::ok) {
                if let Some((_, pid)) = line.split_once("WORKER_PID=") { let _ = tx.send(pid.trim().parse::<u32>().unwrap()); break; }
            }
        });
        let pid = rx.recv_timeout(Duration::from_secs(5)).unwrap();
        let fd = unsafe { libc::syscall(libc::SYS_pidfd_open, pid, 0) } as i32;
        assert!(fd >= 0);
        let fd = unsafe { OwnedFd::from_raw_fd(fd) };
        helper.kill().unwrap(); helper.wait().unwrap();
        let mut poll = libc::pollfd { fd: fd.as_raw_fd(), events: libc::POLLIN, revents: 0 };
        let exited = unsafe { libc::poll(&mut poll, 1, 5000) };
        if exited <= 0 { unsafe { libc::syscall(libc::SYS_pidfd_send_signal, fd.as_raw_fd(), libc::SIGKILL, std::ptr::null::<libc::siginfo_t>(), 0); } }
        assert!(exited > 0, "model worker survived force termination of desktop");
    }
}
