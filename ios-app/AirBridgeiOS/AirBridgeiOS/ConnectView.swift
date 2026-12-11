import SwiftUI

struct ConnectView: View {
    @EnvironmentObject private var bridge: BridgeClient
    @State private var hostInput = ""
    @State private var showingScanner = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 24) {
                    // Hero Connection Artwork Card
                    VStack(spacing: 16) {
                        HStack(spacing: 18) {
                            Image(systemName: "iphone")
                                .font(.system(size: 34, weight: .medium))
                                .foregroundStyle(BridgeTheme.cobalt)
                            Image(systemName: "arrow.left.arrow.right")
                                .font(.system(size: 18, weight: .semibold))
                                .foregroundStyle(.secondary)
                            Image(systemName: "pc")
                                .font(.system(size: 34, weight: .medium))
                                .foregroundStyle(.primary)
                        }
                        .frame(width: 170, height: 82)
                        .background(BridgeTheme.cobalt.opacity(0.08), in: RoundedRectangle(cornerRadius: 20, style: .continuous))

                        VStack(spacing: 6) {
                            Text("Pair with Windows PC")
                                .font(.title2.bold())
                            Text("Keep your iPhone and Windows PC on the same Wi-Fi network, then scan the QR code shown inside AirBridgePC.exe.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                        }

                        Button {
                            showingScanner = true
                        } label: {
                            Label("Scan PC QR Code", systemImage: "qrcode.viewfinder")
                                .font(.headline)
                                .frame(maxWidth: .infinity)
                                .frame(height: 52)
                        }
                        .buttonStyle(.borderedProminent)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .padding(22)
                    .background(BridgeTheme.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))

                    // Manual Wi-Fi Address Card
                    VStack(alignment: .leading, spacing: 14) {
                        Text("Or Connect by Wi-Fi IP")
                            .font(.headline)

                        HStack(spacing: 10) {
                            TextField("192.168.1.42:8787", text: $hostInput)
                                .keyboardType(.URL)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .font(.system(.body, design: .monospaced))
                                .padding(.horizontal, 14)
                                .frame(height: 48)
                                .background(BridgeTheme.canvas, in: RoundedRectangle(cornerRadius: 12, style: .continuous))

                            Button {
                                Task { await bridge.connect(rawInput: hostInput) }
                            } label: {
                                if bridge.isConnecting {
                                    ProgressView()
                                        .tint(.white)
                                        .frame(width: 84, height: 48)
                                } else {
                                    Text("Connect")
                                        .font(.subheadline.weight(.semibold))
                                        .frame(width: 84, height: 48)
                                }
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(hostInput.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || bridge.isConnecting)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }

                        if !bridge.savedPcUrl.isEmpty && hostInput != bridge.savedPcUrl {
                            Button {
                                hostInput = bridge.savedPcUrl
                                Task { await bridge.connect(rawInput: bridge.savedPcUrl) }
                            } label: {
                                HStack {
                                    Image(systemName: "clock.arrow.circlepath")
                                    Text("Reconnect to \(bridge.savedPcUrl.replacingOccurrences(of: "http://", with: ""))")
                                        .lineLimit(1)
                                    Spacer()
                                    Image(systemName: "chevron.right")
                                        .font(.caption.weight(.semibold))
                                }
                                .font(.subheadline.weight(.medium))
                                .padding(12)
                                .background(BridgeTheme.canvas, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            }
                        }

                        if let err = bridge.connectionError {
                            Label(err, systemImage: "exclamationmark.triangle.fill")
                                .font(.footnote)
                                .foregroundStyle(.red)
                                .padding(12)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .background(Color.red.opacity(0.08), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                    }
                    .padding(20)
                    .background(BridgeTheme.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                }
                .padding(16)
            }
            .background(BridgeTheme.canvas.ignoresSafeArea())
            .navigationTitle("AirBridge")
            .onAppear {
                if hostInput.isEmpty && !bridge.savedPcUrl.isEmpty {
                    hostInput = bridge.savedPcUrl
                }
            }
            .sheet(isPresented: $showingScanner) {
                QRScannerSheet { scanned in
                    hostInput = scanned
                    Task { await bridge.connect(rawInput: scanned) }
                }
            }
        }
    }
}
