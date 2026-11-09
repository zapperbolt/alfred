import SwiftUI

struct SettingsView: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss

    @State private var claudeKey = Secrets.get(.claudeAPIKey) ?? ""
    @State private var notionToken = Secrets.get(.notionToken) ?? ""
    @State private var model = Prefs.model
    @State private var settingUp = false
    @State private var message: String?
    @State private var notionReady = !Prefs.dataSources.isEmpty

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    SecureField("sk-ant-…", text: $claudeKey)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .onChange(of: claudeKey) { _, v in Secrets.set(.claudeAPIKey, v) }
                    Picker("Model", selection: $model) {
                        ForEach(Claude.models, id: \.id) { Text($0.label).tag($0.id) }
                    }
                    .onChange(of: model) { _, v in Prefs.model = v }
                } header: {
                    Text("Claude")
                } footer: {
                    Text("Create a key at console.anthropic.com → API keys. It's stored only in this iPhone's Keychain. Haiku costs a fraction of a cent per capture; Opus is smarter and costs more.")
                }

                Section {
                    SecureField("ntn_…", text: $notionToken)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .onChange(of: notionToken) { _, v in Secrets.set(.notionToken, v) }

                    if notionReady {
                        Label("Alfred's databases are set up", systemImage: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                        if let url = Prefs.notionRootURL.flatMap(URL.init(string:)) {
                            Link("Open Alfred in Notion", destination: url)
                        }
                        Button("Set up again in a new page", role: .destructive) {
                            Prefs.dataSources = [:]
                            Prefs.notionRootURL = nil
                            notionReady = false
                        }
                    } else {
                        Button {
                            Task { await setUp() }
                        } label: {
                            HStack {
                                Text("Set up Alfred in Notion")
                                if settingUp { Spacer(); ProgressView() }
                            }
                        }
                        .disabled(settingUp || notionToken.isEmpty)
                    }
                    if let message { Text(message).font(.footnote) }
                } header: {
                    Text("Notion")
                } footer: {
                    Text("""
                    1. Go to notion.so/profile/integrations → New integration (Internal), name it Alfred, copy the secret.
                    2. In Notion, open any page → ••• → Connections → add Alfred.
                    3. Paste the secret here and tap Set up. Alfred creates an "Alfred" page with Inbox, Tasks, Journal, Goals, Habits and Ideas & Memories.
                    """)
                }

                Section("Voice") {
                    Text("Speech is turned into text on your iPhone.").foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
    }

    private func setUp() async {
        settingUp = true
        message = nil
        defer { settingUp = false }
        do {
            let result = try await Notion.setUpWorkspace()
            Prefs.dataSources = result.dataSources
            Prefs.notionRootURL = result.rootURL
            notionReady = true
            message = "Done. Your Alfred page is ready in Notion."
            store.refreshSettings()
        } catch {
            message = error.localizedDescription
        }
    }
}
