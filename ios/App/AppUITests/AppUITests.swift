import XCTest

/// Runs the demo build in the simulator: no Supabase project, only synthetic data.
final class AppUITests: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(de)", "-AppleLocale", "de_CH"]
    }

    private func picture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// Synthetic demo content only, so the element tree may appear in the public log.
    private func check(_ passed: Bool, _ what: String) {
        if !passed { print(app.debugDescription) }
        XCTAssertTrue(passed, what)
    }

    private func openSettings() {
        // The demo account's page is reached the way a user reaches it: menu, then settings.
        let menu = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Menü' OR label CONTAINS[c] 'Menu'")).firstMatch
        let link = app.webViews.links.matching(NSPredicate(format: "label CONTAINS[c] 'Menü' OR label CONTAINS[c] 'Menu'")).firstMatch
        if menu.waitForExistence(timeout: 10) { menu.tap() } else { link.tap() }
    }

    /// Runs in the page of the app (MainViewController.swift, simulator debug builds only) and returns the answer.
    private func inPage(_ script: String, timeout: TimeInterval) -> String {
        app.launchEnvironment["MYLVL_TEST_SCRIPT"] = script
        app.launch()
        let label = app.staticTexts["mylvl-test-result"]
        XCTAssertTrue(label.waitForExistence(timeout: 60), "test label")
        let finished = NSPredicate(format: "NOT (label BEGINSWITH 'running')")
        _ = XCTWaiter().wait(for: [XCTNSPredicateExpectation(predicate: finished, object: label)], timeout: timeout)
        print("in page: \(label.label)")
        return label.label
    }

    private static let helpers = """
        const wait = async (what, check, seconds) => { const end = Date.now() + seconds * 1000; while (Date.now() < end) { const value = check(); if (value) return value; await new Promise((r) => setTimeout(r, 300)); } const late = check(); if (late) return late; throw new Error("timeout: " + what + " " + document.body.innerText.slice(0, 200)); };
        const go = (path) => { history.pushState({}, "", path); dispatchEvent(new PopStateEvent("popstate")); };
        const outside = () => performance.getEntriesByType("resource").map(({ name }) => name).filter((name) => !name.startsWith(location.origin) && !/^(data|blob):/.test(name));
        """

    /// Demo account only: a wrong password changes nothing, the right one ends the account and the session.
    func testDeleteDemoAccount() {
        let answer = inPage(Self.helpers + """
            const fill = (field, text) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, text); field.dispatchEvent(new Event("input", { bubbles: true })); };
            const find = (selector) => document.querySelector('[data-testid="native-account-deletion"] ' + selector);
            (await wait("start", () => document.querySelector('[data-testid="native-test-build"] button'), 60)).click();
            await wait("signed in", () => !document.querySelector('[data-testid="native-test-build"]'), 90);
            go("/settings");
            (await wait("card", () => find("button"), 30)).click();
            await wait("form", () => find("form"), 10);
            const early = find("button[type=submit]").disabled;
            fill(find("input[type=text]"), "LÖSCHEN");
            fill(find("input[type=password]"), "wrong-password");
            await new Promise((r) => setTimeout(r, 300));
            if (find("button[type=submit]").disabled) fill(find("input[type=text]"), "DELETE");
            (await wait("submit", () => find("button[type=submit]:not([disabled])"), 10)).click();
            await wait("wrong password", () => /Passwort stimmt nicht|password is wrong/.test(find("form")?.innerText ?? ""), 20);
            fill(find("input[type=password]"), "demo-mylvl");
            (await wait("submit again", () => find("button[type=submit]:not([disabled])"), 10)).click();
            await wait("notice", () => document.querySelector('[data-testid="native-account-deleted"]'), 30);
            // The sign-in page follows the notice; it never appears while the session still exists.
            const signedOut = Boolean(await wait("sign-in page after the deletion", () => document.querySelector('[data-testid="native-test-build"]'), 30));
            return JSON.stringify({ early, signedOut });
            """, timeout: 200)
        picture("7-account-deleted")
        XCTAssertTrue(answer.contains("\"early\":true,\"signedOut\":true"), answer)
    }

    /// The demo app reads a synthetic screenshot with the engine from the app package.
    func testScreenshotImportFromTheAppPackage() {
        let answer = inPage(Self.helpers + """
            (await wait("start", () => document.querySelector('[data-testid="native-test-build"] button'), 60)).click();
            await wait("signed in", () => !document.querySelector('[data-testid="native-test-build"]'), 90);
            go("/import");
            const input = await wait("file input", () => document.querySelector('input[type="file"]'), 30);
            const canvas = document.createElement("canvas");
            canvas.width = 1080; canvas.height = 1600;
            const draw = canvas.getContext("2d");
            draw.fillStyle = "#fff"; draw.fillRect(0, 0, 1080, 1600);
            draw.fillStyle = "#000"; draw.font = "bold 64px sans-serif";
            ["Running", "12.11.2026 07:15", "Distance 8.42 km", "Duration 42:10", "Calories 512 kcal"].forEach((line, index) => draw.fillText(line, 80, 200 + index * 180));
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
            const files = new DataTransfer();
            files.items.add(new File([blob], "synthetic.png", { type: "image/png" }));
            input.files = files.files;
            input.dispatchEvent(new Event("change", { bubbles: true }));
            (await wait("analyse button", () => document.querySelector("button.analyze-button:not([disabled])"), 20)).click();
            await wait("recognised values", () => document.querySelector(".cp-import-preview"), 150);
            return JSON.stringify({ values: document.querySelector(".cp-import-figures").innerText.replace(/\\s+/g, " "), outside: outside() });
            """, timeout: 240)
        picture("6-import")
        XCTAssertTrue(answer.hasPrefix("done"), answer)
        XCTAssertTrue(answer.contains("8.4") || answer.contains("8,4"), answer)
        XCTAssertTrue(answer.contains("\"outside\":[]"), answer)
    }

    /// The pose model from the app package finds the person on MediaPipe's public test picture (downloaded by the CI job).
    func testPoseModelFromTheAppPackage() throws {
        guard let photo = FileManager.default.contents(atPath: "/tmp/mylvl-pose.jpg") else { return XCTFail("test picture is missing") }
        let answer = inPage(Self.helpers + """
            const vision = await import(new URL("/media/pose/vision_bundle.mjs", location.href).href);
            const files = await vision.FilesetResolver.forVisionTasks(new URL("/media/pose/wasm", location.href).href);
            const bitmap = await createImageBitmap(await (await fetch("data:image/jpeg;base64,\(photo.base64EncodedString())")).blob());
            const canvas = document.createElement("canvas");
            canvas.width = bitmap.width; canvas.height = bitmap.height;
            canvas.getContext("2d").drawImage(bitmap, 0, 0);
            const model = await vision.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: new URL("/media/pose/pose_landmarker_lite.task", location.href).href, delegate: "CPU" }, runningMode: "VIDEO", numPoses: 1 });
            const begun = performance.now();
            let last;
            for (let at = 1; at <= 5; at += 1) last = model.detectForVideo(canvas, at);
            const ms = Math.round((performance.now() - begun) / 5);
            model.close();
            return JSON.stringify({ people: last.landmarks.length, enough: (last.landmarks[0] ?? []).filter((point) => point.visibility > 0.5).length >= 25, ms, outside: outside() });
            """, timeout: 120)
        XCTAssertTrue(answer.hasPrefix("done"), answer)
        XCTAssertTrue(answer.contains("\"people\":1,\"enough\":true"), answer)
        XCTAssertTrue(answer.contains("\"outside\":[]"), answer)
    }

    /// Runs first (XCTest sorts by name): it expects an installation nobody has signed in to.
    func testAppSignInRestartAndSignOut() {
        app.launch()
        // Opening a link can start the app again without the launch arguments, that is in the simulator's own language.
        let start = app.webViews.buttons.matching(NSPredicate(format: "label IN {'Demo starten', 'Start demo'}")).firstMatch
        check(start.waitForExistence(timeout: 90), "sign-in page of the demo build")
        picture("1-sign-in")

        // A forged link with session tokens must not sign anyone in; a cancelled provider sign-in is explained.
        if #available(iOS 16.4, *) {
            app.open(URL(string: "ch.mylvl.app://auth/callback#access_token=forged&refresh_token=forged")!)
            // The link can start the app anew, so it gets the time of a first start. A signed-in page never shows this button.
            let signedOut = start.waitForExistence(timeout: 90)
            check(signedOut, "still signed out after a forged link (app state \(app.state.rawValue), buttons on the page: \(app.webViews.buttons.count))")
            app.open(URL(string: "ch.mylvl.app://auth/callback?error=access_denied")!)
            let notice = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] 'Anmeldung wurde abgebrochen' OR label CONTAINS[c] 'Sign-in was cancelled'")).firstMatch
            check(notice.waitForExistence(timeout: 30), "cancelled sign-in is explained")
            picture("2-cancelled-link")
        }

        if !start.isHittable { app.swipeUp() }
        start.tap()
        check(start.waitForNonExistence(timeout: 30), "signed in")
        sleep(3)
        picture("3-dashboard")

        // Session restore from the Keychain after the app was ended.
        app.terminate()
        app.launch()
        check(app.webViews.firstMatch.waitForExistence(timeout: 60), "app content after a restart")
        sleep(5)
        picture("4-after-restart")
        XCTAssertFalse(start.exists, "still signed in after a restart")

        // Background and back.
        XCUIDevice.shared.press(.home)
        sleep(2)
        app.activate()
        XCTAssertFalse(start.waitForExistence(timeout: 3), "still signed in after the background")

        openSettings()
        sleep(1)
        picture("5-menu")
        let signOut = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Abmelden' OR label CONTAINS[c] 'Sign out'")).firstMatch
        check(signOut.waitForExistence(timeout: 20), "sign-out button in the menu")
        for _ in 0..<4 where !signOut.isHittable { app.swipeUp() }
        signOut.tap()
        check(start.waitForExistence(timeout: 30), "signed out")
    }
}
