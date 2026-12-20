import SwiftUI

/// Screenshots, dates, status, notes, labels, Google Maps, other branches.
struct PlaceDetailView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.openURL) private var openURL
    let placeID: String
    @State var initial: Place
    @State private var place: Place?
    @State private var notes = ""
    @State private var notesDirty = false
    @State private var error: String?

    private var p: Place { place ?? initial }

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(p.name).font(.title2.bold())
                    Text("\(p.neighborhoodLabel), \(p.cityLabel)\(p.country.map { ", \($0)" } ?? "")")
                    HStack(spacing: 12) {
                        KindLabel(kind: p.kind)
                        Text(p.cuisineLabel).font(.subheadline)
                    }
                    Text("First saved from a screenshot on \(p.first_seen_at.spotzShort)").font(.footnote)
                }
                .accessibilityElement(children: .combine)

                Button {
                    Task { await flip() }
                } label: {
                    HStack {
                        StatusLabel(status: p.status)
                        Spacer()
                        Text(p.status == .wantToTry ? "Mark Been there" : "Mark Want to try").font(.subheadline)
                    }
                }
                .accessibilityLabel("Status: \(p.status.label)")
                .accessibilityHint(p.status == .wantToTry ? "Marks as Been there" : "Marks as Want to try")
                if let v = p.visited_at {
                    Text("Visited \(v.spotzShort)").font(.subheadline)
                }

                if let url = p.mapsURL {
                    Button { openURL(url) } label: {
                        Label("Open in Google Maps", systemImage: "map")
                    }
                }
            }

            Section("Notes") {
                TextField("Add a note", text: $notes, axis: .vertical)
                    .lineLimit(3...8)
                    .onChange(of: notes) { notesDirty = notes != (p.notes ?? "") }
                if notesDirty {
                    Button("Save note") { Task { await save(["notes": notes.isEmpty ? nil : notes]) } }
                }
            }

            Section("Labels") {
                Picker("Cuisine", selection: Binding(
                    get: { p.cuisine },
                    set: { v in Task { await save(["cuisine": v]) } })) {
                    ForEach(Cuisines.all, id: \.self) { Text($0).tag($0) }
                }
                Picker("Second tag", selection: Binding(
                    get: { p.cuisine_secondary },
                    set: { v in Task { await save(["cuisine_secondary": v]) } })) {
                    Text("None").tag(String?.none)
                    ForEach(Cuisines.all, id: \.self) { Text($0).tag(String?.some($0)) }
                }
            }

            if let caps = place?.captures, !caps.isEmpty {
                Section("Screenshots (\(caps.count))") {
                    ForEach(caps) { c in
                        VStack(alignment: .leading, spacing: 6) {
                            Text("Taken \(c.screenshot_taken_at.formatted(date: .abbreviated, time: .shortened))")
                                .font(.subheadline.weight(.semibold))
                            Text("Date \(c.date_source.explanation)\(c.source_app.map { " · \(appName($0))" } ?? "")")
                                .font(.footnote)
                            if !c.screenshot_url.isEmpty {
                                ScreenshotImage(path: c.screenshot_url, backend: model.backend)
                                    .frame(maxHeight: 420)
                                    .clipShape(RoundedRectangle(cornerRadius: 10))
                                    .accessibilityLabel("Screenshot of \(p.name)")
                            }
                        }
                    }
                }
            }

            if let branches = place?.branches, !branches.isEmpty {
                Section("Other branches of \(p.chain_name ?? p.name)") {
                    ForEach(branches) { b in
                        NavigationLink(value: b) { PlaceRow(place: b, showNeighborhood: true) }
                    }
                }
            }

            if let error { Section { Label(error, systemImage: "exclamationmark.triangle") } }
        }
        .navigationTitle(p.name)
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: Place.self) { PlaceDetailView(placeID: $0.id, initial: $0) }
        .task { await load() }
        .refreshable { await load() }
    }

    private func appName(_ raw: String) -> String {
        ["google_maps": "Google Maps", "tiktok": "TikTok", "instagram": "Instagram"][raw] ?? "Other app"
    }

    private func load() async {
        do {
            let loaded = try await model.backend.place(id: placeID)
            place = loaded
            notes = loaded.notes ?? ""
            notesDirty = false
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func flip() async {
        await save(["status": p.status.toggled.rawValue])
    }

    private func save(_ patch: [String: Any?]) async {
        guard let updated = await model.update(p, patch) else { error = model.lastError; return }
        var merged = updated
        merged.captures = place?.captures
        merged.branches = place?.branches
        place = merged
        notes = merged.notes ?? ""
        notesDirty = false
    }
}
