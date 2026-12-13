# นโยบายความเป็นส่วนตัวของ Yacool (Privacy Policy)

*อัปเดตล่าสุด: 2026-12-13 · เวอร์ชัน 1.0.0*

## ภาษาไทย (Thai)

Yacool ออกแบบโดยยึดหลัก **ความเป็นส่วนตัวมาก่อน (Privacy-First)** และทำงานแบบ **ออฟไลน์ 100%** เป็นค่าเริ่มต้น:

1. **ข้อมูลที่เก็บไว้ในเครื่องของคุณเท่านั้น (`chrome.storage` / `localStorage`):**
   - การตั้งค่าการแสดงผล (ภาษา, ธีมสี, สไตล์ UI, ฟอนต์, ขนาดตัวอักษร, ความเร็วเสียงอ่าน, ขนาดการ์ด)
   - รายการยาที่บันทึกไว้ (Bookmarks) และประวัติการดูล่าสุด (สูงสุด 15 รายการ ล้างได้ทุกเมื่อ)
2. **สิ่งที่ Yacool ไม่เคยเก็บและไม่เคยส่งออก:**
   - ไม่เก็บ URL ของหน้าเว็บที่คุณเข้าชม
   - ไม่เก็บชื่อบัญชี อีเมล IP address หรือตัวตนของผู้ใช้
   - ไม่อ่านเนื้อหาทั้งหน้าเว็บ (ทำงานเฉพาะกับข้อความที่คุณคลุมดำและกดเรียกใช้ด้วยตนเองเท่านั้น)
3. **สถิติช่วยพัฒนาฐานข้อมูล (Opt-in 100%) และคำเสนอเพิ่มยา:**
   - ระบบเก็บสถิติคำค้นที่ไม่พบและจำนวนครั้งที่เปิดดูรหัสยาจะ **ปิดเป็นค่าเริ่มต้น** และทำงานเฉพาะเมื่อคุณกดยินยอม (Opt-in) ในหน้าตั้งค่าเท่านั้น
   - ทุกคำค้นผ่านตัวกรองข้อมูลส่วนบุคคล (ตัดอีเมล, ลิงก์, เบอร์โทร/เลขบัตรทั้งเลขอารบิกและเลขไทย, และข้อความยาว) ก่อนบันทึก
   - คุณสามารถกด **ดูข้อมูล JSON**, **ส่งออก JSON**, หรือ **ล้างข้อมูลทั้งหมด** ได้ทุกเมื่อในแท็บตั้งค่า
   - เมื่อตั้งค่า `ENDPOINT_URL` ระบบจะส่งเฉพาะยอดรวมแบบไม่ระบุตัวตน (ไม่มี URL และไม่มีตัวตนผู้ใช้) ไปยังปลายทางที่ผู้ดูแลระบบกำหนด
4. **ข้อจำกัดความรับผิดทางการแพทย์:**
   - ข้อมูลยาและอาการใน Yacool เป็นข้อมูลอ้างอิงเบื้องต้นจากแหล่งข้อมูลสาธารณะ (Mahidol DIC, กองยา อย., แนวทาง RDU กระทรวงสาธารณสุข) ไม่ใช่การวินิจฉัยหรือสั่งจ่ายยา โปรดอ่านฉลากหรือปรึกษาแพทย์และเภสัชกรก่อนใช้ยา

---

## English

Yacool is designed with a **Privacy-First**, **100% offline-by-default** architecture:

1. **Local-only user settings (`chrome.storage` / `localStorage`):**
   - Display and accessibility preferences (language, color theme, UI style, font, text size, read-aloud speed, card size), saved bookmarks, and recent history (up to 15 items, clearable anytime).
2. **What Yacool NEVER collects:**
   - Never collects browsing history, page URLs, page titles, IP addresses, or user identities.
   - Never runs automatically in the background on web pages; only reads the specific text you highlight and explicitly look up.
3. **Optional Opt-in Telemetry & Drug Suggestions:**
   - Anonymous counts of missed queries and matched drug IDs are **OFF by default** and only recorded if you explicitly opt in.
   - All queries pass a strict client-side PII filter (blocking emails, URLs, 7+ digit phone/ID runs in ASCII or Thai numerals, and long prose).
   - You can inspect, export as JSON, or delete all local statistics anytime in Settings.
4. **Medical Disclaimer:**
   - Drug information is for general educational reference only, not medical diagnosis or prescription. Always read the medication label and consult a licensed doctor or pharmacist.
