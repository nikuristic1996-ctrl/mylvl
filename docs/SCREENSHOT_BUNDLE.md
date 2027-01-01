# One activity from 1–5 screenshots

Select or drop PNG, JPEG or WebP files together or in stages. Replace or remove an image to reset the review. Confirm that the images belong together. Resolve conflicting readings explicitly. Remove unrelated workouts before continuing.

OCR and SHA-256 run serially on the device. The original single-image parser supplies summary fields. Text rows such as "km 1 07:30" and "Zone 2 10:00" are supplemental notes. Axis ticks, lines and unlabelled table layouts are not reliable samples. Curve analysis is deferred. Crops with no common identifiers cannot be matched reliably. A human checks the grouping. Byte identity does not cover transcoding or prove authenticity.

Only usable, distinct images participate after successful analysis. Failed images and duplicates are listed. The manual fallback after complete failure uses the selected file identities. No image or raw OCR transcript goes to the award API. The existing activity includes date, type, duration, distance, steps, calorie fields and notes. Notes (500 characters total) may include pace, heart rate, labelled splits and zones, subject to truncation. They are not a Garmin timeline. Peki uses the existing activity loader and training-only classification. No new progression, pace or zone model is implied.

After #107 apply the pending screenshot_bundle migration, then award-activity, then the web build. No production action in this PR. An older Edge receives no singular digest for a group and rejects it. A missing bundle RPC fails closed. The existing v2 function issues one quote and one booking. Additional hashes get linked evidence with zero EXP in the same transaction under the same user lock. Each consumes one proof slot. Replaying a known image returns the recorded identity. Mixed known/new evidence or evidence for multiple workouts is rejected. Single images still use v2.

Browser tests use a simulated OCR worker and backend. The isolated Deno HTTP test exercises PostgreSQL with synthetic authenticated requests. Neither is an OCR accuracy benchmark.
