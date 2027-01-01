# แอป iPhone: Hand Match และ Hand Match Dev

- **Hand Match** (`HandMatch/`) สำหรับคนทั่วไป: สแกนมือ แล้วลองจับเมาส์ 3 ท่าในภาพ 3D เก็บแค่ขนาดมือล่าสุด ลบรูปหลังวัดเสร็จ
- **Hand Match Dev** (`HandMeasure/`) แอปวัดมือเดิมสำหรับทีม: มีชื่อเจ้าของมือ ประวัติสแกน เทียบสายวัด และส่วนทดลอง

ติดตั้งคู่กันได้ ข้อมูลไม่ปนกัน ใช้ตัวสแกนกับสูตรวัดชุดเดียวกัน (ตั้งแต่เวอร์ชัน 37.1 วัดเหมือนกันทุกอย่าง: LiDAR เมื่อเครื่องมี ไม่มีก็ใช้กระดาษ A4 และวัดจากรูปถ่ายบน A4 ได้) GitHub สร้างให้สองไฟล์: `HandMatch.ipa` และ `HandMeasure.ipa` (Hand Match Dev)
ข้างล่างนี้คือรายละเอียดของส่วนวัดมือ

แอป iPhone สำหรับวัดขนาดมือด้วยกล้องและ LiDAR (iPhone รุ่น Pro) เครื่องที่ไม่มี LiDAR ตั้งแต่ iPhone XR ขึ้นไปใช้กระดาษ A4 เปล่าวางใต้มือแทน (iOS 17 ขึ้นไป)

- `HandMeasure/` โค้ด Swift (SwiftUI + ARKit + Vision)
- `HandMeasure/Engine/engine.html` ส่วนคำนวณ ใช้โค้ดชุดเดียวกับหน้าเว็บ LiDAR ทำงานในเครื่อง ไม่ส่งภาพออกไปไหน
- `project.yml` ใช้ XcodeGen สร้างโปรเจกต์ Xcode
- `.github/workflows/ios.yml` ให้ GitHub สร้างไฟล์ `HandMeasure.ipa` (ยังไม่เซ็น) ทุกครั้งที่แก้โค้ดในโฟลเดอร์นี้

ติดตั้งลง iPhone: ดาวน์โหลด `HandMeasure-ipa` จากหน้า Actions แล้วใช้ Sideloadly เซ็นด้วย Apple ID ของตัวเอง
