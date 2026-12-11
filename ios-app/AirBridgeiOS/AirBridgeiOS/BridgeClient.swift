import Foundation
import SwiftUI

@MainActor
final class BridgeClient: NSObject, ObservableObject {
    @AppStorage("airbridge_last_pc_url") var savedPcUrl: String = ""

    @Published var connectedBaseURL: URL?
    @Published var isConnecting = false
    @Published var connectionError: String?

    @Published var outgoingTransfers: [OutgoingTransfer] = []
    @Published var pcOutboxFiles: [PCOutboxFile] = []
    @Published var sentNotes: [BridgeNote] = []

    @Published var downloadingFileName: String?
    @Published var downloadedLocalURL: URL?

    private var pollTask: Task<Void, Never>?
    private var activeUploads: [Int: UUID] = [:]
    private lazy var uploadSession: URLSession = {
        let config = URLSessionConfiguration.default
        config.waitsForConnectivity = true
        config.timeoutIntervalForRequest = 300
        config.timeoutIntervalForResource = 3600
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    var displayHost: String {
        guard let url = connectedBaseURL else { return "Not Connected" }
        if let port = url.port {
            return "\(url.host ?? url.absoluteString):\(port)"
        }
        return url.host ?? url.absoluteString
    }

    func connect(rawInput: String) async {
        connectionError = nil
        let normalized = normalizeBaseURL(rawInput)
        guard let base = normalized else {
            connectionError = "Enter your Windows PC's Wi-Fi address (e.g. 192.168.1.42:8787)."
            return
        }

        isConnecting = true
        defer { isConnecting = false }

        do {
            let files = try await fetchOutbox(from: base)
            connectedBaseURL = base
            savedPcUrl = base.absoluteString
            pcOutboxFiles = files
            startPolling()
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        } catch {
            connectionError = "Could not reach \(base.host ?? base.absoluteString). Confirm AirBridgePC.exe is running on the same Wi-Fi."
            UINotificationFeedbackGenerator().notificationOccurred(.error)
        }
    }

    func disconnect() {
        pollTask?.cancel()
        pollTask = nil
        connectedBaseURL = nil
        pcOutboxFiles = []
        connectionError = nil
    }

    func refreshOutbox() async {
        guard let base = connectedBaseURL else { return }
        if let files = try? await fetchOutbox(from: base) {
            pcOutboxFiles = files
        }
    }

    private func startPolling() {
        pollTask?.cancel()
        pollTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 2_000_000_000)
                guard !Task.isCancelled else { break }
                await self?.refreshOutbox()
            }
        }
    }

    private func fetchOutbox(from base: URL) async throws -> [PCOutboxFile] {
        let endpoint = base.appendingPathComponent("api").appendingPathComponent("outbox")
        var req = URLRequest(url: endpoint)
        req.timeoutInterval = 4
        let (data, resp) = try await URLSession.shared.data(for: req)
        guard let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
        return try JSONDecoder().decode(OutboxResponse.self, from: data).files
    }

    func sendFileURL(_ fileURL: URL) async {
        let accessed = fileURL.startAccessingSecurityScopedResource()
        defer {
            if accessed { fileURL.stopAccessingSecurityScopedResource() }
        }

        let name = fileURL.lastPathComponent.isEmpty ? "iPhone_File" : fileURL.lastPathComponent
        let size = (try? FileManager.default.attributesOfItem(atPath: fileURL.path)[.size] as? Int64) ?? 0

        let tempCopy = FileManager.default.temporaryDirectory
            .appendingPathComponent(UUID().uuidString + "_" + name)
        do {
            if FileManager.default.fileExists(atPath: tempCopy.path) {
                try FileManager.default.removeItem(at: tempCopy)
            }
            try FileManager.default.copyItem(at: fileURL, to: tempCopy)
            let actualSize = (try? FileManager.default.attributesOfItem(atPath: tempCopy.path)[.size] as? Int64) ?? size
            await performUpload(localFile: tempCopy, fileName: name, byteCount: actualSize, deleteAfter: true)
        } catch {
            let item = OutgoingTransfer(fileName: name, byteCount: size, state: .failed("Could not read file"))
            outgoingTransfers.insert(item, at: 0)
        }
    }

    func sendData(_ data: Data, fileName: String) async {
        let tempFile = FileManager.default.temporaryDirectory
            .appendingPathComponent(UUID().uuidString + "_" + fileName)
        do {
            try data.write(to: tempFile)
            await performUpload(localFile: tempFile, fileName: fileName, byteCount: Int64(data.count), deleteAfter: true)
        } catch {
            let item = OutgoingTransfer(fileName: fileName, byteCount: Int64(data.count), state: .failed("Write error"))
            outgoingTransfers.insert(item, at: 0)
        }
    }

    private func performUpload(localFile: URL, fileName: String, byteCount: Int64, deleteAfter: Bool) async {
        guard let base = connectedBaseURL else { return }

        let transferId = UUID()
        outgoingTransfers.insert(
            OutgoingTransfer(id: transferId, fileName: fileName, byteCount: byteCount, state: .uploading(0)),
            at: 0
        )

        var components = URLComponents(url: base.appendingPathComponent("upload"), resolvingAgainstBaseURL: false)
        components?.queryItems = [URLQueryItem(name: "name", value: fileName)]
        guard let uploadURL = components?.url else {
            updateTransfer(transferId, state: .failed("Invalid URL"))
            return
        }

        var req = URLRequest(url: uploadURL)
        req.httpMethod = "POST"
        req.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")

        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            let task = uploadSession.uploadTask(with: req, fromFile: localFile) { [weak self] _, response, error in
                if deleteAfter {
                    try? FileManager.default.removeItem(at: localFile)
                }
                Task { @MainActor in
                    self?.activeUploads.removeValue(forKey: task.taskIdentifier)
                    if let error {
                        self?.updateTransfer(transferId, state: .failed(error.localizedDescription))
                    } else if let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) {
                        self?.updateTransfer(transferId, state: .saved)
                        UINotificationFeedbackGenerator().notificationOccurred(.success)
                    } else {
                        self?.updateTransfer(transferId, state: .failed("PC rejected upload"))
                    }
                    continuation.resume()
                }
            }
            activeUploads[task.taskIdentifier] = transferId
            task.resume()
        }
    }

    func downloadFromPC(_ file: PCOutboxFile) async {
        guard let base = connectedBaseURL else { return }
        downloadingFileName = file.name
        defer { downloadingFileName = nil }

        var components = URLComponents(url: base.appendingPathComponent("download"), resolvingAgainstBaseURL: false)
        components?.queryItems = [URLQueryItem(name: "name", value: file.name)]
        guard let url = components?.url else { return }

        do {
            let (tmpURL, response) = try await URLSession.shared.download(from: url)
            guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else { return }
            let cleanDest = FileManager.default.temporaryDirectory.appendingPathComponent(file.name)
            if FileManager.default.fileExists(atPath: cleanDest.path) {
                try FileManager.default.removeItem(at: cleanDest)
            }
            try FileManager.default.moveItem(at: tmpURL, to: cleanDest)
            downloadedLocalURL = cleanDest
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        } catch {
            // Keep UI responsive on transient download error
        }
    }

    func sendNote(_ text: String) async -> Bool {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let base = connectedBaseURL else { return false }

        let endpoint = base.appendingPathComponent("api").appendingPathComponent("notes")
        var req = URLRequest(url: endpoint)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["text": trimmed])

        do {
            let (_, resp) = try await URLSession.shared.data(for: req)
            if let http = resp as? HTTPURLResponse, (200...299).contains(http.statusCode) {
                sentNotes.insert(BridgeNote(text: trimmed), at: 0)
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                return true
            }
        } catch {
            return false
        }
        return false
    }

    private func updateTransfer(_ id: UUID, state: OutgoingTransfer.State) {
        guard let idx = outgoingTransfers.firstIndex(where: { $0.id == id }) else { return }
        outgoingTransfers[idx].state = state
    }

    private func normalizeBaseURL(_ raw: String) -> URL? {
        var trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        if !trimmed.lowercased().hasPrefix("http://") && !trimmed.lowercased().hasPrefix("https://") {
            trimmed = "http://" + trimmed
        }
        guard var components = URLComponents(string: trimmed), let host = components.host, !host.isEmpty else {
            return nil
        }
        if components.port == nil {
            components.port = 8787
        }
        components.path = ""
        components.query = nil
        return components.url
    }
}

extension BridgeClient: URLSessionTaskDelegate {
    nonisolated func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        didSendBodyData bytesSent: Int64,
        totalBytesSent: Int64,
        totalBytesExpectedToSend: Int64
    ) {
        guard totalBytesExpectedToSend > 0 else { return }
        let fraction = min(1.0, max(0.0, Double(totalBytesSent) / Double(totalBytesExpectedToSend)))
        Task { @MainActor [weak self] in
            guard let transferId = self?.activeUploads[task.taskIdentifier] else { return }
            self?.updateTransfer(transferId, state: .uploading(fraction))
        }
    }
}
