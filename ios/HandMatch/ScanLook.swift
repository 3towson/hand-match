import SwiftUI

/// What the camera screen knows at one moment, apart from the camera: what it says and draws follows from this alone, so that every state can be looked at
/// without a camera (ios/HandMatchTests).
struct ScanLook: Equatable {
    var paper = false                       // without LiDAR: a sheet of A4 lies under the hand
    var points: [CGPoint] = []              // the 21 hand points, in the camera view
    var sheet: [CGPoint] = []               // the sheet's corners, while it is known where it lies
    var outline: [CGPoint]?                 // the 21 points when the outline was made
    var edge: [CGPoint]?                    // and the hand's edge
    var fits = true                         // the hand is on its outline
    var whole = false                       // hand and wrist in view, palm up, fingers straight
    var level = false                       // the phone is straight above the hand
    var lit = false
    var beyond: CGSize?                     // degrees the phone is beside the hand, as on the screen
    var trouble: String?                    // what keeps the scan from starting
    var ready = false                       // it may start
    var starting = false                    // the button was pressed
    var scanning = false
    var going = false                       // nothing is in the way of the next picture
    var saving = false
    var message = ""                        // the scanner's own words, during a scan
    var round = 1
    var inRound = 0                         // pictures of this round
    var nearSkin = false                    // the table has nearly the hand's colour
    var torch = false

    static let bubble: CGFloat = 32         // radius of the ring the phone has to be in: 8 degrees
    var tilted: Bool { points.count == 21 && whole && !level && beyond != nil }

    var hint: ScanHint {
        if saving { return ScanHint(.ready, "ได้ครบแล้ว", "ยกมือออกได้เลย") }
        if scanning {
            if going { return ScanHint(.run, "ถือนิ่ง ๆ ไว้", "รอบ \(round) จาก \(ScanModel.rounds) วางมือไว้ที่เดิม") }
            return tilted ? ScanLook.shift : ScanHint.parted(message)
        }
        if let trouble = trouble { return ScanHint.parted(trouble) }
        if points.isEmpty {
            return paper ? ScanHint(.place, "วางมือขวาบนกระดาษ A4", "ให้เห็นกระดาษทั้งแผ่นและข้อมือ") : ScanHint(.place, "วางมือขวาตรงเงามือ", "หงายมือ ให้เห็นถึงข้อมือ")
        }
        if tilted { return ScanLook.shift }
        if starting { return ScanHint(.wait, "ถือนิ่ง ๆ", "กำลังหาขอบมือ") }
        if ready { return ScanHint(.ready, "พร้อมแล้ว", "กดเริ่มสแกน แล้วถือนิ่ง ๆ ราว 10 วินาที") }
        return ScanHint(.place, "ถือมือถือเหนือมือ", "สูงราว 30–35 ซม. ให้เห็นทั้งมือและข้อมือ")
    }

    private static let shift = ScanHint(.trouble, "เลื่อนมือถือให้ตรงเหนือมือ", "ให้จุดเข้าไปอยู่ในวงกลม")
}

/// One thing to do, in a few words, and why or how under it.
struct ScanHint: Equatable {
    enum Kind { case place, wait, ready, trouble, run }
    var kind: Kind
    var title: String
    var more: String

    init(_ kind: Kind, _ title: String, _ more: String) {
        self.kind = kind
        self.title = title
        self.more = more
    }

    /// The scanner says what is wrong in one sentence: its first part is the thing to do. Short ones stay whole. Never parted before "ๆ", which
    /// belongs to the word in front of it, nor before a number or a name in Latin letters.
    static func parted(_ text: String) -> ScanHint {
        if let line = text.firstIndex(of: "\n") { return ScanHint(.trouble, String(text[..<line]), String(text[text.index(after: line)...])) }
        guard text.count > 22 else { return ScanHint(.trouble, text, "") }
        for at in text.indices where text[at] == " " {
            let rest = text[text.index(after: at)...]
            guard let next = rest.unicodeScalars.first, (0x0E01...0x0E44).contains(next.value) || next == "(" else { continue }
            return ScanHint(.trouble, String(text[..<at]), String(rest))
        }
        return ScanHint(.trouble, text, "")
    }
}

/// What is drawn over the camera picture: where the hand should lie, the points found, its outline while it is scanned, and where the phone is when it is not
/// straight above the hand.
struct ScanMarks: View {
    let look: ScanLook

    var body: some View {
        ZStack {
            if look.points.isEmpty && look.outline == nil && !look.saving { GhostHand(paper: look.paper, sheetSeen: look.sheet.count == 4) }
            Canvas { ctx, _ in
                if look.paper { drawSheet(ctx) }
                if let p = look.outline, p.count == 21 { drawOutline(ctx, p) } else { drawHand(ctx) }
                if look.tilted { drawBubble(ctx) }
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func drawSheet(_ ctx: GraphicsContext) {
        guard look.sheet.count == 4 else { return }
        var path = Path()
        path.addLines(look.sheet)
        path.closeSubpath()
        ctx.stroke(path, with: .color(Color.violet.opacity(0.85)), style: StrokeStyle(lineWidth: 3, lineJoin: .round))
    }

    private func drawHand(_ ctx: GraphicsContext) {
        guard look.points.count == 21 else { return }
        let colour = look.paper ? Color.violet : Color.white
        for chain in HandOverlay.chains.dropLast() {
            var path = Path()
            path.addLines(chain.map { look.points[$0] })
            ctx.stroke(path, with: .color(colour.opacity(0.4)), style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
        }
        for p in look.points { ctx.fill(Path(ellipseIn: CGRect(x: p.x - 4, y: p.y - 4, width: 8, height: 8)), with: .color(colour)) }
    }

    private func drawOutline(_ ctx: GraphicsContext, _ p: [CGPoint]) {
        let path = Path(HandGuide.shape(p, look.edge))
        if look.fits {
            var glow = ctx
            glow.addFilter(.shadow(color: Color.mint.opacity(0.9), radius: 7))
            glow.stroke(path, with: .color(.mint), style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
        } else {
            ctx.stroke(path, with: .color(.white), style: StrokeStyle(lineWidth: 3.5, lineCap: .round, lineJoin: .round, dash: [12, 9]))
        }
    }

    private func drawBubble(_ ctx: GraphicsContext) {
        guard look.points.count == 21, let b = look.beyond else { return }
        var c = CGPoint.zero
        for i in [0, 5, 9, 13, 17] { c.x += look.points[i].x / 5; c.y += look.points[i].y / 5 }
        let r = ScanLook.bubble, k = r / 8, far = max(hypot(b.width, b.height) * k, 1), cut = min(1, 110 / far)
        let dot = CGPoint(x: c.x + b.width * k * cut, y: c.y + b.height * k * cut)
        let ring = Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: 2 * r, height: 2 * r))
        ctx.fill(ring, with: .color(Color.ink.opacity(0.45)))
        ctx.stroke(ring, with: .color(.white), lineWidth: 3)
        var way = Path()
        way.move(to: dot)
        way.addLine(to: c)
        ctx.stroke(way, with: .color(.white.opacity(0.7)), style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [2, 7]))
        ctx.fill(Path(ellipseIn: CGRect(x: dot.x - 15, y: dot.y - 15, width: 30, height: 30)), with: .color(Color.warn))
        ctx.stroke(Path(ellipseIn: CGRect(x: dot.x - 15, y: dot.y - 15, width: 30, height: 30)), with: .color(.white), lineWidth: 3)
    }
}

/// A hand to lay one's own on, about as large as a hand is on the screen with the phone 32 cm above the table (ARKit's picture is 1920 high with a
/// focal length of about 1450). With the sheet of A4 it lies on one.
struct GhostHand: View {
    var paper = false
    var sheetSeen = false
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var bright = true
    static let length: CGFloat = 0.43        // fingertip to wrist crease, of the camera view's height

    var body: some View {
        GeometryReader { g in
            let long = GhostHand.length * g.size.height
            // the middle of the drawing (x -330 to 575, y 0 to 1169) lies a little under the middle of the view, as the card is above it
            let at = CGPoint(x: g.size.width / 2 - 0.1225 * long, y: g.size.height * (paper ? 0.5 : 0.535) - 0.585 * long)
            ZStack {
                if paper && !sheetSeen {
                    Rectangle()
                        .strokeBorder(.white.opacity(0.75), style: StrokeStyle(lineWidth: 2.5, dash: [3, 7]))
                        .background(.white.opacity(0.06))
                        .frame(width: long * 210 / 185, height: long * 297 / 185)
                        .position(x: g.size.width / 2, y: g.size.height / 2)
                }
                shape(long, at).fill((paper && sheetSeen ? Color.violet : .white).opacity(0.13))
                shape(long, at).stroke(paper && sheetSeen ? Color.violet : .white, style: StrokeStyle(lineWidth: 3, lineCap: .round, lineJoin: .round, dash: [13, 10]))
            }
        }
        .opacity(bright || still ? 1 : 0.55)
        .animation(still ? nil : .easeInOut(duration: 1.1).repeatForever(autoreverses: true), value: bright)
        .onAppear { bright = false }
    }

    private func shape(_ long: CGFloat, _ at: CGPoint) -> Path {
        var path = Path()
        path.addLines(GhostHand.edge.map { CGPoint(x: at.x + CGFloat($0.0) / 1000 * long, y: at.y + CGFloat($0.1) / 1000 * long) })
        path.closeSubpath()
        return path
    }

    /// The edge of web/sample-hand.png in thousandths of its hand length, from the middle fingertip.
    private static let edge: [(Int, Int)] = [
        (-3, 1), (18, 4), (25, 8), (31, 14), (38, 28), (43, 84), (54, 272), (53, 397), (54, 411), (64, 430), (71, 432), (77, 429), (86, 408), (99, 325), (110, 269), (138, 143), (150,
        102), (163, 91), (184, 86), (205, 95), (214, 107), (216, 163), (208, 295), (189, 455), (192, 511), (191, 546), (195, 574), (206, 602), (241, 650), (259, 671), (273, 680),
        (294, 681), (322, 677), (350, 667), (384, 642), (426, 602), (447, 585), (503, 546), (524, 536), (545, 536), (558, 543), (570, 556), (575, 577), (572, 591), (561, 611), (481,
        709), (426, 763), (361, 854), (340, 870), (305, 891), (284, 908), (245, 950), (221, 985), (181, 1033), (178, 1047), (187, 1166), (182, 1169), (-13, 1169), (-180, 1169),
        (-181, 1150), (-174, 1032), (-181, 1004), (-189, 983), (-224, 914), (-251, 816), (-262, 726), (-265, 642), (-270, 607), (-274, 538), (-294, 468), (-311, 391), (-326, 336),
        (-330, 308), (-326, 287), (-315, 274), (-301, 270), (-294, 272), (-280, 279), (-274, 284), (-259, 312), (-194, 493), (-182, 506), (-175, 507), (-170, 501), (-164, 487),
        (-163, 460), (-177, 341), (-181, 251), (-189, 160), (-191, 111), (-184, 97), (-171, 88), (-157, 84), (-136, 88), (-124, 97), (-118, 111), (-77, 341), (-71, 390), (-65, 418),
        (-60, 421), (-54, 403), (-56, 270), (-40, 40), (-36, 19), (-31, 13), (-18, 4)
    ]
}
