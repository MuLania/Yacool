# Yacool v1.0.0 — ข้อมูลสำหรับ Store Listing และคู่มือการเผยแพร่ทั้ง 3 ช่องทาง

## 1. ข้อมูลสำหรับ Microsoft Edge Add-ons / Chrome Web Store

- **ชื่อ (TH):** `Yacool — ค้นหาข้อมูลยาง่าย ๆ`
- **ชื่อ (EN):** `Yacool — Simple Thai Drug Lookup`
- **คำอธิบายสั้น (TH):** คลุมดำชื่อยาบนหน้าเว็บ คลิกขวา แล้วดูสรรพคุณ วิธีใช้ ข้อควรระวัง และฟังเสียงอ่านได้ทันที พร้อมค้นหาตามอาการ ใช้งานออฟไลน์ 100%
- **คำอธิบายสั้น (EN):** Highlight any drug name on the web, right-click for instant uses, dosage, precautions, and read-aloud — plus symptom search, 100% offline.
- **หมวดหมู่:** Accessibility / Productivity
- **ลิงก์ Privacy Policy:** ชี้ไปยังไฟล์ `PRIVACY_POLICY.md` บน GitHub repository ของคุณ

### คำอธิบายสิทธิ์ (Permission Justifications สำหรับส่งตรวจ Store)

| สิทธิ์ (`permissions`) | เหตุผลการใช้งานจริง (Single Purpose) |
|---|---|
| `contextMenus` | สร้างเมนูคลิกขวา “ค้นหาข้อมูลยาด้วย Yacool” เมื่อผู้ใช้คลุมดำข้อความบนหน้าเว็บ |
| `activeTab` | เข้าถึงเฉพาะแท็บที่ผู้ใช้สั่งคลิกขวาหรือกดคีย์ลัด `Alt+Shift+Y` เพื่อแสดงการ์ดข้อมูลยาโดยไม่ขอสิทธิ์เข้าถึงทุกเว็บไซต์ตลอดเวลา |
| `scripting` | ฉีด `content.js` เพื่อวาดการ์ดข้อมูลยาใน closed Shadow DOM เฉพาะตอนผู้ใช้เรียกใช้งาน และอ่านข้อความที่คลุมดำเมื่อกดคีย์ลัด |
| `storage` | บันทึกการตั้งค่าการอ่าน (ภาษา ธีม ขนาดตัวอักษร ความเร็วเสียงอ่าน), รายการยาที่บันทึกไว้, ประวัติการดูล่าสุด และสถิติ Opt-in ไว้ในเครื่อง |

---

## 2. ช่องทางปล่อยทั้ง 3 ช่องทาง (ฟรี 100%)

### ช่องทางที่ 1: Mobile & Web PWA (Android / iOS — GitHub Pages)
1. รัน `npm run pwa` เพื่อซิงค์ไฟล์ล่าสุดไปยังโฟลเดอร์ `docs/`
2. Push โค้ดขึ้น GitHub แล้วไปที่ **Settings → Pages → Source: Deploy from a branch → `main` / `/docs`**
3. ผู้ใช้มือถือเปิดลิงก์ GitHub Pages ได้ทันที:
   - **Android:** กด “ติดตั้ง” / “เพิ่มลงหน้าจอหลัก” → ใช้แบบออฟไลน์ได้ และคลุมดำชื่อยาในแอปอื่นแล้วกด **แชร์ → Yacool** ได้เลย
   - **iOS (iPhone/iPad):** กดปุ่มแชร์ใน Safari → “เพิ่มไปยังหน้าจอโฮม” หรือสร้าง Apple Shortcut ที่เปิดลิงก์ `?q=ข้อความที่เลือก`

### ช่องทางที่ 2: Microsoft Edge Add-ons (ฟรี ไม่มีค่าสมัคร)
1. รัน `npm run pack` เพื่อสร้างไฟล์ `dist/yacool-v1.0.0-chrome-edge.zip`
2. สมัคร Microsoft Partner Center (Edge Add-ons ฟรี) และอัปโหลดไฟล์ `.zip`
3. คัดลอกคำอธิบาย + คำอธิบายสิทธิ์จากหัวข้อที่ 1 และลิงก์ `PRIVACY_POLICY.md`

### ช่องทางที่ 3: GitHub Releases (`.zip` สำหรับผู้ใช้ Chrome)
1. รัน `npm run check && npm run ui-test && npm run pack`
2. สร้าง Release `v1.0.0` บน GitHub แนบไฟล์ `dist/yacool-v1.0.0-chrome-edge.zip` พร้อม SHA-256 และคัดลอกเนื้อหาจาก `CHANGELOG.md`
3. คู่มือติดตั้งสำหรับผู้ใช้ Chrome:
   1. ดาวน์โหลดไฟล์ `yacool-v1.0.0-chrome-edge.zip` แล้วแตกไฟล์เป็นโฟลเดอร์
   2. เปิด Chrome พิมพ์ `chrome://extensions`
   3. เปิดสวิตช์ **โหมดนักพัฒนาซอฟต์แวร์ (Developer mode)** มุมขวาบน
   4. กด **โหลดส่วนขยายที่แตกไฟล์แล้ว (Load unpacked)** แล้วเลือกโฟลเดอร์ที่แตกไว้
