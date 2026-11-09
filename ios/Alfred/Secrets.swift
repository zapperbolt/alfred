import Foundation
import Security

/// Your Claude API key and Notion token, kept in the iPhone's Keychain (never in the repo or app bundle).
enum Secrets {
    enum Key: String {
        case claudeAPIKey = "claude-api-key"
        case notionToken = "notion-token"
    }

    private static func query(_ key: Key) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.zapperbolt.alfred",
            kSecAttrAccount as String: key.rawValue,
        ]
    }

    static func get(_ key: Key) -> String? {
        var q = query(key)
        q[kSecReturnData as String] = true
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess,
              let data = out as? Data, let value = String(data: data, encoding: .utf8), !value.isEmpty
        else { return nil }
        return value
    }

    static func set(_ key: Key, _ value: String?) {
        SecItemDelete(query(key) as CFDictionary)
        let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        guard !trimmed.isEmpty else { return }
        var q = query(key)
        q[kSecValueData as String] = Data(trimmed.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(q as CFDictionary, nil)
    }
}

/// Non-secret settings.
enum Prefs {
    private static let d = UserDefaults.standard

    static var model: String {
        get { d.string(forKey: "model") ?? Claude.defaultModel }
        set { d.set(newValue, forKey: "model") }
    }

    /// Notion data source ids by key ("inbox", "tasks", ...), created by the one-time setup.
    static var dataSources: [String: String] {
        get { d.dictionary(forKey: "notion.dataSources") as? [String: String] ?? [:] }
        set { d.set(newValue, forKey: "notion.dataSources") }
    }

    static var notionRootURL: String? {
        get { d.string(forKey: "notion.rootURL") }
        set { d.set(newValue, forKey: "notion.rootURL") }
    }
}
