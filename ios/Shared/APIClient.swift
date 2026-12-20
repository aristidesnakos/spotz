import Foundation

/// Everything the app and the extension ask of the backend. The demo backend
/// (screenshots, previews) implements the same protocol.
protocol SpotzBackend: Sendable {
    func health() async throws -> Bool
    func upload(image: Data, mimeType: String, takenAt: Date?, source: DateSource) async throws -> [Capture]
    func captures(state: CaptureState?) async throws -> [Capture]
    func confirm(captureID: String, googlePlaceID: String) async throws -> Capture
    func reject(captureID: String, reason: String) async throws -> Capture
    func places(_ filters: PlaceFilters) async throws -> [Place]
    func place(id: String) async throws -> Place
    func updatePlace(id: String, _ patch: [String: Any?]) async throws -> Place
    func createShare(title: String?, filters: PlaceFilters, includeNotes: Bool, includeStatus: Bool) async throws -> Share
    func shares() async throws -> [Share]
    func deleteShare(id: String) async throws
    func screenshot(path: String) async throws -> Data
}

enum APIError: LocalizedError {
    case notConfigured
    case http(Int, String)
    case badResponse

    var errorDescription: String? {
        switch self {
        case .notConfigured: "Add the server address and token in Settings."
        case .http(401, _): "The server refused the token. Check it in Settings."
        case let .http(code, msg): "Server error \(code): \(msg)"
        case .badResponse: "The server sent something unexpected."
        }
    }
}

/// Server address, stored in the App Group so the share extension sees it too.
enum ServerSettings {
    private static let urlKey = "server.baseURL"
    static var defaultURL: String {
        (Bundle.main.object(forInfoDictionaryKey: "SpotzAPIBaseURL") as? String) ?? ""
    }
    static var baseURL: String {
        get { AppGroup.defaults.string(forKey: urlKey) ?? defaultURL }
        set { AppGroup.defaults.set(newValue.trimmingCharacters(in: .whitespacesAndNewlines), forKey: urlKey) }
    }
    static var isConfigured: Bool { URL(string: baseURL)?.host != nil && Keychain.token != nil }
}

struct LiveBackend: SpotzBackend {
    var session: URLSession = .shared

    private func request(_ path: String, method: String = "GET", query: [URLQueryItem] = [], json: Any? = nil) throws -> URLRequest {
        guard var comps = URLComponents(string: ServerSettings.baseURL), comps.host != nil,
              let token = Keychain.token else { throw APIError.notConfigured }
        comps.path = (comps.path.hasSuffix("/") ? String(comps.path.dropLast()) : comps.path) + path
        if !query.isEmpty { comps.queryItems = query }
        guard let url = comps.url else { throw APIError.notConfigured }
        var r = URLRequest(url: url)
        r.httpMethod = method
        r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        r.timeoutInterval = 90
        if let json {
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try JSONSerialization.data(withJSONObject: json)
        }
        return r
    }

    private func send(_ r: URLRequest) async throws -> Data {
        let (data, resp) = try await session.data(for: r)
        guard let http = resp as? HTTPURLResponse else { throw APIError.badResponse }
        guard (200..<300).contains(http.statusCode) else {
            let msg = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
            throw APIError.http(http.statusCode, msg ?? HTTPURLResponse.localizedString(forStatusCode: http.statusCode))
        }
        return data
    }

    private func decode<T: Decodable>(_ type: T.Type, key: String, from data: Data) throws -> T {
        let d = JSONDecoder.spotz
        d.userInfo[.boxKey] = key
        return try d.decode(Box<T>.self, from: data).value
    }

    func health() async throws -> Bool {
        _ = try await send(request("/places", query: [.init(name: "q", value: "__ping__")]))
        return true
    }

    func upload(image: Data, mimeType: String, takenAt: Date?, source: DateSource) async throws -> [Capture] {
        var r = try request("/captures", method: "POST")
        let boundary = "spotz-\(UUID().uuidString)"
        r.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        var body = Data()
        func field(_ name: String, _ value: String) {
            body.append("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n".data(using: .utf8)!)
        }
        if let takenAt { field("screenshot_taken_at", ISO8601.string(takenAt)) }
        field("date_source", source.rawValue)
        let ext = mimeType == "image/png" ? "png" : "jpg"
        body.append("--\(boundary)\r\nContent-Disposition: form-data; name=\"image\"; filename=\"screenshot.\(ext)\"\r\nContent-Type: \(mimeType)\r\n\r\n".data(using: .utf8)!)
        body.append(image)
        body.append("\r\n--\(boundary)--\r\n".data(using: .utf8)!)
        r.httpBody = body
        return try decode([Capture].self, key: "captures", from: await send(r))
    }

    func captures(state: CaptureState?) async throws -> [Capture] {
        let q = state.map { [URLQueryItem(name: "state", value: $0.rawValue)] } ?? []
        return try decode([Capture].self, key: "captures", from: await send(request("/captures", query: q)))
    }

    func confirm(captureID: String, googlePlaceID: String) async throws -> Capture {
        try decode(Capture.self, key: "capture", from: await send(request(
            "/captures/\(captureID)/confirm", method: "POST", json: ["google_place_id": googlePlaceID])))
    }

    func reject(captureID: String, reason: String) async throws -> Capture {
        try decode(Capture.self, key: "capture", from: await send(request(
            "/captures/\(captureID)/reject", method: "POST", json: ["reason": reason])))
    }

    func places(_ filters: PlaceFilters) async throws -> [Place] {
        try decode([Place].self, key: "places", from: await send(request("/places", query: filters.queryItems)))
    }

    func place(id: String) async throws -> Place {
        try decode(Place.self, key: "place", from: await send(request("/places/\(id)")))
    }

    func updatePlace(id: String, _ patch: [String: Any?]) async throws -> Place {
        let body = patch.mapValues { $0 ?? NSNull() }
        return try decode(Place.self, key: "place", from: await send(request("/places/\(id)", method: "PATCH", json: body)))
    }

    func createShare(title: String?, filters: PlaceFilters, includeNotes: Bool, includeStatus: Bool) async throws -> Share {
        var body: [String: Any] = ["filters": filters.shareJSON, "include_notes": includeNotes, "include_status": includeStatus]
        if let title, !title.isEmpty { body["title"] = title }
        return try decode(Share.self, key: "share", from: await send(request("/shares", method: "POST", json: body)))
    }

    func shares() async throws -> [Share] {
        try decode([Share].self, key: "shares", from: await send(request("/shares")))
    }

    func deleteShare(id: String) async throws {
        _ = try await send(request("/shares/\(id)", method: "DELETE"))
    }

    /// `path` is what the API returns, e.g. "/screenshots/screenshots/<id>.jpg".
    func screenshot(path: String) async throws -> Data {
        try await send(request(path))
    }
}

/// Decodes `{ "<key>": T }`, the key coming from `decoder.userInfo[.boxKey]`.
private struct Box<T: Decodable>: Decodable {
    let value: T
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        value = try c.decode(T.self, forKey: AnyKey(decoder.userInfo[.boxKey] as! String))
    }
}

private struct AnyKey: CodingKey {
    var stringValue: String
    var intValue: Int? { nil }
    init(_ s: String) { stringValue = s }
    init?(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { nil }
}

private extension CodingUserInfoKey {
    static let boxKey = CodingUserInfoKey(rawValue: "spotz.boxKey")!
}
