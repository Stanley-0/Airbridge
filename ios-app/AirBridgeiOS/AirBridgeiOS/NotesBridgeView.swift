import SwiftUI

struct NotesBridgeView: View {
    @EnvironmentObject private var bridge: BridgeClient
    @State private var draft = ""
    @State private var isSending = false
    @State private var sentBanner = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            Text("Send Text or URL to PC")
                                .font(.headline)
                            Spacer()
                            Button {
                                if let clip = UIPasteboard.general.string {
                                    draft = clip
                                }
                            } label: {
                                Label("Paste", systemImage: "doc.on.clipboard")
                                    .font(.caption.weight(.semibold))
                            }
                            .buttonStyle(.bordered)
                            .controlSize(.small)
                        }

                        TextEditor(text: $draft)
                            .frame(minHeight: 120)
                            .padding(10)
                            .scrollContentBackground(.hidden)
                            .background(BridgeTheme.canvas, in: RoundedRectangle(cornerRadius: 12, style: .continuous))

                        Button {
                            Task {
                                isSending = true
                                let ok = await bridge.sendNote(draft)
                                isSending = false
                                if ok {
                                    draft = ""
                                    sentBanner = true
                                    try? await Task.sleep(nanoseconds: 1_800_000_000)
                                    sentBanner = false
                                }
                            }
                        } label: {
                            HStack {
                                if isSending {
                                    ProgressView().tint(.white)
                                } else {
                                    Image(systemName: sentBanner ? "checkmark" : "paperplane.fill")
                                }
                                Text(sentBanner ? "Sent to Windows PC" : "Send Note to Windows PC")
                                    .font(.subheadline.weight(.semibold))
                            }
                            .frame(maxWidth: .infinity)
                            .frame(height: 48)
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isSending)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .padding(18)
                    .background(BridgeTheme.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))

                    if !bridge.sentNotes.isEmpty {
                        VStack(alignment: .leading, spacing: 0) {
                            Text("Sent History")
                                .font(.headline)
                                .padding(16)
                            Divider()
                            ForEach(bridge.sentNotes) { note in
                                HStack(alignment: .top, spacing: 12) {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(note.text)
                                            .font(.subheadline)
                                        Text(note.createdAt, style: .time)
                                            .font(.caption.monospacedDigit())
                                            .foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Button {
                                        UIPasteboard.general.string = note.text
                                    } label: {
                                        Image(systemName: "doc.on.doc")
                                            .foregroundStyle(.secondary)
                                    }
                                }
                                .padding(16)
                                if note.id != bridge.sentNotes.last?.id {
                                    Divider()
                                }
                            }
                        }
                        .background(BridgeTheme.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    }
                }
                .padding(16)
            }
            .background(BridgeTheme.canvas.ignoresSafeArea())
            .navigationTitle("Notes")
        }
    }
}
