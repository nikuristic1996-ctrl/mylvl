#if MYLVL_HEALTH && MYLVL_HEALTH_BACKGROUND
import BackgroundTasks
import Foundation
import HealthKit

/// Prepared background check, in no delivered build: it needs the extra flag MYLVL_HEALTH_BACKGROUND, the background-delivery
/// entitlement and two Info.plist keys, which only the compile check in mobile-ios.yml adds. It notes only THAT workouts
/// changed, so the app can update when it is opened; no health value is stored or sent.
/// iOS alone decides when it runs: HealthKit wakes the app at most hourly, a refresh task may run rarely or never, both stop
/// when the user ends the app in the app switcher, and health data cannot be read while the phone is locked.
enum HealthBackground {
    static let taskId = "ch.mylvl.app.health-check"
    private static let store = HKHealthStore()
    private static var observer: HKObserverQuery?
    private static let enabledKey = "mylvl.health.background"
    private static let changedKey = "mylvl.health.changed"
    private static let retryKey = "mylvl.health.background.failures"

    /// Must run before the app has finished launching: iOS starts the app in the background just for this.
    static func launch() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: taskId, using: nil) { task in
            schedule()
            check { task.setTaskCompleted(success: $0) }
        }
        if UserDefaults.standard.bool(forKey: enabledKey) { observe() }
    }

    static func set(_ enabled: Bool, done: @escaping (Bool) -> Void) {
        if let observer = observer { store.stop(observer) }
        observer = nil
        guard enabled else {
            for key in [enabledKey, changedKey, retryKey] { UserDefaults.standard.removeObject(forKey: key) }
            BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: taskId)
            store.disableAllBackgroundDelivery { _, _ in done(false) }
            return
        }
        store.enableBackgroundDelivery(for: .workoutType(), frequency: .hourly) { allowed, _ in
            guard allowed else { return done(false) }
            UserDefaults.standard.set(true, forKey: enabledKey)
            DispatchQueue.main.async { observe(); schedule(); done(true) }
        }
    }

    static func takeChange() -> Bool {
        let changed = UserDefaults.standard.bool(forKey: changedKey)
        UserDefaults.standard.removeObject(forKey: changedKey)
        return changed
    }

    private static func observe() {
        guard observer == nil else { return }
        let query = HKObserverQuery(sampleType: .workoutType(), predicate: nil) { _, complete, error in
            if error == nil { UserDefaults.standard.set(true, forKey: changedKey) }
            complete() // without it HealthKit stops waking the app after three attempts
        }
        observer = query
        store.execute(query)
    }

    /// One pending request at a time (iOS replaces an earlier one with the same name); 6 hours, doubled per failure up to 24.
    private static func schedule() {
        guard UserDefaults.standard.bool(forKey: enabledKey) else { return }
        let request = BGAppRefreshTaskRequest(identifier: taskId)
        let failures = min(UserDefaults.standard.integer(forKey: retryKey), 2)
        request.earliestBeginDate = Date().addingTimeInterval(6 * 3_600 * pow(2, Double(failures)))
        try? BGTaskScheduler.shared.submit(request)
    }

    private static func check(done: @escaping (Bool) -> Void) {
        let recent = HKQuery.predicateForSamples(withStart: Date().addingTimeInterval(-86_400), end: nil)
        store.execute(HKSampleQuery(sampleType: .workoutType(), predicate: recent, limit: 1, sortDescriptors: nil) { _, samples, error in
            let defaults = UserDefaults.standard
            defaults.set(error == nil ? 0 : defaults.integer(forKey: retryKey) + 1, forKey: retryKey)
            if samples?.isEmpty == false { defaults.set(true, forKey: changedKey) }
            done(error == nil)
        })
    }
}
#endif
