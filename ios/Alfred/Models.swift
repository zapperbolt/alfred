import Foundation

enum Kind: String, Codable, CaseIterable, Identifiable {
    case task, goal, habit, habitCheckin = "habit_checkin", journal, idea, memory, note
    var id: String { rawValue }
    var label: String {
        switch self {
        case .task: "Task"
        case .goal: "Goal"
        case .habit: "Habit"
        case .habitCheckin: "Habit check-in"
        case .journal: "Journal"
        case .idea: "Idea"
        case .memory: "Memory"
        case .note: "Note"
        }
    }
}

enum CaptureStatus: String, Codable {
    case processing, needsReview = "needs_review", saving, saved, failed, discarded
    var isActive: Bool { self == .processing || self == .saving }
}

/// One thing Alfred understood. Mirrors the backend's ExtractedItem / ReviewItem.
struct Item: Codable, Hashable {
    var kind: Kind
    var title: String
    var details: String
    var intent: String
    var dueDate: String?
    var priority: String?
    var project: String?
    var horizon: String?
    var frequency: String?
    var entryDate: String?
    var tags: [String]
    var relatedGoalId: String?
    var relatedHabitId: String?
    var duplicateOfId: String?
    /// "create" or "skip"; only sent when confirming.
    var action: String?

    enum CodingKeys: String, CodingKey {
        case kind, title, details, intent, priority, project, horizon, frequency, tags, action
        case dueDate = "due_date", entryDate = "entry_date", relatedGoalId = "related_goal_id"
        case relatedHabitId = "related_habit_id", duplicateOfId = "duplicate_of_id"
    }

    // The API requires every field to be present, so nil is encoded as null rather than omitted.
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(kind, forKey: .kind)
        try c.encode(title, forKey: .title)
        try c.encode(details, forKey: .details)
        try c.encode(intent, forKey: .intent)
        try c.encode(dueDate, forKey: .dueDate)
        try c.encode(priority, forKey: .priority)
        try c.encode(project, forKey: .project)
        try c.encode(horizon, forKey: .horizon)
        try c.encode(frequency, forKey: .frequency)
        try c.encode(entryDate, forKey: .entryDate)
        try c.encode(tags, forKey: .tags)
        try c.encode(relatedGoalId, forKey: .relatedGoalId)
        try c.encode(relatedHabitId, forKey: .relatedHabitId)
        try c.encode(duplicateOfId, forKey: .duplicateOfId)
        try c.encode(action ?? "create", forKey: .action)
    }
}

struct Proposal: Codable, Hashable {
    var summary: String
    var items: [Item]
    var clarifyingQuestion: String?

    enum CodingKeys: String, CodingKey {
        case summary, items
        case clarifyingQuestion = "clarifying_question"
    }
}

struct SavedRecord: Codable, Hashable {
    var kind: String
    var title: String
    var pageId: String
    var url: String?

    enum CodingKeys: String, CodingKey {
        case kind, title, url
        case pageId = "page_id"
    }
}

struct Capture: Codable, Identifiable, Hashable {
    var id: String
    var source: String
    var rawInput: String
    var status: CaptureStatus
    var proposal: Proposal?
    var answers: [String]
    var saved: [SavedRecord]
    var error: String?
    var createdAt: String

    enum CodingKeys: String, CodingKey {
        case id, source, status, proposal, answers, saved, error
        case rawInput = "raw_input", createdAt = "created_at"
    }
}

struct Me: Codable {
    struct Notion: Codable {
        var connected: Bool
        var workspaceName: String?
        var rootPageUrl: String?
        enum CodingKeys: String, CodingKey {
            case connected
            case workspaceName = "workspace_name", rootPageUrl = "root_page_url"
        }
    }
    var userId: String
    var notion: Notion
    enum CodingKeys: String, CodingKey {
        case notion
        case userId = "user_id"
    }
}
