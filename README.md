# Yacool v1.0.0 — ค้นหาข้อมูลยาและอาการเบื้องต้น (Chrome / Edge Extension & Mobile PWA)

คลุมดำชื่อยาบนหน้าเว็บใดก็ได้ → คลิกขวา → **“ค้นหาข้อมูลยาด้วย Yacool”** (หรือกด `Alt+Shift+Y`) เพื่อเปิดการ์ดข้อมูลยาบนหน้าเว็บเดิมทันที — หรือเปิดใช้งานผ่าน **Mobile/Web PWA** บนมือถือ Android & iOS แบบ **ออฟไลน์ 100%**

แสดง **สรรพคุณ · วิธีรับประทาน/วิธีใช้ · ข้อควรระวัง · เมื่อลืมยา · แหล่งอ้างอิง** พร้อมฟีเจอร์เพื่อการเข้าถึงสำหรับบุคคลทั่วไปและผู้สูงอายุ: ขยาย/ลดตัวอักษร (A+ / A−), 5 ธีมสี (รวมโหมดคมชัดสูง WCAG AAA), 4 ฟอนต์ภาษาไทย, อ่านออกเสียงสองภาษา (ไทย/อังกฤษ), ค้นหาด้วยเสียงพูด (Voice Search), และสลับภาษา UI ไทย (ค่าเริ่มต้น) / English

> [!NOTE]
> ฐานข้อมูลปัจจุบันมี **575 รายการ** (ยา 485 รายการ + คำศัพท์ทางการแพทย์ 90 รายการ) สังเคราะห์จาก Mahidol DIC, กองยา อย. และแนวทาง RDU กระทรวงสาธารณสุข — เป็นข้อมูลอ้างอิงเบื้องต้นเพื่อการศึกษา ไม่ใช่การวินิจฉัยหรือสั่งจ่ายยา โปรดอ่านฉลากหรือปรึกษาแพทย์และเภสัชกรก่อนใช้ยา

## ช่องทางการใช้งานและติดตั้ง (ฟรี 3 ช่องทาง)

1. **Mobile / Web PWA (Android & iOS — GitHub Pages):** เปิดโฟลเดอร์ `docs/` ผ่าน GitHub Pages → กด “เพิ่มลงหน้าจอหลัก” เพื่อใช้งานออฟไลน์, รองรับปุ่มวางคำค้น, ค้นหาด้วยเสียง, และ **Android Share Target** (`?q=ชื่อยา`)
2. **Microsoft Edge Add-ons (ติดตั้งคลิกเดียวฟรี):** แพ็กไฟล์ด้วย `npm run pack` → อัปโหลด `dist/yacool-v1.0.0-chrome-edge.zip` (ดูคู่มือใน [STORE_LISTING.md](STORE_LISTING.md) และ [PRIVACY_POLICY.md](PRIVACY_POLICY.md))
3. **Chrome (Load Unpacked / GitHub Releases `.zip`):**
   1. เปิด `chrome://extensions` แล้วเปิด **Developer mode** (มุมขวาบน)
   2. กด **Load unpacked** แล้วเลือกโฟลเดอร์ `extension/` (หรือโฟลเดอร์ที่แตกจากไฟล์ `.zip`)
   3. หลังติดตั้งครั้งแรก หน้า [welcome.html](extension/welcome.html) จะเปิดขึ้นเพื่อแนะนำวิธีใช้และให้ลองคลุมดำคำว่า `พาราเซตามอล` ได้ทันที

## โครงสร้างโปรเจกต์ (Zero-Build 100%)

```
extension/                         ← ซอร์สหลักของ Chrome/Edge Extension (Manifest V3)
  manifest.json                    Manifest V3, สิทธิ์: contextMenus, activeTab, scripting, storage
  background.js                    Service worker: เชื่อม Chrome events เข้า BackgroundController
  content.js                       การ์ดบนหน้าเว็บ (closed Shadow DOM), A+/A−, 5 ธีม, อ่านออกเสียง
  popup.html / popup.js / popup.css หน้าต่าง Popup หลัก (Bookmarks, Search, Voice, Settings)
  welcome.html / welcome.js        หน้าต้อนรับเมื่อติดตั้งครั้งแรกพร้อมพื้นที่ทดลองใช้งานจริง
  viewer.html / viewer.js          หน้าต่างสำรองเมื่อหน้าเว็บห้ามแทรกสคริปต์ (เช่น chrome://)
  src/config.js                    ค่าตั้งส่วนกลาง (เวอร์ชัน, เกณฑ์ค้นหา, ธีม, ฟอนต์, messages)
  src/catalog.js                   DrugCatalog: normalize, single cache, byId, sources, payloads
  src/search.js                    Search & symptom-ranking engine (pure functions)
  src/user_state.js                UserState + StorageAdapter (browser / memory / remote SW)
  src/background_controller.js     BackgroundController (single-writer state & lookup orchestration)
  src/popup_controller.js          PopupController (DOM-free popup state & telemetry summary)
  src/read_aloud.js                ReadAloud (Web Speech API + clipboard fallback)
  src/voice_search.js              VoiceSearch (Web SpeechRecognition wrapper)
  src/i18n.js                      ตัวโหลดภาษา UI (เริ่มต้นภาษาไทยเสมอ + สลับไทย/อังกฤษ)
  src/telemetry.js                 สถิติ Opt-in กรอง PII + คำเสนอเพิ่มยา (CORS-safe POST)
  data/drugs_database.json         ฐานข้อมูลยาและคำศัพท์ 575 รายการ (schema 1.1.0)
  _locales/th, _locales/en         ข้อความ UI สองภาษา
docs/                              ← Mobile/Web PWA (สร้างอัตโนมัติจาก extension/ ด้วย npm run pwa)
backend/google-apps-script/        ← โค้ด Code.gs + คู่มือรับคำเสนอเพิ่มยาและสถิติลง Google Sheets
scripts/                           ← สคริปต์ตรวจฐานข้อมูล, ตรวจคอนทราสต์, build PWA, แพ็ก .zip
tests/                             ← Node unit tests + Headless Chrome UI & Popup E2E self-tests
```

## คำสั่งสำหรับนักพัฒนา (ต้องมี Node 18+, ไม่มี npm dependencies)

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run check` | รันชุดตรวจครบทั้งหมด (`validate` + `contrast` + `prototype --check` + `pwa --check` + `test`) |
| `npm run ui-test` | รัน UI self-test (`content.js`) และ Popup/PWA E2E self-test ใน Headless Chrome |
| `npm run pwa` | ซิงค์ไฟล์จาก `extension/` ไปสร้าง Mobile/Web PWA ใน `docs/` |
| `npm run pack` | แพ็ก `extension/` เป็น `dist/yacool-v1.0.0-chrome-edge.zip` พร้อม SHA-256 |
| `npm run validate` | ตรวจความถูกต้องของ `drugs_database.json` ทั้ง 575 รายการ |
| `npm run contrast` | ตรวจอัตราส่วนคอนทราสต์จาก CSS จริง (Classic + Liquid Glass + alpha compositing) |
| `npm run prototype` | สร้าง `design/prototype-data.js` ใหม่จากฐานข้อมูลและ CSS ล่าสุด |
| `npm test` | รัน Node unit tests ทั้งหมด |

## Backend รับคำเสนอเพิ่มยาและสถิติ Opt-in

ระบบทำงานแบบออฟไลน์ 100% เป็นค่าเริ่มต้น (ดู/ส่งออก JSON จากหน้าตั้งค่าได้ทันที) หากต้องการเชื่อมรับข้อมูลจริงลง Google Sheets ฟรี ดูขั้นตอน 5 นาทีได้ที่ [backend/google-apps-script/README.md](backend/google-apps-script/README.md)

## เสียงอ่านภาษาไทย

การอ่านออกเสียงใช้ Web Speech API (`speechSynthesis`) ของระบบปฏิบัติการ บน Windows สามารถติดตั้งเสียงภาษาไทย (*Microsoft Pattara*) ได้ที่ **Settings → Time & language → Language & region → เพิ่มภาษาไทย → ติ๊ก Speech/Text-to-speech**

แหล่งอ้างอิงเนื้อหา: คลังข้อมูลยา คณะเภสัชศาสตร์ มหาวิทยาลัยมหิดล (Mahidol DIC), กองยา สำนักงานคณะกรรมการอาหารและยา (อย.) และแนวทางการใช้ยาอย่างสมเหตุผล (RDU) กระทรวงสาธารณสุข
