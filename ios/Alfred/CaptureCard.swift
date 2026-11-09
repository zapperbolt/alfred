import SwiftUI

/// One exchange: what you said, and Alfred's reply (thinking, review, saved or failed).
struct CaptureCard: View {
    let capture: Capture

    var body: some View {
        VStack(spacing: 8) {
            UserBubble(capture: capture)
            AlfredBubble(capture: capture)
        }
    }
}

private struct UserBubble: View {
    let capture: Capture
    var body: some View {
        HStack {
            Spacer(minLength: 40)
            VStack(alignment: .leading, spacing: 6) {
                Text(capture.rawInput)
                ForEach(Array(capture.answers.enumerated()), id: \.offset) { _, a in
                    Divider().overlay(Color(.systemBackground).opacity(0.3))
                    Text(a)
                }
            }
            .font(.subheadline)
            .padding(.horizontal, 14)
            .padding(.vertical, 9)
            .foregroundStyle(Color(.systemBackground))
            .background(Color(.label), in: UnevenRoundedRectangle(topLeadingRadius: 18, bottomLeadingRadius: 18, bottomTrailingRadius: 4, topTrailingRadius: 18))
        }
    }
}

private struct AlfredBubble: View {
    @Environment(Store.self) private var store
    let capture: Capture
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        HStack {
            content
                .font(.subheadline)
                .padding(14)
                .background(Color(.secondarySystemBackground), in: UnevenRoundedRectangle(topLeadingRadius: 18, bottomLeadingRadius: 4, bottomTrailingRadius: 18, topTrailingRadius: 18))
            Spacer(minLength: 24)
        }
    }

    @ViewBuilder private var content: some View {
        switch capture.status {
        case .processing, .saving:
            HStack(spacing: 8) {
                ProgressView()
                Text(capture.status == .processing ? "Thinking it through…" : "Filing it in Notion…")
                    .foregroundStyle(.secondary)
            }
        case .saved:
            VStack(alignment: .leading, spacing: 8) {
                Text("Saved to Notion.").foregroundStyle(.secondary)
                ForEach(capture.saved, id: \.self) { s in
                    HStack(spacing: 8) {
                        KindBadge(text: Kind(rawValue: s.kind)?.label ?? s.kind)
                        Text(s.title).lineLimit(1)
                        if let url = s.url.flatMap(URL.init(string:)) {
                            Link(destination: url) { Image(systemName: "arrow.up.right.square") }
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        case .failed where capture.proposal == nil:
            VStack(alignment: .leading, spacing: 8) {
                Text(capture.error ?? "That didn't work.").foregroundStyle(.red)
                Text("Your original words are kept.").font(.caption).foregroundStyle(.secondary)
                HStack {
                    Button("Try again") { run { try await store.api.retry(capture.id) } }
                        .buttonStyle(.borderedProminent)
                    if store.me?.notion.connected == true {
                        Button("Save to Inbox as is") { run { try await store.api.confirm(capture.id, items: []) } }
                            .buttonStyle(.bordered)
                    }
                }
                .disabled(busy)
                errorLine
            }
        case .failed, .needsReview:
            VStack(alignment: .leading, spacing: 8) {
                if capture.status == .failed, let e = capture.error {
                    Text(e).foregroundStyle(.red)
                }
                ReviewForm(capture: capture, busy: busy, run: run)
                    .id("\(capture.answers.count):\(capture.proposal?.summary ?? "")")
                errorLine
            }
        case .discarded:
            EmptyView()
        }
    }

    @ViewBuilder private var errorLine: some View {
        if let error { Text(error).font(.caption).foregroundStyle(.red) }
    }

    private func run(_ action: @escaping () async throws -> Capture) {
        busy = true
        error = nil
        Task {
            do { try await store.act(action) } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

struct KindBadge: View {
    let text: String
    var body: some View {
        Text(text)
            .font(.caption2.weight(.medium))
            .padding(.horizontal, 7)
            .padding(.vertical, 3)
            .background(Color(.tertiarySystemFill), in: Capsule())
    }
}

/// Lets you correct what Alfred understood before anything is written to Notion.
private struct ReviewForm: View {
    @Environment(Store.self) private var store
    let capture: Capture
    let busy: Bool
    let run: (@escaping () async throws -> Capture) -> Void

    @State private var items: [Item]
    @State private var answer = ""

    init(capture: Capture, busy: Bool, run: @escaping (@escaping () async throws -> Capture) -> Void) {
        self.capture = capture
        self.busy = busy
        self.run = run
        _items = State(initialValue: (capture.proposal?.items ?? []).map { item in
            var i = item
            i.action = item.duplicateOfId == nil ? "create" : "skip"
            return i
        })
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let summary = capture.proposal?.summary { Text(summary) }

            // Index identity keeps text fields focused while you edit.
            ForEach(items.indices, id: \.self) { i in
                ItemEditor(item: $items[i])
            }

            if let q = capture.proposal?.clarifyingQuestion, capture.status == .needsReview {
                VStack(alignment: .leading, spacing: 8) {
                    Text(q).fontWeight(.medium)
                    HStack {
                        TextField("Your answer", text: $answer)
                            .textFieldStyle(.roundedBorder)
                            .onSubmit(sendAnswer)
                        Button("Answer", action: sendAnswer)
                            .buttonStyle(.bordered)
                            .disabled(busy || answer.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                }
                .padding(10)
                .background(Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 12))
            }

            let connected = store.me?.notion.connected == true
            HStack {
                Button {
                    let toSave = items
                    run { try await store.api.confirm(capture.id, items: toSave) }
                } label: {
                    if busy { ProgressView() } else { Text("Save to Notion") }
                }
                .buttonStyle(.borderedProminent)
                .disabled(busy || !connected)
                Button("Discard") { run { try await store.api.discard(capture.id) } }
                    .buttonStyle(.borderless)
                    .disabled(busy)
            }
            if !connected {
                Text("Connect Notion in Settings to save.").font(.caption).foregroundStyle(.secondary)
            }
        }
    }

    private func sendAnswer() {
        let a = answer.trimmingCharacters(in: .whitespaces)
        guard !a.isEmpty else { return }
        run { try await store.api.answer(capture.id, a) }
    }
}

private struct ItemEditor: View {
    @Binding var item: Item

    private var included: Binding<Bool> {
        Binding(get: { item.action != "skip" }, set: { item.action = $0 ? "create" : "skip" })
    }

    private var due: Binding<Date> {
        Binding(
            get: { item.dueDate.flatMap(Self.iso.date(from:)) ?? Date() },
            set: { item.dueDate = Self.iso.string(from: $0) }
        )
    }

    private static let iso: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Picker("Type", selection: $item.kind) {
                    ForEach(Kind.allCases.filter { $0 != .habitCheckin || item.relatedHabitId != nil }) { k in
                        Text(k.label).tag(k)
                    }
                }
                .pickerStyle(.menu)
                .labelsHidden()
                if item.duplicateOfId != nil { KindBadge(text: "Already in Notion") }
                Spacer()
                Toggle("Save", isOn: included).labelsHidden()
            }
            TextField("Title", text: $item.title, axis: .vertical)
                .lineLimit(1...4)
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .background(Color(.systemBackground), in: RoundedRectangle(cornerRadius: 8))
            if item.kind == .task || item.kind == .goal {
                HStack {
                    if item.dueDate != nil {
                        DatePicker("Due", selection: due, displayedComponents: .date).labelsHidden()
                        Button { item.dueDate = nil } label: { Image(systemName: "xmark.circle.fill") }
                            .foregroundStyle(.secondary)
                    } else {
                        Button("Add due date") { item.dueDate = Self.iso.string(from: Date()) }
                            .font(.caption)
                    }
                    Spacer()
                    if item.kind == .task {
                        Picker("Priority", selection: Binding(get: { item.priority ?? "" }, set: { item.priority = $0.isEmpty ? nil : $0 })) {
                            Text("No priority").tag("")
                            Text("High").tag("high")
                            Text("Medium").tag("medium")
                            Text("Low").tag("low")
                        }
                        .pickerStyle(.menu)
                        .labelsHidden()
                    }
                }
            }
            if item.kind == .habit {
                TextField("How often?", text: Binding(get: { item.frequency ?? "" }, set: { item.frequency = $0.isEmpty ? nil : $0 }))
                    .textFieldStyle(.roundedBorder)
            }
        }
        .padding(10)
        .background(Color(.systemBackground).opacity(0.6), in: RoundedRectangle(cornerRadius: 12))
        .opacity(item.action == "skip" ? 0.5 : 1)
    }
}
