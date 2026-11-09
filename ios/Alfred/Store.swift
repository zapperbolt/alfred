import Foundation
import Observation

/// Captures live on the phone; Claude understands them and Notion receives them. No server.
@MainActor
@Observable
final class Store {
    private(set) var captures: [Capture] = []  // newest first
    private(set) var hasClaudeKey = Secrets.get(.claudeAPIKey) != nil
    private(set) var notionReady = !Prefs.dataSources.isEmpty && Secrets.get(.notionToken) != nil
    var error: String?

    private let file: URL = {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appending(path: "captures.json")
    }()

    init() {
        if let data = try? Data(contentsOf: file),
           let saved = try? JSONDecoder().decode([Capture].self, from: data) {
            captures = saved
        }
        // Anything interrupted mid-way (app closed) is picked back up.
        for c in captures where c.status == .processing { process(c.id) }
        for i in captures.indices where captures[i].status == .saving {
            captures[i].status = .failed
            captures[i].error = "Saving was interrupted. Tap Save to Notion to finish."
        }
    }

    func refreshSettings() {
        hasClaudeKey = Secrets.get(.claudeAPIKey) != nil
        notionReady = !Prefs.dataSources.isEmpty && Secrets.get(.notionToken) != nil
    }

    // MARK: Capturing

    func send(_ text: String, source: String) {
        let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        let capture = Capture(source: source, rawInput: text)
        captures.insert(capture, at: 0)
        persist()  // saved before any AI runs, so nothing said is lost
        process(capture.id)
    }

    func answer(_ id: String, _ answer: String) {
        update(id) {
            $0.answers.append(answer)
            $0.status = .processing
        }
        process(id)
    }

    func retry(_ id: String) {
        update(id) {
            $0.status = .processing
            $0.error = nil
        }
        process(id)
    }

    func discard(_ id: String) {
        captures.removeAll { $0.id == id }
        persist()
    }

    private func process(_ id: String) {
        guard let capture = captures.first(where: { $0.id == id }) else { return }
        Task {
            do {
                let ds = Prefs.dataSources
                let context = notionReady ? await Notion.context(ds) : [:]
                let proposal = try await Claude.extract(capture.rawInput, context: context, answers: capture.answers)
                update(id) {
                    $0.proposal = proposal
                    $0.status = .needsReview
                    $0.error = nil
                }
            } catch {
                update(id) {
                    $0.status = .failed
                    $0.error = error.localizedDescription
                }
            }
        }
    }

    // MARK: Saving to Notion

    /// Saves the reviewed items. An empty selection still saves your words to the Inbox as a note.
    func confirm(_ id: String, items: [Item]) async {
        guard var capture = captures.first(where: { $0.id == id }) else { return }
        var items = items
        if !items.contains(where: { $0.action != "skip" }) {
            items = [Item(kind: .note, title: String(capture.rawInput.prefix(80)), details: "", intent: "passing_thought",
                          tags: [], action: "create")]
        }
        update(id) { $0.status = .saving }
        do {
            try await Notion.save(&capture, items: items, ds: Prefs.dataSources)
            capture.status = .saved
            capture.error = nil
        } catch {
            capture.status = .failed
            capture.error = "Couldn't save to Notion: \(error.localizedDescription) Your input is kept; try again."
        }
        let finished = capture
        update(id) { $0 = finished }
    }

    // MARK: Helpers

    private func update(_ id: String, _ change: (inout Capture) -> Void) {
        guard let i = captures.firstIndex(where: { $0.id == id }) else { return }
        change(&captures[i])
        persist()
    }

    private func persist() {
        // Keep the latest 200 locally; everything that matters lives in Notion.
        let keep = Array(captures.prefix(200))
        if let data = try? JSONEncoder().encode(keep) {
            try? data.write(to: file, options: [.atomic, .completeFileProtection])
        }
    }
}
