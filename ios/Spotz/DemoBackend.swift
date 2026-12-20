import Foundation

/// In-memory backend with sample places. Used when the app is launched with
/// `-SpotzDemo YES` (App Store screenshots in CI) and by SwiftUI previews.
actor DemoBackend: SpotzBackend {
    private var placesByID: [String: Place]
    private var pending: [Capture]
    private var shareList: [Share] = []
    private let uploadTemplate: Capture

    init() {
        let now = Date()
        func day(_ n: Double) -> Date { now.addingTimeInterval(-n * 86_400) }
        func p(_ id: String, _ name: String, _ hood: String?, _ city: String, _ cuisine: String, _ second: String? = nil,
               _ kind: PlaceKind, _ status: PlaceStatus, _ lat: Double, _ lng: Double, seen: Double,
               chain: String? = nil, notes: String? = nil, visited: Double? = nil) -> Place {
            Place(id: id, google_place_id: "g-\(id)", name: name, chain_name: chain, neighborhood: hood,
                  neighborhood_missing: hood == nil, city: city, country: city == "Boston" ? "United States" : "Greece",
                  lat: lat, lng: lng, address: nil, cuisine: cuisine, cuisine_secondary: second, kind: kind,
                  status: status, visited_at: visited.map(day), first_seen_at: day(seen), notes: notes,
                  google_maps_url: nil, screenshot_count: 1, latest_screenshot_url: nil)
        }
        let list = [
            p("1", "Kuro", "Koukaki", "Athens", "Ramen", nil, .restaurant, .wantToTry, 37.9640, 23.7240, seen: 3, notes: "Evenings only. Get the tantanmen."),
            p("2", "Linou Soumpasis & Sia", "Psyrri", "Athens", "Greek", "Taverna/Grill", .restaurant, .beenThere, 37.9781, 23.7232, seen: 40, visited: 12),
            p("3", "Little Tree Books & Coffee", "Koukaki", "Athens", "Cafe", nil, .cafe, .wantToTry, 37.9665, 23.7265, seen: 8),
            p("4", "Heteroclito", "Syntagma", "Athens", "Wine bar", nil, .bar, .beenThere, 37.9762, 23.7339, seen: 60, visited: 30),
            p("5", "Ariston", "Syntagma", "Athens", "Bakery", nil, .bakery, .wantToTry, 37.9773, 23.7319, seen: 1),
            p("6", "Fabrika tou Efrosinou", "Pangrati", "Athens", "Greek", nil, .restaurant, .wantToTry, 37.9689, 23.7450, seen: 15),
            p("7", "Neptune Oyster", "North End", "Boston", "Seafood", nil, .restaurant, .wantToTry, 42.3632, -71.0560, seen: 90),
            p("8", "Tatte Bakery & Cafe", "Back Bay", "Boston", "Bakery", "Brunch", .bakery, .beenThere, 42.3503, -71.0769, seen: 120, chain: "Tatte Bakery & Cafe", visited: 100),
            p("9", "Tatte Bakery & Cafe", "Beacon Hill", "Boston", "Bakery", "Brunch", .bakery, .wantToTry, 42.3588, -71.0707, seen: 110, chain: "Tatte Bakery & Cafe"),
            p("10", "Pammy's", "Cambridge", "Boston", "Italian", nil, .restaurant, .wantToTry, 42.3685, -71.1102, seen: 75),
        ]
        placesByID = Dictionary(uniqueKeysWithValues: list.map { ($0.id, $0) })

        func cand(_ id: String, _ name: String, _ hood: String, _ conf: Double) -> Candidate {
            Candidate(google_place_id: id, name: name, address: "\(hood), Athens", lat: nil, lng: nil, chain_name: nil,
                      confidence: conf, labels: Labels(neighborhood: hood, neighborhood_missing: false, city: "Athens",
                                                      country: "Greece", cuisine: "Greek", cuisine_secondary: "Taverna/Grill", kind: .restaurant))
        }
        pending = [
            Capture(id: "c1", upload_id: "u1", place_index: 0, place_id: nil, screenshot_url: "", screenshot_taken_at: day(0.2),
                    date_source: .photos, source_app: "tiktok",
                    candidates: [cand("g-n1", "Taverna Nikos", "Plaka", 0.7), cand("g-n2", "Taverna Nikos", "Pangrati", 0.7), cand("g-n3", "Nikos Grill House", "Kypseli", 0.52)],
                    match_confidence: 0.7, decision: "needs_review", state: .pending, reject_reason: nil, extracted_name: "Taverna Nikos", place: nil),
        ]
        uploadTemplate = pending[0]
    }

    func health() async throws -> Bool { true }

    func upload(image: Data, mimeType: String, takenAt: Date?, source: DateSource) async throws -> [Capture] {
        try await Task.sleep(for: .milliseconds(600))
        var saved = uploadTemplate
        saved.id = UUID().uuidString
        saved.state = .saved
        saved.place = placesByID["5"]
        saved.screenshot_taken_at = takenAt ?? Date()
        saved.date_source = source
        return [saved]
    }

    func captures(state: CaptureState?) async throws -> [Capture] {
        pending.filter { state == nil || $0.state == state }
    }

    func confirm(captureID: String, googlePlaceID: String) async throws -> Capture {
        guard let i = pending.firstIndex(where: { $0.id == captureID }),
              let c = pending[i].candidates.first(where: { $0.google_place_id == googlePlaceID }) else { throw APIError.badResponse }
        let place = Place(id: UUID().uuidString, google_place_id: c.google_place_id, name: c.name, chain_name: nil,
                          neighborhood: c.labels.neighborhood, neighborhood_missing: false, city: c.labels.city, country: c.labels.country,
                          lat: 37.97, lng: 23.73, address: c.address, cuisine: c.labels.cuisine, cuisine_secondary: c.labels.cuisine_secondary,
                          kind: c.labels.kind, status: .wantToTry, visited_at: nil, first_seen_at: pending[i].screenshot_taken_at,
                          notes: nil, google_maps_url: nil, screenshot_count: 1, latest_screenshot_url: nil)
        placesByID[place.id] = place
        var cap = pending.remove(at: i)
        cap.state = .saved
        cap.place = place
        return cap
    }

    func reject(captureID: String, reason: String) async throws -> Capture {
        guard let i = pending.firstIndex(where: { $0.id == captureID }) else {
            throw APIError.http(404, "not found")
        }
        var cap = pending.remove(at: i)
        cap.state = .rejected
        cap.reject_reason = reason
        return cap
    }

    func places(_ f: PlaceFilters) async throws -> [Place] {
        placesByID.values.filter { p in
            (f.status == nil || p.status == f.status) &&
            (f.kind == nil || p.kind == f.kind) &&
            (f.city == nil || p.city == f.city) &&
            (f.cuisine == nil || p.cuisine == f.cuisine || p.cuisine_secondary == f.cuisine) &&
            ((f.q ?? "").isEmpty || p.name.localizedCaseInsensitiveContains(f.q!))
        }
        .sorted { ($0.cityLabel, $0.neighborhoodLabel, $0.name) < ($1.cityLabel, $1.neighborhoodLabel, $1.name) }
    }

    func place(id: String) async throws -> Place {
        guard var p = placesByID[id] else { throw APIError.http(404, "not found") }
        p.captures = [
            Capture(id: "s-\(id)", upload_id: "u", place_index: 0, place_id: id, screenshot_url: "", screenshot_taken_at: p.first_seen_at,
                    date_source: .photos, source_app: "google_maps", candidates: [], match_confidence: 0.93, decision: "auto_save",
                    state: .saved, reject_reason: nil, extracted_name: p.name, place: nil),
        ]
        p.branches = p.chain_name.map { chain in placesByID.values.filter { $0.chain_name == chain && $0.id != id } } ?? []
        return p
    }

    func updatePlace(id: String, _ patch: [String: Any?]) async throws -> Place {
        guard var p = placesByID[id] else { throw APIError.http(404, "not found") }
        if let s = patch["status"] as? String, let st = PlaceStatus(rawValue: s) {
            p.status = st
            p.visited_at = st == .beenThere ? Date() : nil
        }
        if patch.keys.contains("notes") { p.notes = patch["notes"] as? String }
        if let c = patch["cuisine"] as? String { p.cuisine = c }
        if patch.keys.contains("cuisine_secondary") { p.cuisine_secondary = patch["cuisine_secondary"] as? String }
        placesByID[id] = p
        return p
    }

    func createShare(title: String?, filters: PlaceFilters, includeNotes: Bool, includeStatus: Bool) async throws -> Share {
        let s = Share(id: UUID().uuidString, token: "demo", title: title ?? "Spotz: \(filters.city ?? "all places")",
                      url: "https://spotz.vercel.app/s/demo", include_notes: includeNotes, include_status: includeStatus, created_at: Date())
        shareList.insert(s, at: 0)
        return s
    }

    func shares() async throws -> [Share] { shareList }
    func deleteShare(id: String) async throws { shareList.removeAll { $0.id == id } }
    func screenshot(path: String) async throws -> Data { throw APIError.http(404, "demo") }
}
