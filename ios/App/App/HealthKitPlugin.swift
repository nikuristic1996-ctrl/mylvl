#if MYLVL_HEALTH
import Capacitor
import Foundation
import HealthKit
import UIKit

/// Contract: src/native/health/plugin.ts. Read-only; error messages never contain health values.
@objc(HealthKitPlugin)
public class HealthKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthKitPlugin"
    public let jsName = "MylvlHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getAvailability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "permissionStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readWorkouts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readSamples", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setBackgroundCheck", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeBackgroundChange", returnType: CAPPluginReturnPromise)
    ]

    private let store = HKHealthStore()
    private var observer: HKObserverQuery?
    private var changed = false
    private let pageSize = 50

    private func quantity(_ id: HKQuantityTypeIdentifier) -> HKQuantityType { HKQuantityType.quantityType(forIdentifier: id)! }
    private static let bpm = HKUnit.count().unitDivided(by: .minute())

    /// Only the workout group is offered: no released MYLVL feature needs the others.
    private func readTypes(_ group: String?) -> Set<HKObjectType> {
        guard group == "workouts" else { return [] }
        return [HKObjectType.workoutType(), quantity(.distanceWalkingRunning), quantity(.distanceCycling), quantity(.distanceSwimming),
                quantity(.activeEnergyBurned), quantity(.heartRate)]
    }

    private func unavailable(_ call: CAPPluginCall) -> Bool {
        if HKHealthStore.isHealthDataAvailable() { return false }
        call.reject("Apple Health is not available.", "UNAVAILABLE")
        return true
    }

    @objc func getAvailability(_ call: CAPPluginCall) {
        call.resolve(["status": HKHealthStore.isHealthDataAvailable() ? "available" : "unsupported"])
    }

    /// iOS never tells an app whether reading was refused; it only says whether the question was already asked.
    @objc func permissionStatus(_ call: CAPPluginCall) {
        if unavailable(call) { return }
        let types = readTypes(call.getString("group"))
        if types.isEmpty { return call.resolve(["status": "denied"]) }
        store.getRequestStatusForAuthorization(toShare: [], read: types) { status, _ in
            call.resolve(["status": status == .unnecessary ? "unknown" : "denied"])
        }
    }

    @objc func requestPermission(_ call: CAPPluginCall) {
        if unavailable(call) { return }
        let types = readTypes(call.getString("group"))
        if types.isEmpty { return call.resolve(["status": "denied"]) }
        store.requestAuthorization(toShare: [], read: types) { asked, _ in
            call.resolve(["status": asked ? "unknown" : "denied"])
        }
    }

    /// Cursor: HealthKit's query anchor. It covers new, changed (delete + add) and deleted workouts and does not expire.
    @objc func readWorkouts(_ call: CAPPluginCall) {
        if unavailable(call) { return }
        var anchor: HKQueryAnchor?
        if let cursor = call.getString("cursor") {
            guard let data = Data(base64Encoded: cursor),
                  let saved = try? NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: data) else {
                return call.reject("The sync position is not readable.", "CURSOR_EXPIRED")
            }
            anchor = saved
        }
        let limit = pageSize
        let query = HKAnchoredObjectQuery(type: .workoutType(), predicate: since(call), anchor: anchor, limit: limit) { [weak self] _, samples, deleted, next, error in
            guard let self = self else { return }
            guard error == nil, let next = next, let position = try? NSKeyedArchiver.archivedData(withRootObject: next, requiringSecureCoding: true) else {
                return self.reject(call, error)
            }
            let workouts = (samples ?? []).compactMap { $0 as? HKWorkout }
            let deletedIds = (deleted ?? []).map { $0.uuid.uuidString }
            self.describe(workouts) { records in
                call.resolve(["records": records, "deletedIds": deletedIds, "cursor": position.base64EncodedString(),
                              "hasMore": workouts.count + deletedIds.count >= limit])
            }
        }
        store.execute(query)
    }

    private func since(_ call: CAPPluginCall) -> NSPredicate {
        let days = min(max(call.getInt("sinceDays") ?? 30, 1), 30)
        return HKQuery.predicateForSamples(withStart: Date().addingTimeInterval(-Double(days) * 86_400), end: nil, options: .strictStartDate)
    }

    private func reject(_ call: CAPPluginCall, _ error: Error?) {
        let code = (error as? HKError)?.code
        if code == .errorAuthorizationDenied || code == .errorAuthorizationNotDetermined {
            call.reject("Health access is missing.", "PERMISSION_MISSING")
        } else {
            call.reject("Apple Health could not be read.", "SOURCE_FAILED")
        }
    }

    private func describe(_ workouts: [HKWorkout], done: @escaping ([JSObject]) -> Void) {
        let group = DispatchGroup()
        let lock = NSLock()
        var records = [JSObject](repeating: [:], count: workouts.count)
        for (index, workout) in workouts.enumerated() {
            group.enter()
            heartRate(workout) { average, maximum in
                let record = self.record(workout, average, maximum)
                lock.lock()
                records[index] = record
                lock.unlock()
                group.leave()
            }
        }
        group.notify(queue: .global()) { done(records) }
    }

    private func heartRate(_ workout: HKWorkout, done: @escaping (Double?, Double?) -> Void) {
        let query = HKStatisticsQuery(quantityType: quantity(.heartRate), quantitySamplePredicate: HKQuery.predicateForObjects(from: workout),
                                      options: [.discreteAverage, .discreteMax]) { _, result, _ in
            done(result?.averageQuantity()?.doubleValue(for: Self.bpm), result?.maximumQuantity()?.doubleValue(for: Self.bpm))
        }
        store.execute(query)
    }

    private func total(_ workout: HKWorkout, _ id: HKQuantityTypeIdentifier, _ unit: HKUnit) -> Double? {
        if #available(iOS 16.0, *) { return workout.statistics(for: quantity(id))?.sumQuantity()?.doubleValue(for: unit) }
        return nil
    }

    private func record(_ workout: HKWorkout, _ average: Double?, _ maximum: Double?) -> JSObject {
        var distance: Double?
        var calories: Double?
        if #available(iOS 16.0, *) {
            distance = total(workout, .distanceWalkingRunning, .meter()) ?? total(workout, .distanceCycling, .meter()) ?? total(workout, .distanceSwimming, .meter())
            calories = total(workout, .activeEnergyBurned, .kilocalorie())
        } else {
            distance = workout.totalDistance?.doubleValue(for: .meter())
            calories = workout.totalEnergyBurned?.doubleValue(for: .kilocalorie())
        }
        let zone = (workout.metadata?[HKMetadataKeyTimeZone] as? String).flatMap { TimeZone(identifier: $0) }
        let manual = workout.metadata?[HKMetadataKeyWasUserEntered] as? Bool
        let format = ISO8601DateFormatter()
        func orNull(_ value: Double?) -> JSValue {
            if let value = value { return value }
            return NSNull()
        }
        return [
            "id": workout.uuid.uuidString,
            "originApp": workout.sourceRevision.source.bundleIdentifier,
            "kind": Self.kind(workout),
            "startedAt": format.string(from: workout.startDate),
            "endedAt": format.string(from: workout.endDate),
            "utcOffsetMinutes": orNull(zone.map { Double($0.secondsFromGMT(for: workout.startDate) / 60) }),
            "durationSeconds": workout.duration.rounded(),
            "distanceMeters": orNull(distance),
            "activeCaloriesKcal": orNull(calories),
            "averageHeartRateBpm": orNull(average),
            "maximumHeartRateBpm": orNull(maximum),
            "entry": manual == true ? "manual" : (manual == false ? "recorded" : "unknown"),
            "updatedAt": NSNull()
        ]
    }

    /// Names understood by src/native/health/healthAdapter.ts.
    private static func kind(_ workout: HKWorkout) -> String {
        let indoor = workout.metadata?[HKMetadataKeyIndoorWorkout] as? Bool == true
        switch workout.workoutActivityType {
        case .running: return indoor ? "treadmill_running" : "running"
        case .walking: return "walking"
        case .hiking: return "hiking"
        case .cycling: return indoor ? "indoor_cycling" : "cycling"
        case .swimming:
            let place = (workout.metadata?[HKMetadataKeySwimmingLocationType] as? NSNumber)?.intValue
            return place == HKWorkoutSwimmingLocationType.openWater.rawValue ? "swimming_open_water" : "swimming_pool"
        case .traditionalStrengthTraining: return "strength"
        case .functionalStrengthTraining: return "calisthenics"
        case .yoga: return "yoga"
        case .pilates: return "pilates"
        default: return "other"
        }
    }

    /// Same groups as on Android. No build asks for this access yet (see readTypes), so iOS answers "not determined".
    @objc func readSamples(_ call: CAPPluginCall) {
        if unavailable(call) { return }
        switch call.getString("group") {
        case "steps": readSteps(call)
        case "recovery":
            collect(call, [
                (HKCategoryType.categoryType(forIdentifier: .sleepAnalysis)!, { sample in
                    guard let sleep = sample as? HKCategorySample, Self.asleep.contains(sleep.value) else { return nil }
                    return ("sleep_duration", sleep.endDate.timeIntervalSince(sleep.startDate) / 60)
                }),
                (quantity(.restingHeartRate), { Self.value($0, "resting_heart_rate", Self.bpm) }),
                (quantity(.heartRateVariabilitySDNN), { Self.value($0, "hrv_sdnn", .secondUnit(with: .milli)) })
            ])
        case "body": collect(call, [(quantity(.bodyMass), { Self.value($0, "body_weight", .gramUnit(with: .kilo)) })])
        default: call.resolve(["samples": [JSObject]()])
        }
    }

    private typealias Reading = (metric: String, value: Double)

    /// Time asleep only, not time in bed. Raw values: unspecified/asleep 1, core 3, deep 4, REM 5 (the last three from iOS 16).
    private static let asleep: Set<Int> = [1, 3, 4, 5]

    private static func value(_ sample: HKSample, _ metric: String, _ unit: HKUnit) -> Reading? {
        (sample as? HKQuantitySample).map { (metric, $0.quantity.doubleValue(for: unit)) }
    }

    private func sampleObject(_ metric: String, _ value: Double, _ start: Date, _ end: Date, _ origin: String?) -> JSObject {
        let format = ISO8601DateFormatter()
        var originValue: JSValue = NSNull()
        if let origin = origin { originValue = origin }
        return ["metric": metric, "value": value, "startedAt": format.string(from: start), "endedAt": format.string(from: end), "originApp": originValue]
    }

    /// Statistics per day: HealthKit then removes the overlap between phone and watch steps.
    private func readSteps(_ call: CAPPluginCall) {
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: Date())
        let days = min(max(call.getInt("sinceDays") ?? 30, 1), 30)
        guard let first = calendar.date(byAdding: .day, value: -days, to: today) else { return reject(call, nil) }
        let query = HKStatisticsCollectionQuery(quantityType: quantity(.stepCount), quantitySamplePredicate: HKQuery.predicateForSamples(withStart: first, end: nil),
                                                options: .cumulativeSum, anchorDate: today, intervalComponents: DateComponents(day: 1))
        query.initialResultsHandler = { [weak self] _, result, error in
            guard let self = self else { return }
            guard error == nil, let result = result else { return self.reject(call, error) }
            let samples: [JSObject] = result.statistics().compactMap { day in
                day.sumQuantity().map { self.sampleObject("steps", $0.doubleValue(for: .count()), day.startDate, day.endDate, nil) }
            }
            call.resolve(["samples": samples])
        }
        store.execute(query)
    }

    private func collect(_ call: CAPPluginCall, _ sources: [(HKSampleType, (HKSample) -> Reading?)], found: [JSObject] = []) {
        guard let (type, read) = sources.first else { return call.resolve(["samples": found]) }
        let query = HKSampleQuery(sampleType: type, predicate: since(call), limit: 5_000, sortDescriptors: nil) { [weak self] _, samples, error in
            guard let self = self else { return }
            guard error == nil else { return self.reject(call, error) }
            let objects: [JSObject] = (samples ?? []).compactMap { sample in
                read(sample).map { self.sampleObject($0.metric, $0.value, sample.startDate, sample.endDate, sample.sourceRevision.source.bundleIdentifier) }
            }
            self.collect(call, Array(sources.dropFirst()), found: found + objects)
        }
        store.execute(query)
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        // Reading access is changed in the Health app (profile > apps); iOS offers no direct link to that page.
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else { return call.reject("Settings are not available.", "UNAVAILABLE") }
            UIApplication.shared.open(url) { opened in
                if opened { call.resolve() } else { call.reject("Settings are not available.", "UNAVAILABLE") }
            }
        }
    }

    /// Notes only THAT workouts changed while the app is running. Waking a closed app needs the separate
    /// background-delivery entitlement, which no delivered build requests (see HealthBackground.swift).
    @objc func setBackgroundCheck(_ call: CAPPluginCall) {
        if unavailable(call) { return }
        #if MYLVL_HEALTH_BACKGROUND
        DispatchQueue.main.async { HealthBackground.set(call.getBool("enabled") == true) { call.resolve(["active": $0]) } }
        #else
        DispatchQueue.main.async {
            if let observer = self.observer { self.store.stop(observer) }
            self.observer = nil
            self.changed = false
            guard call.getBool("enabled") == true else { return call.resolve(["active": false]) }
            let query = HKObserverQuery(sampleType: .workoutType(), predicate: nil) { [weak self] _, complete, error in
                if error == nil { DispatchQueue.main.async { self?.changed = true } }
                complete()
            }
            self.observer = query
            self.store.execute(query)
            call.resolve(["active": true])
        }
        #endif
    }

    @objc func takeBackgroundChange(_ call: CAPPluginCall) {
        #if MYLVL_HEALTH_BACKGROUND
        call.resolve(["changed": HealthBackground.takeChange()])
        #else
        DispatchQueue.main.async {
            call.resolve(["changed": self.changed])
            self.changed = false
        }
        #endif
    }
}
#endif
