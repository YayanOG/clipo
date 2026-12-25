import type { ReactNode } from "react";
import type { AppLanguage, ThemeMode } from "../types/ipc";
import type { Translations } from "../i18n/translations";
import { ClipoLogo } from "./ClipoLogo";
import { Icon } from "./Icon";

export type NavTab = "home" | "queue" | "history" | "templates" | "settings";

interface NavShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  expanded: boolean;
  onToggleExpand: () => void;
  activeQueueCount: number;
  appVersion: string;
  cookiesActive: boolean;
  onOpenCookies: () => void;
  language: AppLanguage;
  onToggleLanguage: () => void;
  themeMode: ThemeMode;
  onCycleTheme: () => void;
  onPasteLink: () => void;
  t: Translations;
  children: ReactNode;
}

interface NavItemDef {
  id: NavTab;
  icon: string;
  label: string;
  badge?: number;
}

function getThemeIcon(mode: ThemeMode): string {
  switch (mode) {
    case "light":
      return "light_mode";
    case "dark":
      return "dark_mode";
    case "amoled":
      return "contrast";
    default:
      return "brightness_auto";
  }
}

export function NavShell({
  activeTab,
  onSelectTab,
  expanded,
  onToggleExpand,
  activeQueueCount,
  appVersion,
  cookiesActive,
  onOpenCookies,
  language,
  onToggleLanguage,
  themeMode,
  onCycleTheme,
  onPasteLink,
  t,
  children,
}: NavShellProps) {
  const navItems: NavItemDef[] = [
    { id: "home", icon: "home", label: t.nav.home },
    {
      id: "queue",
      icon: "downloading",
      label: t.nav.queue,
      badge: activeQueueCount > 0 ? activeQueueCount : undefined,
    },
    { id: "history", icon: "history", label: t.nav.history },
    { id: "templates", icon: "terminal", label: t.nav.templates },
    { id: "settings", icon: "settings", label: t.nav.settings },
  ];

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label ?? t.appName;

  return (
    <div className="min-h-dvh h-dvh flex flex-col sm:flex-row bg-background text-on-surface overflow-hidden">
      {/* Navigation Rail (Tablet 640-1024px) & Expandable Rail (Desktop >1024px) */}
      <aside
        className={`hidden sm:flex flex-col shrink-0 bg-surface-container-low border-r border-outline-variant/60 transition-[width] duration-200 ease-out select-none ${
          expanded ? "lg:w-[240px] w-[80px]" : "w-[80px]"
        }`}
        aria-label="Primary navigation"
      >
        {/* Rail Header: Logo + Desktop expand toggle */}
        <div
          className={`flex items-center h-16 px-4 shrink-0 ${
            expanded ? "lg:justify-between justify-center" : "justify-center"
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectTab("home")}
            className="flex items-center gap-3 rounded-2xl p-1 focus-visible:outline-primary"
            aria-label={t.appName}
          >
            <ClipoLogo size={34} className="shrink-0" />
            <span
              className={`font-bold text-lg tracking-tight text-on-surface hidden ${
                expanded ? "lg:inline" : ""
              }`}
            >
              {t.appName}
            </span>
          </button>

          {expanded && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-full text-on-surface-variant hover:bg-surface-container-high transition-colors"
              title={t.nav.collapseNav}
              aria-label={t.nav.collapseNav}
            >
              <Icon name="menu_open" size={20} />
            </button>
          )}
        </div>

        {/* Collapse button when compact on desktop */}
        {!expanded && (
          <div className="hidden lg:flex justify-center mb-1">
            <button
              type="button"
              onClick={onToggleExpand}
              className="inline-flex items-center justify-center w-10 h-10 rounded-full text-on-surface-variant hover:bg-surface-container-high transition-colors"
              title={t.nav.expandNav}
              aria-label={t.nav.expandNav}
            >
              <Icon name="menu" size={20} />
            </button>
          </div>
        )}

        {/* Primary FAB */}
        <div className={`px-3 pt-2 pb-4 ${expanded ? "lg:px-4" : ""}`}>
          <button
            type="button"
            onClick={onPasteLink}
            className={`w-full h-14 flex items-center justify-center gap-3 rounded-[16px] bg-primary-container text-on-primary-container font-semibold shadow-sm hover:brightness-95 active:scale-[0.98] transition-all ${
              expanded ? "lg:justify-start lg:px-4" : ""
            }`}
            title={t.common.pasteLink}
            aria-label={t.common.pasteLink}
          >
            <Icon name="content_paste_go" size={22} />
            <span
              className={`hidden whitespace-nowrap truncate text-sm ${
                expanded ? "lg:inline" : ""
              }`}
            >
              {t.common.pasteLink}
            </span>
          </button>
        </div>

        {/* Nav items */}
        <nav className="flex-1 flex flex-col gap-1.5 px-2.5 overflow-y-auto no-scrollbar">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`group flex flex-col items-center gap-1 py-1.5 rounded-2xl transition-colors ${
                  expanded
                    ? "lg:flex-row lg:gap-3 lg:px-4 lg:py-2.5 lg:rounded-full"
                    : ""
                } ${
                  expanded && isActive
                    ? "lg:bg-secondary-container lg:text-on-secondary-container"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
                aria-current={isActive ? "page" : undefined}
              >
                <span
                  className={`relative flex items-center justify-center w-14 h-8 rounded-full transition-colors ${
                    expanded ? "lg:w-auto lg:h-auto lg:bg-transparent" : ""
                  } ${
                    isActive
                      ? "bg-secondary-container text-on-secondary-container"
                      : "group-hover:bg-surface-container-high"
                  }`}
                >
                  <Icon name={item.icon} filled={isActive} size={22} />
                  {item.badge !== undefined && (
                    <span
                      className={`absolute -top-0.5 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-primary text-on-primary text-[10px] font-bold flex items-center justify-center shadow-sm ${
                        expanded ? "lg:hidden" : ""
                      }`}
                    >
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`text-[11px] font-medium leading-tight truncate max-w-full ${
                    expanded
                      ? "lg:text-sm lg:font-semibold lg:flex-1 lg:text-left"
                      : ""
                  } ${isActive ? "text-on-surface font-semibold" : ""}`}
                >
                  {item.label}
                </span>
                {expanded && item.badge !== undefined && (
                  <span className="hidden lg:inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-primary text-on-primary text-[11px] font-bold">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Rail Version Badge + Quick Cookies shortcut */}
        <div
          className={`p-3 flex items-center gap-2 border-t border-outline-variant/40 ${
            expanded ? "lg:justify-between justify-center" : "justify-center"
          }`}
        >
          <span
            className="inline-flex items-center px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-[11px] font-mono font-semibold border border-outline-variant/40"
            title={`${t.appName} v${appVersion}`}
          >
            v{appVersion}
          </span>
          {expanded && (
            <button
              type="button"
              onClick={onOpenCookies}
              className={`hidden lg:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[11px] font-semibold border transition-colors ${
                cookiesActive
                  ? "bg-primary-container text-on-primary-container border-primary/40"
                  : "bg-surface-container-high text-on-surface-variant border-outline-variant/40 hover:text-on-surface"
              }`}
              title={t.settings.cookiesSection}
            >
              <Icon name="cookie" filled={cookiesActive} size={14} />
              <span>Cookies</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* Compact Top App Bar */}
        <header className="h-14 sm:h-16 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0 bg-background/90 backdrop-blur-md border-b border-outline-variant/40">
          <div className="flex items-center gap-3 min-w-0">
            <ClipoLogo size={30} className="sm:hidden shrink-0" />
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-on-surface truncate leading-tight">
                {activeTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Quick ES / EN toggle pill */}
            <button
              type="button"
              onClick={onToggleLanguage}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-surface-container-high border border-outline-variant/60 text-xs font-bold text-on-surface hover:bg-surface-container-highest transition-colors"
              title={language === "es" ? "Switch to English" : "Cambiar a Español"}
              aria-label={language === "es" ? "Switch to English" : "Cambiar a Español"}
            >
              <span className={language === "es" ? "text-primary" : "text-on-surface-variant"}>
                ES
              </span>
              <span className="text-outline-variant">/</span>
              <span className={language === "en" ? "text-primary" : "text-on-surface-variant"}>
                EN
              </span>
            </button>

            {/* Quick Theme toggle */}
            <button
              type="button"
              onClick={onCycleTheme}
              className="inline-flex items-center justify-center h-8 w-8 sm:w-auto sm:px-3 gap-1.5 rounded-full bg-surface-container-high border border-outline-variant/60 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-highest transition-colors"
              title={`${t.common.toggleTheme}: ${t.theme[themeMode]}`}
              aria-label={`${t.common.toggleTheme}: ${t.theme[themeMode]}`}
            >
              <Icon name={getThemeIcon(themeMode)} size={18} />
              <span className="hidden md:inline text-xs font-semibold">
                {t.theme[themeMode]}
              </span>
            </button>
          </div>
        </header>

        {/* Scrollable View Body */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden pb-36 sm:pb-8">
          <div className="w-full max-w-[1380px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Floating Action Button (Paste link) */}
      <button
        type="button"
        onClick={onPasteLink}
        className="sm:hidden fixed right-4 bottom-24 z-30 h-14 px-4 rounded-[16px] bg-primary-container text-on-primary-container shadow-lg flex items-center gap-2 font-semibold text-sm active:scale-95 transition-transform"
        aria-label={t.common.pasteLink}
      >
        <Icon name="content_paste_go" size={22} />
        <span>{t.common.pasteLink}</span>
      </button>

      {/* Mobile Bottom Navigation Bar (<640px) — Android YTDLnis identical */}
      <nav
        className="sm:hidden fixed bottom-0 left-0 right-0 z-30 h-20 bg-surface-container border-t border-outline-variant/50 flex items-center justify-around px-1 pb-safe"
        aria-label="Primary navigation"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className="flex flex-col items-center justify-center gap-1 flex-1 min-w-0 py-1.5"
              aria-current={isActive ? "page" : undefined}
            >
              <span
                className={`relative flex items-center justify-center w-16 h-8 rounded-full transition-colors ${
                  isActive
                    ? "bg-secondary-container text-on-secondary-container"
                    : "text-on-surface-variant"
                }`}
              >
                <Icon name={item.icon} filled={isActive} size={22} />
                {item.badge !== undefined && (
                  <span className="absolute -top-0.5 right-1 min-w-[16px] h-4 px-1 rounded-full bg-primary text-on-primary text-[10px] font-bold flex items-center justify-center">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </span>
              <span
                className={`text-[11px] leading-none truncate max-w-full ${
                  isActive
                    ? "text-on-surface font-semibold"
                    : "text-on-surface-variant font-medium"
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
