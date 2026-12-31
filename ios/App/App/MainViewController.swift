import Capacitor
import WebKit

class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        #if MYLVL_HEALTH
        // Only the health preview build contains the HealthKit plugin (docs/MOBILE_NATIVE.md).
        bridge?.registerPluginInstance(HealthKitPlugin())
        #endif
    }

    #if DEBUG && targetEnvironment(simulator)
    /// Simulator tests only (AppUITests): runs the test's script in the page and shows the answer in a label. Neither a
    /// release build nor any build for a real device contains this.
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard let script = ProcessInfo.processInfo.environment["MYLVL_TEST_SCRIPT"], let page = webView, view.viewWithTag(4711) == nil else { return }
        let label = UILabel(frame: CGRect(x: 0, y: 40, width: 200, height: 20))
        label.tag = 4711
        label.accessibilityIdentifier = "mylvl-test-result"
        label.text = "running"
        page.superview?.addSubview(label)
        if page.superview == nil { page.addSubview(label) }
        run(script, in: page, label)
    }

    /// Waits until the app's own page is loaded; a cold start in the simulator takes a while.
    private func run(_ script: String, in page: WKWebView, _ label: UILabel) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
            guard page.url?.scheme == "capacitor", !page.isLoading else { return self.run(script, in: page, label) }
            page.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
                switch result {
                case .success(let value): label.text = "done \(value)"
                case .failure(let error): label.text = "failed \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error.localizedDescription)"
                }
            }
        }
    }
    #endif
}
