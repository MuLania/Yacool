# Changelog

## [1.0.0] — 2026-12-13

### รุ่นเต็มแรกสำหรับบุคคลทั่วไป (Desktop Extension + Mobile/Web PWA)

#### ฟีเจอร์ใหม่
- **Mobile & Web PWA (Android + iOS):** รองรับการเปิดใช้งานผ่าน GitHub Pages (`docs/`) แบบเต็มจอมือถือ (`100dvh` + safe-area), **ใช้งานออฟไลน์ 100%** ด้วย Service Worker, ปุ่ม **วางคำค้น (Paste)**, รับคำค้นจาก `?q=` / **Android Web Share Target**, แบนเนอร์ติดตั้งลงหน้าจอหลัก และคู่มือ iOS Shortcut
- **ค้นหาด้วยเสียงพูดภาษาไทย (Voice Search):** เพิ่มปุ่มไมโครโฟน 🎤 ในช่องค้นหา (รองรับภาษาไทย/อังกฤษ ซ่อนอัตโนมัติบนเบราว์เซอร์ที่ไม่รองรับ)
- **หน้าต้อนรับเมื่อติดตั้งครั้งแรก (`welcome.html`):** แนะนำวิธีใช้งาน 3 ขั้นตอนพร้อมพื้นที่ทดลองคลุมดำชื่อยาและเปิดการ์ดตัวอย่างได้ทันที
- **แชร์ข้อมูลยา & แสดงแหล่งอ้างอิงโปร่งใส:** เพิ่มปุ่มแชร์ (`navigator.share` พร้อม fallback คัดลอก), แสดงแหล่งอ้างอิง (Mahidol DIC, กองยา อย., RDU กระทรวงสาธารณสุข) และวันที่อัปเดตฐานข้อมูลทั้งในการ์ดและ Popup
- **Google Apps Script Backend (`backend/google-apps-script/Code.gs`):** สคริปต์พร้อมใช้งานสำหรับรับคำเสนอเพิ่มยาและสถิติ Opt-in ลง Google Sheets แบบ CORS-safe (`text/plain`) โดยไม่ต้องขอ `host_permissions` เพิ่ม
- **อัปเดตฐานข้อมูลยา (575 รายการ):** เติมคำค้นอาการ (`symptoms`) ให้ยาสามัญประจำบ้านทั้ง 11 รายการที่ยังขาดอยู่จนครบถ้วน
- **Release Packaging & Store Docs:** เพิ่ม `scripts/pack_release.mjs` (`npm run pack`), `PRIVACY_POLICY.md`, และ `STORE_LISTING.md`

## [0.6.1] — 2026-12-13
- ตั้งค่าภาษาไทย (`th`) เป็นภาษา UI เริ่มต้นเสมอแม้ Chrome เป็นภาษาอังกฤษ พร้อมปุ่มสลับภาษา **ไทย / English** ในหน้าตั้งค่า (`extension/src/i18n.js`)
- ปรับโครงสร้างโค้ดเป็นโมดูลลึก (`user_state.js`, `catalog.js`, `background_controller.js`, `popup_controller.js`, `read_aloud.js`) และรวมการเขียน state ทั้งระบบเข้า Service Worker จุดเดียว
- แก้ race condition ของ `storage.onChanged` ใน `content.js` และอัปเกรด `scripts/check_contrast.mjs` ให้ตรวจครบทั้ง Classic และ Liquid Glass พร้อม alpha compositing (203 คู่สี)
