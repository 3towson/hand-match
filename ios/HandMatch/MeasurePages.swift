import SwiftUI

/// The pages before and after the camera (MeasureView puts them in order). Each takes plain values, so that it can be looked at by itself (ios/Tests/HandMatch).

/// Before the scan: how the hand lies, in one picture and three lines, and how this phone measures.
struct PreparePage: View {
    let paper: Bool                     // no LiDAR: a sheet of A4 under the hand gives the scale
    let close: () -> Void
    let go: () -> Void

    var body: some View {
        Page {
            GeometryReader { g in HandStage(paper: paper, width: 223 * g.size.height / 318, top: 52 * g.size.height / 318) }
                .containerRelativeFrame(.vertical) { high, _ in min(318, max(210, high - 300)) }       // smaller where the three lines would not fit
                .overlay(alignment: .topLeading) { tag("ถือเหนือมือ 30–35 ซม.", "iphone").padding(16) }
                .overlay(alignment: .bottomTrailing) { tag(paper ? "ข้อมืออยู่บนกระดาษ" : "เห็นข้อมือด้วย", nil).padding(16) }
                .overlay(alignment: .topTrailing) { CloseButton(action: close).padding(12) }
                .accessibilityElement(children: .contain)
            VStack(spacing: 8) {
                Text("สแกนมือขวา").font(.title.bold()).foregroundStyle(Color.ink).accessibilityAddTraits(.isHeader)
                Label(paper ? "เครื่องนี้ไม่มี LiDAR ใช้กระดาษ A4 แทน" : "เครื่องนี้มี LiDAR ไม่ต้องใช้กระดาษ", systemImage: paper ? "doc" : "checkmark")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(paper ? Color.deep : Color.goodInk)
                    .padding(.horizontal, 13)
                    .padding(.vertical, 6)
                    .background(paper ? Color.wash : Color.goodWash, in: Capsule())
            }
            VStack(spacing: 0) {
                if paper {
                    row("doc", "ใช้กระดาษเปล่าแผ่นเดียว", "วางเรียบบนโต๊ะแข็งที่ไม่ใช่สีขาว")
                    Divider().overlay(Color.line)
                    row("hand.raised", "หงายมือขวาแนบกระดาษ", "นิ้วเหยียดตรง ไม่ติดกัน")
                } else {
                    row("hand.raised", "หงายมือขวาบนโต๊ะแข็ง", "โต๊ะสีต่างจากมือ นิ้วไม่ติดกัน")
                }
                Divider().overlay(Color.line)
                row("applewatch.slash", "ถอดแหวนและนาฬิกา", "ถลกแขนเสื้อให้เห็นข้อมือ")
                if !paper {
                    Divider().overlay(Color.line)
                    row("sun.max", "อยู่ในที่สว่าง", "ถ้ามืด เปิดไฟฉายในหน้าถัดไปได้")
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 3)
            .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            .shadow(color: Color.deep.opacity(0.06), radius: 14, y: 8)
        } foot: {
            Button(action: go) { Label("เปิดกล้อง", systemImage: "camera.viewfinder") }.buttonStyle(MainButton())
            Label("รูปใช้คำนวณในเครื่องนี้แล้วลบทิ้ง เก็บแค่ขนาดมือ", systemImage: "lock")
                .font(.caption)
                .foregroundStyle(Color.soft)
        }
    }

    private func tag(_ text: String, _ icon: String?) -> some View {
        HStack(spacing: 6) {
            if let icon = icon { Image(systemName: icon) }
            Text(text)
        }
        .font(.footnote.weight(.semibold))
        .foregroundStyle(.white)
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .background(Color.ink.opacity(0.88), in: Capsule())
    }

    private func row(_ icon: String, _ title: String, _ more: String) -> some View {
        HStack(spacing: 13) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundStyle(Color.violet)
                .frame(width: 42, height: 42)
                .background(Color.wash, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(.callout.weight(.semibold)).foregroundStyle(Color.ink)
                Text(more).font(.footnote).foregroundStyle(Color.soft)
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(.vertical, 10)
        .accessibilityElement(children: .combine)
    }
}

/// While the engine measures. The hand may go.
struct WorkingPage: View {
    let part: Double
    var fromPhotos = false
    let close: () -> Void
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var down = false

    var body: some View {
        Page {
            HandStage(width: 300, top: 38) {
                GeometryReader { g in
                    Beam()
                        .frame(width: g.size.width + 24, height: 94)
                        .position(x: g.size.width / 2, y: (down ? 0.86 : 0.1) * g.size.height)
                        .animation(still ? nil : .easeInOut(duration: 1.7).repeatForever(autoreverses: true), value: down)
                }
            }
            .frame(height: 410)
            .overlay(alignment: .topTrailing) { CloseButton(action: close).padding(12) }
            .onAppear { if !still { down = true } }
            VStack(spacing: 6) {
                Text("กำลังวัดมือของคุณ").font(.title.bold()).foregroundStyle(Color.ink)
                Text(fromPhotos ? "ใช้เวลาไม่ถึงครึ่งนาที" : "ราวครึ่งนาที ยกมือออกได้แล้ว").foregroundStyle(Color.soft)
            }
            .multilineTextAlignment(.center)
            .padding(.top, 8)
            GeometryReader { g in
                Capsule().fill(Color.line)
                Capsule().fill(Color.violet).frame(width: max(10, g.size.width * part))
            }
            .frame(height: 10)
            .padding(.horizontal, 30)
            .padding(.top, 10)
            .animation(.easeOut(duration: 0.5), value: part)
            .accessibilityElement()
            .accessibilityLabel("คืบหน้า")
            .accessibilityValue("\(Int(part * 100)) เปอร์เซ็นต์")
        } foot: { EmptyView() }
    }

    private struct Beam: View {
        var body: some View {
            VStack(spacing: 0) {
                LinearGradient(colors: [Color.mint.opacity(0), Color.mint.opacity(0.35)], startPoint: .top, endPoint: .bottom)
                Capsule().fill(Color.mint).frame(height: 4).shadow(color: Color.mint, radius: 8)
            }
        }
    }
}

/// The two sizes, and where on the hand they were taken.
struct ResultPage: View {
    let length: Double?                 // mm
    let width: Double?
    let notes: [String]
    let close: () -> Void
    let again: () -> Void
    let go: () -> Void

    var body: some View {
        Page {
            let small = !notes.isEmpty                  // what the engine has to say must be in sight without scrolling
            HandStage(width: small ? 155 : 262, top: small ? 18 : 30) {
                GeometryReader { g in
                    let k = g.size.width / 720
                    SizeLine(from: CGPoint(x: 272 * k, y: 57 * k), to: CGPoint(x: 272 * k, y: 773 * k))
                    SizeLine(from: CGPoint(x: 80 * k, y: 478 * k), to: CGPoint(x: 410 * k, y: 478 * k))
                }
            }
            .frame(height: small ? 202 : 338)
            .overlay(alignment: .topTrailing) { CloseButton(action: close).padding(12) }
            VStack(spacing: 4) {
                Label("ได้ขนาดมือแล้ว", systemImage: "checkmark.circle.fill")
                    .labelStyle(Ticked())
                    .font(.title.bold())
                    .foregroundStyle(Color.ink)
                Text(notes.isEmpty ? "พร้อมลองจับเมาส์ด้วยมือนี้" : "ลองจับเมาส์ได้ แต่ขนาดอาจคลาด").foregroundStyle(Color.soft)
            }
            HStack(spacing: 12) {
                size("ความยาวมือ", "arrow.up.and.down", length)
                size("ความกว้างมือ", "arrow.left.and.right", width)
            }
            if !notes.isEmpty { Notes(notes: notes) }
        } foot: {
            Button(action: go) { Label("ลองจับเมาส์", systemImage: "computermouse") }.buttonStyle(MainButton())
            Button(action: again) { Label("วัดใหม่", systemImage: "arrow.counterclockwise").font(.headline).frame(maxWidth: .infinity, minHeight: 44) }
        }
    }

    private struct Ticked: LabelStyle {
        func makeBody(configuration: Configuration) -> some View {
            HStack(spacing: 8) {
                configuration.icon.foregroundStyle(Color.good)
                configuration.title
            }
        }
    }

    private func size(_ name: String, _ icon: String, _ mm: Double?) -> some View {
        VStack(spacing: 2) {
            Label(name, systemImage: icon).font(.footnote.weight(.medium)).foregroundStyle(Color.soft)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(mm.map { String(format: "%.1f", $0 / 10) } ?? "—").font(.largeTitle.bold().monospacedDigit()).foregroundStyle(Color.ink)
                if mm != nil { Text("ซม.").font(.callout).foregroundStyle(Color.soft) }
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 13)
        .background(.white, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .shadow(color: Color.deep.opacity(0.06), radius: 14, y: 8)
        .accessibilityElement(children: .combine)
    }

    /// A line with two ends, as on a drawing.
    private struct SizeLine: View {
        let from: CGPoint
        let to: CGPoint
        var body: some View {
            Path { path in
                let long = max(hypot(to.x - from.x, to.y - from.y), 1), a = -(to.y - from.y) / long * 8, b = (to.x - from.x) / long * 8
                path.move(to: from)
                path.addLine(to: to)
                for p in [from, to] {
                    path.move(to: CGPoint(x: p.x - a, y: p.y - b))
                    path.addLine(to: CGPoint(x: p.x + a, y: p.y + b))
                }
            }
            .stroke(.white, style: StrokeStyle(lineWidth: 3, lineCap: .round))
            .shadow(color: Color.ink.opacity(0.35), radius: 2, y: 1)
        }
    }
}

/// No hand length: what to put right, in the engine's words (`warnings` in web/measure/measure.js).
struct FailedPage: View {
    let notes: [String]
    var fromPhotos = false
    let close: () -> Void
    let again: () -> Void

    var body: some View {
        Page {
            HStack { Spacer(); CloseButton(action: close) }
            VStack(spacing: 14) {
                Image(systemName: "hand.raised.slash.fill")
                    .font(.system(size: 40))
                    .foregroundStyle(Color.warnInk)
                    .frame(width: 92, height: 92)
                    .background(Color.warnWash, in: RoundedRectangle(cornerRadius: 30, style: .continuous))
                    .accessibilityHidden(true)
                VStack(spacing: 6) {
                    Text("ยังวัดมือไม่ได้").font(.title.bold()).foregroundStyle(Color.ink)
                    Text(fromPhotos ? "จัดตามนี้ แล้วถ่ายรูปใหม่" : "จัดตามนี้ แล้วสแกนใหม่").foregroundStyle(Color.soft)
                }
            }
            .multilineTextAlignment(.center)
            .padding(.top, 34)
            .padding(.bottom, 8)
            Notes(notes: notes)
        } foot: {
            Button(action: again) { Label(fromPhotos ? "ใช้รูปใหม่" : "สแกนใหม่", systemImage: "arrow.counterclockwise") }.buttonStyle(MainButton())
        }
    }
}

struct Notes: View {
    let notes: [String]
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(notes, id: \.self) { note in
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Image(systemName: "exclamationmark.circle.fill").foregroundStyle(Color.warn).accessibilityHidden(true)
                    Text(note.unbroken).foregroundStyle(Color.ink).fixedSize(horizontal: false, vertical: true)
                }
                .font(.subheadline)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(.white, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .shadow(color: Color.deep.opacity(0.06), radius: 14, y: 8)
    }
}

/// A page: what fits on the screen stays still, only larger type or a small phone makes it scroll; what to press is always in sight at the bottom.
struct Page<Content: View, Foot: View>: View {
    @ViewBuilder var content: Content
    @ViewBuilder var foot: Foot

    var body: some View {
        ScrollView {
            VStack(spacing: 15) { content }
                .frame(maxWidth: 460)
                .padding(.horizontal, 20)
                .padding(.top, 2)
                .padding(.bottom, 12)
                .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .safeAreaInset(edge: .bottom, spacing: 0) {
            VStack(spacing: 9) { foot }
                .frame(maxWidth: 460)
                .padding(.horizontal, 20)
                .padding(.top, 8)
                .padding(.bottom, 6)
                .frame(maxWidth: .infinity)
                .background(Color.sheet)
        }
        .background(Color.sheet.ignoresSafeArea())
    }
}
