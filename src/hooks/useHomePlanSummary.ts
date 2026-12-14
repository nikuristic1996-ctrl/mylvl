import { useEffect, useState } from "react";
import { importChunk } from "../app/importChunk";
import type { HomePlanSummary } from "../features/peki/homePlanSummary";
import { useLanguage } from "../i18n/i18nProvider";
import { isCurrentSessionScope, type SessionScope } from "../state/sessionScope.ts";

export type HomePlanState = { status: "signed-out" | "loading" | "ready" | "error"; summary: HomePlanSummary | null };

/**
 * Next planned CP workout for the home page (read-only). The loader is code-split and only downloaded for a
 * signed-in user; results of an earlier sign-in are dropped (session scope, Phase 7.2b).
 */
export function useHomePlanSummary(scope: SessionScope): HomePlanState {
  const { locale } = useLanguage();
  const [state, setState] = useState<HomePlanState>({ status: scope.userId ? "loading" : "signed-out", summary: null });
  useEffect(() => {
    if (!scope.userId) { setState({ status: "signed-out", summary: null }); return; }
    let live = true;
    const owner = scope;
    setState({ status: "loading", summary: null });
    importChunk("homePlanSummary", () => import("../features/peki/homePlanSummary"))
      .then((module) => module.loadHomePlanSummary(owner, locale === "de-CH" ? "de" : "en"))
      .then((summary) => { if (live && isCurrentSessionScope(owner)) setState({ status: "ready", summary }); })
      .catch(() => { if (live && isCurrentSessionScope(owner)) setState({ status: "error", summary: null }); });
    return () => { live = false; };
  }, [scope.generation, locale]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
