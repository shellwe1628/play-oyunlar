import Capacitor
import GameKit
import UIKit

/// Game Center leaderboards for the web game (Capacitor plugin "GameCenter"), the iOS twin of
/// tools/aab/PlayGamesPlugin.java with the same calls. Copied by tools/ipa.mjs only into apps
/// whose store/apps.json entry has a `gameCenter` block; do not edit the generated copy.
/// JS side: packages/core/src/online/online.ts.
///
/// Nothing here runs on its own. GKLocalPlayer's authenticateHandler (which is what starts Game
/// Center's sign-in) is set only from setup(), and the game calls setup() only when the player
/// taps Sign in in the online panel (or at launch once they have signed in on this install). There
/// is no age question of our own on iOS: Game Center applies Apple's rules to every account,
/// children's included (packages/core/src/online/online.ts, asksAge).
///
/// Board ids: the game uses logical ids ("score", "wave"); Info.plist's GCBoards dictionary
/// (written from store/apps.json) holds the App Store Connect leaderboard id for each.
@objc(GameCenterPlugin)
public class GameCenterPlugin: CAPPlugin, CAPBridgedPlugin, GKGameCenterControllerDelegate {
    public let identifier = "GameCenterPlugin"
    public let jsName = "GameCenter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setup", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "submitScore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showBoard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "loadMine", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "loadTop", returnType: CAPPluginReturnPromise),
    ]

    private var initialised = false
    /// calls waiting for the first answer of the authenticate handler
    private var waiting: [CAPPluginCall] = []

    private func boards() -> [String: String] {
        return Bundle.main.object(forInfoDictionaryKey: "GCBoards") as? [String: String] ?? [:]
    }

    private func board(_ call: CAPPluginCall) -> String? {
        guard let logical = call.getString("board"), logical.range(of: "^[a-z][a-z0-9_]*$", options: .regularExpression) != nil else {
            call.reject("bad board id")
            return nil
        }
        guard let id = boards()[logical], !id.isEmpty else {
            call.reject("board not configured: " + logical)
            return nil
        }
        return id
    }

    private func status() -> [String: Any] {
        let me = GKLocalPlayer.local
        var r: [String: Any] = ["signedIn": me.isAuthenticated]
        if me.isAuthenticated { r["name"] = me.alias }
        return r
    }

    private func present(_ vc: UIViewController) {
        DispatchQueue.main.async {
            self.bridge?.viewController?.present(vc, animated: true)
        }
    }

    @objc func available(_ call: CAPPluginCall) {
        call.resolve(["value": !boards().isEmpty])
    }

    /// Sets the authenticate handler (first call only): Game Center signs a returning player in
    /// silently, or hands us its sign-in screen, which is shown right away (the player has just
    /// opened online ranking). Resolves with the first answer.
    ///
    /// Not named "init": Capacitor calls a method through the selector "<name>:", and a selector
    /// that starts with "init" is in Objective-C's init family, whose callee consumes self. The
    /// extra release freed the plugin on the first call, the [weak self] in the handler was then
    /// nil and the sign-in never answered (App Store 1.0.0: online ranking did nothing).
    @objc func setup(_ call: CAPPluginCall) {
        if initialised {
            call.resolve(status())
            return
        }
        initialised = true
        waiting.append(call)
        DispatchQueue.main.async {
            GKLocalPlayer.local.authenticateHandler = { [weak self] vc, _ in
                guard let self = self else { return }
                if let vc = vc {
                    self.present(vc)
                    return
                }
                let r = self.status()
                let calls = self.waiting
                self.waiting = []
                for c in calls { c.resolve(r) }
            }
        }
    }

    /// Interactive sign-in. Game Center offers its sign-in screen only through the handler; when
    /// the player dismissed it before, iOS wants them to sign in from Settings, so this answers
    /// signedIn false and the panel's retry message stands.
    @objc func signIn(_ call: CAPPluginCall) {
        if GKLocalPlayer.local.isAuthenticated {
            call.resolve(status())
            return
        }
        if !initialised {
            self.setup(call)
            return
        }
        call.resolve(status())
    }

    @objc func submitScore(_ call: CAPPluginCall) {
        guard initialised, GKLocalPlayer.local.isAuthenticated else { return call.reject("not signed in") }
        guard let id = board(call) else { return }
        guard let score = call.getInt("score"), score >= 0 else { return call.reject("bad score") }
        GKLeaderboard.submitScore(score, context: 0, player: GKLocalPlayer.local, leaderboardIDs: [id]) { error in
            if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
        }
    }

    @objc func showBoard(_ call: CAPPluginCall) {
        guard initialised, GKLocalPlayer.local.isAuthenticated else { return call.reject("not signed in") }
        guard let id = board(call) else { return }
        DispatchQueue.main.async {
            let vc = GKGameCenterViewController(leaderboardID: id, playerScope: .global, timeScope: .allTime)
            vc.gameCenterDelegate = self
            self.bridge?.viewController?.present(vc, animated: true)
            call.resolve()
        }
    }

    public func gameCenterViewControllerDidFinish(_ gameCenterViewController: GKGameCenterViewController) {
        gameCenterViewController.dismiss(animated: true)
    }

    /// The player's own all-time entry: {score, rank, display}; empty before the first score.
    @objc func loadMine(_ call: CAPPluginCall) {
        guard initialised, GKLocalPlayer.local.isAuthenticated else { return call.reject("not signed in") }
        guard let id = board(call) else { return }
        GKLeaderboard.loadLeaderboards(IDs: [id]) { boards, error in
            guard error == nil, let lb = boards?.first else { return call.resolve([:]) }
            lb.loadEntries(for: [GKLocalPlayer.local], timeScope: .allTime) { mine, _, error in
                guard error == nil, let e = mine else { return call.resolve([:]) }
                call.resolve(["score": e.score, "rank": e.rank, "display": e.formattedScore])
            }
        }
    }

    private func row(_ e: GKLeaderboard.Entry, me: String) -> [String: Any] {
        return ["rank": e.rank, "name": e.player.displayName, "score": e.score, "display": e.formattedScore, "me": e.player.gamePlayerID == me]
    }

    /// The in-game table: {entries: [{rank, name, score, display, me}], me?, total}. scope "top"
    /// is ranks 1...count; "around" centres the window on the player (top when not ranked yet).
    @objc func loadTop(_ call: CAPPluginCall) {
        guard initialised, GKLocalPlayer.local.isAuthenticated else { return call.reject("not signed in") }
        guard let id = board(call) else { return }
        let count = max(1, min(100, call.getInt("count") ?? 50))
        let around = call.getString("scope") == "around"
        let meId = GKLocalPlayer.local.gamePlayerID
        GKLeaderboard.loadLeaderboards(IDs: [id]) { boards, error in
            guard error == nil, let lb = boards?.first else { return call.reject(error?.localizedDescription ?? "board not found") }
            lb.loadEntries(for: [GKLocalPlayer.local], timeScope: .allTime) { mine, _, _ in
                var start = 1
                if around, let m = mine, m.rank > 0 { start = max(1, m.rank - count / 2) }
                lb.loadEntries(for: .global, timeScope: .allTime, range: NSRange(location: start, length: count)) { _, entries, total, error in
                    if let error = error { return call.reject(error.localizedDescription) }
                    var r: [String: Any] = ["entries": (entries ?? []).map { self.row($0, me: meId) }, "total": total]
                    if let m = mine, m.rank > 0 { r["me"] = self.row(m, me: meId) }
                    call.resolve(r)
                }
            }
        }
    }
}
