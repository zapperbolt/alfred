import AuthenticationServices
import SwiftUI

struct SettingsView: View {
    @Environment(Store.self) private var store
    @Environment(Auth.self) private var auth
    @Environment(\.dismiss) private var dismiss
    @Environment(\.webAuthenticationSession) private var webAuth
    @State private var busy = false
    @State private var message: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    if let me = store.me {
                        if me.notion.connected {
                            LabeledContent("Connected to", value: me.notion.workspaceName ?? "your workspace")
                            if let url = me.notion.rootPageUrl.flatMap(URL.init(string:)) {
                                Link("Open Alfred in Notion", destination: url)
                            }
                            Button("Disconnect", role: .destructive) {
                                Task {
                                    busy = true
                                    try? await store.api.notionDisconnect()
                                    await store.refreshMe()
                                    busy = false
                                }
                            }
                        } else {
                            Button {
                                Task { await connectNotion() }
                            } label: {
                                HStack {
                                    Text("Connect Notion")
                                    if busy { Spacer(); ProgressView() }
                                }
                            }
                        }
                    } else {
                        ProgressView()
                    }
                    if let message { Text(message).font(.footnote) }
                } header: {
                    Text("Notion")
                } footer: {
                    Text("Alfred creates an \"Alfred\" page with Inbox, Tasks, Journal, Goals, Habits and Ideas & Memories databases. When Notion asks which pages to share, pick any page.")
                }
                .disabled(busy)

                Section("Voice") {
                    Text("Speech is turned into text on your iPhone.")
                        .foregroundStyle(.secondary)
                }

                Section("Server") {
                    Text(Config.apiURL.absoluteString).font(.footnote.monospaced()).foregroundStyle(.secondary)
                }

                if Config.authEnabled {
                    Section {
                        Button("Sign out", role: .destructive) { auth.signOut() }
                    }
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .task { await store.refreshMe() }
        }
    }

    private func connectNotion() async {
        busy = true
        message = nil
        defer { busy = false }
        do {
            let url = try await store.api.notionAuthorizeURL()
            let callback = try await webAuth.authenticate(using: url, callbackURLScheme: "alfred", preferredBrowserSession: .shared)
            let status = URLComponents(url: callback, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "notion" })?.value
            message = switch status {
            case "connected": "Notion is connected. Alfred set up your databases."
            case "cancelled": "Notion connection was cancelled."
            case "invalid_state": "That connection link expired. Try again."
            default: "Couldn't finish connecting Notion. Try again, and share at least one page with Alfred."
            }
            await store.refreshMe()
        } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
            message = nil
        } catch {
            message = error.localizedDescription
        }
    }
}

struct LoginView: View {
    @Environment(Auth.self) private var auth
    @State private var email = ""
    @State private var code = ""
    @State private var sent = false
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            Spacer()
            VStack(alignment: .leading, spacing: 4) {
                Text("Alfred").font(.largeTitle.bold())
                Text("Speak your thoughts. Alfred files them in Notion.").foregroundStyle(.secondary)
            }
            if !sent {
                TextField("you@example.com", text: $email)
                    .textContentType(.emailAddress)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .textFieldStyle(.roundedBorder)
                Button { go { try await auth.sendCode(email: email); sent = true } } label: {
                    Text("Email me a code").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(busy || email.isEmpty)
            } else {
                Text("Enter the code sent to \(email).").foregroundStyle(.secondary)
                TextField("123456", text: $code)
                    .textContentType(.oneTimeCode)
                    .keyboardType(.numberPad)
                    .textFieldStyle(.roundedBorder)
                Button { go { try await auth.verify(email: email, code: code) } } label: {
                    Text("Sign in").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(busy || code.isEmpty)
                Button("Use a different email") { sent = false; code = "" }
            }
            if let error { Text(error).font(.footnote).foregroundStyle(.red) }
            Spacer()
        }
        .padding(28)
    }

    private func go(_ work: @escaping () async throws -> Void) {
        busy = true
        error = nil
        Task {
            do { try await work() } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}
