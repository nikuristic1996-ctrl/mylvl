import { CharacterFigure, CharacterPortrait } from "./Character";

/**
 * Coach Peki with the approved character art (Phase 8.4a). `full` shows the whole figure (Home, hero
 * places), `portrait` a round head crop for compact cards. Static: no animation or emotions yet.
 */
export function CoachPeki({ size = 120, label, bubble, variant = "full", eager = false }: { size?: number; label?: string; bubble?: string; variant?: "full" | "portrait"; eager?: boolean }) {
  if (variant === "portrait") return <CharacterPortrait kind="coach" size={size} alt={label} />;
  return (
    <figure className="cp-peki">
      {bubble && <figcaption className="cp-peki-bubble">{bubble}</figcaption>}
      <CharacterFigure kind="coach" height={size} alt={label} eager={eager} />
    </figure>
  );
}
