# ตั้งค่า Backend รับคำเสนอเพิ่มยาและสถิติ Opt-in (Google Apps Script + Google Sheets)

ฟรี 100% ไม่ต้องใช้บัตรเครดิต ดูคำเสนอเพิ่มยาและสถิติเป็นตารางใน Google Sheet ได้ทันที และใช้งานได้ทั้งจาก **Chrome/Edge Extension** และ **Mobile PWA** โดยไม่ต้องเพิ่ม `host_permissions`

## ขั้นตอนการติดตั้ง (ประมาณ 5 นาที)

1. สร้าง **Google Sheet** ใหม่ (ตั้งชื่อเช่น `Yacool Telemetry`)
2. ไปที่เมนู **Extensions → Apps Script**
3. ลบโค้ดเดิมออกทั้งหมด แล้วคัดลอกโค้ดจากไฟล์ [`Code.gs`](./Code.gs) มาวาง จากนั้นกด **Save**
4. กด **Deploy → New deployment**:
   - **Select type:** Web app
   - **Description:** `Yacool Telemetry v1`
   - **Execute as:** `Me` (บัญชี Google ของคุณ)
   - **Who has access:** `Anyone` (เพื่อให้ผู้ใช้ส่งข้อมูลแบบไม่ระบุตัวตนได้)
5. กด **Deploy** → อนุญาตสิทธิ์การเข้าถึง Google Sheet ของตัวเอง → คัดลอก **Web app URL** (`https://script.google.com/macros/s/.../exec`)
6. นำ URL ไปวางใน `extension/src/config.js` ที่ช่อง `CONFIG.TELEMETRY.ENDPOINT_URL`:
   ```js
   TELEMETRY: Object.freeze({
     ENDPOINT_URL: 'https://script.google.com/macros/s/YOUR_DEPLOY_ID/exec',
     ...
   })
   ```
7. รัน `npm run pwa` และ `npm run pack` เพื่ออัปเดตทั้ง PWA (`docs/`) และไฟล์ `.zip` สำหรับปล่อยเวอร์ชัน

## ชีตที่ระบบสร้างให้อัตโนมัติ

| ชื่อชีต | คอลัมน์ | ความหมาย |
|---|---|---|
| `Suggestions` | `query`, `count`, `last_date`, `source` | ชื่อยาที่ผู้ใช้กดปุ่ม "เสนอเพิ่มยานี้" (รวมยอดอัตโนมัติไม่ซ้ำแถว) |
| `MissedQueries` | `term`, `count`, `last_date` | คำค้นที่ไม่พบในฐานข้อมูล (เฉพาะผู้ใช้ที่กดยินยอม Opt-in และผ่านตัวกรอง PII) |
| `FoundCounts` | `drug_id`, `count`, `last_date` | รหัสยาที่ถูกเปิดดูบ่อย (เฉพาะ Opt-in) |

## การรับประกันความเป็นส่วนตัว

- ไม่เก็บ URL หน้าเว็บ, ไม่เก็บชื่อผู้ใช้, ไม่เก็บ IP และคัดกรองอีเมล/ลิงก์/ตัวเลขยาวซ้ำฝั่งเซิร์ฟเวอร์อีกรอบ
- ใช้ `LockService` กันข้อมูลชนกันเมื่อมีผู้ใช้ส่งเข้ามาพร้อมกัน
- ส่งแบบ `Content-Type: text/plain;charset=utf-8` เพื่อรองรับ CORS จากทั้ง Extension และ GitHub Pages PWA
