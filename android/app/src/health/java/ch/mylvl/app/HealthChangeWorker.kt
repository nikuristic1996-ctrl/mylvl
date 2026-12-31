package ch.mylvl.app

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Prepared background check, not used by any build yet: it only notes THAT workouts changed, so the app can update
 * when it is opened. No health value is stored or sent. It needs READ_HEALTH_DATA_IN_BACKGROUND, which no manifest
 * declares (separate Play approval); without it `set` answers false and nothing is scheduled. Android decides when
 * the check really runs, at most about every six hours. One unique job, so two never run at the same time; at most
 * three attempts per run with growing pauses, then it waits for the next regular run.
 */
class HealthChangeWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {

    override suspend fun doWork(): Result {
        val client = HealthConnectClient.getOrCreate(applicationContext)
        if (!allowed(client)) return Result.success()
        val prefs = preferences(applicationContext)
        return try {
            val changes = prefs.getString(TOKEN, null)?.let { client.getChanges(it) }
            val fresh = changes == null || changes.changesTokenExpired
            val next = if (fresh) client.getChangesToken(ChangesTokenRequest(setOf(ExerciseSessionRecord::class))) else changes.nextChangesToken
            prefs.edit().putString(TOKEN, next)
                .putBoolean(CHANGED, prefs.getBoolean(CHANGED, false) || changes?.changesTokenExpired == true || changes?.changes?.isNotEmpty() == true).apply()
            Result.success()
        } catch (_: SecurityException) {
            Result.success() // access revoked
        } catch (_: Exception) {
            if (runAttemptCount < 3) Result.retry() else Result.success()
        }
    }

    companion object {
        private const val NAME = "mylvl-health-change"
        private const val TOKEN = "token"
        private const val CHANGED = "changed"

        private fun preferences(context: Context) = context.getSharedPreferences(NAME, Context.MODE_PRIVATE)

        private suspend fun allowed(client: HealthConnectClient): Boolean =
            client.features.getFeatureStatus(HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE &&
                HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND in client.permissionController.getGrantedPermissions()

        suspend fun set(context: Context, enabled: Boolean): Boolean {
            val work = WorkManager.getInstance(context)
            if (!enabled || !allowed(HealthConnectClient.getOrCreate(context))) {
                work.cancelUniqueWork(NAME)
                preferences(context).edit().clear().apply()
                return false
            }
            work.enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, request())
            return true
        }

        /** A connection is required because a change is only useful once a server sync can follow. */
        fun request(): PeriodicWorkRequest = PeriodicWorkRequestBuilder<HealthChangeWorker>(6, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).setRequiresBatteryNotLow(true).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.MINUTES)
            .build()

        suspend fun scheduled(context: Context): Int = withContext(Dispatchers.IO) {
            WorkManager.getInstance(context).getWorkInfosForUniqueWork(NAME).get().count { !it.state.isFinished }
        }

        fun takeChange(context: Context): Boolean {
            val prefs = preferences(context)
            val changed = prefs.getBoolean(CHANGED, false)
            if (changed) prefs.edit().putBoolean(CHANGED, false).apply()
            return changed
        }
    }
}
