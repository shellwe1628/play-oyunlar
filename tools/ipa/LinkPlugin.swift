import Capacitor
import UIKit

/// Challenge links (Capacitor plugin "OyunLink"). Copied by tools/ipa.mjs into every iOS app. JS
/// side: packages/core/src/challenge.ts. `share` opens the system share sheet with a ready text and
/// a link; `takeUrl` hands over, once, the link the app was opened with (the app's own URL scheme,
/// CFBundleURLTypes). Nothing is sent or stored.
@objc(LinkPlugin)
public class LinkPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LinkPlugin"
    public let jsName = "OyunLink"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeUrl", returnType: CAPPluginReturnPromise),
    ]
    private var pending = ""

    override public func load() {
        // Capacitor posts a cold start's link again once the first screen is up, so this is in time
        NotificationCenter.default.addObserver(self, selector: #selector(opened(_:)), name: .capacitorOpenURL, object: nil)
    }

    @objc func opened(_ note: Notification) {
        guard let info = note.object as? [String: Any], let url = info["url"] as? URL else { return }
        DispatchQueue.main.async {
            self.pending = url.absoluteString
            self.bridge?.triggerWindowJSEvent(eventName: "oyunlink")
        }
    }

    @objc func takeUrl(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let url = self.pending
            self.pending = ""
            call.resolve(["url": url])
        }
    }

    @objc func share(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        guard let url = URL(string: call.getString("url") ?? "") else {
            call.reject("bad url")
            return
        }
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController, host.presentedViewController == nil else {
                call.reject("busy")
                return
            }
            // one string: some apps drop the text when it comes next to a separate URL
            let sheet = UIActivityViewController(activityItems: ["\(text)\n\(url.absoluteString)"], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                call.resolve(["shared": completed])
            }
            // iPad (iPhone app in compatibility mode) needs an anchor
            sheet.popoverPresentationController?.sourceView = host.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 0, height: 0)
            sheet.popoverPresentationController?.permittedArrowDirections = []
            host.present(sheet, animated: true)
        }
    }
}
