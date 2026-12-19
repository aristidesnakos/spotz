import Foundation

// Mirrors the backend's JSON (snake_case keys, ISO 8601 dates).

enum PlaceStatus: String, Codable, CaseIterable, Identifiable, Sendable {
    case wantToTry = "want_to_try"
    case beenThere = "been_there"
    var id: String { rawValue }
    var label: String { self == .wantToTry ? "Want to try" : "Been there" }
    /// Shape, not color, carries the meaning: star outline vs check mark.
    var symbol: String { self == .wantToTry ? "star" : "checkmark.circle.fill" }
    var toggled: PlaceStatus { self == .wantToTry ? .beenThere : .wantToTry }
}

enum PlaceKind: String, Codable, CaseIterable, Identifiable, Sendable {
    case restaurant, cafe, bar, bakery
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
    var symbol: String {
        switch self {
        case .restaurant: "fork.knife"
        case .cafe: "cup.and.saucer"
        case .bar: "wineglass"
        case .bakery: "birthday.cake"
        }
    }
}

/// Must match src/lib/cuisines.ts.
enum Cuisines {
    static let all = [
        "Greek", "Taverna/Grill", "Seafood", "Italian", "Pizza", "French", "Spanish", "Middle Eastern",
        "Turkish", "Lebanese", "Indian", "Thai", "Vietnamese", "Chinese", "Japanese", "Sushi", "Ramen",
        "Korean", "Mexican", "Latin American", "American", "Burgers", "BBQ", "Steakhouse",
        "Vegan/Vegetarian", "Bakery", "Cafe", "Brunch", "Dessert/Ice cream", "Bar/Cocktails", "Wine bar", "Other",
    ]
}

struct Labels: Codable, Hashable, Sendable {
    var neighborhood: String?
    var neighborhood_missing: Bool
    var city: String?
    var country: String?
    var cuisine: String
    var cuisine_secondary: String?
    var kind: PlaceKind
}

struct Candidate: Codable, Hashable, Identifiable, Sendable {
    var google_place_id: String
    var name: String
    var address: String?
    var lat: Double?
    var lng: Double?
    var chain_name: String?
    var confidence: Double
    var labels: Labels
    var id: String { google_place_id }
}

struct Place: Codable, Hashable, Identifiable, Sendable {
    var id: String
    var google_place_id: String
    var name: String
    var chain_name: String?
    var neighborhood: String?
    var neighborhood_missing: Bool?
    var city: String?
    var country: String?
    var lat: Double?
    var lng: Double?
    var address: String?
    var cuisine: String
    var cuisine_secondary: String?
    var kind: PlaceKind
    var status: PlaceStatus
    var visited_at: Date?
    var first_seen_at: Date
    var notes: String?
    var google_maps_url: String?
    var screenshot_count: Int?
    var latest_screenshot_url: String?
    // Detail only
    var captures: [Capture]?
    var branches: [Place]?

    var cityLabel: String { city ?? "Unknown city" }
    var neighborhoodLabel: String { neighborhood ?? "Neighborhood unknown" }
    var cuisineLabel: String {
        [cuisine, cuisine_secondary].compactMap { $0 }.joined(separator: ", ")
    }
    var mapsURL: URL? {
        google_maps_url.flatMap(URL.init(string:)) ?? URL(
            string: "https://www.google.com/maps/search/?api=1&query=\(name.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "")&query_place_id=\(google_place_id)")
    }
}

enum CaptureState: String, Codable, Sendable { case pending, saved, rejected }

struct Capture: Codable, Hashable, Identifiable, Sendable {
    var id: String
    var upload_id: String
    var place_index: Int
    var place_id: String?
    var screenshot_url: String
    var screenshot_taken_at: Date
    var date_source: DateSource
    var source_app: String?
    var candidates: [Candidate]
    var match_confidence: Double?
    var decision: String?
    var state: CaptureState
    var reject_reason: String?
    var extracted_name: String?
    var place: Place?

    var isNotFood: Bool { reject_reason == "not_food" }
    var noPlaceFound: Bool { reject_reason == "no_place_found" || reject_reason == "extraction_failed" }
}

struct Share: Codable, Hashable, Identifiable, Sendable {
    var id: String
    var token: String
    var title: String
    var url: String
    var include_notes: Bool
    var include_status: Bool
    var created_at: Date
}

/// Filters for GET /places and for share links.
struct PlaceFilters: Codable, Hashable, Sendable {
    var status: PlaceStatus?
    var cuisine: String?
    var kind: PlaceKind?
    var city: String?
    var q: String?

    var isEmpty: Bool { status == nil && cuisine == nil && kind == nil && city == nil && (q ?? "").isEmpty }

    var queryItems: [URLQueryItem] {
        var items: [URLQueryItem] = []
        if let status { items.append(.init(name: "status", value: status.rawValue)) }
        if let cuisine { items.append(.init(name: "cuisine", value: cuisine)) }
        if let kind { items.append(.init(name: "kind", value: kind.rawValue)) }
        if let city { items.append(.init(name: "city", value: city)) }
        if let q, !q.isEmpty { items.append(.init(name: "q", value: q)) }
        return items
    }

    /// The JSON object POST /shares expects (string values only).
    var shareJSON: [String: String] {
        Dictionary(uniqueKeysWithValues: queryItems.compactMap { i in i.value.map { (i.name, $0) } })
    }
}

extension JSONDecoder {
    /// A fresh decoder each time, so callers can set userInfo safely.
    static var spotz: JSONDecoder {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .custom { decoder in
            let s = try decoder.singleValueContainer().decode(String.self)
            if let date = ISO8601.parse(s) { return date }
            throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "bad date \(s)"))
        }
        return d
    }
}

enum ISO8601 {
    static func parse(_ s: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: s) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: s)
    }
    static func string(_ d: Date) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: d)
    }
}
