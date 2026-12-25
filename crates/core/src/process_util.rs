#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Configure a `std::process::Command` so it does not spawn a visible console window on Windows.
pub fn configure_command_no_window(cmd: &mut std::process::Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

/// Configure a `tokio::process::Command` so it does not spawn a visible console window on Windows.
pub fn configure_tokio_command_no_window(cmd: &mut tokio::process::Command) {
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    {
        let _ = cmd;
    }
}

/// Terminate a process and all of its descendant child processes cleanly.
pub async fn kill_process_tree(pid: u32) {
    #[cfg(windows)]
    {
        let mut cmd = tokio::process::Command::new("taskkill");
        cmd.args(["/F", "/T", "/PID", &pid.to_string()]);
        cmd.stdout(std::process::Stdio::null());
        cmd.stderr(std::process::Stdio::null());
        configure_tokio_command_no_window(&mut cmd);
        let _ = cmd.status().await;
    }
    #[cfg(not(windows))]
    {
        let pid_str = pid.to_string();
        let mut term = tokio::process::Command::new("kill");
        term.args(["-TERM", &pid_str]);
        term.stdout(std::process::Stdio::null());
        term.stderr(std::process::Stdio::null());
        let _ = term.status().await;

        tokio::time::sleep(std::time::Duration::from_millis(200)).await;

        let mut kill = tokio::process::Command::new("kill");
        kill.args(["-KILL", &pid_str]);
        kill.stdout(std::process::Stdio::null());
        kill.stderr(std::process::Stdio::null());
        let _ = kill.status().await;
    }
}
