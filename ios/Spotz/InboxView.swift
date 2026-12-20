import Photos
import PhotosUI
import SwiftUI

/// Main path: recent screenshots from Photos (reliable dates) → import → review cards.
struct InboxView: View {
    @Environment(AppModel.self) private var model
    @State private var status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
    @State private var tray: [PHAsset] = []
    @State private var selected: Set<String> = []
    @State private var showAllRecent = false

    var body: some View {
        NavigationStack {
            List {
                if !model.isConfigured {
                    Section { SetupPrompt() }
                }
                if let importing = model.importing {
                    Section {
                        ProgressView(value: Double(importing.done), total: Double(importing.total)) {
                            Text("Reading screenshot \(min(importing.done + 1, importing.total)) of \(importing.total)…")
                        }
                    }
                }
                ForEach(model.results) { result in
                    Section { ImportResultView(result: result) }
                }
                if !waiting.isEmpty {
                    Section("Waiting for you") {
                        ForEach(waiting) { ReviewCard(capture: $0) }
                    }
                }
                if !model.isDemo {
                    Section { trayContent } header: {
                        Text(showAllRecent ? "Recent screenshots" : "New screenshots since last import")
                    } footer: {
                        Text("Dates come from Photos, so each listing is dated when you took the screenshot.")
                    }
                }
            }
            .navigationTitle("Inbox")
            .safeAreaInset(edge: .bottom) {
                if !model.isDemo, !selected.isEmpty {
                    Button {
                        let chosen = tray.filter { selected.contains($0.localIdentifier) }
                        selected = []
                        Task {
                            await model.importAssets(chosen)
                            reloadTray()
                        }
                    } label: {
                        Text("Import \(selected.count) screenshot\(selected.count == 1 ? "" : "s")")
                            .bold()
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    .padding()
                    .background(.bar)
                    .disabled(model.importing != nil || !model.isConfigured)
                }
            }
            .refreshable {
                reloadTray()
                await model.refresh()
            }
            .task {
                if status == .notDetermined {
                    status = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
                }
                reloadTray()
            }
        }
    }

    /// Pending captures not already shown as a card from this session's imports.
    private var waiting: [Capture] {
        let shown = Set(model.results.flatMap { $0.captures.map(\.id) })
        return model.pending.filter { !shown.contains($0.id) }
    }

    private func reloadTray() {
        status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        guard status == .authorized || status == .limited else { tray = []; return }
        tray = ScreenshotLibrary.recentScreenshots(since: showAllRecent ? nil : AppModel.lastImportAt, limit: 60)
    }

    @ViewBuilder private var trayContent: some View {
        switch status {
        case .authorized, .limited:
            if status == .limited {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Spotz can only see the screenshots you chose.")
                    Button("Choose more screenshots") { presentLimitedPicker() }
                }
            }
            if tray.isEmpty {
                Text(showAllRecent ? "No screenshots found." : "No new screenshots since your last import.")
            } else {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 8)], spacing: 8) {
                    ForEach(tray, id: \.localIdentifier) { asset in
                        TrayCell(asset: asset, selected: selected.contains(asset.localIdentifier)) {
                            if selected.contains(asset.localIdentifier) { selected.remove(asset.localIdentifier) }
                            else { selected.insert(asset.localIdentifier) }
                        }
                    }
                }
                .padding(.vertical, 4)
            }
            Toggle("Show older screenshots too", isOn: $showAllRecent)
                .onChange(of: showAllRecent) { reloadTray() }
        case .denied, .restricted:
            VStack(alignment: .leading, spacing: 8) {
                Label("Spotz can't see your Photos", systemImage: "photo.badge.exclamationmark")
                    .font(.headline)
                Text("Allow Photos access in Settings, or share a screenshot to Spotz from the share sheet instead.")
                Button("Open Settings") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }
            }
        default:
            ProgressView("Asking for Photos access…")
        }
    }

    private func presentLimitedPicker() {
        guard let root = UIApplication.shared.connectedScenes
            .compactMap({ ($0 as? UIWindowScene)?.keyWindow?.rootViewController }).first else { return }
        PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: root) { _ in
            Task { @MainActor in reloadTray() }
        }
    }
}

private struct TrayCell: View {
    let asset: PHAsset
    let selected: Bool
    let toggle: () -> Void

    var body: some View {
        Button(action: toggle) {
            AssetThumbnail(asset: asset)
                .aspectRatio(0.5, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 8))
                .overlay(alignment: .topTrailing) {
                    Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                        .font(.title2)
                        .foregroundStyle(.white, selected ? Color.accentColor : .black.opacity(0.4))
                        .padding(4)
                }
                .overlay {
                    RoundedRectangle(cornerRadius: 8).stroke(selected ? Color.accentColor : .clear, lineWidth: 3)
                }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Screenshot from \(asset.creationDate?.formatted(date: .abbreviated, time: .shortened) ?? "unknown date")")
        .accessibilityValue(selected ? "Selected" : "Not selected")
        .accessibilityAddTraits(selected ? [.isSelected, .isButton] : .isButton)
    }
}

private struct ImportResultView: View {
    let result: ImportResult
    var body: some View {
        if let error = result.error {
            Label(error, systemImage: "exclamationmark.triangle")
        } else {
            ForEach(result.captures) { ReviewCard(capture: $0) }
        }
    }
}

struct SetupPrompt: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label("Connect to your Spotz server", systemImage: "server.rack").font(.headline)
            Text("Open the Settings tab and add the server address and token once.")
        }
    }
}
