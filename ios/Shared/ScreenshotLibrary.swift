import Photos

/// PhotoKit queries for screenshots. Used by the M0 check and the Inbox.
enum ScreenshotLibrary {

    /// Screenshots, newest first. `since` limits to ones taken after the last import.
    static func recentScreenshots(since: Date? = nil, limit: Int = 50) -> [PHAsset] {
        let opts = PHFetchOptions()
        var preds = [NSPredicate(format: "(mediaSubtypes & %d) != 0",
                                 PHAssetMediaSubtype.photoScreenshot.rawValue)]
        if let since { preds.append(NSPredicate(format: "creationDate > %@", since as NSDate)) }
        opts.predicate = NSCompoundPredicate(andPredicateWithSubpredicates: preds)
        opts.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        opts.fetchLimit = limit

        let result = PHAsset.fetchAssets(with: .image, options: opts)
        var out: [PHAsset] = []
        out.reserveCapacity(result.count)
        result.enumerateObjects { a, _, _ in out.append(a) }
        return out
    }

    /// The original file bytes (keeps metadata). Allows iCloud download.
    static func imageData(for asset: PHAsset) async -> Data? {
        let opts = PHImageRequestOptions()
        opts.isNetworkAccessAllowed = true
        opts.deliveryMode = .highQualityFormat
        opts.version = .original
        return await withCheckedContinuation { cont in
            PHImageManager.default().requestImageDataAndOrientation(for: asset, options: opts) { data, _, _, _ in
                cont.resume(returning: data)
            }
        }
    }
}
