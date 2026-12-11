import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

struct PickedMediaItem: Transferable {
    let url: URL
    let fileName: String

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .item) { received in
            let safeName = received.file.lastPathComponent.isEmpty
                ? "Media_\(Int(Date().timeIntervalSince1970))"
                : received.file.lastPathComponent
            let dest = FileManager.default.temporaryDirectory
                .appendingPathComponent(UUID().uuidString + "_" + safeName)
            try FileManager.default.copyItem(at: received.file, to: dest)
            return PickedMediaItem(url: dest, fileName: safeName)
        }
    }
}

struct SendToPCView: View {
    @EnvironmentObject private var bridge: BridgeClient
    @State private var selectedPhotos: [PhotosPickerItem] = []
    @State private var showingFileImporter = false
    @State private var isPreparingPhotos = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    // Connected Windows PC Banner
                    HStack(spacing: 14) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .fill(BridgeTheme.emerald.opacity(0.14))
                                .frame(width: 44, height: 44)
                            Image(systemName: "desktopcomputer")
                                .font(.system(size: 20, weight: .semibold))
                                .foregroundStyle(BridgeTheme.emerald)
                        }

                        VStack(alignment: .leading, spacing: 2) {
                            Text("Connected to Windows PC")
                                .font(.subheadline.weight(.semibold))
                            Text(bridge.displayHost)
                                .font(.caption.monospaced())
                                .foregroundStyle(.secondary)
                        }

                        Spacer()

                        Button("Switch") {
                            bridge.disconnect()
                        }
                        .font(.subheadline.weight(.medium))
                    }
                    .padding(16)
                    .background(BridgeTheme.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))

                    // Two Tactile Picker Action Tiles
                    HStack(spacing: 12) {
                        PhotosPicker(
                            selection: $selectedPhotos,
                            matching: .any(of: [.images, .videos]),
                            photoLibrary: .shared()
                        ) {
                            ActionTile(
                                title: "Photos & Videos",
                                subtitle: "Camera Roll",
                                systemImage: "photo.on.rectangle.angled",
                                tint: BridgeTheme.cobalt
                            )
                        }

                        Button {
                            showingFileImporter = true
                        } label: {
                            ActionTile(
                                title: "Files & Docs",
                                subtitle: "iCloud & On iPhone",
                                systemImage: "folder.fill",
                                tint: .indigo
                            )
                        }
                        .buttonStyle(.plain)
                    }

                    if isPreparingPhotos {
                        HStack(spacing: 10) {
                            ProgressView()
                            Text("Preparing selected photos or videos...")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                            Spacer()
                        }
                        .padding(14)
                        .background(BridgeTheme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }

                    // Transfer History Card
                    VStack(alignment: .leading, spacing: 0) {
                        HStack {
                            Text("Sent to PC")
                                .font(.headline)
                            Spacer()
                            Text("\(bridge.outgoingTransfers.count) items")
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(.secondary)
                        }
                        .padding(16)

                        Divider()

                        if bridge.outgoingTransfers.isEmpty {
                            VStack(spacing: 10) {
                                Image(systemName: "arrow.up.circle")
                                    .font(.system(size: 32))
                                    .foregroundStyle(.secondary)
                                Text("Ready to send over Wi-Fi")
                                    .font(.subheadline.weight(.semibold))
                                Text("Select photos, 4K videos, or documents above. Every file streams straight into your Windows Downloads folder.")
                                    .font(.footnote)
                                    .foregroundStyle(.secondary)
                                    .multilineTextAlignment(.center)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 36)
                            .padding(.horizontal, 24)
                        } else {
                            LazyVStack(spacing: 0) {
                                ForEach(bridge.outgoingTransfers) { item in
                                    OutgoingTransferRow(item: item)
                                    if item.id != bridge.outgoingTransfers.last?.id {
                                        Divider().padding(.leading, 64)
                                    }
                                }
                            }
                        }
                    }
                    .background(BridgeTheme.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                }
                .padding(16)
            }
            .background(BridgeTheme.canvas.ignoresSafeArea())
            .navigationTitle("Send to PC")
            .onChange(of: selectedPhotos) { newItems in
                guard !newItems.isEmpty else { return }
                let itemsToProcess = newItems
                selectedPhotos = []
                Task {
                    isPreparingPhotos = true
                    defer { isPreparingPhotos = false }
                    for pickerItem in itemsToProcess {
                        if let media = try? await pickerItem.loadTransferable(type: PickedMediaItem.self) {
                            await bridge.sendFileURL(media.url)
                            try? FileManager.default.removeItem(at: media.url)
                        } else if let data = try? await pickerItem.loadTransferable(type: Data.self) {
                            let name = "Photo_\(Int(Date().timeIntervalSince1970)).jpg"
                            await bridge.sendData(data, fileName: name)
                        }
                    }
                }
            }
            .fileImporter(
                isPresented: $showingFileImporter,
                allowedContentTypes: [.item],
                allowsMultipleSelection: true
            ) { result in
                guard case .success(let urls) = result else { return }
                Task {
                    for url in urls {
                        await bridge.sendFileURL(url)
                    }
                }
            }
        }
    }
}

private struct ActionTile: View {
    let title: String
    let subtitle: String
    let systemImage: String
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ZStack {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(tint.opacity(0.14))
                    .frame(width: 44, height: 44)
                Image(systemName: systemImage)
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(tint)
            }

            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.primary)
                    .lineLimit(1)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(BridgeTheme.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}

private struct OutgoingTransferRow: View {
    let item: OutgoingTransfer

    var body: some View {
        HStack(spacing: 12) {
            ZStack {
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(FileVisualHelper.symbolTint(for: item.fileName).opacity(0.12))
                    .frame(width: 40, height: 40)
                Image(systemName: FileVisualHelper.symbolName(for: item.fileName))
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(FileVisualHelper.symbolTint(for: item.fileName))
            }

            VStack(alignment: .leading, spacing: 4) {
                Text(item.fileName)
                    .font(.subheadline.weight(.medium))
                    .lineLimit(1)

                HStack(spacing: 6) {
                    Text(FileVisualHelper.formatBytes(item.byteCount))
                    Text("·")
                    statusText
                }
                .font(.caption.monospacedDigit())
                .foregroundStyle(.secondary)

                if case .uploading(let progress) = item.state {
                    ProgressView(value: progress)
                        .tint(BridgeTheme.cobalt)
                }
            }

            Spacer(minLength: 8)

            switch item.state {
            case .saved:
                Image(systemName: "checkmark.circle.fill")
                    .font(.title3)
                    .foregroundStyle(BridgeTheme.emerald)
            case .failed:
                Image(systemName: "exclamationmark.circle.fill")
                    .font(.title3)
                    .foregroundStyle(.red)
            case .preparing, .uploading:
                EmptyView()
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
    }

    @ViewBuilder
    private var statusText: some View {
        switch item.state {
        case .preparing:
            Text("Preparing")
        case .uploading(let progress):
            Text("\(Int(progress * 100))%")
        case .saved:
            Text("Saved on PC")
                .foregroundStyle(BridgeTheme.emerald)
        case .failed(let message):
            Text(message)
                .foregroundStyle(.red)
                .lineLimit(1)
        }
    }
}
