import ImageIO
import UniformTypeIdentifiers
import UIKit

/// Shrinks a screenshot before upload: ≤1568 px long edge, JPEG. A 4 MB PNG
/// becomes ~300 KB, which keeps every upload under Vercel's 4.5 MB body limit.
/// The date has already been read from the original bytes, so nothing is lost.
enum ImagePrep {
    static let maxEdge: CGFloat = 1568

    static func uploadJPEG(from data: Data) -> Data? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxEdge,
        ]
        guard let cg = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { return nil }
        return UIImage(cgImage: cg).jpegData(compressionQuality: 0.85)
    }
}
