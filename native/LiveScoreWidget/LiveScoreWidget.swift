import WidgetKit
import SwiftUI
import ActivityKit

private let blue = Color(red: 0.11, green: 0.36, blue: 0.85)
private let orange = Color(red: 0.88, green: 0.41, blue: 0.17)
private let ball = Color(red: 0.85, green: 0.95, blue: 0.24)
private let navy = Color(red: 0.04, green: 0.07, blue: 0.13)

@main
struct LiveScoreBundle: WidgetBundle {
    var body: some Widget { LiveScoreActivity() }
}

struct LiveScoreActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LiveScoreAttributes.self) { context in
            LockScreenView(context: context)
                .activityBackgroundTint(navy)
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    TeamScore(name: context.attributes.teamA, score: context.state.scoreA, color: blue,
                              serving: context.state.serving == 0 && !context.state.over, alignment: .leading)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    TeamScore(name: context.attributes.teamB, score: context.state.scoreB, color: orange,
                              serving: context.state.serving == 1 && !context.state.over, alignment: .trailing)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.attributes.title).font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    CallLine(state: context.state, attributes: context.attributes)
                }
            } compactLeading: {
                Text("\(context.state.scoreA)").font(.body.weight(.heavy)).monospacedDigit().foregroundStyle(blue)
            } compactTrailing: {
                Text("\(context.state.scoreB)").font(.body.weight(.heavy)).monospacedDigit().foregroundStyle(orange)
            } minimal: {
                Text(context.state.over ? "✓" : "\(context.state.scoreA)·\(context.state.scoreB)")
                    .font(.caption2.weight(.heavy)).monospacedDigit().foregroundStyle(ball)
            }
            .keylineTint(ball)
        }
    }
}

struct TeamScore: View {
    let name: String; let score: Int; let color: Color; let serving: Bool; let alignment: HorizontalAlignment
    var body: some View {
        VStack(alignment: alignment, spacing: 2) {
            HStack(spacing: 4) {
                if serving && alignment == .trailing { Circle().fill(ball).frame(width: 7, height: 7) }
                Text(name).font(.caption.weight(.bold)).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(.white.opacity(0.85))
                if serving && alignment == .leading { Circle().fill(ball).frame(width: 7, height: 7) }
            }
            Text("\(score)").font(.system(size: 40, weight: .heavy, design: .rounded)).monospacedDigit().foregroundStyle(color)
        }
    }
}

struct CallLine: View {
    let state: LiveScoreAttributes.ContentState
    let attributes: LiveScoreAttributes
    var body: some View {
        HStack {
            if state.over {
                Text("\(state.winner == 0 ? attributes.teamA : attributes.teamB) win").font(.headline.weight(.bold)).foregroundStyle(ball)
            } else {
                Text(state.call).font(.system(.title3, design: .rounded).weight(.heavy)).monospacedDigit().foregroundStyle(ball)
                Spacer()
                Text(state.serverLabel.isEmpty ? "Game to \(attributes.target)" : "\(state.serverLabel) · to \(attributes.target)").font(.caption.weight(.semibold)).foregroundStyle(.white.opacity(0.7))
            }
        }
    }
}

struct LockScreenView: View {
    let context: ActivityViewContext<LiveScoreAttributes>
    var body: some View {
        VStack(spacing: 8) {
            HStack {
                Text(context.attributes.title.uppercased()).font(.caption2.weight(.bold)).foregroundStyle(.white.opacity(0.6))
                Spacer()
                Text("OPEN PLAY PAL").font(.caption2.weight(.heavy)).foregroundStyle(ball)
            }
            HStack(alignment: .center) {
                TeamScore(name: context.attributes.teamA, score: context.state.scoreA, color: Color(red: 0.43, green: 0.63, blue: 1.0),
                          serving: context.state.serving == 0 && !context.state.over, alignment: .leading)
                Spacer()
                TeamScore(name: context.attributes.teamB, score: context.state.scoreB, color: Color(red: 1.0, green: 0.57, blue: 0.34),
                          serving: context.state.serving == 1 && !context.state.over, alignment: .trailing)
            }
            CallLine(state: context.state, attributes: context.attributes)
        }
        .padding(16)
    }
}
