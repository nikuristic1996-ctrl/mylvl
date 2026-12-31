package ch.mylvl.app

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId
import kotlin.reflect.KClass
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONArray

/** Contract: src/native/health/plugin.ts. Read-only; error messages never contain health values. */
@CapacitorPlugin(name = "MylvlHealth")
class HealthConnectPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val client by lazy { HealthConnectClient.getOrCreate(context) }

    override fun handleOnDestroy() {
        scope.cancel()
    }

    private fun availability(): String = when (HealthConnectClient.getSdkStatus(context)) {
        HealthConnectClient.SDK_AVAILABLE -> "available"
        HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> if (providerInstalled()) "update_required" else "not_installed"
        else -> "unsupported"
    }

    private fun providerInstalled(): Boolean = try {
        context.packageManager.getPackageInfo(PROVIDER, 0)
        true
    } catch (_: PackageManager.NameNotFoundException) {
        false
    }

    @PluginMethod
    fun getAvailability(call: PluginCall) = call.resolve(JSObject().put("status", availability()))

    /** Access of a group, limited to what this build declares: undeclared types can never be requested. */
    private fun permissions(group: String?): Set<String> {
        val types: List<KClass<out Record>> = when (group) {
            "workouts" -> listOf(ExerciseSessionRecord::class, DistanceRecord::class, ActiveCaloriesBurnedRecord::class, HeartRateRecord::class)
            "steps" -> listOf(StepsRecord::class)
            "recovery" -> listOf(SleepSessionRecord::class, RestingHeartRateRecord::class, HeartRateVariabilityRmssdRecord::class)
            "body" -> listOf(WeightRecord::class)
            else -> emptyList()
        }
        val declared = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS).requestedPermissions.orEmpty().toSet()
        return types.map { HealthPermission.getReadPermission(it) }.filter { it in declared }.toSet()
    }

    private suspend fun status(group: String?): String {
        val wanted = permissions(group)
        val granted = client.permissionController.getGrantedPermissions().intersect(wanted)
        return when {
            wanted.isEmpty() || granted.isEmpty() -> "denied"
            group == "workouts" && HealthPermission.getReadPermission(ExerciseSessionRecord::class) !in granted -> "denied"
            granted.size == wanted.size -> "granted"
            else -> "partial"
        }
    }

    @PluginMethod
    fun permissionStatus(call: PluginCall) = run(call) { call.resolve(JSObject().put("status", status(call.getString("group")))) }

    @PluginMethod
    fun requestPermission(call: PluginCall) = run(call) {
        val wanted = permissions(call.getString("group"))
        if (wanted.isEmpty() || status(call.getString("group")) == "granted") {
            call.resolve(JSObject().put("status", status(call.getString("group"))))
        } else {
            startActivityForResult(call, PermissionController.createRequestPermissionResultContract().createIntent(context, wanted), "permissionResult")
        }
    }

    @ActivityCallback
    fun permissionResult(call: PluginCall?, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
        // The dialog's own answer can be incomplete; the store is asked for what is granted now.
        if (call != null) permissionStatus(call)
    }

    @PluginMethod
    fun readWorkouts(call: PluginCall) = run(call) {
        val page = HealthReader(client).workouts(call.getString("cursor"), days(call))
        call.resolve(JSObject().put("records", page.records).put("deletedIds", page.deletedIds).put("cursor", page.cursor).put("hasMore", page.hasMore))
    }

    @PluginMethod
    fun readSamples(call: PluginCall) = run(call) {
        val until = Instant.now()
        val range = TimeRangeFilter.between(until.minus(Duration.ofDays(days(call))), until)
        val samples = JSONArray()
        fun add(metric: String, value: Number, start: Instant, end: Instant, origin: String?) {
            samples.put(JSObject().put("metric", metric).put("value", value).put("startedAt", start.toString()).put("endedAt", end.toString()).put("originApp", origin))
        }
        when (call.getString("group")) {
            // Aggregated per day: Health Connect then removes the overlap between phone and watch steps.
            "steps" -> {
                val today = LocalDate.now()
                val zone = ZoneId.systemDefault()
                client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(setOf(StepsRecord.COUNT_TOTAL),
                    TimeRangeFilter.between(today.minusDays(days(call)).atStartOfDay(), today.plusDays(1).atStartOfDay()), Period.ofDays(1)))
                    .forEach { day -> day.result[StepsRecord.COUNT_TOTAL]?.let { add("steps", it, day.startTime.atZone(zone).toInstant(), day.endTime.atZone(zone).toInstant(), null) } }
            }
            "recovery" -> {
                all(SleepSessionRecord::class, range).forEach { add("sleep_duration", Duration.between(it.startTime, it.endTime).toMinutes(), it.startTime, it.endTime, it.metadata.dataOrigin.packageName) }
                all(RestingHeartRateRecord::class, range).forEach { add("resting_heart_rate", it.beatsPerMinute, it.time, it.time, it.metadata.dataOrigin.packageName) }
                all(HeartRateVariabilityRmssdRecord::class, range).forEach { add("hrv_rmssd", it.heartRateVariabilityMillis, it.time, it.time, it.metadata.dataOrigin.packageName) }
            }
            "body" -> all(WeightRecord::class, range).forEach { add("body_weight", it.weight.inKilograms, it.time, it.time, it.metadata.dataOrigin.packageName) }
        }
        call.resolve(JSObject().put("samples", samples))
    }

    private suspend fun <T : Record> all(type: KClass<T>, range: TimeRangeFilter): List<T> {
        val records = mutableListOf<T>()
        var page: String? = null
        do {
            val answer = client.readRecords(ReadRecordsRequest(type, range, pageToken = page))
            records += answer.records
            page = answer.pageToken?.ifEmpty { null }
        } while (page != null && records.size < 5_000)
        return records
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        val intent = if (availability() == "available") Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)
            else Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$PROVIDER"))
        try {
            activity.startActivity(intent)
            call.resolve()
        } catch (_: android.content.ActivityNotFoundException) {
            call.reject("Settings are not available.", "UNAVAILABLE")
        }
    }

    @PluginMethod
    fun setBackgroundCheck(call: PluginCall) = run(call) {
        val active = HealthChangeWorker.set(context, call.getBoolean("enabled", false) == true)
        call.resolve(JSObject().put("active", active))
    }

    @PluginMethod
    fun takeBackgroundChange(call: PluginCall) = call.resolve(JSObject().put("changed", HealthChangeWorker.takeChange(context)))

    private fun days(call: PluginCall): Long = (call.getInt("sinceDays") ?: 30).coerceIn(1, 30).toLong()

    private fun run(call: PluginCall, work: suspend () -> Unit) {
        if (availability() != "available") return call.reject("Health Connect is not available.", "UNAVAILABLE")
        scope.launch {
            try {
                work()
            } catch (error: CancellationException) {
                throw error
            } catch (_: CursorExpiredException) {
                call.reject("The sync position expired.", "CURSOR_EXPIRED")
            } catch (_: SecurityException) {
                call.reject("Health access is missing.", "PERMISSION_MISSING")
            } catch (_: Exception) {
                call.reject("Health Connect could not be read.", "SOURCE_FAILED")
            }
        }
    }

    private companion object {
        const val PROVIDER = "com.google.android.apps.healthdata"
    }
}
