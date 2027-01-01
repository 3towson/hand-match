import Foundation
import ARKit
import Vision
import AVFoundation
import SwiftUI

/// Where the phone is, seen from the hand. Only frames from straight above (center, under 8°) are saved since
/// 2026-12-17: on the owner's scans, tilted frames made hand length shorter and hand width wider (docs/HISTORY.md), and
/// the little-finger side could hardly be reached. The other zones are kept to report where skipped frames were.
enum Zone: Int {
    case center, thumb, little, fingers, wrist
    var key: String { ["center", "thumb", "little", "fingers", "wrist"][rawValue] }   // for manifest.json
}

final class ScanModel: NSObject, ObservableObject, ARSessionDelegate {
    let session = ARSession()
    let palmUp: Bool

    @Published var points: [CGPoint] = []          // 21 hand points in view coordinates
    @Published var template: [CGPoint]? = nil      // the user's 21 hand points when "ถ่ายกรอบมือ" was pressed
    @Published var templateEdge: [CGPoint]? = nil  // the hand's own edge then (view coordinates), when Vision found it
    @Published var makingTemplate = false          // "ถ่ายกรอบมือ" pressed, waiting for a frame to make it from
    @Published var handFits = false                // the hand on screen matches the outline in size and place
    @Published var canCapture = false              // hand ready and the phone straight above it
    @Published var message = "วางมือบนโต๊ะ ถือมือถือตรงเหนือมือ 30–35 ซม. แล้วกด ถ่ายกรอบมือ"
    @Published var tilt: Double = 0
    // The same for a camera screen that says it in its own words (Hand Match, GuideView):
    @Published private(set) var trouble: String? = nil     // before a scan: what keeps it from starting, worst first
    @Published private(set) var going = false              // during a scan: nothing is in the way
    @Published private(set) var level = false              // the phone is straight above the hand
    @Published private(set) var lit = false                // the palm is neither too dark nor glaring
    @Published private(set) var beyond: CGSize? = nil      // where the phone is beside the hand, in degrees as on the screen (+ right, + down); nil: not known
    @Published private(set) var saving = false             // the scan is over and being written
    private var startWithOutline = false                   // begin() was pressed: the scan starts as soon as the outline is made
    @Published var saved = 0                       // frames saved in all rounds
    static let straightFrames = 12                 // frames from straight above that make one round
    /// A scan is 3 placements: after each round the hand is lifted and put down again, and the engine averages the
    /// rounds. Frames of one placement agree within about 0.5 mm, but placing the hand again changed hand length by up
    /// to about 2 mm (2026-12-17), so it is the placements that have to be averaged. It need not come back to the same
    /// place: once it lies still the app makes a new outline and starts the round by itself.
    static let rounds = 3
    /// false (Hand Match Dev from version 29.2, Hand Match from 37.1): the rounds follow each other by themselves and the hand stays where it is, because lifting it
    /// is a burden (the owner, 2026-12-31). What that costs: docs/HISTORY.md, version 29.2.
    let lifting: Bool
    /// true (Hand Match Dev from version 29.3, Hand Match from 37.1): the outline follows the hand's edge in the picture itself (snugEdge), not Vision's
    /// cut-out alone (handEdge).
    let snug: Bool
    /// true (Hand Match Dev in version 32 only, given up in 33): after the rounds the hand stays where it is and the phone leans over it, once from the thumb's side and
    /// once from the little finger's, for the thickness of the fingers (web/measure/lean.js).
    let leanAfter: Bool
    static let leanFrames = 8                      // pictures from each side
    /// Degrees beside the hand. Less than 30 says little about the thickness (an edge 0.5 mm off makes 2-4 mm of it at 20), and from over 50 the next finger hides more and more.
    static let leanFrom = 33.0, leanTo = 54.0, leanAlong = 20.0
    /// How a side of the hand is called on the screen: the hand lies palm up, fingers away from its owner.
    static func sideName(_ side: Zone) -> String { side == .thumb ? "นิ้วโป้ง" : "นิ้วก้อย" }
    @Published private(set) var leaning = false    // the rounds are done, the sides are being taken
    @Published private(set) var leanSaved: [Zone: Int] = [:]
    @Published private(set) var beside = 0.0       // degrees the phone is beside the hand now, + on the thumb's side
    @Published private(set) var thumbRight = true  // the thumb is on the right of the screen
    private var leanSkipped: [String: Int] = [:]   // why looked-at frames of this part were not kept, for manifest.json
    private var outline: [String: Any] = [:]       // which way the last outline came about and how long it took, for manifest.json
    /// On a sheet of A4 (from version 30.1) the outline lies on the table, not on the screen: template and templateEdge are these points of the world as
    /// the camera sees them now (showPinned). Fixed to the screen it was up to 8% of the hand off during a round, with the phone in a hand; so 1.7%
    /// (five scans of the iPhone XR, ARKit's own camera positions). `taken`: the hand on screen when it was made, which says how far the phone is.
    private var pinned: (points: [simd_float3], edge: [simd_float3], taken: [CGPoint])?
    private var lastPin = 0.0
    @Published var round = 1                       // the placement being scanned
    @Published var roundSaved = 0                  // frames saved in this round
    @Published var betweenRounds = false           // a round is done: waiting for the hand to be put down again
    @Published private(set) var lifted = false     // between rounds: the hand has been off the table since the round ended
    @Published var scanning = false
    @Published var handReady = false
    @Published var finishedURL: URL? = nil
    @Published var torchOn = false
    @Published var supported = Paper.canScan                 // with LiDAR, or without it on a sheet of paper

    var viewportSize: CGSize = .zero
    /// Why looked-at frames were not saved during the scan, as "zone: reason" → count, written to manifest.json as
    /// "skipped". The zone is where the phone was in the last frame with the table found (for "no hand" too).
    private var skipped: [String: Int] = [:]
    private var lastZone: Zone = .center
    /// Palm brightness (0-255, the camera's own luminance around the palm centre) below which no frame is kept, for the wrist crease.
    /// `SteadyLight` brightens the picture towards 140 first; this is for where it cannot. 12 scans made darker, on their own table and
    /// on a white one: hand length in all that had it down to 110 (on white to 104), one lost at 95. It was 150 until version 24.1, set on 2026-12-17 from
    /// numbers read off the saved JPEGs, which say about 10 more, and before the crease was looked for in all frames together.
    /// With a sheet of paper 95: the camera sets itself by the white sheet, and in five photos of an iPhone XR (2026-12-27) the crease was found
    /// at 110-123, in copies darkened to about 94 too, at about 80 in three of five.
    static var minBrightness: Double { Paper.mode ? 95 : 110 }
    /// Over this the skin is bleached and the crease is gone too (sun, or the torch close by). The brightest of 93 real scans had 229.
    static let maxBrightness = 243.0
    private var brightness: Double? = nil
    private var brightnessTime: TimeInterval = 0   // of the picture it was read from
    /// Too dark for the wrist crease, and the camera cannot make up for it (or not yet tried: then `light.brightening` says to wait).
    private var tooDark: Bool { !light.brightening && brightness.map { $0 < ScanModel.minBrightness } ?? false }
    private var darkHint: String {
        torchOn ? "ฝ่ามือยังมืดไป ขยับให้พ้นเงาตัวเองและเงามือถือ หรือปูแผ่นสีเข้มรองมือ" : "มืดไป รอยพับข้อมือจะไม่ชัด กดปุ่ม ไฟฉาย หรือเปิดไฟห้อง"
    }
    /// The table has nearly the hand's own colour: hand width comes out 1-1.6 mm too large and the fingers cannot be measured from the
    /// side (2026-12-25). A warning only: hand length holds up.
    @Published private(set) var tableLikeSkin = false
    private var gaps: [Double] = []                // the last looks at how far the two colours are apart
    private let light = SteadyLight()
    private let tick = UIImpactFeedbackGenerator(style: .light)   // a light tap for every saved frame
    private var busy = false
    private var lastTime: TimeInterval = 0
    private let visionQueue = DispatchQueue(label: "scan.vision", qos: .userInitiated)
    private var writer: ScanWriter?
    private var lastSaveTime: TimeInterval = 0
    private var rest: [simd_float3] = []           // where the palm lay when the round ended (liftSpots, world)
    private var restInView = true
    private var liftLooks = 0
    private var roundEnd: TimeInterval = 0
    private var lifts: [[String: Any]] = []        // how each lift was seen and the next round started, written to manifest.json
    private var settling: [(t: TimeInterval, at: simd_float3)] = []    // after a lift: where the palm has lain in the last looks
    private var nextAsked = false                  // the next round was started with the button, not by the hand lying still

    // without LiDAR: the sheet of paper under the hand (Paper.swift; the section at the end of this class)
    let paper = PaperFinder()
    @Published private(set) var sheet: [CGPoint] = []      // its corners in view coordinates, while it is known where it lies
    private var corners: [simd_float3] = []        // its corners in the world
    private var paperWhy = ""                      // why it was not found at the last look
    private var paperLook: TimeInterval = 0
    private var paperMissed = false                // the last look did not find it, the one before did: one miss does not count
    private var sizes: [Float] = []                // of the hand in this round's frames, as if it lay on the table (handSize)
    private var restSize: Float? = nil             // the same for the last whole round
    private var goneSince: TimeInterval? = nil     // between rounds: no hand in view since then

    static let jointOrder: [VNHumanHandPoseObservation.JointName] = [
        .wrist, .thumbCMC, .thumbMP, .thumbIP, .thumbTip,
        .indexMCP, .indexPIP, .indexDIP, .indexTip,
        .middleMCP, .middlePIP, .middleDIP, .middleTip,
        .ringMCP, .ringPIP, .ringDIP, .ringTip,
        .littleMCP, .littlePIP, .littleDIP, .littleTip,
    ]

    init(palmUp: Bool, lifting: Bool = true, snug: Bool = false, lean: Bool = false) {
        self.palmUp = palmUp
        self.leanAfter = lean && palmUp
        self.lifting = lifting
        self.snug = snug
        super.init()
        session.delegate = self
        if Paper.mode { message = "วางมือบนกระดาษ A4 ถือมือถือตรงเหนือมือ 30–35 ซม. ให้เห็นกระดาษทั้งแผ่น" }
    }

    // MARK: session

    func run() {
        guard supported else { message = Paper.cannotScan; return }
        if pinned != nil { clearTemplate() }                       // the world starts anew: nothing says where the old outline lies in it
        let config = ARWorldTrackingConfiguration()
        if Paper.mode { forgetPaper() } else { config.frameSemantics = [.sceneDepth] }
        config.planeDetection = [.horizontal]
        session.run(config, options: [.resetTracking, .removeExistingAnchors])
    }

    func pause() {
        light.stop()
        setTorch(false)
        session.pause()
    }

    func setTorch(_ on: Bool) {
        guard let device = AVCaptureDevice.default(for: .video), device.hasTorch else { return }
        do {
            try device.lockForConfiguration()
            device.torchMode = on ? .on : .off
            device.unlockForConfiguration()
            torchOn = on
        } catch {
            torchOn = false
        }
    }

    // MARK: scan control

    /// Make the outline for this scan from the hand as it lies now: the next frame with the hand ready is used
    /// (the hand's edge takes Vision a moment, so it is found on the Vision queue, not here).
    func captureTemplate() {
        guard canCapture, !makingTemplate else { return }
        makingTemplate = true
        message = "ถือนิ่ง ๆ กำลังทำกรอบมือ…"
    }

    /// One press instead of two: makes the outline from the next good picture and starts the scan with it.
    func begin() {
        guard canCapture, !makingTemplate, !scanning, !saving else { return }
        clearTemplate()
        startWithOutline = true
        makingTemplate = true
    }

    func clearTemplate() {
        startWithOutline = false
        template = nil
        templateEdge = nil
        pinned = nil
        makingTemplate = false
        handFits = false
    }

    func start() {
        guard !scanning, template != nil, !Paper.mode || corners.count == 4 else { return }
        do { writer = try ScanWriter() } catch { message = "บันทึกไฟล์ไม่ได้: \(error.localizedDescription)"; return }
        if tooDark, !torchOn { setTorch(true) }   // too dark for the crease
        saved = 0
        round = 1
        roundSaved = 0
        betweenRounds = false
        lifts = []
        skipped = [:]
        leaning = false
        leanSaved = [:]
        leanSkipped = [:]
        sizes = []
        restSize = nil
        tick.prepare()
        scanning = true
        message = "รอบ 1/\(ScanModel.rounds): ถือมือถือนิ่ง ๆ ตรงเหนือมือ ให้มืออยู่ในกรอบ"
    }

    /// The button for the next round, for when the app does not start it by itself: a new outline first, then the round.
    func startNextRound() {
        guard scanning, betweenRounds, lifted, canCapture, !makingTemplate else { return }
        nextAsked = true
        makingTemplate = true
    }

    /// The hand has been lifted and put down again, wherever it is now, and has its new outline: scan the next round.
    private func nextRound(at t: TimeInterval) {
        guard scanning, betweenRounds, lifted, round < ScanModel.rounds else { return }
        if var last = lifts.popLast() {
            last["again"] = t - roundEnd
            last["button"] = nextAsked
            lifts.append(last)
        }
        round += 1
        roundSaved = 0
        sizes = []
        betweenRounds = false
        tick.impactOccurred(intensity: 1)
        message = "รอบ \(round)/\(ScanModel.rounds): ถือมือถือนิ่ง ๆ ตรงเหนือมือ"
    }

    func cancel() {
        scanning = false
        writer?.discard()
        writer = nil
    }

    func finish() {
        guard scanning, let w = writer else { return }
        scanning = false
        saving = true
        betweenRounds = false
        message = "กำลังบันทึก…"
        var extra: [String: Any] = ["lifts": lifts, "lifting": lifting]
        if snug { extra["outline"] = outline }
        if leanAfter { extra["leaned"] = ["thumb": leanSaved[.thumb] ?? 0, "little": leanSaved[.little] ?? 0, "skipped": leanSkipped] as [String: Any] }
        leaning = false
        if Paper.mode { extra["paper"] = Paper.size; extra["model"] = Paper.model }
        w.finish(palmUp: palmUp, skipped: skipped, extra: extra) { [weak self] url in
            guard let self = self else { return }
            self.saving = false
            if let url = url {
                People.setName(UserDefaults.standard.string(forKey: "person") ?? "", of: url)   // typed in on the home screen
                self.finishedURL = url
            } else { self.message = "ยังไม่มีเฟรมที่ใช้ได้ ลองสแกนใหม่" }
            self.writer = nil
        }
    }

    // MARK: per frame

    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        let t = frame.timestamp
        showPinned(frame)
        guard !busy, t - lastTime >= 0.12, viewportSize.width > 0 else { return }
        busy = true
        lastTime = t
        light.look(at: t, palm: brightness.map { (light: $0, at: brightnessTime) }, saving: scanning && !betweenRounds)
        let image = frame.capturedImage
        let W = CGFloat(CVPixelBufferGetWidth(image)), H = CGFloat(CVPixelBufferGetHeight(image))
        let display = frame.displayTransform(for: .portrait, viewportSize: viewportSize)
        let wantEdge = makingTemplate, snug = self.snug
        visionQueue.async { [weak self] in
            let hand = ScanModel.detectHand(image, W, H)
            let began = Date()
            let close: [CGPoint]? = wantEdge && snug ? hand.flatMap({ ScanModel.snugEdge(image, W, H, $0) }) : nil
            let edge: [CGPoint]? = close ?? (wantEdge ? hand.flatMap({ ScanModel.handEdge(image, W, H, $0) }) : nil)
            let way = close != nil ? "snug" : edge != nil ? "cut-out" : "points", took = Int(Date().timeIntervalSince(began) * 1000)
            let shine = hand.flatMap { ScanModel.palmBrightness(image, $0) }
            let gap = hand.flatMap { ScanModel.tableGap(image, $0) }
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.brightness = shine
                self.brightnessTime = t
                self.note(gap)
                if wantEdge && hand != nil { self.outline = ["way": way, "ms": took] }
                self.handle(frame: frame, hand: hand, edge: edge, triedEdge: wantEdge && hand != nil, W: W, H: H, display: display)
                self.busy = false
            }
        }
    }

    static func detectHand(_ buffer: CVPixelBuffer, _ W: CGFloat, _ H: CGFloat) -> [CGPoint]? {
        detectHand(VNImageRequestHandler(cvPixelBuffer: buffer, orientation: .up, options: [:]), W, H)
    }

    static func detectHand(_ handler: VNImageRequestHandler, _ W: CGFloat, _ H: CGFloat) -> [CGPoint]? {
        let request = VNDetectHumanHandPoseRequest()
        request.maximumHandCount = 1
        do { try handler.perform([request]) } catch { return nil }
        guard let obs = request.results?.first, let pts = try? obs.recognizedPoints(.all) else { return nil }
        var out: [CGPoint] = []
        for name in jointOrder {
            guard let p = pts[name], p.confidence > 0.3 else { return nil }
            out.append(CGPoint(x: p.location.x * W, y: (1 - p.location.y) * H))   // Vision: origin bottom-left
        }
        return out
    }

    /// The hand's edge in image pixels as the picture's own colours show it (HandEdge), with Vision's cut-out of the subject under the palm where they
    /// do not decide. nil when neither finds the whole hand: handEdge is tried then, as before version 29.3.
    static func snugEdge(_ buffer: CVPixelBuffer, _ W: CGFloat, _ H: CGFloat, _ hand: [CGPoint]) -> [CGPoint]? {
        guard hand.count == 21, CVPixelBufferGetPlaneCount(buffer) >= 2 else { return nil }
        var centre = CGPoint.zero
        for i in [0, 5, 9, 13, 17] { centre.x += hand[i].x / 5; centre.y += hand[i].y / 5 }
        let request = VNGenerateForegroundInstanceMaskRequest()
        let handler = VNImageRequestHandler(cvPixelBuffer: buffer, orientation: .up, options: [:])
        var mask: CVPixelBuffer? = nil
        if (try? handler.perform([request])) != nil, let obs = request.results?.first,
           let label = withMask(obs.instanceMask, { at, _ in Int(at(centre.x / W, centre.y / H)) }), label > 0 {
            mask = try? obs.generateScaledMaskForImage(forInstances: IndexSet(integer: label), from: handler)
        }
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        guard let yBase = CVPixelBufferGetBaseAddressOfPlane(buffer, 0), let cBase = CVPixelBufferGetBaseAddressOfPlane(buffer, 1) else { return nil }
        let picture = HandEdge.Picture(w: CVPixelBufferGetWidthOfPlane(buffer, 0), h: CVPixelBufferGetHeightOfPlane(buffer, 0),
                                       luma: UnsafePointer(yBase.assumingMemoryBound(to: UInt8.self)), lumaRow: CVPixelBufferGetBytesPerRowOfPlane(buffer, 0),
                                       chroma: UnsafePointer(cBase.assumingMemoryBound(to: UInt8.self)), chromaRow: CVPixelBufferGetBytesPerRowOfPlane(buffer, 1))
        let helped: [CGPoint]?? = mask.flatMap { m in
            withMask(m) { at, full in
                withoutActuallyEscaping(at) { look in HandEdge.trace(picture, hand: hand, cutOut: { x, y in look(x / W, y / H) / full }) }
            }
        }
        return (helped ?? nil) ?? HandEdge.trace(picture, hand: hand, cutOut: nil)
    }

    /// The hand's own edge in image pixels, for the outline: Vision's subject cut-out (iOS 17) for the subject under
    /// the palm, kept to the area around the tracked points (palm, fingers within 0.9 finger widths of their bones,
    /// wrist and forearm) so a sheet of paper or the table can never join it, then the boundary of that area, traced
    /// on a grid about 640 cells wide and smoothed. nil when the cut-out misses part of the fingers: the outline is
    /// then drawn from the points alone.
    static func handEdge(_ buffer: CVPixelBuffer, _ W: CGFloat, _ H: CGFloat, _ hand: [CGPoint]) -> [CGPoint]? {
        let request = VNGenerateForegroundInstanceMaskRequest()
        let handler = VNImageRequestHandler(cvPixelBuffer: buffer, orientation: .up, options: [:])
        guard (try? handler.perform([request])) != nil, let obs = request.results?.first else { return nil }
        var centre = CGPoint.zero
        for i in [0, 5, 9, 13, 17] { centre.x += hand[i].x / 5; centre.y += hand[i].y / 5 }
        // instanceMask: a small map of subject numbers, 0 = background
        guard let label = withMask(obs.instanceMask, { at, _ in Int(at(centre.x / W, centre.y / H)) }), label > 0,
              let mask = try? obs.generateScaledMaskForImage(forInstances: IndexSet(integer: label), from: handler)
        else { return nil }

        let g = max(1, W / 640), gw = Int(W / g), gh = Int(H / g)       // grid step in image pixels, grid size
        let q = hand.map { CGPoint(x: $0.x / g, y: $0.y / g) }            // hand points in grid cells
        let span = hypot(q[5].x - q[17].x, q[5].y - q[17].y), fw = span / 3.3
        let ax = CGPoint(x: q[0].x - q[9].x, y: q[0].y - q[9].y), axLen = max(1, hypot(ax.x, ax.y))
        let palm = [0, 1, 5, 9, 13, 17].map { q[$0] }
        var fingerBones: [(CGPoint, CGPoint)] = [], bones: [(CGPoint, CGPoint)] = []
        for chain in [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]] {
            for k in 0..<(chain.count - 1) { fingerBones.append((q[chain[k]], q[chain[k + 1]])) }
        }
        bones = fingerBones
        for k in 0..<palm.count { bones.append((palm[k], palm[(k + 1) % palm.count])) }
        func segDist(_ p: CGPoint, _ a: CGPoint, _ b: CGPoint) -> CGFloat {
            let abx = b.x - a.x, aby = b.y - a.y, l2 = abx * abx + aby * aby
            let t = l2 > 0 ? max(0, min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / l2)) : 0
            return hypot(p.x - a.x - t * abx, p.y - a.y - t * aby)
        }
        func inPalm(_ p: CGPoint) -> Bool {
            var c = false, j = palm.count - 1
            for i in 0..<palm.count {
                let a = palm[i], b = palm[j]
                if (a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x { c.toggle() }
                j = i
            }
            return c
        }
        func near(_ p: CGPoint) -> Bool {
            if inPalm(p) { return true }
            let rx = p.x - q[0].x, ry = p.y - q[0].y
            let along = (rx * ax.x + ry * ax.y) / axLen, across = abs(rx * ax.y - ry * ax.x) / axLen
            if along > -0.2 * axLen && along < 3 * axLen && across < 0.75 * span { return true }   // wrist and forearm
            return bones.contains { segDist(p, $0.0, $0.1) < 0.9 * fw }
        }

        var keep = [Bool](repeating: false, count: gw * gh)
        let coverage: Int? = withMask(mask) { at, full in
            for y in 0..<gh {
                for x in 0..<gw {
                    let c = CGPoint(x: CGFloat(x) + 0.5, y: CGFloat(y) + 0.5)
                    if at(c.x * g / W, c.y * g / H) > 0.5 * full { keep[y * gw + x] = near(c) }
                }
            }
            var hit = 0
            for (a, b) in fingerBones {
                for k in 0..<6 {
                    let t = (CGFloat(k) + 0.5) / 6
                    if at((a.x + (b.x - a.x) * t) * g / W, (a.y + (b.y - a.y) * t) * g / H) > 0.5 * full { hit += 1 }
                }
            }
            return hit * 100 / (fingerBones.count * 6)
        }
        guard let cov = coverage, cov >= 85 else { return nil }

        // the part joined to the palm centre
        let cx = Int(centre.x / g), cy = Int(centre.y / g)
        guard cx >= 0, cy >= 0, cx < gw, cy < gh, keep[cy * gw + cx] else { return nil }
        var region = [Bool](repeating: false, count: gw * gh)
        var stack = [cy * gw + cx]
        region[cy * gw + cx] = true
        let steps = [(1, 0), (-1, 0), (0, 1), (0, -1)]
        while let o = stack.popLast() {
            let x = o % gw, y = o / gw
            for (dx, dy) in steps {
                let nx = x + dx, ny = y + dy
                guard nx >= 0, ny >= 0, nx < gw, ny < gh else { continue }
                let n = ny * gw + nx
                if keep[n] && !region[n] { region[n] = true; stack.append(n) }
            }
        }

        // its boundary: Moore-neighbour tracing from the first cell in reading order, until the first step repeats
        guard let first = region.firstIndex(of: true) else { return nil }
        let ring = [(1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1)]   // clockwise on screen
        func inside(_ x: Int, _ y: Int) -> Bool { x >= 0 && y >= 0 && x < gw && y < gh && region[y * gw + x] }
        let start = (first % gw, first / gw)
        var cur = start, back = 4                                 // the cell west of the start is outside
        var second: (Int, Int)? = nil
        var cells = [start]
        for _ in 0..<(4 * gw * gh) {
            var next: (Int, Int)? = nil
            for k in 1...8 {
                let d = (back + k) % 8, n = (cur.0 + ring[d].0, cur.1 + ring[d].1)
                guard inside(n.0, n.1) else { continue }
                let b = (back + k - 1) % 8, bx = cur.0 + ring[b].0 - n.0, by = cur.1 + ring[b].1 - n.1
                back = ring.firstIndex(where: { $0.0 == bx && $0.1 == by }) ?? 4   // last outside cell, seen from n
                next = n
                break
            }
            guard let n = next else { break }
            if let s = second {
                if cur == start && n == s { break }
            } else {
                second = n
            }
            cur = n
            cells.append(n)
        }
        if cells.count > 1, let last = cells.last, last == start { cells.removeLast() }
        guard cells.count >= 30 else { return nil }
        let m = cells.count, r = 3
        var out: [CGPoint] = []
        for i in stride(from: 0, to: m, by: 2) {
            var sx: CGFloat = 0, sy: CGFloat = 0
            for k in -r...r { let c = cells[(i + k + m) % m]; sx += CGFloat(c.0); sy += CGFloat(c.1) }
            out.append(CGPoint(x: (sx / CGFloat(2 * r + 1) + 0.5) * g, y: (sy / CGFloat(2 * r + 1) + 0.5) * g))
        }
        return out
    }

    /// Mean brightness (0-255) of the camera image in an 80-pixel square at the palm centre, from the luminance plane.
    static func palmBrightness(_ buffer: CVPixelBuffer, _ hand: [CGPoint]) -> Double? {
        guard CVPixelBufferGetPlaneCount(buffer) >= 1 else { return nil }
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddressOfPlane(buffer, 0) else { return nil }
        let w = CVPixelBufferGetWidthOfPlane(buffer, 0), h = CVPixelBufferGetHeightOfPlane(buffer, 0)
        let bpr = CVPixelBufferGetBytesPerRowOfPlane(buffer, 0)
        let W = CGFloat(CVPixelBufferGetWidth(buffer)), H = CGFloat(CVPixelBufferGetHeight(buffer))
        var cx: CGFloat = 0, cy: CGFloat = 0
        for i in [0, 5, 9, 13, 17] { cx += hand[i].x / 5; cy += hand[i].y / 5 }
        let px = Int(cx / W * CGFloat(w)), py = Int(cy / H * CGFloat(h))
        let luma = base.assumingMemoryBound(to: UInt8.self)
        var sum = 0, n = 0
        for y in stride(from: max(0, py - 40), to: min(h, py + 40), by: 4) {
            for x in stride(from: max(0, px - 40), to: min(w, px + 40), by: 4) { sum += Int(luma[y * bpr + x]); n += 1 }
        }
        return n > 0 ? Double(sum) / Double(n) : nil
    }

    /// How far (Lab) the table beyond the four fingertips is from the colour of the fingers. On the scans so far 11-16 on the table that
    /// did not work and 22 or more on the others (the engine page looks more closely: colourGap in web/measure/measure.js).
    private static let nearSkin = 19.0
    static func tableGap(_ buffer: CVPixelBuffer, _ hand: [CGPoint]) -> Double? {
        guard hand.count == 21, CVPixelBufferGetPlaneCount(buffer) >= 2 else { return nil }
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        guard let yBase = CVPixelBufferGetBaseAddressOfPlane(buffer, 0), let cBase = CVPixelBufferGetBaseAddressOfPlane(buffer, 1) else { return nil }
        let w = CVPixelBufferGetWidthOfPlane(buffer, 0), h = CVPixelBufferGetHeightOfPlane(buffer, 0)
        let yRow = CVPixelBufferGetBytesPerRowOfPlane(buffer, 0), cRow = CVPixelBufferGetBytesPerRowOfPlane(buffer, 1)
        let luma = yBase.assumingMemoryBound(to: UInt8.self), chroma = cBase.assumingMemoryBound(to: UInt8.self)
        /// The colour of a patch about 13 pixels wide, as Lab.
        func lab(_ p: CGPoint) -> [Double]? {
            let px = Int(p.x), py = Int(p.y)
            guard px > 8, py > 8, px < w - 9, py < h - 9 else { return nil }
            var y = 0.0, cb = 0.0, cr = 0.0, n = 0.0
            for j in stride(from: py - 6, through: py + 6, by: 2) {
                for i in stride(from: px - 6, through: px + 6, by: 2) {
                    let c = (j / 2) * cRow + (i / 2) * 2
                    y += Double(luma[j * yRow + i])
                    cb += Double(chroma[c]) - 128
                    cr += Double(chroma[c + 1]) - 128
                    n += 1
                }
            }
            y /= n; cb /= n; cr /= n
            func linear(_ v: Double) -> Double {
                let x = min(1, max(0, v / 255))
                return x > 0.04045 ? pow((x + 0.055) / 1.055, 2.4) : x / 12.92
            }
            let r = linear(y + 1.402 * cr), g = linear(y - 0.3441 * cb - 0.7141 * cr), b = linear(y + 1.772 * cb)
            func f(_ t: Double) -> Double { t > 0.008856 ? cbrt(t) : 7.787 * t + 16.0 / 116 }
            let fx = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), fy = f(0.2126 * r + 0.7152 * g + 0.0722 * b)
            let fz = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
            return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
        }
        func middle(_ v: [[Double]]) -> [Double]? {
            guard v.count >= 3 else { return nil }
            return (0..<3).map { k in v.map { $0[k] }.sorted()[v.count / 2] }
        }
        let fingers = [6, 10, 14, 18].compactMap { i in lab(CGPoint(x: (hand[i].x + hand[i + 1].x) / 2, y: (hand[i].y + hand[i + 1].y) / 2)) }
        let table = [8, 12, 16, 20].compactMap { i in
            lab(CGPoint(x: hand[i].x + (hand[i].x - hand[i - 1].x) * 1.6, y: hand[i].y + (hand[i].y - hand[i - 1].y) * 1.6))
        }
        guard let a = middle(fingers), let b = middle(table) else { return nil }
        return sqrt((0..<3).reduce(0.0) { $0 + (a[$1] - b[$1]) * (a[$1] - b[$1]) })
    }

    /// The middle of the last nine looks decides, so that one odd frame does not.
    private func note(_ gap: Double?) {
        guard let gap = gap else { return }
        gaps = Array((gaps + [gap]).suffix(9))
        let near = gaps.count >= 5 && gaps.sorted()[gaps.count / 2] < ScanModel.nearSkin
        if near != tableLikeSkin { tableLikeSkin = near }
    }

    /// Calls body with a sampler of a one-channel mask (8-bit or 32-bit float) at normalised image coordinates and
    /// the value that means "fully in" (255 or 1). nil for other pixel formats.
    static func withMask<T>(_ buf: CVPixelBuffer, _ body: ((CGFloat, CGFloat) -> Float, Float) -> T) -> T? {
        let fmt = CVPixelBufferGetPixelFormatType(buf)
        let is8 = fmt == kCVPixelFormatType_OneComponent8
        guard is8 || fmt == kCVPixelFormatType_OneComponent32Float else { return nil }
        CVPixelBufferLockBaseAddress(buf, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buf, .readOnly) }
        guard let base = CVPixelBufferGetBaseAddress(buf) else { return nil }
        let w = CVPixelBufferGetWidth(buf), h = CVPixelBufferGetHeight(buf), bpr = CVPixelBufferGetBytesPerRow(buf)
        return body({ u, v in
            let x = min(w - 1, max(0, Int(u * CGFloat(w)))), y = min(h - 1, max(0, Int(v * CGFloat(h))))
            let row = base.advanced(by: y * bpr)
            return is8 ? Float(row.assumingMemoryBound(to: UInt8.self)[x]) : row.assumingMemoryBound(to: Float32.self)[x]
        }, is8 ? 255 : 1)
    }

    // MARK: lifting the hand between rounds (backlog E1-09)

    /// Rounds 2 and 3 used to start 0.5-2.5 s after the one before (77 pauses in old scans), the hand still in place: three
    /// rounds of one placement, whose mean is no better than one. So the next round waits until the hand has been off
    /// the table. When a round ends, five places on the palm are kept in the world; the hand is up when at three of them
    /// the surface LiDAR sees has dropped towards the table (liftDrop) or come up (liftRise), three looks in a row.
    /// On 39 old scans no place of a resting hand moved that far in 2,178 looks, and in 38 the palm lay high enough above
    /// the table for this to show (the other had sunk into cloth, which the engine refuses).
    private static let liftSpots = [[0, 5, 9, 13, 17], [0], [0, 5, 5], [0, 9, 9], [0, 17, 17]]     // means of these hand points
    private static let liftDrop: Float = 0.010, liftRise: Float = 0.030                            // metres

    /// The surface LiDAR sees at an image point, in the world: the median of the 5 x 5 depth values around it.
    private static func surface(_ frame: ARFrame, _ x: Float, _ y: Float, W: CGFloat, H: CGFloat) -> simd_float3? {
        guard let depth = frame.sceneDepth?.depthMap, x.isFinite, y.isFinite, x >= 0, y >= 0, x < Float(W), y < Float(H) else { return nil }
        CVPixelBufferLockBaseAddress(depth, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(depth, .readOnly) }
        let dw = CVPixelBufferGetWidth(depth), dh = CVPixelBufferGetHeight(depth), bpr = CVPixelBufferGetBytesPerRow(depth)
        guard let base = CVPixelBufferGetBaseAddress(depth) else { return nil }
        let j = Int(x / Float(W) * Float(dw)), i = Int(y / Float(H) * Float(dh))
        guard i >= 2, j >= 2, i < dh - 2, j < dw - 2 else { return nil }
        var v: [Float] = []
        for r in (i - 2)...(i + 2) {
            let row = base.advanced(by: r * bpr).assumingMemoryBound(to: Float32.self)
            for c in (j - 2)...(j + 2) where row[c] > 0.1 && row[c] < 1.5 { v.append(row[c]) }
        }
        guard v.count > 12 else { return nil }
        let z = v.sorted()[v.count / 2], k = frame.camera.intrinsics
        // ARKit camera space: x right, y up, looking along -z
        let right = (x - k.columns.2.x) / k.columns.0.x * z, down = (y - k.columns.2.y) / k.columns.1.y * z
        let w = frame.camera.transform * simd_float4(right, -down, -z, 1)
        return simd_float3(w.x, w.y, w.z)
    }

    /// Keeps where the palm lies now.
    private func rememberRest(_ frame: ARFrame, _ hand: [CGPoint], W: CGFloat, H: CGFloat) {
        rest = ScanModel.liftSpots.compactMap { ids in
            let n = CGFloat(ids.count)
            let x = ids.reduce(CGFloat(0)) { $0 + hand[$1].x } / n, y = ids.reduce(CGFloat(0)) { $0 + hand[$1].y } / n
            return lies(frame, Float(x), Float(y), W: W, H: H)
        }
    }

    /// One look between two rounds: is the hand still where it lay?
    private func watchLift(_ frame: ARFrame, _ hand: [CGPoint]?, W: CGFloat, H: CGFloat) {
        guard betweenRounds, !lifted, ScanModel.tracked(frame) else { return }
        if Paper.mode { watchLiftOnPaper(frame, hand, W: W, H: H); return }
        guard rest.count >= 3 else {                               // LiDAR did not see the palm when the round ended
            if let hand = hand { rememberRest(frame, hand, W: W, H: H) }
            return
        }
        let k = frame.camera.intrinsics, toCamera = frame.camera.transform.inverse
        var change: [Float] = []
        for p in rest {
            let c = toCamera * simd_float4(p.x, p.y, p.z, 1)
            let z = -c.z                                           // how far in front of the camera
            guard z > 0.05 else { continue }
            let x = k.columns.2.x + k.columns.0.x * c.x / z
            let y = k.columns.2.y - k.columns.1.y * c.y / z
            if let now = ScanModel.surface(frame, x, y, W: W, H: H) { change.append(now.y - p.y) }
        }
        restInView = change.count >= 3
        let moved = change.filter { $0 <= -ScanModel.liftDrop || $0 >= ScanModel.liftRise }
        liftLooks = moved.count >= 3 ? liftLooks + 1 : 0
        guard liftLooks >= 3 else { return }
        handLifted(frame, ["mm": change.map { Double($0 * 1000) }])
    }

    /// The hand has left its place; how: what showed it, for manifest.json.
    private func handLifted(_ frame: ARFrame, _ how: [String: Any]) {
        lifted = true
        // The old outline goes. Until version 13 the hand had to come back into it, which was hard to do (the owner, 2026-12-25) and
        // of no use: a round is measured by itself, and it is the different placements that make the mean better.
        clearTemplate()
        settling = []
        nextAsked = false
        lifts.append(how.merging(["after": round, "seconds": frame.timestamp - roundEnd]) { _, new in new })
        tick.impactOccurred(intensity: 1)
    }

    private func betweenMessage(_ problem: String?) -> String {
        if !lifted {
            if Paper.mode {
                return restInView ? "รอบ \(round) เสร็จ ยกมือออกจากกระดาษให้พ้นภาพ แล้วค่อยวางลงใหม่" : "ถือมือถือกลับมาเหนือกระดาษ แล้วยกมือออก"
            }
            return restInView ? "รอบ \(round) เสร็จ ยกมือขึ้นให้พ้นโต๊ะ แล้วค่อยวางลงใหม่"
                              : "ถือมือถือกลับมาเหนือที่วางมือเดิม แล้วยกมือขึ้นให้พ้นโต๊ะ"
        }
        if let problem = problem { return (Paper.mode ? "วางมือลงบนกระดาษ ไม่ต้องตรงที่เดิม\n" : "วางมือลงตรงไหนก็ได้ ไม่ต้องตรงที่เดิม\n") + problem }
        return "วางมือให้นิ่ง เดี๋ยวแอปเริ่มรอบ \(round + 1) ให้เอง"
    }

    /// After a lift: has the hand come to rest on the table? The palm's middle, in the world, stays within settleMove for
    /// settleTime. (A resting palm moved 1.3 mm in a second at the median and under 2.5 in 95% of 882 looks at old scans.)
    private static let settleMove: Float = 0.005, settleTime = 0.8
    private func settled(_ frame: ARFrame, _ hand: [CGPoint], W: CGFloat, H: CGFloat) -> Bool {
        let ids = ScanModel.liftSpots[0], n = CGFloat(ids.count)
        let x = ids.reduce(CGFloat(0)) { $0 + hand[$1].x } / n, y = ids.reduce(CGFloat(0)) { $0 + hand[$1].y } / n
        guard ScanModel.tracked(frame), let p = lies(frame, Float(x), Float(y), W: W, H: H) else { settling = []; return false }
        if let first = settling.first, simd_distance(first.at, p) > ScanModel.settleMove { settling = [] }
        settling.append((t: frame.timestamp, at: p))
        return settling.count >= 4 && frame.timestamp - settling[0].t >= ScanModel.settleTime
    }

    private func handle(frame: ARFrame, hand: [CGPoint]?, edge: [CGPoint]?, triedEdge: Bool, W: CGFloat, H: CGFloat, display: CGAffineTransform) {
        var fine = false
        defer { if going != fine { going = fine } }
        if Paper.mode { followPaper(frame, hand, W: W, H: H, display: display) }
        watchLift(frame, hand, W: W, H: H)
        guard let hand = hand else {
            points = []
            handReady = false
            handFits = false
            canCapture = false
            trouble = nil
            level = false
            lit = false
            beyond = nil
            skip("no hand")
            settling = []
            if leaning {
                leanSkip("no hand")
                message = "ไม่เห็นมือ ค่อย ๆ เอียง ให้เห็นทั้งมือในจอ"
            }
            else if betweenRounds {
                makingTemplate = false
                message = betweenMessage("ให้เห็นทั้งมือและข้อมือในจอ")
            }
            else {
                message = scanning ? "ไม่เห็นมือ ให้เห็นทั้งมือและข้อมือ" :
                    (template == nil ? "วางมือบนโต๊ะ ให้เห็นทั้งมือและข้อมือ" : "วางมือให้อยู่ในกรอบ ให้เห็นทั้งมือและข้อมือ")
            }
            return
        }
        let vs = viewportSize
        func toView(_ p: CGPoint) -> CGPoint {
            let n = CGPoint(x: p.x / W, y: p.y / H).applying(display)
            return CGPoint(x: n.x * vs.width, y: n.y * vs.height)
        }
        points = hand.map(toView)
        let margin: CGFloat = 0.01
        func inFrame(_ p: CGPoint) -> Bool { p.x > W * margin && p.x < W * (1 - margin) && p.y > H * margin && p.y < H * (1 - margin) }
        let inside = hand.allSatisfy(inFrame)
        // The wrist crease can be 2-3 cm past the tracker's wrist point (further in dim light), so that stretch of
        // the wrist has to be in view as well: about 45% of the wrist-to-knuckle distance beyond the wrist point.
        let wristPt = hand[0], knuckle = hand[9]
        let wristInView = inFrame(CGPoint(x: wristPt.x + (wristPt.x - knuckle.x) * 0.45, y: wristPt.y + (wristPt.y - knuckle.y) * 0.45))
        let straight = ScanModel.bendDegrees(hand) <= 30
        // The right side of the hand up (palm up: the wrist crease is what hand length is measured from), and the
        // fingers not spread past the range measure.js corrects hand width over (about 0.1 mm a degree).
        let rightSide = ScanModel.palmFacing(hand) == palmUp
        let spread = ScanModel.spreadDegrees(hand)
        let spreadOK = spread <= ScanModel.maxSpread
        let sideHint = palmUp ? "หงายฝ่ามือขวาขึ้น ตอนนี้เห็นหลังมือ" : "คว่ำมือขวาลง ตอนนี้เห็นฝ่ามือ"
        let spreadHint = String(format: "หุบนิ้วเข้าหน่อย (กางอยู่ %.0f°) ให้นิ้วห่างกันนิดเดียว พอไม่ติดกัน", spread)
        let guide = guidance(frame: frame, hand: hand, W: W, H: H)
        tilt = guide?.tilt ?? 0
        if let g = guide { lastZone = g.zone }
        if leaning { lean(frame: frame, hand: hand, inside: inside, rightSide: rightSide, guide: guide); return }
        handReady = inside && wristInView && straight && rightSide && spreadOK
        level = guide != nil && tilt < 8
        canCapture = handReady && level && (!Paper.mode || corners.count == 4)
        beyond = guide.map { ScanModel.onView($0, points) }
        lit = brightness.map { !tooDark && $0 <= ScanModel.maxBrightness } ?? false
        if makingTemplate && triedEdge && canCapture {             // this frame was looked at for the hand's edge
            template = points
            templateEdge = edge?.map(toView)
            pin(frame, hand, edge)
            makingTemplate = false
            if startWithOutline { startWithOutline = false; start() }
        }
        let noTable = Paper.mode ? "ก้มกล้องลง ถือให้ตรงเหนือมือ" : "ส่ายมือถือช้า ๆ ให้ระบบเห็นพื้นโต๊ะ"
        let outlineHint: String? = template == nil ? nil : self.outlineHint(frame, W: W, H: H, display: display)
        handFits = template != nil && outlineHint == nil

        // what keeps a scan or its next round from starting, worst first
        let problem: String?
        if !inside { problem = "ให้เห็นทั้งมือและข้อมือในจอ" }
        else if !wristInView { problem = "เลื่อนกล้องไปทางแขนอีกนิด ให้เห็นข้อมือและแขนช่วงสั้น ๆ" }
        else if !straight { problem = "เหยียดนิ้วให้ตรง แนบโต๊ะ" }
        else if !rightSide { problem = sideHint }
        else if !spreadOK { problem = spreadHint }
        else if guide == nil { problem = noTable }
        else if Paper.mode && corners.count != 4 {
            problem = paperWhy.isEmpty ? "กำลังหากระดาษ A4 ใต้มือ…" : paperWhy + "\nให้เห็นกระดาษ A4 ทั้งแผ่น วางบนโต๊ะที่ไม่ใช่สีขาว"
        }
        else if tooDark { problem = darkHint }
        else if let b = brightness, b > ScanModel.maxBrightness { problem = "แสงจ้าไป รอยพับข้อมือจะไม่เห็น หลบแดด หรือปิดไฟฉาย" }
        else { problem = nil }
        trouble = problem

        if !scanning {
            if let problem = problem { message = problem }
            else if template == nil {
                if !canCapture { message = String(format: "ถือมือถือให้ตรงเหนือมือ (เอียงอยู่ %.0f°) แล้วกด ถ่ายกรอบมือ", tilt) }
                else { message = makingTemplate ? "ถือนิ่ง ๆ กำลังทำกรอบมือ…" : "พร้อมแล้ว กด ถ่ายกรอบมือ" }
            }
            else if let hint = outlineHint { message = hint + " หรือกด ถ่ายใหม่" }
            else { message = "มืออยู่ในกรอบแล้ว กด เริ่มสแกน" + (templateEdge == nil ? " (ตัดขอบมือไม่ได้ ใช้กรอบจากจุดมือ)" : "") }
            return
        }
        if betweenRounds {                                          // nothing is saved until the next round starts
            guard lifted else { message = betweenMessage(nil); return }
            if template != nil { nextRound(at: frame.timestamp); return }      // the outline of the hand as it lies now is made
            var wait = problem ?? (canCapture ? nil : String(format: "ถือมือถือให้ตรงเหนือมือ (เอียงอยู่ %.0f°)", tilt))
            if wait == nil, let up = palmHeight(frame: frame, hand: hand, W: W, H: H), up > 0.06 { wait = "วางมือให้แนบโต๊ะ" }
            if wait == nil && Paper.mode && hovering(frame, hand) { wait = "วางมือให้แนบกระดาษ" }
            if wait != nil { settling = []; makingTemplate = false }
            else if settled(frame, hand, W: W, H: H) { makingTemplate = true }
            message = betweenMessage(wait)
            return
        }
        guard inside else { skip("hand out of view"); message = "ให้เห็นทั้งมือและข้อมือในจอ"; return }
        guard wristInView else { skip("wrist out of view"); message = "เลื่อนกล้องไปทางแขนอีกนิด ให้เห็นข้อมือและแขนช่วงสั้น ๆ"; return }
        guard straight else { skip("fingers bent"); message = "เหยียดนิ้วให้ตรง และให้มือนิ่ง"; return }
        guard rightSide else { skip("wrong side up"); message = sideHint; return }
        guard spreadOK else { skip("fingers spread"); message = spreadHint; return }
        if light.brightening { skip("light settling"); message = "กำลังปรับแสงให้ฝ่ามือ ถือนิ่ง ๆ"; return }
        if tooDark { skip("too dark"); message = darkHint; return }
        guard ScanModel.tracked(frame) else { skip("phone moving fast"); message = "ขยับมือถือช้าลง"; return }
        guard let g = guide else { skip("no table"); message = noTable; return }
        if Paper.mode && hovering(frame, hand) { skip("hand lifted"); message = "วางมือให้แนบกระดาษ"; return }
        if let lift = palmHeight(frame: frame, hand: hand, W: W, H: H), lift > 0.06 {
            skip("hand lifted")
            message = String(format: "วางมือให้แนบโต๊ะ ตอนนี้มือลอยราว %.0f ซม. และอย่าพลิกมือระหว่างสแกน", Double(lift - 0.03) * 100)
            return
        }

        // only frames from straight above the hand
        guard g.zone == .center else {
            skip("tilted")
            message = String(format: "ถือมือถือให้ตรงเหนือมือ ตอนนี้เอียง %.0f°", g.tilt)
            return
        }
        if let w = writer, w.inFlight < 2, frame.timestamp - lastSaveTime > 0.25, w.add(frame: frame, hand: hand, round: round, extra: seenLight) {
            saved += 1
            roundSaved += 1
            if let size = handSize(frame, hand) { sizes.append(size) }
            lastSaveTime = frame.timestamp
            tick.impactOccurred()
        }
        fine = outlineHint == nil
        if roundSaved >= ScanModel.straightFrames {
            if round >= ScanModel.rounds {
                guard leanAfter else { finish(); return }
                leaning = true
                tick.impactOccurred(intensity: 1)
                message = "ได้ความยาวกับความกว้างแล้ว วางมือไว้ที่เดิม แล้วเอียงมือถือไปดูนิ้วจากด้านข้าง"
                return
            }
            guard lifting else {                                    // straight on with the next round
                round += 1
                roundSaved = 0
                if !sizes.isEmpty { restSize = sizes.sorted()[sizes.count / 2] }     // on the sheet: from now on a raised hand shows
                tick.impactOccurred(intensity: 1)
                message = "รอบ \(round)/\(ScanModel.rounds): วางมือไว้ที่เดิม ถือมือถือนิ่ง ๆ ตรงเหนือมือ"
                return
            }
            betweenRounds = true
            lifted = false
            liftLooks = 0
            restInView = true
            roundEnd = frame.timestamp
            goneSince = nil
            if !sizes.isEmpty { restSize = sizes.sorted()[sizes.count / 2] }
            rememberRest(frame, hand, W: W, H: H)
            tick.impactOccurred(intensity: 1)
            message = betweenMessage(nil)
            return
        }
        message = outlineHint ?? "รอบ \(round)/\(ScanModel.rounds): ถือนิ่ง ๆ ไว้ ตรงเหนือมือ"
    }

    /// For a frame's entry in manifest.json: what the palm read when it was kept, and how much the picture was brightened for it (EV).
    private var seenLight: [String: Any] {
        var out: [String: Any] = ["lift": Double(light.lift)]
        if let b = brightness { out["palm"] = b }
        return out
    }

    private func skip(_ reason: String) {
        if scanning && !betweenRounds && !leaning { skipped[lastZone.key + ": " + reason, default: 0] += 1 }
    }

    private func leanSkip(_ reason: String) { leanSkipped[reason, default: 0] += 1 }

    /// The side still to be taken: the one the phone is at, as long as it is not done, else the thumb's first.
    var leanSide: Zone {
        let at: Zone = beside >= 0 ? .thumb : .little, other: Zone = at == .thumb ? .little : .thumb
        if abs(beside) > 12 && (leanSaved[at] ?? 0) < ScanModel.leanFrames { return at }
        if (leanSaved[.thumb] ?? 0) < ScanModel.leanFrames { return .thumb }
        return (leanSaved[.little] ?? 0) < ScanModel.leanFrames ? .little : other
    }

    /// A look at the hand with the phone leaning over it. The hand lies as in the rounds; only the phone moves, so nothing here asks for a pose.
    private func lean(frame: ARFrame, hand: [CGPoint], inside: Bool, rightSide: Bool, guide: Guide?) {
        thumbRight = points[5].x > points[17].x
        guard let g = guide else { leanSkip("no table"); message = "ขยับมือถือช้า ๆ ให้ระบบเห็นพื้นโต๊ะ"; return }
        beside = g.beside
        let side = leanSide, name = ScanModel.sideName(side), way = (side == .thumb) == thumbRight ? "ขวา" : "ซ้าย"
        let at = side == .thumb ? g.beside : -g.beside
        guard inside else { leanSkip("hand out of view"); message = "ให้เห็นทั้งมือในจอ เอียงแล้วหันกล้องกลับมาที่มือ"; return }
        guard rightSide else { leanSkip("wrong side up"); message = "วางมือหงายไว้ที่เดิม ขยับแค่มือถือ"; return }
        guard at >= ScanModel.leanFrom else {
            leanSkip("on the way")
            message = "มือวางนิ่งไว้ เลื่อนมือถือไปทาง\(way) (ฝั่ง\(name)) แล้วเอียงกลับมามองมือ ให้เข็มถึงแถบเขียว"
            return
        }
        guard at <= ScanModel.leanTo else { leanSkip("too low"); message = "เอียงมากไป ยกมือถือขึ้นอีกนิด"; return }
        guard abs(g.along) <= ScanModel.leanAlong else {
            leanSkip("from the front")
            message = g.along > 0 ? "เลื่อนมือถือเข้าหาตัวอีกนิด ให้อยู่ข้างมือพอดี" : "เลื่อนมือถือไปทางปลายนิ้วอีกนิด ให้อยู่ข้างมือพอดี"
            return
        }
        guard case .normal = frame.camera.trackingState else { leanSkip("phone moving fast"); message = "ขยับมือถือช้าลง"; return }
        if let w = writer, w.inFlight < 2, frame.timestamp - lastSaveTime > 0.25 {
            var extra = seenLight
            extra["lean"] = side.key
            extra["beside"] = g.beside
            if w.add(frame: frame, hand: hand, round: ScanModel.rounds + 1, extra: extra) {
                leanSaved[side, default: 0] += 1
                lastSaveTime = frame.timestamp
                tick.impactOccurred()
            }
        }
        if [Zone.thumb, .little].allSatisfy({ (leanSaved[$0] ?? 0) >= ScanModel.leanFrames }) { finish(); return }
        message = (leanSaved[side] ?? 0) < ScanModel.leanFrames ? "ดีแล้ว ถือนิ่ง ๆ" : "ฝั่ง\(name)เสร็จ ไปอีกฝั่งต่อ มือวางไว้ที่เดิม"
    }

    /// The hand on screen against the outline: size ratio (the spread of the hand points follows the phone's distance
    /// from the hand) and how far the centre is off, in outline sizes. Tilting the phone 25° shortens the hand on
    /// screen by up to about 10%, hence the tolerance of fitHint.
    static func fit(_ live: [CGPoint], _ outline: [CGPoint]) -> (scale: CGFloat, offset: CGFloat) {
        func d(_ a: CGPoint, _ b: CGPoint) -> CGFloat { hypot(a.x - b.x, a.y - b.y) }
        func size(_ p: [CGPoint]) -> CGFloat { d(p[0], p[9]) + d(p[5], p[17]) }
        func centre(_ p: [CGPoint]) -> CGPoint {
            let ids = [0, 5, 9, 13, 17]
            return CGPoint(x: ids.reduce(CGFloat(0)) { $0 + p[$1].x } / 5, y: ids.reduce(CGFloat(0)) { $0 + p[$1].y } / 5)
        }
        guard live.count == 21, outline.count == 21 else { return (1, 0) }
        let s = size(outline)
        guard s > 1 else { return (1, 0) }
        return (size(live) / s, d(centre(live), centre(outline)) / s)
    }

    /// What to do so the hand fits the outline, or nil when it does.
    static func fitHint(_ f: (scale: CGFloat, offset: CGFloat)) -> String? {
        if f.scale > 1.15 { return "มือถือใกล้ไป ยกขึ้นอีกนิดให้มือพอดีกรอบ" }
        if f.scale < 0.85 { return "มือถือไกลไป ลดลงอีกนิดให้มือพอดีกรอบ" }
        if f.offset > 0.15 { return "เลื่อนมือถือให้มืออยู่ในกรอบ" }
        return nil
    }

    /// What to do so the hand fits the outline. One that lies on the table stays with the hand as the phone moves: the phone's distance is then told by
    /// the hand's size on screen when the outline was made, and a hand beside the outline has moved on the sheet. (Both as of this frame: the
    /// outline on screen is already ahead of it.)
    private func outlineHint(_ frame: ARFrame, W: CGFloat, H: CGFloat, display: CGAffineTransform) -> String? {
        guard let pinned = pinned else { return template.flatMap { ScanModel.fitHint(ScanModel.fit(points, $0)) } }
        let scale = ScanModel.fit(points, pinned.taken).scale
        if scale > 1.15 { return "มือถือใกล้ไป ยกขึ้นอีกนิด" }
        if scale < 0.85 { return "มือถือไกลไป ลดลงอีกนิด" }
        let lies = onScreen(pinned.points, frame, W: W, H: H, display: display)
        if ScanModel.tracked(frame) && ScanModel.fit(points, lies).offset > 0.08 { return "มือเลื่อนออกจากกรอบ วางมือกลับให้ตรงกรอบ" }
        return nil
    }

    /// beside: degrees from straight above the hand to its side, + on the thumb's; along: the same towards the fingertips.
    struct Guide { let tilt: Double; let zone: Zone; let beside: Double; let along: Double }

    /// The phone's place beside the hand as seen on the screen: a hand may point anywhere in the picture.
    static func onView(_ g: Guide, _ p: [CGPoint]) -> CGSize {
        guard p.count == 21 else { return .zero }
        let dx = p[9].x - p[0].x, dy = p[9].y - p[0].y, long = max(hypot(dx, dy), 1), u = CGPoint(x: dx / long, y: dy / long)
        var s = CGPoint(x: -u.y, y: u.x)                       // across the hand, to the thumb's side
        if (p[2].x - p[0].x) * s.x + (p[2].y - p[0].y) * s.y < 0 { s = CGPoint(x: -s.x, y: -s.y) }
        let a = CGFloat(g.along), b = CGFloat(g.beside)
        return CGSize(width: u.x * a + s.x * b, height: u.y * a + s.y * b)
    }

    /// Camera position relative to the hand on the table, from ARKit raycasts onto the table plane.
    private func guidance(frame: ARFrame, hand: [CGPoint], W: CGFloat, H: CGFloat) -> Guide? {
        func world(_ p: CGPoint) -> simd_float3? {
            // without LiDAR ARKit takes a while to find a table; only directions count here, so any level plane below the camera will do
            if Paper.mode { return ScanModel.onLevel(frame, p, y: frame.camera.transform.columns.3.y - 1) }
            let q = frame.raycastQuery(from: CGPoint(x: p.x / W, y: p.y / H), allowing: .estimatedPlane, alignment: .horizontal)
            guard let r = session.raycast(q).first else { return nil }
            let c = r.worldTransform.columns.3
            return simd_float3(c.x, c.y, c.z)
        }
        let centre2 = CGPoint(x: (hand[0].x + hand[5].x + hand[9].x + hand[13].x + hand[17].x) / 5,
                              y: (hand[0].y + hand[5].y + hand[9].y + hand[13].y + hand[17].y) / 5)
        guard let C = world(centre2), let A = world(hand[0]), let B = world(hand[9]), let T = world(hand[2]) else { return nil }
        let c4 = frame.camera.transform.columns.3
        let cam = simd_float3(c4.x, c4.y, c4.z)
        let up = simd_float3(0, 1, 0)
        let v = cam - C
        let height = simd_dot(v, up)
        guard height > 0.05 else { return nil }
        let hvec = v - up * height
        let tilt = Double(atan2(simd_length(hvec), height)) * 180 / .pi
        var u = B - A
        u -= up * simd_dot(u, up)
        guard simd_length(u) > 1e-4 else { return nil }
        u = simd_normalize(u)
        var s = simd_cross(up, u)
        if simd_dot(T - A, s) < 0 { s = -s }                  // s points to the thumb side
        let raw: Zone                                         // the side the phone leans toward (center: under 8°)
        if tilt < 8 { raw = .center }
        else {
            let phi = Double(atan2(simd_dot(hvec, s), simd_dot(hvec, u))) * 180 / .pi
            if abs(phi) <= 45 { raw = .fingers }
            else if phi > 45 && phi < 135 { raw = .thumb }
            else if phi < -45 && phi > -135 { raw = .little }
            else { raw = .wrist }
        }
        let degrees = 180 / Double.pi
        return Guide(tilt: tilt, zone: raw, beside: Double(atan2(simd_dot(hvec, s), height)) * degrees, along: Double(atan2(simd_dot(hvec, u), height)) * degrees)
    }

    /// Height (metres) of the palm surface above the table: depth at the palm centre against ARKit's estimate of
    /// the table just beyond the fingertips. A lifted or turning hand gives far more than the 3–4 cm of a resting one.
    private func palmHeight(frame: ARFrame, hand: [CGPoint], W: CGFloat, H: CGFloat) -> Float? {
        guard let depth = frame.sceneDepth?.depthMap else { return nil }
        let centre = CGPoint(x: (hand[0].x + hand[5].x + hand[9].x + hand[13].x + hand[17].x) / 5,
                             y: (hand[0].y + hand[5].y + hand[9].y + hand[13].y + hand[17].y) / 5)
        CVPixelBufferLockBaseAddress(depth, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(depth, .readOnly) }
        let dw = CVPixelBufferGetWidth(depth), dh = CVPixelBufferGetHeight(depth), bpr = CVPixelBufferGetBytesPerRow(depth)
        guard let base = CVPixelBufferGetBaseAddress(depth) else { return nil }
        let j = min(dw - 1, max(0, Int(centre.x / W * CGFloat(dw)))), i = min(dh - 1, max(0, Int(centre.y / H * CGFloat(dh))))
        let z = base.advanced(by: i * bpr).assumingMemoryBound(to: Float32.self)[j]
        guard z > 0.1, z < 1.5 else { return nil }
        let k = frame.camera.intrinsics
        let fx = k.columns.0.x, fy = k.columns.1.y, cx = k.columns.2.x, cy = k.columns.2.y
        // ARKit camera space: x right, y up, looking along -z
        let pc = simd_float4((Float(centre.x) - cx) / fx * z, -(Float(centre.y) - cy) / fy * z, -z, 1)
        let palm = frame.camera.transform * pc
        var ys: [Float] = []
        for (a, b) in [(9, 12), (5, 8), (17, 20)] {
            let tip = hand[b], mcp = hand[a]
            let p = CGPoint(x: tip.x + (tip.x - mcp.x) * 0.5, y: tip.y + (tip.y - mcp.y) * 0.5)
            guard p.x > 0, p.y > 0, p.x < W, p.y < H else { continue }
            let q = frame.raycastQuery(from: CGPoint(x: p.x / W, y: p.y / H), allowing: .estimatedPlane, alignment: .horizontal)
            if let r = session.raycast(q).first { ys.append(r.worldTransform.columns.3.y) }
        }
        guard !ys.isEmpty else { return nil }
        let table = ys.sorted()[ys.count / 2]
        return palm.y - table
    }

    // MARK: a sheet of A4 instead of LiDAR (Paper.swift)

    /// Where the ray through an image point meets the level plane at height y of the world (metres). nil when it does not point down.
    private static func onLevel(_ frame: ARFrame, _ p: CGPoint, y: Float) -> simd_float3? {
        let k = frame.camera.intrinsics, m = frame.camera.transform
        let right = (Float(p.x) - k.columns.2.x) / k.columns.0.x, down = (Float(p.y) - k.columns.2.y) / k.columns.1.y
        let d = m * simd_float4(right, -down, -1, 0)
        let t = (y - m.columns.3.y) / d.y
        guard d.y < -0.2, t > 0, t.isFinite else { return nil }
        return simd_float3(m.columns.3.x + d.x * t, y, m.columns.3.z + d.z * t)
    }

    /// The table's height in the world, from the sheet.
    private var tableY: Float? {
        guard corners.count == 4 else { return nil }
        return (corners[0].y + corners[1].y + corners[2].y + corners[3].y) / 4
    }

    /// Good enough for a frame to be saved: with LiDAR only normal tracking. With the sheet every frame is measured by itself and needs no more
    /// than which way is down, so a white sheet on a plain table, which gives ARKit little to hold on to, does not stop the scan.
    private static func tracked(_ frame: ARFrame) -> Bool {
        switch frame.camera.trackingState {
        case .normal: return true
        case .limited(let why): return Paper.mode && why != .excessiveMotion
        default: return false
        }
    }

    /// Where the palm's surface is at an image point: from LiDAR, or without it on a level 3 cm above the sheet, about a palm's thickness.
    private func lies(_ frame: ARFrame, _ x: Float, _ y: Float, W: CGFloat, H: CGFloat) -> simd_float3? {
        guard Paper.mode else { return ScanModel.surface(frame, x, y, W: W, H: H) }
        return tableY.flatMap { ScanModel.onLevel(frame, CGPoint(x: CGFloat(x), y: CGFloat(y)), y: $0 + 0.03) }
    }

    private func forgetPaper() {
        corners = []
        sheet = []
        paperWhy = ""
        paperLook = 0
        paperMissed = false
    }

    /// Looks for the sheet again and again until a round starts (every 2 s once it is found, it may be moved), and between rounds once the
    /// hand has been lifted. While frames are saved the engine page rests. Keeps the outline in place on screen as the phone moves.
    private func followPaper(_ frame: ARFrame, _ hand: [CGPoint]?, W: CGFloat, H: CGFloat, display: CGAffineTransform) {
        let t = frame.timestamp
        if let hand = hand, !scanning || (betweenRounds && lifted), t - paperLook > (corners.count == 4 ? 2 : 0.5), ScanModel.tracked(frame) {
            paper.look(frame, hand: hand) { [weak self] why, found in
                guard let self = self, !self.scanning || self.betweenRounds else { return }      // a round has started meanwhile: its sheet stays
                self.paperLook = max(t, self.session.currentFrame?.timestamp ?? t)
                self.paperMissed = found.isEmpty && self.corners.count == 4 && !self.paperMissed
                guard !self.paperMissed else { return }
                self.paperWhy = why
                self.corners = found
            }
        }
        let seen = onScreen(corners, frame, W: W, H: H, display: display)
        sheet = seen.count == 4 ? seen : []
    }

    /// Points of the world as the camera sees them in this frame, in view coordinates; those behind the camera are left out.
    private func onScreen(_ world: [simd_float3], _ frame: ARFrame, W: CGFloat, H: CGFloat, display: CGAffineTransform) -> [CGPoint] {
        let k = frame.camera.intrinsics, toCamera = frame.camera.transform.inverse, view = viewportSize
        return world.compactMap { (p: simd_float3) -> CGPoint? in
            let c = toCamera * simd_float4(p.x, p.y, p.z, 1)
            let z = -c.z
            guard z > 0.05 else { return nil }
            let x = k.columns.2.x + k.columns.0.x * c.x / z, y = k.columns.2.y - k.columns.1.y * c.y / z
            let n = CGPoint(x: CGFloat(x) / W, y: CGFloat(y) / H).applying(display)
            return CGPoint(x: n.x * view.width, y: n.y * view.height)
        }
    }

    /// Lays the outline just made on the table: every point of it 12 mm above the sheet, between the edge of a finger and that of the palm.
    private func pin(_ frame: ARFrame, _ hand: [CGPoint], _ edge: [CGPoint]?) {
        pinned = nil
        guard Paper.mode, ScanModel.tracked(frame), let y = tableY.map({ $0 + 0.012 }) else { return }
        // the edge comes with a point for every pixel of the camera's picture, three or four times as many as the screen has
        let thin = edge.map { e in stride(from: 0, to: e.count, by: 3).map { e[$0] } } ?? []
        let points = hand.compactMap { ScanModel.onLevel(frame, $0, y: y) }, ring = thin.compactMap { ScanModel.onLevel(frame, $0, y: y) }
        guard points.count == hand.count, ring.count == thin.count else { return }
        pinned = (points: points, edge: ring, taken: self.points)
        outline["pinned"] = true
    }

    /// Moves the outline on screen so that it stays where it lies on the table, 30 times a second. While ARKit does not know where the phone is, it stays.
    private func showPinned(_ frame: ARFrame) {
        guard let pinned = pinned, viewportSize.width > 0, frame.timestamp - lastPin > 0.03, ScanModel.tracked(frame) else { return }
        lastPin = frame.timestamp
        let image = frame.capturedImage, W = CGFloat(CVPixelBufferGetWidth(image)), H = CGFloat(CVPixelBufferGetHeight(image))
        let display = frame.displayTransform(for: .portrait, viewportSize: viewportSize)
        let points = onScreen(pinned.points, frame, W: W, H: H, display: display)
        guard points.count == 21 else { return }
        // a phone that hardly moved: nothing to draw again
        if let now = template, now.count == 21, zip(now, points).allSatisfy({ hypot($0.x - $1.x, $0.y - $1.y) < 0.4 }) { return }
        let edge = onScreen(pinned.edge, frame, W: W, H: H, display: display)
        template = points
        templateEdge = edge.count >= 3 ? edge : nil
    }

    /// The hand's size (wrist to middle knuckle plus index to little knuckle, metres) if it lay on the table: the same for every frame of a
    /// resting hand however far the phone is, and larger the more the hand is lifted towards it.
    private func handSize(_ frame: ARFrame, _ hand: [CGPoint]) -> Float? {
        guard Paper.mode, let table = tableY, case .normal = frame.camera.trackingState else { return nil }
        let above = frame.camera.transform.columns.3.y - table
        let px = hypot(hand[0].x - hand[9].x, hand[0].y - hand[9].y) + hypot(hand[5].x - hand[17].x, hand[5].y - hand[17].y)
        guard above > 0.1 else { return nil }
        return Float(px) / frame.camera.intrinsics.columns.0.x * above
    }

    /// Is the hand more than about 3 cm above where it lay in the last round? In the first round there is nothing to compare with.
    private func hovering(_ frame: ARFrame, _ hand: [CGPoint]) -> Bool {
        guard let rest = restSize, let now = handSize(frame, hand) else { return false }
        return now > 1.12 * rest
    }

    /// Between two rounds: the hand is up when it has come clearly nearer to the camera three looks in a row (a fifth larger, about 5 cm), or
    /// when no hand has been in view for 0.8 s with the phone still over the place where it lay.
    private func watchLiftOnPaper(_ frame: ARFrame, _ hand: [CGPoint]?, W: CGFloat, H: CGFloat) {
        if let p = rest.first {
            let c = frame.camera.transform.inverse * simd_float4(p.x, p.y, p.z, 1), k = frame.camera.intrinsics
            let z = -c.z
            let x = (k.columns.2.x + k.columns.0.x * c.x / z) / Float(W), y = (k.columns.2.y - k.columns.1.y * c.y / z) / Float(H)
            restInView = z > 0.05 && x > 0.1 && x < 0.9 && y > 0.1 && y < 0.9
        }
        guard let hand = hand else {
            liftLooks = 0
            guard restInView else { goneSince = nil; return }
            let since = goneSince ?? frame.timestamp
            goneSince = since
            if frame.timestamp - since >= 0.8 { leftPaper(frame, "gone") }
            return
        }
        goneSince = nil
        if let rest = restSize, let now = handSize(frame, hand), now > 1.2 * rest { liftLooks += 1 } else { liftLooks = 0 }
        if liftLooks >= 3 { leftPaper(frame, "raised") }
    }

    private func leftPaper(_ frame: ARFrame, _ how: String) {
        handLifted(frame, ["how": how])
        forgetPaper()                                              // the sheet can have been moved with the hand
    }

    /// Angle (degrees) between the index and the little finger, knuckle to tip: how far the fingers are spread
    /// (spreadDeg in measure.js, which brings hand width to 25°). Over maxSpread the scan waits: 60°, the end of the
    /// range that correction was measured on. 40° (2026-12-19) stopped the owner's relaxed hand (about 41°), and
    /// bending the fingers was the only way past it.
    static let maxSpread = 60.0
    static func spreadDegrees(_ lm: [CGPoint]) -> Double {
        let a = CGPoint(x: lm[8].x - lm[5].x, y: lm[8].y - lm[5].y), b = CGPoint(x: lm[20].x - lm[17].x, y: lm[20].y - lm[17].y)
        return abs(Double(atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y))) * 180 / .pi
    }

    /// True when a right hand shows its palm: in image pixels (y down) the index knuckle then turns one way from the
    /// little finger's knuckle around the wrist, and the other way with the back of the hand up (as in measure.js).
    static func palmFacing(_ lm: [CGPoint]) -> Bool {
        let a = CGPoint(x: lm[5].x - lm[0].x, y: lm[5].y - lm[0].y), b = CGPoint(x: lm[17].x - lm[0].x, y: lm[17].y - lm[0].y)
        return a.x * b.y - a.y * b.x < 0
    }

    /// Largest bend (degrees) between the first and the last part of the four fingers, as in the web page.
    static func bendDegrees(_ lm: [CGPoint]) -> Double {
        var worst = 0.0
        for id in [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]] {
            let a = CGPoint(x: lm[id[1]].x - lm[id[0]].x, y: lm[id[1]].y - lm[id[0]].y)
            let b = CGPoint(x: lm[id[3]].x - lm[id[1]].x, y: lm[id[3]].y - lm[id[1]].y)
            let la = hypot(a.x, a.y), lb = hypot(b.x, b.y)
            guard la > 0, lb > 0 else { continue }
            let c = max(-1, min(1, (a.x * b.x + a.y * b.y) / (la * lb)))
            worst = max(worst, Double(acos(c)) * 180 / .pi)
        }
        return worst
    }
}
