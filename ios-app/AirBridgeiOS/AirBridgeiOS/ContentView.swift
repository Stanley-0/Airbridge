import SwiftUI

struct ContentView: View {
    @EnvironmentObject private var bridge: BridgeClient

    var body: some View {
        Group {
            if bridge.connectedBaseURL == nil {
                ConnectView()
            } else {
                TabView {
                    SendToPCView()
                        .tabItem {
                            Label("Send to PC", systemImage: "arrow.up.doc.fill")
                        }

                    FromPCView()
                        .tabItem {
                            Label("From PC", systemImage: "arrow.down.doc.fill")
                        }
                        .badge(bridge.pcOutboxFiles.count)

                    NotesBridgeView()
                        .tabItem {
                            Label("Notes", systemImage: "note.text")
                        }
                }
            }
        }
        .animation(.easeInOut(duration: 0.2), value: bridge.connectedBaseURL != nil)
    }
}
