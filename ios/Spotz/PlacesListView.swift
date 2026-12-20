import SwiftUI

/// Grouped by city then neighborhood (or by chain). Filters, search, swipe to flip status, share.
struct PlacesListView: View {
    @Environment(AppModel.self) private var model
    @State private var showFilters = false
    @State private var showShare = false
    @State private var search = ""
    @State private var path: [Place] = []

    var body: some View {
        @Bindable var model = model
        NavigationStack(path: $path) {
            List {
                if !model.isConfigured { Section { SetupPrompt() } }
                if let err = model.lastError {
                    Section { Label(err, systemImage: "exclamationmark.triangle") }
                }
                if model.places.isEmpty && !model.loading && model.isConfigured {
                    ContentUnavailableView(
                        model.filters.isEmpty ? "No places yet" : "No places match",
                        systemImage: "fork.knife",
                        description: Text(model.filters.isEmpty ? "Import screenshots from the Inbox." : "Try removing a filter."))
                }
                ForEach(sections, id: \.title) { section in
                    Section {
                        ForEach(section.places) { place in
                            NavigationLink(value: place) {
                                PlaceRow(place: place, showNeighborhood: model.groupByChain)
                            }
                            .swipeActions(edge: .trailing) { statusSwipe(place) }
                            .swipeActions(edge: .leading) { statusSwipe(place) }
                            .accessibilityAction(named: place.status == .wantToTry ? "Mark Been there" : "Mark Want to try") {
                                Task { await model.setStatus(place, place.status.toggled) }
                            }
                        }
                    } header: {
                        Text(section.title).font(.headline).foregroundStyle(.primary)
                    }
                }
            }
            .navigationTitle("Places")
            .navigationDestination(for: Place.self) { PlaceDetailView(placeID: $0.id, initial: $0) }
            .searchable(text: $search, prompt: "Search by name")
            .onSubmit(of: .search) { applySearch() }
            .onChange(of: search) { if search.isEmpty { applySearch() } }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { showShare = true } label: {
                        Label("Share this list", systemImage: "square.and.arrow.up")
                    }
                    .disabled(!model.isConfigured)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showFilters = true } label: {
                        Label(model.filters.isEmpty ? "Filters" : "Filters (on)",
                              systemImage: model.filters.isEmpty ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill")
                    }
                }
            }
            .sheet(isPresented: $showFilters) { FilterSheet() }
            .sheet(isPresented: $showShare) { ShareListSheet(filters: model.filters) }
            .refreshable { await model.refresh() }
            .overlay { if model.loading && model.places.isEmpty { ProgressView() } }
            .task(id: model.places.count) { openFromLaunchArguments() }
        }
    }

    /// `-SpotzOpenPlace <id>` / `-SpotzShowShare YES`, for App Store screenshots.
    private func openFromLaunchArguments() {
        let d = UserDefaults.standard
        if path.isEmpty, let id = d.string(forKey: "SpotzOpenPlace"), let p = model.places.first(where: { $0.id == id }) {
            path = [p]
        }
        if d.bool(forKey: "SpotzShowShare"), !model.places.isEmpty, !showShare {
            showShare = true
        }
    }

    private func applySearch() {
        model.filters.q = search.isEmpty ? nil : search
        Task { await model.refresh() }
    }

    @ViewBuilder private func statusSwipe(_ place: Place) -> some View {
        let next = place.status.toggled
        Button {
            Task { await model.setStatus(place, next) }
        } label: {
            Label(next.label, systemImage: next.symbol)
        }
        .tint(next == .beenThere ? .green : .blue)
    }

    private struct ListSection { let title: String; let places: [Place] }

    private var sections: [ListSection] {
        if model.groupByChain {
            let groups = Dictionary(grouping: model.places) { $0.chain_name ?? $0.name }
            return groups.keys.sorted().map { ListSection(title: $0, places: groups[$0]!.sorted { $0.cityLabel < $1.cityLabel }) }
        }
        let groups = Dictionary(grouping: model.places) { "\($0.cityLabel) · \($0.neighborhoodLabel)" }
        return groups.keys.sorted().map { key in ListSection(title: key, places: groups[key]!.sorted { $0.name < $1.name }) }
    }
}

struct FilterSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        @Bindable var model = model
        NavigationStack {
            Form {
                Picker("Status", selection: $model.filters.status) {
                    Text("Any").tag(PlaceStatus?.none)
                    ForEach(PlaceStatus.allCases) { Label($0.label, systemImage: $0.symbol).tag(PlaceStatus?.some($0)) }
                }
                Picker("Kind", selection: $model.filters.kind) {
                    Text("Any").tag(PlaceKind?.none)
                    ForEach(PlaceKind.allCases) { Label($0.label, systemImage: $0.symbol).tag(PlaceKind?.some($0)) }
                }
                Picker("Cuisine", selection: $model.filters.cuisine) {
                    Text("Any").tag(String?.none)
                    ForEach(Cuisines.all, id: \.self) { Text($0).tag(String?.some($0)) }
                }
                Picker("City", selection: $model.filters.city) {
                    Text("Any").tag(String?.none)
                    ForEach(cityOptions, id: \.self) { Text($0).tag(String?.some($0)) }
                }
                Toggle("Group branches by chain", isOn: $model.groupByChain)
                if !model.filters.isEmpty {
                    Button("Clear filters", role: .destructive) {
                        model.filters = PlaceFilters(q: model.filters.q)
                    }
                }
            }
            .navigationTitle("Filters")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        dismiss()
                        Task { await model.refresh() }
                    }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    /// Keep the selected city visible even when the filtered list no longer contains others.
    private var cityOptions: [String] {
        Array(Set(model.cities + [model.filters.city].compactMap { $0 })).sorted()
    }
}

/// Makes a read-only link for the current filters and opens the share sheet.
struct ShareListSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let filters: PlaceFilters
    @State private var title = ""
    @State private var includeNotes = true
    @State private var includeStatus = true
    @State private var share: Share?
    @State private var error: String?
    @State private var working = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Title (optional)", text: $title)
                    Toggle("Include my notes", isOn: $includeNotes)
                    Toggle("Include Want to try / Been there", isOn: $includeStatus)
                } footer: {
                    Text("Anyone with the link sees this list as it is now, and as it changes. Screenshots are never shared. You can turn the link off in Settings.")
                }
                if let share, let url = URL(string: share.url) {
                    Section("Link ready") {
                        Text(share.title).font(.headline)
                        ShareLink(item: url, subject: Text(share.title), message: Text(share.title)) {
                            Label("Send link", systemImage: "square.and.arrow.up")
                        }
                        Button { UIPasteboard.general.url = url } label: {
                            Label("Copy link", systemImage: "doc.on.doc")
                        }
                    }
                } else {
                    Button {
                        Task { await create() }
                    } label: {
                        if working { ProgressView() } else { Text("Create link").bold() }
                    }
                    .disabled(working)
                }
                if let error { Label(error, systemImage: "exclamationmark.triangle") }
            }
            .navigationTitle("Share list")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
        }
    }

    private func create() async {
        working = true
        defer { working = false }
        do {
            share = try await model.backend.createShare(title: title, filters: filters,
                                                         includeNotes: includeNotes, includeStatus: includeStatus)
        } catch {
            self.error = error.localizedDescription
        }
    }
}
