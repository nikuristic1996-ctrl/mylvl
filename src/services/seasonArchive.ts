/**
 * When the cloud load has to call `archive_my_ended_seasons` (Phase 7.2d).
 *
 * The RPC copies the caller's progress of seasons that have ended (`ends_at <= now()`) into
 * `season_history`; it is idempotent (`on conflict do nothing`) but a write, and it runs before all other
 * reads of a load. Before 7.2d every load called it, including each refresh after an EXP award. Now it runs
 * on the first load of a sign-in (session scope) and again only once a season boundary seen by the last
 * load has passed: the earlier end of the current and the next scheduled season. Seasons are 12-week
 * windows created back to back; should two ever overlap, an ended season the last load did not see would
 * appear in the history at the next sign-in or page load (no progress is lost: the RPC is idempotent and
 * `season_progress` is untouched). A load that fails is not recorded, so the next load archives again.
 */
export type SeasonArchiveState = {
  /** Session scope generation this state belongs to; another generation always archives. */
  generation: number;
  /** An archive call of this generation has succeeded. */
  archived: boolean;
  /** ISO time from which the next load must archive again (null: no known season can end). */
  dueAt: string | null;
};

export function seasonArchiveDue(state: SeasonArchiveState | null, generation: number, now = new Date()): boolean {
  if (!state || state.generation !== generation || !state.archived) return true;
  return state.dueAt !== null && now.getTime() >= Date.parse(state.dueAt);
}

/** State after a successfully applied load of `generation`. */
export function nextSeasonArchiveState(
  previous: SeasonArchiveState | null,
  generation: number,
  load: { archived: boolean; season: { endsAt: string } | null; scheduledSeason: { endsAt: string } | null },
): SeasonArchiveState {
  const archivedBefore = previous?.generation === generation && previous.archived;
  return {
    generation,
    archived: archivedBefore || load.archived,
    dueAt: [load.season?.endsAt, load.scheduledSeason?.endsAt].filter((value): value is string => Boolean(value))
      .sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null,
  };
}
