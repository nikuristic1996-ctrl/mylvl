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

    private func text(_ part: String) -> XCUIElement {
        app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", part)).firstMatch
    }

    private func openSettings() {
        // The demo account's page is reached the way a user reaches it: menu, then settings.
        let menu = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Menü' OR label CONTAINS[c] 'Menu'")).firstMatch
        let link = app.webViews.links.matching(NSPredicate(format: "label CONTAINS[c] 'Menü' OR label CONTAINS[c] 'Menu'")).firstMatch
        if menu.waitForExistence(timeout: 10) { menu.tap() } else { link.tap() }
    }

    func testSignInRestartAndSignOut() {
        app.launch()
        let start = app.webViews.buttons["Demo starten"]
        XCTAssertTrue(start.waitForExistence(timeout: 90), "sign-in page of the demo build")
        picture("1-sign-in")

        // A forged link with session tokens must not sign anyone in; a cancelled provider sign-in is explained.
        if #available(iOS 16.4, *) {
            app.open(URL(string: "ch.mylvl.app://auth/callback#access_token=forged&refresh_token=forged")!)
            XCTAssertTrue(start.waitForExistence(timeout: 20))
            app.open(URL(string: "ch.mylvl.app://auth/callback?error=access_denied")!)
            XCTAssertTrue(text("Anmeldung wurde abgebrochen").waitForExistence(timeout: 20), "cancelled sign-in is explained")
            picture("2-cancelled-link")
        }

        if !start.isHittable { app.swipeUp() }
        start.tap()
        XCTAssertTrue(start.waitForNonExistence(timeout: 30), "signed in")
        sleep(3)
        picture("3-dashboard")

        // Session restore from the Keychain after the app was ended.
        app.terminate()
        app.launch()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 60))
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
        let signOut = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Abmelden'")).firstMatch
        XCTAssertTrue(signOut.waitForExistence(timeout: 20))
        for _ in 0..<4 where !signOut.isHittable { app.swipeUp() }
        signOut.tap()
        XCTAssertTrue(start.waitForExistence(timeout: 30), "signed out")
    }
}
