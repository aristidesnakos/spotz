import Photos
import SwiftUI

/// Status as an icon *and* words, never color alone.
struct StatusLabel: View {
    let status: PlaceStatus
    var body: some View {
        Label(status.label, systemImage: status.symbol)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(.primary)
    }
}

struct KindLabel: View {
    let kind: PlaceKind
    var body: some View {
        Label(kind.label, systemImage: kind.symbol)
            .font(.subheadline)
            .foregroundStyle(.primary)
    }
}

/// A row in the list: name, neighborhood, kind and cuisine, status.
struct PlaceRow: View {
    let place: Place
    var showNeighborhood = false

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(place.name).font(.headline)
            if showNeighborhood {
                Text("\(place.neighborhoodLabel), \(place.cityLabel)").font(.subheadline)
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) { details }
                VStack(alignment: .leading, spacing: 4) { details }
            }
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
        .accessibilityHint("Opens details")
    }

    @ViewBuilder private var details: some View {
        KindLabel(kind: place.kind)
        Text(place.cuisineLabel).font(.subheadline)
        StatusLabel(status: place.status)
    }
}

/// Loads a stored screenshot through the authenticated API.
struct ScreenshotImage: View {
    let path: String
    let backend: SpotzBackend
    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image).resizable().scaledToFit()
            } else if failed {
                Label("Screenshot unavailable", systemImage: "photo")
                    .frame(maxWidth: .infinity, minHeight: 120)
            } else {
                ProgressView().frame(maxWidth: .infinity, minHeight: 120)
            }
        }
        .task(id: path) {
            guard !path.isEmpty, let data = try? await backend.screenshot(path: path), let img = UIImage(data: data) else {
                failed = true
                return
            }
            image = img
        }
    }
}

/// A PHAsset thumbnail for the Inbox tray.
struct AssetThumbnail: View {
    let asset: PHAsset
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            Rectangle().fill(.quaternary)
            if let image {
                Image(uiImage: image).resizable().scaledToFill()
            }
        }
        .clipped()
        .task(id: asset.localIdentifier) {
            let opts = PHImageRequestOptions()
            opts.deliveryMode = .opportunistic
            opts.isNetworkAccessAllowed = true
            PHImageManager.default().requestImage(for: asset, targetSize: CGSize(width: 300, height: 600),
                                                  contentMode: .aspectFill, options: opts) { img, _ in
                if let img { Task { @MainActor in image = img } }
            }
        }
    }
}

extension Date {
    var spotzShort: String { formatted(date: .abbreviated, time: .omitted) }
}

extension DateSource {
    var explanation: String {
        switch self {
        case .photos: "from Photos"
        case .metadata: "from the image file"
        case .upload: "date of import (no screenshot date found)"
        }
    }
}
