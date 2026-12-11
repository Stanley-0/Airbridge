import SwiftUI

@main
struct AirBridgeApp: App {
    @StateObject private var bridge = BridgeClient()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(bridge)
                .tint(BridgeTheme.cobalt)
        }
    }
}
