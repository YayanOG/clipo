import type { AccentColor, AppLanguage, ThemeMode } from "../types/ipc";

export interface Translations {
  appName: string;
  tagline: string;
  nav: {
    home: string;
    queue: string;
    history: string;
    templates: string;
    settings: string;
    expandNav: string;
    collapseNav: string;
    primaryNav: string;
  };
  common: {
    pasteLink: string;
    cancel: string;
    close: string;
    dismissNotification: string;
    save: string;
    delete: string;
    edit: string;
    copy: string;
    copied: string;
    retry: string;
    remove: string;
    all: string;
    search: string;
    loading: string;
    openFolder: string;
    openFile: string;
    revealInExplorer: string;
    download: string;
    configure: string;
    browse: string;
    clear: string;
    none: string;
    yes: string;
    no: string;
    optional: string;
    video: string;
    audio: string;
    command: string;
    playlist: string;
    videosCount: string;
    toggleTheme: string;
    browserPreviewNotice: string;
  };
  theme: {
    light: string;
    dark: string;
    amoled: string;
    system: string;
  };
  accents: Record<AccentColor, string>;
  home: {
    title: string;
    searchPlaceholder: string;
    providerUrl: string;
    providerYoutube: string;
    providerYtMusic: string;
    providerSoundCloud: string;
    fetchButton: string;
    pasteAction: string;
    setupBannerTitle: string;
    setupBannerDesc: string;
    setupInstallAll: string;
    installingBinaries: string;
    missingBinariesList: string;
    extracting: string;
    searching: string;
    resultsTitle: string;
    playlistDetected: string;
    selectAll: string;
    selectNone: string;
    selectedCount: string;
    configureSelected: string;
    downloadAudio: string;
    downloadVideo: string;
    quickEmptyTitle: string;
    quickEmptyDesc: string;
    hintCtrlV: string;
    hintDragDrop: string;
    hintMultiSite: string;
    dropOverlayTitle: string;
    dropOverlayDesc: string;
    clipboardDetected: string;
    clipboardOpen: string;
    clipboardDismiss: string;
    viewsSuffix: string;
    formatsCount: string;
    chaptersCount: string;
    subtitlesCount: string;
    extractionError: string;
  };
  configurator: {
    title: string;
    subtitle: string;
    titleLabel: string;
    authorLabel: string;
    urlLabel: string;
    playlistItems: string;
    playlistItemsHint: string;
    trimSection: string;
    trimStart: string;
    trimEnd: string;
    forceKeyframes: string;
    sponsorblock: string;
    sbSponsor: string;
    sbIntro: string;
    sbOutro: string;
    sbSelfPromo: string;
    sbInteraction: string;
    sbMusicOfftopic: string;
    sbPreview: string;
    subtitles: string;
    writeSubs: string;
    writeAutoSubs: string;
    embedSubs: string;
    subFormat: string;
    subLangs: string;
    subLangsPlaceholder: string;
    subManualBadge: string;
    subAutoBadge: string;
    subSelectAll: string;
    subSelectManual: string;
    subSelectNone: string;
    subNoTracks: string;
    subWebmWarning: string;
    videoStreamSection: string;
    audioStreamSection: string;
    audioAutoBest: string;
    audioAllDubs: string;
    audioClearSelection: string;
    audioMultiBadge: string;
    compatMp4OpusTitle: string;
    compatMp4OpusDesc: string;
    compatRecodeAudioLabel: string;
    compatVp9Mp4Desc: string;
    cookiesActiveChip: string;
    cookiesOffChip: string;
    manageCookies: string;
    outputOptions: string;
    outputDir: string;
    filenameTemplate: string;
    embedMetadata: string;
    embedThumbnail: string;
    embedChapters: string;
    useAria2c: string;
    bestQuality: string;
    bestQualityVideoDesc: string;
    bestQualityAudioDesc: string;
    premiumBadge: string;
    premiumAudioBadge: string;
    availableFormats: string;
    container: string;
    audioBitrate: string;
    commandTemplates: string;
    customArgs: string;
    customArgsPlaceholder: string;
    cliPreview: string;
    cliPreviewLoading: string;
    noFormatsFound: string;
    enqueuedSuccess: string;
    startDownload: string;
    downloadAllMode: string;
  };
  queue: {
    title: string;
    concurrency: string;
    clearFinished: string;
    statusAll: string;
    statusActive: string;
    statusPaused: string;
    statusCompleted: string;
    statusFailed: string;
    labelQueued: string;
    labelRunning: string;
    labelPaused: string;
    labelCompleted: string;
    labelFailed: string;
    labelCancelled: string;
    phaseMuxing: string;
    phaseConvertingAudio: string;
    phaseEmbedding: string;
    pause: string;
    resume: string;
    showLog: string;
    hideLog: string;
    noLogsYet: string;
    emptyTitle: string;
    emptyDesc: string;
    filterEmptyTitle: string;
    filterEmptyDesc: string;
    showAllFilter: string;
    goHome: string;
    clearedCount: string;
    speed: string;
    eta: string;
  };
  history: {
    title: string;
    searchPlaceholder: string;
    clearAll: string;
    clearAllConfirm: string;
    missingFile: string;
    redownload: string;
    emptyTitle: string;
    emptyDesc: string;
    deleteTitle: string;
    deleteDesc: string;
    deleteAlsoFile: string;
    deletedToast: string;
    clearedToast: string;
  };
  templates: {
    title: string;
    subtitle: string;
    newTemplate: string;
    editTemplate: string;
    nameLabel: string;
    namePlaceholder: string;
    shortcutLabel: string;
    shortcutPlaceholder: string;
    descLabel: string;
    descPlaceholder: string;
    contentLabel: string;
    contentPlaceholder: string;
    extraArgsLabel: string;
    extraArgsDesc: string;
    emptyTitle: string;
    emptyDesc: string;
    deleteTitle: string;
    deleteDesc: string;
    savedToast: string;
    deletedToast: string;
    modeExtraArgs: string;
    modeFullCommand: string;
  };
  settings: {
    title: string;
    appearanceSection: string;
    languageLabel: string;
    themeModeLabel: string;
    accentColorLabel: string;
    downloadsSection: string;
    downloadDirLabel: string;
    downloadDirDesc: string;
    filenameTemplateLabel: string;
    filenameTemplateDesc: string;
    maxConcurrentLabel: string;
    maxConcurrentDesc: string;
    defaultVideoContainer: string;
    defaultAudioContainer: string;
    useAria2cLabel: string;
    useAria2cDesc: string;
    downloadEngineLabel: string;
    downloadEngineDesc: string;
    engineAuto: string;
    engineAutoDesc: string;
    engineNative: string;
    engineNativeDesc: string;
    engineAria2c: string;
    engineAria2cDesc: string;
    concurrentFragmentsLabel: string;
    concurrentFragmentsDesc: string;
    minimizeToTrayLabel: string;
    minimizeToTrayDesc: string;
    clipboardAutoDetectLabel: string;
    clipboardAutoDetectDesc: string;
    youtubePremiumExperimentalLabel: string;
    youtubePremiumExperimentalDesc: string;
    metadataSection: string;
    embedMetadataDesc: string;
    embedThumbnailDesc: string;
    embedChaptersDesc: string;
    sponsorblockDefaultLabel: string;
    cookiesSection: string;
    cookiesDesc: string;
    useCookiesLabel: string;
    useCookiesDesc: string;
    cookieLoginUrlLabel: string;
    cookieProfileNameLabel: string;
    cookieProfileNamePlaceholder: string;
    cookieOpenBrowserBtn: string;
    cookieBrowserActiveTitle: string;
    cookieBrowserActiveDesc: string;
    cookieExtractSaveBtn: string;
    cookieCloseBrowserBtn: string;
    cookieClearSessionBtn: string;
    cookieSavedProfilesTitle: string;
    cookieNoProfiles: string;
    cookieCountLabel: string;
    cookieActiveBadge: string;
    cookieActivateBtn: string;
    cookieDeactivateBtn: string;
    cookieTestBtn: string;
    cookieImportBtn: string;
    cookieExtractedToast: string;
    cookieImportedToast: string;
    cookieDeletedToast: string;
    cookieSessionClearedToast: string;
    cookiePrivacyNote: string;
    cookiesFileLabel: string;
    cookiesFilePlaceholder: string;
    cookiesBrowserLabel: string;
    binariesSection: string;
    binariesDesc: string;
    installUpdateAll: string;
    install: string;
    update: string;
    colName: string;
    colStatus: string;
    colVersion: string;
    colSource: string;
    colAction: string;
    statusInstalled: string;
    statusMissing: string;
    sourceLocal: string;
    sourceSystem: string;
    sourceMissing: string;
    binariesUpdatedToast: string;
    aboutSection: string;
    aboutDesc: string;
    versionLabel: string;
    licenseLabel: string;
    inspirationLabel: string;
    inspirationText: string;
    savedToast: string;
  };
  updates: {
    sectionTitle: string;
    sectionDesc: string;
    currentVersionLabel: string;
    lastCheckedLabel: string;
    neverChecked: string;
    checkOnStartupLabel: string;
    checkOnStartupDesc: string;
    checkNowBtn: string;
    checkingBtn: string;
    upToDateTitle: string;
    upToDateDesc: string;
    availableTitle: string;
    availableDesc: string;
    releaseNotesLabel: string;
    noReleaseNotes: string;
    downloadAndInstallBtn: string;
    openReleasePageBtn: string;
    viewOnGithubBtn: string;
    laterBtn: string;
    disableStartupBtn: string;
    portableNotice: string;
    sha256Badge: string;
    publishedLabel: string;
    stageDownloading: string;
    stageVerifying: string;
    stageLaunching: string;
    stageCompleted: string;
    stageFailed: string;
    errorTitle: string;
    startupPromptTitle: string;
    startupPromptDesc: string;
    startupPromptYes: string;
    startupPromptNo: string;
    startupPromptHint: string;
    installerStartedToast: string;
    checkFailedToast: string;
  };
}

const ES: Translations = {
  appName: "Clipo",
  tagline: "Descargador multimedia de escritorio",
  nav: {
    home: "Inicio",
    queue: "Cola",
    history: "Historial",
    templates: "Plantillas",
    settings: "Ajustes",
    expandNav: "Expandir barra lateral",
    collapseNav: "Contraer barra lateral",
    primaryNav: "Navegación principal",
  },
  common: {
    pasteLink: "Pegar enlace",
    cancel: "Cancelar",
    close: "Cerrar",
    dismissNotification: "Cerrar notificación",
    save: "Guardar",
    delete: "Eliminar",
    edit: "Editar",
    copy: "Copiar",
    copied: "Copiado al portapapeles",
    retry: "Reintentar",
    remove: "Quitar",
    all: "Todo",
    search: "Buscar",
    loading: "Cargando...",
    openFolder: "Abrir carpeta",
    openFile: "Abrir archivo",
    revealInExplorer: "Mostrar en el Explorador",
    download: "Descargar",
    configure: "Configurar",
    browse: "Examinar",
    clear: "Limpiar",
    none: "Ninguno",
    yes: "Sí",
    no: "No",
    optional: "opcional",
    video: "Video",
    audio: "Audio",
    command: "Comando",
    playlist: "Lista",
    videosCount: "videos",
    toggleTheme: "Cambiar tema",
    browserPreviewNotice: "Vista previa web: conecta Tauri para descargas reales.",
  },
  theme: {
    light: "Claro",
    dark: "Oscuro",
    amoled: "AMOLED",
    system: "Sistema",
  },
  accents: {
    blue: "Azul",
    red: "Rojo",
    green: "Verde",
    purple: "Morado",
    yellow: "Amarillo",
    orange: "Naranja",
    monochrome: "Monocromo",
  },
  home: {
    title: "Inicio",
    searchPlaceholder: "Pega una URL o busca videos, música y listas...",
    providerUrl: "URL",
    providerYoutube: "YouTube",
    providerYtMusic: "YT Music",
    providerSoundCloud: "SoundCloud",
    fetchButton: "Analizar",
    pasteAction: "Pegar",
    setupBannerTitle: "Faltan herramientas nativas",
    setupBannerDesc:
      "Instala yt-dlp, ffmpeg y ffprobe localmente con un clic para habilitar todas las descargas y conversiones.",
    setupInstallAll: "Instalar herramientas",
    installingBinaries: "Instalando herramientas...",
    missingBinariesList: "Faltan:",
    extracting: "Obteniendo metadatos y formatos...",
    searching: "Buscando resultados...",
    resultsTitle: "Resultados de búsqueda",
    playlistDetected: "Lista de reproducción",
    selectAll: "Seleccionar todo",
    selectNone: "Ninguno",
    selectedCount: "seleccionados",
    configureSelected: "Configurar selección",
    downloadAudio: "Audio rápido",
    downloadVideo: "Video rápido",
    quickEmptyTitle: "Descarga video y audio sin límites",
    quickEmptyDesc:
      "Pega un enlace de YouTube, YT Music, SoundCloud, Vimeo y cientos de sitios, o busca directamente desde la barra superior.",
    hintCtrlV: "Ctrl+V para pegar rápido",
    hintDragDrop: "Arrastra y suelta un enlace",
    hintMultiSite: "Listas, subtítulos, recorte y SponsorBlock",
    dropOverlayTitle: "Suelta el enlace aquí",
    dropOverlayDesc: "Analizaremos los formatos disponibles al instante",
    clipboardDetected: "Enlace detectado en el portapapeles",
    clipboardOpen: "Analizar",
    clipboardDismiss: "Ocultar",
    viewsSuffix: "vistas",
    formatsCount: "formatos",
    chaptersCount: "capítulos",
    subtitlesCount: "subtítulos",
    extractionError: "No se pudo analizar el enlace o la búsqueda",
  },
  configurator: {
    title: "Configurar descarga",
    subtitle: "Elige formato, contenedor y opciones avanzadas",
    titleLabel: "Título",
    authorLabel: "Autor / Canal",
    urlLabel: "URL",
    playlistItems: "Elementos de la lista",
    playlistItemsHint: "Ejemplo: 1,3,5-8 (vacío = toda la lista)",
    trimSection: "Recorte",
    trimStart: "Inicio (hh:mm:ss)",
    trimEnd: "Fin (hh:mm:ss)",
    forceKeyframes: "Forzar keyframes (corte exacto)",
    sponsorblock: "SponsorBlock",
    sbSponsor: "Patrocinios",
    sbIntro: "Intro",
    sbOutro: "Outro",
    sbSelfPromo: "Autopromo",
    sbInteraction: "Interacción",
    sbMusicOfftopic: "No música",
    sbPreview: "Vista previa",
    subtitles: "Subtítulos",
    writeSubs: "Guardar como archivos externos",
    writeAutoSubs: "Incluir automáticos",
    embedSubs: "Incrustar en el video",
    subFormat: "Formato externo",
    subLangs: "Idiomas",
    subLangsPlaceholder: "es,en",
    subManualBadge: "Manual",
    subAutoBadge: "Auto",
    subSelectAll: "Todos",
    subSelectManual: "Solo manuales",
    subSelectNone: "Ninguno",
    subNoTracks: "Este video no reporta subtítulos.",
    subWebmWarning: "WEBM no siempre soporta subtítulos incrustados en todos los reproductores; MKV es más compatible.",
    videoStreamSection: "Pista de video",
    audioStreamSection: "Pistas de audio / doblajes",
    audioAutoBest: "Auto (mejor audio)",
    audioAllDubs: "Todos los doblajes",
    audioClearSelection: "Limpiar",
    audioMultiBadge: "Multi-audio",
    compatMp4OpusTitle: "Compatibilidad contenedor MP4",
    compatMp4OpusDesc: "Opus/Vorbis dentro de MP4 puede no sonar en reproductores nativos de Windows. Puedes recodificar solo el audio a AAC o elegir MKV.",
    compatRecodeAudioLabel: "Recodificar audio a AAC (192k) para compatibilidad MP4",
    compatVp9Mp4Desc: "VP9 en MP4 es soportado en navegadores y reproductores modernos; si tienes problemas, usa MKV.",
    cookiesActiveChip: "Cookies activas",
    cookiesOffChip: "Sin cookies",
    manageCookies: "Gestionar",
    outputOptions: "Salida y metadatos",
    outputDir: "Carpeta de destino",
    filenameTemplate: "Plantilla de nombre",
    embedMetadata: "Incrustar metadatos",
    embedThumbnail: "Incrustar miniatura",
    embedChapters: "Incrustar capítulos",
    useAria2c: "Acelerar con aria2c",
    bestQuality: "Mejor calidad automática",
    bestQualityVideoDesc: "Mejor video + audio compatible con el contenedor",
    bestQualityAudioDesc: "Mejor pista de audio convertida al formato elegido",
    premiumBadge: "1080p Premium",
    premiumAudioBadge: "Premium",
    availableFormats: "Formatos disponibles",
    container: "Contenedor",
    audioBitrate: "Tasa de bits de audio",
    commandTemplates: "Plantillas rápidas",
    customArgs: "Argumentos extra de yt-dlp",
    customArgsPlaceholder: "--geo-bypass --no-playlist ...",
    cliPreview: "Vista previa del comando",
    cliPreviewLoading: "Generando comando...",
    noFormatsFound: "No hay formatos individuales; se usará la mejor calidad automática.",
    enqueuedSuccess: "Añadido a la cola de descargas",
    startDownload: "Descargar",
    downloadAllMode: "Añadir lista a la cola",
  },
  queue: {
    title: "Cola de descargas",
    concurrency: "Simultáneas",
    clearFinished: "Limpiar finalizadas",
    statusAll: "Todo",
    statusActive: "Activas",
    statusPaused: "Pausadas",
    statusCompleted: "Completadas",
    statusFailed: "Fallidas",
    labelQueued: "En cola",
    labelRunning: "Descargando",
    labelPaused: "Pausada",
    labelCompleted: "Completada",
    labelFailed: "Fallida",
    labelCancelled: "Cancelada",
    phaseMuxing: "Uniendo video y audio (ffmpeg)...",
    phaseConvertingAudio: "Convirtiendo audio (ffmpeg)...",
    phaseEmbedding: "Incrustando metadatos/subtítulos...",
    pause: "Pausar",
    resume: "Reanudar",
    showLog: "Ver registro",
    hideLog: "Ocultar registro",
    noLogsYet: "Esperando salida de yt-dlp...",
    emptyTitle: "Tu cola está vacía",
    emptyDesc: "Las descargas activas, pausadas y recientes aparecerán aquí en tiempo real.",
    filterEmptyTitle: "No hay descargas en este filtro",
    filterEmptyDesc: "Prueba cambiando a otra categoría o mostrando toda la cola.",
    showAllFilter: "Ver todo",
    goHome: "Ir a Inicio",
    clearedCount: "descargas limpiadas",
    speed: "Velocidad",
    eta: "ETA",
  },
  history: {
    title: "Historial",
    searchPlaceholder: "Buscar por título o autor...",
    clearAll: "Vaciar historial",
    clearAllConfirm: "¿Seguro que deseas vaciar todo el registro del historial? No se borrarán tus archivos del disco.",
    missingFile: "Archivo no encontrado",
    redownload: "Volver a descargar",
    emptyTitle: "Sin descargas en el historial",
    emptyDesc: "Aquí verás todas tus descargas completadas con acceso rápido al archivo y carpeta.",
    deleteTitle: "Eliminar del historial",
    deleteDesc: "¿Deseas quitar este elemento del historial?",
    deleteAlsoFile: "También eliminar el archivo del disco",
    deletedToast: "Elemento eliminado del historial",
    clearedToast: "Historial vaciado",
  },
  templates: {
    title: "Plantillas de comando",
    subtitle: "Reutiliza combinaciones de flags de yt-dlp con un clic",
    newTemplate: "Nueva plantilla",
    editTemplate: "Editar plantilla",
    nameLabel: "Nombre",
    namePlaceholder: "Audio sin pérdida FLAC",
    shortcutLabel: "Etiqueta corta",
    shortcutPlaceholder: "FLAC",
    descLabel: "Descripción",
    descPlaceholder: "Extrae audio FLAC con metadatos y portada",
    contentLabel: "Argumentos / comando yt-dlp",
    contentPlaceholder: "-x --audio-format flac --embed-metadata --embed-thumbnail",
    extraArgsLabel: "Usar como argumentos adicionales",
    extraArgsDesc: "Si está activo, se añade a las opciones de descarga; si no, reemplaza el modo comando.",
    emptyTitle: "Aún no tienes plantillas",
    emptyDesc: "Crea atajos personalizados para tus comandos frecuentes de yt-dlp.",
    deleteTitle: "Eliminar plantilla",
    deleteDesc: "¿Seguro que quieres eliminar esta plantilla?",
    savedToast: "Plantilla guardada",
    deletedToast: "Plantilla eliminada",
    modeExtraArgs: "Args extra",
    modeFullCommand: "Comando",
  },
  settings: {
    title: "Ajustes",
    appearanceSection: "Apariencia e idioma",
    languageLabel: "Idioma",
    themeModeLabel: "Tema",
    accentColorLabel: "Color de acento",
    downloadsSection: "Descargas y archivos",
    downloadDirLabel: "Carpeta de descargas",
    downloadDirDesc: "Ubicación predeterminada para guardar videos y audios.",
    filenameTemplateLabel: "Plantilla de nombre de archivo",
    filenameTemplateDesc: "Haz clic en una variable para insertarla.",
    maxConcurrentLabel: "Descargas simultáneas máximas",
    maxConcurrentDesc: "Controla cuántas descargas se ejecutan en paralelo.",
    defaultVideoContainer: "Contenedor de video por defecto",
    defaultAudioContainer: "Contenedor de audio por defecto",
    useAria2cLabel: "Aceleración con aria2c",
    useAria2cDesc: "Usa conexiones paralelas cuando aria2c esté instalado.",
    downloadEngineLabel: "Motor de descarga",
    downloadEngineDesc: "Elige cómo se descargan los flujos y archivos. Automático usa fragmentos nativos en YouTube/streams y aria2c en enlaces directos.",
    engineAuto: "Automático (recomendado)",
    engineAutoDesc: "Usa fragmentos nativos concurrentes para YouTube/streams y aria2c para enlaces directos.",
    engineNative: "yt-dlp nativo",
    engineNativeDesc: "Descarga siempre con el motor integrado de yt-dlp y fragmentos concurrentes.",
    engineAria2c: "aria2c",
    engineAria2cDesc: "Fuerza descargas paralelas con aria2c cuando esté instalado.",
    concurrentFragmentsLabel: "Fragmentos concurrentes",
    concurrentFragmentsDesc: "Número de fragmentos simultáneos por descarga (1–16) para streams HLS/DASH y YouTube.",
    minimizeToTrayLabel: "Minimizar a la bandeja del sistema al cerrar con descargas activas",
    minimizeToTrayDesc: "Mantiene Clipo ejecutándose en segundo plano para no interrumpir descargas en curso.",
    clipboardAutoDetectLabel: "Detectar enlaces del portapapeles",
    clipboardAutoDetectDesc: "Muestra un aviso discreto al volver a Clipo con una URL copiada.",
    youtubePremiumExperimentalLabel: "Intentar desbloquear 1080p Premium sin cuenta (experimental)",
    youtubePremiumExperimentalDesc: "Usa el cliente experimental iOS de YouTube (formato HLS 616) cuando no hay cookies activas. Puede devolver HTTP 403 en algunos videos; con cookies de YouTube Premium no es necesario.",
    metadataSection: "Metadatos y SponsorBlock",
    embedMetadataDesc: "Escribe título, artista y fecha en el archivo final.",
    embedThumbnailDesc: "Usa la miniatura como carátula incrustada.",
    embedChaptersDesc: "Conserva los capítulos del video cuando existan.",
    sponsorblockDefaultLabel: "SponsorBlock predeterminado",
    cookiesSection: "Cookies / Sesiones",
    cookiesDesc: "Inicia sesión en un navegador aislado dentro de Clipo para descargar videos con membresía, privados o restringidos por edad.",
    useCookiesLabel: "Usar cookies automáticamente",
    useCookiesDesc: "Adjunta el perfil de cookies activo al extraer metadatos (-J) y al descargar (--cookies).",
    cookieLoginUrlLabel: "Sitio para iniciar sesión",
    cookieProfileNameLabel: "Nombre del perfil",
    cookieProfileNamePlaceholder: "youtube-principal",
    cookieOpenBrowserBtn: "Iniciar sesión para extraer cookies",
    cookieBrowserActiveTitle: "Ventana de sesión abierta",
    cookieBrowserActiveDesc: "Cuando termines de iniciar sesión, pulsa Extraer y guardar cookies.",
    cookieExtractSaveBtn: "Extraer y guardar cookies",
    cookieCloseBrowserBtn: "Cerrar navegador",
    cookieClearSessionBtn: "Limpiar sesión",
    cookieSavedProfilesTitle: "Perfiles guardados",
    cookieNoProfiles: "Aún no has guardado ninguna sesión de cookies.",
    cookieCountLabel: "cookies",
    cookieActiveBadge: "Activo",
    cookieActivateBtn: "Activar",
    cookieDeactivateBtn: "Desactivar",
    cookieTestBtn: "Probar",
    cookieImportBtn: "Importar cookies.txt",
    cookieExtractedToast: "Cookies extraídas y guardadas en formato Netscape",
    cookieImportedToast: "Archivo cookies.txt importado",
    cookieDeletedToast: "Perfil de cookies eliminado",
    cookieSessionClearedToast: "Sesión temporal del navegador eliminada",
    cookiePrivacyNote: "Privacidad: los valores de las cookies nunca se muestran ni se guardan en registros ni crash.log.",
    cookiesFileLabel: "Archivo cookies.txt activo",
    cookiesFilePlaceholder: "Sin archivo seleccionado",
    cookiesBrowserLabel: "O leer desde navegador del sistema",
    binariesSection: "Herramientas nativas",
    binariesDesc: "Gestiona yt-dlp, ffmpeg, ffprobe y aria2c de forma local.",
    installUpdateAll: "Instalar / actualizar todo",
    install: "Instalar",
    update: "Actualizar",
    colName: "Binario",
    colStatus: "Estado",
    colVersion: "Versión",
    colSource: "Origen",
    colAction: "Acción",
    statusInstalled: "Instalado",
    statusMissing: "Falta",
    sourceLocal: "Local",
    sourceSystem: "Sistema",
    sourceMissing: "No encontrado",
    binariesUpdatedToast: "Herramientas verificadas y actualizadas",
    aboutSection: "Acerca de Clipo",
    aboutDesc: "Descargador multimedia de escritorio rápido, modular y moderno basado en Tauri, Rust y Material 3.",
    versionLabel: "Versión",
    licenseLabel: "Licencia",
    inspirationLabel: "Inspiración de diseño",
    inspirationText: "Inspirado en el diseño y flujo de trabajo de deniscerri/ytdlnis (Material You).",
    savedToast: "Ajustes guardados",
  },
  updates: {
    sectionTitle: "Actualizaciones",
    sectionDesc: "Comprueba nuevas versiones oficiales de Clipo desde GitHub Releases.",
    currentVersionLabel: "Versión instalada",
    lastCheckedLabel: "Última comprobación",
    neverChecked: "Nunca",
    checkOnStartupLabel: "Buscar actualizaciones al iniciar",
    checkOnStartupDesc: "Si está desactivado, Clipo no realizará ninguna petición de red al arrancar.",
    checkNowBtn: "Buscar actualizaciones",
    checkingBtn: "Comprobando...",
    upToDateTitle: "Ya tienes la última versión instalada",
    upToDateDesc: "Clipo está actualizado con la última versión publicada en GitHub.",
    availableTitle: "Nueva actualización disponible",
    availableDesc: "Hay una nueva versión lista para instalar.",
    releaseNotesLabel: "Notas de lanzamiento",
    noReleaseNotes: "Este lanzamiento no incluye notas detalladas.",
    downloadAndInstallBtn: "Descargar e instalar actualización",
    openReleasePageBtn: "Abrir página del release",
    viewOnGithubBtn: "Ver en GitHub",
    laterBtn: "Más tarde",
    disableStartupBtn: "No avisar al inicio",
    portableNotice: "Modo portable detectado: abre la página del release para descargar el nuevo paquete ZIP.",
    sha256Badge: "SHA-256 verificado",
    publishedLabel: "Publicado",
    stageDownloading: "Descargando instalador...",
    stageVerifying: "Verificando integridad SHA-256...",
    stageLaunching: "Abriendo instalador...",
    stageCompleted: "Instalador iniciado. Cerrando Clipo...",
    stageFailed: "La actualización falló.",
    errorTitle: "No se pudo comprobar actualizaciones",
    startupPromptTitle: "¿Buscar actualizaciones al iniciar?",
    startupPromptDesc: "Clipo puede verificar automáticamente si hay una nueva versión en GitHub Releases cada vez que lo abras.",
    startupPromptYes: "Sí, verificar al iniciar",
    startupPromptNo: "No, prefiero buscarlo manualmente",
    startupPromptHint: "Puedes cambiar esta preferencia en cualquier momento desde Ajustes → Actualizaciones.",
    installerStartedToast: "Instalador abierto. Clipo se cerrará para aplicar la actualización.",
    checkFailedToast: "No se pudo comprobar actualizaciones",
  },
};

const EN: Translations = {
  appName: "Clipo",
  tagline: "Desktop media downloader",
  nav: {
    home: "Home",
    queue: "Queue",
    history: "History",
    templates: "Templates",
    settings: "Settings",
    expandNav: "Expand sidebar",
    collapseNav: "Collapse sidebar",
    primaryNav: "Primary navigation",
  },
  common: {
    pasteLink: "Paste link",
    cancel: "Cancel",
    close: "Close",
    dismissNotification: "Dismiss notification",
    save: "Save",
    delete: "Delete",
    edit: "Edit",
    copy: "Copy",
    copied: "Copied to clipboard",
    retry: "Retry",
    remove: "Remove",
    all: "All",
    search: "Search",
    loading: "Loading...",
    openFolder: "Open folder",
    openFile: "Open file",
    revealInExplorer: "Reveal in Explorer",
    download: "Download",
    configure: "Configure",
    browse: "Browse",
    clear: "Clear",
    none: "None",
    yes: "Yes",
    no: "No",
    optional: "optional",
    video: "Video",
    audio: "Audio",
    command: "Command",
    playlist: "Playlist",
    videosCount: "videos",
    toggleTheme: "Cycle theme",
    browserPreviewNotice: "Browser preview: launch with Tauri for live downloads.",
  },
  theme: {
    light: "Light",
    dark: "Dark",
    amoled: "AMOLED",
    system: "System",
  },
  accents: {
    blue: "Blue",
    red: "Red",
    green: "Green",
    purple: "Purple",
    yellow: "Yellow",
    orange: "Orange",
    monochrome: "Monochrome",
  },
  home: {
    title: "Home",
    searchPlaceholder: "Paste a URL or search videos, music and playlists...",
    providerUrl: "URL",
    providerYoutube: "YouTube",
    providerYtMusic: "YT Music",
    providerSoundCloud: "SoundCloud",
    fetchButton: "Analyze",
    pasteAction: "Paste",
    setupBannerTitle: "Native tools required",
    setupBannerDesc:
      "Install yt-dlp, ffmpeg, and ffprobe locally in one click to enable every download and conversion feature.",
    setupInstallAll: "Install tools",
    installingBinaries: "Installing tools...",
    missingBinariesList: "Missing:",
    extracting: "Fetching metadata and formats...",
    searching: "Searching results...",
    resultsTitle: "Search results",
    playlistDetected: "Playlist",
    selectAll: "Select all",
    selectNone: "None",
    selectedCount: "selected",
    configureSelected: "Configure selected",
    downloadAudio: "Quick audio",
    downloadVideo: "Quick video",
    quickEmptyTitle: "Download video and audio without limits",
    quickEmptyDesc:
      "Paste a link from YouTube, YT Music, SoundCloud, Vimeo and hundreds of sites, or search directly from the bar above.",
    hintCtrlV: "Ctrl+V for quick paste",
    hintDragDrop: "Drag & drop a link",
    hintMultiSite: "Playlists, subtitles, trimming & SponsorBlock",
    dropOverlayTitle: "Drop link here",
    dropOverlayDesc: "We will inspect available formats right away",
    clipboardDetected: "Link detected in clipboard",
    clipboardOpen: "Analyze",
    clipboardDismiss: "Dismiss",
    viewsSuffix: "views",
    formatsCount: "formats",
    chaptersCount: "chapters",
    subtitlesCount: "subtitles",
    extractionError: "Could not analyze link or search query",
  },
  configurator: {
    title: "Configure download",
    subtitle: "Pick format, container, and advanced options",
    titleLabel: "Title",
    authorLabel: "Author / Channel",
    urlLabel: "URL",
    playlistItems: "Playlist items",
    playlistItemsHint: "Example: 1,3,5-8 (empty = full playlist)",
    trimSection: "Trim",
    trimStart: "Start (hh:mm:ss)",
    trimEnd: "End (hh:mm:ss)",
    forceKeyframes: "Force keyframes (exact cut)",
    sponsorblock: "SponsorBlock",
    sbSponsor: "Sponsor",
    sbIntro: "Intro",
    sbOutro: "Outro",
    sbSelfPromo: "Self-promo",
    sbInteraction: "Interaction",
    sbMusicOfftopic: "Off-topic music",
    sbPreview: "Preview",
    subtitles: "Subtitles",
    writeSubs: "Save as external files",
    writeAutoSubs: "Include auto-generated",
    embedSubs: "Embed into video",
    subFormat: "External format",
    subLangs: "Languages",
    subLangsPlaceholder: "en,es",
    subManualBadge: "Manual",
    subAutoBadge: "Auto",
    subSelectAll: "Select all",
    subSelectManual: "Manual only",
    subSelectNone: "None",
    subNoTracks: "No subtitle tracks reported for this video.",
    subWebmWarning: "WEBM has limited embedded subtitle support in some players; MKV is recommended.",
    videoStreamSection: "Video stream",
    audioStreamSection: "Audio tracks / dubs",
    audioAutoBest: "Auto (best audio)",
    audioAllDubs: "All dubs",
    audioClearSelection: "Clear",
    audioMultiBadge: "Multi-audio",
    compatMp4OpusTitle: "MP4 container compatibility",
    compatMp4OpusDesc: "Opus/Vorbis inside MP4 may not play in native Windows players. You can safely recode audio to AAC or switch to MKV.",
    compatRecodeAudioLabel: "Recode audio to AAC (192k) for MP4 compatibility",
    compatVp9Mp4Desc: "VP9 in MP4 works in modern players; switch to MKV if you need maximum compatibility.",
    cookiesActiveChip: "Cookies active",
    cookiesOffChip: "No cookies",
    manageCookies: "Manage",
    outputOptions: "Output & metadata",
    outputDir: "Output folder",
    filenameTemplate: "Filename template",
    embedMetadata: "Embed metadata",
    embedThumbnail: "Embed thumbnail",
    embedChapters: "Embed chapters",
    useAria2c: "Accelerate with aria2c",
    bestQuality: "Automatic best quality",
    bestQualityVideoDesc: "Best video + audio merged into selected container",
    bestQualityAudioDesc: "Best audio track converted to selected container",
    premiumBadge: "1080p Premium",
    premiumAudioBadge: "Premium",
    availableFormats: "Available formats",
    container: "Container",
    audioBitrate: "Audio bitrate",
    commandTemplates: "Quick templates",
    customArgs: "Extra yt-dlp arguments",
    customArgsPlaceholder: "--geo-bypass --no-playlist ...",
    cliPreview: "Command preview",
    cliPreviewLoading: "Generating command...",
    noFormatsFound: "No individual formats found; automatic best quality will be used.",
    enqueuedSuccess: "Added to download queue",
    startDownload: "Download",
    downloadAllMode: "Add playlist to queue",
  },
  queue: {
    title: "Download queue",
    concurrency: "Concurrent",
    clearFinished: "Clear finished",
    statusAll: "All",
    statusActive: "Active",
    statusPaused: "Paused",
    statusCompleted: "Completed",
    statusFailed: "Failed",
    labelQueued: "Queued",
    labelRunning: "Downloading",
    labelPaused: "Paused",
    labelCompleted: "Completed",
    labelFailed: "Failed",
    labelCancelled: "Cancelled",
    phaseMuxing: "Merging video & audio (ffmpeg)...",
    phaseConvertingAudio: "Converting audio (ffmpeg)...",
    phaseEmbedding: "Embedding metadata/subtitles...",
    pause: "Pause",
    resume: "Resume",
    showLog: "Show log",
    hideLog: "Hide log",
    noLogsYet: "Waiting for yt-dlp output...",
    emptyTitle: "Your queue is empty",
    emptyDesc: "Active, paused, and recent downloads will appear here in real time.",
    filterEmptyTitle: "No downloads match this filter",
    filterEmptyDesc: "Try another category or show all queued items.",
    showAllFilter: "Show all",
    goHome: "Go to Home",
    clearedCount: "items cleared",
    speed: "Speed",
    eta: "ETA",
  },
  history: {
    title: "History",
    searchPlaceholder: "Search by title or author...",
    clearAll: "Clear history",
    clearAllConfirm: "Clear all history entries? Files on your disk will not be deleted.",
    missingFile: "File missing",
    redownload: "Re-download",
    emptyTitle: "No downloads in history",
    emptyDesc: "Your completed downloads will show up here with quick actions to open or reveal files.",
    deleteTitle: "Delete from history",
    deleteDesc: "Remove this entry from history?",
    deleteAlsoFile: "Also delete file from disk",
    deletedToast: "History entry deleted",
    clearedToast: "History cleared",
  },
  templates: {
    title: "Command templates",
    subtitle: "Reuse yt-dlp flag presets in one click",
    newTemplate: "New template",
    editTemplate: "Edit template",
    nameLabel: "Name",
    namePlaceholder: "Lossless FLAC audio",
    shortcutLabel: "Shortcut badge",
    shortcutPlaceholder: "FLAC",
    descLabel: "Description",
    descPlaceholder: "Extracts FLAC audio with metadata and cover art",
    contentLabel: "yt-dlp arguments / command",
    contentPlaceholder: "-x --audio-format flac --embed-metadata --embed-thumbnail",
    extraArgsLabel: "Use as extra arguments",
    extraArgsDesc: "When enabled, appends flags to regular downloads; otherwise replaces command mode.",
    emptyTitle: "No templates yet",
    emptyDesc: "Create reusable shortcuts for your favorite yt-dlp workflows.",
    deleteTitle: "Delete template",
    deleteDesc: "Are you sure you want to delete this template?",
    savedToast: "Template saved",
    deletedToast: "Template deleted",
    modeExtraArgs: "Extra args",
    modeFullCommand: "Command",
  },
  settings: {
    title: "Settings",
    appearanceSection: "Appearance & language",
    languageLabel: "Language",
    themeModeLabel: "Theme",
    accentColorLabel: "Accent color",
    downloadsSection: "Downloads & files",
    downloadDirLabel: "Download folder",
    downloadDirDesc: "Default destination for saved videos and audio.",
    filenameTemplateLabel: "Filename template",
    filenameTemplateDesc: "Click any variable chip to append it.",
    maxConcurrentLabel: "Max concurrent downloads",
    maxConcurrentDesc: "Controls how many downloads run in parallel.",
    defaultVideoContainer: "Default video container",
    defaultAudioContainer: "Default audio container",
    useAria2cLabel: "aria2c acceleration",
    useAria2cDesc: "Uses parallel connections when aria2c is installed.",
    downloadEngineLabel: "Download engine",
    downloadEngineDesc: "Choose how streams and files are fetched. Auto uses native concurrent fragments for YouTube/streams and aria2c for direct links.",
    engineAuto: "Auto (recommended)",
    engineAutoDesc: "Uses native concurrent fragments for YouTube/streams and aria2c for direct links.",
    engineNative: "yt-dlp native",
    engineNativeDesc: "Always downloads using yt-dlp's built-in engine with concurrent fragments.",
    engineAria2c: "aria2c",
    engineAria2cDesc: "Forces parallel downloading with aria2c when installed.",
    concurrentFragmentsLabel: "Concurrent fragments",
    concurrentFragmentsDesc: "Parallel fragments per download (1–16) for HLS/DASH and YouTube streams.",
    minimizeToTrayLabel: "Minimize to system tray when closing with active downloads",
    minimizeToTrayDesc: "Keeps Clipo running in the background so ongoing downloads are not interrupted.",
    clipboardAutoDetectLabel: "Auto-detect clipboard links",
    clipboardAutoDetectDesc: "Shows a subtle prompt when returning to Clipo with a copied URL.",
    youtubePremiumExperimentalLabel: "Try unlocking 1080p Premium without account (experimental)",
    youtubePremiumExperimentalDesc: "Uses YouTube's experimental iOS client (HLS format 616) when no cookies are active. May return HTTP 403 on some videos; not needed when signed in with YouTube Premium cookies.",
    metadataSection: "Metadata & SponsorBlock",
    embedMetadataDesc: "Writes title, artist, and date tags into the file.",
    embedThumbnailDesc: "Embeds thumbnail artwork as cover image.",
    embedChaptersDesc: "Preserves video chapters when available.",
    sponsorblockDefaultLabel: "Default SponsorBlock categories",
    cookiesSection: "Cookies / Sessions",
    cookiesDesc: "Sign in using an isolated built-in browser inside Clipo to download member-only, private, or age-restricted videos.",
    useCookiesLabel: "Use cookies automatically",
    useCookiesDesc: "Attach the active cookie profile when extracting metadata (-J) and downloading (--cookies).",
    cookieLoginUrlLabel: "Sign-in URL",
    cookieProfileNameLabel: "Profile name",
    cookieProfileNamePlaceholder: "youtube-main",
    cookieOpenBrowserBtn: "Sign in to extract cookies",
    cookieBrowserActiveTitle: "Sign-in browser is open",
    cookieBrowserActiveDesc: "Once signed in, click Extract & save cookies.",
    cookieExtractSaveBtn: "Extract & save cookies",
    cookieCloseBrowserBtn: "Close browser",
    cookieClearSessionBtn: "Clear session",
    cookieSavedProfilesTitle: "Saved profiles",
    cookieNoProfiles: "No saved cookie profiles yet.",
    cookieCountLabel: "cookies",
    cookieActiveBadge: "Active",
    cookieActivateBtn: "Activate",
    cookieDeactivateBtn: "Deactivate",
    cookieTestBtn: "Test",
    cookieImportBtn: "Import cookies.txt",
    cookieExtractedToast: "Cookies extracted and saved in Netscape format",
    cookieImportedToast: "cookies.txt imported",
    cookieDeletedToast: "Cookie profile deleted",
    cookieSessionClearedToast: "Temporary browser session cleared",
    cookiePrivacyNote: "Privacy: cookie values are never printed, displayed, or written to download logs or crash.log.",
    cookiesFileLabel: "Active cookies.txt file",
    cookiesFilePlaceholder: "No file selected",
    cookiesBrowserLabel: "Or read from system browser",
    binariesSection: "Native binaries",
    binariesDesc: "Manage local yt-dlp, ffmpeg, ffprobe, and aria2c installations.",
    installUpdateAll: "Install / update all",
    install: "Install",
    update: "Update",
    colName: "Binary",
    colStatus: "Status",
    colVersion: "Version",
    colSource: "Source",
    colAction: "Action",
    statusInstalled: "Installed",
    statusMissing: "Missing",
    sourceLocal: "Local",
    sourceSystem: "System",
    sourceMissing: "Not found",
    binariesUpdatedToast: "Native binaries checked and updated",
    aboutSection: "About Clipo",
    aboutDesc: "Fast, modular Material 3 desktop media downloader powered by Tauri and Rust.",
    versionLabel: "Version",
    licenseLabel: "License",
    inspirationLabel: "Design inspiration",
    inspirationText: "Inspired by the design and workflow of deniscerri/ytdlnis (Material You).",
    savedToast: "Settings saved",
  },
  updates: {
    sectionTitle: "Updates",
    sectionDesc: "Check for official new Clipo releases directly from GitHub Releases.",
    currentVersionLabel: "Installed version",
    lastCheckedLabel: "Last checked",
    neverChecked: "Never",
    checkOnStartupLabel: "Check for updates on startup",
    checkOnStartupDesc: "When disabled, Clipo makes zero network requests when launching.",
    checkNowBtn: "Check for updates",
    checkingBtn: "Checking...",
    upToDateTitle: "You are already on the latest version",
    upToDateDesc: "Clipo matches the latest release published on GitHub.",
    availableTitle: "New update available",
    availableDesc: "A newer version is ready to install.",
    releaseNotesLabel: "Release notes",
    noReleaseNotes: "This release does not include detailed notes.",
    downloadAndInstallBtn: "Download & install update",
    openReleasePageBtn: "Open release page",
    viewOnGithubBtn: "View on GitHub",
    laterBtn: "Later",
    disableStartupBtn: "Don't check on startup",
    portableNotice: "Portable build detected: open the release page to download the latest ZIP archive.",
    sha256Badge: "SHA-256 verified",
    publishedLabel: "Published",
    stageDownloading: "Downloading installer...",
    stageVerifying: "Verifying SHA-256 checksum...",
    stageLaunching: "Launching installer...",
    stageCompleted: "Installer launched. Closing Clipo...",
    stageFailed: "Update failed.",
    errorTitle: "Could not check for updates",
    startupPromptTitle: "Check for updates on startup?",
    startupPromptDesc: "Clipo can automatically check GitHub Releases for a newer version whenever you open the app.",
    startupPromptYes: "Yes, check on startup",
    startupPromptNo: "No, I prefer to check manually",
    startupPromptHint: "You can change this preference anytime in Settings → Updates.",
    installerStartedToast: "Installer launched. Clipo will close to apply the update.",
    checkFailedToast: "Could not check for updates",
  },
};

export const DICTIONARY: Record<AppLanguage, Translations> = { es: ES, en: EN };

export function getTranslations(lang: AppLanguage): Translations {
  return DICTIONARY[lang] ?? ES;
}

export function getThemeLabel(mode: ThemeMode, t: Translations): string {
  return t.theme[mode];
}
