import MapKit
import SwiftUI

/// Every place as a pin. Pin shape shows status: a star for Want to try,
/// a check mark for Been there (plus different fill), so color is never the only cue.
struct MapScreen: View {
    @Environment(AppModel.self) private var model
    @State private var position: MapCameraPosition = .automatic
    @State private var selected: Place?

    private var mapped: [Place] { model.places.filter { $0.lat != nil && $0.lng != nil } }

    var body: some View {
        NavigationStack {
            Map(position: $position) {
                ForEach(mapped) { place in
                    Annotation(place.name, coordinate: CLLocationCoordinate2D(latitude: place.lat!, longitude: place.lng!)) {
                        Button { selected = place } label: { Pin(status: place.status) }
                            .accessibilityLabel("\(place.name), \(place.status.label), \(place.kind.label)")
                            .accessibilityHint("Shows details")
                    }
                }
            }
            .mapStyle(.standard(pointsOfInterest: .excludingAll))
            .navigationTitle("Map")
            .navigationBarTitleDisplayMode(.inline)
            .safeAreaInset(edge: .bottom) { legend }
            .sheet(item: $selected) { place in
                NavigationStack { PlaceDetailView(placeID: place.id, initial: place) }
                    .presentationDetents([.medium, .large])
            }
        }
    }

    private var legend: some View {
        HStack(spacing: 20) {
            HStack(spacing: 6) { Pin(status: .wantToTry).scaleEffect(0.7); Text("Want to try") }
            HStack(spacing: 6) { Pin(status: .beenThere).scaleEffect(0.7); Text("Been there") }
        }
        .font(.footnote.weight(.semibold))
        .padding(.horizontal, 14).padding(.vertical, 8)
        .background(.regularMaterial, in: Capsule())
        .padding(.bottom, 8)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Legend: star pins are Want to try, check mark pins are Been there")
    }
}

struct Pin: View {
    let status: PlaceStatus
    var body: some View {
        ZStack {
            if status == .wantToTry {
                // Outlined: white fill, coloured ring, star.
                Circle().fill(.white).frame(width: 34, height: 34)
                Circle().stroke(Color.accentColor, lineWidth: 3).frame(width: 34, height: 34)
                Image(systemName: "star.fill").font(.system(size: 15, weight: .bold)).foregroundStyle(Color.accentColor)
            } else {
                // Solid: dark fill, check mark.
                RoundedRectangle(cornerRadius: 9).fill(Color(red: 0.11, green: 0.20, blue: 0.16)).frame(width: 32, height: 32)
                Image(systemName: "checkmark").font(.system(size: 15, weight: .heavy)).foregroundStyle(.white)
            }
        }
        .shadow(color: .black.opacity(0.25), radius: 2, y: 1)
    }
}
