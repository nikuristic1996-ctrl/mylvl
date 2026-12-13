import { Check, Sparkles } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { levelForXp } from "../../shared/domain/exp/level.ts";
import { AvatarFace } from "../components/AvatarFace";
import { PageHeading } from "../components/PageHeading";
import { formatLocaleNumber, t, tFormat, tSafe } from "../i18n/i18n";
import type { Avatar } from "../state/appData.ts";

export function AvatarPage({
  avatar,
  totalXp,
  level,
  update,
}: {
  avatar: Avatar;
  totalXp: number;
  level: ReturnType<typeof levelForXp>;
  update: (avatar: Avatar) => void;
}) {
  const [draft, setDraft] = useState(avatar);
  useEffect(() => setDraft(avatar), [avatar]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    update(draft);
  };
  return (
    <>
      <PageHeading
        eyebrow={t("CHARACTER PROFILE")}
        title={t("Meet your avatar.")}
        detail={t("A reflection of the work you put in.")}
      />
      <div className="avatar-layout">
        <section className="panel character-card">
          <div className="character-glow" />
          <div className="character-art">
            <div className="avatar-orbit orbit-one" />
            <div className="avatar-orbit orbit-two" />
            <AvatarFace avatar={draft} />
            <span className="character-spark">✦</span>
          </div>
          <span className="class-tag">
            <Sparkles size={13} /> {t("EVERYDAY HERO")}
          </span>
          <h2>{draft.name || t("Your avatar")}</h2>
          <p>{tFormat("Level {level} · {rank}", { level: formatLocaleNumber(level.level), rank: tSafe("Trailblazer") })}</p>
          <div className="character-stats">
            <span>
              <b>{formatLocaleNumber(totalXp)}</b>
              <small>{t("TOTAL EXP")}</small>
            </span>
            <span>
              <b>{level.level}</b>
              <small>{t("LEVEL")}</small>
            </span>
            <span>
              <b>{t("4 days")}</b>
              <small>{t("STREAK")}</small>
            </span>
          </div>
        </section>
        <form className="panel customize-card" onSubmit={save}>
          <div className="eyebrow">{t("MAKE IT YOURS")}</div>
          <h2>{t("Character details")}</h2>
          <p>{t("Change a few details to make your adventurer feel like you.")}</p>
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
          <label className="field-label">
            {t("Hair color")}
            <div className="swatch-row">
              {[
                "#b7f56a",
                "#a893ff",
                "#ec8caa",
                "#f5ba69",
                "#e8e9eb",
                "#6cbbed",
              ].map((color) => (
                <button
                  type="button"
                  aria-label={`Hair color ${color}`}
                  className={`swatch${draft.hair === color ? " selected" : ""}`}
                  style={{ backgroundColor: color }}
                  onClick={() => setDraft({ ...draft, hair: color })}
                  key={color}
                />
              ))}
            </div>
          </label>
          <label className="field-label">
            {t("Skin tone")}
            <div className="swatch-row">
              {["#f0c8a8", "#d89b73", "#a96f51", "#80543f", "#603e37"].map(
                (color) => (
                  <button
                    type="button"
                    aria-label={`Skin tone ${color}`}
                    className={`swatch${draft.skin === color ? " selected" : ""}`}
                    style={{ backgroundColor: color }}
                    onClick={() => setDraft({ ...draft, skin: color })}
                    key={color}
                  />
                ),
              )}
            </div>
          </label>
          <label className="field-label">
            {t("Outfit color")}
            <div className="swatch-row">
              {["#a893ff", "#b7f56a", "#6cbbed", "#ec8caa", "#f5ba69"].map(
                (color) => (
                  <button
                    type="button"
                    aria-label={`Outfit ${color}`}
                    className={`swatch${draft.outfit === color ? " selected" : ""}`}
                    style={{ backgroundColor: color }}
                    onClick={() => setDraft({ ...draft, outfit: color })}
                    key={color}
                  />
                ),
              )}
            </div>
          </label>
          <button className="primary-button save-avatar" type="submit">
            <Check size={16} /> {t("Save changes")}
          </button>
        </form>
      </div>
    </>
  );
}
