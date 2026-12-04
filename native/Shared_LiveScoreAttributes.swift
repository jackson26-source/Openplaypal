import Foundation
#if canImport(ActivityKit)
import ActivityKit

/// The live game shown on the Lock Screen, in the Dynamic Island and on Apple Watch (Smart Stack).
/// Compiled into both the app and the widget extension so both sides agree on the shape.
@available(iOS 16.1, *)
public struct LiveScoreAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var scoreA: Int
        public var scoreB: Int
        public var call: String        // what the server says, e.g. "4-2-1"
        public var serving: Int        // 0 = Blue, 1 = Orange
        public var serverLabel: String // "Server 1", "Serving"
        public var over: Bool
        public var winner: Int         // -1 until the game is over
    }
    public var teamA: String
    public var teamB: String
    public var title: String           // "Court 2", "Semifinal", "Quick game"
    public var target: Int             // game to 11 / 15 / 21
}
#endif
