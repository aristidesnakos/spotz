import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @State private var url = ServerSettings.baseURL
    @State private var token = Keychain.token ?? ""
    @State private var check: String?
    @State private var shares: [Share] = []
    @State private var sharesError: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("https://your-project.vercel.app", text: $url)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .accessibilityLabel("Server address")
                    SecureField("API token", text: $token)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .accessibilityLabel("API token")
                    Button("Save and test connection") { Task { await saveAndTest() } }
                    if let check { Text(check).font(.subheadline) }
                } header: {
                    Text("Server")
                } footer: {
                    Text("The token is stored in this iPhone's Keychain and shared only with the Spotz share extension.")
                }

                Section {
                    if shares.isEmpty {
                        Text(sharesError ?? "No shared links. Share a list from the Places tab.")
                    }
                    ForEach(shares) { s in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(s.title).font(.headline)
                            Text("Made \(s.created_at.spotzShort)\(s.include_notes ? "" : " · no notes")\(s.include_status ? "" : " · no status")")
                                .font(.footnote)
                            HStack {
                                if let link = URL(string: s.url) {
                                    ShareLink(item: link) { Label("Send", systemImage: "square.and.arrow.up") }
                                }
                                Spacer()
                                Button("Turn off", role: .destructive) { Task { await revoke(s) } }
                                    .accessibilityLabel("Turn off link \(s.title)")
                            }
                            .buttonStyle(.borderless)
                        }
                    }
                } header: {
                    Text("Shared links")
                } footer: {
                    Text("Turning a link off makes the page unavailable straight away.")
                }

                Section("About") {
                    NavigationLink("Screenshot date check") { DateCheckView() }
                    LabeledContent("Version", value: Bundle.main.versionString)
                    if model.isDemo { Text("Demo mode: sample data, nothing is sent anywhere.") }
                }
            }
            .navigationTitle("Settings")
            .task { await loadShares() }
            .refreshable { await loadShares() }
        }
    }

    private func saveAndTest() async {
        ServerSettings.baseURL = url
        Keychain.token = token.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            _ = try await model.backend.health()
            check = "Connected."
            await model.refresh()
            await loadShares()
        } catch {
            check = error.localizedDescription
        }
    }

    private func loadShares() async {
        guard model.isConfigured else { return }
        do {
            shares = try await model.backend.shares()
            sharesError = nil
        } catch {
            sharesError = error.localizedDescription
        }
    }

    private func revoke(_ s: Share) async {
        do {
            try await model.backend.deleteShare(id: s.id)
            shares.removeAll { $0.id == s.id }
        } catch {
            sharesError = error.localizedDescription
        }
    }
}

extension Bundle {
    var versionString: String {
        let v = object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
        let b = object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "?"
        return "\(v) (\(b))"
    }
}
