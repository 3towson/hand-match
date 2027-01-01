# ios: แอป iPhone

GitHub สร้างไฟล์แอปให้เองทุกครั้งที่โฟลเดอร์นี้เปลี่ยน ไม่ต้องมี Mac วิธีติดตั้ง: [docs/INSTALL-TH.md](../docs/INSTALL-TH.md)

| โฟลเดอร์ | แอป | ไฟล์ที่ได้ |
|---|---|---|
| `HandMatch/` | **Hand Match** สำหรับทุกคน: สแกนมือ แล้วลองจับเมาส์ 3 ท่า เก็บแค่ขนาดมือล่าสุด ลบรูปหลังวัดเสร็จ | `HandMatch.ipa` |
| `HandMatchDev/` | **Hand Match Dev** ของทีม: มีชื่อเจ้าของมือ ประวัติสแกน เทียบสายวัด และส่วนทดลอง | `HandMeasure.ipa` (ชื่อเดิม) |
| `Shared/` | ส่วนที่สองแอปใช้ร่วมกัน: สแกน คำนวณ แสดงผล | |
| `Tests/` | ตัวตรวจบน iPhone จำลอง และภาพหน้าจอทุกหน้า | |

ติดตั้งคู่กันได้ ข้อมูลไม่ปนกัน ตั้งแต่เวอร์ชัน 37.1 วัดเหมือนกันทุกอย่าง: ใช้ LiDAR ถ้าเครื่องมี ไม่มีก็ใช้กระดาษ A4 (iPhone XR ขึ้นไป) และวัดจากรูปถ่ายบน A4 ได้ ต้องใช้ iOS 17 ขึ้นไป

## Shared/ ใช้ร่วมกัน

| ไฟล์ | ทำอะไร |
|---|---|
| `ScanModel.swift` | **หัวใจของการสแกน** คอยดูมือ บอกว่าต้องทำอะไร และเก็บภาพ |
| `ScanView.swift` | ภาพจากกล้องและหน้าสแกนของ Hand Match Dev |
| `HandEdge.swift` | หาขอบมือจากสีในภาพ ไว้วาดกรอบมือ |
| `SteadyLight.swift` | คุมแสงของกล้อง ไม่ให้ภาพมืดหรือกะพริบ |
| `Paper.swift` | วัดบนกระดาษ A4 เมื่อไม่มี LiDAR |
| `Photos.swift` | วัดจากรูปถ่าย |
| `ScanStore.swift` | บันทึกและบีบไฟล์สแกน |
| `ResultView.swift` | หน้าผล เปิด `engine.html` ในแอป |
| `FingerSideView.swift` | ถ่ายนิ้วด้านข้างเพื่อวัดความหนา |
| `People.swift` | ชื่อเจ้าของมือและขนาดจริงที่วัดเอง |
| `engine.html` | หน้าคำนวณ **สร้างจาก `web/` อย่าแก้เอง** |
| `Poses/` | ภาพท่านิ้ว |

## HandMatch/ แอปสำหรับทุกคน

| ไฟล์ | ทำอะไร |
|---|---|
| `HandMatchApp.swift` | จุดเริ่มของแอป |
| `TryOnView.swift` | หน้าลองจับเมาส์ |
| `MeasureView.swift` | เรียงขั้นตอนการวัด |
| `MeasurePages.swift` | หน้าก่อนและหลังเปิดกล้อง |
| `GuideView.swift`, `ScanLook.swift` | หน้ากล้องตอนสแกน: เงามือ คำแนะนำ แถบความคืบหน้า |
| `HandStore.swift` | เก็บขนาดมือล่าสุด |
| `Theme.swift` | สีและปุ่ม |
| `fit.html` | หน้าลองจับเมาส์ **สร้างจาก `web/` อย่าแก้เอง** |

## HandMatchDev/ แอปของทีม

| ไฟล์ | ทำอะไร |
|---|---|
| `HandMeasureApp.swift` | จุดเริ่มของแอป |
| `HomeView.swift` | หน้าแรกและประวัติสแกน |
| `ErrorsView.swift` | สรุปความคลาดเทียบกับสายวัด |
| `FrontDepthView.swift` | ทดลองกล้องหน้า |
| `hand3d.html` | หน้ามือ 3D **สร้างจาก `web/` อย่าแก้เอง** |

## Tests/

| ไฟล์ | ทำอะไร |
|---|---|
| `HandMatch/ScreensTests.swift` | ถ่ายภาพหน้าจอทุกหน้าของ Hand Match ไว้ดูโดยไม่ต้องลงเครื่อง |
| `HandMatchDev/PhotoScanTests.swift` | ตรวจการวัดจากรูปถ่ายและหน้าผล |

`project.yml` บอก XcodeGen ว่าแอปไหนใช้โฟลเดอร์ไหน · `../.github/workflows/ios.yml` คือขั้นตอนที่ GitHub ใช้สร้างแอป

รายละเอียดทุกไฟล์ (ภาษาอังกฤษ สำหรับ AI): [CLAUDE.md](CLAUDE.md)
