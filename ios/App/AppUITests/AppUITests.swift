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

    func testSignInRestartAndSignOut() {
        app.launch()
        // Opening a link can start the app again without the launch arguments, that is in the simulator's own language.
        let start = app.webViews.buttons.matching(NSPredicate(format: "label IN {'Demo starten', 'Start demo'}")).firstMatch
        check(start.waitForExistence(timeout: 90), "sign-in page of the demo build")
        picture("1-sign-in")

        // A forged link with session tokens must not sign anyone in; a cancelled provider sign-in is explained.
        if #available(iOS 16.4, *) {
            app.open(URL(string: "ch.mylvl.app://auth/callback#access_token=forged&refresh_token=forged")!)
            check(start.waitForExistence(timeout: 20), "still signed out after a forged link")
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
