import Observation
import Photos
import SwiftUI

/// One imported screenshot's outcome, shown as review cards in the Inbox.
struct ImportResult: Identifiable {
    let id = UUID()
    var captures: [Capture]
    var error: String?
}

@MainActor
@Observable
final class AppModel {
    let backend: SpotzBackend
    let isDemo: Bool

    var places: [Place] = []
    var filters = PlaceFilters()
    var groupByChain = false
    var pending: [Capture] = []
    var results: [ImportResult] = []
    var importing: (done: Int, total: Int)?
    var lastError: String?
    var loading = false

    init() {
        isDemo = UserDefaults.standard.bool(forKey: "SpotzDemo")
        backend = isDemo ? DemoBackend() : LiveBackend()
        // `-SpotzCity Athens` starts with a city filter (App Store screenshots).
        if let city = UserDefaults.standard.string(forKey: "SpotzCity") { filters.city = city }
    }

    var isConfigured: Bool { isDemo || ServerSettings.isConfigured }

    // MARK: Loading

    func refresh() async {
        guard isConfigured else { return }
        loading = true
        defer { loading = false }
        do {
            async let p = backend.places(filters)
            async let q = backend.captures(state: .pending)
            places = try await p
            pending = try await q
            lastError = nil
        } catch {
            lastError = error.localizedDescription
        }
    }

    /// Every city in the current list, for the city filter.
    var cities: [String] { Array(Set(places.compactMap(\.city))).sorted() }

    // MARK: Import

    /// Screenshots taken after the last import (the Inbox tray).
    static var lastImportAt: Date? {
        get { AppGroup.defaults.object(forKey: "inbox.lastImportAt") as? Date }
        set { AppGroup.defaults.set(newValue, forKey: "inbox.lastImportAt") }
    }

    func importAssets(_ assets: [PHAsset]) async {
        guard !assets.isEmpty else { return }
        importing = (0, assets.count)
        // Oldest first, so the list fills in the order the screenshots were taken.
        let ordered = assets.sorted { ($0.creationDate ?? .distantPast) < ($1.creationDate ?? .distantPast) }
        for asset in ordered {
            let dated = DateReader.date(for: asset)
            var result = ImportResult(captures: [])
            if let original = await ScreenshotLibrary.imageData(for: asset),
               let jpeg = ImagePrep.uploadJPEG(from: original) {
                do {
                    result.captures = try await backend.upload(image: jpeg, mimeType: "image/jpeg",
                                                               takenAt: dated.date, source: dated.source)
                } catch {
                    result.error = error.localizedDescription
                }
            } else {
                result.error = "Couldn't read this screenshot from Photos."
            }
            results.insert(result, at: 0)
            if result.error == nil, let d = asset.creationDate, d > (Self.lastImportAt ?? .distantPast) {
                Self.lastImportAt = d
            }
            importing = ((importing?.done ?? 0) + 1, assets.count)
        }
        importing = nil
        await refresh()
    }

    // MARK: Review actions

    func confirm(_ capture: Capture, as candidate: Candidate) async {
        await replace(capture) { try await self.backend.confirm(captureID: capture.id, googlePlaceID: candidate.google_place_id) }
    }

    func reject(_ capture: Capture, reason: String) async {
        await replace(capture) { try await self.backend.reject(captureID: capture.id, reason: reason) }
    }

    private func replace(_ capture: Capture, with call: () async throws -> Capture) async {
        do {
            let updated = try await call()
            for i in results.indices {
                if let j = results[i].captures.firstIndex(where: { $0.id == capture.id }) {
                    results[i].captures[j] = updated
                }
            }
            pending.removeAll { $0.id == capture.id }
            await refresh()
        } catch {
            lastError = error.localizedDescription
        }
    }

    // MARK: Place edits

    @discardableResult
    func setStatus(_ place: Place, _ status: PlaceStatus) async -> Place? {
        await update(place, ["status": status.rawValue])
    }

    @discardableResult
    func update(_ place: Place, _ patch: [String: Any?]) async -> Place? {
        do {
            let updated = try await backend.updatePlace(id: place.id, patch)
            if let i = places.firstIndex(where: { $0.id == place.id }) {
                places[i] = Place(merging: updated, into: places[i])
            }
            return updated
        } catch {
            lastError = error.localizedDescription
            return nil
        }
    }
}

extension Place {
    /// PATCH returns the bare row; keep list-only fields from the old copy.
    init(merging new: Place, into old: Place) {
        self = new
        screenshot_count = new.screenshot_count ?? old.screenshot_count
        latest_screenshot_url = new.latest_screenshot_url ?? old.latest_screenshot_url
    }
}
