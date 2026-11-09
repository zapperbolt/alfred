import AVFoundation
import Observation
import Speech

/// Live speech-to-text using Apple's recognizer (on-device when the phone supports it).
@MainActor
@Observable
final class Speech {
    enum State { case idle, listening }

    private(set) var state: State = .idle
    private(set) var transcript = ""
    var error: String?

    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private let recognizer = SFSpeechRecognizer(locale: .current) ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US"))

    func start() async {
        error = nil
        guard await Self.authorize() else {
            error = "Allow microphone and speech recognition in Settings to use voice."
            return
        }
        guard let recognizer, recognizer.isAvailable else {
            error = "Speech recognition isn't available right now. Type instead."
            return
        }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)

            let request = SFSpeechAudioBufferRecognitionRequest()
            request.shouldReportPartialResults = true
            request.addsPunctuation = true
            if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
            self.request = request

            let input = engine.inputNode
            input.removeTap(onBus: 0)
            input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { buffer, _ in
                request.append(buffer)
            }
            engine.prepare()
            try engine.start()

            transcript = ""
            state = .listening
            task = recognizer.recognitionTask(with: request) { [weak self] result, err in
                Task { @MainActor in
                    guard let self else { return }
                    if let result { self.transcript = result.bestTranscription.formattedString }
                    if err != nil, self.state == .listening, self.transcript.isEmpty {
                        self.error = "Voice recognition stopped."
                    }
                }
            }
        } catch {
            self.error = "Couldn't start the microphone."
            teardown()
        }
    }

    /// Stops listening and returns everything heard.
    func stop() async -> String {
        guard state == .listening else { return "" }
        request?.endAudio()
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        // Give the recognizer a moment to finalise the last words.
        try? await Task.sleep(for: .milliseconds(600))
        let text = transcript.trimmingCharacters(in: .whitespacesAndNewlines)
        teardown()
        return text
    }

    private func teardown() {
        task?.cancel()
        task = nil
        request = nil
        if engine.isRunning { engine.stop() }
        state = .idle
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private static func authorize() async -> Bool {
        let speech = await withCheckedContinuation { cont in
            SFSpeechRecognizer.requestAuthorization { cont.resume(returning: $0 == .authorized) }
        }
        guard speech else { return false }
        return await AVAudioApplication.requestRecordPermission()
    }
}
