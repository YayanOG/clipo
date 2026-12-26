use crate::models::{BinaryInfo, BinaryInstallProgressEvent};
use crate::process_util::{configure_command_no_window, configure_tokio_command_no_window};
use anyhow::{anyhow, Context, Result};
use futures_util::StreamExt;
use std::collections::HashSet;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;
use tokio::io::AsyncWriteExt;

pub const ALL_BINARIES: [&str; 4] = ["yt-dlp", "ffmpeg", "ffprobe", "aria2c"];

const YTDLP_WIN_URL: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe";
const FFMPEG_WIN_ZIP_URL: &str =
    "https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip";
const ARIA2_RELEASE_API_URL: &str = "https://api.github.com/repos/aria2/aria2/releases/latest";
const USER_AGENT: &str = concat!("Clipo/", env!("CARGO_PKG_VERSION"));

pub struct BinaryManager {
    bin_dir: PathBuf,
    client: reqwest::Client,
}

impl BinaryManager {
    pub fn new(app_data_dir: PathBuf) -> Self {
        let client = reqwest::Client::builder()
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            bin_dir: app_data_dir.join("bin"),
            client,
        }
    }

    pub fn bin_dir(&self) -> &Path {
        &self.bin_dir
    }

    fn exe_filename(name: &str) -> String {
        #[cfg(windows)]
        {
            if name.to_ascii_lowercase().ends_with(".exe") {
                name.to_string()
            } else {
                format!("{name}.exe")
            }
        }
        #[cfg(not(windows))]
        {
            name.to_string()
        }
    }

    fn resolve_with_source(&self, name: &str) -> (Option<PathBuf>, &'static str) {
        let local_candidate = self.bin_dir.join(Self::exe_filename(name));
        if local_candidate.is_file() {
            return (Some(local_candidate), "local");
        }

        #[cfg(windows)]
        let mut cmd = std::process::Command::new("where.exe");
        #[cfg(not(windows))]
        let mut cmd = std::process::Command::new("which");

        cmd.arg(name)
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        configure_command_no_window(&mut cmd);

        if let Ok(output) = cmd.output() {
            if output.status.success() {
                let stdout = String::from_utf8_lossy(&output.stdout);
                for line in stdout.lines() {
                    let trimmed = line.trim();
                    if !trimmed.is_empty() {
                        let candidate = PathBuf::from(trimmed);
                        if candidate.is_file() {
                            return (Some(candidate), "system");
                        }
                    }
                }
            }
        }

        (None, "missing")
    }

    pub fn resolve_binary(&self, name: &str) -> Option<PathBuf> {
        self.resolve_with_source(name).0
    }

    /// Detect a supported JavaScript runtime for yt-dlp (YouTube EJS challenges).
    /// Searches in yt-dlp's recommended order: deno, node, bun, quickjs.
    pub fn detect_js_runtime(&self) -> Option<(String, PathBuf)> {
        for runtime in ["deno", "node", "bun", "quickjs"] {
            if let Some(path) = self.resolve_binary(runtime) {
                return Some((runtime.to_string(), path));
            }
        }
        None
    }

    async fn read_version(&self, name: &str, path: &Path) -> Option<String> {
        let flag = match name {
            "ffmpeg" | "ffprobe" => "-version",
            _ => "--version",
        };

        let mut cmd = tokio::process::Command::new(path);
        cmd.arg(flag)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        configure_tokio_command_no_window(&mut cmd);

        let output = tokio::time::timeout(Duration::from_secs(10), cmd.output())
            .await
            .ok()?
            .ok()?;

        let stdout = String::from_utf8_lossy(&output.stdout);
        let stderr = String::from_utf8_lossy(&output.stderr);
        let first_line = stdout
            .lines()
            .chain(stderr.lines())
            .map(str::trim)
            .find(|l| !l.is_empty())?;

        Some(parse_version_line(name, first_line))
    }

    pub async fn check_all(&self) -> Vec<BinaryInfo> {
        let mut results = Vec::with_capacity(ALL_BINARIES.len());
        for name in ALL_BINARIES {
            let (path, source) = self.resolve_with_source(name);
            let (installed, version, path_str) = if let Some(ref p) = path {
                let ver = self.read_version(name, p).await;
                (true, ver, Some(p.to_string_lossy().to_string()))
            } else {
                (false, None, None)
            };

            results.push(BinaryInfo {
                name: name.to_string(),
                installed,
                version,
                path: path_str,
                source: source.to_string(),
            });
        }
        results
    }

    pub async fn install_or_update<F>(
        &self,
        targets: Option<Vec<String>>,
        on_progress: F,
    ) -> Result<Vec<BinaryInfo>>
    where
        F: Fn(BinaryInstallProgressEvent) + Send + Sync + 'static,
    {
        tokio::fs::create_dir_all(&self.bin_dir)
            .await
            .with_context(|| format!("Failed to create bin directory: {}", self.bin_dir.display()))?;

        let requested: HashSet<String> = match targets {
            Some(list) if !list.is_empty() => list
                .into_iter()
                .map(|s| s.trim().to_ascii_lowercase())
                .filter(|s| ALL_BINARIES.contains(&s.as_str()))
                .collect(),
            _ => ALL_BINARIES.iter().map(|s| (*s).to_string()).collect(),
        };

        let mut errors: Vec<String> = Vec::new();

        if requested.contains("yt-dlp") {
            if let Err(err) = self.install_ytdlp(&on_progress).await {
                let msg = format!("yt-dlp: {err}");
                on_progress(BinaryInstallProgressEvent {
                    binary: "yt-dlp".to_string(),
                    stage: "failed".to_string(),
                    percent: 0.0,
                    message: err.to_string(),
                });
                errors.push(msg);
            }
        }

        let want_ffmpeg = requested.contains("ffmpeg");
        let want_ffprobe = requested.contains("ffprobe");
        if want_ffmpeg || want_ffprobe {
            let primary = if want_ffmpeg { "ffmpeg" } else { "ffprobe" };
            if let Err(err) = self
                .install_ffmpeg_bundle(want_ffmpeg, want_ffprobe, primary, &on_progress)
                .await
            {
                let msg = format!("ffmpeg: {err}");
                if want_ffmpeg {
                    on_progress(BinaryInstallProgressEvent {
                        binary: "ffmpeg".to_string(),
                        stage: "failed".to_string(),
                        percent: 0.0,
                        message: err.to_string(),
                    });
                }
                if want_ffprobe {
                    on_progress(BinaryInstallProgressEvent {
                        binary: "ffprobe".to_string(),
                        stage: "failed".to_string(),
                        percent: 0.0,
                        message: err.to_string(),
                    });
                }
                errors.push(msg);
            }
        }

        if requested.contains("aria2c") {
            if let Err(err) = self.install_aria2c(&on_progress).await {
                let msg = format!("aria2c: {err}");
                on_progress(BinaryInstallProgressEvent {
                    binary: "aria2c".to_string(),
                    stage: "failed".to_string(),
                    percent: 0.0,
                    message: err.to_string(),
                });
                errors.push(msg);
            }
        }

        if let Ok(mut entries) = tokio::fs::read_dir(&self.bin_dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let path = entry.path();
                if path.is_file()
                    && path
                        .extension()
                        .and_then(|e| e.to_str())
                        .is_some_and(|ext| ext.eq_ignore_ascii_case("tmp"))
                {
                    let _ = tokio::fs::remove_file(&path).await;
                }
            }
        }

        if !errors.is_empty() {
            return Err(anyhow!(
                "Failed to install/update binaries: {}",
                errors.join("; ")
            ));
        }

        Ok(self.check_all().await)
    }

    async fn install_ytdlp<F>(&self, on_progress: &F) -> Result<()>
    where
        F: Fn(BinaryInstallProgressEvent) + Send + Sync + 'static,
    {
        on_progress(BinaryInstallProgressEvent {
            binary: "yt-dlp".to_string(),
            stage: "checking".to_string(),
            percent: 0.0,
            message: "Checking latest yt-dlp release...".to_string(),
        });

        let dest = self.bin_dir.join(Self::exe_filename("yt-dlp"));
        let tmp = self.bin_dir.join("yt-dlp.exe.tmp");

        self.download_to_file(YTDLP_WIN_URL, &tmp, "yt-dlp", 0.0, 95.0, on_progress)
            .await?;

        atomic_replace(&tmp, &dest).await?;

        on_progress(BinaryInstallProgressEvent {
            binary: "yt-dlp".to_string(),
            stage: "completed".to_string(),
            percent: 100.0,
            message: "yt-dlp installed successfully".to_string(),
        });
        Ok(())
    }

    async fn install_ffmpeg_bundle<F>(
        &self,
        want_ffmpeg: bool,
        want_ffprobe: bool,
        primary: &str,
        on_progress: &F,
    ) -> Result<()>
    where
        F: Fn(BinaryInstallProgressEvent) + Send + Sync + 'static,
    {
        on_progress(BinaryInstallProgressEvent {
            binary: primary.to_string(),
            stage: "checking".to_string(),
            percent: 0.0,
            message: "Fetching FFmpeg Windows x64 bundle...".to_string(),
        });

        let tmp_zip = self.bin_dir.join("ffmpeg-bundle.zip.tmp");
        let download_res = self
            .download_to_file(FFMPEG_WIN_ZIP_URL, &tmp_zip, primary, 0.0, 80.0, on_progress)
            .await;
        if let Err(e) = download_res {
            let _ = tokio::fs::remove_file(&tmp_zip).await;
            return Err(e);
        }

        if want_ffmpeg {
            on_progress(BinaryInstallProgressEvent {
                binary: "ffmpeg".to_string(),
                stage: "extracting".to_string(),
                percent: 85.0,
                message: "Extracting ffmpeg.exe...".to_string(),
            });
        }
        if want_ffprobe {
            on_progress(BinaryInstallProgressEvent {
                binary: "ffprobe".to_string(),
                stage: "extracting".to_string(),
                percent: 85.0,
                message: "Extracting ffprobe.exe...".to_string(),
            });
        }

        let bin_dir = self.bin_dir.clone();
        let zip_path = tmp_zip.clone();
        let extract_res = tokio::task::spawn_blocking(move || -> Result<()> {
            let targets = vec![("ffmpeg.exe", true), ("ffprobe.exe", true)];
            extract_exes_from_zip(&zip_path, &bin_dir, &targets)
        })
        .await
        .map_err(|e| anyhow!("Extraction task panicked: {e}"))?;

        let _ = tokio::fs::remove_file(&tmp_zip).await;
        extract_res?;

        if want_ffmpeg {
            on_progress(BinaryInstallProgressEvent {
                binary: "ffmpeg".to_string(),
                stage: "completed".to_string(),
                percent: 100.0,
                message: "ffmpeg installed successfully".to_string(),
            });
        }
        if want_ffprobe {
            on_progress(BinaryInstallProgressEvent {
                binary: "ffprobe".to_string(),
                stage: "completed".to_string(),
                percent: 100.0,
                message: "ffprobe installed successfully".to_string(),
            });
        }
        Ok(())
    }

    async fn install_aria2c<F>(&self, on_progress: &F) -> Result<()>
    where
        F: Fn(BinaryInstallProgressEvent) + Send + Sync + 'static,
    {
        on_progress(BinaryInstallProgressEvent {
            binary: "aria2c".to_string(),
            stage: "checking".to_string(),
            percent: 0.0,
            message: "Querying latest aria2 release...".to_string(),
        });

        let release: serde_json::Value = self
            .client
            .get(ARIA2_RELEASE_API_URL)
            .header("User-Agent", USER_AGENT)
            .send()
            .await
            .context("Failed to query aria2 GitHub release")?
            .error_for_status()
            .context("aria2 GitHub release API returned error")?
            .json()
            .await
            .context("Failed to parse aria2 release JSON")?;

        let assets = release
            .get("assets")
            .and_then(|v| v.as_array())
            .ok_or_else(|| anyhow!("No assets found in aria2 release"))?;

        let download_url = assets
            .iter()
            .find_map(|asset| {
                let name = asset.get("name")?.as_str()?;
                let lower = name.to_ascii_lowercase();
                if lower.contains("win-64bit") && lower.ends_with(".zip") {
                    asset
                        .get("browser_download_url")
                        .and_then(|u| u.as_str())
                        .map(|s| s.to_string())
                } else {
                    None
                }
            })
            .ok_or_else(|| anyhow!("No win-64bit zip asset found in latest aria2 release"))?;

        let tmp_zip = self.bin_dir.join("aria2-bundle.zip.tmp");
        let download_res = self
            .download_to_file(&download_url, &tmp_zip, "aria2c", 5.0, 80.0, on_progress)
            .await;
        if let Err(e) = download_res {
            let _ = tokio::fs::remove_file(&tmp_zip).await;
            return Err(e);
        }

        on_progress(BinaryInstallProgressEvent {
            binary: "aria2c".to_string(),
            stage: "extracting".to_string(),
            percent: 85.0,
            message: "Extracting aria2c.exe...".to_string(),
        });

        let bin_dir = self.bin_dir.clone();
        let zip_path = tmp_zip.clone();
        let extract_res = tokio::task::spawn_blocking(move || -> Result<()> {
            extract_exes_from_zip(&zip_path, &bin_dir, &[("aria2c.exe", false)])
        })
        .await
        .map_err(|e| anyhow!("Extraction task panicked: {e}"))?;

        let _ = tokio::fs::remove_file(&tmp_zip).await;
        extract_res?;

        on_progress(BinaryInstallProgressEvent {
            binary: "aria2c".to_string(),
            stage: "completed".to_string(),
            percent: 100.0,
            message: "aria2c installed successfully".to_string(),
        });
        Ok(())
    }

    async fn download_to_file<F>(
        &self,
        url: &str,
        dest_tmp: &Path,
        binary: &str,
        start_pct: f64,
        end_pct: f64,
        on_progress: &F,
    ) -> Result<()>
    where
        F: Fn(BinaryInstallProgressEvent) + Send + Sync + 'static,
    {
        let resp = self
            .client
            .get(url)
            .header("User-Agent", USER_AGENT)
            .send()
            .await
            .with_context(|| format!("Failed to request {url}"))?
            .error_for_status()
            .with_context(|| format!("HTTP error downloading {url}"))?;

        let total = resp.content_length();
        let mut file = tokio::fs::File::create(dest_tmp)
            .await
            .with_context(|| format!("Failed to create temp file {}", dest_tmp.display()))?;

        let mut stream = resp.bytes_stream();
        let mut downloaded: u64 = 0;
        let mut last_reported_pct: f64 = -1.0;
        let mut last_reported_bytes: u64 = 0;

        while let Some(chunk) = stream.next().await {
            let chunk = chunk.with_context(|| format!("Download stream error for {binary}"))?;
            file.write_all(&chunk)
                .await
                .with_context(|| format!("Failed writing chunk for {binary}"))?;
            downloaded += chunk.len() as u64;

            if let Some(total_bytes) = total.filter(|&t| t > 0) {
                let ratio = (downloaded as f64 / total_bytes as f64).clamp(0.0, 1.0);
                let pct = start_pct + ratio * (end_pct - start_pct);
                if (pct - last_reported_pct) >= 1.0 || downloaded == total_bytes {
                    last_reported_pct = pct;
                    on_progress(BinaryInstallProgressEvent {
                        binary: binary.to_string(),
                        stage: "downloading".to_string(),
                        percent: (pct * 10.0).round() / 10.0,
                        message: format!(
                            "Downloading {binary}: {:.1} MB / {:.1} MB",
                            downloaded as f64 / 1_048_576.0,
                            total_bytes as f64 / 1_048_576.0
                        ),
                    });
                }
            } else if downloaded.saturating_sub(last_reported_bytes) >= 524_288 {
                last_reported_bytes = downloaded;
                on_progress(BinaryInstallProgressEvent {
                    binary: binary.to_string(),
                    stage: "downloading".to_string(),
                    percent: start_pct,
                    message: format!(
                        "Downloading {binary}: {:.1} MB",
                        downloaded as f64 / 1_048_576.0
                    ),
                });
            }
        }

        file.flush().await?;
        file.sync_all().await?;
        drop(file);
        Ok(())
    }
}

fn parse_version_line(name: &str, line: &str) -> String {
    let trimmed = line.trim();
    match name {
        "ffmpeg" | "ffprobe" => {
            let lower = trimmed.to_ascii_lowercase();
            let prefix = format!("{name} version ");
            if let Some(idx) = lower.find(&prefix) {
                let rest = &trimmed[idx + prefix.len()..];
                rest.split_whitespace()
                    .next()
                    .unwrap_or(rest)
                    .to_string()
            } else {
                trimmed.to_string()
            }
        }
        "aria2c" => {
            let lower = trimmed.to_ascii_lowercase();
            let prefix = "aria2 version ";
            if let Some(idx) = lower.find(prefix) {
                let rest = &trimmed[idx + prefix.len()..];
                rest.split_whitespace()
                    .next()
                    .unwrap_or(rest)
                    .to_string()
            } else {
                trimmed.to_string()
            }
        }
        _ => trimmed.to_string(),
    }
}

async fn atomic_replace(tmp: &Path, dest: &Path) -> Result<()> {
    let bak = dest.with_extension("bak");
    if bak.exists() {
        let _ = tokio::fs::remove_file(&bak).await;
    }

    let had_dest = dest.exists();
    if had_dest {
        tokio::fs::rename(dest, &bak)
            .await
            .with_context(|| format!("Failed to move existing binary to backup: {}", dest.display()))?;
    }

    if let Err(err) = tokio::fs::rename(tmp, dest).await {
        if had_dest {
            let _ = tokio::fs::rename(&bak, dest).await;
        }
        return Err(err).with_context(|| format!("Failed to finalize binary: {}", dest.display()));
    }

    if had_dest {
        let _ = tokio::fs::remove_file(&bak).await;
    }

    Ok(())
}

fn atomic_replace_sync(tmp: &Path, dest: &Path) -> Result<()> {
    let bak = dest.with_extension("bak");
    if bak.exists() {
        let _ = std::fs::remove_file(&bak);
    }

    let had_dest = dest.exists();
    if had_dest {
        std::fs::rename(dest, &bak)
            .with_context(|| format!("Failed to move existing binary to backup: {}", dest.display()))?;
    }

    if let Err(err) = std::fs::rename(tmp, dest) {
        if had_dest {
            let _ = std::fs::rename(&bak, dest);
        }
        return Err(err).with_context(|| format!("Failed to finalize binary: {}", dest.display()));
    }

    if had_dest {
        let _ = std::fs::remove_file(&bak);
    }

    Ok(())
}

/// Extract specified executable filenames from a zip archive into `bin_dir`.
/// Each tuple is `(exe_name, require_bin_parent)`.
fn extract_exes_from_zip(
    zip_path: &Path,
    bin_dir: &Path,
    targets: &[(&str, bool)],
) -> Result<()> {
    let file = std::fs::File::open(zip_path)
        .with_context(|| format!("Failed to open archive {}", zip_path.display()))?;
    let mut archive = zip::ZipArchive::new(file)
        .with_context(|| format!("Failed to read zip archive {}", zip_path.display()))?;

    let mut extracted = HashSet::new();

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        if entry.is_dir() {
            continue;
        }
        let normalized = entry.name().replace('\\', "/").to_ascii_lowercase();
        for &(exe_name, require_bin_parent) in targets {
            let exe_lower = exe_name.to_ascii_lowercase();
            let matched = if require_bin_parent {
                normalized.ends_with(&format!("/bin/{exe_lower}"))
                    || normalized == format!("bin/{exe_lower}")
            } else {
                normalized.ends_with(&format!("/{exe_lower}")) || normalized == exe_lower
            };

            if matched && !extracted.contains(&exe_lower) {
                let tmp_out = bin_dir.join(format!("{exe_name}.tmp"));
                let dest_out = bin_dir.join(exe_name);
                let mut out_file = std::fs::File::create(&tmp_out)?;
                io::copy(&mut entry, &mut out_file)?;
                out_file.sync_all()?;
                drop(out_file);
                atomic_replace_sync(&tmp_out, &dest_out)?;
                extracted.insert(exe_lower);
                break;
            }
        }
    }

    for &(exe_name, _) in targets {
        if !extracted.contains(&exe_name.to_ascii_lowercase()) {
            return Err(anyhow!(
                "Expected executable '{exe_name}' was not found inside archive {}",
                zip_path.display()
            ));
        }
    }

    Ok(())
}
