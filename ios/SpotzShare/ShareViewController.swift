import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Share extension: takes images from any app's share sheet, reads each one's
/// date from its metadata (else marks it `upload`), and sends it to Spotz.
final class ShareViewController: UIViewController {
    private let model = ShareModel()

    override func viewDidLoad() {
        super.viewDidLoad()
        let host = UIHostingController(rootView: ShareView(model: model) { [weak self] in
            self?.extensionContext?.completeRequest(returningItems: nil)
        })
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)

        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        Task { await model.process(items) }
    }
}

struct ShareLine: Identifiable {
    let id = UUID()
    let title: String
    let detail: String
    let symbol: String
}

@MainActor
final class ShareModel: ObservableObject {
    @Published var lines: [ShareLine] = []
    @Published var done = false
    private let backend = LiveBackend()

    func process(_ items: [NSExtensionItem]) async {
        guard ServerSettings.isConfigured else {
            lines = [ShareLine(title: "Spotz isn't set up yet",
                               detail: "Open Spotz → Settings and add the server address and token.",
                               symbol: "exclamationmark.triangle")]
            done = true
            return
        }
        let providers = items.flatMap { $0.attachments ?? [] }
            .filter { $0.hasItemConformingToTypeIdentifier(UTType.image.identifier) }
        for p in providers {
            lines.append(await handle(p))
        }
        done = true
    }

    private func handle(_ p: NSItemProvider) async -> ShareLine {
        let now = Date()
        let type = p.registeredTypeIdentifiers.first { UTType($0)?.conforms(to: .image) == true } ?? UTType.image.identifier
        guard let data = await Self.loadData(p, type: type) else {
            return ShareLine(title: "Couldn't read this image", detail: "Try saving it to Photos and importing from the Inbox.", symbol: "photo")
        }
        let dated = DateReader.date(forImageData: data, now: now)
        AppGroup.appendShareReading(.init(receivedAt: now, date: dated.date, source: dated.source,
                                          detail: dated.detail, typeIdentifier: type))
        guard let jpeg = ImagePrep.uploadJPEG(from: data) else {
            return ShareLine(title: "Couldn't read this image", detail: "", symbol: "photo")
        }
        do {
            let caps = try await backend.upload(image: jpeg, mimeType: "image/jpeg",
                                                takenAt: dated.source == .upload ? nil : dated.date, source: dated.source)
            return summary(caps, dated: dated)
        } catch {
            return ShareLine(title: "Upload failed", detail: error.localizedDescription, symbol: "exclamationmark.triangle")
        }
    }

    private func summary(_ caps: [Capture], dated: DatedImage) -> ShareLine {
        let saved = caps.filter { $0.state == .saved }.compactMap { $0.place?.name }
        let unsure = caps.filter { $0.state == .pending }.count
        let dateText = dated.source == .upload ? "No screenshot date found; dated today." : "Dated \(dated.date.formatted(date: .abbreviated, time: .omitted))."
        if !saved.isEmpty {
            let extra = unsure > 0 ? " \(unsure) more need your pick in Spotz." : ""
            return ShareLine(title: "Saved \(saved.joined(separator: ", "))", detail: dateText + extra, symbol: "checkmark.seal.fill")
        }
        if unsure > 0 {
            return ShareLine(title: "Pick the right place in Spotz", detail: "\(unsure) place\(unsure == 1 ? "" : "s") waiting in the Inbox. " + dateText, symbol: "questionmark.circle")
        }
        if caps.contains(where: { $0.isNotFood }) {
            return ShareLine(title: "Not a food place", detail: "Nothing was saved.", symbol: "fork.knife.circle")
        }
        return ShareLine(title: "No place found", detail: "Spotz couldn't find a place in this image.", symbol: "magnifyingglass")
    }

    static func loadData(_ p: NSItemProvider, type: String) async -> Data? {
        await withCheckedContinuation { cont in
            p.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
                // The URL is deleted when this closure returns, so read it now.
                cont.resume(returning: url.flatMap { try? Data(contentsOf: $0) })
            }
        }
    }
}

struct ShareView: View {
    @ObservedObject var model: ShareModel
    let close: () -> Void

    var body: some View {
        NavigationStack {
            List(model.lines) { line in
                Label {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(line.title).font(.headline)
                        if !line.detail.isEmpty { Text(line.detail).font(.subheadline) }
                    }
                } icon: {
                    Image(systemName: line.symbol)
                }
                .accessibilityElement(children: .combine)
            }
            .overlay {
                if !model.done { ProgressView("Reading screenshot…") }
            }
            .navigationTitle("Spotz")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done", action: close)
                        .accessibilityLabel("Close and return to the app you shared from")
                }
            }
        }
    }
}
