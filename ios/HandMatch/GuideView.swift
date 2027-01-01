import SwiftUI
import ARKit

/// The camera screen of Hand Match (the owner, 2027-01-02: a new look before, at and during the scan): one thing to do at a time in a card at the top, a hand to lay
/// one's own on, one button, and the scan runs by itself. The scanner behind it is the one of Hand Match Dev (ScanModel), which keeps its own screen (ScanView).
struct GuideView: View {
    let close: () -> Void
    let onDone: (URL) -> Void
    @StateObject private var model = ScanModel(palmUp: true, lifting: false, snug: true)
    @State private var hint: ScanHint?
    @State private var stuck = false                    // a scan that has come to a stand with enough pictures may be ended
    // the scanner thinks anew eight times a second: read at this pace
    private let pace = Timer.publish(every: 0.3, on: .main, in: .common).autoconnect()

    var body: some View {
        let look = model.look
        ScanScreen(look: look, hint: hint ?? look.hint, enough: stuck && model.saved >= 12) { act in
            switch act {
            case .close:
                if model.scanning { model.cancel() }
                close()
            case .torch: model.setTorch(!model.torchOn)
            case .start: model.begin()
            case .enough: model.finish()
            }
        } camera: {
            ZStack {
                ARCameraView(session: model.session) { size in model.viewportSize = size }
                if Paper.mode { PaperFinderPage(finder: model.paper).frame(width: 2, height: 2).allowsHitTesting(false).accessibilityHidden(true) }
            }
        }
        .onAppear { model.run() }
        .onDisappear { model.pause() }
        .onReceive(pace) { _ in
            let now = model.look.hint
            if now != hint { withAnimation(.easeOut(duration: 0.2)) { hint = now } }
        }
        .task(id: look.scanning && !look.going) {
            stuck = false
            guard look.scanning && !look.going else { return }
            try? await Task.sleep(for: .seconds(6))
            if !Task.isCancelled { stuck = true }
        }
        .onChange(of: model.finishedURL) { _, url in
            if let url = url { onDone(url) }
        }
    }
}

extension ScanModel {
    var look: ScanLook {
        ScanLook(paper: Paper.mode, points: points, sheet: sheet, outline: template, edge: templateEdge, fits: handFits, whole: handReady, level: level, lit: lit, beyond: beyond,
                 trouble: supported ? trouble : Paper.cannotScan, ready: canCapture && supported, starting: makingTemplate, scanning: scanning, going: going, saving: saving,
                 message: message, round: round, inRound: roundSaved, nearSkin: tableLikeSkin, torch: torchOn)
    }
}

/// The whole screen around whatever gives the picture: the camera, or in ios/Tests/HandMatch a made-up one.
struct ScanScreen<Camera: View>: View {
    let look: ScanLook
    let hint: ScanHint
    var enough = false
    let act: (ScanChrome.Act) -> Void
    @ViewBuilder let camera: Camera

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if look.paper {
                // the camera's whole picture, as the four edges of the sheet have to be in it
                ZStack {
                    camera
                    ScanMarks(look: look)
                }
                .aspectRatio(3.0 / 4.0, contentMode: .fit)
                .clipped()
                .offset(y: 14)
            } else {
                camera.ignoresSafeArea()
                ScanMarks(look: look).ignoresSafeArea()
            }
            ScanChrome(look: look, hint: hint, enough: enough, act: act)
        }
    }
}

/// What lies over the camera and its marks: the card that says what to do, and the buttons. These stand at the bottom left: the phone is held in the left hand while
/// the right one is scanned, and the left thumb reaches that corner.
struct ScanChrome: View {
    enum Act { case close, torch, start, enough }
    let look: ScanLook
    let hint: ScanHint
    var enough = false
    let act: (Act) -> Void

    var body: some View {
        VStack(spacing: 0) {
            card
            Spacer(minLength: 0)
            buttons
        }
        .padding(.horizontal, 14)
        .padding(.top, 6)
        .padding(.bottom, 8)
        .background {
            if !look.paper {                            // so that the card and the buttons stand out from any table
                LinearGradient(stops: [.init(color: .black.opacity(0.5), location: 0), .init(color: .clear, location: 0.26),
                                       .init(color: .clear, location: 0.68), .init(color: .black.opacity(0.55), location: 1)], startPoint: .top, endPoint: .bottom)
                    .ignoresSafeArea()
                    .allowsHitTesting(false)
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xLarge)     // the hand has to stay in sight
    }

    // MARK: the card

    private var card: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 13) {
                badge
                VStack(alignment: .leading, spacing: 1) {
                    Text(hint.title.unbroken).font(.title3.bold()).foregroundStyle(Color.ink)
                    if !hint.more.isEmpty { Text(hint.more.unbroken).font(.subheadline).foregroundStyle(Color.soft) }
                }
                .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .frame(minHeight: 50)
            if look.scanning || look.saving { rounds } else { checks }
            if look.nearSkin && hint.kind != .trouble && !look.scanning && !look.saving {        // one thing at a time, and the card stays off the fingers
                Label("สีโต๊ะใกล้สีมือ ปูกระดาษขาวหรือแผ่นสีเข้มรองมือ จะวัดได้แม่นกว่า", systemImage: "exclamationmark.triangle.fill")
                    .font(.footnote)
                    .foregroundStyle(Color.warnInk)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .background { RoundedRectangle(cornerRadius: 26, style: .continuous).fill(.white).shadow(color: .black.opacity(0.3), radius: 15, y: 8) }
        .accessibilityElement(children: .combine)
    }

    private var badge: some View {
        let (ground, mark): (Color, Color) = {
            switch hint.kind {
            case .ready: return (.good, .white)
            case .run: return (.violet, .white)
            case .trouble: return (.warnWash, .warnInk)
            case .place, .wait: return (.wash, .violet)
            }
        }()
        return ZStack {
            RoundedRectangle(cornerRadius: 17, style: .continuous).fill(ground)
            switch hint.kind {
            case .ready: Image(systemName: "checkmark").font(.title2.bold())
            case .run:
                HStack(alignment: .firstTextBaseline, spacing: 1) {
                    Text("\(look.round)").font(.title2.bold())
                    Text("/\(ScanModel.rounds)").font(.footnote).opacity(0.85)
                }
            case .trouble: Image(systemName: look.tilted ? "move.3d" : "exclamationmark").font(.title3.bold())
            case .place: Image(systemName: "hand.raised.fill").font(.title3)
            case .wait: ProgressView().tint(Color.violet)
            }
        }
        .foregroundStyle(mark)
        .frame(width: 50, height: 50)
    }

    /// What has to be right before the scan, each ticked as soon as it is.
    private var checks: some View {
        HStack(spacing: look.paper ? 5 : 7) {
            check("เห็นมือ", look.whole)
            if look.paper { check("กระดาษ", look.sheet.count == 4) }
            check("ถือตรง", look.level)
            check("แสงพอ", look.lit)
        }
    }

    private func check(_ name: String, _ on: Bool) -> some View {
        HStack(spacing: look.paper ? 4 : 5) {
            Image(systemName: on ? "checkmark" : "circle").font(.caption2.bold()).frame(width: 13)
            Text(name).font(.footnote.weight(.semibold))
        }
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        .foregroundStyle(on ? Color.goodInk : Color.soft)
        .padding(.leading, look.paper ? 5 : 8)         // four of them on a narrow phone
        .padding(.trailing, look.paper ? 8 : 11)
        .padding(.vertical, 5)
        .background(on ? Color.goodWash : Color.wash, in: Capsule())
        .animation(.easeOut(duration: 0.2), value: on)
        .accessibilityLabel(on ? name + " ผ่าน" : name + " ยังไม่ผ่าน")
    }

    private var rounds: some View {
        HStack(spacing: 6) {
            ForEach(1...ScanModel.rounds, id: \.self) { n in
                let part: Double = look.saving || n < look.round ? 1 : (n == look.round ? Double(look.inRound) / Double(ScanModel.straightFrames) : 0)
                GeometryReader { g in
                    Capsule().fill(Color.line)
                    Capsule().fill(Color.good).frame(width: part > 0 ? max(9, g.size.width * min(1, part)) : 0)
                }
                .frame(height: 9)
                .animation(.linear(duration: 0.25), value: part)
            }
        }
        .accessibilityHidden(true)
    }

    // MARK: the buttons

    @ViewBuilder private var buttons: some View {
        HStack(alignment: .bottom, spacing: 12) {
            if look.paper {                             // one row: the picture is shown whole above it
                main
                small("flashlight.on.fill", "ไฟฉาย", lit: look.torch) { act(.torch) }
                small("xmark", "ปิด", lit: false) { act(.close) }
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    small("xmark", "ปิด", lit: false) { act(.close) }
                    small("flashlight.on.fill", "ไฟฉาย", lit: look.torch) { act(.torch) }
                    main
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 4)
    }

    private func small(_ icon: String, _ name: String, lit: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.title3.weight(.semibold))
                .foregroundStyle(lit ? Color.violet : .white)
                .frame(width: 54, height: 54)
                .background(lit ? Color.white : Color.ink.opacity(0.65), in: Circle())
                .overlay(Circle().strokeBorder(.white.opacity(0.22), lineWidth: 1))
        }
        .accessibilityLabel(name)
        .accessibilityValue(lit ? "เปิดอยู่" : "")
    }

    /// Its place is kept during the scan: else the torch would slide under the thumb that has just pressed.
    @ViewBuilder private var main: some View {
        if look.scanning {
            if enough {
                Button { act(.enough) } label: { Text("ใช้ภาพเท่าที่ได้").font(.headline).frame(width: 172, height: 66) }
                    .foregroundStyle(Color.violet)
                    .background(.white, in: Capsule())
            } else {
                Text("กำลังสแกน").font(.title3.bold()).frame(width: 172, height: 66)
                    .foregroundStyle(.white.opacity(0.62))
                    .background(Color.white.opacity(0.2), in: Capsule())
                    .overlay(Capsule().strokeBorder(.white.opacity(0.2), lineWidth: 1))
                    .accessibilityHidden(true)          // the card says it
            }
        } else if look.saving {
            Color.clear.frame(width: 172, height: 66)
        } else {
            let on = look.ready && !look.starting
            Button { act(.start) } label: {
                Text("เริ่มสแกน").font(.title3.bold()).frame(width: 172, height: 66)
            }
            .foregroundStyle(.white.opacity(on ? 1 : 0.62))
            .background(on ? AnyShapeStyle(LinearGradient(colors: [Color(red: 0.49, green: 0.35, blue: 0.97), .violet], startPoint: .top, endPoint: .bottom))
                           : AnyShapeStyle(Color.white.opacity(0.2)), in: Capsule())
            .overlay(Capsule().strokeBorder(.white.opacity(on ? 0 : 0.2), lineWidth: 1))
            .background(Capsule().inset(by: -5).fill(.white.opacity(on ? 0.3 : 0)))
            .shadow(color: Color.deep.opacity(on ? 0.5 : 0), radius: 13, y: 8)
            .disabled(!on)
            .animation(.easeOut(duration: 0.2), value: on)
        }
    }
}
