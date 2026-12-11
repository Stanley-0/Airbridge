import SwiftUI

enum BridgeTheme {
    static let cobalt = Color(red: 0.0 / 255.0, green: 103.0 / 255.0, blue: 192.0 / 255.0)
    static let emerald = Color(red: 22.0 / 255.0, green: 163.0 / 255.0, blue: 74.0 / 255.0)
    static let canvas = Color(.systemGroupedBackground)
    static let card = Color(.secondarySystemGroupedBackground)
}

struct OutboxResponse: Codable {
    let files: [PCOutboxFile]
}

struct PCOutboxFile: Identifiable, Codable, Hashable {
    var id: String { "\(name)-\(size)-\(time)" }
    let name: String
    let size: Int64
    let time: String

    enum CodingKeys: String, CodingKey {
        case name, size, time
    }
}

struct OutgoingTransfer: Identifiable {
    enum State: Equatable {
        case preparing
        case uploading(Double)
        case saved
        case failed(String)
    }

    let id: UUID
    let fileName: String
    let byteCount: Int64
    var state: State
    let createdAt: Date

    init(id: UUID = UUID(), fileName: String, byteCount: Int64, state: State = .preparing, createdAt: Date = Date()) {
        self.id = id
        self.fileName = fileName
        self.byteCount = byteCount
        self.state = state
        self.createdAt = createdAt
    }
}

struct BridgeNote: Identifiable, Hashable {
    let id = UUID()
    let text: String
    let createdAt = Date()
}

enum FileVisualHelper {
    static func formatBytes(_ bytes: Int64) -> String {
        let formatter = ByteCountFormatter()
        formatter.countStyle = .file
        return formatter.string(fromByteCount: max(0, bytes))
    }

    static func symbolName(for fileName: String) -> String {
        let ext = (fileName as NSString).pathExtension.lowercased()
        switch ext {
        case "jpg", "jpeg", "png", "heic", "heif", "gif", "webp", "raw", "dng":
            return "photo.fill"
        case "mov", "mp4", "m4v", "avi", "mkv":
            return "video.fill"
        case "pdf", "doc", "docx", "txt", "md", "rtf", "pages", "xlsx", "csv", "pptx":
            return "doc.text.fill"
        case "zip", "rar", "7z", "tar", "gz":
            return "archivebox.fill"
        case "mp3", "m4a", "wav", "flac", "aac":
            return "music.note"
        default:
            return "doc.fill"
        }
    }

    static func symbolTint(for fileName: String) -> Color {
        let ext = (fileName as NSString).pathExtension.lowercased()
        switch ext {
        case "jpg", "jpeg", "png", "heic", "heif", "gif", "webp", "raw", "dng":
            return BridgeTheme.cobalt
        case "mov", "mp4", "m4v", "avi", "mkv":
            return .indigo
        case "mp3", "m4a", "wav", "flac", "aac":
            return .orange
        default:
            return .secondary
        }
    }
}
