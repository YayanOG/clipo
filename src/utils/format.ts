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

export function sortVideoFormats(formats: MediaFormat[]): MediaFormat[] {
  return formats
    .filter((f) => f.hasVideo)
    .slice()
    .sort((a, b) => {
      const hDiff = (b.height ?? 0) - (a.height ?? 0);
      if (hDiff !== 0) return hDiff;
      const fpsDiff = (b.fps ?? 0) - (a.fps ?? 0);
      if (fpsDiff !== 0) return fpsDiff;
      const sizeDiff = (getFormatSize(b) ?? 0) - (getFormatSize(a) ?? 0);
      if (sizeDiff !== 0) return sizeDiff;
      return (b.tbr ?? 0) - (a.tbr ?? 0);
    });
}

export function sortAudioFormats(formats: MediaFormat[]): MediaFormat[] {
  return formats
    .filter((f) => f.hasAudio && !f.hasVideo)
    .slice()
    .sort((a, b) => {
      const brDiff = (b.abr ?? b.tbr ?? 0) - (a.abr ?? a.tbr ?? 0);
      if (brDiff !== 0) return brDiff;
      return (getFormatSize(b) ?? 0) - (getFormatSize(a) ?? 0);
    });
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
