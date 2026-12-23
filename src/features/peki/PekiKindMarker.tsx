import type { PlannedWorkout } from "../../../shared/domain/peki/pekiEngine.ts";

/**
 * Session-type marker of Coach Peki (decorative; the session title names the type). A long run shows a minimal
 * running figure in the Lucide style of the icon library (24 × 24 grid, 2 px round strokes, currentColor) in the
 * long-run colour; every other type keeps the existing dot. Purely visual: no effect on any training logic.
 */
export function PekiKindMarker({ kind }: { kind: PlannedWorkout["kind"] }) {
  if (kind !== "long") return <span className={"peki-kind-dot kind-" + kind} aria-hidden="true" />;
  return (
    <svg className="peki-kind-icon kind-long" data-testid="peki-long-run-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="15" cy="4" r="2" />
      <path d="M8 10.5 10.5 8l3.5.5 2.5 3 2.5.5" />
      <path d="m13.5 8.5-2.5 6 3.5 2.5-1 4.5" />
      <path d="m11 14.5-2 3.5H5" />
    </svg>
  );
}
