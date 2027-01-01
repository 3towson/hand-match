import SwiftUI
import ARKit
import UIKit

/// Measuring one's hand, from laying it down to its sizes: what to do, the scan (ScanView; without LiDAR on a sheet of A4) or photos on a sheet of A4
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
    private static let patience = 150                   // seconds for one calculation; a scan takes about 20

    init(way: Way, done: @escaping () -> Void) {
        self.way = way
        self.done = done
        _step = State(initialValue: way == .photos ? .photos : .prepare)        // what to do for photos stands on their own screen
    }

    var body: some View {
        ZStack {
            if step == .camera {
                // inside a navigation stack because ScanView opens the result of the other app that way
                NavigationStack {
                    ScanView(palmUp: true, lifting: false, snug: true) { url in
                        scan = url
                        measure()
                    }
                }
            } else if step == .photos {
                NavigationStack {
                    PhotoScanView { url in
                        scan = url
                        measure()
                    }
                }
            } else {
                page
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
    }

    // MARK: the calculation

    private func measure() {
        guard let scan = scan else { return }
        step = .working
        notes = []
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

    // MARK: the screens between

    private var page: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                Button {
                    dismiss()
                } label: {
                    Image(systemName: "xmark").font(.headline).padding(12)
                }
                .accessibilityLabel("ปิด")
            }
            ScrollView {
                Group {
                    switch step {
                    case .ready: ready
                    case .failed: failed
                    case .working: working
                    default: prepare
                    }
                }
                .frame(maxWidth: 460)
                .padding(.horizontal, 24)
                .frame(maxWidth: .infinity)
            }
            buttons
                .controlSize(.large)
                .frame(maxWidth: 460)
                .padding(.horizontal, 24)
                .padding(.bottom, 12)
        }
        .padding(.top, 4)
        .background(Color(.systemBackground).ignoresSafeArea())
    }

    private func title(_ text: String, _ more: String) -> some View {
        VStack(spacing: 6) {
            Text(text).font(.title2.bold())
            Text(more).foregroundStyle(.secondary)
        }
        .multilineTextAlignment(.center)
        .fixedSize(horizontal: false, vertical: true)
    }

    private func tip(_ icon: String, _ text: String) -> some View {
        Label {
            Text(text).fixedSize(horizontal: false, vertical: true)
        } icon: {
            Image(systemName: icon).foregroundStyle(Color.violet).frame(width: 28)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var prepare: some View {
        VStack(spacing: 22) {
            title("สแกนมือขวา", Paper.mode ? "เครื่องนี้ไม่มี LiDAR จึงใช้กระดาษ A4 เปล่า 1 แผ่นช่วยวัด" : "วางมือแบบในภาพ แล้วถือมือถือเหนือมือ")
            Image(uiImage: UIImage(named: "pose-flat.png") ?? UIImage())
                .resizable()
                .scaledToFit()
                .frame(maxHeight: 260)
                .clipShape(RoundedRectangle(cornerRadius: 20))
                .accessibilityLabel("หงายมือขวาบนโต๊ะ นิ้วเหยียดตรงและห่างกันเล็กน้อย")
            VStack(spacing: 14) {
                if Paper.mode {
                    tip("doc", "วางกระดาษ A4 เปล่าแผ่นเดียวบนโต๊ะแข็งที่ไม่ใช่สีขาว ไม่ซ้อน ไม่พับ")
                    tip("hand.raised", "หงายมือแนบกระดาษ ให้รอยพับข้อมืออยู่บนกระดาษ นิ้วเหยียดตรง ไม่ติดกัน")
                } else {
                    tip("hand.raised", "หงายมือบนโต๊ะแข็งสีเดียวที่ต่างจากสีมือ ข้อมือตรง นิ้วไม่ติดกัน")
                }
                tip("applewatch.slash", "ถอดแหวนกับนาฬิกา ถลกแขนเสื้อให้เห็นข้อมือ")
                tip("arrow.up.and.down", Paper.mode ? "ถือมือถือตรงเหนือมือ 30–35 ซม. ในที่สว่าง ให้เห็นกระดาษทั้งแผ่น" : "ถือมือถือตรงเหนือมือ 30–35 ซม. ในที่สว่าง")
                tip("3.circle", "แอปถ่าย 3 รอบต่อกันเอง วางมือไว้ที่เดิมจนครบ มือถือสั่นแรงเมื่อขึ้นรอบใหม่")
            }
            Label("ภาพใช้คำนวณในเครื่องนี้แล้วลบทิ้ง เก็บไว้แค่ขนาดมือ", systemImage: "lock.shield")
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
    }

    private var working: some View {
        VStack(spacing: 18) {
            ProgressView().controlSize(.large)
            title("กำลังวัดมือของคุณ", "ใช้เวลาราวครึ่งนาที ไม่ต้องวางมือไว้แล้ว")
        }
        .padding(.top, 140)
    }

    private var ready: some View {
        VStack(spacing: 22) {
            Image(systemName: "checkmark.circle.fill").font(.system(size: 58)).foregroundStyle(.green).padding(.top, 30)
            title("ได้ขนาดมือของคุณแล้ว", "พร้อมลองจับเมาส์ด้วยมือนี้")
            HStack(spacing: 12) {
                size("ความยาวมือ", "hand_length")
                size("ความกว้างมือ", "hand_width")
            }
            remarks
        }
    }

    private func size(_ name: String, _ key: String) -> some View {
        let values: [(key: String, mm: Double)] = scan.map { ScanStore.values(of: $0) } ?? []
        let mm: Double? = values.first(where: { $0.key == key })?.mm
        return VStack(spacing: 4) {
            Text(name).font(.subheadline).foregroundStyle(.secondary)
            Text(mm.map { String(format: "%.1f ซม.", $0 / 10) } ?? "—").font(.title2.bold().monospacedDigit())
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 16)
        .background(Color.violet.opacity(0.09))
        .clipShape(RoundedRectangle(cornerRadius: 18))
        .accessibilityElement(children: .combine)
    }

    private var failed: some View {
        VStack(spacing: 22) {
            Image(systemName: "hand.raised.slash").font(.system(size: 52)).foregroundStyle(.orange).padding(.top, 40)
            title("ยังวัดมือไม่ได้", way == .photos ? "ลองจัดตามนี้แล้วถ่ายรูปใหม่" : "ลองจัดตามนี้แล้วสแกนใหม่")
            remarks
        }
    }

    /// What the engine says about the scan (warnings in web/measure.js).
    private var remarks: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(notes, id: \.self) { note in
                Label(note, systemImage: "info.circle")
                    .font(.subheadline)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func wide(_ title: String, _ icon: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(title, systemImage: icon).font(.headline).frame(maxWidth: .infinity)
        }
    }

    @ViewBuilder private var buttons: some View {
        switch step {
        case .prepare:
            wide("เปิดกล้อง", "camera.viewfinder") { step = .camera }.buttonStyle(.borderedProminent)
        case .ready:
            wide("ลองจับเมาส์", "computermouse") { finish() }.buttonStyle(.borderedProminent)
        case .failed:
            wide(way == .photos ? "ใช้รูปใหม่" : "สแกนใหม่", "arrow.counterclockwise") { again() }.buttonStyle(.borderedProminent)
        default:
            EmptyView()
        }
    }
}
