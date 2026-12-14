import { Check, Lock } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { avatarCharacter, CharacterFigure } from "../components/cp/Character";
import { CpCard, CpConceptBadge, CpSubHeader, CpTabs } from "../components/cp/ui";
import { formatLocaleDate, formatLocaleNumber, t, tFormat, tSafe } from "../i18n/i18n";
import type { CosmeticRewardSnapshot } from "../services/supabaseData";
import type { Avatar, AvatarCharacter } from "../state/appData.ts";

type Tab = "profile" | "look" | "extras";
const HAIR = ["#b7f56a", "#a893ff", "#ec8caa", "#f5ba69", "#e8e9eb", "#6cbbed"];
const SKIN = ["#f0c8a8", "#d89b73", "#a96f51", "#80543f", "#603e37"];
const OUTFIT = ["#a893ff", "#b7f56a", "#6cbbed", "#ec8caa", "#f5ba69"];

/**
 * Avatar editor (Phase 8.2, Stitch "Avatar-Editor"; characters since Phase 8.4a): preview with the approved
 * full-body figure, name and level, tabs for profile details, appearance and season extras, and one save
 * button. The figure choice (male/female) is saved in the existing avatar configuration. Hair, skin and
 * outfit colours stay stored unchanged but are not drawn on the static artwork yet, so they are shown as
 * read-only and marked as a concept (Character Engine, see docs/BACKLOG.md). The fields, validation limits
 * and the save/sync path are unchanged. No coins, shop or new unlock rules exist; "Extras" shows only the
 * cosmetic season rewards the account already has (read-only, same data as the progress page).
 */
export function AvatarPage({
  avatar,
  totalXp,
  level,
  update,
  cosmeticRewards = [],
  cloudState = "local",
}: {
  avatar: Avatar;
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
  update: (avatar: Avatar) => void;
  cosmeticRewards?: CosmeticRewardSnapshot[];
  cloudState?: "local" | "loading" | "ready" | "error";
}) {
  const [draft, setDraft] = useState(avatar);
  const [tab, setTab] = useState<Tab>("profile");
  useEffect(() => setDraft(avatar), [avatar]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    update(draft);
  };
  const swatches = (label: string, field: "hair" | "skin" | "outfit", colors: string[]) => (
    <div className="field-label cp-swatch-field">
      {label}
      <div className="swatch-row cp-swatch-row" aria-disabled="true">
        {colors.map((color) => (
          <span
            role="img"
            aria-label={draft[field] === color ? tFormat("{label}: saved choice", { label }) : label}
            className={`swatch is-static${draft[field] === color ? " selected" : ""}`}
            style={{ backgroundColor: color }}
            key={color}
          />
        ))}
      </div>
    </div>
  );
  const figures: Array<{ value: AvatarCharacter; label: string }> = [{ value: "male", label: t("Male figure") }, { value: "female", label: t("Female figure") }];
  const figure = avatarCharacter(draft);
  return (
    <>
      <CpSubHeader title={t("Avatar editor")} back="/" backLabel={t("Back to home")} />
      <form onSubmit={save} className="cp-avatar-layout">
        <CpCard aria-label={t("Avatar preview")}>
          <div className="cp-hero-top">
            <div className="cp-hero-name">
              <h2 style={{ fontSize: 20 }}>{draft.name || t("Your avatar")}</h2>
            </div>
            <span className="cp-pill">{tFormat("Level {level}", { level: formatLocaleNumber(level.level) })}</span>
          </div>
          <div className="cp-avatar-stage"><CharacterFigure kind={figure} height={300} alt={draft.name || t("Your avatar")} eager /></div>
          <p className="cp-muted" style={{ margin: 0, fontSize: 13 }}>{tFormat("{exp} total EXP", { exp: formatLocaleNumber(totalXp) })}</p>
        </CpCard>
        <div style={{ marginTop: 12 }}>
          <CpTabs idPrefix="avatar" label={t("Avatar editor")} value={tab} onChange={setTab} options={[{ value: "profile", label: t("Profile") }, { value: "look", label: t("Appearance") }, { value: "extras", label: t("Extras") }]} />
        </div>
        <CpCard className="cp-avatar-panel" as="div">
          <div id="avatar-panel" role="tabpanel" aria-labelledby={`avatar-tab-${tab}`}>
            <div hidden={tab !== "profile"}>
              <h3 className="cp-section-title">{t("Character details")}</h3>
              <label className="field-label">
                {t("Avatar name")}
                <input
                  value={draft.name}
                  maxLength={20}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={t("Choose a name")}
                />
              </label>
              <label className="field-label">
                {t("Height for step estimates (cm, optional)")}
                <input type="number" min="120" max="220" value={draft.heightCm ?? ""} onChange={(e) => setDraft({ ...draft, heightCm: e.target.value ? Number(e.target.value) : undefined })} />
              </label>
              <label className="field-label">
                {t("Weight (kg, optional)")}
                <input type="number" min="30" max="300" step="0.1" value={draft.weightKg ?? ""} onChange={(e) => setDraft({ ...draft, weightKg: e.target.value ? Number(e.target.value) : undefined })} />
              </label>
              <label className="field-label">
                {t("Date of birth (optional)")}
                <input type="date" max={new Date().toISOString().slice(0, 10)} value={draft.birthDate ?? ""} onChange={(e) => setDraft({ ...draft, birthDate: e.target.value || undefined })} />
              </label>
              <p className="field-hint">{t("Profile body details are optional context only; they do not predict performance or injury risk.")}</p>
            </div>
            <div hidden={tab !== "look"}>
              <div className="field-label">
                <span id="avatar-figure-label">{t("Figure")}</span>
                <div className="cp-figure-choice" role="group" aria-labelledby="avatar-figure-label">
                  {figures.map((option) => (
                    <button type="button" key={option.value} aria-pressed={figure === option.value} className={`cp-figure-option${figure === option.value ? " is-selected" : ""}`} onClick={() => setDraft({ ...draft, character: option.value })}>
                      <CharacterFigure kind={option.value} height={120} />
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="cp-concept-group">
                <div className="cp-progress-row"><b>{t("Colours, clothing and accessories")}</b><CpConceptBadge /></div>
                <p className="field-hint">{t("Your saved colours are kept but not drawn on the character yet. Customisation follows with the Character Engine.")}</p>
                {swatches(t("Hair color"), "hair", HAIR)}
                {swatches(t("Skin tone"), "skin", SKIN)}
                {swatches(t("Outfit color"), "outfit", OUTFIT)}
              </div>
            </div>
            <div hidden={tab !== "extras"}>
              <p className="cp-muted" style={{ marginTop: 0, fontSize: 13 }}>{t("Cosmetic season rewards you unlock stay in your account permanently.")}</p>
              {cloudState === "loading" ? <p role="status">{t("Loading your inventory…")}</p>
                : cloudState === "error" ? <p role="alert">{t("Your cosmetic inventory could not be loaded.")}</p>
                : cloudState === "local" ? <p>{t("Sign in to view your permanently owned rewards.")}</p>
                : cosmeticRewards.length ? (
                  <div className="cp-reward-grid">
                    {cosmeticRewards.map((reward) => (
                      <div className={`cp-reward ${reward.owned ? "is-owned" : "is-locked"}`} key={reward.key}>
                        {!reward.owned && <Lock size={16} style={{ justifySelf: "center" }} />}
                        <b>{tSafe(reward.name)}</b>
                        <small className="cp-muted">{reward.owned ? (reward.unlockedAt ? tFormat("Unlocked {date}", { date: formatLocaleDate(reward.unlockedAt) }) : t("Permanently owned")) : tFormat("Unlock at {xp} seasonal EXP", { xp: formatLocaleNumber(reward.milestoneXp) })}</small>
                      </div>
                    ))}
                  </div>
                ) : <p>{t("No cosmetic rewards are configured yet.")}</p>}
            </div>
          </div>
        </CpCard>
        <button className="cp-cta is-mint save-avatar" type="submit" style={{ marginTop: 16 }}>
          <Check size={18} /> {t("Save changes")}
        </button>
      </form>
    </>
  );
}
