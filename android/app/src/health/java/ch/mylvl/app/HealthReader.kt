package ch.mylvl.app

import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.changes.DeletionChange
import androidx.health.connect.client.changes.UpsertionChange
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSegment
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Duration
import java.time.Instant
import org.json.JSONArray
import org.json.JSONObject

class CursorExpiredException : Exception()

/**
 * Reads workouts from Health Connect; never writes. Position ("cursor"):
 * - first sync: {token, from, page} – the changes token is taken BEFORE the first page, so a workout added
 *   meanwhile is delivered by the changes afterwards and not lost;
 * - later: {token} – changes since then, including deletions.
 */
class HealthReader(private val client: HealthConnectClient) {

    data class Page(val records: JSONArray, val deletedIds: JSONArray, val cursor: String, val hasMore: Boolean)

    suspend fun workouts(cursor: String?, sinceDays: Long, now: Instant = Instant.now()): Page {
        val granted = client.permissionController.getGrantedPermissions()
        val position = cursor?.let { JSONObject(it) } ?: JSONObject()
            .put("token", client.getChangesToken(ChangesTokenRequest(setOf(ExerciseSessionRecord::class))))
            .put("from", now.minus(Duration.ofDays(sinceDays)).toEpochMilli())
        val token = position.getString("token")
        if (position.has("from")) {
            val from = Instant.ofEpochMilli(position.getLong("from"))
            val page = position.optString("page").ifEmpty { null }
            val answer = client.readRecords(
                ReadRecordsRequest(ExerciseSessionRecord::class, TimeRangeFilter.after(from), pageSize = PAGE_SIZE, pageToken = page)
            )
            val records = JSONArray()
            for (record in answer.records) records.put(describe(record, granted))
            val next = answer.pageToken?.ifEmpty { null }
            if (next != null) return Page(records, JSONArray(), position.put("page", next).toString(), true)
            return Page(records, JSONArray(), JSONObject().put("token", token).toString(), false)
        }
        val answer = client.getChanges(token)
        if (answer.changesTokenExpired) throw CursorExpiredException()
        val records = JSONArray()
        val deleted = JSONArray()
        for (change in answer.changes) {
            if (change is DeletionChange) deleted.put(change.recordId)
            else if (change is UpsertionChange) (change.record as? ExerciseSessionRecord)?.let { records.put(describe(it, granted)) }
        }
        return Page(records, deleted, JSONObject().put("token", answer.nextChangesToken).toString(), answer.hasMore)
    }

    private suspend fun describe(record: ExerciseSessionRecord, granted: Set<String>): JSONObject {
        val metrics = buildSet<AggregateMetric<*>> {
            if (HealthPermission.getReadPermission(DistanceRecord::class) in granted) add(DistanceRecord.DISTANCE_TOTAL)
            if (HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class) in granted) add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)
            if (HealthPermission.getReadPermission(HeartRateRecord::class) in granted) { add(HeartRateRecord.BPM_AVG); add(HeartRateRecord.BPM_MAX) }
        }
        // Only values of the app that wrote the workout: a second app recording in parallel would double the distance.
        val totals = if (metrics.isEmpty()) null else client.aggregate(
            AggregateRequest(metrics, TimeRangeFilter.between(record.startTime, record.endTime), setOf(record.metadata.dataOrigin))
        )
        val paused = record.segments.filter { it.segmentType == ExerciseSegment.EXERCISE_SEGMENT_TYPE_PAUSE }
            .sumOf { Duration.between(it.startTime, it.endTime).seconds }
        fun orNull(value: Any?): Any = value ?: JSONObject.NULL
        return JSONObject()
            .put("id", record.metadata.id)
            .put("originApp", record.metadata.dataOrigin.packageName)
            .put("kind", kind(record.exerciseType))
            .put("startedAt", record.startTime.toString())
            .put("endedAt", record.endTime.toString())
            .put("utcOffsetMinutes", orNull(record.startZoneOffset?.totalSeconds?.div(60)))
            .put("durationSeconds", maxOf(1, Duration.between(record.startTime, record.endTime).seconds - paused))
            .put("distanceMeters", orNull(totals?.get(DistanceRecord.DISTANCE_TOTAL)?.inMeters))
            .put("activeCaloriesKcal", orNull(totals?.get(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)?.inKilocalories))
            .put("averageHeartRateBpm", orNull(totals?.get(HeartRateRecord.BPM_AVG)))
            .put("maximumHeartRateBpm", orNull(totals?.get(HeartRateRecord.BPM_MAX)))
            .put("entry", when (record.metadata.recordingMethod) {
                Metadata.RECORDING_METHOD_MANUAL_ENTRY -> "manual"
                Metadata.RECORDING_METHOD_ACTIVELY_RECORDED, Metadata.RECORDING_METHOD_AUTOMATICALLY_RECORDED -> "recorded"
                else -> "unknown"
            })
            .put("updatedAt", record.metadata.lastModifiedTime.toString())
    }

    companion object {
        const val PAGE_SIZE = 50

        /** Names understood by src/native/health/healthAdapter.ts. */
        fun kind(type: Int): String = when (type) {
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> "running"
            ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "treadmill_running"
            ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "walking"
            ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "hiking"
            ExerciseSessionRecord.EXERCISE_TYPE_BIKING -> "cycling"
            ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "indoor_cycling"
            ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL -> "swimming_pool"
            ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "swimming_open_water"
            ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING, ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING -> "strength"
            ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS -> "calisthenics"
            ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "yoga"
            ExerciseSessionRecord.EXERCISE_TYPE_PILATES -> "pilates"
            else -> "other"
        }
    }
}
