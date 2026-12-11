import SwiftUI

struct FromPCView: View {
    @EnvironmentObject private var bridge: BridgeClient
    @State private var searchText = ""

    private var filteredFiles: [PCOutboxFile] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return bridge.pcOutboxFiles }
        return bridge.pcOutboxFiles.filter { $0.name.lowercased().contains(q) }
    }

    var body: some View {
        NavigationStack {
            Group {
                if bridge.pcOutboxFiles.isEmpty {
                    ScrollView {
                        VStack(spacing: 12) {
                            Image(systemName: "tray.and.arrow.down")
                                .font(.system(size: 40))
                                .foregroundStyle(.secondary)
                            Text("No Files from PC Yet")
                                .font(.headline)
                            Text("Drag & drop files onto AirBridgePC.exe on your Windows PC or click Send Files to iPhone, and they will appear here automatically.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 28)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.top, 96)
                    }
                } else {
                    List {
                        ForEach(filteredFiles) { file in
                            HStack(spacing: 12) {
                                ZStack {
                                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                                        .fill(FileVisualHelper.symbolTint(for: file.name).opacity(0.12))
                                        .frame(width: 40, height: 40)
                                    Image(systemName: FileVisualHelper.symbolName(for: file.name))
                                        .font(.system(size: 17, weight: .semibold))
                                        .foregroundStyle(FileVisualHelper.symbolTint(for: file.name))
                                }

                                VStack(alignment: .leading, spacing: 2) {
                                    Text(file.name)
                                        .font(.subheadline.weight(.medium))
                                        .lineLimit(1)
                                    Text("\(FileVisualHelper.formatBytes(file.size)) · \(file.time)")
                                        .font(.caption.monospacedDigit())
                                        .foregroundStyle(.secondary)
                                }

                                Spacer()

                                if bridge.downloadingFileName == file.name {
                                    ProgressView()
                                } else {
                                    Button("Save") {
                                        Task { await bridge.downloadFromPC(file) }
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .controlSize(.small)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                    .listStyle(.insetGrouped)
                    .searchable(text: $searchText, prompt: "Filter PC files")
                }
            }
            .background(BridgeTheme.canvas.ignoresSafeArea())
            .navigationTitle("From PC")
            .refreshable {
                await bridge.refreshOutbox()
            }
            .sheet(
                isPresented: Binding(
                    get: { bridge.downloadedLocalURL != nil },
                    set: { if !$0 { bridge.downloadedLocalURL = nil } }
                )
            ) {
                if let fileURL = bridge.downloadedLocalURL {
                    ActivityShareSheet(items: [fileURL])
                }
            }
        }
    }
}

private struct ActivityShareSheet: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
