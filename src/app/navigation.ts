import { Activity as ActivityIcon, Heart, Home, Menu, Settings, Sparkles, TrendingUp, Upload } from "lucide-react";
import type { TranslationKey } from "../i18n/i18n";

// Labels are typed translation keys, so a label missing from the catalogs fails the type check.
export const nav: Array<{ to: string; label: TranslationKey; icon: typeof Home }> = [
  { to: "/", label: "Overview", icon: Home },
  { to: "/avatar", label: "Avatar", icon: Sparkles },
  { to: "/activities", label: "Activities", icon: ActivityIcon },
  { to: "/peki", label: "PEKI", icon: Heart },
  { to: "/progress", label: "Progress", icon: TrendingUp },
  { to: "/import", label: "Import", icon: Upload },
  { to: "/settings", label: "Settings", icon: Settings },
];
export const mobileNav: Array<{ to: string; label: TranslationKey; icon: typeof Home }> = [
  { to: "/", label: "Home", icon: Home },
  { to: "/avatar", label: "Avatar", icon: Sparkles },
  { to: "/activities", label: "Activity", icon: ActivityIcon },
  { to: "/peki", label: "PEKI", icon: Heart },
  { to: "/import", label: "Import", icon: Upload },
  { to: "/settings", label: "Profile", icon: Menu },
];
