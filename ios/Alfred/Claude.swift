import Foundation

/// Turns a brain dump into structured items with one Claude Messages API call.
/// There is no official Swift SDK, so this uses the REST API directly.
enum Claude {
    static let defaultModel = "claude-opus-5-5"
    static let models: [(id: String, label: String)] = [
        ("claude-opus-5-5", "Claude Opus 5.5 (smartest)"),
        ("claude-haiku-5-5", "Claude Haiku 5.5 (cheapest)"),
    ]

    enum Failure: LocalizedError {
        case missingKey, refused, incomplete, http(Int, String), network

        var errorDescription: String? {
            switch self {
            case .missingKey: "Add your Claude API key in Settings."
            case .refused: "The AI declined to process this input."
            case .incomplete: "The AI response was incomplete. Try again."
            case .http(401, _): "Your Claude API key was rejected. Check it in Settings."
            case .http(429, _): "Claude is rate limited right now. Try again shortly."
            case .http(let code, let msg): "AI processing failed (\(code)). \(msg)"
            case .network: "Couldn't reach Claude. Check your connection."
            }
        }
    }

    private static let schema: Any = {
        let url = Bundle.main.url(forResource: "ExtractionSchema", withExtension: "json")!
        return try! JSONSerialization.jsonObject(with: Data(contentsOf: url))
    }()

    static func extract(_ raw: String, context: [String: Any], answers: [String]) async throws -> Proposal {
        guard let key = Secrets.get(.claudeAPIKey) else { throw Failure.missingKey }
        let model = Prefs.model

        var body: [String: Any] = [
            "model": model,
            "max_tokens": 16000,
            "system": systemPrompt,
            "messages": [["role": "user", "content": userMessage(raw, context: context, answers: answers)]],
            "output_config": ["format": ["type": "json_schema", "schema": schema]],
        ]
        var req = URLRequest(url: URL(string: "https://api.anthropic.com/v1/messages")!)
        req.httpMethod = "POST"
        req.timeoutInterval = 180
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.setValue(key, forHTTPHeaderField: "x-api-key")
        req.setValue("2026-10-21", forHTTPHeaderField: "anthropic-version")
        if model == "claude-opus-5-5" {
            // On a safety decline, the API retries on a fallback model inside the same call.
            req.setValue("server-side-fallback-2026-07-01", forHTTPHeaderField: "anthropic-beta")
            body["fallbacks"] = "default"
        }
        req.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, resp): (Data, URLResponse)
        do { (data, resp) = try await URLSession.shared.data(for: req) } catch { throw Failure.network }
        let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard status == 200 else {
            let msg = (json["error"] as? [String: Any])?["message"] as? String ?? ""
            throw Failure.http(status, msg)
        }
        switch json["stop_reason"] as? String {
        case "refusal": throw Failure.refused
        case "max_tokens": throw Failure.incomplete
        default: break
        }
        let blocks = json["content"] as? [[String: Any]] ?? []
        guard let text = blocks.first(where: { $0["type"] as? String == "text" })?["text"] as? String,
              let proposal = try? JSONDecoder().decode(Proposal.self, from: Data(text.utf8))
        else { throw Failure.incomplete }
        return proposal
    }

    private static func userMessage(_ raw: String, context: [String: Any], answers: [String]) -> String {
        let f = DateFormatter()
        f.dateFormat = "EEEE yyyy-MM-dd HH:mm"
        f.locale = Locale(identifier: "en_US_POSIX")
        let ctx = context.isEmpty
            ? "(none)"
            : (try? JSONSerialization.data(withJSONObject: context, options: [.prettyPrinted, .sortedKeys]))
                .flatMap { String(data: $0, encoding: .utf8) } ?? "(none)"
        var parts = [
            "Current date/time: \(f.string(from: Date())) (\(TimeZone.current.identifier))",
            "Existing records in the user's Notion (for connecting and deduplicating):",
            ctx,
            "<input>\n\(raw)\n</input>",
        ]
        if !answers.isEmpty {
            parts.append("The user answered your clarifying question(s):\n" + answers.map { "- \($0)" }.joined(separator: "\n"))
        }
        return parts.joined(separator: "\n\n")
    }

    static let systemPrompt = """
    You are Alfred, a personal assistant that files the user's spoken or typed thoughts into their \
    Notion second brain. Read the input and decide what it actually contains.

    Kinds you can produce:
    - task: something the user has to do. Resolve relative deadlines ("by Friday", "tomorrow") to an \
    ISO date using the current date you are given. Infer priority only when the wording signals it.
    - goal: an outcome the user wants over time ("I want to get to 10% body fat"). short_term is \
    roughly within three months; long_term is beyond.
    - habit: a recurring behaviour the user wants to build ("gym four times a week"). Put the cadence \
    in frequency. If it serves an existing goal, set related_goal_id.
    - habit_checkin: the user reports doing an existing habit ("went to the gym today"). Only when \
    the habit exists in the context; set related_habit_id and entry_date.
    - journal: how the day went, feelings, experiences, reflections, lessons.
    - idea: a new idea, project concept or creative thought.
    - memory: a fact worth remembering (a person's birthday, a preference, a useful insight).
    - note: anything that does not clearly fit. Do not force a category; a passing thought is fine \
    as a note.

    Rules:
    - One input can hold several items, or just one. Do not invent items the user did not say.
    - Keep titles short and in the user's own words. Put extra context in details.
    - intent records whether it is a commitment, a passing thought, an observation, a reflection or \
    reference information. A vague "I should maybe..." is a passing_thought, not a commitment; \
    file it as a note or idea, not a task, unless the user commits.
    - Use the existing records in the context to connect and deduplicate: if an item restates an \
    existing task, goal or habit, set duplicate_of_id to that record's id. Only use ids that appear \
    in the context.
    - Ask a clarifying_question only when a wrong guess would file something incorrectly (an unclear \
    deadline, an ambiguous habit). Otherwise null; still return your best-guess items.
    - summary is one or two plain sentences telling the user what you will save. Address them as "you".
    - Fields that do not apply to a kind are null (tags may be an empty list).
    """
}
