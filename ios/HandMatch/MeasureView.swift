import SwiftUI
import ARKit
import UIKit

/// Measuring one's hand, from laying it down to its sizes: what to do, the scan (ScanView), the calculation out of sight (engine.html), the result,
/// and for those who want it the thickness of the fingers (FingerSideCamera). Closing it at any point leaves the hand as it was.
struct MeasureView: View {
    /// Called when a new hand has been kept, before the screen closes.
    let done: () -> Void

    private enum Step: Equatable {
        case prepare
        case camera
        case working
        case more
        case ready
        case failed
    }

    @Environment(\.dismiss) private var dismiss
    @State private var step = Step.prepare
    @State private var scan: URL?
    @State private var bridge: EngineBridge?            // to the engine page measuring the scan now
    @State private var notes: [String] = []             // what the engine says about this scan
    @State private var why = ""                         // why it needs a third round
    @State private var adding = false                   // the camera is open for that round
    @State private var accepted = false                 // the rounds agreed: measured again (after the fingers), it asks for no more
    @State private var takingFingers = false
    @State private var fingersTaken = false
    private static let patience = 150                   // seconds for one calculation; a scan takes about 20

    init(done: @escaping () -> Void) { self.done = done }

    var body: some View {
        ZStack {
            if step == .camera {
                // inside a navigation stack because ScanView opens the result of the other app that way
                NavigationStack {
                    ScanView(palmUp: true, adding: adding ? scan : nil) { url in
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
        .fullScreenCover(isPresented: $takingFingers, onDismiss: {
            // also after a recording that was broken off: the fingers it gave count
            if !ScanStore.list(in: ScanStore.sideRoot).isEmpty { measure() }
        }) {
            FingerSideCamera(scan: scan) { fingersTaken = true }
        }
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
        if !failed, !accepted, !b.more.isEmpty {
            why = b.more
            UINotificationFeedbackGenerator().notificationOccurred(.warning)
            step = .more
            return
        }
        let hand = b.scanDir.appendingPathComponent("hand.json")
        guard !failed, FileManager.default.fileExists(atPath: hand.path) else {
            if notes.isEmpty { notes = ["คำนวณไม่สำเร็จ ลองสแกนใหม่อีกครั้ง"] }
            UINotificationFeedbackGenerator().notificationOccurred(.error)
            step = .failed
            return
        }
        accepted = true
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        if fingersTaken || hasFingers { finish() } else { step = .ready }
    }

    private var hasFingers: Bool { ScanStore.side(of: "me") != nil }

    private func finish() {
        guard let scan = scan, HandStore.keep(from: scan, fingers: hasFingers) else {
            notes = ["เก็บค่ามือไม่สำเร็จ ลองสแกนใหม่อีกครั้ง"]
            step = .failed
            return
        }
        done()
        dismiss()
    }

    private func again() {
        HandStore.clearPictures()
        scan = nil
        fingersTaken = false
        accepted = false
        adding = false
        step = .camera
    }

    private func third() {
        adding = true
        step = .camera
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
                    case .more: more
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
            title("สแกนมือขวา", "วางมือแบบในภาพ แล้วถือมือถือเหนือมือ")
            Image(uiImage: UIImage(named: "pose-flat.png") ?? UIImage())
                .resizable()
                .scaledToFit()
                .frame(maxHeight: 260)
                .clipShape(RoundedRectangle(cornerRadius: 20))
                .accessibilityLabel("หงายมือขวาบนโต๊ะ นิ้วเหยียดตรงและห่างกันเล็กน้อย")
            VStack(spacing: 14) {
                tip("hand.raised", "หงายมือบนโต๊ะแข็งสีเดียวที่ต่างจากสีมือ ข้อมือตรง นิ้วไม่ติดกัน")
                tip("applewatch.slash", "ถอดแหวนกับนาฬิกา ถลกแขนเสื้อให้เห็นข้อมือ")
                tip("arrow.up.and.down", "ถือมือถือตรงเหนือมือ 30–35 ซม. ในที่สว่าง")
                tip("2.circle", "ถ่าย 2 รอบ ยกมือขึ้นแล้ววางใหม่ครั้งเดียว แอปจะบอกทุกขั้น")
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

    private var more: some View {
        VStack(spacing: 22) {
            Image(systemName: "arrow.triangle.2.circlepath.camera").font(.system(size: 52)).foregroundStyle(Color.violet).padding(.top, 40)
            title("ขออีกรอบเดียว", "สองรอบแรกยังบอกขนาดมือได้ไม่แน่ใจ")
            tip("info.circle", why)
            tip("hand.raised", "วางมือตรงไหนก็ได้ พอมือนิ่งแอปจะเริ่มถ่ายเอง")
        }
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
            title("ยังวัดมือไม่ได้", "ลองจัดตามนี้แล้วสแกนใหม่")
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
            VStack(spacing: 10) {
                wide("ลองจับเมาส์", "computermouse") { finish() }.buttonStyle(.borderedProminent)
                wide("วัดความอ้วนนิ้วเพิ่ม", "hand.point.up.left") { takingFingers = true }.buttonStyle(.bordered)
                Text("ถ่ายนิ้วทีละท่า ใช้เวลาหลายนาที ถ้าข้ามไป ความอ้วนนิ้วจะประมาณจากความกว้าง")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
        case .more:
            VStack(spacing: 10) {
                wide("สแกนรอบที่ 3", "camera.viewfinder") { third() }.buttonStyle(.borderedProminent)
                wide("สแกนใหม่ทั้งหมด", "arrow.counterclockwise") { again() }.buttonStyle(.bordered)
            }
        case .failed:
            wide("สแกนใหม่", "arrow.counterclockwise") { again() }.buttonStyle(.borderedProminent)
        default:
            EmptyView()
        }
    }
}
