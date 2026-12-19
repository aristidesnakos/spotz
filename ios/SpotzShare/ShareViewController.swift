import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Share extension entry point. M0: read each shared image's date and record
/// where it came from. Upload to the backend is added in M3.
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

@MainActor
final class ShareModel: ObservableObject {
    @Published var readings: [AppGroup.ShareDateReading] = []
    @Published var done = false

    func process(_ items: [NSExtensionItem]) async {
        let providers = items.flatMap { $0.attachments ?? [] }
        for p in providers where p.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
            let reading = await Self.read(p)
            AppGroup.appendShareReading(reading)
            readings.append(reading)
        }
        done = true
    }

    /// Prefer the file representation: it keeps the original bytes and metadata.
    /// A provider that only offers a UIImage has no metadata, so it falls to `upload`.
    static func read(_ p: NSItemProvider) async -> AppGroup.ShareDateReading {
        let now = Date()
        let type = p.registeredTypeIdentifiers.first(where: {
            UTType($0)?.conforms(to: .image) == true
        }) ?? UTType.image.identifier

        if let data = await loadData(p, type: type) {
            let d = DateReader.date(forImageData: data, now: now)
            return .init(receivedAt: now, date: d.date, source: d.source, detail: d.detail, typeIdentifier: type)
        }
        return .init(receivedAt: now, date: now, source: .upload,
                     detail: "provider gave no file data", typeIdentifier: type)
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
            List(model.readings) { r in
                VStack(alignment: .leading, spacing: 4) {
                    Text(r.date.formatted(date: .abbreviated, time: .standard))
                        .font(.body)
                    Text("Source: \(r.source.rawValue) — \(r.detail)")
                        .font(.footnote)
                        .foregroundStyle(.primary)
                }
                .accessibilityElement(children: .combine)
            }
            .overlay {
                if !model.done { ProgressView("Reading dates…") }
            }
            .navigationTitle("Spotz date check")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done", action: close)
                        .accessibilityLabel("Close and return to the app you shared from")
                }
            }
        }
    }
}
