# Hand Match

**วัดมือด้วย iPhone แล้วลองจับเมาส์เป็นภาพ 3D ก่อนซื้อ** โปรเจกต์นักศึกษา ทีม 3 คน

[**เปิดหน้าเว็บ**](https://3towson.github.io/hand-match/) · [ดูมือ 3D](https://3towson.github.io/hand-match/hand3d.html?sample=1) · [แผนงาน](docs/PLAN-TH.md) · [เวอร์ชันไหนแม่น](docs/VERSIONS-TH.md)

![หน้าลองจับเมาส์: มือ 3D สีม่วงจับเมาส์](docs/images/try-on.jpg)

1. **วัดมือ** ด้วย LiDAR ของ iPhone รุ่น Pro หรือวางมือบนกระดาษ A4 ถ้าเครื่องไม่มี LiDAR
2. **ได้มือ 3D** ขนาดเท่ามือจริง
3. **ลองจับเมาส์** 4 รุ่น ใน 3 ท่า (palm, claw, fingertip) แล้วดูทีละนิ้วว่าพอดีไหม

ภาพข้างบนเป็นมือสมมติ ทรงเมาส์ยังเป็นทรงที่วาดเอง จนกว่าโมเดลจริงใน `models/` จะเสร็จ

## อยากทำอะไร เปิดที่ไหน

| อยาก… | เปิด |
|---|---|
| ติดตั้งแอปลง iPhone | [docs/INSTALL-TH.md](docs/INSTALL-TH.md) |
| รู้ว่างานไหนเสร็จ งานไหนค้าง | [docs/PLAN-TH.md](docs/PLAN-TH.md) |
| รู้ว่าแอปเวอร์ชันไหนแม่นแค่ไหน | [docs/VERSIONS-TH.md](docs/VERSIONS-TH.md) |
| ตั้งเครื่องคอมใหม่ให้ทำงานต่อได้ | [docs/SETUP-notebook-TH.md](docs/SETUP-notebook-TH.md) |
| ทำงานร่วมกับทีม (branch, Pull Request) | [CONTRIBUTING-TH.md](CONTRIBUTING-TH.md) |
| ทำโมเดลเมาส์ | [models/README.md](models/README.md) |
| แก้สูตรวัดมือ | [web/measure/measure.js](web/measure/measure.js) |
| แก้หน้าลองจับเมาส์ | [web/fit/](web/README.md) |
| แก้แอป iPhone | [ios/](ios/README.md) |
| ดู backlog และแผน sprint | [planning/out/](planning/out/) |

## ในนี้มีอะไร

```
hand-match/
├── index.html · hand3d.html · webcam.html   หน้าเว็บ (ย้ายไม่ได้ เพราะเป็นที่อยู่ของเว็บ)
├── web/        โค้ดของหน้าเว็บ
│   ├── measure/    สูตรวัดมือ ใช้ร่วมกันทั้งเว็บและแอป
│   ├── hand3d/     มือ 3D
│   ├── fit/        ลองจับเมาส์
│   ├── site/       หน้าตาและปุ่มของหน้าเว็บ
│   └── vendor/     ไลบรารีของคนอื่น ไม่แก้
├── ios/        แอป iPhone
│   ├── HandMatch/      แอปสำหรับทุกคน
│   ├── HandMatchDev/   แอปของทีม มีประวัติและส่วนทดลอง
│   ├── Shared/         ส่วนที่สองแอปใช้ร่วมกัน (สแกน คำนวณ แสดงผล)
│   └── Tests/
├── models/     โมเดล 3D ของเมาส์ 4 รุ่น
├── mat/        แผ่นวัด A4 สำหรับพิมพ์
├── tests/      ตัวตรวจว่าโค้ดยังถูก
├── tools/      สคริปต์สร้างไฟล์ และห้องทดลอง (lab/)
├── docs/       แผนงาน คู่มือ ประวัติ
└── planning/   backlog และแผน sprint
```

แต่ละโฟลเดอร์มี `README.md` บอกทีละไฟล์ว่าทำอะไร

## ใครทำอะไร

| คน | งาน | โฟลเดอร์ |
|---|---|---|
| มอส | แอปวัดมือ มือ 3D หน้าลองจับเมาส์ | `ios/` `web/` `tools/` `tests/` `mat/` |
| ไมร่า | โมเดล WLmouse Beast X V2 และ Beast X Mini V2 | `models/mouse/beast-x-v2/` `models/mouse/beast-x-mini-v2/` |
| บุ้งกี๋ | โมเดล Logitech G Pro X Superlight และ Razer Viper V3 Pro | `models/mouse/g-pro-x-superlight/` `models/mouse/viper-v3-pro/` |

## กติกาสั้น ๆ

- repo นี้เปิดสาธารณะ **ห้ามใส่รูปมือ ไฟล์สแกน หรือขนาดมือของใคร**
- ห้าม push เข้า `main` ตรง ๆ ทุกงานผ่าน Pull Request เพราะหน้าเว็บจริงเปลี่ยนตาม `main` ทันที
- ไฟล์ `engine.html`, `hand3d.html` และ `fit.html` ใน `ios/` สร้างจาก `web/` ด้วย `python tools/make_engine.py` อย่าแก้เอง
- AI ทุกตัวอ่าน [AGENTS.md](AGENTS.md) ก่อน ส่วน Claude Code อ่าน [CLAUDE.md](CLAUDE.md) เอง
