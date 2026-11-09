import Foundation

/// Notion REST API (version 2026-03-11): one-time workspace setup, context lookup, record creation.
/// Uses an internal integration token you paste into Settings.
enum Notion {
    static let version = "2026-03-11"
    private static let textLimit = 2000

    struct Failure: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    // MARK: HTTP

    @discardableResult
    static func request(_ method: String, _ path: String, _ body: [String: Any]? = nil) async throws -> [String: Any] {
        guard let token = Secrets.get(.notionToken) else { throw Failure(message: "Add your Notion token in Settings.") }
        var req = URLRequest(url: URL(string: "https://api.notion.com/v1\(path)")!)
        req.httpMethod = method
        req.timeoutInterval = 30
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        req.setValue(version, forHTTPHeaderField: "Notion-Version")
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        for attempt in 0..<4 {
            let (data, resp): (Data, URLResponse)
            do { (data, resp) = try await URLSession.shared.data(for: req) } catch {
                throw Failure(message: "Couldn't reach Notion. Check your connection.")
            }
            let http = resp as? HTTPURLResponse
            let status = http?.statusCode ?? 0
            if [429, 502, 503, 504].contains(status), attempt < 3 {
                let wait = Double(http?.value(forHTTPHeaderField: "Retry-After") ?? "") ?? pow(2, Double(attempt))
                try await Task.sleep(for: .seconds(wait))
                continue
            }
            let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
            guard status < 300 else {
                if status == 401 { throw Failure(message: "Notion rejected the token. Check it in Settings.") }
                throw Failure(message: "Notion error \(status): \(json["message"] as? String ?? "")")
            }
            return json
        }
        throw Failure(message: "Notion kept failing. Try again later.")
    }

    // MARK: Property helpers

    static func richText(_ s: String) -> [[String: Any]] {
        var chunks: [String] = []
        var rest = Substring(s)
        while !rest.isEmpty {
            chunks.append(String(rest.prefix(textLimit)))
            rest = rest.dropFirst(textLimit)
        }
        if chunks.isEmpty { chunks = [""] }
        return chunks.prefix(100).map { ["type": "text", "text": ["content": $0]] }
    }

    static func title(_ s: String) -> [String: Any] { ["title": richText(String(s.prefix(textLimit)))] }
    static func select(_ name: String?) -> [String: Any] {
        if let name, !name.isEmpty { return ["select": ["name": name]] }
        return ["select": NSNull()]
    }

    static func date(_ iso: String?) -> [String: Any] {
        if let iso, !iso.isEmpty { return ["date": ["start": iso]] }
        return ["date": NSNull()]
    }
    static func relation(_ ids: String?...) -> [String: Any] { ["relation": ids.compactMap { $0 }.map { ["id": $0] }] }

    static func plainTitle(_ page: [String: Any]) -> String {
        let props = page["properties"] as? [String: [String: Any]] ?? [:]
        for prop in props.values where prop["type"] as? String == "title" {
            let parts = prop["title"] as? [[String: Any]] ?? []
            return parts.compactMap { $0["plain_text"] as? String }.joined()
        }
        return ""
    }

    // MARK: Workspace setup

    private static func options(_ names: String...) -> [String: Any] { ["options": names.map { ["name": $0] }] }

    private static func schema(_ key: String, _ ds: [String: String]) -> [String: Any] {
        let source: [String: Any] = ["Source": ["relation": ["data_source_id": ds["inbox"] ?? "", "single_property": [:] as [String: Any]]]]
        func dual(_ target: String, _ synced: String) -> [String: Any] {
            ["relation": ["data_source_id": ds[target] ?? "", "dual_property": ["synced_property_name": synced]]]
        }
        let base: [String: Any]
        switch key {
        case "inbox":
            return [
                "Name": ["title": [:]], "Original Input": ["rich_text": [:]], "Alfred Summary": ["rich_text": [:]],
                "Input": ["select": options("Voice", "Text")], "Status": ["select": options("Processed", "Note", "Unprocessed")],
                "Captured": ["date": [:]],
            ]
        case "goals":
            base = [
                "Name": ["title": [:]], "Horizon": ["select": options("Short-term", "Long-term")],
                "Status": ["select": options("Active", "Achieved", "Paused")], "Target Date": ["date": [:]],
                "Progress": ["number": ["format": "percent"]], "Milestones": ["rich_text": [:]],
            ]
        case "tasks":
            base = [
                "Name": ["title": [:]], "Description": ["rich_text": [:]], "Priority": ["select": options("High", "Medium", "Low")],
                "Due": ["date": [:]], "Status": ["select": options("To do", "In progress", "Done")], "Project": ["select": [:]],
                "Goal": dual("goals", "Tasks"),
            ]
        case "journal":
            base = [
                "Name": ["title": [:]], "Date": ["date": [:]],
                "Type": ["select": options("Diary", "Reflection", "Experience", "Lesson")], "Tags": ["multi_select": [:]],
            ]
        case "habits":
            base = ["Name": ["title": [:]], "Frequency": ["rich_text": [:]], "Active": ["checkbox": [:]], "Goal": dual("goals", "Habits")]
        case "habit_log":
            base = ["Name": ["title": [:]], "Date": ["date": [:]], "Habit": dual("habits", "Log"), "Notes": ["rich_text": [:]]]
        default: // ideas
            base = [
                "Name": ["title": [:]], "Type": ["select": options("Idea", "Memory", "Insight")],
                "Details": ["rich_text": [:]], "Tags": ["multi_select": [:]],
            ]
        }
        return base.merging(source) { a, _ in a }
    }

    /// Creation order matters: relations need their target to exist first.
    static let databases: [(key: String, name: String, emoji: String)] = [
        ("inbox", "Inbox", "📥"), ("goals", "Goals", "🎯"), ("tasks", "Tasks", "✅"), ("journal", "Journal", "📓"),
        ("habits", "Habits", "🔁"), ("habit_log", "Habit Log", "📅"), ("ideas", "Ideas & Memories", "💡"),
    ]

    /// Creates the "Alfred" page and its databases under a page you shared with the integration.
    static func setUpWorkspace() async throws -> (rootURL: String?, dataSources: [String: String]) {
        let search = try await request("POST", "/search", ["filter": ["property": "object", "value": "page"], "page_size": 50])
        var pages = search["results"] as? [[String: Any]] ?? []
        guard !pages.isEmpty else {
            throw Failure(message: "Alfred can't see any pages. In Notion, open a page → ••• → Connections → add your Alfred integration.")
        }
        // Prefer a top-level page.
        pages.sort { a, _ in (a["parent"] as? [String: Any])?["type"] as? String == "workspace" }
        let parentId = pages[0]["id"] as! String

        let root = try await request("POST", "/pages", [
            "parent": ["type": "page_id", "page_id": parentId],
            "icon": ["type": "emoji", "emoji": "🎩"],
            "properties": ["title": title("Alfred")],
            "markdown": "Alfred files everything you capture into these databases. Edit anything here directly; Notion is the source of truth.\n",
            "markdown_version": "v2",
        ])
        let rootId = root["id"] as! String

        var ds: [String: String] = [:]
        for db in databases {
            var made = try await request("POST", "/databases", [
                "parent": ["type": "page_id", "page_id": rootId],
                "title": richText(db.name),
                "icon": ["type": "emoji", "emoji": db.emoji],
                "initial_data_source": ["properties": schema(db.key, ds)],
            ])
            if (made["data_sources"] as? [[String: Any]])?.isEmpty ?? true {
                made = try await request("GET", "/databases/\(made["id"] as! String)")
            }
            guard let id = (made["data_sources"] as? [[String: Any]])?.first?["id"] as? String else {
                throw Failure(message: "Notion didn't return a data source for \(db.name).")
            }
            ds[db.key] = id
        }
        return (root["url"] as? String, ds)
    }

    // MARK: Context for the AI

    /// Open tasks, active goals and habits so Alfred can connect and deduplicate.
    static func context(_ ds: [String: String]) async -> [String: Any] {
        func query(_ key: String, _ filter: [String: Any]) async -> [[String: Any]] {
            guard let id = ds[key] else { return [] }
            let r = try? await request("POST", "/data_sources/\(id)/query", [
                "filter": filter, "page_size": 50,
                "sorts": [["timestamp": "last_edited_time", "direction": "descending"]],
            ])
            return r?["results"] as? [[String: Any]] ?? []
        }
        async let tasks = query("tasks", ["property": "Status", "select": ["does_not_equal": "Done"]])
        async let goals = query("goals", ["property": "Status", "select": ["equals": "Active"]])
        async let habits = query("habits", ["property": "Active", "checkbox": ["equals": true]])

        func due(_ p: [String: Any]) -> Any {
            let d = ((p["properties"] as? [String: Any])?["Due"] as? [String: Any])?["date"] as? [String: Any]
            return d?["start"] as? String ?? NSNull()
        }
        return [
            "open_tasks": await tasks.map { ["id": $0["id"] ?? "", "title": plainTitle($0), "due": due($0)] },
            "active_goals": await goals.map { ["id": $0["id"] ?? "", "title": plainTitle($0)] },
            "habits": await habits.map { ["id": $0["id"] ?? "", "title": plainTitle($0)] },
        ]
    }

    // MARK: Saving

    private static let priority = ["high": "High", "medium": "Medium", "low": "Low"]
    private static let horizon = ["short_term": "Short-term", "long_term": "Long-term"]

    private static func page(for item: Item, ds: [String: String], inbox: String, today: String) -> [String: Any]? {
        let src: [String: Any] = ["Source": relation(inbox)]
        let tags: [String: Any] = ["multi_select": item.tags.prefix(10).map { ["name": String($0.prefix(100))] }]
        let key: String
        var props: [String: Any]
        switch item.kind {
        case .task:
            key = "tasks"
            props = [
                "Name": title(item.title), "Description": ["rich_text": richText(item.details)],
                "Priority": select(item.priority.flatMap { priority[$0] }), "Due": date(item.dueDate),
                "Status": select("To do"), "Project": select(item.project), "Goal": relation(item.relatedGoalId),
            ]
        case .goal:
            key = "goals"
            props = [
                "Name": title(item.title), "Horizon": select(item.horizon.flatMap { horizon[$0] }),
                "Status": select("Active"), "Target Date": date(item.dueDate), "Progress": ["number": 0],
            ]
        case .habit:
            key = "habits"
            props = [
                "Name": title(item.title), "Frequency": ["rich_text": richText(item.frequency ?? "")],
                "Active": ["checkbox": true], "Goal": relation(item.relatedGoalId),
            ]
        case .habitCheckin:
            key = "habit_log"
            props = [
                "Name": title(item.title), "Date": date(item.entryDate ?? today),
                "Habit": relation(item.relatedHabitId), "Notes": ["rich_text": richText(item.details)],
            ]
        case .journal:
            key = "journal"
            let type = ["reflection": "Reflection", "observation": "Experience"][item.intent] ?? "Diary"
            props = ["Name": title(item.title), "Date": date(item.entryDate ?? today), "Type": select(type), "Tags": tags]
        case .idea, .memory:
            key = "ideas"
            props = [
                "Name": title(item.title), "Type": select(item.kind == .idea ? "Idea" : "Memory"),
                "Details": ["rich_text": richText(item.details)], "Tags": tags,
            ]
        case .note:
            return nil
        }
        props.merge(src) { a, _ in a }
        var body: [String: Any] = ["parent": ["type": "data_source_id", "data_source_id": ds[key] ?? ""], "properties": props]
        if !item.details.isEmpty, [.journal, .goal, .habit].contains(item.kind) {
            body["markdown"] = item.details
            body["markdown_version"] = "v2"
        }
        return body
    }

    private static func inboxMarkdown(_ c: Capture, _ items: [Item]) -> String {
        var lines = ["## Original input", "", c.rawInput, ""]
        if !c.answers.isEmpty { lines += ["## Your answers", ""] + c.answers.map { "- \($0)" } + [""] }
        if let p = c.proposal { lines += ["## What Alfred understood", "", p.summary, ""] }
        lines += ["## Filed as", ""]
        for i in items {
            let mark = i.action == "skip" ? "skipped" : i.kind.label.lowercased()
            lines.append("- **\(mark)**: \(i.title)")
        }
        return lines.joined(separator: "\n")
    }

    /// Writes the Inbox entry (original input + what Alfred did) and each confirmed item.
    /// Progress is recorded on `capture` as it goes, so retrying after a failure doesn't duplicate pages.
    static func save(_ capture: inout Capture, items: [Item], ds: [String: String]) async throws {
        let f = DateFormatter()
        f.dateFormat = "yyyy-MM-dd"
        f.locale = Locale(identifier: "en_US_POSIX")
        let today = f.string(from: Date())
        let toCreate = items.filter { $0.action != "skip" }
        let onlyNotes = toCreate.allSatisfy { $0.kind == .note }
        let heading = toCreate.count == 1 ? toCreate[0].title : String(capture.rawInput.prefix(80))

        if capture.inboxPageId == nil {
            let inbox = try await request("POST", "/pages", [
                "parent": ["type": "data_source_id", "data_source_id": ds["inbox"] ?? ""],
                "properties": [
                    "Name": title(heading.isEmpty ? "Capture" : heading),
                    "Original Input": ["rich_text": richText(capture.rawInput)],
                    "Alfred Summary": ["rich_text": richText(capture.proposal?.summary ?? "")],
                    "Input": select(capture.source == "voice" ? "Voice" : "Text"),
                    "Status": select(onlyNotes ? "Note" : "Processed"),
                    "Captured": date(f.string(from: capture.createdAt)),
                ],
                "markdown": inboxMarkdown(capture, items),
                "markdown_version": "v2",
            ])
            capture.inboxPageId = inbox["id"] as? String
        }
        guard let inboxId = capture.inboxPageId else { throw Failure(message: "Couldn't create the Inbox entry.") }

        for item in toCreate where !capture.saved.contains(where: { $0.kind == item.kind.rawValue && $0.title == item.title }) {
            guard let body = page(for: item, ds: ds, inbox: inboxId, today: today) else {
                capture.saved.append(SavedRecord(kind: "note", title: item.title, pageId: inboxId, url: nil))
                continue
            }
            let made = try await request("POST", "/pages", body)
            capture.saved.append(SavedRecord(kind: item.kind.rawValue, title: item.title, pageId: made["id"] as? String ?? "", url: made["url"] as? String))
        }
    }
}
