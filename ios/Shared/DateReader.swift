import Foundation
import ImageIO
import Photos

/// Where a screenshot's date came from. Raw values match the backend's `date_source`.
enum DateSource: String, Codable, Sendable {
    case photos    // PHAsset.creationDate
    case metadata  // EXIF / TIFF / PNG / XMP inside the image file
    case upload    // nothing found: time of import
}

struct DatedImage: Sendable {
    let date: Date
    let source: DateSource
    /// Which field supplied the date, for the M0 log (e.g. "Exif.DateTimeOriginal").
    let detail: String
}

/// Reads the date a screenshot was taken, in the order the spec fixes:
/// Photos → image metadata → upload time.
enum DateReader {

    static func date(for asset: PHAsset, now: Date = Date()) -> DatedImage {
        if let created = asset.creationDate {
            return DatedImage(date: created, source: .photos, detail: "PHAsset.creationDate")
        }
        return DatedImage(date: now, source: .upload, detail: "PHAsset had no creationDate")
    }

    /// For image bytes with no Photos asset (share extension, file import).
    static func date(forImageData data: Data, now: Date = Date()) -> DatedImage {
        if let found = metadataDate(in: data) {
            return DatedImage(date: found.date, source: .metadata, detail: found.field)
        }
        return DatedImage(date: now, source: .upload, detail: "no date in image metadata")
    }

    // MARK: - Metadata

    static func metadataDate(in data: Data) -> (date: Date, field: String)? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }

        if let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any] {
            let exif = props[kCGImagePropertyExifDictionary] as? [CFString: Any]
            let tiff = props[kCGImagePropertyTIFFDictionary] as? [CFString: Any]
            let png = props[kCGImagePropertyPNGDictionary] as? [CFString: Any]

            let offset = exif?[kCGImagePropertyExifOffsetTimeOriginal] as? String
            if let s = exif?[kCGImagePropertyExifDateTimeOriginal] as? String,
               let d = parseExif(s, offset: offset) {
                return (d, "Exif.DateTimeOriginal")
            }
            if let s = exif?[kCGImagePropertyExifDateTimeDigitized] as? String,
               let d = parseExif(s, offset: exif?[kCGImagePropertyExifOffsetTimeDigitized] as? String) {
                return (d, "Exif.DateTimeDigitized")
            }
            if let s = png?[kCGImagePropertyPNGCreationTime] as? String, let d = parseAny(s) {
                return (d, "PNG.CreationTime")
            }
            if let s = tiff?[kCGImagePropertyTIFFDateTime] as? String,
               let d = parseExif(s, offset: exif?[kCGImagePropertyExifOffsetTime] as? String) {
                return (d, "TIFF.DateTime")
            }
        }

        // iOS screenshots often carry an XMP packet instead of EXIF.
        if let meta = CGImageSourceCopyMetadataAtIndex(src, 0, nil) {
            for path in ["exif:DateTimeOriginal", "photoshop:DateCreated", "xmp:CreateDate"] {
                if let tag = CGImageMetadataCopyTagWithPath(meta, nil, path as CFString),
                   let value = CGImageMetadataTagCopyValue(tag) as? String,
                   let d = parseAny(value) {
                    return (d, "XMP.\(path)")
                }
            }
        }
        return nil
    }

    /// EXIF "yyyy:MM:dd HH:mm:ss" plus an optional "+02:00" offset.
    /// Without an offset the device's current time zone is assumed.
    static func parseExif(_ s: String, offset: String?) -> Date? {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        if let offset, !offset.isEmpty {
            f.dateFormat = "yyyy:MM:dd HH:mm:ssxxx"
            return f.date(from: s + offset)
        }
        f.dateFormat = "yyyy:MM:dd HH:mm:ss"
        f.timeZone = .current
        return f.date(from: s)
    }

    /// ISO 8601 variants used by XMP and PNG text chunks.
    static func parseAny(_ s: String) -> Date? {
        let iso = ISO8601DateFormatter()
        for opts: ISO8601DateFormatter.Options in [
            [.withInternetDateTime, .withFractionalSeconds],
            [.withInternetDateTime],
            [.withFullDate, .withTime, .withColonSeparatorInTime],
        ] {
            iso.formatOptions = opts
            if let d = iso.date(from: s) { return d }
        }
        return parseExif(s, offset: nil)
    }
}
