import type { Avatar, AvatarCharacter } from "../../state/appData";
import coachLarge from "../../assets/characters/coach-peki.webp";
import coachSmall from "../../assets/characters/coach-peki-sm.webp";
import femaleLarge from "../../assets/characters/avatar-female.webp";
import femaleSmall from "../../assets/characters/avatar-female-sm.webp";
import maleLarge from "../../assets/characters/avatar-male.webp";
import maleSmall from "../../assets/characters/avatar-male-sm.webp";

/**
 * Approved CP character art (Phase 8.4a): static, full-body, transparent WebP in two sizes (480 / 900 px
 * high). No 3D engine, animation, emotion or outfit system yet; see docs/BACKLOG.md "Character Engine".
 * Phase 9.1a: `srcSet` width descriptors are the real pixel WIDTHS of the files (they previously stated the
 * heights, so browsers rarely chose the large file). tests/characterArt.test.mjs checks them against the files.
 */
export type CharacterKind = AvatarCharacter | "coach";

/** Intrinsic pixel sizes: `width`/`height` of the large file, `smallWidth` of the 480 px high file. */
export const CHARACTER_ART_SIZES: Record<CharacterKind, { width: number; height: number; smallWidth: number; smallHeight: number }> = {
  male: { width: 299, height: 900, smallWidth: 159, smallHeight: 480 },
  female: { width: 294, height: 900, smallWidth: 157, smallHeight: 480 },
  coach: { width: 428, height: 900, smallWidth: 228, smallHeight: 480 },
};
const FILES: Record<CharacterKind, { small: string; large: string }> = {
  male: { small: maleSmall, large: maleLarge },
  female: { small: femaleSmall, large: femaleLarge },
  coach: { small: coachSmall, large: coachLarge },
};
const ART = Object.fromEntries((Object.keys(FILES) as CharacterKind[]).map((kind) => [kind, { ...FILES[kind], ...CHARACTER_ART_SIZES[kind] }])) as
  Record<CharacterKind, { small: string; large: string; width: number; height: number; smallWidth: number; smallHeight: number }>;
/** Both files with their real widths; the browser picks the smallest one that covers the device pixel ratio. */
const srcSetFor = (art: (typeof ART)[CharacterKind]) => `${art.small} ${art.smallWidth}w, ${art.large} ${art.width}w`;

/** The figure an avatar shows; profiles without a choice show the default (male) figure. */
export const avatarCharacter = (avatar: Pick<Avatar, "character">): AvatarCharacter => avatar.character === "female" ? "female" : "male";

/** A full-body character, sized by its height in CSS pixels. Decorative unless `alt` is given. */
export function CharacterFigure({ kind, height, alt, className = "", eager = false }: { kind: CharacterKind; height: number; alt?: string; className?: string; eager?: boolean }) {
  const art = ART[kind];
  return (
    <img
      className={`cp-character cp-character-${kind} ${className}`.trim()}
      src={art.small}
      srcSet={srcSetFor(art)}
      sizes={`${Math.round((height * art.width) / art.height)}px`}
      width={Math.round((height * art.width) / art.height)}
      height={height}
      alt={alt ?? ""}
      aria-hidden={alt ? undefined : true}
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : undefined}
      decoding="async"
      draggable={false}
    />
  );
}

/** Where the head sits in each artwork (fraction of the width/height), for round portraits. */
const HEAD: Record<CharacterKind, { x: number; y: number; scale: number }> = {
  male: { x: 0.5, y: 0.085, scale: 4.2 },
  female: { x: 0.5, y: 0.095, scale: 4.2 },
  coach: { x: 0.5, y: 0.14, scale: 2.6 },
};

/** Round head-and-shoulders portrait of a character (sidebar, menu, ranking, coach messages). */
export function CharacterPortrait({ kind, size = 40, alt }: { kind: CharacterKind; size?: number; alt?: string }) {
  const art = ART[kind];
  const head = HEAD[kind];
  const width = size * head.scale * 0.42;
  const height = (width * art.height) / art.width;
  return (
    <span className="cp-character-thumb" style={{ width: size, height: size }} role={alt ? "img" : undefined} aria-label={alt} aria-hidden={alt ? undefined : true}>
      <img src={art.small} srcSet={srcSetFor(art)} sizes={`${Math.round(width)}px`} alt="" width={Math.round(width)} height={Math.round(height)}
        style={{ left: size / 2 - width * head.x, top: size * 0.62 - height * head.y - size * 0.18 }}
        loading="lazy" decoding="async" draggable={false} />
    </span>
  );
}

/** The avatar's own portrait. */
export function CharacterThumb({ avatar, size = 40 }: { avatar: Pick<Avatar, "character">; size?: number }) {
  return <CharacterPortrait kind={avatarCharacter(avatar)} size={size} />;
}
