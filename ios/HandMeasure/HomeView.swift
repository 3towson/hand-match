import SwiftUI
import ARKit

struct HomeView: View {
    @AppStorage("palmUp") private var palmUp = true
    @State private var showScan = false
    @State private var scans: [URL] = []
    @AppStorage(SteadyLight.key) private var steadyLight = true
    @AppStorage("person") private var person = ""          // whose hand the next scan shows (ScanModel.finish saves it)
    @State private var known: [String] = []
    @AppStorage(Paper.key) private var tryPaper = false    // on a phone with LiDAR: measure with a sheet of A4 all the same
    @State private var showPhotos = false
    private var onPaper: Bool { Paper.offered && (!Paper.hasLiDAR || tryPaper) }     // Paper.mode, followed by this screen

    var body: some View {
        NavigationStack {
            List {
                whose
                way
                Section {
                    Picker("วางมือแบบ", selection: $palmUp) {
                        Text("หงายมือ").tag(true)
                        Text("คว่ำมือ").tag(false)
                    }
                    .pickerStyle(.segmented)
                    Button {
                        showScan = true
                    } label: {
                        Label(name.isEmpty ? "ใส่ชื่อเจ้าของมือก่อน" : "สแกนมือของ \(name)", systemImage: "hand.raised.fingers.spread")
                            .font(.headline)
                    }
                    .disabled(!Paper.canScan || name.isEmpty)
                    if Paper.offered {                                  // with LiDAR too (the owner, 2027-01-01)
                        Button {
                            showPhotos = true
                        } label: {
                            Label(name.isEmpty ? "ใส่ชื่อก่อน แล้ววัดจากรูปถ่าย" : "วัดมือของ \(name) จากรูปถ่าย", systemImage: "photo.on.rectangle.angled")
                                .font(.headline)
                        }
                        .disabled(name.isEmpty)
                    }
                } footer: {
                    if !Paper.canScan {
                        Text(Paper.cannotScan)
                    } else {
                        Text(palmUp ? "หงายมือ: วัดความยาวมือจากรอยพับข้อมือ" : "คว่ำมือ: ไม่ได้ความยาวมือ เพราะไม่เห็นรอยพับข้อมือ")
                    }
                }

                if onPaper { PaperSteps() } else {
                Section("วิธีสแกน") {
                    Label("ก่อนเริ่ม: ถอดแหวนและนาฬิกา ถลกแขนเสื้อให้พ้นข้อมืออย่างน้อย 5 ซม. ใช้โต๊ะแข็งสีเดียว แผ่นรองสีดำดีที่สุด แผ่นรองตัดสีเขียวทำให้นิ้วออกมาแคบกว่าจริง ไม่ใช่เบาะ ผ้านุ่ม กระจก หรือโต๊ะที่มันเงา เลื่อนโน้ตบุ๊กและของอื่นให้ห่างมืออย่างน้อยหนึ่งฝ่ามือ", systemImage: "checklist")
                    Label("โต๊ะมีลายหรือสีใกล้ผิว: วางมือบนกระดาษ A4 เปล่าแทนได้ แผ่นเดียว ไม่ยับ ให้รอยพับข้อมืออยู่บนกระดาษ และเห็นขอบกระดาษครบ 4 ด้าน", systemImage: "doc")
                    Label("หงายมือขวาบนโต๊ะแข็งเรียบที่สีต่างจากมือ แขนท่อนล่างวางราบแนวเดียวกับมือ ข้อมือตรง นิ้วเหยียดตรง ห่างกันนิดเดียวพอไม่ติดกัน อย่ากางกว้าง", systemImage: "1.circle")
                    Label("ถือมือถือตรงเหนือมือราว 30–35 ซม. ให้เห็นทั้งมือและข้อมือ แล้วกด ถ่ายกรอบมือ", systemImage: "2.circle")
                    Label("กด เริ่มสแกน แล้วถือนิ่ง ๆ แอปถ่ายต่อกันเอง 3 รอบ รอบละ 12 ภาพ ไม่ต้องยกมือ มือถือสั่นแรงทุกครั้งที่ขึ้นรอบใหม่", systemImage: "3.circle")
                    Label("มือต้องแนบโต๊ะและนิ่งตลอด เปิดไฟให้สว่าง ให้เห็นรอยพับข้อมือชัด", systemImage: "4.circle")
                }
                .font(.subheadline)
                }

                Section("ทดลอง") {
                    Toggle(isOn: $steadyLight) {
                        Label("ลดภาพกระพริบจากหลอดไฟ", systemImage: "lightbulb")
                    }
                    if Paper.hasLiDAR {
                        Toggle(isOn: $tryPaper) {
                            Label("ลองวัดด้วยกระดาษ A4 แทน LiDAR", systemImage: "doc")
                        }
                    }
                    NavigationLink {
                        FrontDepthView()
                    } label: {
                        Label("ความหนานิ้วด้วยกล้องหน้า", systemImage: "faceid")
                    }
                }

                Section("การสแกนที่บันทึกไว้") {
                    NavigationLink {
                        ErrorsView()
                    } label: {
                        Label("สรุปความคลาดเคลื่อน", systemImage: "ruler")
                    }
                    if !onPaper {
                        NavigationLink {
                            FingerSideView()
                        } label: {
                            Label("ความอ้วนนิ้วที่ถ่ายไว้", systemImage: "hand.point.up.left")
                        }
                    }
                    if scans.isEmpty {
                        Text("ยังไม่มี").foregroundStyle(.secondary)
                    }
                    ForEach(scans, id: \.self) { url in
                        NavigationLink(value: url) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(url.lastPathComponent.replacingOccurrences(of: "_", with: " "))
                                    .font(.body.monospacedDigit())
                                if let s = ScanStore.summary(of: url) {
                                    Text(s).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    .onDelete { idx in
                        for i in idx { try? FileManager.default.removeItem(at: scans[i]) }
                        People.writeCSV()
                        reload()
                    }
                }
            }
            .navigationTitle(Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "Hand Match Dev")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Text("เวอร์ชัน \(AppVersion.now)").font(.footnote).foregroundStyle(.secondary)
                }
            }
            .navigationDestination(for: URL.self) { url in
                ResultView(scanURL: url)
            }
            .fullScreenCover(isPresented: $showScan, onDismiss: reload) {
                NavigationStack {
                    ScanView(palmUp: palmUp, lifting: false, snug: true)
                }
            }
            .fullScreenCover(isPresented: $showPhotos, onDismiss: reload) {
                NavigationStack { PhotoScanView() }
            }
            .onAppear(perform: reload)
        }
    }

    private var name: String { People.clean(person) }

    /// Which of the two ways this phone measures: the app sees for itself whether it has LiDAR.
    private var way: some View {
        Section("เครื่องนี้วัดแบบไหน") {
            if !Paper.hasLiDAR {
                Label {
                    Text("**ไม่มี LiDAR ใช้กระดาษ A4** วางมือบนกระดาษ A4 เปล่า แอปใช้ขนาดกระดาษหาขนาดมือ เลือกได้ว่าจะสแกนด้วยกล้องหรือใช้รูปถ่าย")
                } icon: { Image(systemName: "doc") }
            } else if tryPaper {
                Label {
                    Text("**มี LiDAR แต่กำลังลองวัดด้วยกระดาษ A4** ปิดได้ที่หัวข้อ ทดลอง ด้านล่าง")
                } icon: { Image(systemName: "doc") }
            } else {
                Label {
                    Text("**มี LiDAR** วางมือบนโต๊ะแล้วสแกนได้เลย ไม่ต้องใช้กระดาษ · **วัดจากรูปถ่าย** ต้องวางมือบนกระดาษ A4 เปล่าทุกรูป และแม่นน้อยกว่าสแกน")
                } icon: { Image(systemName: "checkmark.circle") }
            }
        }
        .font(.subheadline)
    }

    private var whose: some View {
        Section {
            HStack {
                TextField("ชื่อเล่นหรือรหัส เช่น P01", text: $person)
                    .autocorrectionDisabled()
                    .submitLabel(.done)
                if !known.isEmpty {
                    Menu {
                        ForEach(known, id: \.self) { n in
                            Button(n) { person = n }
                        }
                    } label: {
                        Label("เลือกชื่อเดิม", systemImage: "person.2")
                    }
                }
            }
        } header: {
            Text("มือของใคร")
        } footer: {
            Text("เปลี่ยนชื่อทุกครั้งที่เปลี่ยนคน · ขออนุญาตเจ้าของมือก่อนสแกน ภาพและชื่อเก็บไว้ในเครื่องนี้เท่านั้น")
        }
    }

    private func reload() {
        scans = ScanStore.list()
        known = People.known()
    }
}
