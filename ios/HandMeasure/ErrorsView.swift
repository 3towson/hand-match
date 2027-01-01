import SwiftUI

/// How far the app's hand length, hand width and finger lengths (fingertip to the last fold at the base) are from the real sizes, over every scan that has
/// a name and a real size. The thumb has no fold in a scan: its real size is only kept (People).
struct ErrorsView: View {
    @State private var rows: [People.Row] = []
    @State private var share: SharedFile?

    var body: some View {
        List {
            if rows.isEmpty {
                Text("ยังไม่มีค่าให้เทียบ: เปิดผลสแกน ใส่ชื่อเจ้าของมือ แล้วกรอกขนาดที่วัดจริงในช่อง วัดเอง")
                    .foregroundStyle(.secondary)
            }
            if older > 0 {
                Text("มี \(older) สแกนที่คำนวณด้วยเวอร์ชันอื่น ไม่ใช่ \(AppVersion.now): เปิดสแกนนั้นหนึ่งครั้งเพื่อคำนวณใหม่ ก่อนเทียบว่าเวอร์ชันนี้ดีแค่ไหน")
                    .foregroundStyle(.orange)
            }
            ForEach(["hand_length", "hand_width", "index_fold", "middle_fold", "ring_fold", "little_fold"], id: \.self) { key in
                part(key)
                part(key, paper: true)
            }
            if !rows.isEmpty {
                Text("นิ้วโป้ง: แอปยังไม่วัดถึงเส้นพับ ค่าที่วัดจริงกรอกเก็บไว้ได้")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .navigationTitle("ความคลาดเคลื่อน")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    People.writeCSV()
                    share = SharedFile(url: People.csv)
                } label: {
                    Label("ส่งไฟล์ตาราง", systemImage: "square.and.arrow.up")
                }
                .disabled(rows.isEmpty)
            }
        }
        .sheet(item: $share) { f in ShareSheet(items: [f.url]) }
        .onAppear { rows = People.rows() }
    }

    /// Scans whose values come from another version than this app: their errors say nothing about this one.
    private var older: Int { Set(rows.filter { $0.version != AppVersion.now }.map { $0.scan }).count }

    @ViewBuilder
    private func part(_ key: String, paper: Bool = false) -> some View {
        let these = rows.filter { $0.key == key && $0.paper == paper }
        let people = Array(Set(these.map { $0.person })).sorted()
        if !these.isEmpty {
            Section {
                line("ทั้งหมด \(these.count) สแกน จาก \(people.count) คน", these, bold: true)
                ForEach(people, id: \.self) { person in
                    let own = these.filter { $0.person == person }
                    line("\(person) (\(own.count) สแกน)", own, bold: false)
                }
            } header: {
                Text(People.label(key) + (paper ? " · วัดบนกระดาษ A4" : ""))
            } footer: {
                Text("คลาด = ค่าจากแอป ลบ ค่าที่วัดจริง · % เทียบกับค่าที่วัดจริง · เฉลี่ยจากทุกสแกน ควรสแกนคนละจำนวนเท่ากัน")
            }
        }
    }

    private func line(_ title: String, _ these: [People.Row], bold: Bool) -> some View {
        let errors = these.map { $0.error }
        let sizes = errors.map { abs($0) }
        let shares = these.map { abs($0.error) / $0.real * 100 }
        let count = Double(max(errors.count, 1))
        let mean = errors.reduce(0, +) / count
        let size = sizes.reduce(0, +) / count
        let most = sizes.max() ?? 0
        let share = shares.reduce(0, +) / count
        let mostShare = shares.max() ?? 0
        return VStack(alignment: .leading, spacing: 2) {
            Text(title).fontWeight(bold ? .semibold : .regular)
            Text(String(format: "คลาดเฉลี่ย %.1f มม. (%.1f%%) · มากสุด %.1f มม. (%.1f%%)", size, share, most, mostShare))
                .font(.subheadline.monospacedDigit())
            Text(String(format: "แอปอ่าน%@กว่าจริงเฉลี่ย %.1f มม.", mean >= 0 ? "มาก" : "น้อย", abs(mean)))
                .font(.caption.monospacedDigit())
                .foregroundStyle(.secondary)
        }
    }
}
