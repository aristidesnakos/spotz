import SwiftUI

@main
struct SpotzApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .task { await model.refresh() }
                .onChange(of: scenePhase) {
                    // Pick up captures the share extension sent while the app was in the background.
                    if scenePhase == .active { Task { await model.refresh() } }
                }
        }
    }
}

enum Tab: String { case inbox, places, map, settings }

struct RootView: View {
    @Environment(AppModel.self) private var model
    // `-SpotzTab places` opens a given tab (used for App Store screenshots).
    @State private var tab = Tab(rawValue: UserDefaults.standard.string(forKey: "SpotzTab") ?? "") ?? .inbox

    var body: some View {
        TabView(selection: $tab) {
            InboxView()
                .tabItem { Label("Inbox", systemImage: "tray.and.arrow.down") }
                .badge(model.pending.count)
                .tag(Tab.inbox)
            PlacesListView()
                .tabItem { Label("Places", systemImage: "list.bullet") }
                .tag(Tab.places)
            MapScreen()
                .tabItem { Label("Map", systemImage: "map") }
                .tag(Tab.map)
            SettingsView()
                .tabItem { Label("Settings", systemImage: "gearshape") }
                .tag(Tab.settings)
        }
    }
}
