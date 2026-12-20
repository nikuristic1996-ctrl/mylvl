import { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, Shield, XCircle, Zap } from "lucide-react";
import { CpButton } from "../../components/cp/ui";
import { t, tSafe, tFormat, formatLocaleDate, formatLocaleNumber, formatMeasure, formatDurationClock, type TranslationKey } from "../../i18n/i18n";

export type AwardPreviewItem = {
  providerActivityId?: string;
  selectable?: boolean;
  date: string;
  type: string;
  distanceKm: number;
  durationMinutes: number;
  estimatedXp: number;
  reason: string;
};
export type AwardPreview = {
  activities: AwardPreviewItem[];
  summary: { eligibleCount: number; estimatedXp: number; historyOnly: number; duplicates: number };
};
export type AwardOutcome = "awarded" | "skipped" | "failed" | "not_attempted";
export type AwardResultItem = { providerActivityId: string; outcome: AwardOutcome; xp: number; reason: string | null };
export type AwardBatchResponse = { results: AwardResultItem[] };

/** The server accepts at most this many provider ids per confirmation request. */
export const AWARD_REQUEST_CHUNK = 100;

const REASON_LABEL: Record<string, TranslationKey> = {
  eligible: "Eligible",
  pending: "Booking pending",
  awarded: "Already booked",
  already_awarded: "Already booked",
  duplicate_suppressed: "Paid via screenshot",
  duplicate_review: "Possible duplicate",
  requires_review: "Review needed",
  awaiting_data: "Waiting for data",
  pre_registration: "Before registration",
  unsupported: "Activity type earns no Garmin EXP",
  ineligible: "Not eligible under the EXP rules",
  not_found: "No longer in the preview",
  before_activation: "Before automatic activation",
  sync_in_progress: "Sync in progress, try again",
  storage_error: "Storage error, try again",
  stopped_after_errors: "Not attempted after repeated errors",
  not_awardable: "Not eligible under the EXP rules",
};
export function awardReasonLabel(reason: string | null | undefined): string {
  if (!reason) return t("Not eligible under the EXP rules");
  const key = REASON_LABEL[reason];
  return key ? t(key) : t("Not eligible under the EXP rules");
}

export function isSelectable(item: AwardPreviewItem) {
  return Boolean(item.providerActivityId) && (item.selectable ?? (item.reason === "eligible" || item.reason === "pending"));
}

export function chunkIds(ids: string[], size = AWARD_REQUEST_CHUNK): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
  return chunks;
}

function describe(item: AwardPreviewItem) {
  return `${formatLocaleDate(item.date)} · ${tSafe(item.type)} · ${formatMeasure(item.distanceKm)} km · ${formatDurationClock(item.durationMinutes)}`;
}

/**
 * Selection of historical Garmin activities for a confirmed EXP booking. Shows only server estimates, never
 * sends EXP values: `submit` receives provider ids only and the server re-checks every activity before booking.
 */
export function GarminHistoryAwards({ preview, enabled, busy, submit }: {
  preview: AwardPreview;
  enabled: boolean;
  busy: boolean;
  /** Books the given ids (already chunked by the caller of this function); returns null when it was abandoned. */
  submit: (ids: string[]) => Promise<AwardResultItem[] | null>;
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [results, setResults] = useState<AwardResultItem[] | null>(null);
  // Activities booked or permanently skipped in this view leave the selection; failed ones stay selectable.
  const settled = useMemo(() => new Map((results ?? []).filter((item) => item.outcome === "awarded" || item.outcome === "skipped")
    .map((item) => [item.providerActivityId, item.outcome === "awarded" ? "already_awarded" : item.reason ?? "ineligible"])), [results]);
  const items = useMemo(() => preview.activities.map((item) => item.providerActivityId && settled.has(item.providerActivityId)
    ? { ...item, selectable: false, reason: settled.get(item.providerActivityId)!, estimatedXp: 0 } : item), [preview, settled]);
  const selectable = items.filter(isSelectable);
  const excluded = items.filter((item) => !isSelectable(item));

  const selectedItems = selectable.filter((item) => selected.has(item.providerActivityId!));
  const selectedXp = selectedItems.reduce((sum, item) => sum + item.estimatedXp, 0);
  const allSelected = selectable.length > 0 && selectedItems.length === selectable.length;
  const byId = new Map(preview.activities.filter((item) => item.providerActivityId).map((item) => [item.providerActivityId!, item]));

  const toggle = (id: string) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(selectable.map((item) => item.providerActivityId!)));

  const book = async () => {
    setConfirming(false);
    const ids = selectedItems.map((item) => item.providerActivityId!);
    const outcome = await submit(ids);
    if (outcome) { setResults(outcome); setSelected(new Set()); }
  };

  const booked = results?.filter((item) => item.outcome === "awarded") ?? [];
  const skipped = results?.filter((item) => item.outcome === "skipped") ?? [];
  const failedItems = results?.filter((item) => item.outcome === "failed" || item.outcome === "not_attempted") ?? [];
  const bookedXp = booked.reduce((sum, item) => sum + item.xp, 0);

  return (
    <div className="garmin-history-awards" data-testid="garmin-history-awards">
      <p className="garmin-award-summary">
        {tFormat("Eligible: {eligible} · Estimated EXP: {xp} · History only: {history} · Duplicate matches: {duplicates}", { eligible: formatLocaleNumber(preview.summary.eligibleCount), xp: formatLocaleNumber(preview.summary.estimatedXp), history: formatLocaleNumber(preview.summary.historyOnly), duplicates: formatLocaleNumber(preview.summary.duplicates) })}
      </p>
      {results && <div className="garmin-award-result" role="status" data-testid="garmin-award-result">
        <strong>{t("Booking result")}</strong>
        <div className="garmin-award-result-grid">
          <div className="is-booked"><CheckCircle2 size={14} /><small>{t("Booked")}</small><b data-testid="garmin-result-booked">{formatLocaleNumber(booked.length)}</b></div>
          <div className="is-skipped"><Shield size={14} /><small>{t("Skipped")}</small><b data-testid="garmin-result-skipped">{formatLocaleNumber(skipped.length)}</b></div>
          <div className="is-failed"><XCircle size={14} /><small>{t("Failed")}</small><b data-testid="garmin-result-failed">{formatLocaleNumber(failedItems.length)}</b></div>
        </div>
        <p>{tFormat("EXP booked: {xp}", { xp: formatLocaleNumber(bookedXp) })}</p>
        {failedItems.length > 0 && <small>{t("Failed activities stay selectable and can be booked again safely.")}</small>}
        {(skipped.length > 0 || failedItems.length > 0) && <details className="cp-detail-more">
          <summary>{t("Show details")} <ChevronDown size={13} /></summary>
          <ul className="garmin-award-result-list">
            {[...skipped, ...failedItems].map((item) => {
              const source = byId.get(item.providerActivityId);
              return <li key={item.providerActivityId}>
                <span>{source ? describe(source) : t("Garmin activity")}</span>
                <small>{awardReasonLabel(item.reason)}</small>
              </li>;
            })}
          </ul>
        </details>}
      </div>}
      {selectable.length > 0 && <>
        <div className="garmin-award-select-head">
          <label className="garmin-award-select-all">
            <input type="checkbox" checked={allSelected} onChange={toggleAll} disabled={busy} />
            {t("Select all eligible activities")}
          </label>
          <small data-testid="garmin-selection-count">{tFormat("{count} selected · estimated {xp} EXP", { count: formatLocaleNumber(selectedItems.length), xp: formatLocaleNumber(selectedXp) })}</small>
        </div>
        <ul className="garmin-award-preview-list garmin-award-selectable" aria-label={t("Eligible activities")}>
          {selectable.map((item) => <li key={item.providerActivityId}>
            <label>
              <input type="checkbox" checked={selected.has(item.providerActivityId!)} onChange={() => toggle(item.providerActivityId!)} disabled={busy} />
              <span>{describe(item)}</span>
            </label>
            <b title={t("Estimate – the server recalculates when booking")}>{tFormat("≈ {xp} EXP", { xp: formatLocaleNumber(item.estimatedXp) })}</b>
          </li>)}
        </ul>
      </>}
      {excluded.length > 0 && <details className="cp-detail-more garmin-award-excluded">
        <summary>{tFormat("{count} activities without EXP", { count: formatLocaleNumber(excluded.length) })} <ChevronDown size={13} /></summary>
        <ul className="garmin-award-preview-list">
          {excluded.map((item, index) => <li key={(item.providerActivityId ?? item.date + item.type) + index}>
            <span>{describe(item)}</span>
            <small data-reason={item.reason}>{awardReasonLabel(item.reason)}</small>
          </li>)}
        </ul>
      </details>}
      <p className="garmin-award-estimate-note">{t("EXP values are estimates. Nothing is booked until you confirm; the server re-checks each activity, duplicates and daily limits before booking.")}</p>
      {!enabled
        ? <p className="garmin-policy-note"><Shield size={15} /><span>{t("Server-side Garmin EXP awarding is currently disabled. Preview cannot create activities or grant EXP.")}</span></p>
        : confirming
          ? <div className="garmin-award-confirm" role="alertdialog" aria-modal="false" aria-labelledby="garmin-award-confirm-title" aria-describedby="garmin-award-confirm-text">
              <strong id="garmin-award-confirm-title">{t("Book EXP for the selected activities?")}</strong>
              <p id="garmin-award-confirm-text">{tFormat("{count} activities · estimated {xp} EXP. The server re-checks registration time, duplicates and daily limits; the booked amount can be lower. Bookings cannot be undone.", { count: formatLocaleNumber(selectedItems.length), xp: formatLocaleNumber(selectedXp) })}</p>
              <div className="garmin-award-confirm-actions">
                <CpButton variant="secondary" size="sm" onClick={() => setConfirming(false)} disabled={busy}>{t("Cancel")}</CpButton>
                <CpButton variant="primary" size="sm" icon={<Zap size={15} />} onClick={() => void book()} disabled={busy}>{t("Confirm booking")}</CpButton>
              </div>
            </div>
          : <CpButton variant="primary" block icon={<Zap size={15} />} onClick={() => setConfirming(true)} disabled={busy || selectedItems.length === 0}>
              {t("Book selected activities")}
            </CpButton>}
    </div>
  );
}
