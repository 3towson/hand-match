import XCTest
import UIKit
import SwiftUI
@testable import HandMatch

/// There is no Mac and no phone here: GitHub Actions runs this on a simulator (job "screens") and keeps the pictures, so that every state of the screens before, at
/// and during the scan can be looked at. In place of the camera's picture stands the made-up hand of the app's first page, never a real one.
final class ScreensTests: XCTestCase {
    @MainActor private var full: CGSize { UIScreen.main.bounds.size }
    @MainActor private var boxed: CGSize { CGSize(width: full.width, height: full.width * 4 / 3) }      // the camera's picture with a sheet of A4: whole, 3:4

    // MARK: what the card says

    @MainActor func testASentenceBecomesSomethingToDoAndWhy() {
        XCTAssertEqual(ScanHint.parted("หงายฝ่ามือขวาขึ้น ตอนนี้เห็นหลังมือ"), ScanHint(.trouble, "หงายฝ่ามือขวาขึ้น", "ตอนนี้เห็นหลังมือ"))
        XCTAssertEqual(ScanHint.parted("ส่ายมือถือช้า ๆ ให้ระบบเห็นพื้นโต๊ะ"), ScanHint(.trouble, "ส่ายมือถือช้า ๆ", "ให้ระบบเห็นพื้นโต๊ะ"))
        XCTAssertEqual(ScanHint.parted("ขยับมือถือช้าลง"), ScanHint(.trouble, "ขยับมือถือช้าลง", ""))
        XCTAssertEqual(ScanHint.parted("โต๊ะขาวเหมือนกระดาษ\nให้เห็นกระดาษ A4 ทั้งแผ่น"), ScanHint(.trouble, "โต๊ะขาวเหมือนกระดาษ", "ให้เห็นกระดาษ A4 ทั้งแผ่น"))
    }

    @MainActor func testWhatTheCardAsksForInOrder() {
        var look = ScanLook()
        XCTAssertEqual(look.hint.title, "วางมือขวาตรงเงามือ")
        look.points = hand(in: full)
        look.trouble = "เหยียดนิ้วให้ตรง แนบโต๊ะ"
        XCTAssertEqual(look.hint.kind, .trouble)
        look.trouble = nil
        look.whole = true
        look.beyond = CGSize(width: 14, height: 6)
        XCTAssertTrue(look.tilted)
        look.level = true
        look.ready = true
        XCTAssertEqual(look.hint.kind, .ready)
        look.starting = true
        XCTAssertEqual(look.hint.kind, .wait)
        look.scanning = true
        look.starting = false
        look.message = "ขยับมือถือช้าลง"
        XCTAssertEqual(look.hint.title, "ขยับมือถือช้าลง")
        look.going = true
        XCTAssertEqual(look.hint.kind, .run)
    }

    // MARK: the pictures

    @MainActor func testPicturesOfEveryScreen() throws {
        try keep("1-before", PreparePage(paper: false, close: {}, go: {}))
        try keep("1-before-a4", PreparePage(paper: true, close: {}, go: {}))
        try keep("1-before-small", PreparePage(paper: true, close: {}, go: {}), small: true)

        var look = ScanLook()
        try keep("2-camera-empty", camera(look))
        look.points = hand(in: full)
        look.whole = true
        look.lit = true
        look.beyond = CGSize(width: -15, height: 9)
        try keep("2-camera-beside", camera(look))
        look.level = true
        look.beyond = .zero
        look.ready = true
        look.torch = true
        try keep("2-camera-ready", camera(look))
        look.nearSkin = true
        look.lit = false
        look.trouble = "มืดไป รอยพับข้อมือจะไม่ชัด กดปุ่ม ไฟฉาย หรือเปิดไฟห้อง"
        try keep("2-camera-dark", camera(look))
        look.trouble = nil
        look.lit = true
        try keep("2-camera-near-skin", camera(look))
        let tip = at(full), long = GhostHand.length * full.height / 1000
        look = ScanLook(points: look.points, outline: look.points, edge: GhostHand.edge.map { CGPoint(x: tip.x + CGFloat($0.0) * long, y: tip.y + CGFloat($0.1) * long) }, whole: true, level: true, lit: true, scanning: true, going: true, round: 2, inRound: 7)
        try keep("3-scanning", camera(look))
        look.going = false
        look.fits = false
        look.message = "มือถือใกล้ไป ยกขึ้นอีกนิดให้มือพอดีกรอบ"
        try keep("3-scanning-near", camera(look, enough: true))

        look = ScanLook(paper: true)
        try keep("2-camera-a4-empty", camera(look))
        look.points = hand(in: boxed)
        let w = GhostHand.length * boxed.height / 185 * 210, h = w / 210 * 297, x = (boxed.width - w) / 2, y = (boxed.height - h) / 2
        look.sheet = [CGPoint(x: x, y: y), CGPoint(x: x + w, y: y), CGPoint(x: x + w, y: y + h), CGPoint(x: x, y: y + h)]
        look.whole = true
        look.level = true
        look.lit = true
        look.ready = true
        try keep("2-camera-a4-ready", camera(look))

        try keep("4-working", WorkingPage(part: 0.45, close: {}))
        try keep("5-result", ResultPage(length: 190, width: 85, notes: [], close: {}, again: {}, go: {}))
        let noted = ResultPage(length: 190, width: 85, notes: ["พื้นใต้มือดูเอียง หรือมีของแบนวางใกล้มือ ความยาวมืออาจคลาด ลองวางมือบนโต๊ะโล่ง ๆ แล้วสแกนใหม่"], close: {}, again: {}, go: {})
        try keep("5-result-notes", noted)
        try keep("5-result-small", noted, small: true)
        try keep("6-failed", FailedPage(notes: ["ไม่เห็นรอยพับข้อมือ ถลกแขนเสื้อขึ้นอีกนิด แล้วให้แสงส่องถึงข้อมือ", "นิ้วชี้กับนิ้วกลางติดกัน กางนิ้วออกเล็กน้อย"], close: {}, again: {}))
    }

    /// The camera screen with a made-up hand on a dark mat in place of the camera's picture.
    @MainActor private func camera(_ look: ScanLook, enough: Bool = false) -> some View {
        let size = look.paper ? boxed : full
        return ZStack {
            Color.black.ignoresSafeArea()
            ZStack {
                look.paper ? Color(red: 0.62, green: 0.52, blue: 0.42) : Color(red: 0.24, green: 0.26, blue: 0.31)
                if look.sheet.count == 4 { Path { $0.addLines(look.sheet) }.fill(Color(white: 0.95)) }
                if !look.points.isEmpty {
                    let long = GhostHand.length * size.height, k = long / 718
                    Image(uiImage: UIImage(named: "sample-hand.png") ?? UIImage()).resizable().frame(width: 720 * k, height: 910 * k)
                        .hueRotation(.degrees(125)).saturation(0.55).brightness(0.1)
                        .position(x: at(size).x - 272 * k + 360 * k, y: at(size).y - 55 * k + 455 * k)
                }
                ScanMarks(look: look)
            }
            .frame(width: size.width, height: size.height)
            .clipped()
            .offset(y: look.paper ? 14 : 0)
            .ignoresSafeArea(edges: look.paper ? [] : .all)
            ScanChrome(look: look, hint: look.hint, enough: enough) { _ in }
        }
        .environment(\.colorScheme, .dark)
    }

    /// The middle fingertip, where the ghost has it.
    @MainActor private func at(_ size: CGSize) -> CGPoint {
        let long = GhostHand.length * size.height
        return CGPoint(x: size.width / 2 - 0.1225 * long, y: size.height * (size == boxed ? 0.5 : 0.535) - 0.585 * long)
    }

    /// The 21 points on web/sample-hand.png.
    @MainActor private func hand(in size: CGSize) -> [CGPoint] {
        let k = GhostHand.length * size.height / 718, tip = at(size)
        let on: [(CGFloat, CGFloat)] = [(270, 775), (390, 700), (480, 620), (570, 540), (655, 470), (365, 385), (385, 285), (395, 212), (402, 135), (272, 360), (272, 252), (272, 158), (272, 75),
                                        (190, 385), (178, 295), (170, 212), (161, 135), (110, 455), (90, 385), (75, 335), (57, 268)]
        return on.map { CGPoint(x: tip.x + ($0.0 - 272) * k, y: tip.y + ($0.1 - 55) * k) }
    }

    /// `small`: as on the smallest iPhone there is (SE).
    @MainActor private func keep<V: View>(_ name: String, _ view: V, small: Bool = false) throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        let host = UIHostingController(rootView: view.tint(Color.violet))
        window.rootViewController = host
        if small { window.frame = CGRect(x: 0, y: 0, width: 375, height: 667) }
        window.makeKeyAndVisible()
        window.layoutIfNeeded()
        RunLoop.main.run(until: Date().addingTimeInterval(0.7))
        let picture = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in window.drawHierarchy(in: window.bounds, afterScreenUpdates: true) }
        window.isHidden = true
        let folder = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("screens")       // on the computer the simulator runs on
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try XCTUnwrap(picture.pngData()).write(to: folder.appendingPathComponent(name + ".png"))
    }
}
