import Capacitor
import StoreKit
import UIKit

/// The App Store's own "Enjoying this game?" rating prompt (Capacitor plugin "OyunReview").
/// Copied by tools/ipa.mjs into every iOS app. JS side: packages/core/src/review.ts, which asks
/// only after real play and at most every few weeks. iOS itself decides whether the prompt shows
/// (at most three times a year per user, never in TestFlight), as App Review guideline 5.6.1 wants:
/// no rating prompt of our own.
@objc(ReviewPlugin)
public class ReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ReviewPlugin"
    public let jsName = "OyunReview"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
    ]

    @objc func request(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let scene = UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .first { $0.activationState == .foregroundActive }
            if let scene = scene {
                if #available(iOS 16.0, *) {
                    AppStore.requestReview(in: scene)
                } else {
                    SKStoreReviewController.requestReview(in: scene)
                }
            }
            call.resolve()
        }
    }
}
