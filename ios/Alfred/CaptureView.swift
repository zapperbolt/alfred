import SwiftUI

/// Main screen: the conversation with Alfred, a text box and a big mic button.
struct CaptureView: View {
    @Environment(Store.self) private var store
    @Environment(\.scenePhase) private var scenePhase
    @State private var speech = Speech()
    @State private var text = ""
    @State private var sending = false
    @State private var showSettings = false
    @FocusState private var typing: Bool

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if let me = store.me, !me.notion.connected {
                    Button { showSettings = true } label: {
                        Text("Connect Notion so Alfred can file things for you →")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(10)
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(style: .init(dash: [4])).foregroundStyle(.tertiary))
                    }
                    .padding(.horizontal)
                    .padding(.bottom, 4)
                }
                feed
                inputBar
            }
            .navigationTitle("Alfred")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showSettings = true } label: { Image(systemName: "gearshape") }
                        .accessibilityLabel("Settings")
                }
            }
            .sheet(isPresented: $showSettings, onDismiss: { Task { await store.refreshMe() } }) {
                SettingsView()
            }
        }
        .task { await store.load() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await store.load() } }
        }
    }

    private var feed: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 20) {
                    if store.captures.isEmpty {
                        VStack(spacing: 6) {
                            Text("What's on your mind?").font(.headline)
                            Text("Tap the mic and talk. Tasks, goals, ideas, how your day went. Alfred sorts it out.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                        }
                        .padding(.top, 120)
                        .padding(.horizontal, 40)
                    }
                    ForEach(store.captures.reversed()) { capture in
                        CaptureCard(capture: capture).id(capture.id)
                    }
                    Color.clear.frame(height: 1).id("bottom")
                }
                .padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: store.captures.count) {
                withAnimation { proxy.scrollTo("bottom") }
            }
            .onAppear { proxy.scrollTo("bottom") }
        }
    }

    private var inputBar: some View {
        VStack(spacing: 12) {
            if let err = speech.error ?? store.error {
                HStack {
                    Text(err).font(.caption).foregroundStyle(.red)
                    Spacer()
                    if let unsent = store.unsent {
                        Button("Retry") { Task { await send(unsent, source: "voice") } }
                            .font(.caption).buttonStyle(.bordered)
                    }
                }
            }
            if speech.state == .listening {
                Text(speech.transcript.isEmpty ? "Listening…" : speech.transcript)
                    .font(.subheadline)
                    .italic()
                    .foregroundStyle(.secondary)
                    .lineLimit(4)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }

            HStack(alignment: .bottom, spacing: 8) {
                TextField("Or type a thought…", text: $text, axis: .vertical)
                    .lineLimit(1...5)
                    .focused($typing)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 9)
                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                Button {
                    Task { await send(text, source: "text") }
                } label: {
                    Image(systemName: sending ? "ellipsis" : "arrow.up")
                        .font(.body.weight(.semibold))
                        .frame(width: 38, height: 38)
                        .background(Color(.label), in: Circle())
                        .foregroundStyle(Color(.systemBackground))
                }
                .disabled(sending || text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .opacity(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0.4 : 1)
                .accessibilityLabel("Send")
            }

            Button(action: toggleMic) {
                Image(systemName: speech.state == .listening ? "stop.fill" : "mic.fill")
                    .font(.system(size: 30, weight: .semibold))
                    .frame(width: 80, height: 80)
                    .background(speech.state == .listening ? Color.red : Color(.label), in: Circle())
                    .foregroundStyle(speech.state == .listening ? Color.white : Color(.systemBackground))
                    .shadow(radius: 6, y: 3)
                    .symbolEffect(.pulse, isActive: speech.state == .listening)
            }
            .accessibilityLabel(speech.state == .listening ? "Stop recording" : "Start recording")
            .sensoryFeedback(.impact, trigger: speech.state == .listening)
        }
        .padding(.horizontal)
        .padding(.top, 10)
        .padding(.bottom, 6)
        .background(.bar)
    }

    private func toggleMic() {
        typing = false
        Task {
            if speech.state == .listening {
                let heard = await speech.stop()
                if !heard.isEmpty { await send(heard, source: "voice") }
            } else {
                await speech.start()
            }
        }
    }

    private func send(_ value: String, source: String) async {
        sending = true
        let ok = await store.send(value, source: source)
        if ok, source == "text" { text = "" }
        if !ok, source == "voice" { text = value }  // keep the words editable on failure
        sending = false
    }
}
