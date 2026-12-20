import Foundation

/// Values shared between the app and the share extension through the App Group.
enum AppGroup {
    static let id = "group.com.auspicious.spotz"
    static var defaults: UserDefaults { UserDefaults(suiteName: id) ?? .standard }

    /// M0: what the share extension read for each image it received.
    struct ShareDateReading: Codable, Identifiable, Sendable {
        var id = UUID()
        let receivedAt: Date
        let date: Date
        let source: DateSource
        let detail: String
        let typeIdentifier: String
    }

    private static let readingsKey = "m0.shareReadings"

    static func appendShareReading(_ r: ShareDateReading) {
        var all = shareReadings()
        all.append(r)
        if let data = try? JSONEncoder().encode(all) {
            defaults.set(data, forKey: readingsKey)
        }
    }

    static func shareReadings() -> [ShareDateReading] {
        guard let data = defaults.data(forKey: readingsKey),
              let list = try? JSONDecoder().decode([ShareDateReading].self, from: data)
        else { return [] }
        return list
    }

    static func clearShareReadings() { defaults.removeObject(forKey: readingsKey) }
}
