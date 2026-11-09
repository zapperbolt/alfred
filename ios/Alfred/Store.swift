import Foundation
import Observation

/// Captures and account state for the main screen.
@MainActor
@Observable
final class Store {
    let auth: Auth
    var api: API { API(auth: auth) }

    private(set) var captures: [Capture] = []
    private(set) var me: Me?
    var error: String?
    /// Text that failed to send, kept so nothing said is lost.
    var unsent: String?

    private var polling: Task<Void, Never>?

    init(auth: Auth) {
        self.auth = auth
    }

    func load() async {
        do {
            async let me = api.me()
            async let captures = api.captures()
            self.me = try await me
            self.captures = try await captures
            error = nil
            pollIfNeeded()
        } catch {
            self.error = error.localizedDescription
        }
    }

    func refreshMe() async {
        me = try? await api.me()
    }

    func send(_ text: String, source: String) async -> Bool {
        let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return true }
        do {
            let c = try await api.capture(text, source: source)
            captures.insert(c, at: 0)
            unsent = nil
            error = nil
            pollIfNeeded()
            return true
        } catch {
            unsent = text
            self.error = error.localizedDescription
            return false
        }
    }

    /// Runs an action on one capture and swaps in the result.
    func act(_ action: () async throws -> Capture) async throws {
        let c = try await action()
        if c.status == .discarded {
            captures.removeAll { $0.id == c.id }
        } else if let i = captures.firstIndex(where: { $0.id == c.id }) {
            captures[i] = c
        }
        pollIfNeeded()
    }

    private func pollIfNeeded() {
        guard polling == nil, captures.contains(where: { $0.status.isActive }) else { return }
        polling = Task { [weak self] in
            while let self, !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1.5))
                if let fresh = try? await self.api.captures() { self.captures = fresh }
                if !self.captures.contains(where: { $0.status.isActive }) { break }
            }
            self?.polling = nil
        }
    }
}
