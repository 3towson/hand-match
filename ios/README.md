# แอป Hand Match: วัดมือ (iPhone + LiDAR)

แอป iPhone สำหรับวัดขนาดมือด้วยกล้องและ LiDAR (iPhone รุ่น Pro) เครื่องที่ไม่มี LiDAR ตั้งแต่ iPhone XR ขึ้นไปใช้กระดาษ A4 เปล่าวางใต้มือแทน (iOS 17 ขึ้นไป)

- `HandMeasure/` โค้ด Swift (SwiftUI + ARKit + Vision)
- `HandMeasure/Engine/engine.html` ส่วนคำนวณ ใช้โค้ดชุดเดียวกับหน้าเว็บ LiDAR ทำงานในเครื่อง ไม่ส่งภาพออกไปไหน
- `project.yml` ใช้ XcodeGen สร้างโปรเจกต์ Xcode
- `.github/workflows/ios.yml` ให้ GitHub สร้างไฟล์ `HandMeasure.ipa` (ยังไม่เซ็น) ทุกครั้งที่แก้โค้ดในโฟลเดอร์นี้

ติดตั้งลง iPhone: ดาวน์โหลด `HandMeasure-ipa` จากหน้า Actions แล้วใช้ Sideloadly เซ็นด้วย Apple ID ของตัวเอง
