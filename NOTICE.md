# Third-Party Notices & Attributions

**Clipo**  
Copyright © 2026 **YayanOG**  
Licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE).

Clipo is an **independent desktop application** written from scratch in **Rust**, **Tauri v2**, **React**, and **TypeScript** for Windows / PC. It is **not** an official port, fork, or redistribution of any mobile application.

---

## Visual & UX Design Inspiration

- **[deniscerri/ytdlnis](https://github.com/deniscerri/ytdlnis)**  
  License: **GNU General Public License v3.0 (GPL-3.0)**  
  Clipo takes visual and UX inspiration from `ytdlnis` for its Material 3 aesthetic, surface hierarchy, theme palettes, download configurator workflow, queue experience, and command template philosophy. No source code from `ytdlnis` is copied or compiled into Clipo; Clipo is built independently from the ground up as a native desktop application.

---

## External Runtime Tools (Downloaded / Managed Separately)

Clipo orchestrates the following external command-line tools at runtime. They are not statically linked into Clipo's source code and remain subject to their respective upstream licenses:

| Tool | Project | License | Role in Clipo |
| :--- | :--- | :--- | :--- |
| **yt-dlp** | [yt-dlp/yt-dlp](https://github.com/yt-dlp/yt-dlp) | The Unlicense | Media metadata extraction and downloading engine |
| **FFmpeg / FFprobe** | [FFmpeg](https://ffmpeg.org/) | LGPL v2.1+ / GPL v2+ (depending on build) | Muxing, transcoding, trimming, metadata/thumbnail/chapter embedding, and probing |
| **aria2 (`aria2c`)** | [aria2/aria2](https://github.com/aria2/aria2) | GPL v2.0 or later | Optional multi-connection accelerated downloader |

---

## Frontend Libraries, Fonts & Icons

| Component | Project | License |
| :--- | :--- | :--- |
| **React & React DOM** | [facebook/react](https://github.com/facebook/react) | MIT |
| **Tailwind CSS** | [tailwindlabs/tailwindcss](https://github.com/tailwindlabs/tailwindcss) | MIT |
| **TypeScript** | [microsoft/TypeScript](https://github.com/microsoft/TypeScript) | Apache-2.0 |
| **Vite** | [vitejs/vite](https://github.com/vitejs/vite) | MIT |
| **Material Symbols Rounded** | [google/material-design-icons](https://github.com/google/material-design-icons) | Apache-2.0 |
| **Plus Jakarta Sans** | [tokotype/PlusJakartaSans](https://github.com/tokotype/PlusJakartaSans) | SIL OFL 1.1 |
| **JetBrains Mono** | [JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono) | SIL OFL 1.1 |

---

## Desktop Framework & Rust Ecosystem

| Component | Project | License |
| :--- | :--- | :--- |
| **Tauri v2** (`@tauri-apps/api`, `plugin-dialog`, `plugin-opener`, `tauri`) | [tauri-apps/tauri](https://github.com/tauri-apps/tauri) | Apache-2.0 OR MIT |
| **tokio** | [tokio-rs/tokio](https://github.com/tokio-rs/tokio) | MIT |
| **serde / serde_json** | [serde-rs/serde](https://github.com/serde-rs/serde) | Apache-2.0 OR MIT |
| **rusqlite** (bundled SQLite) | [rusqlite/rusqlite](https://github.com/rusqlite/rusqlite) | MIT (SQLite: Public Domain) |
| **reqwest** | [seanmonstar/reqwest](https://github.com/seanmonstar/reqwest) | Apache-2.0 OR MIT |
| **anyhow / thiserror** | [dtolnay/anyhow](https://github.com/dtolnay/anyhow), [dtolnay/thiserror](https://github.com/dtolnay/thiserror) | Apache-2.0 OR MIT |
| **futures-util** | [rust-lang/futures-rs](https://github.com/rust-lang/futures-rs) | Apache-2.0 OR MIT |
| **zip** | [zip-rs/zip2](https://github.com/zip-rs/zip2) | MIT |
| **directories** | [dirs-dev/directories-rs](https://github.com/dirs-dev/directories-rs) | Apache-2.0 OR MIT |
| **uuid** | [uuid-rs/uuid](https://github.com/uuid-rs/uuid) | Apache-2.0 OR MIT |
| **chrono** | [chronotope/chrono](https://github.com/chronotope/chrono) | Apache-2.0 OR MIT |
| **regex** | [rust-lang/regex](https://github.com/rust-lang/regex) | Apache-2.0 OR MIT |

---

## Disclaimer

Clipo is provided **"as is"**, without warranty of any kind, express or implied, as described in Sections 15 and 16 of the GNU General Public License v3.0. Users are solely responsible for complying with the terms of service of any website they access and with applicable copyright laws in their jurisdiction.
