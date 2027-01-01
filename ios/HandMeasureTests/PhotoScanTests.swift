import XCTest
import UIKit
import SwiftUI
import Combine
@testable import HandMeasure

/// Run on the simulator by GitHub Actions (job "test" in .github/workflows/ios.yml): there is no Mac, so what the app does by itself is tried here first.
final class PhotoScanTests: XCTestCase {
    /// Pressing "measure" did nothing in version 30: the writer went away before it had saved the second photo, and never answered.
    func testPhotosBecomeAScan() throws {
        let scan = PhotoScan()
        let picture = UIGraphicsImageRenderer(size: CGSize(width: 480, height: 640)).image { g in UIColor.brown.setFill(); g.fill(CGRect(x: 0, y: 0, width: 480, height: 640)) }
        let jpg = try XCTUnwrap(picture.jpegData(compressionQuality: 0.9))
        let photos = (0..<5).map { _ in
            PhotoScan.Photo(jpg: jpg, K: [1100, 1100, 719.5, 959.5], hand: (0..<21).map { CGPoint(x: 600 + 10 * $0, y: 900) }, state: .good(crease: true))
        }
        let done = expectation(description: "saved")
        let watch = scan.$finished.sink { if $0 != nil { done.fulfill() } }
        scan.save(photos)
        XCTAssertTrue(scan.saving)
        wait(for: [done], timeout: 20)
        watch.cancel()
        XCTAssertFalse(scan.saving)
        let dir = try XCTUnwrap(scan.finished)
        defer { try? FileManager.default.removeItem(at: dir) }
        let manifest = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: dir.appendingPathComponent("manifest.json"))) as? [String: Any])
        let frames = try XCTUnwrap(manifest["frames"] as? [[String: Any]])
        XCTAssertEqual(frames.count, 5)
        XCTAssertEqual(manifest["photos"] as? Int, 5)
        XCTAssertNotNil(manifest["paper"])
        XCTAssertEqual(manifest["lifting"] as? Bool, false)          // Hand Match Dev's way of working out the fingers, as for its scans
        XCTAssertTrue(ScanStore.onPaper(dir))
        for f in frames { XCTAssertEqual(try Data(contentsOf: dir.appendingPathComponent(f["jpg"] as? String ?? "?")), jpg) }
        XCTAssertTrue(ScanStore.list().contains { $0.lastPathComponent == dir.lastPathComponent })
    }

    /// The engine page of the app answers about a saved scan (here: no hand in it, so an error), which is what ends the waiting on the result page.
    func testTheResultPageAnswers() throws {
        let scan = PhotoScan()
        let picture = UIGraphicsImageRenderer(size: CGSize(width: 480, height: 640)).image { g in UIColor.brown.setFill(); g.fill(CGRect(x: 0, y: 0, width: 480, height: 640)) }
        let photo = PhotoScan.Photo(jpg: try XCTUnwrap(picture.jpegData(compressionQuality: 0.9)), K: [1100, 1100, 719.5, 959.5],
                                    hand: (0..<21).map { CGPoint(x: 600 + 10 * $0, y: 900) }, state: .good(crease: true))
        let saved = expectation(description: "saved"), answered = expectation(description: "answered")
        answered.assertForOverFulfill = false
        let watch = scan.$finished.sink { if $0 != nil { saved.fulfill() } }
        scan.save([photo])
        wait(for: [saved], timeout: 20)
        watch.cancel()
        let dir = try XCTUnwrap(scan.finished)
        defer { try? FileManager.default.removeItem(at: dir) }
        let bridge = EngineBridge(scanDir: dir)
        bridge.onStatus = { _ in answered.fulfill() }
        let host = UIHostingController(rootView: EngineWebView(scanDir: dir, bridge: bridge))
        // in the app's own scene: a page in a window that is in none counts as out of sight, and iOS puts it to sleep
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = host
        window.makeKeyAndVisible()
        let start = Date()
        if XCTWaiter().wait(for: [answered], timeout: 150) != .completed {
            let asked = expectation(description: "asked")
            bridge.web?.evaluateJavaScript("document.readyState + ' | ' + (window.__error || '') + ' | ' + document.body.innerText.slice(0, 300)") { said, error in
                XCTFail("no answer; the page: \(said ?? error ?? "nothing")")
                asked.fulfill()
            }
            wait(for: [asked], timeout: 20)
        }
        print("the result page answered after \(Date().timeIntervalSince(start)) s: \(bridge.notes)")
        XCTAssertTrue(FileManager.default.fileExists(atPath: dir.appendingPathComponent("result.txt").path))
    }
}
