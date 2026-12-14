import { Activity as ActivityIcon, BarChart3, BookOpen, GalleryVerticalEnd, Home, Menu, Settings, Sparkles, TrendingUp, Upload } from "lucide-react";
import type { TranslationKey } from "../i18n/i18n";

export type NavItem = {
  to: string;
  label: TranslationKey;
  icon: typeof Home;
  /** Further paths that belong to this entry (the entry is shown active there). */
  also?: string[];
  /** The raised central CP entry of the bottom navigation. */
  center?: boolean;
};

/**
 * CP – Coach Peki main navigation (Phase 8.2): Home, Aktivität, CP, Feed, Ranking, Menü. Every older route
 * stays reachable: /import from Aktivität, /avatar and /progress from Home and Menü, /settings and /faq from
 * Menü. Labels are typed translation keys, so a label missing from the catalogs fails the type check.
 */
export const mobileNav: NavItem[] = [
  { to: "/", label: "Home", icon: Home },
  { to: "/activities", label: "Activity", icon: ActivityIcon, also: ["/import"] },
  { to: "/peki", label: "CP", icon: Home, center: true },
  { to: "/feed", label: "Feed", icon: GalleryVerticalEnd },
  { to: "/ranking", label: "Ranking", icon: BarChart3 },
  { to: "/menu", label: "Menu", icon: Menu, also: ["/settings", "/faq", "/avatar", "/progress"] },
];

/** Desktop sidebar: the six main entries plus direct links to every sub page. */
export const nav: NavItem[] = [
  { to: "/", label: "Home", icon: Home },
  { to: "/activities", label: "Activities", icon: ActivityIcon },
  { to: "/peki", label: "CP – Coach Peki", icon: Home, center: true },
  { to: "/feed", label: "Feed", icon: GalleryVerticalEnd },
  { to: "/ranking", label: "Ranking", icon: BarChart3 },
  { to: "/menu", label: "Menu", icon: Menu },
];
export const secondaryNav: NavItem[] = [
  { to: "/avatar", label: "Avatar", icon: Sparkles },
  { to: "/progress", label: "Progress", icon: TrendingUp },
  { to: "/import", label: "Import", icon: Upload },
  { to: "/faq", label: "FAQ & knowledge", icon: BookOpen },
  { to: "/settings", label: "Settings", icon: Settings },
];

/** Page title shown in the desktop top bar. */
export function pageTitleKey(pathname: string): TranslationKey {
  const path = pathname.replace(/\/+$/, "") || "/";
  return [...nav, ...secondaryNav].find((item) => item.to === path)?.label ?? "Home";
}

/** Whether a bottom-navigation entry is the active one for `pathname` (exactly one entry is active). */
export function isNavActive(item: NavItem, pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (item.to === "/") return path === "/" || !mobileNav.some((other) => other.to !== "/" && (path === other.to || other.also?.includes(path)));
  return path === item.to || Boolean(item.also?.includes(path));
}
