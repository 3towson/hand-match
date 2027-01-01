import Foundation

/// The outline of the hand in one picture, for the frame it is kept in while scanning (Hand Match Dev, from version 29.3). Foundation only, so
/// that tests/test_outline.py can run this very file on real scans on a computer; the iPhone's side is ScanModel.snugEdge.
///
/// Until 29.2 the outline was the edge of Vision's subject cut-out alone (ScanModel.handEdge): a coarse map, rounded off by a running mean, and
/// when it missed a finger only capsules along the tracked points, which lie up to 5 mm to one side of the fingers. Here the picture itself
/// says where the hand ends: the colours of the hand and of the table are learnt in this very picture and every point goes to the nearer one (the
/// way of web/measure/measure.js, `colourGroups` and `colourFit`), and the cut-out, when there is one, only helps where the colours do not decide.
enum HandEdge {
    /// The camera's picture: brightness in full, the two colour channels at half size (420f).
    struct Picture {
        let w: Int, h: Int
        let luma: UnsafePointer<UInt8>, lumaRow: Int
        let chroma: UnsafePointer<UInt8>, chromaRow: Int        // Cb, Cr, Cb, Cr ...
    }

    private struct Group { var share: Double; var m: (Double, Double, Double); var v: (Double, Double, Double); var size: Double; var len: Double }

    /// hand: the 21 tracked points in image pixels. cutOut: 0...1 at image pixels, how surely Vision's cut-out holds the point.
    /// The closed outline in image pixels, or nil when hand and table cannot be told apart well enough.
    static func trace(_ pic: Picture, hand: [CGPoint], cutOut: ((CGFloat, CGFloat) -> Float)?) -> [CGPoint]? {
        guard hand.count == 21 else { return nil }
        if let edge = trace(pic, hand, cutOut, colours: true) { return edge }
        return cutOut == nil ? nil : trace(pic, hand, cutOut, colours: false)          // the cut-out by itself
    }

    private typealias Lab = (Double, Double, Double)
    private typealias Spot = (x: Double, y: Double)                 // in steps of the grid
    private typealias Bone = (a: Spot, b: Spot)

    private static func trace(_ pic: Picture, _ hand: [CGPoint], _ cutOut: ((CGFloat, CGFloat) -> Float)?, colours: Bool) -> [CGPoint]? {
        let g = 2                                                   // grid step in image pixels: one colour sample each
        let gw = pic.w / g, gh = pic.h / g
        let q: [Spot] = hand.map { (x: Double($0.x) / Double(g), y: Double($0.y) / Double(g)) }
        let span = hypot(q[5].x - q[17].x, q[5].y - q[17].y), fw = span / 3.3      // finger width, as in measure.js
        guard fw > 6 else { return nil }
        let axLen = max(1, hypot(q[0].x - q[9].x, q[0].y - q[9].y))
        let ax: Spot = (x: (q[0].x - q[9].x) / axLen, y: (q[0].y - q[9].y) / axLen)        // from the fingers up the arm

        // Where the hand can be: near the line of a finger, in the palm and the flesh around it, on the wrist and forearm. The tracked points lie up to
        // half a finger beside the middle of the fingers, so the lines start wide and are put right after the first look (`centred`).
        var fingers: [[Spot]] = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]].map { ids in
            let line = ids.map { q[$0] }, a = line[2], b = line[3], l = max(1, hypot(b.x - a.x, b.y - a.y))
            return line + [(x: b.x + (b.x - a.x) / l * 0.5 * fw, y: b.y + (b.y - a.y) / l * 0.5 * fw)]      // the tip and a nail lie past the last point
        }
        var room = [Double](repeating: 0.9 * fw, count: 5)          // how far a finger can reach to the side of its line
        let palm = [0, 1, 5, 9, 13, 17].map { q[$0] }
        // the ball of the thumb and the heel of the hand bulge out by more than two finger widths, the webs hardly pass the knuckles by one
        let palmBones: [(Bone, Double)] = [((q[17], q[0]), 2.5), ((q[0], q[1]), 2.5), ((q[1], q[2]), 2.5), ((q[1], q[5]), 2.1),
                                           ((q[5], q[9]), 1.2), ((q[9], q[13]), 1.2), ((q[13], q[17]), 1.2)]
        func far(_ p: Spot, _ b: Bone) -> Double {
            let abx = b.b.x - b.a.x, aby = b.b.y - b.a.y, l2 = abx * abx + aby * aby
            let t = l2 > 0 ? max(0, min(1, ((p.x - b.a.x) * abx + (p.y - b.a.y) * aby) / l2)) : 0
            return hypot(p.x - b.a.x - t * abx, p.y - b.a.y - t * aby)
        }
        func toFinger(_ p: Spot, _ f: Int) -> Double { (0..<4).reduce(Double.infinity) { min($0, far(p, (fingers[f][$1], fingers[f][$1 + 1]))) } }
        func inPalm(_ p: Spot) -> Bool {
            var c = false, j = palm.count - 1
            for i in 0..<palm.count {
                let a = palm[i], b = palm[j]
                if (a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x { c.toggle() }
                j = i
            }
            return c
        }
        func upArm(_ p: Spot) -> (along: Double, across: Double) {
            let rx = p.x - q[0].x, ry = p.y - q[0].y
            return (rx * ax.x + ry * ax.y, abs(rx * ax.y - ry * ax.x))
        }
        /// How near the end of where the hand can be: 1 on it, less inside, more outside.
        func reach(_ p: Spot) -> Double {
            if inPalm(p) { return 0 }
            let arm = upArm(p)
            if arm.along > -0.2 * axLen && arm.across < 0.9 * span { return arm.across / (0.9 * span) }
            var best = Double.infinity
            for (b, far1) in palmBones { best = min(best, far(p, b) / (far1 * fw)) }
            for f in 0..<5 where best > 0 { best = min(best, toFinger(p, f) / room[f]) }
            return best
        }

        // the part of the picture looked at: the hand with room for the table around it, and the arm up to the edge of the picture
        let pad = 2.2 * fw
        var x0 = q.map { $0.x }.min()! - pad, x1 = q.map { $0.x }.max()! + pad, y0 = q.map { $0.y }.min()! - pad, y1 = q.map { $0.y }.max()! + pad
        for side in [-0.9 * span, 0.9 * span] {
            let ex = q[0].x + ax.x * 3 * axLen - ax.y * side, ey = q[0].y + ax.y * 3 * axLen + ax.x * side
            x0 = min(x0, ex); x1 = max(x1, ex); y0 = min(y0, ey); y1 = max(y1, ey)
        }
        let X0 = max(0, Int(x0)), Y0 = max(0, Int(y0)), X1 = min(gw - 1, Int(x1)), Y1 = min(gh - 1, Int(y1))
        guard X1 - X0 > 40, Y1 - Y0 > 40 else { return nil }
        let w = X1 - X0 + 1, h = Y1 - Y0 + 1, n = w * h
        func at(_ p: Spot) -> Int? {
            let x = Int(p.x) - X0, y = Int(p.y) - Y0
            return p.x >= 0 && p.y >= 0 && x >= 0 && y >= 0 && x < w && y < h ? y * w + x : nil
        }
        func place(_ x: Int, _ y: Int) -> Spot { (x: Double(x + X0) + 0.5, y: Double(y + Y0) + 0.5) }

        let lab = colour(pic, g, X0, Y0, w, h)
        func seen(_ o: Int) -> Lab { (Double(lab[3 * o]), Double(lab[3 * o + 1]), Double(lab[3 * o + 2])) }

        // samples of both, on a fixed lattice: the same picture always gives the same outline
        var skin: [Lab] = [], table: [Lab] = []
        let step = max(2, Int((Double(n) / 9000).squareRoot()))
        for y in stride(from: step / 2, to: h, by: step) {
            for x in stride(from: step / 2, to: w, by: step) {
                let p = place(x, y)
                if inPalm(p) { skin.append(seen(y * w + x)); continue }
                let d = min((0..<5).reduce(Double.infinity) { min($0, toFinger(p, $1)) }, palmBones.reduce(Double.infinity) { min($0, far(p, $1.0)) })
                if d < 0.18 * fw { skin.append(seen(y * w + x)) }
                else if d > 1.3 * fw && reach(p) > 1 && upArm(p).along < -0.1 * span { table.append(seen(y * w + x)) }
            }
        }
        guard skin.count >= 30, table.count >= 30 else { return nil }
        var tables = groups(table, 4)
        let hands = groups(skin, 3)
        guard let main = hands.max(by: { $0.share < $1.share }), !tables.isEmpty else { return nil }
        // a small group of "skin" nearer to the table comes from points at the edge of a finger (measure.js)
        var skins = hands.filter { $0.share >= 0.15 || fit($0.m, tables, 0.45) > fit($0.m, [main], nil) }
        var apart = 100.0                                           // how far the hand's colour is from the table's (colourGap of measure.js)
        for t in tables where t.share >= 0.15 { apart = min(apart, away(t.m, [main])) }
        if apart < nearSkin && cutOut == nil { return nil }
        // on a table of nearly the skin's colour the colours count for less and the cut-out for more
        let trust: Double = !colours ? 0 : cutOut == nil ? 1 : max(0, min(1, (apart - nearSkin) / 8)), weight: Double = 2 + 6 * (1 - trust)

        var rim: [Int] = []
        for x in 0..<w { rim.append(x); rim.append((h - 1) * w + x) }
        for y in 0..<h { rim.append(y * w); rim.append(y * w + w - 1) }
        let middle = [0, 5, 9, 13, 17].reduce((x: 0.0, y: 0.0)) { (x: $0.x + q[$1].x / 5, y: $0.y + q[$1].y / 5) }

        /// The hand's area with the lines and colours as they are now, and how much each point looks like hand (over 0) or table (under 0).
        func area() -> (hold: [Bool], score: [Float])? {
            var score = [Float](repeating: -limit, count: n), allowed = [Bool](repeating: false, count: n)
            for y in 0..<h {
                for x in 0..<w {
                    let p = place(x, y), o = y * w + x
                    guard reach(p) < 1 else { continue }
                    allowed[o] = true
                    var d = 0.0
                    if trust > 0 { let c = seen(o); d = (fit(c, tables, 0.45) - fit(c, skins, nil)) * trust }
                    if let cut = cutOut { d += (2 * Double(cut(CGFloat(p.x * Double(g)), CGFloat(p.y * Double(g)))) - 1) * weight }
                    score[o] = Float(max(-Double(limit), min(Double(limit), d)))
                }
            }
            score = blurred(score, w, h)
            // a ring or a strap of the table's colour across a finger: hand all the same, when the finger goes on behind it
            for f in fingers {
                for k in 0..<3 {
                    let a = f[k], b = f[k + 1], l = max(1, hypot(b.x - a.x, b.y - a.y)), u = (x: (b.x - a.x) / l, y: (b.y - a.y) / l), m = Int(l)
                    func spot(_ i: Int, _ side: Double) -> Spot { (x: a.x + u.x * Double(i) - u.y * side, y: a.y + u.y * Double(i) + u.x * side) }
                    let on = (0...m).map { i in at(spot(i, 0)).map { score[$0] > 0 } ?? false }
                    guard let first = on.firstIndex(of: true), let last = on.lastIndex(of: true) else { continue }
                    for i in first...last where !on[i] {
                        for side in stride(from: -0.35 * fw, through: 0.35 * fw, by: 0.5) { if let o = at(spot(i, side)) { score[o] = max(score[o], 1) } }
                    }
                }
            }
            // the part joined to the palm, without its holes
            guard let seed = at(middle), score[seed] > 0 else { return nil }
            var hold = flood(from: [seed], w, h) { score[$0] > 0 && allowed[$0] }
            let outside = flood(from: rim.filter { !hold[$0] }, w, h) { !hold[$0] }
            for o in 0..<n where !outside[o] { hold[o] = true }
            return (opened(hold, w, h, max(1, Int(0.09 * fw)), seed), score)      // no hairs: threads of cloth, a cable, a line on the table
        }

        guard var found = area() else { return nil }
        if centred(&fingers, &room, fw, { at($0).map { found.hold[$0] } ?? false }) {
            // Between the fingers the table can look like nowhere else: the torch shines there, or the shadow of the hand lies on it. Now that the
            // fingers' places are known, these colours are learnt too.
            var gaps: [Lab] = []
            for k in 1..<4 {
                for j in 0..<3 {
                    let a0 = fingers[k][j], a1 = fingers[k][j + 1], b0 = fingers[k + 1][j], b1 = fingers[k + 1][j + 1], m = Int(max(1, hypot(a1.x - a0.x, a1.y - a0.y)))
                    for i in (j == 0 ? m * 6 / 10 : 0)..<m {                        // the web lies before that
                        let t = Double(i) / Double(m)
                        let a = (x: a0.x + (a1.x - a0.x) * t, y: a0.y + (a1.y - a0.y) * t), b = (x: b0.x + (b1.x - b0.x) * t, y: b0.y + (b1.y - b0.y) * t)
                        let wide = max(1, hypot(b.x - a.x, b.y - a.y))
                        for o in stride(from: room[k], to: wide - room[k + 1], by: 2) {
                            let p = (x: a.x + (b.x - a.x) * o / wide, y: a.y + (b.y - a.y) * o / wide)
                            if let e = at(p), toFinger(p, k) > room[k], toFinger(p, k + 1) > room[k + 1] { gaps.append(seen(e)) }
                        }
                    }
                }
            }
            // the place already says table, so a colour may be nearer to the skin's here than elsewhere (a lamp's white shine: 9.6)
            if gaps.count >= 60 { for t in groups(gaps, 3) where fit(t.m, tables, 0.45) > 12 && away(t.m, skins) > 7 { tables.append(t) } }
            // The side of the palm and of the wrist turned away from the lamp is darker than any skin seen so far, and the outline cut in there: the
            // colours just inside it are learnt as well.
            var side: [Lab] = []
            let r = max(3, Int(0.35 * fw)), hold = found.hold
            for y in stride(from: r, to: h - r, by: 2) {
                for x in stride(from: r, to: w - r, by: 2) where hold[y * w + x] {
                    let o = y * w + x
                    guard hold[o - 2], hold[o + 2], hold[o - 2 * w], hold[o + 2 * w], !(hold[o - r] && hold[o + r] && hold[o - r * w] && hold[o + r * w]) else { continue }
                    if upArm(place(x, y)).along > -0.7 * axLen { side.append(seen(o)) }
                }
            }
            if side.count >= 60 { for t in groups(side, 4) where fit(t.m, skins, nil) > 12 && away(t.m, tables) > nearSkin { skins.append(t) } }
            guard let again = area() else { return nil }
            found = again
        }
        let (hold, score) = found

        // every finger has to be in it, else the colours did not do
        var hit = 0, looks = 0
        for f in fingers {
            for k in 0..<3 {
                for i in 0..<6 {
                    let t = (Double(i) + 0.5) / 6
                    looks += 1
                    if let o = at((x: f[k].x + (f[k + 1].x - f[k].x) * t, y: f[k].y + (f[k + 1].y - f[k].y) * t)), hold[o] { hit += 1 }
                }
            }
        }
        guard hit * 100 >= 88 * looks else { return nil }

        // once round it, between the points inside and outside, where the score passes 0
        guard let ring = around(hold, score, w, h), ring.count >= 60 else { return nil }
        // an outline that runs along the end of where the hand can be has not found the hand's edge there: too much of that and it is no outline
        var lost = 0, all = 0
        for r in ring {
            let p: Spot = (x: r.x + Double(X0) + 0.5, y: r.y + Double(Y0) + 0.5)
            guard upArm(p).along < 0 else { continue }
            all += 1
            if reach(p) > 0.95 { lost += 1 }
        }
        guard all > 0, lost * 100 <= 8 * all else { return nil }
        return smooth(ring).map { CGPoint(x: ($0.x + Double(X0) + 0.5) * Double(g), y: ($0.y + Double(Y0) + 0.5) * Double(g)) }
    }

    /// Puts the lines of the fingers into the middle of what the first look took for hand, and the room beside them to a good third more than half their
    /// width. A finger that is not seen free on both sides moves like the others (the points are off to the same side). False when no finger is.
    private static func centred(_ fingers: inout [[Spot]], _ room: inout [Double], _ fw: Double, _ on: (Spot) -> Bool) -> Bool {
        func median(_ v: [Double]) -> Double { v.sorted()[v.count / 2] }
        var moved = [[Spot?]](repeating: [nil, nil], count: 5), half = [Double?](repeating: nil, count: 5)
        for f in 0..<5 {
            for (s, k) in [2, 1].enumerated() where f > 0 || k == 2 {               // the end segment, then the middle one
                let a = fingers[f][k], b = fingers[f][k + 1], l = max(1, hypot(b.x - a.x, b.y - a.y)), u = (x: (b.x - a.x) / l, y: (b.y - a.y) / l)
                var mids: [Double] = [], wides: [Double] = []
                for i in 1..<10 {
                    let c = (x: a.x + (b.x - a.x) * Double(i) / 10, y: a.y + (b.y - a.y) * Double(i) / 10)
                    func hand(_ o: Double) -> Bool { on((x: c.x - u.y * o, y: c.y + u.x * o)) }
                    guard let from = stride(from: 0, through: 0.5 * fw, by: 1).flatMap({ [$0, -$0] }).first(where: hand) else { continue }
                    var lo = from, hi = from
                    while hand(lo - 0.5) && lo > -1.4 * fw { lo -= 0.5 }
                    while hand(hi + 0.5) && hi < 1.4 * fw { hi += 0.5 }
                    if hi - lo > 0.55 * fw && hi - lo < 1.35 * fw { mids.append((lo + hi) / 2); wides.append((hi - lo) / 2) }
                }
                guard mids.count >= 5 else { continue }
                let o = median(mids)
                moved[f][s] = (x: -u.y * o, y: u.x * o)
                half[f] = max(half[f] ?? 0, median(wides))
            }
        }
        let known = (1..<5).flatMap { f in moved[f].compactMap { $0 } }
        guard known.count >= 3 else { return false }
        let usual: Spot = (x: median(known.map { $0.x }), y: median(known.map { $0.y }))
        for f in 0..<5 {
            guard f > 0 || moved[0][0] != nil else { continue }
            let end = moved[f][0] ?? moved[f][1] ?? usual, mid = f == 0 ? (x: 0, y: 0) : moved[f][1] ?? moved[f][0] ?? usual
            let by: [Spot] = [mid, mid, (x: (end.x + mid.x) / 2, y: (end.y + mid.y) / 2), end, end]
            for k in 0..<5 { fingers[f][k].x += by[k].x; fingers[f][k].y += by[k].y }
            if f > 0, let r = half[f] { room[f] = min(0.9 * fw, 1.35 * r + 1) }
        }
        return true
    }

    /// The picture's colours as Lab, three numbers a grid point.
    private static func colour(_ pic: Picture, _ g: Int, _ X0: Int, _ Y0: Int, _ w: Int, _ h: Int) -> [Float] {
        let linear: [Double] = (0..<1024).map { i in
            let x = Double(i) / 1023
            return x > 0.04045 ? pow((x + 0.055) / 1.055, 2.4) : x / 12.92
        }
        let root: [Double] = (0...2048).map { i in                  // cube root as Lab wants it
            let t = Double(i) / 2048
            return t > 0.008856 ? cbrt(t) : 7.787 * t + 16.0 / 116
        }
        func lin(_ v: Double) -> Double { linear[max(0, min(1023, Int(v / 255 * 1023 + 0.5)))] }
        func f(_ t: Double) -> Double { let u = max(0, min(1, t)) * 2048, i = min(2047, Int(u)); return root[i] + (root[i + 1] - root[i]) * (u - Double(i)) }
        var out = [Float](repeating: 0, count: 3 * w * h)
        for y in 0..<h {
            let iy = (y + Y0) * g, r0 = pic.luma + iy * pic.lumaRow, r1 = pic.luma + min(pic.h - 1, iy + 1) * pic.lumaRow
            let c = pic.chroma + (iy / 2) * pic.chromaRow
            for x in 0..<w {
                let ix = (x + X0) * g, i1 = min(pic.w - 1, ix + 1)
                let Y = Double(Int(r0[ix]) + Int(r0[i1]) + Int(r1[ix]) + Int(r1[i1])) / 4
                let cb = Double(c[ix]) - 128, cr = Double(c[ix + 1]) - 128
                let r = lin(Y + 1.402 * cr), gr = lin(Y - 0.3441 * cb - 0.7141 * cr), b = lin(Y + 1.772 * cb)
                let fx = f((0.4124 * r + 0.3576 * gr + 0.1805 * b) / 0.9505), fy = f(0.2126 * r + 0.7152 * gr + 0.0722 * b)
                let fz = f((0.0193 * r + 0.1192 * gr + 0.9505 * b) / 1.089)
                let o = 3 * (y * w + x)
                out[o] = Float(116 * fy - 16); out[o + 1] = Float(500 * (fx - fy)); out[o + 2] = Float(200 * (fy - fz))
            }
        }
        return out
    }

    /// Table and hand this near in colour (Lab) cannot be told apart by colour (NEAR_SKIN in measure.js).
    static let nearSkin = 11.0
    private static let limit: Float = 6                             // no single point counts for more, so that the edge stays half way

    /// Up to k groups of colours with middle and spread; `colourGroups` of measure.js.
    private static func groups(_ px: [(Double, Double, Double)], _ k: Int) -> [Group] {
        let byL = px.sorted { $0.0 < $1.0 }
        var mid = (0..<k).map { byL[min(px.count - 1, Int((Double($0) + 0.5) * Double(px.count) / Double(k)))] }
        var of = [Int](repeating: 0, count: px.count)
        for _ in 0..<12 {
            var sum = [(Double, Double, Double, Double)](repeating: (0, 0, 0, 0), count: k)
            for (i, c) in px.enumerated() {
                var best = 0, bd = Double.infinity
                for j in 0..<k {
                    let a = c.0 - mid[j].0, b = c.1 - mid[j].1, e = c.2 - mid[j].2, d = a * a + b * b + e * e
                    if d < bd { bd = d; best = j }
                }
                of[i] = best
                sum[best].0 += c.0; sum[best].1 += c.1; sum[best].2 += c.2; sum[best].3 += 1
            }
            for j in 0..<k where sum[j].3 > 0 { mid[j] = (sum[j].0 / sum[j].3, sum[j].1 / sum[j].3, sum[j].2 / sum[j].3) }
        }
        func median(_ v: [Double]) -> Double { v.sorted()[v.count / 2] }
        var out: [Group] = []
        for j in 0..<k {
            let own = px.indices.filter { of[$0] == j }.map { px[$0] }
            guard !own.isEmpty, Double(own.count) >= 0.03 * Double(px.count) else { continue }
            let m = (median(own.map { $0.0 }), median(own.map { $0.1 }), median(own.map { $0.2 }))
            func spread(_ d: [Double]) -> Double { max(9, median(d.map { $0 * $0 }) * 2.2) }
            let v = (spread(own.map { $0.0 - m.0 }), spread(own.map { $0.1 - m.1 }), spread(own.map { $0.2 - m.2 }))
            out.append(Group(share: Double(own.count) / Double(px.count), m: m, v: v, size: log(v.0 * v.1 * v.2),
                             len: (m.0 + 16) * (m.0 + 16) / v.0 + m.1 * m.1 / v.1 + m.2 * m.2 / v.2))
        }
        return out
    }

    /// How far a colour is from the nearest of the groups (Lab).
    private static func away(_ c: (Double, Double, Double), _ groups: [Group]) -> Double {
        var best = Double.infinity
        for q in groups {
            let a = c.0 - q.m.0, b = c.1 - q.m.1, e = c.2 - q.m.2
            best = min(best, (a * a + b * b + e * e).squareRoot())
        }
        return best
    }

    /// How badly a colour fits the groups; with `shade` a group's colour in shadow fits too. `colourFit` of measure.js.
    private static func fit(_ c: (Double, Double, Double), _ groups: [Group], _ shade: Double?) -> Double {
        let L = c.0 + 16, a = c.1, b = c.2
        var best = Double.infinity
        for q in groups {
            let mL = q.m.0 + 16
            var g = 1.0
            if let s = shade { g = min(1, max(s, (L * mL / q.v.0 + a * q.m.1 / q.v.1 + b * q.m.2 / q.v.2) / q.len)) }
            let dL = L - g * mL, da = a - g * q.m.1, db = b - g * q.m.2, vb = q.v.2 + 225 * (1 - g) * (1 - g)
            var d = dL * dL / q.v.0 + da * da / q.v.1 + db * db / vb + q.size
            if g < 1 { d += log(vb / q.v.2) + 2 * min(1, (1 - g) / 0.1) }
            best = min(best, d)
        }
        return best
    }

    /// The mean of 3 x 3 points: noise of single points goes, the edge stays where it is.
    private static func blurred(_ v: [Float], _ w: Int, _ h: Int) -> [Float] {
        var a = v, out = v
        for y in 0..<h { for x in 1..<(w - 1) { let o = y * w + x; a[o] = (v[o - 1] + v[o] + v[o + 1]) / 3 } }
        for y in 1..<(h - 1) { for x in 0..<w { let o = y * w + x; out[o] = (a[o - w] + a[o] + a[o + w]) / 3 } }
        return out
    }

    private static func flood(from seeds: [Int], _ w: Int, _ h: Int, _ ok: (Int) -> Bool) -> [Bool] {
        var out = [Bool](repeating: false, count: w * h), stack: [Int] = []
        for s in seeds where !out[s] { out[s] = true; stack.append(s) }
        while let o = stack.popLast() {
            let x = o % w, y = o / w
            if x > 0, !out[o - 1], ok(o - 1) { out[o - 1] = true; stack.append(o - 1) }
            if x < w - 1, !out[o + 1], ok(o + 1) { out[o + 1] = true; stack.append(o + 1) }
            if y > 0, !out[o - w], ok(o - w) { out[o - w] = true; stack.append(o - w) }
            if y < h - 1, !out[o + w], ok(o + w) { out[o + w] = true; stack.append(o + w) }
        }
        return out
    }

    /// Without whatever is thinner than 2 r + 1 points; the edge of the rest stays. Only the part that holds the seed.
    private static func opened(_ v: [Bool], _ w: Int, _ h: Int, _ r: Int, _ seed: Int) -> [Bool] {
        func grown(_ a: [Bool], _ want: Bool) -> [Bool] {           // points with a `want` within r (a square, by rows and then columns)
            var b = [Bool](repeating: false, count: w * h), c = b
            for y in 0..<h {
                var last = -1 << 20
                for x in 0..<w { if a[y * w + x] == want { last = x }; if x - last <= r { b[y * w + x] = true } }
                last = 1 << 20
                for x in stride(from: w - 1, through: 0, by: -1) { if a[y * w + x] == want { last = x }; if last - x <= r { b[y * w + x] = true } }
            }
            for x in 0..<w {
                var last = -1 << 20
                for y in 0..<h { if b[y * w + x] { last = y }; if y - last <= r { c[y * w + x] = true } }
                last = 1 << 20
                for y in stride(from: h - 1, through: 0, by: -1) { if b[y * w + x] { last = y }; if last - y <= r { c[y * w + x] = true } }
            }
            return c
        }
        let core = grown(v, false).map { !$0 }
        guard core[seed] else { return v }
        let back = grown(flood(from: [seed], w, h) { core[$0] }, true)
        // grown one point more than it was thinned, inside the old area: round ends keep their form
        let round = grown(back, true)
        return (0..<(w * h)).map { v[$0] && (back[$0] || round[$0]) }
    }

    /// The outline of the area as points between the grid's points, in order. Follows the cracks between in and out with the inside on the right.
    private static func around(_ v: [Bool], _ score: [Float], _ w: Int, _ h: Int) -> [(x: Double, y: Double)]? {
        func on(_ x: Int, _ y: Int) -> Bool { x >= 0 && y >= 0 && x < w && y < h && v[y * w + x] }
        guard let first = v.firstIndex(of: true) else { return nil }
        // corner (cx, cy) is the upper left one of point (cx, cy); directions: right, down, left, up
        let sx = first % w, sy = first / w, step = [(1, 0), (0, 1), (-1, 0), (0, -1)]
        var cx = sx, cy = sy, dir = 0, out: [(x: Double, y: Double)] = []
        for _ in 0..<(4 * w * h) {
            // the points on the right and left of the crack ahead
            let right: (Int, Int), left: (Int, Int)
            switch dir {
            case 0: right = (cx, cy); left = (cx, cy - 1)
            case 1: right = (cx - 1, cy); left = (cx, cy)
            case 2: right = (cx - 1, cy - 1); left = (cx - 1, cy)
            default: right = (cx, cy - 1); left = (cx - 1, cy - 1)
            }
            if on(left.0, left.1) { dir = (dir + 3) % 4; continue }
            if !on(right.0, right.1) { dir = (dir + 1) % 4; continue }
            let a = max(0.01, Double(score[right.1 * w + right.0]))
            let inside = left.0 >= 0 && left.1 >= 0 && left.0 < w && left.1 < h
            let b = inside ? min(-0.01, Double(score[left.1 * w + left.0])) : -a
            let t = a / (a - b)
            out.append((x: Double(right.0) + Double(left.0 - right.0) * t, y: Double(right.1) + Double(left.1 - right.1) * t))
            cx += step[dir].0; cy += step[dir].1
            if cx == sx && cy == sy { return out }
        }
        return nil
    }

    /// Points evenly 2 apart, each on the parabola through its neighbours (over 9): takes the steps of the grid out and, unlike a running mean, does not
    /// pull fingertips in and the gaps between the fingers out.
    private static func smooth(_ p: [(x: Double, y: Double)]) -> [(x: Double, y: Double)] {
        var along = [0.0]
        for i in 0..<p.count { let a = p[i], b = p[(i + 1) % p.count]; along.append(along[i] + hypot(b.x - a.x, b.y - a.y)) }
        let m = max(12, Int(along[p.count] / 2)), gap = along[p.count] / Double(m)
        var even: [(x: Double, y: Double)] = [], k = 0
        for i in 0..<m {
            let s = Double(i) * gap
            while k < p.count - 1 && along[k + 1] < s { k += 1 }
            let a = p[k], b = p[(k + 1) % p.count], t = (s - along[k]) / max(1e-9, along[k + 1] - along[k])
            even.append((x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t))
        }
        let c = [-21.0, 14, 39, 54, 59, 54, 39, 14, -21]             // Savitzky-Golay, second order, nine points; they add up to 231
        return (0..<m).map { i in
            var x = 0.0, y = 0.0
            for j in 0..<9 { let e = even[(i + j - 4 + m) % m]; x += c[j] * e.x / 231; y += c[j] * e.y / 231 }
            return (x: x, y: y)
        }
    }
}
