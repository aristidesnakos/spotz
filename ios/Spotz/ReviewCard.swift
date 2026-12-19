import SwiftUI

/// Saved → shows the listing with Undo. Unsure → up to 3 candidates + Not a place.
/// Not food → says so. Every fix is one tap.
struct ReviewCard: View {
    @Environment(AppModel.self) private var model
    let capture: Capture
    @State private var busy = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            switch capture.state {
            case .saved: saved
            case .pending: unsure
            case .rejected: rejected
            }
        }
        .padding(.vertical, 6)
        .disabled(busy)
        .overlay { if busy { ProgressView() } }
    }

    private var dateLine: some View {
        Text("Screenshot \(capture.screenshot_taken_at.spotzShort), \(capture.date_source.explanation)")
            .font(.footnote)
            .foregroundStyle(.primary)
    }

    @ViewBuilder private var saved: some View {
        Label("Saved", systemImage: "checkmark.seal.fill").font(.subheadline.bold())
        if let p = capture.place {
            Text(p.name).font(.title3.bold())
            Text("\(p.neighborhoodLabel), \(p.cityLabel)")
            HStack(spacing: 12) {
                KindLabel(kind: p.kind)
                Text(p.cuisineLabel).font(.subheadline)
            }
            StatusLabel(status: p.status)
        }
        dateLine
        Button(role: .destructive) {
            act { await model.reject(capture, reason: "undo") }
        } label: {
            Label("Undo", systemImage: "arrow.uturn.backward")
        }
        .buttonStyle(.bordered)
        .accessibilityLabel("Undo saving \(capture.place?.name ?? "this place")")
    }

    @ViewBuilder private var unsure: some View {
        Label("Which place is it?", systemImage: "questionmark.circle").font(.subheadline.bold())
        if let name = capture.extracted_name {
            Text("The screenshot says “\(name)”.")
        }
        dateLine
        ForEach(capture.candidates.prefix(3)) { c in
            Button {
                act { await model.confirm(capture, as: c) }
            } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.name).font(.headline)
                    Text([c.labels.neighborhood, c.labels.city].compactMap { $0 }.joined(separator: ", "))
                        .font(.subheadline)
                    if let address = c.address { Text(address).font(.footnote) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .foregroundStyle(.primary)
            }
            .buttonStyle(.bordered)
            .accessibilityLabel("Save as \(c.name), \(c.labels.neighborhood ?? c.labels.city ?? "")")
        }
        Button("Not a place", role: .destructive) {
            act { await model.reject(capture, reason: "not_a_place") }
        }
        .buttonStyle(.bordered)
    }

    @ViewBuilder private var rejected: some View {
        if capture.isNotFood {
            Label("Not a food place", systemImage: "fork.knife.circle")
                .font(.subheadline.bold())
            Text("\(capture.extracted_name ?? "This") isn't a restaurant, cafe, bar or bakery, so it wasn't saved.")
        } else if capture.noPlaceFound {
            Label("No place found", systemImage: "magnifyingglass")
                .font(.subheadline.bold())
            Text("Spotz couldn't find a place name in this screenshot.")
        } else {
            Label(capture.reject_reason == "undo" ? "Undone" : "Removed", systemImage: "xmark.circle")
                .font(.subheadline.bold())
        }
        dateLine
    }

    private func act(_ work: @escaping () async -> Void) {
        busy = true
        Task {
            await work()
            busy = false
        }
    }
}
