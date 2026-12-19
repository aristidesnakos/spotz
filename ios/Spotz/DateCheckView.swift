import Photos
import PhotosUI
import SwiftUI

/// M0 throwaway: pick screenshots through PhotoKit and show the date each gets,
/// next to what the share extension recorded. Remove once M0 is logged.
struct DateCheckView: View {
    @StateObject private var model = DateCheckModel()

    var body: some View {
        NavigationStack {
            List {
                Section {
                    accessRow
                } header: { Text("Photos access") }

                Section {
                    ForEach(model.screenshots, id: \.localIdentifier) { asset in
                        ScreenshotRow(asset: asset,
                                      selected: model.selected.contains(asset.localIdentifier),
                                      toggle: { model.toggle(asset) })
                    }
                    Button("Read dates for \(model.selected.count) selected") {
                        Task { await model.readSelected() }
                    }
                    .disabled(model.selected.isEmpty)
                } header: { Text("Recent screenshots (PhotoKit)") }

                Section {
                    ForEach(model.photoResults) { r in ResultRow(result: r) }
                } header: { Text("PhotoKit results") }

                Section {
                    ForEach(model.shareReadings) { r in
                        ResultRow(result: .init(label: r.typeIdentifier, date: r.date,
                                                source: r.source, detail: r.detail, metadataDetail: nil))
                    }
                    Button("Clear share results", role: .destructive) { model.clearShare() }
                } header: { Text("Share extension results") }

                Section {
                    Text(model.summary).font(.body.monospaced())
                        .textSelection(.enabled)
                } header: { Text("Summary for docs/LOG.md") }
            }
            .navigationTitle("M0 date check")
            .refreshable { model.reload() }
            .task { await model.start() }
        }
    }

    @ViewBuilder private var accessRow: some View {
        switch model.status {
        case .authorized:
            Label("Full access", systemImage: "checkmark.circle")
        case .limited:
            VStack(alignment: .leading) {
                Label("Limited access: only screenshots you chose are shown", systemImage: "circle.lefthalf.filled")
                Button("Choose more screenshots") { model.presentLimitedPicker() }
            }
        case .denied, .restricted:
            VStack(alignment: .leading) {
                Label("No Photos access", systemImage: "xmark.circle")
                Text("Turn on Photos for Spotz in Settings to import screenshots.")
                Button("Open Settings") {
                    if let url = URL(string: UIApplication.openSettingsURLString) {
                        UIApplication.shared.open(url)
                    }
                }
            }
        default:
            Text("Asking for access…")
        }
    }
}

struct ScreenshotRow: View {
    let asset: PHAsset
    let selected: Bool
    let toggle: () -> Void

    var body: some View {
        Button(action: toggle) {
            HStack {
                Image(systemName: selected ? "checkmark.square.fill" : "square")
                    .accessibilityHidden(true)
                Text(asset.creationDate?.formatted(date: .abbreviated, time: .shortened) ?? "No date")
                    .foregroundStyle(.primary)
            }
        }
        .accessibilityLabel("Screenshot from \(asset.creationDate?.formatted() ?? "unknown date")")
        .accessibilityValue(selected ? "Selected" : "Not selected")
    }
}

struct DateCheckResult: Identifiable {
    let id = UUID()
    let label: String
    let date: Date
    let source: DateSource
    let detail: String
    /// What the file's own metadata says (would the share path have worked?)
    let metadataDetail: String?
}

struct ResultRow: View {
    let result: DateCheckResult
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(result.date.formatted(date: .abbreviated, time: .standard))
            Text("Source: \(result.source.rawValue) — \(result.detail)").font(.footnote)
            if let m = result.metadataDetail {
                Text("File metadata: \(m)").font(.footnote)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

@MainActor
final class DateCheckModel: ObservableObject {
    @Published var status: PHAuthorizationStatus = .notDetermined
    @Published var screenshots: [PHAsset] = []
    @Published var selected: Set<String> = []
    @Published var photoResults: [DateCheckResult] = []
    @Published var shareReadings: [AppGroup.ShareDateReading] = []

    func start() async {
        status = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
        reload()
    }

    func reload() {
        status = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        shareReadings = AppGroup.shareReadings()
        guard status == .authorized || status == .limited else { screenshots = []; return }
        screenshots = ScreenshotLibrary.recentScreenshots(limit: 30)
    }

    func toggle(_ a: PHAsset) {
        if selected.contains(a.localIdentifier) { selected.remove(a.localIdentifier) }
        else { selected.insert(a.localIdentifier) }
    }

    func readSelected() async {
        photoResults = []
        for asset in screenshots where selected.contains(asset.localIdentifier) {
            let d = DateReader.date(for: asset)
            let data = await ScreenshotLibrary.imageData(for: asset)
            let meta = data.flatMap { DateReader.metadataDate(in: $0) }
            let metaText = meta.map { "\($0.field) = \($0.date.formatted())" } ?? "none"
            photoResults.append(.init(label: asset.localIdentifier, date: d.date, source: d.source,
                                      detail: d.detail, metadataDetail: metaText))
        }
    }

    func clearShare() { AppGroup.clearShareReadings(); shareReadings = [] }

    func presentLimitedPicker() {
        guard let root = UIApplication.shared.connectedScenes
            .compactMap({ ($0 as? UIWindowScene)?.keyWindow?.rootViewController }).first else { return }
        PHPhotoLibrary.shared().presentLimitedLibraryPicker(from: root) { [weak self] _ in
            Task { @MainActor in self?.reload() }
        }
    }

    var summary: String {
        let p = photoResults.filter { $0.source == .photos }.count
        let pm = photoResults.filter { $0.metadataDetail != "none" }.count
        let s = shareReadings.filter { $0.source == .metadata }.count
        return """
        PhotoKit: \(p)/\(photoResults.count) dated from Photos
        PhotoKit files with own metadata date: \(pm)/\(photoResults.count)
        Share extension: \(s)/\(shareReadings.count) dated from metadata
        """
    }
}
