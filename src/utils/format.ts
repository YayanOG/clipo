import type { AppLanguage, MediaFormat } from "../types/ipc";

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatRelativeTime(iso: string, lang: AppLanguage): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  const abs = Math.abs(diffSec);

  const rtf = new Intl.RelativeTimeFormat(lang === "es" ? "es" : "en", {
    numeric: "auto",
  });

  if (abs < 60) return rtf.format(-diffSec, "second");
  if (abs < 3600) return rtf.format(-Math.round(diffSec / 60), "minute");
  if (abs < 86400) return rtf.format(-Math.round(diffSec / 3600), "hour");
  if (abs < 604800) return rtf.format(-Math.round(diffSec / 86400), "day");
  if (abs < 2592000) return rtf.format(-Math.round(diffSec / 604800), "week");
  return new Intl.DateTimeFormat(lang === "es" ? "es-ES" : "en-US", {
    dateStyle: "medium",
  }).format(date);
}

export function formatViewCount(
  count: number | null | undefined,
  lang: AppLanguage
): string {
  if (count == null || !Number.isFinite(count)) return "";
  return new Intl.NumberFormat(lang === "es" ? "es-ES" : "en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(count);
}

export function looksLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  if (/^https?:\/\/\S+/i.test(trimmed)) return true;
  if (/^(www\.)?(youtube\.com|youtu\.be|music\.youtube\.com|soundcloud\.com|vimeo\.com|twitch\.tv|tiktok\.com|x\.com|twitter\.com|instagram\.com|reddit\.com|bilibili\.com|dailymotion\.com|facebook\.com|fb\.watch|bandcamp\.com)\/\S+/i.test(trimmed)) {
    return true;
  }
  return false;
}

export function extractFirstUrl(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s<>"']+/i);
  return match ? match[0] : null;
}

export function shortCodec(codec: string | null | undefined): string {
  if (!codec || codec === "none") return "";
  const lower = codec.toLowerCase();
  if (lower.startsWith("av01") || lower.includes("av1")) return "AV1";
  if (lower.startsWith("vp09") || lower.startsWith("vp9")) return "VP9";
  if (lower.startsWith("vp08") || lower.startsWith("vp8")) return "VP8";
  if (lower.startsWith("avc1") || lower.includes("h264")) return "H.264";
  if (lower.startsWith("hev1") || lower.startsWith("hvc1") || lower.includes("hevc") || lower.includes("h265")) return "H.265";
  if (lower.startsWith("mp4a") || lower.includes("aac")) return "AAC";
  if (lower.includes("opus")) return "Opus";
  if (lower.includes("vorbis")) return "Vorbis";
  if (lower.includes("mp3")) return "MP3";
  if (lower.includes("flac")) return "FLAC";
  return codec.split(".")[0].toUpperCase();
}

export function getFormatSize(f: MediaFormat): number | null {
  return f.filesize ?? f.filesizeApprox ?? null;
}

export function getResolutionLabel(f: MediaFormat): string {
  if (f.height) return `${f.height}p`;
  if (f.resolution && f.resolution !== "audio only") return f.resolution;
  if (f.formatNote) return f.formatNote;
  return f.formatId;
}

export function isPremiumFormat(f: MediaFormat): boolean {
  return Boolean(f.isPremium) || /premium|enhanced/i.test(f.formatNote ?? "");
}

export function sortVideoFormats(formats: MediaFormat[]): MediaFormat[] {
  return formats
    .filter((f) => f.hasVideo)
    .slice()
    .sort((a, b) => {
      const hDiff = (b.height ?? 0) - (a.height ?? 0);
      if (hDiff !== 0) return hDiff;
      const premDiff = Number(isPremiumFormat(b)) - Number(isPremiumFormat(a));
      if (premDiff !== 0) return premDiff;
      const fpsDiff = (b.fps ?? 0) - (a.fps ?? 0);
      if (fpsDiff !== 0) return fpsDiff;
      const tbrDiff = (b.tbr ?? 0) - (a.tbr ?? 0);
      if (tbrDiff !== 0) return tbrDiff;
      return (getFormatSize(b) ?? 0) - (getFormatSize(a) ?? 0);
    });
}

export function sortAudioFormats(formats: MediaFormat[]): MediaFormat[] {
  return formats
    .filter((f) => f.hasAudio && !f.hasVideo)
    .slice()
    .sort((a, b) => {
      const langA = (a.language ?? "").toLowerCase();
      const langB = (b.language ?? "").toLowerCase();
      if (langA !== langB) {
        if (!langA) return 1;
        if (!langB) return -1;
        return langA.localeCompare(langB);
      }
      const premDiff = Number(isPremiumFormat(b)) - Number(isPremiumFormat(a));
      if (premDiff !== 0) return premDiff;
      const brDiff = (b.abr ?? b.tbr ?? 0) - (a.abr ?? a.tbr ?? 0);
      if (brDiff !== 0) return brDiff;
      return (getFormatSize(b) ?? 0) - (getFormatSize(a) ?? 0);
    });
}

export function getAudioLanguageKey(f: MediaFormat): string {
  const lang = f.language?.trim();
  if (lang && lang.toLowerCase() !== "none") {
    return lang.toLowerCase();
  }
  const note = f.formatNote?.trim();
  if (note) {
    const cleaned = note
      .replace(/,?\s*(DRC|low|medium|high|ultralow|tiny)/gi, "")
      .trim();
    if (cleaned) return cleaned.toLowerCase();
  }
  return "default";
}

export function getAudioLanguageLabel(f: MediaFormat, lang: AppLanguage): string {
  const rawLang = f.language?.trim();
  if (rawLang && rawLang.toLowerCase() !== "none") {
    try {
      const dn = new Intl.DisplayNames([lang === "es" ? "es" : "en"], {
        type: "language",
      });
      const display = dn.of(rawLang);
      if (display) return display;
    } catch {
      return rawLang.toUpperCase();
    }
    return rawLang.toUpperCase();
  }
  const note = f.formatNote?.trim();
  if (note) return note;
  return lang === "es" ? "Original" : "Original";
}

/**
 * Selects the highest-bitrate stream per detected audio language/dub.
 * Excludes DRC variants when a non-DRC stream exists for the same language.
 */
export function pickBestStreamPerLanguage(audioFormats: MediaFormat[]): string[] {
  const bestByLang = new Map<string, MediaFormat>();
  for (const f of audioFormats) {
    const key = getAudioLanguageKey(f);
    const current = bestByLang.get(key);
    if (!current) {
      bestByLang.set(key, f);
      continue;
    }
    const fIsDrc = f.formatId.toLowerCase().includes("drc");
    const cIsDrc = current.formatId.toLowerCase().includes("drc");
    if (cIsDrc && !fIsDrc) {
      bestByLang.set(key, f);
      continue;
    }
    if (fIsDrc && !cIsDrc) continue;
    const fBr = f.abr ?? f.tbr ?? 0;
    const cBr = current.abr ?? current.tbr ?? 0;
    if (fBr > cBr) {
      bestByLang.set(key, f);
    }
  }
  return Array.from(bestByLang.values()).map((f) => f.formatId);
}

export function hasDistinctAudioLanguages(audioFormats: MediaFormat[]): boolean {
  const keys = new Set(audioFormats.map(getAudioLanguageKey));
  return keys.size > 1;
}

export interface ContainerCompatibilityInfo {
  needsAudioRecode: boolean;
  reason: "opus_in_mp4" | "vorbis_in_mp4" | "vp9_in_mp4" | "ok";
  warnSubsInWebm: boolean;
}

export function checkContainerCompatibility(
  container: string,
  videoFormat: MediaFormat | null,
  selectedAudioFormats: MediaFormat[],
  embedSubs: boolean
): ContainerCompatibilityInfo {
  const cont = container.toLowerCase();
  const isMp4Like = cont === "mp4" || cont === "mov";
  const hasOpus = selectedAudioFormats.some((a) =>
    (a.acodec ?? "").toLowerCase().includes("opus")
  );
  const hasVorbis = selectedAudioFormats.some((a) =>
    (a.acodec ?? "").toLowerCase().includes("vorbis")
  );
  const hasVp9 = (videoFormat?.vcodec ?? "").toLowerCase().includes("vp");

  let needsAudioRecode = false;
  let reason: ContainerCompatibilityInfo["reason"] = "ok";

  if (isMp4Like) {
    if (hasOpus) {
      needsAudioRecode = true;
      reason = "opus_in_mp4";
    } else if (hasVorbis) {
      needsAudioRecode = true;
      reason = "vorbis_in_mp4";
    } else if (hasVp9) {
      reason = "vp9_in_mp4";
    }
  }

  return {
    needsAudioRecode,
    reason,
    warnSubsInWebm: cont === "webm" && embedSubs,
  };
}

export function compressIndicesToRanges(indices: number[]): string {
  if (indices.length === 0) return "";
  const sorted = Array.from(new Set(indices)).sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      parts.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(",");
}

export function parsePlaylistSelection(raw: string, maxCount: number): number[] {
  const result = new Set<number>();
  if (!raw.trim()) return [];
  const tokens = raw.split(",");
  for (const token of tokens) {
    const part = token.trim();
    if (!part) continue;
    const range = part.split("-");
    if (range.length === 2) {
      const a = Number.parseInt(range[0].trim(), 10);
      const b = Number.parseInt(range[1].trim(), 10);
      if (!Number.isNaN(a) && !Number.isNaN(b)) {
        const lo = Math.max(1, Math.min(a, b));
        const hi = Math.min(maxCount || 10000, Math.max(a, b));
        for (let i = lo; i <= hi; i += 1) result.add(i);
      }
    } else {
      const n = Number.parseInt(part, 10);
      if (!Number.isNaN(n) && n >= 1 && (maxCount === 0 || n <= maxCount)) {
        result.add(n);
      }
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

export function buildErrorMessage(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}
