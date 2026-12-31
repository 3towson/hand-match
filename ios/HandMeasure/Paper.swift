import SwiftUI
import ARKit
import WebKit
import CoreImage
import ImageIO

/// Measuring without LiDAR (the owner's iPhone XR, 2026-12-27): the hand lies on a plain sheet of A4, and the sheet's four edges
/// say how far away the table is. The frames are saved without depth, and the engine page finds the sheet in every one of them
/// (web/paper.js). ScanModel asks this file where the sheet is before a round may start, and shows it on screen.
/// What needs LiDAR is left out: finger thickness from the side, the palm's thickness.
enum Paper {
    /// Only an app with HandMatchPaper in its Info.plist (ios/project.yml) has this way: Hand Match Dev. Hand Match needs LiDAR, as before,
    /// until the owner wants it there too (2026-12-31).
    static let offered = Bundle.main.object(forInfoDictionaryKey: "HandMatchPaper") as? Bool ?? false
    static let hasLiDAR = ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth)
    /// Switch on the home screen of a phone with LiDAR: measure with the sheet all the same, to compare the two ways on one phone.
    static let key = "paperInsteadOfLiDAR"
    /// Measure with the sheet: by itself on a phone without LiDAR.
    static var mode: Bool { offered && (!hasLiDAR || UserDefaults.standard.bool(forKey: key)) }
    static var canScan: Bool { mode ? ARWorldTrackingConfiguration.isSupported : hasLiDAR }
    static var cannotScan: String { offered ? "เครื่องนี้ใช้แอปนี้ไม่ได้ (ไม่รองรับ ARKit)" : "เครื่องนี้ไม่มี LiDAR ใช้แอปนี้ไม่ได้" }
    static let size: [String: Double] = ["w": 210, "h": 297]          // mm, for manifest.json
    /// Which iPhone, e.g. "iPhone11,8" (the XR), for manifest.json.
    static var model: String {
        var info = utsname()
        uname(&info)
        return withUnsafeBytes(of: &info.machine) { raw in String(decoding: raw.prefix { $0 != 0 }, as: UTF8.self) }
    }
}

/// Finds the sheet of paper in a camera frame with the engine page (window.checkPaper in web/engine_main.js), out of sight. One frame
/// at a time: it takes a good part of a second.
final class PaperFinder: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    private let dir = FileManager.default.temporaryDirectory.appendingPathComponent("PaperLook", isDirectory: true)
    private let queue = DispatchQueue(label: "paper.look", qos: .userInitiated)
    private let ci = CIContext()
    private weak var web: WKWebView?
    private var loaded = false
    private var id = 0
    private var asked: (id: Int, at: Date, camera: simd_float4x4, answer: (String, [simd_float3]) -> Void)?

    /// The page. It must be on screen (PaperFinderPage), or iOS may put it to sleep.
    func makePage() -> WKWebView {
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(LocalSchemeHandler(scanDir: dir), forURLScheme: "hm")
        config.userContentController.add(self, name: "hm")
        let page = WKWebView(frame: .zero, configuration: config)
        page.navigationDelegate = self
        web = page
        load(page)
        return page
    }

    private func load(_ page: WKWebView) {
        loaded = false
        asked = nil
        if let url = URL(string: "hm://local/engine.html") { page.load(URLRequest(url: url)) }
    }

    /// Where is the sheet in this frame? The answer comes on the main thread: why it was not found (empty when it was), and its four
    /// corners in the world. Does nothing while the page is loading or busy with an earlier frame.
    func look(_ frame: ARFrame, hand: [CGPoint], answer: @escaping (String, [simd_float3]) -> Void) {
        guard loaded, let web = web else { return }
        if let last = asked, Date().timeIntervalSince(last.at) < 12 { return }
        id += 1
        asked = (id: id, at: Date(), camera: frame.camera.transform, answer: answer)
        let image = frame.capturedImage, k = frame.camera.intrinsics, dir = self.dir
        let about: [String: Any] = ["id": id, "jpg": "look.jpg", "paper": Paper.size,
                                    "w": CVPixelBufferGetWidth(image), "h": CVPixelBufferGetHeight(image),
                                    "K": [Double(k.columns.0.x), Double(k.columns.1.y), Double(k.columns.2.x), Double(k.columns.2.y)],
                                    "lm": hand.map { [Double($0.x), Double($0.y)] }]
        queue.async { [weak self, weak web] in
            guard let self = self else { return }
            let space = CGColorSpace(name: CGColorSpace.sRGB) ?? CGColorSpaceCreateDeviceRGB()
            let quality: [CIImageRepresentationOption: Any] = [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.92]
            guard let jpg = self.ci.jpegRepresentation(of: CIImage(cvPixelBuffer: image), colorSpace: space, options: quality),
                  let json = try? JSONSerialization.data(withJSONObject: about) else { return }
            try? jpg.write(to: dir.appendingPathComponent("look.jpg"), options: .atomic)
            try? json.write(to: dir.appendingPathComponent("look.json"), options: .atomic)
            DispatchQueue.main.async { web?.evaluateJavaScript("window.checkPaper && window.checkPaper('scan/'); 0", completionHandler: nil) }
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], body["type"] as? String == "paper", let now = asked,
              (body["id"] as? NSNumber)?.intValue == now.id else { return }
        asked = nil
        // the page's camera space is in mm with y down and z forward; ARKit's in metres with y up and z back
        let corners: [simd_float3] = (body["corners"] as? [[Double]] ?? []).filter { $0.count == 3 }.map { (c: [Double]) -> simd_float3 in
            let w = now.camera * simd_float4(Float(c[0] / 1000), Float(-c[1] / 1000), Float(-c[2] / 1000), 1)
            return simd_float3(w.x, w.y, w.z)
        }
        now.answer(body["why"] as? String ?? "", corners.count == 4 ? corners : [])
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loaded = true }

    /// iOS can end the page (memory): start it again.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load(webView) }
}

struct PaperFinderPage: UIViewRepresentable {
    let finder: PaperFinder
    func makeUIView(context: Context) -> WKWebView { finder.makePage() }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
    static func dismantleUIView(_ uiView: WKWebView, coordinator: ()) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "hm")
    }
}

/// The sheet as it was found, drawn over the camera.
struct PaperOutline: View {
    let corners: [CGPoint]
    var body: some View {
        Canvas { ctx, _ in
            guard corners.count == 4 else { return }
            var path = Path()
            path.addLines(corners)
            path.closeSubpath()
            ctx.stroke(path, with: .color(.cyan), style: StrokeStyle(lineWidth: 3, lineJoin: .round))
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Home screen: how to scan with the sheet.
struct PaperSteps: View {
    var body: some View {
        Section("วิธีสแกนด้วยกระดาษ A4 (ไม่ใช้ LiDAR)") {
            Label("วางกระดาษ A4 เปล่าแผ่นเดียวบนโต๊ะแข็งที่ไม่ใช่สีขาว อย่าให้ซ้อนกัน พับ หรืองอ", systemImage: "1.circle")
            Label("หงายมือขวาบนกระดาษ ให้รอยพับข้อมืออยู่บนกระดาษ แขนท่อนล่างวางราบแนวเดียวกับมือ นิ้วเหยียดตรง ห่างกันนิดเดียว", systemImage: "2.circle")
            Label("ถือมือถือตรงเหนือมือราว 30–35 ซม. ให้เห็นกระดาษทั้งแผ่น รอให้มีเส้นสีฟ้าขึ้นรอบกระดาษ แล้วกด ถ่ายกรอบมือ", systemImage: "3.circle")
            Label("กด เริ่มสแกน ถือนิ่ง ๆ จนมือถือสั่นแรง (ครบ 12 ภาพ) แล้วยกมือออกจากกระดาษ วางลงใหม่ พอมือนิ่งแอปจะเริ่มรอบถัดไปเอง จนครบ 3 รอบ", systemImage: "4.circle")
            Label("มือต้องแนบกระดาษตลอด แอปนี้ดูไม่ออกว่ามือลอยอยู่ในรอบแรก เปิดไฟให้สว่าง ให้เห็นรอยพับข้อมือชัด", systemImage: "5.circle")
        }
        .font(.subheadline)
    }
}
