# แผนพัฒนาและแก้ไขส่วนขยาย Yacool (หลังรวม Branch)

> เอกสารนี้สรุปจากการตรวจสอบโค้ดจริงและการรันทดสอบหลังรวม `custom_drug_database_import`, `liquid_glass_extension_redesign` และ `search_history_drug_suggestion` เข้ากับ `main` (v`0.4.0`) ออกแบบให้อ่านง่าย แยกเป็น Phase ชัดเจน พร้อม **จุดติ (Critique)** และ **Prompt สำเร็จรูป** สำหรับนำไปสั่งงานต่อได้ทันที

---

## สถานะปัจจุบัน (Baseline ณ commit `e0c3e74`)

- **ผ่านแล้ว:** `npm run check` (`validate_db.mjs`: 575 entries, `check_contrast.mjs`: AA/AAA, `build_prototype_data.mjs --check`, `node --test`: 32/32 tests) และ `npm run ui-test` (`tests/ui_selftest.html`: 61/61 tests)
- **ยังไม่ผ่าน / ยังค้างอยู่:** `tests/popup_selftest.html` **ตก 4 จาก 12 ข้อ**, สไตล์ Liquid Glass ของฟีเจอร์ใหม่ยังไม่ครบ, Schema/เอกสารยังไม่ตรงกับฐานข้อมูล 575 รายการ และยาใหม่ 336 รายการยังไม่มี `symptoms`

### สรุปจุดติภาพรวม (Code & UX Critique)
1. **รอยต่อจากการ Merge 3 Branch ยังไม่สนิท:** UI ใหม่จาก `search_history_drug_suggestion` (Consent banner, Symptom chips, Suggest box, Telemetry card) มีเฉพาะสไตล์ Classic แต่ยังไม่มี Liquid Glass rules และปุ่ม Primary โดน rule ของ Liquid Glass `.pp-btn` ทับสี gradient
2. **Popup Test ไม่ได้ถูกผูกเข้ากับ `npm run check`:** ทำให้ `tests/popup_selftest.html` พังโดยไม่ถูกตรวจจับอัตโนมัติ
3. **ฐานข้อมูลโตเป็น 575 รายการ แต่ UI/Search ยังคิดแบบ 125 รายการ:** Popup สั่ง render 575 DOM nodes รวดเดียวในหน้าค้นหา, ยังไม่แยก badge ระหว่าง "ยา (485)" กับ "คำศัพท์ (90)", Detail View ใน Popup ยังแสดง tab bar แม้มีแค่ 1 หัวข้อ, และยาใหม่ 336 ตัวค้นตามอาการไม่ได้
4. **ความคลาดเคลื่อนระหว่างข้อมูลกับเอกสาร/Schema:** `drugs_database.schema.json` ตกหล่น `route` และฟิลด์ใหม่, `README.md` ยังเขียนว่า "ฉบับร่าง 9 รายการ", `verify-yacool/SKILL.md` ยังอ้างอิง `125 entries` และ `#cat-bar`

---

## Phase 1 (P0): แก้บั๊กรอยต่อ UI, Liquid Glass และซ่อม `popup_selftest.html`

**เป้าหมาย:** ทำให้ทุกหน้าของ Popup และ Floating Card สวยงามสม่ำเสมอทั้งโหมด Liquid Glass และ Classic พร้อมให้ `popup_selftest.html` ผ่าน 100%

### สิ่งที่ต้องทำ
- [ ] **แก้ความเฉพาะเจาะจง (Specificity) ของปุ่ม Primary ใน [extension/popup.css](extension/popup.css)**
  - ปัจจุบัน `html[data-theme="liquid-glass"] .pp-btn` (บรรทัด 1272) ทับ `.pp-btn.pp-btn-primary` (บรรทัด 534) และ `.pp-empty-cta` (บรรทัด 587) ทำให้ปุ่ม "อนุญาต", "เสนอเพิ่มยานี้" และปุ่ม CTA ไม่มี gradient
  - *จุดติ:* ควรเพิ่ม `html[data-theme="liquid-glass"] .pp-btn.pp-btn-primary` และ `.pp-empty-cta` ให้ใช้ `var(--lg-accent-grad)` พร้อมรองรับ `[data-theme="contrast"]`
- [ ] **เติมสไตล์ Liquid Glass ให้ Component ใหม่ทั้งหมด**
  - ใน [extension/popup.css](extension/popup.css): เพิ่มกฎ `html[data-theme="liquid-glass"]` ให้ `.pp-select` (`#cat-select`), `.pp-consent-banner`, `.pp-sym-chip`, `.pp-symptom-notice`, `.pp-suggest-box`, `.pp-suggest-input`, `#telemetry-card`, `.pp-telemetry-summary`, `.pp-telemetry-pre`
  - เพิ่ม `select:focus-visible` ในกฎ `:focus-visible` ของ Liquid Glass (บรรทัด 1458) และเพิ่ม `.pp-suggest-box`, `#telemetry-card` ใน `initSpecularTracking()` ของ [extension/popup.js](extension/popup.js#L122)
  - ลบ dead CSS ของ `.pp-cat-bar` / `.pp-cat-pill` ใน [extension/popup.css](extension/popup.css) (บรรทัด 1160–1190, 1437–1454, 1525) ที่เปลี่ยนเป็น `#cat-select` แล้ว
  - ใน [extension/styles.css](extension/styles.css): เพิ่มสไตล์ `.yc-root[data-theme="liquid-glass"]` ให้ `.yc-notice-symptom`, `.yc-suggest-box`, `.yc-suggest-input`, `.yc-suggest-btn` (ให้สอดคล้องกับ `.yc-notice` และ `.yc-fab-voice`)
- [ ] **แก้ Detail View สำหรับคำศัพท์ (`type: "term"`) ใน Popup**
  - ใน [extension/popup.js](extension/popup.js#L581-L645): ซ่อน `tabBar` เมื่อ `sections.length <= 1` (ให้ตรงกับ `isTabbed` ใน [extension/content.js](extension/content.js#L940))
  - ใน [extension/popup.css](extension/popup.css#L705-L707): เปลี่ยน `.pp-sec-tabs` จาก `grid-template-columns: repeat(3, 1fr)` เป็น `grid-auto-flow: column; grid-auto-columns: 1fr;` เพื่อไม่ให้เหลือช่องว่างเมื่อมี 2 หัวข้อ
- [ ] **ปรับคำและตัวเลขเริ่มต้นให้ตรงกัน + ซ่อม [tests/popup_selftest.html](tests/popup_selftest.html)**
  - แก้ placeholder ใน [extension/popup.html](extension/popup.html#L24) จาก `125 รายการ` เป็น `...` หรือ `กำลังโหลด...` (และแก้ JSDoc ใน [extension/popup.js](extension/popup.js#L3))
  - แก้ข้อความเริ่มต้นปุ่ม `#set-telemetry-optin` ใน [extension/popup.html](extension/popup.html#L161) จาก `OFF` เป็น `ปิด` ให้ตรงกับ `popup.js`
  - อัปเดต [tests/popup_selftest.html](tests/popup_selftest.html) ให้เช็ก `575 รายการ`, เช็ก `#set-telemetry-optin` เป็น `'ปิด'` / `aria-pressed="true"`, เปลี่ยนจากการคลิก `.pp-cat-pill` เป็นการเลือก `#cat-select` แล้ว trigger event `change`
- [ ] **สร้างสคริปต์รัน `popup_selftest.html` อัตโนมัติ** (เช่น `scripts/run_popup_selftest.ps1` + `"popup-test"` ใน [package.json](package.json)) เพื่อไม่ต้องเปิดเซิร์ฟเวอร์ทดสอบเองด้วยมือ

### Prompt สำหรับนำไปใช้ต่อ (Phase 1)
```text
ดำเนินการตาม Phase 1 ใน @IMPROVEMENT_PLAN.md:
1. แก้ปัญหา specificity และเติมสไตล์ Liquid Glass ใน extension/popup.css และ extension/styles.css สำหรับ .pp-btn-primary, .pp-empty-cta, .pp-select, .pp-consent-banner, .pp-sym-chip, .pp-symptom-notice, .pp-suggest-box, #telemetry-card และ .yc-suggest-box / .yc-notice-symptom รวมถึงลบ CSS เก่าของ .pp-cat-bar / .pp-cat-pill ที่ไม่ได้ใช้แล้ว
2. แก้ extension/popup.js (openDetail) ให้ซ่อน .pp-sec-tabs เมื่อมี 1 section และแก้ .pp-sec-tabs ใน popup.css ให้รองรับ 2–3 คอลัมน์อัตโนมัติ
3. แก้ placeholder ใน extension/popup.html และอัปเดต tests/popup_selftest.html ให้สอดคล้องกับ 575 รายการ, #cat-select และปุ่มภาษาไทย พร้อมเพิ่มสคริปต์ npm run popup-test
4. หลังแก้เสร็จ ให้รัน npm run check, npm run ui-test และ npm run popup-test เพื่อยืนยันว่าผ่านทั้งหมด 100% (และอย่าลืมเช็กคอนทราสต์ในโหมด Contrast ด้วย)
```

---

## Phase 2 (P1): ปรับปรุง Schema, ประสิทธิภาพ Popup และ UX การค้นหา 575 รายการ

**เป้าหมาย:** รองรับฐานข้อมูลขนาด 575 รายการได้ลื่นไหล ค้นหาไม่หลงหมวดหมู่ และ Schema ตรงกับข้อมูลจริง 100%

### สิ่งที่ต้องทำ
- [ ] **อัปเดต [extension/data/drugs_database.schema.json](extension/data/drugs_database.schema.json) ให้ตรงกับของจริง**
  - เพิ่ม `route` enum ให้ครบทั้ง 8 ค่า (`oral`, `topical`, `rectal`, `inhaled`, `ophthalmic`, `otic`, `injection`, `other`) ตาม [scripts/validate_db.mjs](scripts/validate_db.mjs#L48)
  - เพิ่มนิยาม properties ของ `code`, `drug_class`, `safety_tag`, `missed_dose` และเขียนเทสต์หรือตรวจสอบใน `validate_db.mjs` เพื่อกัน Schema drift ในอนาคต
- [ ] **แก้ UX การกรองหมวดหมู่ใน Popup ([extension/popup.js](extension/popup.js#L517-L558))**
  - *จุดติ:* ปัจจุบันถ้าผู้ใช้เลือกหมวดหมู่ย่อย (ไม่ใช่ `all`) แล้วพิมพ์ชื่อยาที่มีอยู่ในหมวดอื่น (`items.length === 0` แต่ `searchRes.results.length > 0`) ระบบแสดงแค่ "ไม่พบข้อมูล" และไม่โชว์คำแนะนำให้รีเซ็ตหมวดหมู่
  - เพิ่มข้อความ/ปุ่มลัด `"พบ X รายการในหมวดหมู่อื่น — แสดงทั้งหมด"` เพื่อรีเซ็ต `state.activeCat = 'all'` ทันที
- [ ] **แก้ปัญหาการ Render 575 DOM Nodes พร้อมกันใน Popup Search**
  - *จุดติ:* เมื่อเปิดแท็บค้นหาหรือล้างช่องค้นหาในหมวด "ทั้งหมด" [popup.js](extension/popup.js#L557) สร้าง `.pp-item` ทั้ง 575 การ์ดพร้อมกันทันที ซึ่งแต่ละใบมี `backdrop-filter: blur(18px)` ใน Liquid Glass อาจทำให้ Popup กระตุกบนเครื่องสเปกต่ำ
  - แบ่งแสดงผลทีละชุด (เช่น 40 รายการแรก + ปุ่ม "แสดงเพิ่มเติมอีก X รายการ" หรือ IntersectionObserver)
- [ ] **แยกป้ายกำกับ "คำศัพท์" (`type: "term"`) บนแถวรายการ**
  - ปัจจุบันมี `term` อยู่ 90 รายการ (เช่น "ก่อนอาหาร", "อาการไม่พึงประสงค์") แต่ในหน้าค้นหา/ดูล่าสุดของ [popup.js](extension/popup.js#L383-L407) แสดงผลเหมือนยาทั้งหมด — ควรแสดง badge เล็กๆ เช่น `คำศัพท์` เพื่อให้ผู้ใช้แยกแยะได้ง่าย
- [ ] **ลดความซ้ำซ้อนการ Validate คำเสนอเพิ่มยาใน [extension/content.js](extension/content.js#L978-L1013)**
  - *จุดติ:* ฟังก์ชัน `validateLocalSuggestion` และ fallback `localStorage` ใน `content.js` แยกเขียนคนละชุดกับ `src/telemetry.js` (และไม่ได้ deduplicate หรือใส่ `unsyncedCount`) — ควรทำให้พฤติกรรม fallback ตรงกันและเพิ่ม unit/UI test

### Prompt สำหรับนำไปใช้ต่อ (Phase 2)
```text
ดำเนินการตาม Phase 2 ใน @IMPROVEMENT_PLAN.md:
1. อัปเดต extension/data/drugs_database.schema.json ให้รองรับ route ทั้ง 8 ค่าและฟิลด์ code, drug_class, safety_tag, missed_dose ให้ตรงกับ scripts/validate_db.mjs
2. ปรับปรุง renderSearch และ makeDrugRow ใน extension/popup.js:
   - ทำ progressive rendering (แสดงครั้งละ ~40 รายการพร้อมปุ่มโหลดเพิ่ม) เมื่อรายการผลลัพธ์มีจำนวนมาก
   - แสดงปุ่มลัดสลับกลับหมวด "ทั้งหมด" เมื่อค้นไม่พบในหมวดที่เลือกแต่พบในหมวดอื่น
   - แสดง badge แยกประเภทสำหรับ entry ที่เป็น type === 'term'
3. ปรับ fallback suggestion ใน extension/content.js ให้ deduplicate และมีโครงสร้างข้อมูลสอดคล้องกับ src/telemetry.js
4. รัน npm run check, npm run ui-test และ npm run popup-test ยืนยันผล
```

---

## Phase 3 (P1): เติมข้อมูล `symptoms` และกระบวนการตรวจทานโดยเภสัชกร

**เป้าหมาย:** ขยายความครอบคลุมของการค้นหาตามอาการให้ครบยาสามัญ/ยาใช้บ่อยจากชุดนำเข้าใหม่ และมีเครื่องมือช่วยตรวจทานความถูกต้องทางการแพทย์

### สิ่งที่ต้องทำ
- [ ] **วิเคราะห์และเติม `symptoms` ให้ยาที่ยังขาด 336 รายการ**
  - ปัจจุบันจากยา 485 รายการ มี `symptoms` เพียง 119 รายการ (และมียาไม่ควบคุมอีก **336 รายการที่ยังไม่มี `symptoms`**)
  - *จุดติ (ความปลอดภัยทางคลินิกสำคัญมาก):* ห้ามใส่ `symptoms` ให้ยาควบคุมพิเศษ (`safety_tag === "controlled"`) เด็ดขาด, ระวังยาปฏิชีวนะ/ยาอันตรายที่ต้องให้แพทย์วินิจฉัยไม่ให้ถูกแนะนำจากอาการทั่วไปก่อนยาสามัญประจำบ้าน และระวังคำปฏิเสธในสรรพคุณ (เช่น "ห้ามใช้ในผู้มีไข้สูง") ไม่ให้ถูกดึงมาเป็นคำอาการ
- [ ] **จัดทำ Review Queue สำหรับเภสัชกร (575 รายการ)**
  - ปัจจุบันทั้ง 575 รายการมี `review.reviewed: false`
  - เพิ่มสคริปต์รายงานสถานะ (เช่น `scripts/review_report.mjs`) สรุปรายการที่ยังไม่ตรวจทาน โดยจัดลำดับความสำคัญ: 1) ยาสามัญประจำบ้าน (17 รายการ) 2) ยาอันตรายที่มี `symptoms` 3) ยาใช้บ่อยอื่นๆ และ 4) คำศัพท์ (`term`)

### Prompt สำหรับนำไปใช้ต่อ (Phase 3)
```text
ดำเนินการตาม Phase 3 ใน @IMPROVEMENT_PLAN.md:
1. วิเคราะห์ยา 336 รายการใน extension/data/drugs_database.json ที่ยังไม่มีฟิลด์ symptoms (ไม่รวม type: "term" และ safety_tag: "controlled") แล้วคัดเลือกเติม symptoms เฉพาะยาที่เหมาะสมกับการค้นหาตามอาการอย่างปลอดภัย (ระวังคำปฏิเสธและยาปฏิชีวนะ)
2. ตรวจสอบความจำเป็นในการเพิ่มกลุ่มคำพ้องอาการใน SYMPTOM_SYNONYM_GROUPS (extension/src/search.js) และเพิ่มเทสต์ใน tests/search.test.mjs
3. สร้างสคริปต์สรุปคิวตรวจทานสำหรับเภสัชกรที่จัดกลุ่มตาม safety_tag และประเภทรายการ
4. รัน npm run check ยืนยันว่า validate_db.mjs และเทสต์ทั้งหมดผ่าน
```

---

## Phase 4 (P2): Telemetry Endpoint, เอกสาร, Prototype และทำความสะอาด Repo

**เป้าหมาย:** เตรียมระบบเก็บสถิติใช้งานจริง จัดระเบียบเอกสาร/สกิล/หน้า Prototype ให้ตรงกับรุ่น `0.4.0` และเคลียร์ worktree เก่า

### สิ่งที่ต้องทำ
- [ ] **เตรียมเชื่อมต่อ Telemetry Backend**
  - อัปเดต default `extensionVersion` ใน [extension/src/telemetry.js](extension/src/telemetry.js#L301) จาก `'0.2.1'` เป็น `'0.4.0'`
  - หากพร้อมรับข้อมูลจากผู้ใช้จริง ให้สร้าง endpoint (Cloudflare Worker / Google Apps Script / Supabase Edge Function) ที่รับ JSON schema `yacool-telemetry-v1`, ใส่ URL ลงใน `CONFIG.TELEMETRY.ENDPOINT_URL` ([extension/src/config.js](extension/src/config.js#L49)), และเพิ่ม `host_permissions` ใน [extension/manifest.json](extension/manifest.json)
- [ ] **อัปเดตหน้า Prototype และเอกสารที่ล้าสมัย**
  - เพิ่มปุ่มสถานะ `symptom` ใน [design/prototype.html](design/prototype.html#L42-L46) (ตอนนี้ [design/prototype-data.js](design/prototype-data.js) สร้าง `symptom` ไว้แล้วแต่ยังไม่มีปุ่มกดดู)
  - อัปเดต [README.md](README.md) (ลบคำเตือน "ฉบับร่าง 9 รายการ" เปลี่ยนเป็นสถานะ 575 รายการรอตรวจทาน, เพิ่มคำอธิบาย Popup, Liquid Glass, Symptom search, `npm run ui-test`, `npm run popup-test`)
  - อัปเดต [.agents/skills/verify-yacool/SKILL.md](.agents/skills/verify-yacool/SKILL.md) และ [verify_popup.ps1](.agents/skills/verify-yacool/scripts/verify_popup.ps1) ให้ใช้ตัวเลข 575 รายการ, 32 unit tests, 61 UI checks และ `#cat-select`
- [ ] **รวม `npm run ui-test` และ `npm run popup-test` เข้า CI / Check Workflow และเคลียร์ Worktree**
  - ตรวจสอบ `remove_boilerplate_code` ว่ามีส่วนใดที่ยังไม่ได้อยู่ใน `main` หรือไม่ แล้วลบ worktree และ branch ย่อยทั้ง 4 (`custom_drug_database_import`, `liquid_glass_extension_redesign`, `search_history_drug_suggestion`, `remove_boilerplate_code`) เมื่อมั่นใจแล้ว

### Prompt สำหรับนำไปใช้ต่อ (Phase 4)
```text
ดำเนินการตาม Phase 4 ใน @IMPROVEMENT_PLAN.md:
1. อัปเดต extensionVersion fallback ใน extension/src/telemetry.js ให้ตรงกับ 0.4.0 และเพิ่มปุ่ม state "symptom" ใน design/prototype.html
2. อัปเดต README.md และ .agents/skills/verify-yacool/SKILL.md (รวมถึง scripts/verify_popup.ps1 ใน workspace หลักถ้ามี) ให้ข้อมูลจำนวนยา 575 รายการ, คำสั่งทดสอบ, และ selector (#cat-select) ตรงกับโค้ดปัจจุบัน
3. ตรวจสอบ git diff ของ worktree remove_boilerplate_code เทียบกับ main ว่ามีส่วนดีที่ตกหล่นไหม จากนั้นช่วยเตรียมคำสั่งหรือดำเนินการลบ worktree และ branch ย่อยที่รวมเสร็จแล้ว (ถามยืนยันก่อนลบ)
4. รัน npm run check, npm run ui-test และ npm run popup-test ปิดท้าย
```
