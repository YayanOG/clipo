<p align="right">🌐 <strong>English</strong> | <a href="README.es.md">Español</a></p>

<div align="center">

<img src="assets/logo.png" alt="Clipo" width="140" />

# **Clipo**

**A fast, native Material 3 desktop downloader powered by `yt-dlp`, `FFmpeg`, and `aria2c`.**

[![Version](https://img.shields.io/badge/Version-v0.1.6-1a73e8?style=flat-square)](https://github.com/YayanOG/clipo/releases/latest)
[![Rust](https://img.shields.io/badge/Rust-2021-DEA584?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![React + TypeScript](https://img.shields.io/badge/React_%2B_TypeScript-18_%2F_5.6-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Material 3](https://img.shields.io/badge/Design-Material_3-6750A4?style=flat-square&logo=materialdesign&logoColor=white)](https://m3.material.io/)
[![Windows x64](https://img.shields.io/badge/Platform-Windows_x64-0078D4?style=flat-square&logo=windows&logoColor=white)](https://github.com/YayanOG/clipo/releases/latest)
[![License GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square)](LICENSE)
[![Author YayanOG](https://img.shields.io/badge/Author-YayanOG-181717?style=flat-square&logo=github)](https://github.com/YayanOG)

</div>

---

## Overview

**Clipo** is an independent, open-source desktop media downloader written from scratch for Windows/PC using **Rust**, **Tauri v2**, **React**, and **TypeScript**. It combines the power and flexibility of `yt-dlp`, `FFmpeg`/`FFprobe`, and `aria2c` with a clean, adaptive **Material 3** interface featuring true **AMOLED** dark mode, live CLI previews, concurrent queue control, and persistent SQLite history.

Whether you want a quick one-click MP4 or FLAC download, precision segment trimming, SponsorBlock filtering, browser cookie authentication, or full custom `yt-dlp` command templates, Clipo handles it natively with minimal memory overhead.

---

## Key Features

| Feature | Description |
| :--- | :--- |
| **1:1 Material 3 & AMOLED + 7 Palettes** | Faithful Material 3 tonal surface system with `Light`, `Dark`, `AMOLED`, and `System` modes, plus 7 selectable accent palettes (`blue`, `red`, `green`, `purple`, `yellow`, `orange`, `monochrome`). |
| **Modular Video + Multi-Audio Dubs + Subtitles** | Combine any video stream (VP9/AV1/H.264) with one, several, or all audio dubs (`--audio-multistreams`), optional MP4 AAC compatibility recoding, and independent embedded or external subtitles (`srt`/`vtt`/`ass`). |
| **1080p Premium (Enhanced Bitrate) Extraction** | Optional detection and isolated extraction of YouTube 1080p Premium enhanced-bitrate streams — never breaks or interferes with normal formats. |
| **Smart YouTube HTTP 403 Auto-Recovery** | Choose between `Auto` (native concurrent fragments for YouTube/streams, `aria2c` for direct links), `yt-dlp native`, or `aria2c` (`1–16` fragments), with automatic recovery from YouTube HTTP 403 errors (avoids broken `visionos` HTTPS duplicates + automatic cache-clearing fallback). |
| **Concurrent Queue with Pause / Resume / Cancel** | Configurable parallel downloads with real-time speed, ETA, determinate progress, muxing phase status, byte counters, log tails, and SQLite-backed persistence across restarts. |
| **System Tray Background Downloads** | Optionally minimize to the system tray on close so active downloads continue running uninterrupted in the background. |
| **Live CLI Preview & Command Templates** | Inspect the exact `yt-dlp` command generated before queueing, or create, save, and reuse custom command templates and extra argument presets. |
| **Isolated WebView2 Cookie Browser, Trim & SponsorBlock** | Sign in through an isolated WebView2 window to export Netscape `cookies.txt` profiles safely (never logged), import manual cookie files or use system browsers, trim by timestamps, and strip SponsorBlock segments. |
| **Auto-Managed Binaries** | Automatically checks, downloads, extracts, and updates `yt-dlp`, `FFmpeg`, `FFprobe`, and `aria2c` — or seamlessly reuses binaries already available on your `PATH`. |
| **Built-in SHA-256 GitHub Releases Updater** | First-launch opt-in, Settings toggle to enable/disable startup checks, manual check button, release notes preview, SHA-256 verification, and in-app download & install. |
| **Drag & Drop + `Ctrl+V` Quick Paste** | Drop links onto the window, paste anywhere with `Ctrl+V`, or toggle automatic clipboard URL detection to jump straight into downloading. |
| **Bilingual ES / EN** | Instant UI switching between English and Spanish with localized navigation, settings, and status messages. |

---

## Adaptive Aspect-Ratio Layout

Clipo adapts smoothly from compact snapped side-by-side windows to ultrawide desktop displays:

| Viewport Width | Layout Mode | Navigation & Surface Behavior |
| :--- | :--- | :--- |
| **`< 640px`** | Mobile / Compact | Bottom navigation bar + modal bottom sheet configurator |
| **`640px – 1024px`** | Tablet / Medium | Compact navigation rail + 1–2 column responsive grid |
| **`> 1024px`** | Desktop / Expanded | Expandable navigation rail + fluid grid + 2-column split configurator |

---

## Architecture

Clipo separates core business logic, the native desktop bridge, and the Material 3 interface into three clean layers defined by [`docs/IPC_CONTRACT.md`](docs/IPC_CONTRACT.md):

```mermaid
flowchart LR
    subgraph UI["src/ (React + TypeScript + Tailwind CSS)"]
        A["Material 3 Views & Themes"]
        B["Download Configurator & Live CLI Preview"]
        C["Queue, History & Templates"]
    end

    subgraph Bridge["src-tauri/ (Tauri v2 Desktop Bridge)"]
        D["#[tauri::command] Handlers"]
        E["tauri::Emitter Real-Time Events"]
    end

    subgraph Core["crates/core/ (clipo-core Rust Crate)"]
        F["Binary Manager (yt-dlp / ffmpeg / ffprobe / aria2c)"]
        G["Metadata Extractor & Command Builder"]
        H["Concurrent Download Queue"]
        I["SQLite Persistence (rusqlite)"]
    end

    subgraph Tools["External Runtime Binaries"]
        J["yt-dlp / FFmpeg / FFprobe / aria2c"]
    end

    UI <-->|"Typed IPC"| Bridge
    Bridge <-->|"Async Rust API (tokio)"| Core
    Core -->|"Subprocess & stdout/stderr streaming"| Tools
```

---

## Download & Installation

Prebuilt **Windows x64** binaries are published on [GitHub Releases](https://github.com/YayanOG/clipo/releases/latest):

| Package | File | Description |
| :--- | :--- | :--- |
| **NSIS Installer** *(Recommended)* | `Clipo_0.1.6_x64-setup.exe` | Lightweight per-user / system installer with Start Menu shortcut and uninstaller. |
| **MSI Installer** | `Clipo_0.1.6_x64_en-US.msi` | Standard Windows Installer (`.msi`) package for automated or enterprise deployment. |
| **Portable Package** | `Clipo_0.1.6_x64-portable.zip` | Standalone portable archive (`clipo.exe` + `WebView2Loader.dll`) — no installation required. |

On first launch, Clipo checks for `yt-dlp`, `FFmpeg`, `FFprobe`, and `aria2c` and lets you install or update any missing tool directly from the app.

---

## Build from Source

### Prerequisites

- **Node.js** 18+ and `npm`
- **Rust** (stable toolchain, 2021 edition) via [rustup](https://rustup.rs/)
- **Tauri v2 Windows prerequisites** (Microsoft C++ Build Tools & WebView2 Runtime)

### Commands

```bash
# 1. Clone the repository
git clone https://github.com/YayanOG/clipo.git
cd clipo

# 2. Install frontend dependencies
npm install

# 3. Run Rust tests
cargo test

# 4. Run Clippy linter
cargo clippy

# 5. Build the production desktop application and installers
npm run tauri build
```

For local development with hot reload, run `npm run tauri dev`.

---

## Credits & Inspiration

- **[deniscerri/ytdlnis](https://github.com/deniscerri/ytdlnis)** (`GPL-3.0`) — Primary visual and UX design inspiration for Clipo's Material 3 interface, color schemes, download sheet workflow, and template ergonomics. **Clipo is an independent desktop application written from scratch for Windows/PC** and is **not** an official port or fork of `ytdlnis`.
- Powered at runtime by **[yt-dlp](https://github.com/yt-dlp/yt-dlp)**, **[FFmpeg / FFprobe](https://ffmpeg.org/)**, and **[aria2](https://github.com/aria2/aria2)**.

See [`NOTICE.md`](NOTICE.md) for full third-party attributions and license notices.

---

## Donations / Support the Project

If Clipo saves you time and you would like to support its continued development, you can contribute using any of the cryptocurrency addresses below. Thank you!

| Cryptocurrency | Network | Address |
| :--- | :--- | :--- |
| **Bitcoin (BTC)** | Bitcoin (Native SegWit) | `bc1qvczqecmg2mp004nhu7ama06l8sjfgh5rxckqwf` |
| **Ethereum (ETH)** | ERC-20 | `0x516D53F67b52e2496BBE3fAAE27cc35CE67987E0` |
| **Tether (USDT)** | ERC-20 | `0x516D53F67b52e2496BBE3fAAE27cc35CE67987E0` |
| **USD Coin (USDC)** | ERC-20 | `0x516D53F67b52e2496BBE3fAAE27cc35CE67987E0` |
| **USD Coin (USDC)** | Solana (SPL only) | `5TjjbUrZSfa24WSQAyDcCkkxfsuEjTrvJS6zyXWvnSZP` |
| **Tether (USDT)** | Solana (SPL only) | `5TjjbUrZSfa24WSQAyDcCkkxfsuEjTrvJS6zyXWvnSZP` |

> [!WARNING]
> **Always verify the network before sending.** For **ERC-20** tokens (Ethereum, USDT, USDC), send only to `0x516D53F67b52e2496BBE3fAAE27cc35CE67987E0` on the Ethereum mainnet. For **Solana (SPL only)** tokens (USDC, USDT), send only to `5TjjbUrZSfa24WSQAyDcCkkxfsuEjTrvJS6zyXWvnSZP`. Sending funds over the wrong network may result in permanent loss.

---

## License

Clipo is free software licensed under the **GNU General Public License v3.0 (GPL-3.0)**.  
See [`LICENSE`](LICENSE) for the full license text and [`NOTICE.md`](NOTICE.md) for attributions and third-party notices.
