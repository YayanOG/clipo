import { useCallback, useEffect, useState } from "react";
import type {
  AppSettings,
  CookieBrowserStatus,
  CookieProfileInfo,
  CookieTestResult,
} from "../types/ipc";
import type { Translations } from "../i18n/translations";
import {
  activateCookieProfile,
  clearCookieBrowserSession,
  closeCookieBrowser,
  deleteCookieProfile,
  extractCookieBrowserSession,
  getCookieBrowserStatus,
  importCookieProfile,
  isTauriRuntime,
  listCookieProfiles,
  openCookieBrowser,
  pickFile,
  testCookieProfile,
} from "../services/tauri";
import { buildErrorMessage } from "../utils/format";
import { Icon } from "./Icon";

interface CookieAuthPanelProps {
  settings: AppSettings;
  t: Translations;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onNotify: (message: string, tone: "info" | "success" | "error") => void;
}

const QUICK_SITES = [
  { label: "Google Accounts", url: "https://accounts.google.com" },
  { label: "YouTube", url: "https://www.youtube.com" },
  { label: "YouTube Music", url: "https://music.youtube.com" },
];

const BROWSER_OPTIONS = [
  { value: "", label: "None" },
  { value: "chrome", label: "Google Chrome" },
  { value: "edge", label: "Microsoft Edge" },
  { value: "firefox", label: "Mozilla Firefox" },
  { value: "brave", label: "Brave" },
];

export function CookieAuthPanel({
  settings,
  t,
  onUpdateSettings,
  onNotify,
}: CookieAuthPanelProps) {
  const [loginUrl, setLoginUrl] = useState("https://accounts.google.com");
  const [profileName, setProfileName] = useState("youtube-main");
  const [browserStatus, setBrowserStatus] = useState<CookieBrowserStatus>({
    open: false,
    currentUrl: null,
    profileDir: "",
  });
  const [profiles, setProfiles] = useState<CookieProfileInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [testingProfile, setTestingProfile] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<CookieTestResult | null>(null);

  const refreshState = useCallback(async () => {
    try {
      const [status, list] = await Promise.all([
        getCookieBrowserStatus(),
        listCookieProfiles(),
      ]);
      setBrowserStatus(status);
      setProfiles(list);
    } catch {
      // Ignore refresh failures in browser preview
    }
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState, settings.cookiesFile]);

  // Poll browser status lightly while open so UI updates if user closes the WebView2 window manually
  useEffect(() => {
    if (!browserStatus.open || !isTauriRuntime()) return;
    const id = window.setInterval(() => {
      void getCookieBrowserStatus().then(setBrowserStatus).catch(() => {});
    }, 2000);
    return () => window.clearInterval(id);
  }, [browserStatus.open]);

  const handleOpenBrowser = async (targetUrl?: string) => {
    if (!isTauriRuntime()) {
      onNotify(t.common.browserPreviewNotice, "info");
      return;
    }
    const url = (targetUrl ?? loginUrl).trim();
    if (!url) return;
    setLoginUrl(url);
    setBusy(true);
    try {
      const status = await openCookieBrowser(url);
      setBrowserStatus(status);
    } catch (err) {
      onNotify(buildErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleExtractCookies = async () => {
    if (!isTauriRuntime()) {
      onNotify(t.common.browserPreviewNotice, "info");
      return;
    }
    setBusy(true);
    try {
      const info = await extractCookieBrowserSession(
        profileName.trim() || "default",
        false,
        true
      );
      onUpdateSettings({ cookiesFile: info.filePath, useCookies: true });
      await refreshState();
      onNotify(t.settings.cookieExtractedToast, "success");
    } catch (err) {
      onNotify(buildErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleCloseBrowser = async () => {
    setBusy(true);
    try {
      await closeCookieBrowser();
      await refreshState();
    } catch (err) {
      onNotify(buildErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleClearSession = async () => {
    if (!isTauriRuntime()) return;
    setBusy(true);
    try {
      await clearCookieBrowserSession();
      await refreshState();
      onNotify(t.settings.cookieSessionClearedToast, "info");
    } catch (err) {
      onNotify(buildErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleImportManual = async () => {
    if (!isTauriRuntime()) {
      onNotify(t.common.browserPreviewNotice, "info");
      return;
    }
    const file = await pickFile([{ name: "Cookies TXT", extensions: ["txt"] }]);
    if (!file) return;
    setBusy(true);
    try {
      const info = await importCookieProfile(file, null, true);
      onUpdateSettings({ cookiesFile: info.filePath, useCookies: true });
      await refreshState();
      onNotify(t.settings.cookieImportedToast, "success");
    } catch (err) {
      onNotify(buildErrorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleActivateProfile = async (name: string | null) => {
    if (!isTauriRuntime()) return;
    try {
      const updated = await activateCookieProfile(name);
      onUpdateSettings({
        cookiesFile: updated.cookiesFile,
        useCookies: updated.useCookies,
      });
      await refreshState();
    } catch (err) {
      onNotify(buildErrorMessage(err), "error");
    }
  };

  const handleDeleteProfile = async (name: string) => {
    if (!isTauriRuntime()) return;
    try {
      await deleteCookieProfile(name);
      await refreshState();
      onNotify(t.settings.cookieDeletedToast, "info");
    } catch (err) {
      onNotify(buildErrorMessage(err), "error");
    }
  };

  const handleTestProfile = async (name: string) => {
    if (!isTauriRuntime()) return;
    setTestingProfile(name);
    setTestResult(null);
    try {
      const res = await testCookieProfile(name);
      setTestResult(res);
      onNotify(res.message, res.ok ? "success" : "error");
    } catch (err) {
      onNotify(buildErrorMessage(err), "error");
    } finally {
      setTestingProfile(null);
    }
  };

  return (
    <section
      id="cookies-section"
      className="rounded-[28px] bg-surface-container border border-outline-variant/55 p-5 sm:p-6 space-y-5 scroll-mt-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Icon name="cookie" filled size={22} className="text-primary mt-0.5" />
          <div>
            <h2 className="text-base sm:text-lg font-bold">
              {t.settings.cookiesSection}
            </h2>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              {t.settings.cookiesDesc}
            </p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-full bg-surface-container-low border border-outline-variant/50 text-xs font-semibold cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            checked={settings.useCookies}
            onChange={(e) => onUpdateSettings({ useCookies: e.target.checked })}
            className="w-4 h-4 rounded"
          />
          <span>{t.settings.useCookiesLabel}</span>
        </label>
      </div>

      {/* Quick Login Site Chips + URL + Profile + Launch Button */}
      <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/45 space-y-3.5">
        <div className="flex flex-wrap gap-1.5">
          {QUICK_SITES.map((site) => (
            <button
              key={site.url}
              type="button"
              onClick={() => {
                setLoginUrl(site.url);
                if (site.url.includes("music.youtube")) {
                  setProfileName("yt-music");
                } else if (site.url.includes("youtube")) {
                  setProfileName("youtube-main");
                }
              }}
              className={`h-8 px-3 rounded-full text-xs font-semibold border transition-colors ${
                loginUrl === site.url
                  ? "bg-secondary-container text-on-secondary-container border-primary/40"
                  : "bg-surface-container text-on-surface-variant border-outline-variant/55 hover:text-on-surface"
              }`}
            >
              {site.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_200px] gap-2.5">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-on-surface-variant">
              {t.settings.cookieLoginUrlLabel}
            </span>
            <input
              type="url"
              value={loginUrl}
              onChange={(e) => setLoginUrl(e.target.value)}
              placeholder="https://accounts.google.com"
              className="w-full h-10 px-3 rounded-xl bg-surface-container border border-outline-variant/60 text-xs font-mono focus:border-primary focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-on-surface-variant">
              {t.settings.cookieProfileNameLabel}
            </span>
            <input
              type="text"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              placeholder={t.settings.cookieProfileNamePlaceholder}
              className="w-full h-10 px-3 rounded-xl bg-surface-container border border-outline-variant/60 text-xs font-mono focus:border-primary focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleOpenBrowser()}
            className="h-10 px-4 rounded-full bg-primary text-on-primary text-xs sm:text-sm font-bold inline-flex items-center gap-2 hover:brightness-105 disabled:opacity-60 transition-all"
          >
            <Icon name="open_in_new" size={17} />
            <span>{t.settings.cookieOpenBrowserBtn}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleImportManual()}
            className="h-10 px-4 rounded-full bg-surface-container-highest text-on-surface text-xs font-semibold inline-flex items-center gap-1.5 hover:brightness-95 disabled:opacity-60 transition-all"
          >
            <Icon name="upload_file" size={17} />
            <span>{t.settings.cookieImportBtn}</span>
          </button>
        </div>
      </div>

      {/* Active WebView2 Browser Bar */}
      {browserStatus.open && (
        <div className="p-4 rounded-2xl bg-primary-container/50 border border-primary/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="text-sm font-bold text-on-primary-container flex items-center gap-2">
              <Icon name="language" size={18} />
              <span>{t.settings.cookieBrowserActiveTitle}</span>
            </div>
            <p className="text-xs text-on-primary-container/85">
              {t.settings.cookieBrowserActiveDesc}
            </p>
            {browserStatus.currentUrl && (
              <p className="text-[11px] font-mono text-on-primary-container/75 truncate">
                {browserStatus.currentUrl}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExtractCookies()}
              className="h-9 px-4 rounded-full bg-primary text-on-primary text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Icon name="download" size={16} />
              <span>{t.settings.cookieExtractSaveBtn}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCloseBrowser()}
              className="h-9 px-3 rounded-full bg-surface-container text-on-surface text-xs font-semibold disabled:opacity-60"
            >
              {t.settings.cookieCloseBrowserBtn}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleClearSession()}
              className="h-9 px-3 rounded-full bg-error-container text-on-error-container text-xs font-semibold disabled:opacity-60"
            >
              {t.settings.cookieClearSessionBtn}
            </button>
          </div>
        </div>
      )}

      {/* Saved Cookie Profiles List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">
            {t.settings.cookieSavedProfilesTitle}
          </h3>
          {profiles.length > 0 && (
            <span className="text-[11px] font-mono text-on-surface-variant">
              {profiles.length}
            </span>
          )}
        </div>

        {profiles.length === 0 ? (
          <div className="rounded-2xl bg-surface-container-low border border-dashed border-outline-variant/60 p-4 text-xs text-on-surface-variant">
            {t.settings.cookieNoProfiles}
          </div>
        ) : (
          <div className="space-y-2">
            {profiles.map((p) => (
              <div
                key={p.name}
                className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  p.active && settings.useCookies
                    ? "bg-primary-container/25 border-primary/45"
                    : "bg-surface-container-low border-outline-variant/45"
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold font-mono text-on-surface">
                      {p.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-surface-container-highest text-[10px] font-semibold text-on-surface-variant">
                      {p.cookieCount} {t.settings.cookieCountLabel}
                    </span>
                    {p.active && settings.useCookies && (
                      <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold">
                        {t.settings.cookieActiveBadge}
                      </span>
                    )}
                  </div>
                  {p.domains.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {p.domains.slice(0, 6).map((d) => (
                        <span
                          key={d}
                          className="px-1.5 py-0.5 rounded bg-surface-container text-[10px] font-mono text-on-surface-variant"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void handleActivateProfile(
                        p.active && settings.useCookies ? null : p.name
                      )
                    }
                    className={`h-8 px-3 rounded-full text-xs font-semibold transition-colors ${
                      p.active && settings.useCookies
                        ? "bg-surface-container-highest text-on-surface"
                        : "bg-primary-container text-on-primary-container"
                    }`}
                  >
                    {p.active && settings.useCookies
                      ? t.settings.cookieDeactivateBtn
                      : t.settings.cookieActivateBtn}
                  </button>
                  <button
                    type="button"
                    disabled={testingProfile === p.name}
                    onClick={() => void handleTestProfile(p.name)}
                    className="h-8 px-3 rounded-full bg-surface-container-highest hover:bg-secondary-container text-xs font-semibold disabled:opacity-50"
                  >
                    {testingProfile === p.name
                      ? t.common.loading
                      : t.settings.cookieTestBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteProfile(p.name)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-on-error-container transition-colors"
                    aria-label={t.common.delete}
                    title={t.common.delete}
                  >
                    <Icon name="delete" size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {testResult && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs font-medium ${
              testResult.ok
                ? "bg-[var(--md-sys-color-ok-container)] text-[var(--md-sys-color-on-ok-container)]"
                : "bg-error-container text-on-error-container"
            }`}
          >
            <strong className="font-mono">{testResult.profileName}:</strong>{" "}
            {testResult.message}
          </div>
        )}
      </div>

      {/* System Browser Fallback + Privacy Note */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-on-surface-variant">
            {t.settings.cookiesBrowserLabel}
          </span>
          <select
            value={settings.cookiesFromBrowser || ""}
            onChange={(e) =>
              onUpdateSettings({
                cookiesFromBrowser: e.target.value || null,
              })
            }
            className="w-full h-10 px-3 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm focus:border-primary focus:outline-none"
          >
            {BROWSER_OPTIONS.map((b) => (
              <option key={b.value || "none"} value={b.value}>
                {b.value === "" ? t.common.none : b.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-[11px] text-on-surface-variant leading-relaxed">
          <Icon name="verified_user" size={16} className="text-primary shrink-0 mt-0.5" />
          <span>{t.settings.cookiePrivacyNote}</span>
        </div>
      </div>
    </section>
  );
}
