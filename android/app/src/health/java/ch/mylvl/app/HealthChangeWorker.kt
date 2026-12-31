package ch.mylvl.app

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * Prepared background check, not used by any build yet: it only notes THAT workouts changed, so the app can update
 * when it is opened. No health value is stored or sent. It needs READ_HEALTH_DATA_IN_BACKGROUND, which no manifest
 * declares (separate Play approval); without it `set` answers false and nothing is scheduled. Android decides when
 * the check really runs, at most about every six hours.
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
            work.enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, PeriodicWorkRequestBuilder<HealthChangeWorker>(6, TimeUnit.HOURS).build())
            return true
        }

        fun takeChange(context: Context): Boolean {
            val prefs = preferences(context)
            val changed = prefs.getBoolean(CHANGED, false)
            if (changed) prefs.edit().putBoolean(CHANGED, false).apply()
            return changed
        }
    }
}
