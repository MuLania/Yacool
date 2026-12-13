// Unit tests for the pure markdown drug importer (scripts/import_drugs_md.mjs).
// Run: node --test "tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractKeywords,
  detectRoute,
  detectSafetyTag,
  parseDrugsMarkdown,
  mergeDatabase,
} from '../scripts/import_drugs_md.mjs';

test('extractKeywords splits aliases, ignores stop words, and routes short tokens to exact_keywords', () => {
  const { keywords, exactKeywords } = extractKeywords(
    'Tylenol / Sara, CPM (สูตร 5 มก.), Tablet',
    'Paracetamol',
    'พาราเซตามอล',
  );
  assert.ok(keywords.includes('Tylenol'));
  assert.ok(exactKeywords.includes('Sara'));
  assert.ok(exactKeywords.includes('CPM'));
  assert.ok(!keywords.some((k) => k.toLowerCase() === 'tablet'));
});

test('detectRoute and detectSafetyTag classify routes and safety levels accurately', () => {
  assert.equal(detectRoute(10, 'Ofloxacin Ear Drops', 'หยอดหู'), 'otic');
  assert.equal(detectRoute(10, 'Tears Naturale Eye Drops', 'หยอดตา'), 'ophthalmic');
  assert.equal(detectRoute(1, 'Salbutamol Inhaler', 'สูดพ่น 1-2 ครั้ง'), 'inhaled');
  assert.equal(detectRoute(1, 'Glycerin Suppository', 'เหน็บทวารหนัก'), 'rectal');
  assert.equal(detectRoute(9, 'Hydrocortisone Cream', 'ทาบางๆ บริเวณที่เป็น'), 'topical');
  assert.equal(detectRoute(1, 'Paracetamol', 'รับประทาน 1 เม็ด'), 'oral');

  assert.equal(detectSafetyTag(1, 'ยาควบคุมพิเศษ', '', ''), 'controlled');
  assert.equal(detectSafetyTag(1, 'ยาอันตราย', '', ''), 'dangerous');
  assert.equal(detectSafetyTag(1, 'ยาสามัญประจำบ้าน', '', ''), 'household');
  assert.equal(detectSafetyTag(9, '', '', 'ทาภายนอก'), 'external');
});

test('parseDrugsMarkdown parses drugs, missed_dose, medical terms, and isolates state across calls', () => {
  const sample = `
### กลุ่มที่ 1: ยาแก้ปวดลดไข้

#### 001. Paracetamol (พาราเซตามอล)
- **ชื่อพ้องและชื่อการค้า:** Tylenol, Sara
- **หมวดหมู่:** ยาสามัญประจำบ้าน
- **1. ข้อมูลทั่วไปและสรรพคุณ:** บรรเทาอาการปวด ลดไข้
- **2. ปริมาณและวิธีใช้ที่แนะนำ:** รับประทานครั้งละ 1 เม็ด
- **3. ข้อควรระวังและวิธีปฏิบัติ:** ห้ามใช้เกินขนาด | _เมื่อลืมยา:_ รับประทานทันทีที่นึกได้

#### 002. Paracetamol (พาราเซตามอลแบบน้ำ)
- **หมวดหมู่:** ยาสามัญประจำบ้าน
- **1. ข้อมูลทั่วไปและสรรพคุณ:** ลดไข้เด็ก
- **2. ปริมาณและวิธีใช้ที่แนะนำ:** รับประทานตามน้ำหนักตัว
- **3. ข้อควรระวังและวิธีปฏิบัติ:** เขย่าขวดก่อนใช้

### กลุ่มที่ 2: คำศัพท์บนฉลากยา

#### 003. Before Bedtime (ก่อนนอน)
- **ชื่อพ้องและชื่อการค้า:** hs
- **ความหมาย:** รับประทานก่อนเข้านอนประมาณ 15-30 นาที
- **ข้อควรระวังและวิธีปฏิบัติ:** ไม่ควรขับรถหลังทานยาที่ทำให้ง่วง
`;

  const first = parseDrugsMarkdown(sample, { dateIso: '2026-12-12' });
  const second = parseDrugsMarkdown(sample, { dateIso: '2026-12-12' });
  assert.deepEqual(first, second, 'repeated calls must be pure and isolated');

  assert.equal(first.database_version, '2026.12.12');
  assert.equal(first.categories.length, 2);
  assert.equal(first.entries.length, 3);

  const [drug1, drug2, term] = first.entries;
  assert.equal(drug1.id, 'paracetamol');
  assert.equal(drug1.safety_tag, 'household');
  assert.equal(drug1.missed_dose, 'รับประทานทันทีที่นึกได้');
  assert.ok(drug1.exact_keywords.includes('พารา'));

  assert.equal(drug2.id, 'paracetamol-2');
  assert.equal(term.type, 'term');
  assert.equal(term.route, 'other');
  assert.ok(term.exact_keywords.includes('hs'));
});

test('mergeDatabase updates existing IDs, appends new entries, and preserves categories', () => {
  const existing = {
    schema_version: '1.1.0',
    categories: [{ id: 'group-01', thai_name: 'ยาแก้ปวด' }],
    entries: [
      { id: 'paracetamol', thai_name: 'พาราเดิม' },
      { id: 'senna', thai_name: 'มะขามแขก' },
    ],
  };
  const imported = {
    categories: [
      { id: 'group-01', thai_name: 'ซ้ำ' },
      { id: 'group-02', thai_name: 'ยาใหม่' },
    ],
    entries: [
      { id: 'paracetamol', thai_name: 'พาราใหม่' },
      { id: 'ibuprofen', thai_name: 'ไอบูโพรเฟน' },
    ],
  };

  const { db, added, updated } = mergeDatabase(existing, imported, { dateIso: '2026-12-13' });
  assert.equal(added, 1);
  assert.equal(updated, 1);
  assert.equal(db.categories.length, 2);
  assert.equal(db.categories[0].thai_name, 'ยาแก้ปวด');
  assert.deepEqual(db.entries.map((e) => e.id), ['paracetamol', 'senna', 'ibuprofen']);
  assert.equal(db.entries[0].thai_name, 'พาราใหม่');
  assert.equal(db.database_version, '2026.12.13');
});
