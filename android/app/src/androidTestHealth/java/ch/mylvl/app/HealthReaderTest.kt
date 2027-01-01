package ch.mylvl.app

import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.units.Length
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.work.BackoffPolicy
import androidx.work.NetworkType
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

/** Real Health Connect of an emulator with synthetic workouts written by this test. */
@RunWith(AndroidJUnit4::class)
class HealthReaderTest {

    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext

    private fun run(start: Instant, id: String) = ExerciseSessionRecord(
        startTime = start, startZoneOffset = ZoneOffset.ofHours(2), endTime = start.plus(Duration.ofMinutes(30)), endZoneOffset = ZoneOffset.ofHours(2),
        metadata = Metadata.manualEntry(clientRecordId = id), exerciseType = ExerciseSessionRecord.EXERCISE_TYPE_RUNNING, title = "Synthetic"
    )

    private fun JSONArray.objects() = (0 until length()).map { getJSONObject(it) }

    /** Built, but without its own permission (no build declares it) nothing is ever scheduled. */
    @Test
    fun backgroundCheckStaysOffAndIsBounded() = runBlocking {
        val spec = HealthChangeWorker.request().workSpec
        assertEquals(NetworkType.CONNECTED, spec.constraints.requiredNetworkType)
        assertEquals(BackoffPolicy.EXPONENTIAL, spec.backoffPolicy)
        assertEquals(6 * 3_600_000L, spec.intervalDuration)
        assumeTrue(HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE)
        assertFalse(HealthChangeWorker.set(context, true))
        assertEquals(0, HealthChangeWorker.scheduled(context))
        assertFalse(HealthChangeWorker.takeChange(context))
    }

    @Test
    fun readsWorkoutsUpdatesAndDeletionsIncrementally() = runBlocking {
        assumeTrue(HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE)
        val client = HealthConnectClient.getOrCreate(context)

        // Without access: an error, never an empty "success".
        try {
            HealthReader(client).workouts(null, 30)
            throw AssertionError("reading without permission must fail")
        } catch (_: SecurityException) {
        }

        for (name in listOf("READ_EXERCISE", "READ_DISTANCE", "READ_HEART_RATE", "WRITE_EXERCISE", "WRITE_DISTANCE", "WRITE_HEART_RATE")) {
            instrumentation.uiAutomation.grantRuntimePermission(context.packageName, "android.permission.health.$name")
        }
        val start = Instant.now().minus(Duration.ofDays(2)).truncatedTo(java.time.temporal.ChronoUnit.SECONDS)
        val records = mutableListOf<Record>(
            run(start, "synthetic-1"),
            DistanceRecord(start, ZoneOffset.ofHours(2), start.plusSeconds(1800), ZoneOffset.ofHours(2), Length.meters(5000.0), Metadata.manualEntry()),
            HeartRateRecord(start, ZoneOffset.ofHours(2), start.plusSeconds(1800), ZoneOffset.ofHours(2),
                listOf(HeartRateRecord.Sample(start.plusSeconds(60), 140), HeartRateRecord.Sample(start.plusSeconds(120), 160)), Metadata.manualEntry())
        )
        // More than one page.
        for (index in 1..HealthReader.PAGE_SIZE) records += run(start.minus(Duration.ofHours(index.toLong())), "synthetic-more-$index")
        // Right after the emulator has started, Health Connect may learn of a permission a moment after it was granted.
        var inserted: List<String>? = null
        val deadline = System.currentTimeMillis() + 30_000
        while (inserted == null) {
            try {
                inserted = client.insertRecords(records).recordIdsList
            } catch (error: SecurityException) {
                if (System.currentTimeMillis() > deadline) throw error
                delay(1000)
            }
        }
        val ids: List<String> = inserted

        val reader = HealthReader(client)
        val first = reader.workouts(null, 30)
        assertTrue("a second page is announced", first.hasMore)
        // Added while the window is being read: must arrive with the changes, not get lost.
        val late = client.insertRecords(listOf(run(start.plus(Duration.ofHours(5)), "synthetic-late"))).recordIdsList.single()
        val second = reader.workouts(first.cursor, 30)
        assertFalse(second.hasMore)
        val all = first.records.objects() + second.records.objects()
        assertTrue(all.map { it.getString("id") }.toSet().size >= HealthReader.PAGE_SIZE + 1)
        val run = all.single { it.getString("id") == ids[0] }
        assertEquals("running", run.getString("kind"))
        assertEquals(1800, run.getInt("durationSeconds"))
        assertEquals(120, run.getInt("utcOffsetMinutes"))
        assertEquals(5000.0, run.getDouble("distanceMeters"), 0.5)
        assertEquals(150, run.getInt("averageHeartRateBpm"))
        assertEquals(160, run.getInt("maximumHeartRateBpm"))
        assertTrue("not permitted, so unknown instead of zero", run.isNull("activeCaloriesKcal"))
        assertEquals("manual", run.getString("entry"))

        val changes = reader.workouts(second.cursor, 30)
        assertTrue(late in changes.records.objects().map { it.getString("id") })

        client.deleteRecords(ExerciseSessionRecord::class, listOf(ids[0]), emptyList())
        val afterDelete = reader.workouts(changes.cursor, 30)
        assertEquals(listOf(ids[0]), (0 until afterDelete.deletedIds.length()).map { afterDelete.deletedIds.getString(it) })

        // Nothing new: an empty page, no repetition.
        val quiet = reader.workouts(afterDelete.cursor, 30)
        assertEquals(0, quiet.records.length() + quiet.deletedIds.length())
    }
}
