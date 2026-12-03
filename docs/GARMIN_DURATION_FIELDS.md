# Garmin Activity Search duration fields

The owner-provided sanitized Activity Search diagnostic confirmed three positive fractional numbers at the response root: `duration`, `elapsedDuration`, and `movingDuration`. The previous parser accepted integers only, which caused all three values to be discarded.

## Units and meaning

Garmin's Personal API Swagger documents the Activity Search endpoint and its duration-related filters in seconds. Garmin's official FIT activity documentation distinguishes `Total Timer Time` from `Total Elapsed Time`: elapsed time spans the session including pauses, while timer time follows the activity timer. The Activity Search JSON exposes separately named fields; MYLVL stores them independently:

- `duration` → `duration_seconds` (Garmin activity duration/timer metric)
- `elapsedDuration` → `elapsed_duration_seconds` (elapsed session time)
- `movingDuration` → `moving_duration_seconds` (Garmin moving-time metric)

The Personal API Swagger field list does not explicitly document a direct JSON-to-FIT field mapping. These labels follow Garmin's field names and official FIT timing concepts; they do not assert that all watch displays use the same pace basis.

## Normalization rules

- Read only these confirmed root fields; nested objects with a property named `duration` are not fallbacks.
- Accept finite numeric values (and numeric strings retained for compatibility), only when strictly positive and no greater than 48 hours.
- Round fractional seconds to the nearest second. Values that round to zero or exceed the bound are rejected.
- Missing or invalid values remain null; no duration is invented.
- On a repeated import, a null or omitted Garmin metric preserves the last known valid stored value. A new valid metric replaces it. Numeric zero values remain valid where the field permits zero (for example, elevation gain).
- `data_quality` is recomputed from the resulting stored timer duration and distance, not trusted from the incoming payload.
- Timer, elapsed and moving durations remain independent metrics; none is used as a substitute for another.
- Activity Search remains an owner-triggered manual sync. No EXP is awarded and no MYLVL activity is created.

A timer-based average pace can be derived only when both timer duration and distance are valid: `round(duration_seconds / (distance_meters / 1000))` seconds per kilometre. This can differ from Garmin's pace display if its calculation uses moving time or another basis.

## Persistence and refresh

The new migration adds only a nullable elapsed-duration column and extends the existing service-role upsert. It does not rewrite old rows. On a later, user-triggered sync, the existing unique key `(user_id, provider_activity_id)` updates the already imported summary. Non-null incoming metrics replace stored metrics; missing or invalid (normalized-to-null) values retain the last known value. The upsert deliberately does not update `linked_activity_id`, so a confirmed link is retained and duplicate provider IDs do not create another row.

See the [Garmin Personal API Swagger docs](https://developer.garmin.com/gc-developer-program/personal/swagger-docs), [Garmin FIT Activity file reference](https://developer.garmin.com/fit/file-types/activity), and [Garmin FIT activity decoding guide](https://developer.garmin.com/fit/articles/cookbook/decoding_activity_files.html).
