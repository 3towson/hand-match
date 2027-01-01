import SwiftUI
import ARKit
import UIKit

/// Measuring one's hand, from laying it down to its sizes: what to do, the scan (GuideView; without LiDAR on a sheet of A4) or photos on a sheet of A4
/// (PhotoScanView), the calculation out of sight (engine.html), the result. Closing it at any point leaves the hand as it was.
/// The hand is measured as in Hand Match Dev (the owner, 2027-01-02, from version 37.1).
struct MeasureView: View {
    enum Way: String, Identifiable {
        case camera                                     // LiDAR where the phone has it, else a sheet of A4 (Paper.mode)
        case photos                                     // ordinary photos of the hand on a sheet of A4, on any phone
        var id: String { rawValue }
    }

    let way: Way
    /// Called when a new hand has been kept, before the screen closes.
    let done: () -> Void

    private enum Step: Equatable {
        case prepare
        case camera
        case photos
        case working
        case ready
        case failed
    }

    @Environment(\.dismiss) private var dismiss
    @State private var step: Step
    @State private var scan: URL?
    @State private var bridge: EngineBridge?            // to the engine page measuring the scan now
    @State private var notes: [String] = []             // what the engine says about this scan
    @State private var part = 0.0                       // how far the calculation is, 0 to 1
    private let pace = Timer.publish(every: 0.5, on: .main, in: .common).autoconnect()
    private static let patience = 150                   // seconds for one calculation; a scan takes about 20

    init(way: Way, done: @escaping () -> Void) {
        self.way = way
        self.done = done
        _step = State(initialValue: way == .photos ? .photos : .prepare)        // what to do for photos stands on their own screen
    }

    var body: some View {
        ZStack {
            switch step {
            case .camera:
                GuideView(close: { dismiss() }) { url in
                    scan = url
                    measure()
                }
            case .photos:
                NavigationStack {
                    PhotoScanView { url in
                        scan = url
                        measure()
                    }
                    .scrollContentBackground(.hidden)
                    .background(Color.sheet)
                }
            case .prepare: PreparePage(paper: Paper.mode, close: { dismiss() }) { step = .camera }
            case .working: WorkingPage(part: part, fromPhotos: way == .photos) { dismiss() }
            case .ready: ResultPage(length: size("hand_length"), width: size("hand_width"), notes: notes, close: { dismiss() }, again: again, go: finish)
            case .failed: FailedPage(notes: notes, fromPhotos: way == .photos, close: { dismiss() }, again: again)
            }
            // measuring out of sight; it must be on screen, or iOS may put it to sleep
            if let bridge = bridge {
                EngineWebView(scanDir: bridge.scanDir, bridge: bridge)
                    .id(ObjectIdentifier(bridge))
                    .frame(width: 2, height: 2)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
        .tint(Color.violet)
        .preferredColorScheme(step == .camera ? .dark : .light)         // the clock over the camera is white; the pages have no dark side
        .onReceive(pace) { _ in lookAtProgress() }
        .onChange(of: step) { _, now in UIApplication.shared.isIdleTimerDisabled = now == .working || now == .camera }      // a phone that locks itself stops the calculation
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }

    // MARK: the calculation

    private func measure() {
        guard let scan = scan else { return }
        step = .working
        notes = []
        part = 0
        let b = EngineBridge(scanDir: scan)
        b.onStatus = { [weak b] status in
            guard let b = b, bridge === b else { return }
            answered(b, failed: status.hasPrefix("error"))
        }
        bridge = b
        DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(MeasureView.patience)) { [weak b] in
            guard let b = b, bridge === b, step == .working else { return }
            answered(b, failed: true)
        }
    }

    private func answered(_ b: EngineBridge, failed: Bool) {
        notes = b.notes
        bridge = nil
        let hand = b.scanDir.appendingPathComponent("hand.json")
        guard !failed, FileManager.default.fileExists(atPath: hand.path) else {
            if notes.isEmpty { notes = ["คำนวณไม่สำเร็จ ลองใหม่อีกครั้ง"] }
            UINotificationFeedbackGenerator().notificationOccurred(.error)
            step = .failed
            return
        }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        step = .ready
    }

    private func finish() {
        guard let scan = scan, HandStore.keep(from: scan) else {
            notes = ["เก็บค่ามือไม่สำเร็จ ลองใหม่อีกครั้ง"]
            step = .failed
            return
        }
        done()
        dismiss()
    }

    private func again() {
        HandStore.clearPictures()
        scan = nil
        step = way == .photos ? .photos : .camera
    }

    /// The engine page shows its progress in a bar of its own (`say` in web/measure/measure.js).
    private func lookAtProgress() {
        guard step == .working, let b = bridge, let web = b.web else { return }
        web.evaluateJavaScript("parseFloat((document.getElementById('prog') || {style: {}}).style.width) || 0") { said, _ in
            guard bridge === b, let percent = (said as? NSNumber)?.doubleValue else { return }
            part = max(part, min(1, percent / 100))
        }
    }

    private func size(_ key: String) -> Double? {
        let values: [(key: String, mm: Double)] = scan.map { ScanStore.values(of: $0) } ?? []
        return values.first(where: { $0.key == key })?.mm
    }
}
