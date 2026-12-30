import type { Activity } from "../../shared/domain/activity/activity.ts";

export type Avatar = {
  name: string;
  hair: string;
  skin: string;
  outfit: string;
  heightCm?: number;
  weightKg?: number;
  birthDate?: string;
  /** Which approved character art is shown (Phase 8.4a); unset = the default figure. Purely cosmetic. */
  character?: AvatarCharacter;
};
export type AvatarCharacter = "male" | "female";
export type AppData = { activities: Activity[]; avatar: Avatar };
