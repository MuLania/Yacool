# Yacool v1.0.0 — คู่มือฉบับสมบูรณ์ (Desktop Extension & Mobile PWA)

คลุมดำชื่อยาบนหน้าเว็บใดก็ได้ → คลิกขวา → **“ค้นหาข้อมูลยาด้วย Yacool”** (หรือกด `Alt+Shift+Y`) เพื่อเปิดการ์ดข้อมูลยาบนหน้าเว็บเดิมทันที — หรือเปิดใช้งานผ่าน **Mobile/Web PWA** บนมือถือ Android & iOS แบบ **ออฟไลน์ 100%**

แสดง **สรรพคุณ · วิธีรับประทาน/วิธีใช้ · ข้อควรระวัง · เมื่อลืมยา · แหล่งอ้างอิง** พร้อมฟีเจอร์เพื่อการเข้าถึงสำหรับบุคคลทั่วไปและผู้สูงอายุ: ขยาย/ลดตัวอักษร (A+ / A−), 5 ธีมสี (รวมโหมดคมชัดสูง WCAG AAA), 4 ฟอนต์ภาษาไทย, อ่านออกเสียงสองภาษา (ไทย/อังกฤษ), ค้นหาด้วยเสียงพูด (Voice Search), และสลับภาษา UI ไทย (ค่าเริ่มต้น) / English

> [!NOTE]
> ฐานข้อมูลปัจจุบันมี **575 รายการ** (ยา 485 รายการ + คำศัพท์ทางการแพทย์ 90 รายการ) สังเคราะห์จาก Mahidol DIC, กองยา อย. และแนวทาง RDU กระทรวงสาธารณสุข — เป็นข้อมูลอ้างอิงเบื้องต้นเพื่อการศึกษา ไม่ใช่การวินิจฉัยหรือสั่งจ่ายยา โปรดอ่านฉลากหรือปรึกษาแพทย์และเภสัชกรก่อนใช้ยา

เอกสารที่แยกตามมาตรฐานสากล: [นโยบายความเป็นส่วนตัว (PRIVACY_POLICY.md)](PRIVACY_POLICY.md) · [บันทึกการเปลี่ยนแปลง (CHANGELOG.md)](CHANGELOG.md)

## สารบัญคู่มือ
1. [[#1. คู่มือติดตั้งและใช้งาน (ผู้ใช้ทั่วไป)|คู่มือติดตั้งและใช้งาน (ผู้ใช้ทั่วไป — Desktop & Mobile]]
2. [[#2. คู่มือเผยแพร่ทั้ง 3 ช่องทาง & ข้อมูลสำหรับ Store Listing|คู่มือเผยแพร่ทั้ง 3 ช่องทาง & ข้อมูลสำหรับ Store Listing]]
3. [[#3. คู่มือตั้งค่า Backend (Google Apps Script + Google Sheets)|คู่มือตั้งค่า Backend (Google Apps Script + Google Sheets)]]
4. [[#4. คู่มือนักพัฒนา โครงสร้างโปรเจกต์ และคำศัพท์โดเมน|คู่มือนักพัฒนา โครงสร้างโปรเจกต์ และคำศัพท์โดเมน]]

---

## 1. คู่มือติดตั้งและใช้งาน (ผู้ใช้ทั่วไป)

### บนมือถือ (Android & iOS — Mobile PWA ออฟไลน์ 100%)
1. เปิดลิงก์ **GitHub Pages** ของโปรเจกต์บนเบราว์เซอร์มือถือ
2. กด **“ติดตั้ง”** หรือ **“เพิ่มลงหน้าจอหลัก”** (Add to Home Screen) เพื่อใช้งานแบบออฟไลน์
3. **วิธีค้นหาที่สะดวกรวดเร็วบนมือถือ:**
   - **Android:** คลุมดำชื่อยาในแอปใดก็ได้ → กด **แชร์ (Share)** → เลือก **Yacool** (ส่งเข้า `?text=` ให้อัตโนมัติ)
   - **iPhone / iPad:** กดปุ่มแชร์ใน Safari → *เพิ่มไปยังหน้าจอโฮม* หรือสร้าง Apple Shortcut ที่เปิดลิงก์หน้านี้ต่อท้ายด้วย `?q=คำที่เลือก`
   - หรือคัดลอกชื่อยาแล้วกดปุ่ม **📋 วางคำค้น** / ปุ่มไมโครโฟน **🎤** ในแท็บค้นหายา

### บนคอมพิวเตอร์ (Chrome / Microsoft Edge)
- **Microsoft Edge:** ติดตั้งคลิกเดียวจาก Microsoft Edge Add-ons (หรือโหลดไฟล์ `.zip`)
- **Google Chrome (Load Unpacked / ไฟล์ `.zip` จาก GitHub Releases):**
  1. ดาวน์โหลดไฟล์ `yacool-v1.0.0-chrome-edge.zip` แล้วแตกไฟล์เป็นโฟลเดอร์ (หรือใช้โฟลเดอร์ `extension/` ในโปรเจกต์)
  2. เปิด Chrome พิมพ์ `chrome://extensions` แล้วเปิด **โหมดนักพัฒนาซอฟต์แวร์ (Developer mode)** มุมขวาบน
  3. กด **โหลดส่วนขยายที่แตกไฟล์แล้ว (Load unpacked)** แล้วเลือกโฟลเดอร์ดังกล่าว
  4. หลังติดตั้งครั้งแรก หน้า [welcome.html](extension/welcome.html) จะเปิดขึ้นเพื่อแนะนำวิธีใช้และให้ลองคลุมดำคำว่า `พาราเซตามอล` ได้ทันที

### เสียงอ่านภาษาไทย (Text-to-Speech)
การอ่านออกเสียงใช้ Web Speech API (`speechSynthesis`) ของระบบปฏิบัติการ บน Windows สามารถติดตั้งเสียงภาษาไทย (*Microsoft Pattara*) ได้ที่ **Settings → Time & language → Language & region → เพิ่มภาษาไทย → ติ๊ก Speech/Text-to-speech**

---

## 2. คู่มือเผยแพร่ทั้ง 3 ช่องทาง & ข้อมูลสำหรับ Store Listing

### ช่องทางที่ 1: Mobile & Web PWA (GitHub Pages — ฟรี)
1. รัน `npm run pwa` เพื่อซิงค์ไฟล์ล่าสุดไปยังโฟลเดอร์ `docs/`
2. Push โค้ดขึ้น GitHub แล้วไปที่ **Settings → Pages → Source: Deploy from a branch → `main` / `/docs`**

### ช่องทางที่ 2: Microsoft Edge Add-ons (ฟรี ไม่มีค่าสมัคร)
1. รัน `npm run pack` เพื่อสร้างไฟล์ `dist/yacool-v1.0.0-chrome-edge.zip`
2. สมัคร Microsoft Partner Center (Edge Add-ons ฟรี) และอัปโหลดไฟล์ `.zip`
3. ใช้ข้อมูล Store Listing และคำอธิบายสิทธิ์ด้านล่าง พร้อมลิงก์ไปยัง [PRIVACY_POLICY.md](PRIVACY_POLICY.md)

### ช่องทางที่ 3: GitHub Releases (`.zip` สำหรับผู้ใช้ Chrome — ฟรี)
1. รัน `npm run check && npm run ui-test && npm run pack`
2. สร้าง Release `v1.0.0` บน GitHub แนบไฟล์ `dist/yacool-v1.0.0-chrome-edge.zip` พร้อม SHA-256 และคัดลอกเนื้อหาจาก [CHANGELOG.md](CHANGELOG.md)

### ข้อมูล Store Listing & คำอธิบายสิทธิ์ (Permission Justifications)
- **ชื่อ (TH):** `Yacool — ค้นหาข้อมูลยาง่าย ๆ`
- **ชื่อ (EN):** `Yacool — Simple Thai Drug Lookup`
- **คำอธิบายสั้น (TH):** คลุมดำชื่อยาบนหน้าเว็บ คลิกขวา แล้วดูสรรพคุณ วิธีใช้ ข้อควรระวัง และฟังเสียงอ่านได้ทันที พร้อมค้นหาตามอาการ ใช้งานออฟไลน์ 100%
- **คำอธิบายสั้น (EN):** Highlight any drug name on the web, right-click for instant uses, dosage, precautions, and read-aloud — plus symptom search, 100% offline.
- **หมวดหมู่:** Accessibility / Productivity

| สิทธิ์ (`permissions`) | เหตุผลการใช้งานจริง (Single Purpose) |
|---|---|
| `contextMenus` | สร้างเมนูคลิกขวา “ค้นหาข้อมูลยาด้วย Yacool” เมื่อผู้ใช้คลุมดำข้อความบนหน้าเว็บ |
| `activeTab` | เข้าถึงเฉพาะแท็บที่ผู้ใช้สั่งคลิกขวาหรือกดคีย์ลัด `Alt+Shift+Y` เพื่อแสดงการ์ดข้อมูลยาโดยไม่ขอสิทธิ์เข้าถึงทุกเว็บไซต์ตลอดเวลา |
| `scripting` | ฉีด `content.js` เพื่อวาดการ์ดข้อมูลยาใน closed Shadow DOM เฉพาะตอนผู้ใช้เรียกใช้งาน และอ่านข้อความที่คลุมดำเมื่อกดคีย์ลัด |
| `storage` | บันทึกการตั้งค่าการอ่าน (ภาษา ธีม ขนาดตัวอักษร ความเร็วเสียงอ่าน), รายการยาที่บันทึกไว้, ประวัติการดูล่าสุด และสถิติ Opt-in ไว้ในเครื่อง |

---

## 3. คู่มือตั้งค่า Backend (Google Apps Script + Google Sheets)

ระบบทำงานแบบออฟไลน์ 100% เป็นค่าเริ่มต้น (ดู/ส่งออก JSON จากหน้าตั้งค่าได้ทันที) หากต้องการเปิดรับคำเสนอเพิ่มยาและสถิติ Opt-in ลง Google Sheets ฟรี ใช้เวลาติดตั้งประมาณ 5 นาที โดยไม่ต้องเพิ่ม `host_permissions` ในส่วนขยาย:

1. สร้าง **Google Sheet** ใหม่ (ตั้งชื่อเช่น `Yacool Telemetry`)
2. ไปที่เมนู **Extensions → Apps Script**
3. ลบโค้ดเดิมออกทั้งหมด แล้วคัดลอกโค้ดจากไฟล์ [`backend/google-apps-script/Code.gs`](backend/google-apps-script/Code.gs) มาวาง จากนั้นกด **Save**
4. กด **Deploy → New deployment**:
   - **Select type:** Web app
   - **Description:** `Yacool Telemetry v1`
   - **Execute as:** `Me` (บัญชี Google ของคุณ)
   - **Who has access:** `Anyone` (เพื่อให้ผู้ใช้ส่งข้อมูลแบบไม่ระบุตัวตนได้)
5. กด **Deploy** → อนุญาตสิทธิ์การเข้าถึง Google Sheet ของตัวเอง → คัดลอก **Web app URL** (`https://script.google.com/macros/s/.../exec`)
6. นำ URL ไปวางใน [extension/src/config.js](extension/src/config.js) ที่ช่อง `CONFIG.TELEMETRY.ENDPOINT_URL`:
   ```js
   TELEMETRY: Object.freeze({
     ENDPOINT_URL: 'https://script.google.com/macros/s/YOUR_DEPLOY_ID/exec',
     ...
   })
   ```
7. รัน `npm run pwa` และ `npm run pack` เพื่ออัปเดตทั้ง PWA (`docs/`) และไฟล์ `.zip`

### ชีตที่ระบบสร้างให้อัตโนมัติ & การรับประกันความเป็นส่วนตัว
| ชื่อชีต | คอลัมน์ | ความหมาย |
|---|---|---|
| `Suggestions` | `query`, `count`, `last_date`, `source` | ชื่อยาที่ผู้ใช้กดปุ่ม “เสนอเพิ่มยานี้” (รวมยอดอัตโนมัติไม่ซ้ำแถว) |
| `MissedQueries` | `term`, `count`, `last_date` | คำค้นที่ไม่พบในฐานข้อมูล (เฉพาะผู้ใช้ที่กดยินยอม Opt-in และผ่านตัวกรอง PII) |
| `FoundCounts` | `drug_id`, `count`, `last_date` | รหัสยาที่ถูกเปิดดูบ่อย (เฉพาะ Opt-in) |

- ไม่เก็บ URL หน้าเว็บ, ไม่เก็บชื่อผู้ใช้, ไม่เก็บ IP และคัดกรองอีเมล/ลิงก์/ตัวเลขยาวซ้ำฝั่งเซิร์ฟเวอร์อีกรอบ
- ใช้ `LockService` กันข้อมูลชนกัน และส่งแบบ `Content-Type: text/plain;charset=utf-8` เพื่อรองรับ CORS จากทั้ง Extension และ GitHub Pages PWA

---

## 4. คู่มือนักพัฒนา โครงสร้างโปรเจกต์ และคำศัพท์โดเมน

### โครงสร้างโปรเจกต์ (Zero-Build 100%, ไม่มี npm dependencies)
```
extension/                         ← ซอร์สหลักของ Chrome/Edge Extension (Manifest V3)
  manifest.json                    Manifest V3, สิทธิ์: contextMenus, activeTab, scripting, storage
  background.js                    Service worker: เชื่อม Chrome events เข้า BackgroundController
  content.js                       การ์ดบนหน้าเว็บ (closed Shadow DOM), A+/A−, 5 ธีม, อ่านออกเสียง
  popup.html / popup.js / popup.css หน้าต่าง Popup หลัก (Bookmarks, Search, Voice, Settings)
  welcome.html / welcome.js        หน้าต้อนรับเมื่อติดตั้งครั้งแรกพร้อมพื้นที่ทดลองใช้งานจริง
  viewer.html / viewer.js          หน้าต่างสำรองเมื่อหน้าเว็บห้ามแทรกสคริปต์ (เช่น chrome://)
  src/                             โมดูลแกนหลัก (catalog, search, user_state, background_controller, popup_controller, read_aloud, voice_search, i18n, telemetry, config)
  data/drugs_database.json         ฐานข้อมูลยาและคำศัพท์ 575 รายการ (schema 1.1.0)
  _locales/th, _locales/en         ข้อความ UI สองภาษา
docs/                              ← Mobile/Web PWA (สร้างอัตโนมัติจาก extension/ ด้วย npm run pwa)
backend/google-apps-script/        ← โค้ด Code.gs สำหรับรับข้อมูลลง Google Sheets
scripts/                           ← สคริปต์ตรวจฐานข้อมูล, ตรวจคอนทราสต์, build PWA, แพ็ก .zip
tests/                             ← Node unit tests + Headless Chrome UI & Popup E2E self-tests
```

### คำสั่งสำหรับนักพัฒนา (ต้องมี Node 18+)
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

### คำศัพท์โดเมน (Domain Glossary)
- **DrugEntry:** รายการ 1 รายการใน `drugs_database.json` (`type: "drug" | "term"`) พร้อม `id`, `thai_name`, `generic_name`, `route`, `safety_tag`, คำค้น/อาการ และเนื้อหาแต่ละหัวข้อ
- **DrugCatalog:** โมดูล `extension/src/catalog.js` ที่ดูแลการ normalize, single-cache loading, `byId`, `sources`, การค้นหาตามค่า `CONFIG.SEARCH` และประกอบ payload
- **BackgroundController:** โมดูล `extension/src/background_controller.js` ที่ดูแลการค้นหา, fallback จาก tab ไป `viewer.html` และการ route คำสั่งเขียน state/telemetry เข้าจุดเดียว
- **Card:** การ์ดข้อมูลยาใน closed Shadow DOM (หรือหน้าต่าง `viewer.html`) ที่วาดโดย `extension/content.js`
- **Popup & PopupController:** หน้าต่าง `popup.html` / `popup.js` และตัวจัดการ state ที่ไม่ผูกกับ DOM (`extension/src/popup_controller.js`)
- **UserState & StorageAdapter:** โมดูล `extension/src/user_state.js` ที่จัดการ `prefs`, `bookmarks`, `history` และ `uiTheme` ผ่าน seam เดียว (`createBrowserStorage`, `createMemoryStorage`, `createRemoteUserState`)
- **ReadAloud & VoiceSearch:** โมดูลอ่านออกเสียง (`extension/src/read_aloud.js`) และค้นหาด้วยเสียงพูด (`extension/src/voice_search.js`)
- **Telemetry:** ระบบสถิติ Opt-in กรอง PII และคำเสนอเพิ่มยา (`extension/src/telemetry.js`)

แหล่งอ้างอิงเนื้อหา: คลังข้อมูลยา คณะเภสัชศาสตร์ มหาวิทยาลัยมหิดล (Mahidol DIC), กองยา สำนักงานคณะกรรมการอาหารและยา (อย.) และแนวทางการใช้ยาอย่างสมเหตุผล (RDU) กระทรวงสาธารณสุข
