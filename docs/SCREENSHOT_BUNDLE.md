# One activity from 1–5 screenshots

Select or drop PNG, JPEG or WebP files together or in stages. Replace or remove an image to reset the review. Confirm that the images belong together. Resolve conflicting readings explicitly. Remove unrelated workouts before continuing.

OCR and SHA-256 run serially on the device. The single-image parser supplies summary fields; one image alone keeps exactly that reading. Rows of labelled split tables and heart rate zones become supplemental notes and never session values. Printed axis numbers are not measurements, and no curve is reconstructed. Crops with no common identifiers cannot be matched reliably. A human checks the grouping. Byte identity does not cover transcoding or prove authenticity.

Merge rules: the order of the images has no influence. Equal values count once. Values that differ only by rounding (54 min and 54:06, 10.0 and 10.02 km) are one value, the finer one is used. Elapsed time gives way to training time. Any other difference must be resolved by the user before saving. A plain calorie figure stays "unspecified". A total below the active calories is left blank. A date without a year is the last time that day occurred.

Only usable, distinct images participate after successful analysis. Failed images and duplicates are listed. The manual fallback after complete failure uses the selected file identities. No image or raw OCR transcript goes to the award API.

## What is stored

| Structured columns | Notes only (500 characters) | Evidence metadata, client-supplied |
|---|---|---|
| type, date and start time, duration (minutes; seconds for plausibility and matching), distance, steps, calories, active calories | pace, average and maximum heart rate, zones, heart rate range, split rows, own notes | pace, heart rate, maximum heart rate, speed, source app, origin of each field |

Elevation, cadence and power are read, but not stored. Notes keep session values and own words first, then zones, then whole split rows until the limit: a marathon does not keep all 42 rows.

Coach Peki uses date, type, duration and distance through the existing loader. The merged activity counts once in the training load. It stays training-only: it proves no performance, and splits, zones and heart rate in the notes are not evaluated. They are not a Garmin timeline.

## App and field evidence

Evidence is real Tesseract.js 6.0.1 WASM OCR in Chromium over **rebuilt** screens of one synthetic run (`tests/ocr-real/appScenarios.mjs`). **No original screenshot of any app and no physical device was available.** The real apps differ in fonts, dark mode, versions and crops. "Yes" means: read correctly from the rebuilt screen, not: compatible with the app.

| Field | Garmin Connect DE/EN | Apple Fitness DE/EN | Apple Fitness EN, miles | Strava DE/EN | Strava EN, miles | Apple Health DE/EN |
|---|---|---|---|---|---|---|
| Distance, duration, average heart rate | yes | yes | yes | yes | yes | yes |
| Date and start time | yes | yes | yes | yes | yes | yes |
| Pace | yes | yes | yes | yes | yes | not shown |
| Maximum heart rate | yes | not tested | not tested | not tested | not tested | range as a note |
| Active calories | yes | yes | yes | not shown | not shown | yes |
| Total calories | yes | EN yes, **DE blank** | yes | basis unspecified | basis unspecified | not tested |
| Elevation (read only) | not tested | yes | **blank** | yes | yes | not tested |
| 10 splits with pace and heart rate | yes | yes | yes | yes | yes | not shown |
| 5 heart rate zones with time | yes | yes, see below | yes | yes | yes | not tested |
| Printed chart average and maximum | yes | average | average | not tested | not tested | not tested |

Blank fields are marked for review, never guessed. At threefold pixel density one of the five Apple Fitness zones was not read; a missing row is not announced, so the user compares the listed rows with the image. Only running screens were rebuilt. The other five sports are covered by parser, plausibility and booking tests, not by app screens. Native Apple Health and Strava connections are not part of this feature.

Five images on an emulated phone (390 × 844, threefold density) took about 7 to 8 s with resident memory of all browser processes rising from about 460 to 720 MB on a 4-core container. Phones are slower; iOS Safari memory limits were not measured.

Run it (assets come from a local folder that holds tesseract.js, its core and the language data; nothing is uploaded):

- `node tests/ocr-real/runAppOcr.mjs --tesseract-assets <node_modules>` checks each screen alone, merged and in reverse order.
- `node --experimental-strip-types tests/ocr-real/runAppUi.mjs --tesseract-assets <node_modules>` checks the page after `npm run test:e2e` built it.
- `node tests/ocr-real/runAppOcr.mjs --tesseract-assets <node_modules> --images <dir>` reads original screenshots of one session locally and prints field states, no values. Never commit originals.

## Rollout

Live since 2027-01-02, in this order: migration `20270102145526_screenshot_bundle.sql` (prepared as `20270102120000`, same bytes), then `award-activity` version 19 with `verify_jwt`, then the web build with the merge of #113.

Way back: first the web build, then `award-activity` to the previous version. `book_screenshot_bundle` may stay unused. Never delete `screenshot_evidence`.

**Dependency of #109.** #109 also changes `award-activity` (preview lock) and was written before this feature. Bring it onto the current `main` first and deploy only the merged file. Deploying the function from its old branch would remove the bundle booking: groups would be rejected while the published app still offers them. The text merge of the function has no conflict, but the booking check of #109 does not know the bundle (checked at head `869b136`): `bookingVersion()` in `awardBooking.js` reads `null` instead of 2 from the new function, and `native_preview_status()` expects exactly one `book_screenshot%` function while production has two. `null` fits no database, so the release check stays closed until #109 accepts `book_screenshot_v2` together with `book_screenshot_bundle` on both sides. Afterwards test that `proofDigests`, the bundle booking and the MP410 answer are still in the function, and that the preview lock also refuses a group of screenshots.

An older Edge receives no singular digest for a group and rejects it. A missing bundle RPC fails closed. The existing v2 function issues one quote and one booking. Additional hashes get linked evidence with zero EXP in the same transaction under the same user lock. Each consumes one proof slot. Replaying a known image returns the recorded identity. Mixed known/new evidence or evidence for multiple workouts is rejected. Single images still use v2.

Browser tests use a simulated OCR worker and backend. The isolated Deno HTTP test exercises PostgreSQL with synthetic authenticated requests. Neither is an OCR accuracy benchmark.
