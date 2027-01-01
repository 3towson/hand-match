import SwiftUI
import WebKit

/// The whole app but the camera: the try-on page (fit.html, built from web/fit/), and on its word the measurement in front of it.
struct TryOnView: View {
    @StateObject private var bridge = TryOnBridge()

    var body: some View {
        TryOnPage(bridge: bridge)
            .ignoresSafeArea(edges: .bottom)
            .background(Color.white.ignoresSafeArea())
            .preferredColorScheme(.light)                       // the page has no dark side
            .fullScreenCover(item: $bridge.measuring, onDismiss: HandStore.clearPictures) { way in
                MeasureView(way: way) { bridge.handChanged() }
            }
    }
}

/// What the page asks for ("fit" messages, `native` in web/fit/app.js) and what it is told.
final class TryOnBridge: NSObject, ObservableObject, WKScriptMessageHandler, WKNavigationDelegate {
    @Published var measuring: MeasureView.Way?
    weak var web: WKWebView?
    private let knock = UIImpactFeedbackGenerator(style: .light)

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "scan": measuring = .camera
        case "photos": measuring = .photos
        case "forget": HandStore.forget()
        case "tap": knock.impactOccurred()
        case "open":                                    // where a mouse's sizes come from: opens in the browser, the page stays
            if let text = body["url"] as? String, let url = URL(string: text), url.scheme == "https" { UIApplication.shared.open(url) }
        default: break
        }
    }

    func handChanged() {
        web?.evaluateJavaScript("window.__fitHand && window.__fitHand()", completionHandler: nil)
    }

    /// iOS may end the page while the camera needs the memory. It finds hand, mouse and grip again by itself.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}

struct TryOnPage: UIViewRepresentable {
    let bridge: TryOnBridge

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(LocalSchemeHandler(scanDir: HandStore.dir), forURLScheme: "hm")
        config.userContentController.add(bridge, name: "fit")
        let lidar = Paper.hasLiDAR
        let about = "window.__fitApp = {lidar: \(lidar), paper: \(!lidar && Paper.canScan), photos: \(Paper.offered), version: '\(AppVersion.now)'};"
        config.userContentController.addUserScript(WKUserScript(source: about, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = bridge
        web.scrollView.contentInsetAdjustmentBehavior = .never          // the page keeps clear of the home bar itself
        web.scrollView.bounces = false
        web.allowsLinkPreview = false
        web.isOpaque = false
        web.backgroundColor = .white
        bridge.web = web
        if let url = URL(string: "hm://local/fit.html") { web.load(URLRequest(url: url)) }
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    static func dismantleUIView(_ uiView: WKWebView, coordinator: ()) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "fit")
    }
}
