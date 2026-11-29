# PEKI test scenarios

Version: 6.10.3 test plan. A scenario is not evidence of a test passing until its GitHub Actions run succeeds.

## Pure engine and UI-facing logic

### Legacy and onboarding
- New, experienced and pro choices.
- Existing new / returning stored profiles normalize without losing their plan history.
- Blank/unknown recent performance stays unknown; performance distance and time must be supplied together.
- Inputs at limits, invalid dates, impossible goal values, invalid days and sport-day conflicts are rejected.
- Event, performance, availability, long-run preference, recovery and additional sports are represented in the generated profile.

### Marathon reference acceptance case
Input: Belgrade Marathon, 18 April 2027, 42.195 km, optional 4:20 goal, 25 km/week, recent longest run 22 km, 4 run days (Tue/Thu/Fri/Sun), one football day, about 20 weeks. No consistency duration or recent benchmark is provided.

Assertions:
- arithmetic goal pace is about 6:09.7/km and is not used as training pace;
- unknown consistency produces limited confidence and a cautious peak estimate, above the former baseline×1.35 ceiling but below 45 km/week for the missing-history case;
- adding 12 consistent weeks and fresh recovery can evaluate a 45–50 km/week peak as a possible scenario, not a recommendation;
- no compulsory 30/32 km long run;
- runs avoid the football day; the selected long-run day is respected;
- recovery, base, build, event-specific, peak, taper and race phases appear when there is enough preparation;
- race is represented once in race week; no duplicate EXP or activity generation.

### Workload, phase and rest calendar
- 5 km, 10 km, half-marathon, marathon; short and long preparation.
- Zero/sparse history is cautious and does not fabricate a performance pace.
- Profiles with tired recovery, fewer available days, football/other sport, and different experience yield a lower or otherwise adjusted estimate.
- No fixed 35% cap and no universal 10% weekly increase.
- Seven calendar days render, including derived rest days.
- Recovery weeks and progressive taper are present, with explanation that these are heuristics.
- Missing recent result uses RPE/talk-test cues; benchmark result is recorded as demonstrated context and goal pace stays separate.

### Plan control and activity linking
- Generate a replacement while an existing plan stays active.
- Cancel preview leaves saved plan and history unchanged.
- Confirm replacement retains prior plan in history.
- Completion uses the existing authenticated RPC; cross-user access and duplicate links remain rejected by existing SQL/CI tests.
- Reflection does not create activity or EXP; missed workouts are never stacked.

## Database/security integration tests (existing disposable GitHub Actions PostgreSQL job)

No database schema or migration is changed in Phase 6.10.3. The existing CI workflow continues to check:
- effective table privilege allowlists for PUBLIC, anon, authenticated and inherited grants;
- RPC EXECUTE allowlists, security settings, RLS and cross-user isolation;
- duplicate/concurrent activity links, payload validation and migration preservation.

Do not run integration fixtures against production. Any new migration in a future phase requires disposable PostgreSQL tests before owner approval.

## Deployment / acceptance checks

- Existing CI: Node tests, TypeScript, production build, PostgreSQL 17 migration and security tests.
- Vercel Preview must correspond to the exact PR head commit.
- Manually inspect the mobile preview for onboarding, week navigation, seven-day calendar, workout details and replacement-plan confirmation.
- A deployed Preview is not a substitute for phone/browser acceptance. No production deployment is included in this phase.
