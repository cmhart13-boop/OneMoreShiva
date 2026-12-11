import SwiftUI
import WebKit

struct PlayerEvidence: Decodable {
    let name, team, pos, injury, weather, defense, when: String
    let photo: String?
    let projection: Double?
}
struct LineupReport: Decodable, Identifiable {
    let title, why, slot: String
    let week, season: Int
    let players: [PlayerEvidence]
    var id: String { "\(season)-\(week)-\(slot)-\(players.map(\.name).joined())" }
}

@main struct ShivaIQ: App {
    var body: some Scene { WindowGroup { Home() } }
}
struct Home: View {
    @State private var report: LineupReport?
    var body: some View {
        LeagueApp(report: $report)
            .sheet(item: $report) { DecisionView(report: $0) }
    }
}
struct DecisionView: View {
    let report: LineupReport
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            List {
                Section("Week \(report.week) · \(report.slot)") {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(report.players, id: \.name) { player in
                                VStack(alignment: .leading, spacing: 2) {
                                    ZStack {
                                        LinearGradient(colors: [.indigo, .blue.opacity(0.5)], startPoint: .topLeading, endPoint: .bottomTrailing)
                                        if let id = player.photo, !id.isEmpty, id.allSatisfy(\.isNumber) {
                                            AsyncImage(url: URL(string: "https://a.espncdn.com/i/headshots/nfl/players/full/\(id).png")) { phase in
                                                if let image = phase.image { image.resizable().scaledToFit() }
                                                else { Image(systemName: "football.fill").foregroundStyle(.white) }
                                            }
                                        } else { Image(systemName: "football.fill").foregroundStyle(.white) }
                                    }.frame(width: 128, height: 80).clipShape(RoundedRectangle(cornerRadius: 8))
                                    Text(player.name).font(.caption.bold())
                                    Text("\(player.team) · \(player.pos)").font(.caption2).foregroundStyle(.secondary)
                                }.accessibilityElement(children: .combine)
                            }
                        }
                    }
                    Label(report.title, systemImage: "sportscourt").font(.title2.bold()).foregroundStyle(.blue)
                    Text(report.why)
                }
                ForEach(report.players, id: \.name) { player in
                    Section(player.name) {
                        LabeledContent("Team and position", value: "\(player.team) · \(player.pos)")
                        LabeledContent("Projected points", value: player.projection.map { $0.formatted(.number.precision(.fractionLength(1))) } ?? "Unavailable")
                        if !player.injury.isEmpty { LabeledContent("Status", value: player.injury) }
                        Label(player.weather, systemImage: "cloud.sun")
                        Text(player.defense)
                    }
                }
            }.navigationTitle("Start / Sit").toolbar { Button("Done") { dismiss() } }
        }.presentationDragIndicator(.visible)
    }
}
struct LeagueApp: UIViewRepresentable {
    @Binding var report: LineupReport?
    func makeCoordinator() -> Bridge { Bridge(report: $report) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.add(context.coordinator, name: "lineup")
        let view = WKWebView(frame: .zero, configuration: config)
        view.allowsBackForwardNavigationGestures = true
        // iOS 26 blurs content under the status bar; keep the Shiva header sharp.
        if #available(iOS 26.0, *) { view.scrollView.topEdgeEffect.isHidden = true }
        view.load(URLRequest(url: URL(string: "https://shiva-app-eight.vercel.app")!))
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
    static func dismantleUIView(_ view: WKWebView, coordinator: Bridge) {
        view.configuration.userContentController.removeScriptMessageHandler(forName: "lineup")
    }
    final class Bridge: NSObject, WKScriptMessageHandler {
        @Binding var report: LineupReport?
        init(report: Binding<LineupReport?>) { _report = report }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == "shiva-app-eight.vercel.app", message.frameInfo.securityOrigin.protocol == "https",
                  let raw = message.body as? String, raw.utf8.count < 32000,
                  let decoded = try? JSONDecoder().decode(LineupReport.self, from: Data(raw.utf8)), decoded.players.count == 2 else { return }
            report = decoded
        }
    }
}
