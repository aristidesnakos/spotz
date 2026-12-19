import SwiftUI

@main
struct SpotzApp: App {
    var body: some Scene {
        WindowGroup {
            // M0: the date check is the whole app until its gate is logged.
            DateCheckView()
        }
    }
}
