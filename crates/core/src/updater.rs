use crate::models::{UpdateAssetKind, UpdateDownloadProgressEvent, UpdateInfo};
use anyhow::{anyhow, Context, Result};
use chrono::Utc;
use futures_util::StreamExt;
use regex::Regex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::cmp::Ordering;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tokio::io::AsyncWriteExt;

pub const GITHUB_LATEST_RELEASE_URL: &str =
    "https://api.github.com/repos/YayanOG/clipo/releases/latest";
pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
const USER_AGENT: &str = concat!("Clipo/", env!("CARGO_PKG_VERSION"));
const ALLOWED_ASSET_HOSTS: [&str; 3] = [
    "https://github.com/",
    "https://objects.githubusercontent.com/",
    "https://release-assets.githubusercontent.com/",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitHubReleaseAsset {
    pub name: String,
    pub browser_download_url: String,
    #[serde(default)]
    pub size: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitHubRelease {
    pub tag_name: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub body: Option<String>,
    pub html_url: String,
    #[serde(default)]
    pub published_at: Option<String>,
    #[serde(default)]
    pub assets: Vec<GitHubReleaseAsset>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SemVer {
    pub major: u64,
    pub minor: u64,
    pub patch: u64,
    pub pre: Vec<PreId>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PreId {
    Num(u64),
    Alpha(String),
}

impl Ord for PreId {
    fn cmp(&self, other: &Self) -> Ordering {
        match (self, other) {
            (PreId::Num(a), PreId::Num(b)) => a.cmp(b),
            (PreId::Num(_), PreId::Alpha(_)) => Ordering::Less,
            (PreId::Alpha(_), PreId::Num(_)) => Ordering::Greater,
            (PreId::Alpha(a), PreId::Alpha(b)) => a.cmp(b),
        }
    }
}

impl PartialOrd for PreId {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for SemVer {
    fn cmp(&self, other: &Self) -> Ordering {
        self.major
            .cmp(&other.major)
            .then_with(|| self.minor.cmp(&other.minor))
            .then_with(|| self.patch.cmp(&other.patch))
            .then_with(|| match (self.pre.is_empty(), other.pre.is_empty()) {
                (true, true) => Ordering::Equal,
                (true, false) => Ordering::Greater,
                (false, true) => Ordering::Less,
                (false, false) => {
                    for (a, b) in self.pre.iter().zip(other.pre.iter()) {
                        let ord = a.cmp(b);
                        if ord != Ordering::Equal {
                            return ord;
                        }
                    }
                    self.pre.len().cmp(&other.pre.len())
                }
            })
    }
}

impl PartialOrd for SemVer {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

pub fn parse_semver(raw: &str) -> Result<SemVer> {
    let trimmed = raw.trim();
    let without_v = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let without_build = without_v.split('+').next().unwrap_or(without_v).trim();
    if without_build.is_empty() {
        return Err(anyhow!("Empty version string"));
    }

    let (core, pre_raw) = match without_build.split_once('-') {
        Some((c, p)) => (c, Some(p)),
        None => (without_build, None),
    };

    let parts: Vec<&str> = core.split('.').collect();
    if parts.len() < 2 || parts.len() > 3 {
        return Err(anyhow!("Invalid semantic version: '{raw}'"));
    }

    let major = parts[0]
        .parse::<u64>()
        .with_context(|| format!("Invalid major version in '{raw}'"))?;
    let minor = parts[1]
        .parse::<u64>()
        .with_context(|| format!("Invalid minor version in '{raw}'"))?;
    let patch = if parts.len() == 3 {
        parts[2]
            .parse::<u64>()
            .with_context(|| format!("Invalid patch version in '{raw}'"))?
    } else {
        0
    };

    let pre = if let Some(pre_str) = pre_raw {
        if pre_str.is_empty() {
            return Err(anyhow!("Empty prerelease identifier in '{raw}'"));
        }
        pre_str
            .split('.')
            .map(|id| {
                if id.is_empty() {
                    return Err(anyhow!("Empty prerelease segment in '{raw}'"));
                }
                if let Ok(n) = id.parse::<u64>() {
                    Ok(PreId::Num(n))
                } else {
                    Ok(PreId::Alpha(id.to_ascii_lowercase()))
                }
            })
            .collect::<Result<Vec<_>>>()?
    } else {
        Vec::new()
    };

    Ok(SemVer {
        major,
        minor,
        patch,
        pre,
    })
}

pub fn compare_versions(current: &str, latest: &str) -> Result<Ordering> {
    Ok(parse_semver(latest)?.cmp(&parse_semver(current)?))
}

/// Detect whether the running executable is a genuine portable extraction.
/// Returns `false` for NSIS/MSI installs (sibling `uninstall.exe`, Program Files,
/// or `%LOCALAPPDATA%\Clipo`) and for dev/target builds.
pub fn detect_is_portable() -> bool {
    #[cfg(windows)]
    {
        let Ok(exe) = std::env::current_exe() else {
            return false;
        };
        let Some(dir) = exe.parent() else {
            return false;
        };
        if dir.join("uninstall.exe").is_file() {
            return false;
        }
        let lower = exe.to_string_lossy().to_ascii_lowercase();
        if lower.contains("\\program files\\")
            || lower.contains("\\program files (x86)\\")
            || lower.contains("\\target\\")
        {
            return false;
        }
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            let install_prefix = format!("{}\\clipo\\", local_app_data.to_ascii_lowercase());
            if lower.starts_with(&install_prefix) {
                return false;
            }
        }
        true
    }
    #[cfg(not(windows))]
    {
        false
    }
}

pub fn select_windows_asset(
    assets: &[GitHubReleaseAsset],
    prefer_portable_link: bool,
) -> (Option<GitHubReleaseAsset>, UpdateAssetKind) {
    if prefer_portable_link {
        return (None, UpdateAssetKind::ReleasePage);
    }

    let valid: Vec<&GitHubReleaseAsset> = assets
        .iter()
        .filter(|a| !a.browser_download_url.trim().is_empty())
        .collect();

    if let Some(asset) = valid
        .iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with("x64-setup.exe"))
    {
        return (Some((*asset).clone()), UpdateAssetKind::Nsis);
    }

    if let Some(asset) = valid.iter().find(|a| {
        let lower = a.name.to_ascii_lowercase();
        lower.contains("setup") && lower.ends_with(".exe")
    }) {
        return (Some((*asset).clone()), UpdateAssetKind::Nsis);
    }

    if let Some(asset) = valid.iter().find(|a| {
        let lower = a.name.to_ascii_lowercase();
        lower.contains("x64") && lower.ends_with(".msi")
    }) {
        return (Some((*asset).clone()), UpdateAssetKind::Msi);
    }

    if let Some(asset) = valid
        .iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with(".msi"))
    {
        return (Some((*asset).clone()), UpdateAssetKind::Msi);
    }

    (None, UpdateAssetKind::ReleasePage)
}

fn sha256_regex() -> Option<&'static Regex> {
    static RE: OnceLock<Option<Regex>> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?i)\b([0-9a-f]{64})\b").ok())
        .as_ref()
}

pub fn extract_sha256_for_asset(body: &str, asset_name: &str) -> Option<String> {
    let target = asset_name.trim().to_ascii_lowercase();
    if target.is_empty() {
        return None;
    }
    let re = sha256_regex()?;

    for line in body.lines() {
        if line.to_ascii_lowercase().contains(&target) {
            if let Some(caps) = re.captures(line) {
                return Some(caps[1].to_ascii_lowercase());
            }
        }
    }
    None
}

pub fn compute_file_sha256(path: &Path) -> Result<String> {
    let mut file = std::fs::File::open(path)
        .with_context(|| format!("Failed to open file for SHA-256: {}", path.display()))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let digest = hasher.finalize();
    Ok(format!("{digest:x}"))
}

pub fn verify_file_sha256(path: &Path, expected: &str) -> Result<bool> {
    let actual = compute_file_sha256(path)?;
    Ok(actual.eq_ignore_ascii_case(expected.trim()))
}

pub fn parse_release_response(
    release: GitHubRelease,
    current_version: &str,
    is_portable: bool,
) -> Result<UpdateInfo> {
    let latest_parsed = parse_semver(&release.tag_name)?;
    let latest_version = if latest_parsed.pre.is_empty() {
        format!(
            "{}.{}.{}",
            latest_parsed.major, latest_parsed.minor, latest_parsed.patch
        )
    } else {
        release
            .tag_name
            .trim()
            .trim_start_matches(['v', 'V'])
            .to_string()
    };

    let update_available = compare_versions(current_version, &release.tag_name)? == Ordering::Greater;
    let release_notes = release.body.unwrap_or_default();
    let release_name = release
        .name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("Clipo {}", release.tag_name));

    let (asset, asset_kind) = select_windows_asset(&release.assets, is_portable);
    let expected_sha256 = asset
        .as_ref()
        .and_then(|a| extract_sha256_for_asset(&release_notes, &a.name));

    Ok(UpdateInfo {
        current_version: current_version.trim_start_matches(['v', 'V']).to_string(),
        latest_version,
        tag_name: release.tag_name,
        release_name,
        release_notes,
        release_url: release.html_url,
        published_at: release.published_at,
        update_available,
        is_portable,
        asset_name: asset.as_ref().map(|a| a.name.clone()),
        asset_url: asset.as_ref().map(|a| a.browser_download_url.clone()),
        asset_size: asset.and_then(|a| a.size),
        asset_kind,
        expected_sha256,
        checked_at: Utc::now().to_rfc3339(),
    })
}

fn validate_asset_url(url: &str) -> Result<()> {
    let trimmed = url.trim();
    if ALLOWED_ASSET_HOSTS
        .iter()
        .any(|prefix| trimmed.starts_with(prefix))
    {
        Ok(())
    } else {
        Err(anyhow!(
            "Refusing to download update from untrusted host: {trimmed}"
        ))
    }
}

fn sanitize_asset_filename(name: &str) -> Result<String> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
    {
        return Err(anyhow!("Invalid update installer filename: '{name}'"));
    }
    let lower = trimmed.to_ascii_lowercase();
    if !lower.ends_with(".exe") && !lower.ends_with(".msi") {
        return Err(anyhow!("Unsupported update installer format: '{name}'"));
    }
    Ok(trimmed.to_string())
}

pub struct AppUpdater {
    api_client: reqwest::Client,
    download_client: reqwest::Client,
}

impl Default for AppUpdater {
    fn default() -> Self {
        Self::new()
    }
}

impl AppUpdater {
    pub fn new() -> Self {
        let api_client = reqwest::Client::builder()
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        let download_client = reqwest::Client::builder()
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_secs(30))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            api_client,
            download_client,
        }
    }

    pub async fn check_for_updates(&self) -> Result<UpdateInfo> {
        let resp = self
            .api_client
            .get(GITHUB_LATEST_RELEASE_URL)
            .header(reqwest::header::ACCEPT, "application/vnd.github+json")
            .header(reqwest::header::USER_AGENT, USER_AGENT)
            .send()
            .await
            .context("Failed to reach GitHub Releases API")?;

        let status = resp.status();
        if !status.is_success() {
            if status.as_u16() == 403 || status.as_u16() == 429 {
                return Err(anyhow!(
                    "GitHub API rate limit reached (HTTP {status}). Please try again later."
                ));
            }
            return Err(anyhow!("GitHub Releases API returned HTTP {status}"));
        }

        let release: GitHubRelease = resp
            .json()
            .await
            .context("Failed to parse GitHub Releases API JSON")?;

        let sha256sums_url = release
            .assets
            .iter()
            .find(|a| {
                a.name.eq_ignore_ascii_case("SHA256SUMS.txt")
                    && a.size.unwrap_or(0) <= 65536
                    && validate_asset_url(&a.browser_download_url).is_ok()
            })
            .map(|a| a.browser_download_url.clone());

        let mut info = parse_release_response(release, CURRENT_VERSION, detect_is_portable())?;
        if info.expected_sha256.is_none() {
            if let (Some(asset_name), Some(sums_url)) = (info.asset_name.as_deref(), sha256sums_url)
            {
                if let Ok(sums_resp) = self
                    .api_client
                    .get(&sums_url)
                    .header(reqwest::header::USER_AGENT, USER_AGENT)
                    .send()
                    .await
                {
                    if sums_resp.status().is_success()
                        && sums_resp.content_length().unwrap_or(0) <= 65536
                    {
                        if let Ok(text) = sums_resp.text().await {
                            info.expected_sha256 = extract_sha256_for_asset(&text, asset_name);
                        }
                    }
                }
            }
        }

        Ok(info)
    }

    pub async fn download_update<F>(
        &self,
        info: &UpdateInfo,
        on_progress: F,
    ) -> Result<(PathBuf, String, bool)>
    where
        F: Fn(UpdateDownloadProgressEvent) + Send + Sync + 'static,
    {
        let raw_url = info
            .asset_url
            .as_deref()
            .ok_or_else(|| anyhow!("No downloadable installer asset is available for this release."))?;
        let raw_name = info
            .asset_name
            .as_deref()
            .ok_or_else(|| anyhow!("Missing update installer filename."))?;

        validate_asset_url(raw_url)?;
        let filename = sanitize_asset_filename(raw_name)?;

        let updates_dir = std::env::temp_dir().join("Clipo-Updates");
        tokio::fs::create_dir_all(&updates_dir)
            .await
            .with_context(|| {
                format!(
                    "Failed to create updates directory: {}",
                    updates_dir.display()
                )
            })?;

        let part_path = updates_dir.join(format!("{filename}.part"));
        let final_path = updates_dir.join(&filename);

        on_progress(UpdateDownloadProgressEvent {
            stage: "downloading".to_string(),
            downloaded_bytes: 0,
            total_bytes: info.asset_size,
            percent: 0.0,
            message: format!("Downloading {filename}..."),
        });

        let resp = self
            .download_client
            .get(raw_url)
            .header(reqwest::header::USER_AGENT, USER_AGENT)
            .send()
            .await
            .context("Failed to start update download")?;

        if !resp.status().is_success() {
            return Err(anyhow!(
                "Update download failed with HTTP {}",
                resp.status()
            ));
        }

        let total_bytes = resp.content_length().or(info.asset_size);
        let mut file = tokio::fs::File::create(&part_path)
            .await
            .with_context(|| format!("Failed to create temp file: {}", part_path.display()))?;

        let mut downloaded: u64 = 0;
        let mut stream = resp.bytes_stream();
        let mut last_emit = Instant::now();

        while let Some(chunk) = stream.next().await {
            let bytes = chunk.context("Error while downloading update chunk")?;
            file.write_all(&bytes)
                .await
                .context("Error writing update file")?;
            downloaded += bytes.len() as u64;

            if last_emit.elapsed() >= Duration::from_millis(100) {
                let percent = total_bytes
                    .filter(|t| *t > 0)
                    .map(|t| ((downloaded as f64 / t as f64) * 100.0).min(100.0))
                    .unwrap_or(0.0);
                on_progress(UpdateDownloadProgressEvent {
                    stage: "downloading".to_string(),
                    downloaded_bytes: downloaded,
                    total_bytes,
                    percent,
                    message: format!("Downloading {filename}..."),
                });
                last_emit = Instant::now();
            }
        }

        file.flush().await.context("Failed to flush update file")?;
        drop(file);

        if final_path.exists() {
            let _ = tokio::fs::remove_file(&final_path).await;
        }
        tokio::fs::rename(&part_path, &final_path)
            .await
            .with_context(|| format!("Failed to finalize update file: {}", final_path.display()))?;

        on_progress(UpdateDownloadProgressEvent {
            stage: "verifying".to_string(),
            downloaded_bytes: downloaded,
            total_bytes: total_bytes.or(Some(downloaded)),
            percent: 100.0,
            message: "Verifying SHA-256 checksum...".to_string(),
        });

        let verify_path = final_path.clone();
        let actual_sha256 = tokio::task::spawn_blocking(move || compute_file_sha256(&verify_path))
            .await
            .context("Checksum task failed")??;

        let mut verified = false;
        if let Some(expected) = info
            .expected_sha256
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            if !actual_sha256.eq_ignore_ascii_case(expected) {
                let _ = tokio::fs::remove_file(&final_path).await;
                let msg = format!(
                    "SHA-256 mismatch: expected {expected}, got {actual_sha256}"
                );
                on_progress(UpdateDownloadProgressEvent {
                    stage: "failed".to_string(),
                    downloaded_bytes: downloaded,
                    total_bytes: total_bytes.or(Some(downloaded)),
                    percent: 0.0,
                    message: msg.clone(),
                });
                return Err(anyhow!(msg));
            }
            verified = true;
        }

        Ok((final_path, actual_sha256, verified))
    }

    /// Launch the downloaded Windows installer visibly so the user sees its wizard.
    pub fn launch_installer(path: &Path) -> Result<()> {
        if !path.is_file() {
            return Err(anyhow!("Installer file not found: {}", path.display()));
        }

        #[cfg(windows)]
        {
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_ascii_lowercase())
                .unwrap_or_default();

            if ext == "msi" {
                std::process::Command::new("msiexec.exe")
                    .args(["/i", &path.to_string_lossy()])
                    .spawn()
                    .with_context(|| format!("Failed to launch MSI installer: {}", path.display()))?;
            } else {
                std::process::Command::new(path)
                    .spawn()
                    .with_context(|| format!("Failed to launch installer: {}", path.display()))?;
            }
            Ok(())
        }
        #[cfg(not(windows))]
        {
            Err(anyhow!(
                "Launching Windows installers is only supported on Windows: {}",
                path.display()
            ))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_cases() {
        assert_eq!(compare_versions("0.1.3", "v0.1.3").unwrap(), Ordering::Equal);
        assert_eq!(compare_versions("0.1.3", "0.1.4").unwrap(), Ordering::Greater);
        assert_eq!(compare_versions("0.1.3", "v0.2.0").unwrap(), Ordering::Greater);
        assert_eq!(compare_versions("0.1.3", "1.0.0").unwrap(), Ordering::Greater);
        assert_eq!(compare_versions("0.1.3", "v0.1.2").unwrap(), Ordering::Less);
        assert_eq!(
            compare_versions("0.1.4-beta.1", "0.1.4").unwrap(),
            Ordering::Greater
        );
        assert_eq!(
            compare_versions("0.1.4-beta.2", "0.1.4-beta.10").unwrap(),
            Ordering::Greater
        );
        assert!(parse_semver("not-a-version").is_err());
        assert!(parse_semver("").is_err());
    }

    #[test]
    fn selects_nsis_then_msi_then_release_page_and_portable_fallback() {
        let all_assets = vec![
            GitHubReleaseAsset {
                name: "Clipo_0.1.4_x64-portable.zip".to_string(),
                browser_download_url: "https://github.com/YayanOG/clipo/releases/download/v0.1.4/Clipo_0.1.4_x64-portable.zip".to_string(),
                size: Some(100),
            },
            GitHubReleaseAsset {
                name: "Clipo_0.1.4_x64_en-US.msi".to_string(),
                browser_download_url: "https://github.com/YayanOG/clipo/releases/download/v0.1.4/Clipo_0.1.4_x64_en-US.msi".to_string(),
                size: Some(200),
            },
            GitHubReleaseAsset {
                name: "Clipo_0.1.4_x64-setup.exe".to_string(),
                browser_download_url: "https://github.com/YayanOG/clipo/releases/download/v0.1.4/Clipo_0.1.4_x64-setup.exe".to_string(),
                size: Some(150),
            },
        ];

        let (chosen, kind) = select_windows_asset(&all_assets, false);
        assert_eq!(kind, UpdateAssetKind::Nsis);
        assert_eq!(chosen.unwrap().name, "Clipo_0.1.4_x64-setup.exe");

        let only_msi = vec![all_assets[0].clone(), all_assets[1].clone()];
        let (chosen_msi, kind_msi) = select_windows_asset(&only_msi, false);
        assert_eq!(kind_msi, UpdateAssetKind::Msi);
        assert_eq!(chosen_msi.unwrap().name, "Clipo_0.1.4_x64_en-US.msi");

        let only_portable = vec![all_assets[0].clone()];
        let (chosen_none, kind_page) = select_windows_asset(&only_portable, false);
        assert_eq!(kind_page, UpdateAssetKind::ReleasePage);
        assert!(chosen_none.is_none());

        let (portable_chosen, portable_kind) = select_windows_asset(&all_assets, true);
        assert_eq!(portable_kind, UpdateAssetKind::ReleasePage);
        assert!(portable_chosen.is_none());
    }

    #[test]
    fn extracts_sha256_from_markdown_table_and_sha256sum() {
        let md = r#"
| File | SHA-256 |
| :--- | :--- |
| `Clipo_0.1.3_x64-setup.exe` | `97D320849C1517B0F642733E7F4356E299860DFF402C0978996B79EAE17AE419` |
| `Clipo_0.1.3_x64_en-US.msi` | `9C5AB2929D6B6B12EBA03ADD930B3136DE51A09D29FC4D2EB4175EA6D3279CC` |
"#;
        assert_eq!(
            extract_sha256_for_asset(md, "Clipo_0.1.3_x64-setup.exe").as_deref(),
            Some("97d320849c1517b0f642733e7f4356e299860dff402c0978996b79eae17ae419")
        );
        assert!(extract_sha256_for_asset(md, "Clipo_0.1.3_x64_en-US.msi").is_none()); // 63 hex chars
        assert!(extract_sha256_for_asset(md, "missing.exe").is_none());

        let sum_fmt = "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789  Clipo_0.1.4_x64-setup.exe";
        assert_eq!(
            extract_sha256_for_asset(sum_fmt, "Clipo_0.1.4_x64-setup.exe").as_deref(),
            Some("abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789")
        );
    }

    #[test]
    fn verifies_file_sha256_match_and_mismatch() {
        let tmp = std::env::temp_dir().join(format!("clipo-sha-test-{}.bin", uuid::Uuid::new_v4()));
        std::fs::write(&tmp, b"hello clipo").unwrap();
        let digest = compute_file_sha256(&tmp).unwrap();
        assert_eq!(digest.len(), 64);
        assert!(verify_file_sha256(&tmp, &digest.to_ascii_uppercase()).unwrap());
        assert!(
            !verify_file_sha256(
                &tmp,
                "0000000000000000000000000000000000000000000000000000000000000000"
            )
            .unwrap()
        );
        let _ = std::fs::remove_file(&tmp);
    }

    #[test]
    fn parses_github_release_json_into_update_info() {
        let raw = r#"{
            "tag_name": "v0.1.4",
            "name": "Clipo v0.1.4",
            "body": "| `Clipo_0.1.4_x64-setup.exe` | `0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef` |",
            "html_url": "https://github.com/YayanOG/clipo/releases/tag/v0.1.4",
            "published_at": "2026-12-26T12:00:00Z",
            "assets": [
                {
                    "name": "Clipo_0.1.4_x64-setup.exe",
                    "browser_download_url": "https://github.com/YayanOG/clipo/releases/download/v0.1.4/Clipo_0.1.4_x64-setup.exe",
                    "size": 12345678
                }
            ]
        }"#;
        let release: GitHubRelease = serde_json::from_str(raw).unwrap();
        let info = parse_release_response(release, "0.1.3", false).unwrap();
        assert!(info.update_available);
        assert_eq!(info.current_version, "0.1.3");
        assert_eq!(info.latest_version, "0.1.4");
        assert_eq!(info.asset_kind, UpdateAssetKind::Nsis);
        assert_eq!(info.asset_name.as_deref(), Some("Clipo_0.1.4_x64-setup.exe"));
        assert_eq!(
            info.expected_sha256.as_deref(),
            Some("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
        );
    }

    #[tokio::test]
    #[ignore]
    async fn live_github_latest_release_endpoint_parses() {
        let updater = AppUpdater::new();
        let info = updater.check_for_updates().await.expect("GitHub API check failed");
        assert!(info.tag_name.starts_with('v'), "tag was {}", info.tag_name);
        assert!(info.release_url.contains("YayanOG/clipo"));
        assert!(parse_semver(&info.latest_version).is_ok());
        println!(
            "Live release parsed OK: tag={}, latest={}, asset={:?}, kind={:?}, sha256={:?}",
            info.tag_name, info.latest_version, info.asset_name, info.asset_kind, info.expected_sha256
        );
    }
}
