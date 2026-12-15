import { Bike, Dumbbell, Footprints, MoreHorizontal, PersonStanding } from "lucide-react";
import type { ReactNode } from "react";
import type { ActivityType } from "../../../shared/domain/activity/activity.ts";

/*
 * Activity icons (Phase 9.4b): one recognisable symbol per activity type. lucide-react has no figures for
 * running, swimming or the bodyweight exercises, so those are small inline SVG figures drawn in the same
 * 24×24 grid and stroke style as lucide. Icons are decorative (aria-hidden); the type name is always shown
 * next to them.
 */
type Figure = (props: { size: number }) => ReactNode;

const figure = (paths: ReactNode, name: string): Figure => {
  function ActivityFigure({ size }: { size: number }) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        data-activity-icon={name}
      >
        {paths}
      </svg>
    );
  }
  return ActivityFigure;
};

const lucide = (Icon: typeof Bike, name: string): Figure => {
  function LucideActivityIcon({ size }: { size: number }) {
    return <Icon size={size} strokeWidth={1.8} aria-hidden="true" data-activity-icon={name} />;
  }
  return LucideActivityIcon;
};

const ICONS: Record<ActivityType, Figure> = {
  Running: figure(<>
    <circle cx="15" cy="4.2" r="2" />
    <path d="M13 7.6 10.6 13" />
    <path d="M7.6 10 10.4 7.6h2.8l2.6 3" />
    <path d="M10.6 13 14 15.8 12.6 21" />
    <path d="M10.6 13 8.2 17.2 4.6 17.6" />
  </>, "running"),
  Walking: lucide(Footprints, "walking"),
  Cycling: lucide(Bike, "cycling"),
  Swimming: figure(<>
    <circle cx="17.6" cy="7.4" r="1.8" />
    <path d="M4 12.4 9.2 10l3.6 2.2" />
    <path d="M9.2 10 13 6.2l3 0.4" />
    <path d="M2 16.6c1.7-1.3 3.3-1.3 5 0s3.3 1.3 5 0 3.3-1.3 5 0 3.3 1.3 5 0" />
    <path d="M2 20.4c1.7-1.3 3.3-1.3 5 0s3.3 1.3 5 0 3.3-1.3 5 0 3.3 1.3 5 0" />
  </>, "swimming"),
  Strength: lucide(Dumbbell, "strength"),
  Bodyweight: lucide(PersonStanding, "bodyweight"),
  Yoga: figure(<>
    <circle cx="12" cy="4.4" r="2" />
    <path d="M12 7.2v6.6" />
    <path d="m12 9.4-4.6 3.2M12 9.4l4.6 3.2" />
    <path d="M4.6 18.6c2.4-3.2 12.4-3.2 14.8 0" />
    <path d="M7.6 16.6 12 13.8l4.4 2.8" />
  </>, "yoga"),
  Pilates: figure(<>
    <circle cx="4.4" cy="16.2" r="1.8" />
    <path d="M6.6 17.4h7.6" />
    <path d="m14.2 17.4 5.6-8.2" />
    <path d="M14.2 17.4h6.6" />
    <path d="M2 20.4h20" />
  </>, "pilates"),
  "Push-ups": figure(<>
    <circle cx="19.2" cy="5.8" r="1.8" />
    <path d="M16.8 8.6 3 17.6" />
    <path d="M15.4 9.6v9.8" />
    <path d="M2 20.2h20" />
  </>, "push-ups"),
  Squats: figure(<>
    <circle cx="10.4" cy="4" r="2" />
    <path d="M10.4 6.8 9 12.2" />
    <path d="m10.2 8.6 6.6 0.6" />
    <path d="m9 12.2 5.6 1.4-1 6" />
    <path d="M12 19.6h4" />
  </>, "squats"),
  "Sit-ups": figure(<>
    <circle cx="5.6" cy="8.8" r="1.8" />
    <path d="M6.6 11.4 8.8 18" />
    <path d="M8.8 18 13.6 12.8 17.6 18" />
    <path d="m7.2 13.6 4.6-0.4" />
    <path d="M2 20.2h20" />
  </>, "sit-ups"),
  Plank: figure(<>
    <circle cx="20" cy="12.2" r="1.8" />
    <path d="M17.4 14.2H3" />
    <path d="m15.6 14.2-0.6 4.4h5" />
    <path d="M3 14.2v4.4" />
    <path d="M2 20.2h20" />
  </>, "plank"),
  "Pull-ups": figure(<>
    <path d="M3 3h18" />
    <path d="M8 3l1.6 6.4M16 3l-1.6 6.4" />
    <circle cx="12" cy="6.2" r="1.8" />
    <path d="M9.6 9.6h4.8M12 9.6v6" />
    <path d="M12 15.6 10.2 21M12 15.6l1.8 5.4" />
  </>, "pull-ups"),
  Other: lucide(MoreHorizontal, "other"),
};

/** Icon of an activity type; unknown types fall back to the "other" symbol. */
export function ActivityTypeIcon({ type, size = 17 }: { type: ActivityType; size?: number }) {
  const Icon = ICONS[type] ?? ICONS.Other;
  return <Icon size={size} />;
}
export const activityIconTypes = Object.keys(ICONS) as ActivityType[];
