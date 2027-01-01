# tests: ตัวตรวจว่าโค้ดยังถูก

รันทีละตัวจากชั้นนอกสุดของ repo เช่น `python tests/test_sim.py` ต้องลง `playwright` ก่อน (ดู [docs/SETUP-notebook-TH.md](../docs/SETUP-notebook-TH.md))

## ใช้มือสมมติ รันได้ทุกเครื่อง ไม่ต้องมีเน็ต

| แก้อะไร | รันตัวนี้ |
|---|---|
| สูตรวัดมือ | `test_sim.py` เทียบกับ `main` บนมือที่รู้ขนาดจริง · `test_rounds.py` สแกนเต็ม 3 รอบ |
| เส้นข้อมือ | `test_crease.py` บน A4 · `test_bent_crease.py` เส้นจางหรือโค้ง |
| นิ้ว | `test_fold.py` รอยพับโคนนิ้ว · `test_shape.py` ท่อนนิ้ว · `test_side.py` และ `test_lean.py` ความหนา |
| มือ 3D | `test_hand3d.py` ขนาดและทรง · `test_handscan.py` ทรงจากสแกน |
| หน้าลองจับเมาส์ | `test_grips.py` ท่าจับ หน้าเว็บ และหน้าในแอป |
| ตารางผลและคำเตือน | `test_warnings.py` คำเตือน · `test_real.py` ช่องค่าที่วัดเอง · `test_manual.py` ช่องกรอกขนาดมือ |

## ต้องมีไฟล์สแกนใน `scans/`

| ไฟล์ | ตรวจอะไร |
|---|---|
| `test_engine.py` | หน้าคำนวณของแอปกับสแกนจริง (ตัวอื่นยืมเครื่องมือจากไฟล์นี้ด้วย) |
| `test_paper.py` | วัดบนกระดาษ A4 |
| `test_card.py`, `test_webcam.py` | วัดด้วยบัตรและเว็บแคม |
| `test_outline.py` | กรอบมือในแอป |

`sim_hand.js` คือมือสมมติที่รู้ขนาดจริง · `card_test.html` กับ `card_test.js` คือหน้าเปล่าที่ตัวตรวจใช้

รายละเอียดทุกไฟล์ (ภาษาอังกฤษ สำหรับ AI): [CLAUDE.md](CLAUDE.md)
