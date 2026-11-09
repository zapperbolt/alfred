import SwiftUI

@main
struct AlfredApp: App {
    @State private var auth: Auth
    @State private var store: Store

    init() {
        let auth = Auth()
        _auth = State(initialValue: auth)
        _store = State(initialValue: Store(auth: auth))
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if auth.signedIn {
                    CaptureView()
                } else {
                    LoginView()
                }
            }
            .environment(auth)
            .environment(store)
        }
    }
}
