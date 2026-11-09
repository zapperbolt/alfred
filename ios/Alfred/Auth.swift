import Foundation
import Observation
import Security

enum Config {
    static func string(_ key: String) -> String {
        (Bundle.main.object(forInfoDictionaryKey: key) as? String)?.trimmingCharacters(in: .whitespaces) ?? ""
    }
    static let apiURL = URL(string: string("AlfredAPIURL"))!
    static let supabaseURL = string("AlfredSupabaseURL")
    static let supabaseAnonKey = string("AlfredSupabaseAnonKey")
    /// Without Supabase the backend runs in development mode with a fixed user and no sign-in.
    static var authEnabled: Bool { !supabaseURL.isEmpty && !supabaseAnonKey.isEmpty }
}

/// Supabase email-code sign-in over its REST API. Tokens live in the Keychain.
@MainActor
@Observable
final class Auth {
    private(set) var signedIn: Bool
    private var accessToken: String?
    private var refreshToken: String?
    private var expiresAt: Date = .distantPast

    init() {
        let stored = Config.authEnabled ? Keychain.load() : nil
        signedIn = !Config.authEnabled || stored != nil
        accessToken = stored?.access
        refreshToken = stored?.refresh
        expiresAt = stored?.expires ?? .distantPast
    }

    func sendCode(email: String) async throws {
        _ = try await supabase("otp", body: ["email": email, "create_user": true])
    }

    func verify(email: String, code: String) async throws {
        let data = try await supabase("verify", body: ["type": "email", "email": email, "token": code])
        try store(data)
    }

    func signOut() {
        Keychain.clear()
        accessToken = nil
        refreshToken = nil
        signedIn = !Config.authEnabled
    }

    /// A valid access token, refreshed when close to expiry. Nil in development mode.
    func token() async throws -> String? {
        guard Config.authEnabled else { return nil }
        if let accessToken, expiresAt > Date().addingTimeInterval(60) { return accessToken }
        guard let refreshToken else { throw APIError.signedOut }
        do {
            let data = try await supabase("token?grant_type=refresh_token", body: ["refresh_token": refreshToken])
            try store(data)
            return accessToken
        } catch {
            signOut()
            throw APIError.signedOut
        }
    }

    private func store(_ data: Data) throws {
        struct Session: Decodable {
            let access_token: String
            let refresh_token: String
            let expires_in: Double
        }
        let s = try JSONDecoder().decode(Session.self, from: data)
        accessToken = s.access_token
        refreshToken = s.refresh_token
        expiresAt = Date().addingTimeInterval(s.expires_in)
        Keychain.save(.init(access: s.access_token, refresh: s.refresh_token, expires: expiresAt))
        signedIn = true
    }

    private func supabase(_ path: String, body: [String: Any]) async throws -> Data {
        var req = URLRequest(url: URL(string: "\(Config.supabaseURL)/auth/v1/\(path)")!)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, resp) = try await URLSession.shared.data(for: req)
        guard let http = resp as? HTTPURLResponse, http.statusCode < 300 else {
            let msg = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])
                .flatMap { ($0["msg"] ?? $0["error_description"] ?? $0["message"]) as? String }
            throw APIError.server(msg ?? "Sign-in failed")
        }
        return data
    }
}

enum Keychain {
    struct Tokens: Codable {
        let access: String
        let refresh: String
        let expires: Date
    }

    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.zapperbolt.alfred",
        kSecAttrAccount as String: "session",
    ]

    static func save(_ tokens: Tokens) {
        clear()
        var q = query
        q[kSecValueData as String] = try? JSONEncoder().encode(tokens)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(q as CFDictionary, nil)
    }

    static func load() -> Tokens? {
        var q = query
        q[kSecReturnData as String] = true
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return try? JSONDecoder().decode(Tokens.self, from: data)
    }

    static func clear() {
        SecItemDelete(query as CFDictionary)
    }
}
