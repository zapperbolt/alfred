import SwiftUI

@main
struct AlfredApp: App {
    @State private var store = Store()

    var body: some Scene {
        WindowGroup {
            CaptureView()
                .environment(store)
        }
    }
}
