import Capacitor

class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        #if MYLVL_HEALTH
        // Only the health preview build contains the HealthKit plugin (docs/MOBILE_NATIVE.md).
        bridge?.registerPluginInstance(HealthKitPlugin())
        #endif
    }
}
