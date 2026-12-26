<p align="right">🌐 <a href="README.md">English</a> | <strong>Español</strong></p>

<div align="center">

<img src="assets/logo.png" alt="Clipo" width="140" />

# **Clipo**

**Un descargador de escritorio rápido y nativo con Material 3 impulsado por `yt-dlp`, `FFmpeg` y `aria2c`.**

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

## Descripción General

**Clipo** es una aplicación de escritorio independiente y de código abierto escrita desde cero para Windows/PC con **Rust**, **Tauri v2**, **React** y **TypeScript**. Combina la potencia de `yt-dlp`, `FFmpeg`/`FFprobe` y `aria2c` con una interfaz **Material 3** limpia y adaptable que incluye modo oscuro **AMOLED** puro, vista previa de comandos CLI en tiempo real, cola concurrente e historial persistente en SQLite.

Tanto si buscas una descarga rápida en MP4 o FLAC como recorte preciso de segmentos, filtrado con SponsorBlock, autenticación mediante cookies del navegador o plantillas personalizadas de comandos `yt-dlp`, Clipo lo gestiona de forma nativa y ligera.

---

## Características Principales

| Característica | Descripción |
| :--- | :--- |
| **Material 3 1:1 y AMOLED + 7 paletas** | Sistema de superficies tonales fiel a Material 3 con modos `Claro`, `Oscuro`, `AMOLED` y `Sistema`, además de 7 paletas de acento (`blue`, `red`, `green`, `purple`, `yellow`, `orange`, `monochrome`). |
| **Video Modular + Doblajes Multi-Audio + Subtítulos** | Combina cualquier pista de video (VP9/AV1/H.264) con uno, varios o todos los doblajes de audio (`--audio-multistreams`), recodificación opcional a AAC para compatibilidad MP4 y subtítulos incrustados o externos independientes (`srt`/`vtt`/`ass`). |
| **Detección y Extracción 1080p Premium** | Detección y extracción aislada opcional de streams 1080p Premium (Enhanced Bitrate) en YouTube, sin afectar ni romper nunca los formatos normales. |
| **Autorrecuperación Inteligente HTTP 403 (YouTube)** | Elige entre `Automático` (fragmentos nativos concurrentes para YouTube/streams y `aria2c` para enlaces directos), `yt-dlp nativo` o `aria2c` (`1–16` fragmentos), con recuperación automática ante HTTP 403 en YouTube (evita duplicados HTTPS `visionos` rotos + fallback automático con limpieza de caché). |
| **Cola Concurrente con Pausar / Reanudar / Cancelar** | Descargas paralelas configurables con velocidad en tiempo real, ETA, progreso determinado, estado de unión (muxing), bytes descargados, registros recientes y persistencia en SQLite entre reinicios. |
| **Descargas en Segundo Plano en Bandeja del Sistema** | Opción para minimizar a la bandeja del sistema al cerrar la ventana mientras las descargas activas continúan en segundo plano. |
| **Vista Previa CLI y Plantillas de Comandos** | Revisa el comando exacto de `yt-dlp` antes de encolar, o crea, guarda y reutiliza plantillas personalizadas y argumentos adicionales. |
| **Navegador Aislado de Cookies WebView2, Recorte y SponsorBlock** | Inicia sesión en una ventana WebView2 aislada para exportar perfiles `cookies.txt` (Netscape) de forma segura (nunca registrados en logs), importa archivos manuales o lee de navegadores del sistema, recorta por timestamps y elimina segmentos SponsorBlock. |
| **Binarios Autogestionados** | Comprueba, descarga, extrae y actualiza automáticamente `yt-dlp`, `FFmpeg`, `FFprobe` y `aria2c`, o reutiliza los que ya estén instalados en tu `PATH`. |
| **Actualizador Integrado SHA-256 (GitHub Releases)** | Elección en el primer arranque, interruptor en Ajustes para activar/desactivar la verificación automática, comprobación manual, notas de cambio, verificación SHA-256 y descarga/instalación desde la app. |
| **Arrastrar y Soltar + Pegado Rápido `Ctrl+V`** | Arrastra enlaces sobre la ventana, pega en cualquier lugar con `Ctrl+V` o activa la detección automática del portapapeles para comenzar al instante. |
| **Bilingüe ES / EN** | Cambio instantáneo entre español e inglés en navegación, ajustes y mensajes de estado. |

---

## Diseño Adaptable por Proporción de Ventana

Clipo se adapta con fluidez desde ventanas compactas acopladas hasta monitores de escritorio ultrapanorámicos:

| Ancho de Ventana | Modo de Diseño | Navegación y Distribución |
| :--- | :--- | :--- |
| **`< 640px`** | Móvil / Compacto | Barra de navegación inferior + configurador en panel inferior (*Bottom Sheet*) |
| **`640px – 1024px`** | Tableta / Medio | Riel de navegación compacto + cuadrícula adaptable de 1–2 columnas |
| **`> 1024px`** | Escritorio / Expandido | Riel de navegación expandible + cuadrícula fluida + configurador dividido en 2 columnas |

---

## Arquitectura

Clipo divide la lógica de negocio, el puente nativo de escritorio y la interfaz Material 3 en tres capas claras definidas en [`docs/IPC_CONTRACT.md`](docs/IPC_CONTRACT.md):

```mermaid
flowchart LR
    subgraph UI["src/ (React + TypeScript + Tailwind CSS)"]
        A["Vistas y Temas Material 3"]
        B["Configurador y Vista Previa CLI"]
        C["Cola, Historial y Plantillas"]
    end

    subgraph Bridge["src-tauri/ (Puente de Escritorio Tauri v2)"]
        D["Comandos #[tauri::command]"]
        E["Eventos en Tiempo Real tauri::Emitter"]
    end

    subgraph Core["crates/core/ (Crate Rust clipo-core)"]
        F["Gestor de Binarios (yt-dlp / ffmpeg / ffprobe / aria2c)"]
        G["Extractor de Metadatos y Constructor CLI"]
        H["Cola de Descargas Concurrente"]
        I["Persistencia SQLite (rusqlite)"]
    end

    subgraph Tools["Binarios Externos en Ejecución"]
        J["yt-dlp / FFmpeg / FFprobe / aria2c"]
    end

    UI <-->|"IPC Tipado"| Bridge
    Bridge <-->|"API Async Rust (tokio)"| Core
    Core -->|"Subprocesos y stdout/stderr en vivo"| Tools
```

---

## Descarga e Instalación

Los binarios precompilados para **Windows x64** están disponibles en [GitHub Releases](https://github.com/YayanOG/clipo/releases/latest):

| Paquete | Archivo | Descripción |
| :--- | :--- | :--- |
| **Instalador NSIS** *(Recomendado)* | `Clipo_0.1.6_x64-setup.exe` | Instalador ligero con acceso directo en el Menú Inicio y desinstalador. |
| **Instalador MSI** | `Clipo_0.1.6_x64_en-US.msi` | Paquete estándar de Windows Installer (`.msi`) para despliegues automatizados o empresariales. |
| **Paquete Portable** | `Clipo_0.1.6_x64-portable.zip` | Archivo portable independiente (`clipo.exe` + `WebView2Loader.dll`): no requiere instalación. |

En el primer inicio, Clipo verifica si `yt-dlp`, `FFmpeg`, `FFprobe` y `aria2c` están presentes y permite instalar o actualizar cualquier herramienta faltante directamente desde la aplicación.

---

## Compilar desde el Código Fuente

### Requisitos Previos

- **Node.js** 18+ y `npm`
- **Rust** (cadena estable, edición 2021) mediante [rustup](https://rustup.rs/)
- **Prerrequisitos de Tauri v2 en Windows** (Microsoft C++ Build Tools y WebView2 Runtime)

### Comandos

```bash
# 1. Clonar el repositorio
git clone https://github.com/YayanOG/clipo.git
cd clipo

# 2. Instalar dependencias del frontend
npm install

# 3. Ejecutar pruebas de Rust
cargo test

# 4. Ejecutar el linter Clippy
cargo clippy

# 5. Compilar la aplicación de escritorio e instaladores de producción
npm run tauri build
```

Para desarrollo local con recarga en caliente, ejecuta `npm run tauri dev`.

---

## Créditos e Inspiración

- **[deniscerri/ytdlnis](https://github.com/deniscerri/ytdlnis)** (`GPL-3.0`) — Principal inspiración visual y de experiencia de usuario para la interfaz Material 3, paletas de color, flujo del configurador de descargas y plantillas de comandos. **Clipo es una aplicación de escritorio independiente escrita desde cero para Windows/PC** y **no** es un port oficial ni un fork de `ytdlnis`.
- Impulsado en tiempo de ejecución por **[yt-dlp](https://github.com/yt-dlp/yt-dlp)**, **[FFmpeg / FFprobe](https://ffmpeg.org/)** y **[aria2](https://github.com/aria2/aria2)**.

Consulta [`NOTICE.md`](NOTICE.md) para ver todas las atribuciones y licencias de terceros.

---

## Donaciones / Apoya el Proyecto

Si Clipo te resulta útil y quieres apoyar su desarrollo continuo, puedes contribuir usando cualquiera de las siguientes direcciones de criptomonedas. ¡Muchas gracias!

| Criptomoneda | Red | Dirección |
| :--- | :--- | :--- |
| **Bitcoin (BTC)** | Bitcoin (Native SegWit) | `bc1qvczqecmg2mp004nhu7ama06l8sjfgh5rxckqwf` |
| **Ethereum (ETH)** | ERC-20 | `0x516D53F67b52e2496BBE3fAAE27cc35CE67987E0` |
| **Tether (USDT)** | ERC-20 | `0x516D53F67b52e2496BBE3fAAE27cc35CE67987E0` |
| **USD Coin (USDC)** | ERC-20 | `0x516D53F67b52e2496BBE3fAAE27cc35CE67987E0` |
| **USD Coin (USDC)** | Solana (SPL only) | `5TjjbUrZSfa24WSQAyDcCkkxfsuEjTrvJS6zyXWvnSZP` |
| **Tether (USDT)** | Solana (SPL only) | `5TjjbUrZSfa24WSQAyDcCkkxfsuEjTrvJS6zyXWvnSZP` |

> [!WARNING]
> **Verifica siempre la red antes de enviar.** Para tokens **ERC-20** (Ethereum, USDT, USDC), envía únicamente a `0x516D53F67b52e2496BBE3fAAE27cc35CE67987E0` en la red principal de Ethereum. Para tokens en **Solana (solo SPL)** (USDC, USDT), envía únicamente a `5TjjbUrZSfa24WSQAyDcCkkxfsuEjTrvJS6zyXWvnSZP`. Enviar fondos por una red incorrecta puede provocar su pérdida permanente.

---

## Licencia

Clipo es software libre licenciado bajo la **GNU General Public License v3.0 (GPL-3.0)**.  
Consulta [`LICENSE`](LICENSE) para el texto completo de la licencia y [`NOTICE.md`](NOTICE.md) para las atribuciones y avisos de terceros.
