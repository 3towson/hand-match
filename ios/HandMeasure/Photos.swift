import SwiftUI
import PhotosUI
import ImageIO
import Vision

/// With LiDAR or without (the owner, 2027-01-01; in Hand Match too from version 37.1): the hand measured from ordinary photos of it on a sheet of A4, taken here or chosen
/// from the photo library (2026-12-31). Nothing here asks for LiDAR or Paper.mode. Every photo is looked at when it comes in: hand, sheet and wrist crease; the reason is shown when it
/// cannot be used, so that it can be taken again. The good ones are saved as a scan without depth of one round, and the result is an ordinary one.
final class PhotoScan: ObservableObject {
    struct Photo: Identifiable {
        enum State: Equatable {
            case checking
            case good(crease: Bool)
            case bad(String)
        }
        let id = UUID()
        var jpg = Data()                 // upright, 1440 x 1920 like the frames of a scan
        var small: UIImage?
        var K: [Double] = []
        var hand: [CGPoint] = []
        var knowsLens = true             // the photo says how long its lens is (EXIF); one sent through a chat app does not
        var state = State.checking
        var tries = 0                    // how often the engine page was asked about it and did not answer
        var usable: Bool { if case .good = state { return true } else { return false } }
    }
    static let width = 1440, height = 1920, most = 10, enough = 3
    static let widest = 20.0                     // mm in 35 mm terms: the 0.5x camera (13-14 mm) bends straight lines, which nothing here takes out

    @Published private(set) var photos: [Photo] = []
    @Published var finished: URL?
    @Published private(set) var problem = ""
    @Published private(set) var saving = false
    private var writer: ScanWriter?              // kept until it has answered: it does its work on a queue of its own, and ends with the last one who holds it
    let paper = PaperFinder()
    private let queue = DispatchQueue(label: "photo.read", qos: .userInitiated)
    private var waiting: [UUID] = []             // the photos whose sheet is still to be looked for, in their order
    private var looking = false
    var usable: [Photo] { photos.filter(\.usable) }
    var checking: Bool { photos.contains { $0.state == .checking } }

    /// A photo as it lies in the library, HEIC or JPEG.
    func add(_ data: Data) { add { PhotoScan.read(data) } }

    /// A photo just taken; f35: its lens in 35 mm terms.
    func add(_ image: UIImage, f35: Double?) { add { PhotoScan.upright(image).map { ($0, f35) } } }

    func remove(_ ids: [UUID]) { photos.removeAll { ids.contains($0.id) } }

    private func add(_ picture: @escaping () -> (CGImage, Double?)?) {
        guard photos.count < PhotoScan.most else { return }
        let new = Photo()
        photos.append(new)
        queue.async { [weak self] in
            var photo = new
            let taken = picture()
            if let f35 = taken?.1, f35 < PhotoScan.widest {
                photo.state = .bad("รูปนี้ถ่ายด้วยกล้อง 0.5x ภาพโค้งจึงวัดไม่ได้ ถ่ายใหม่ที่ 1x")
            } else if let (image, f35) = taken, let frame = PhotoScan.frame(image, f35: f35),
               let jpg = UIImage(cgImage: frame.image).jpegData(compressionQuality: 0.95) {
                photo.jpg = jpg
                photo.small = UIImage(cgImage: frame.image).preparingThumbnail(of: CGSize(width: 180, height: 240))
                photo.K = frame.K
                photo.knowsLens = f35 != nil
                photo.hand = ScanModel.detectHand(VNImageRequestHandler(cgImage: frame.image, orientation: .up, options: [:]), CGFloat(PhotoScan.width), CGFloat(PhotoScan.height)) ?? []
                if let why = PhotoScan.problem(photo.hand) { photo.state = .bad(why) }
            } else {
                photo.state = .bad("เปิดรูปนี้ไม่ได้")
            }
            DispatchQueue.main.async {
                guard let self = self, let at = self.photos.firstIndex(where: { $0.id == photo.id }) else { return }
                self.photos[at] = photo
                if photo.state == .checking { self.waiting.append(photo.id); self.lookNext() }
            }
        }
    }

    /// One photo after the other through the engine page.
    private func lookNext() {
        guard !looking else { return }
        waiting.removeAll { id in !photos.contains { $0.id == id } }
        guard let id = waiting.first, let photo = photos.first(where: { $0.id == id }) else { return }
        looking = paper.look(photo: photo.jpg, w: PhotoScan.width, h: PhotoScan.height, K: photo.K, hand: photo.hand) { [weak self] why, crease in
            guard let self = self else { return }
            self.looking = false
            self.waiting.removeAll { $0 == id }
            if let at = self.photos.firstIndex(where: { $0.id == id }) { self.photos[at].state = why.isEmpty ? .good(crease: crease) : .bad(why) }
            self.lookNext()
        }
        // the page is still loading, or it was stopped by iOS while it looked at a photo and will never answer
        DispatchQueue.main.asyncAfter(deadline: .now() + (looking ? 15 : 0.5)) { [weak self] in
            guard let self = self, self.waiting.first == id else { return }
            if self.looking, let at = self.photos.firstIndex(where: { $0.id == id }) {
                self.photos[at].tries += 1
                if self.photos[at].tries >= 3 { self.photos[at].state = .bad("ตรวจรูปนี้ไม่สำเร็จ ลบแล้วเลือกใหม่"); self.waiting.removeFirst() }     // it must not hold up the others
            }
            self.looking = false
            self.lookNext()
        }
    }

    /// Saves the usable photos as a scan; `finished` is its folder.
    func save() { save(usable) }

    func save(_ good: [Photo]) {
        guard !saving, !good.isEmpty else { return }
        problem = ""
        guard let writer = try? ScanWriter() else { problem = "บันทึกไฟล์ไม่ได้"; return }
        self.writer = writer
        saving = true
        for photo in good { writer.add(photo: photo.jpg, w: PhotoScan.width, h: PhotoScan.height, K: photo.K, hand: photo.hand) }
        writer.finish(palmUp: true, skipped: [:], extra: ["photos": good.count, "lifting": false, "paper": Paper.size, "model": Paper.model]) { [weak self] url in
            guard let self = self else { return }
            self.writer = nil
            self.saving = false
            guard let url = url else { self.problem = "บันทึกไฟล์ไม่ได้ ที่เก็บในเครื่องอาจเต็ม"; return }
            People.setName(UserDefaults.standard.string(forKey: "person") ?? "", of: url)
            self.finished = url
        }
    }

    // MARK: one photo

    private static func read(_ data: Data) -> (CGImage, Double?)? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                                        kCGImageSourceThumbnailMaxPixelSize: height]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        let about = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any]
        return (image, focal(about))
    }

    /// The lens in 35 mm terms, from a photo's metadata.
    static func focal(_ about: [String: Any]?) -> Double? {
        let exif = about?[kCGImagePropertyExifDictionary as String] as? [String: Any]
        guard let f = (exif?[kCGImagePropertyExifFocalLenIn35mmFilm as String] as? NSNumber)?.doubleValue, f > 5 else { return nil }
        return f
    }

    private static func upright(_ image: UIImage) -> CGImage? {
        let s = CGFloat(height) / max(image.size.width, image.size.height), size = CGSize(width: (image.size.width * s).rounded(), height: (image.size.height * s).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.preferredRange = .standard
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }.cgImage
    }

    /// The photo as large as it fits in 1440 x 1920 (one taken with the phone held across is turned), and its camera [fx, fy, cx, cy].
    /// The lens is given over the diagonal of the whole 4:3 picture, of which a 16:9 or square one is a part. 26 mm: most iPhones' main camera, for
    /// photos that do not say; one of 29 mm taken for 26 makes the hand about 1 mm longer.
    private static func frame(_ image: CGImage, f35: Double?) -> (image: CGImage, K: [Double])? {
        let w = Double(image.width), h = Double(image.height), long = max(w, h), short = min(w, h)
        let s = min(Double(width) / short, Double(height) / long)
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let g = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
        g.interpolationQuality = .high
        g.translateBy(x: CGFloat(width) / 2, y: CGFloat(height) / 2)
        if w > h { g.rotate(by: .pi / 2) }
        g.draw(image, in: CGRect(x: -w * s / 2, y: -h * s / 2, width: w * s, height: h * s))
        guard let out = g.makeImage() else { return nil }
        let f = (f35 ?? 26) * 1.25 * max(long, short * 4 / 3) / 43.267 * s
        return (out, [f, f, Double(width - 1) / 2, Double(height - 1) / 2])
    }

    /// What is wrong with the hand in the photo, by the rules of the scan screen; nil when nothing is.
    private static func problem(_ hand: [CGPoint]) -> String? {
        guard hand.count == 21 else { return "ไม่เห็นมือ ให้เห็นมือขวาทั้งมือและข้อมือ" }
        func inside(_ p: CGPoint) -> Bool { p.x > 0.01 * CGFloat(width) && p.x < 0.99 * CGFloat(width) && p.y > 0.01 * CGFloat(height) && p.y < 0.99 * CGFloat(height) }
        let arm = CGPoint(x: hand[0].x + (hand[0].x - hand[9].x) * 0.45, y: hand[0].y + (hand[0].y - hand[9].y) * 0.45)
        if !hand.allSatisfy(inside) || !inside(arm) { return "มือหรือข้อมือชิดขอบรูปไป ถ่ายให้เห็นข้อมือ แขนช่วงสั้น ๆ และกระดาษทั้งแผ่น" }
        if !ScanModel.palmFacing(hand) { return "ต้องเป็นมือขวาที่หงายฝ่ามือขึ้น" }
        if ScanModel.bendDegrees(hand) > 30 { return "เหยียดนิ้วให้ตรง แนบกระดาษ" }
        if ScanModel.spreadDegrees(hand) > ScanModel.maxSpread { return "หุบนิ้วเข้าหน่อย ให้นิ้วห่างกันนิดเดียว" }
        return nil
    }
}

struct PhotoScanView: View {
    private let onDone: ((URL) -> Void)?                // Hand Match goes its own way from here (MeasureView); without it the result opens
    @StateObject private var scan = PhotoScan()
    @Environment(\.dismiss) private var dismiss
    @State private var picked: [PhotosPickerItem] = []
    @State private var camera = false

    init(onDone: ((URL) -> Void)? = nil) { self.onDone = onDone }

    var body: some View {
        List {
            Section("วิธีถ่าย") {
                Label("วางกระดาษ A4 เปล่าแผ่นเดียวบนโต๊ะแข็งที่ไม่ใช่สีขาว ไม่ซ้อน ไม่พับ", systemImage: "1.circle")
                Label("หงายมือขวาบนกระดาษ ให้รอยพับข้อมืออยู่บนกระดาษ นิ้วเหยียดตรง ห่างกันนิดเดียว มือแนบกระดาษ", systemImage: "2.circle")
                Label("ถือมือถือตรงเหนือมือราว 35 ซม. ให้เห็นกระดาษครบ 4 ด้าน ใช้ 1x ไม่ซูม ไม่ใช้แฟลช ไม่ตัดรูป", systemImage: "3.circle")
                Label("ถ่าย \(PhotoScan.enough)–5 รูป ไม่ต้องขยับมือ แอปเฉลี่ยให้ รูปที่มีกระดาษไม่ครบใช้ไม่ได้", systemImage: "4.circle")
            }
            .font(.subheadline)
            Section {
                if UIImagePickerController.isSourceTypeAvailable(.camera) {
                    Button { camera = true } label: { Label("ถ่ายรูป", systemImage: "camera") }
                }
                PhotosPicker(selection: $picked, maxSelectionCount: PhotoScan.most, matching: .images, preferredItemEncoding: .current) {
                    Label("เลือกรูปที่ถ่ายไว้แล้ว", systemImage: "photo.on.rectangle")
                }
            }
            .font(.headline)
            .disabled(scan.photos.count >= PhotoScan.most)
            if !scan.photos.isEmpty {
                Section {
                    ForEach(scan.photos) { row($0) }
                        .onDelete { at in scan.remove(at.map { scan.photos[$0].id }) }
                } header: {
                    Text("ใช้ได้ \(scan.usable.count) จาก \(scan.photos.count) รูป")
                } footer: {
                    Text("ปัดรูปไปทางซ้ายเพื่อลบ · รูปเก็บไว้ในเครื่องนี้เท่านั้น")
                }
            }
        }
        .safeAreaInset(edge: .bottom) { go }
        // finds the sheet in every photo; it must be on screen, or iOS may put it to sleep
        .background(alignment: .bottom) { PaperFinderPage(finder: scan.paper).frame(width: 2, height: 2).allowsHitTesting(false).accessibilityHidden(true) }
        .navigationTitle("วัดจากรูปถ่าย")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("ปิด") { dismiss() } } }
        .onChange(of: picked) { _, items in
            guard !items.isEmpty else { return }
            picked = []
            Task { @MainActor in
                for item in items {
                    if let data = try? await item.loadTransferable(type: Data.self) { scan.add(data) }
                }
            }
        }
        .fullScreenCover(isPresented: $camera) {
            PhotoCamera { image, f35 in scan.add(image, f35: f35) }.ignoresSafeArea()
        }
        .navigationDestination(item: onDone == nil ? $scan.finished : Binding<URL?>.constant(nil)) { ResultView(scanURL: $0) }
        .onChange(of: scan.finished) { _, url in
            if let url = url { onDone?(url) }
        }
    }

    @ViewBuilder private var go: some View {
        let n = scan.usable.count
        if n > 0 || !scan.problem.isEmpty {
            VStack(spacing: 6) {
                if !scan.problem.isEmpty { Text(scan.problem).font(.subheadline).foregroundStyle(.red) }
                if n > 0 && n < PhotoScan.enough { Text("ถ่ายเพิ่มอีก \(PhotoScan.enough - n) รูป ค่าจะน่าเชื่อถือกว่า").font(.subheadline).foregroundStyle(.secondary) }
                Button { scan.save() } label: {
                    HStack(spacing: 8) {
                        if scan.saving || scan.checking { ProgressView() }
                        Text(scan.saving ? "กำลังบันทึก…" : scan.checking ? "รอตรวจรูปให้ครบก่อน" : "วัดมือจาก \(n) รูป").font(.headline)
                    }
                    .frame(maxWidth: .infinity)
                }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    .disabled(n == 0 || scan.checking || scan.saving)
            }
            .padding()
            .background(.bar)
        }
    }

    private func row(_ photo: PhotoScan.Photo) -> some View {
        HStack(spacing: 12) {
            Group {
                if let small = photo.small { Image(uiImage: small).resizable().scaledToFill() } else { Color.gray.opacity(0.2) }
            }
            .frame(width: 54, height: 72)
            .clipShape(RoundedRectangle(cornerRadius: 6))
            VStack(alignment: .leading, spacing: 3) {
                switch photo.state {
                case .checking:
                    HStack { ProgressView(); Text("กำลังหากระดาษและมือ…").foregroundStyle(.secondary) }
                case .good(let crease):
                    Label("ใช้ได้", systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                    if !crease { Text("ไม่เห็นรอยพับข้อมือชัด (มักเพราะมีเงาที่ข้อมือ) ความยาวมืออาจไม่ได้จากรูปนี้").font(.caption).foregroundStyle(.secondary) }
                    if !photo.knowsLens { Text("รูปนี้ไม่มีข้อมูลเลนส์ (มักเพราะส่งผ่านแชต) อาจคลาดเพิ่มราว 1 มม.").font(.caption).foregroundStyle(.secondary) }
                case .bad(let why):
                    Label(why, systemImage: "xmark.circle.fill").foregroundStyle(.orange).fixedSize(horizontal: false, vertical: true)
                }
            }
            .font(.subheadline)
        }
    }
}

/// The phone's own camera, for one photo. Gives it with its lens in 35 mm terms.
struct PhotoCamera: UIViewControllerRepresentable {
    let taken: (UIImage, Double?) -> Void
    @Environment(\.dismiss) private var dismiss

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let camera = UIImagePickerController()
        camera.sourceType = .camera
        camera.cameraDevice = .rear
        camera.cameraFlashMode = .off
        camera.delegate = context.coordinator
        return camera
    }

    func updateUIViewController(_ camera: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        private let parent: PhotoCamera
        init(_ parent: PhotoCamera) { self.parent = parent }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let image = info[.originalImage] as? UIImage { parent.taken(image, PhotoScan.focal(info[.mediaMetadata] as? [String: Any])) }
            parent.dismiss()
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { parent.dismiss() }
    }
}
