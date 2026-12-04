import Foundation
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif

/// window.Capacitor.registerPlugin('LiveScore') -> start / update / end
@objc(LiveScorePlugin)
public class LiveScorePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveScorePlugin"
    public let jsName = "LiveScore"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
    ]

    @objc func start(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            guard ActivityAuthorizationInfo().areActivitiesEnabled else { call.resolve(["ok": false, "reason": "disabled"]); return }
            let attrs = LiveScoreAttributes(
                teamA: call.getString("teamA") ?? "Blue",
                teamB: call.getString("teamB") ?? "Orange",
                title: call.getString("title") ?? "Open Play Pal",
                target: call.getInt("target") ?? 11)
            let state = Self.state(from: call)
            Task {
                for activity in Activity<LiveScoreAttributes>.activities {
                    await activity.end(nil, dismissalPolicy: .immediate)
                }
                do {
                    _ = try Activity.request(attributes: attrs, content: .init(state: state, staleDate: nil), pushType: nil)
                    call.resolve(["ok": true])
                } catch {
                    call.resolve(["ok": false, "reason": error.localizedDescription])
                }
            }
            return
        }
        #endif
        call.resolve(["ok": false, "reason": "unsupported"])
    }

    @objc func update(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let state = Self.state(from: call)
            Task {
                for activity in Activity<LiveScoreAttributes>.activities {
                    await activity.update(.init(state: state, staleDate: nil))
                }
                call.resolve(["ok": true])
            }
            return
        }
        #endif
        call.resolve(["ok": false])
    }

    @objc func end(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let keep = call.getBool("keep") ?? false
            let hasState = call.getInt("scoreA") != nil
            let state = hasState ? Self.state(from: call) : nil
            Task {
                for activity in Activity<LiveScoreAttributes>.activities {
                    let content = state.map { ActivityContent(state: $0, staleDate: nil) }
                    // A finished game stays on the Lock Screen for a few minutes so players can see it.
                    await activity.end(content, dismissalPolicy: keep ? .after(Date().addingTimeInterval(10 * 60)) : .immediate)
                }
                call.resolve(["ok": true])
            }
            return
        }
        #endif
        call.resolve(["ok": false])
    }

    #if canImport(ActivityKit)
    @available(iOS 16.2, *)
    static func state(from call: CAPPluginCall) -> LiveScoreAttributes.ContentState {
        LiveScoreAttributes.ContentState(
            scoreA: call.getInt("scoreA") ?? 0,
            scoreB: call.getInt("scoreB") ?? 0,
            call: call.getString("call") ?? "0-0-2",
            serving: call.getInt("serving") ?? 0,
            serverLabel: call.getString("serverLabel") ?? "",
            over: call.getBool("over") ?? false,
            winner: call.getInt("winner") ?? -1)
    }
    #endif
}
