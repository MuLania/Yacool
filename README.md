# Yacool — ส่วนขยาย Chrome ค้นหาข้อมูลยาสามัญประจำบ้าน

คลุมดำชื่อยาบนหน้าเว็บใดก็ได้ → คลิกขวา → **“ค้นหาข้อมูลยาด้วย Yacool”** แล้วจะมีหน้าต่างการ์ดขึ้นมาบนหน้าเว็บเดิม (ไม่เปิดแท็บใหม่)
บอก **สรรพคุณ · วิธีรับประทาน/วิธีใช้ · ข้อควรระวัง** พร้อมปุ่มสำหรับผู้สูงอายุ: ขยาย/ลดตัวอักษร (A+ / A−), โหมดความคมชัดสูง และอ่านออกเสียงภาษาไทย

> [!WARNING]
> ฐานข้อมูลตอนนี้เป็น **ฉบับร่าง 9 รายการ** (จากไฟล์ “ข้อมูลยา”) และ **ยังไม่ผ่านการตรวจทานโดยเภสัชกร** ต้องให้เภสัชกรตรวจก่อนนำไปเผยแพร่หรือให้ผู้ใช้จริงทดลอง

## ติดตั้งเพื่อทดสอบ (Unpacked)

1. เปิด `chrome://extensions` แล้วเปิด **Developer mode** (มุมขวาบน)
2. กด **Load unpacked** แล้วเลือกโฟลเดอร์ `extension/` (ไม่ใช่โฟลเดอร์ราก)
3. เปิดเว็บใดก็ได้ หรือไฟล์ [tests/manual_test_page.html](tests/manual_test_page.html)
   (ถ้าเปิดเป็นไฟล์ ต้องเปิด “Allow access to file URLs” ในหน้า Details ของส่วนขยาย ไม่เช่นนั้นการ์ดจะเปิดเป็นหน้าต่างเล็กแทน)
4. คลุมดำชื่อยา เช่น `พาราเซตามอล` → คลิกขวา → **ค้นหาข้อมูลยาด้วย Yacool** หรือกด **Alt+Shift+Y**

หลังแก้โค้ด ให้กดปุ่ม ↻ (Reload) ของส่วนขยายในหน้า `chrome://extensions` แล้วรีเฟรชหน้าเว็บที่ทดสอบ

## โครงสร้างโปรเจกต์

```
extension/                    ← โฟลเดอร์ที่โหลดเข้า Chrome
  manifest.json               Manifest V3, สิทธิ์: contextMenus, activeTab, scripting, storage
  background.js               Service worker: เมนูคลิกขวา, คีย์ลัด, ค้นหา, ส่งผลไปให้ content.js
  content.js                  วาดการ์ดบนหน้าเว็บ (Shadow DOM), A+/A−, คมชัดสูง, อ่านออกเสียง
  styles.css                  สไตล์ของการ์ด (โหลดเข้า Shadow DOM เท่านั้น)
  viewer.html / viewer.js     หน้าต่างสำรอง เมื่อหน้าเว็บนั้นห้ามแทรกสคริปต์ (เช่น chrome://)
  src/config.js               ค่าตั้งทั้งหมดที่น่าจะเปลี่ยนในอนาคต (หัวข้อการ์ด, เกณฑ์ค้นหา, ขนาดตัวอักษร)
  src/search.js               Search logic (ฟังก์ชันล้วน ทดสอบด้วย Node ได้)
  src/catalog.js              โหลด + ตรวจเวอร์ชัน + แคช index + สร้างข้อมูลที่ส่งให้การ์ด
  src/user_state.js           จัดการค่าตั้ง บุ๊กมาร์ก ประวัติ และธีมผ่าน StorageAdapter เดียว
  src/background_controller.js ตรรกะการค้นหาและส่งข้อความของ background worker (รับ adapter ได้)
  data/drugs_database.json    ฐานข้อมูลยา
  data/drugs_database.schema.json  JSON Schema ของฐานข้อมูล
  _locales/th, _locales/en    ข้อความทุกคำบน UI (แก้คำได้โดยไม่แตะโค้ด)
  icons/                      ไอคอน 16 / 48 / 128 px
design/                       ต้นแบบ UI (prototype.html), ภาพ mockup, DESIGN.md
scripts/                      สคริปต์ตรวจฐานข้อมูล, ตรวจคอนทราสต์, สร้างไอคอน, สร้างข้อมูล prototype
tests/                        Unit test ของการค้นหา + หน้าทดสอบด้วยมือ
```

ภาพรวมการทำงาน:

```mermaid
sequenceDiagram
    participant U as ผู้ใช้
    participant BG as background.js
    participant DB as drugs_database.json
    participant CS as content.js (การ์ด)
    U->>BG: คลุมดำ + คลิกขวา "ค้นหาข้อมูลยาด้วย Yacool"
    BG->>DB: โหลดครั้งแรก แล้วเก็บ index ไว้ในหน่วยความจำ
    BG->>BG: search(ข้อความที่คลุมดำ)
    BG->>CS: executeScript(content.js) + sendMessage(ผลลัพธ์, ข้อความ UI, CSS)
    CS->>U: แสดงการ์ดใกล้ข้อความที่คลุมดำ
    Note over BG,CS: ถ้าหน้านั้นแทรกสคริปต์ไม่ได้ → เปิด viewer.html เป็นหน้าต่างเล็กแทน
```

## คำสั่งสำหรับนักพัฒนา (ต้องมี Node 18+, Python + Pillow สำหรับไอคอน)

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run check` | ตรวจฐานข้อมูล + คอนทราสต์สี + unit test ทั้งหมด |
| `npm run validate` | ตรวจ `drugs_database.json` (ไวยากรณ์, ฟิลด์ที่จำเป็น, id ซ้ำ, หมวดหมู่, ค้นหาด้วยชื่อตัวเองเจอไหม) |
| `npm test` | Unit test ของ search logic |
| `npm run contrast` | ตารางคอนทราสต์สีตาม WCAG |
| `npm run prototype` | สร้าง `design/prototype-data.js` ใหม่จากฐานข้อมูลจริง (รันทุกครั้งที่แก้ข้อมูล/CSS/ข้อความ) |
| `npm run icons` | สร้างไอคอนใหม่ |

ไม่มี dependency ภายนอก ไม่ต้อง `npm install`

## การอัปเดตในอนาคต (ออกแบบเผื่อไว้แล้ว)

| อยากทำ | แก้ที่ไหน |
|---|---|
| เพิ่ม/แก้ยา | `extension/data/drugs_database.json` แล้วรัน `npm run check` |
| เพิ่มคำศัพท์ทางการแพทย์ | เพิ่ม entry `"type": "term"` พร้อมฟิลด์ `definition` (การ์ดแสดงหัวข้อ “ความหมาย” ให้อัตโนมัติ) |
| เพิ่มหัวข้อใหม่บนการ์ด เช่น “ผลข้างเคียง” | เพิ่มฟิลด์ในฐานข้อมูล + 1 บรรทัดใน `SECTIONS` ของ `src/config.js` + ข้อความใน `_locales` |
| เปลี่ยนคำบน UI / เมนูคลิกขวา | `extension/_locales/th/messages.json` |
| ปรับเกณฑ์การค้นหา / ขนาดตัวอักษร / ความเร็วเสียงอ่าน | `extension/src/config.js` |
| เปลี่ยนโครงสร้างฐานข้อมูลแบบไม่เข้ากับของเดิม | เพิ่ม `schema_version` เป็น 2.x.x และเพิ่ม 2 ใน `SUPPORTED_SCHEMA_MAJOR` พร้อมโค้ดแปลงใน `src/catalog.js` |
| ดึงข้อมูลจาก API ภายนอก | แก้ `loadCatalog()` ใน `src/catalog.js` (มี `invalidateCatalog()` ไว้ล้างแคชแล้ว) และเพิ่ม `host_permissions` |
| เชื่อมต่อปลายทางรับคำเสนอเพิ่มยาและสถิติ Opt-in | ตั้งค่า `TELEMETRY.ENDPOINT_URL` ใน `src/config.js` (รองรับ Cloudflare Worker / Supabase / Google Apps Script — ดูโครงสร้าง JSON payload ใน `src/telemetry.js`) หากเว้นว่างไว้ ระบบจะเก็บในเครื่องและกดส่งออก JSON จากหน้าตั้งค่าได้ทันที |

กติกาคำค้นใน `keywords`, `exact_keywords` และ `symptoms`:
- `keywords` — เจอได้ทั้งเมื่อคลุมดำตรงทั้งคำ หรือเมื่อคำนั้นอยู่ในข้อความที่คลุมดำ (เช่น “ควรรับประทาน**มะขามแขก**ก่อนนอน”)
- `exact_keywords` — คำสั้นหรือกำกวม จะเจอเฉพาะเมื่อคลุมดำตรงทั้งคำ (เช่น `พารา` เพื่อไม่ให้ไปจับคำว่า “ยางพารา”)
- `symptoms` — คำอาการที่คัดกรองแล้วสำหรับค้นหาตามอาการ (ใช้เฉพาะเมื่อไม่พบชื่อยา, เรียงยาสามัญประจำบ้านขึ้นก่อน, และห้ามใส่ในยาควบคุมพิเศษ `safety_tag: "controlled"`)
- การเทียบคำไม่สนตัวพิมพ์เล็ก-ใหญ่ ช่องว่าง เครื่องหมายวรรคตอน ตัวเลขไทย และอักขระล่องหน

## เสียงอ่านภาษาไทย

การอ่านออกเสียงใช้ Web Speech API (`speechSynthesis`) ซึ่งใช้เสียงที่ติดตั้งในเครื่อง
บน Windows ต้องมีเสียงภาษาไทย (เช่น *Microsoft Pattara*): **Settings → Time & language → Language & region → เพิ่มภาษาไทย → ติ๊ก Speech/Text-to-speech**
ถ้าไม่มี การ์ดจะแจ้งเตือนให้ทราบ

## สถานะตาม To-do list

- [x] ลำดับที่ 1 — ฐานข้อมูล JSON + schema + ตัวตรวจ (ร่าง 9 รายการ จากไฟล์ข้อมูลยา)
- [x] ลำดับที่ 2 — ต้นแบบ UI (`design/prototype.html`, ภาพใน `design/mockups/`, `design/DESIGN.md`) + ไอคอน 16/48/128
- [x] ลำดับที่ 3 — Manifest V3, service worker, เมนูคลิกขวา, search logic, content script (Git repo ในเครื่องสร้างไว้แล้ว ยังไม่ได้ push ขึ้น GitHub)
- [x] ลำดับที่ 4 — CSS ใน Shadow DOM, A+/A−, โหมดคมชัดสูง, อ่านออกเสียง/หยุด
- [ ] ลำดับที่ 5–6 — ข้ามตามที่ระบุใน To-do list

แหล่งอ้างอิงเนื้อหา: สำนักงานคณะกรรมการอาหารและยา (อย.) และคลังความรู้ด้านยา คณะเภสัชศาสตร์ มหาวิทยาลัยมหิดล
