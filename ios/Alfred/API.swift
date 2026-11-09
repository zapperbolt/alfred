import Foundation

enum APIError: LocalizedError {
    case signedOut
    case server(String)
    case unreachable

    var errorDescription: String? {
        switch self {
        case .signedOut: "Please sign in again."
        case .server(let msg): msg
        case .unreachable: "Can't reach Alfred's server. Is it running and on the same Wi-Fi?"
        }
    }
}

@MainActor
struct API {
    let auth: Auth

    private func send<T: Decodable>(_ method: String, _ path: String, body: Encodable? = nil) async throws -> T {
        var req = URLRequest(url: URL(string: path, relativeTo: Config.apiURL)!.absoluteURL)
        req.httpMethod = method
        req.timeoutInterval = 30
        if let token = try await auth.token() {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONEncoder().encode(body)
        }
        let data: Data
        let resp: URLResponse
        do {
            (data, resp) = try await URLSession.shared.data(for: req)
        } catch {
            throw APIError.unreachable
        }
        guard let http = resp as? HTTPURLResponse else { throw APIError.unreachable }
        if http.statusCode == 401 {
            auth.signOut()
            throw APIError.signedOut
        }
        guard http.statusCode < 300 else {
            let detail = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["detail"] as? String
            throw APIError.server(detail ?? "Request failed (\(http.statusCode))")
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    func me() async throws -> Me { try await send("GET", "me") }
    func captures() async throws -> [Capture] { try await send("GET", "captures") }

    func capture(_ text: String, source: String) async throws -> Capture {
        struct Body: Encodable { let text: String; let source: String; let timezone: String }
        return try await send("POST", "captures", body: Body(text: text, source: source, timezone: TimeZone.current.identifier))
    }

    func answer(_ id: String, _ answer: String) async throws -> Capture {
        struct Body: Encodable { let answer: String }
        return try await send("POST", "captures/\(id)/answer", body: Body(answer: answer))
    }

    func confirm(_ id: String, items: [Item]) async throws -> Capture {
        struct Body: Encodable { let items: [Item] }
        return try await send("POST", "captures/\(id)/confirm", body: Body(items: items))
    }

    func retry(_ id: String) async throws -> Capture { try await send("POST", "captures/\(id)/retry") }
    func discard(_ id: String) async throws -> Capture { try await send("POST", "captures/\(id)/discard") }

    func notionAuthorizeURL() async throws -> URL {
        struct R: Decodable { let url: URL }
        let r: R = try await send("GET", "notion/authorize?client=app")
        return r.url
    }

    func notionDisconnect() async throws {
        struct R: Decodable { let ok: Bool }
        let _: R = try await send("DELETE", "notion/connection")
    }
}
